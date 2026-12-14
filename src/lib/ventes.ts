import "server-only";
import { eq, inArray, sql } from "drizzle-orm";
import { db, schema, type Tx } from "@/db";
import { prochainNumero, sortieVente } from "@/lib/stock";
import { htDepuisTtc } from "@/lib/format";

/** Annule une vente et remet ses articles en stock (les échantillons offerts restent sortis). */
export async function annulerVenteTx(tx: Tx, venteId: number, userId: number | null, motif: string) {
  const [v] = await tx.select().from(schema.ventes).where(eq(schema.ventes.id, venteId)).for("update");
  if (!v || v.statut === "annulee") return false;
  const lignes = await tx.select().from(schema.venteLignes).where(eq(schema.venteLignes.venteId, venteId));
  for (const l of lignes) {
    await sortieVente(tx, { varianteId: l.varianteId, quantite: l.quantite, lieuId: v.lieuId, reference: v.numero, userId, type: "retour" });
  }
  await tx.update(schema.ventes).set({ statut: "annulee" }).where(eq(schema.ventes.id, venteId));
  await tx.insert(schema.journal).values({ userId, action: "annulation_vente", details: { numero: v.numero, motif, montant: v.totalTtc } });
  return true;
}

/** Numéro de facture séquentiel sans trou : F-AAAA-00001 */
export async function prochainNumeroFacture(tx: Tx) {
  const annee = new Date().getFullYear();
  const rows = await tx.execute<{ n: number }>(
    // verrou consultatif : deux factures simultanées ne peuvent pas recevoir le même numéro
    sql`select pg_advisory_xact_lock(424242), (select count(*)::int from ventes where numero_facture like ${`F-${annee}-%`}) as n`,
  );
  return `F-${annee}-${String(Number(rows[0]?.n ?? 0) + 1).padStart(5, "0")}`;
}

export type VenteExterne = {
  /** Identifiant unique côté source, ex. « shopify:5512345 » ou « caisse:T-0042 » */
  ref: string;
  source: "shopify" | "caisse";
  date: Date;
  canal: "boutique" | "eshop" | "salon";
  lieuId: number;
  client?: { nom: string; email?: string | null } | null;
  moyenPaiement: string;
  payee: boolean;
  annulee?: boolean;
  /** Montants en centimes TTC ; remise = total de remise de la ligne */
  lignes: { sku: string; quantite: number; prixUnitaireTtc: number; remise?: number }[];
};

export type ResultatImport = { resultat: "creee" | "doublon" | "annulee" | "ignoree"; numero?: string; skusInconnus: string[] };

/** Importe une vente venue de Shopify ou de la caisse. Idempotent grâce à `ref`. */
export async function importerVente(v: VenteExterne, userId: number | null = null): Promise<ResultatImport> {
  return db.transaction(async (tx) => {
    const [existante] = await tx.select().from(schema.ventes).where(eq(schema.ventes.refExterne, v.ref));
    if (existante) {
      if (v.annulee && existante.statut !== "annulee") {
        await annulerVenteTx(tx, existante.id, userId, `Annulée dans ${v.source === "shopify" ? "Shopify" : "la caisse"}`);
        return { resultat: "annulee", numero: existante.numero, skusInconnus: [] };
      }
      if (v.payee && existante.statut === "a_payer") await tx.update(schema.ventes).set({ statut: "payee" }).where(eq(schema.ventes.id, existante.id));
      return { resultat: "doublon", numero: existante.numero, skusInconnus: [] };
    }
    if (v.annulee) return { resultat: "ignoree", skusInconnus: [] };

    const skus = [...new Set(v.lignes.map((l) => l.sku.trim().toUpperCase()).filter(Boolean))];
    const variantes = skus.length ? await tx.select().from(schema.variantes).where(inArray(schema.variantes.sku, skus)) : [];
    const parSku = new Map(variantes.map((x) => [x.sku, x]));
    const skusInconnus = v.lignes.map((l) => l.sku.trim().toUpperCase() || "(sans SKU)").filter((s) => !parSku.has(s));
    const lignes = v.lignes
      .filter((l) => parSku.has(l.sku.trim().toUpperCase()) && l.quantite > 0)
      .map((l) => {
        const variante = parSku.get(l.sku.trim().toUpperCase())!;
        const total = l.prixUnitaireTtc * l.quantite - (l.remise ?? 0);
        return { variante, quantite: l.quantite, prixUnitaireTtc: Math.round(total / l.quantite) };
      });
    if (lignes.length === 0) return { resultat: "ignoree", skusInconnus };

    let clientId: number | null = null;
    if (v.client?.nom || v.client?.email) {
      const email = v.client.email?.trim().toLowerCase() || null;
      const [c] = email ? await tx.select().from(schema.clients).where(eq(schema.clients.email, email)) : [];
      clientId = c?.id ?? (await tx.insert(schema.clients).values({ nom: v.client.nom || email!, email }).returning())[0].id;
    }

    const totalTtc = lignes.reduce((s, l) => s + l.prixUnitaireTtc * l.quantite, 0);
    const numero = await prochainNumero(tx, "V", "ventes");
    const [vente] = await tx.insert(schema.ventes).values({
      numero, date: v.date, canal: v.canal, lieuId: v.lieuId, clientId, totalTtc, totalHt: htDepuisTtc(totalTtc),
      coutTotal: lignes.reduce((s, l) => s + l.variante.coutRevient * l.quantite, 0), statut: v.payee ? "payee" : "a_payer",
      moyenPaiement: v.moyenPaiement, source: v.source, refExterne: v.ref,
      notes: skusInconnus.length ? `Articles non reconnus ignorés : ${skusInconnus.join(", ")}` : null,
    }).returning();
    await tx.insert(schema.venteLignes).values(lignes.map((l) => ({
      venteId: vente.id, varianteId: l.variante.id, quantite: l.quantite, prixUnitaireTtc: l.prixUnitaireTtc, coutUnitaire: l.variante.coutRevient,
    })));
    for (const l of lignes) {
      // La vente a déjà eu lieu : on l'enregistre même si le stock théorique devient négatif (l'alerte le signalera).
      await sortieVente(tx, { varianteId: l.variante.id, quantite: l.quantite, lieuId: v.lieuId, reference: numero, userId, date: v.date });
    }
    return { resultat: "creee", numero, skusInconnus };
  });
}
