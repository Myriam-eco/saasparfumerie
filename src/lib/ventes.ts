import "server-only";
import { eq, inArray, sql } from "drizzle-orm";
import { db, schema, type Tx } from "@/db";
import { prochainNumero, prochainNumeroSerie, sortieVente } from "@/lib/stock";
import { htDepuisTtc } from "@/lib/format";

/**
 * Annule une vente et remet ses articles en stock (les échantillons offerts restent sortis).
 * Une vente facturée n'est jamais effacée : l'annulation émet un avoir numéroté qui l'annule en comptabilité.
 */
export async function annulerVenteTx(tx: Tx, venteId: number, userId: number | null, motif: string) {
  const [v] = await tx.select().from(schema.ventes).where(eq(schema.ventes.id, venteId)).for("update");
  if (!v || v.statut === "annulee") return false;
  const lignes = await tx.select().from(schema.venteLignes).where(eq(schema.venteLignes.venteId, venteId));
  for (const l of lignes) {
    await sortieVente(tx, { varianteId: l.varianteId, quantite: l.quantite, lieuId: v.lieuId, reference: v.numero, userId, type: "retour" });
  }
  const numeroAvoir = v.numeroFacture ? await prochainNumeroAvoir(tx, v.lieuId) : null;
  await tx.update(schema.ventes).set({ statut: "annulee", annuleeLe: new Date(), motifAnnulation: motif || null, numeroAvoir }).where(eq(schema.ventes.id, venteId));
  await tx.insert(schema.journal).values({ userId, action: "annulation_vente", details: { numero: v.numero, facture: v.numeroFacture, avoir: numeroAvoir, motif, montant: v.totalTtc } });
  return true;
}

/**
 * Société qui facture pour un lieu : celle du lieu, sinon la société grossiste (Parfums Maison Gamalion,
 * deuxième société créée), sinon la première.
 */
export async function societeFacturante(tx: Tx | typeof db, lieuId: number) {
  const [l] = await tx.select({ societeId: schema.lieux.societeId }).from(schema.lieux).where(eq(schema.lieux.id, lieuId));
  const societes = await tx.select().from(schema.societes).orderBy(schema.societes.id);
  return societes.find((s) => s.id === l?.societeId) ?? societes[1] ?? societes[0] ?? null;
}

const prefixeDe = (s: { id: number; prefixeFacture: string | null } | null) => s?.prefixeFacture || (s ? `F${s.id}` : "F");

/** Numéro de facture continu et sans trou, une série par société : F1-AAAA-00001 */
export async function prochainNumeroFacture(tx: Tx, lieuId: number) {
  return prochainNumeroSerie(tx, prefixeDe(await societeFacturante(tx, lieuId)), "ventes", "numero_facture");
}

/** Numéro d'avoir, une série par société : F1AV-AAAA-00001 */
export async function prochainNumeroAvoir(tx: Tx, lieuId: number) {
  return prochainNumeroSerie(tx, `${prefixeDe(await societeFacturante(tx, lieuId))}AV`, "ventes", "numero_avoir");
}

export type VenteExterne = {
  /**
   * Ticket de caisse : si un article n'est pas reconnu, le ticket entier est mis de côté (rien n'est enregistré)
   * pour pouvoir le réimporter tel quel une fois le SKU ajouté au catalogue. Shopify : les lignes sans SKU
   * (frais, cartes cadeaux) sont ignorées et la commande est importée.
   */
  strict?: boolean;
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
  /** Remboursée en totalité (Shopify) : traitée comme une annulation, avec retour en stock */
  remboursee?: boolean;
  /** Remboursement partiel (Shopify) : la vente est gardée et signalée pour vérification */
  remboursementPartiel?: boolean;
  /** Montants en centimes TTC ; remise = total de remise de la ligne */
  lignes: { sku: string; quantite: number; prixUnitaireTtc: number; remise?: number }[];
};

export type ResultatImport = { resultat: "creee" | "doublon" | "annulee" | "ignoree" | "mise_de_cote"; numero?: string; skusInconnus: string[]; avertissement?: string };

/** Importe une vente venue de Shopify ou de la caisse. Idempotent grâce à `ref`. */
export async function importerVente(v: VenteExterne, userId: number | null = null): Promise<ResultatImport> {
  try {
    return await importerVenteTx(v, userId);
  } catch (e) {
    // Deux réceptions simultanées de la même commande (webhooks « create » et « paid » au même instant) :
    // l'index unique sur ref_externe refuse la seconde ; on la rejoue, elle devient un simple doublon.
    if ((e as { code?: string })?.code === "23505" || (e as { cause?: { code?: string } })?.cause?.code === "23505") return importerVenteTx(v, userId);
    throw e;
  }
}

async function importerVenteTx(v: VenteExterne, userId: number | null): Promise<ResultatImport> {
  const origineLib = v.source === "shopify" ? "Shopify" : "la caisse";
  const annulee = v.annulee || v.remboursee;
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(3, hashtext(${v.ref}))`);
    const [existante] = await tx.select().from(schema.ventes).where(eq(schema.ventes.refExterne, v.ref));
    if (existante) {
      if (annulee && existante.statut !== "annulee") {
        await annulerVenteTx(tx, existante.id, userId, v.remboursee && !v.annulee ? `Remboursée dans ${origineLib}` : `Annulée dans ${origineLib}`);
        return { resultat: "annulee", numero: existante.numero, skusInconnus: [] };
      }
      if (v.payee && existante.statut === "a_payer") await tx.update(schema.ventes).set({ statut: "payee" }).where(eq(schema.ventes.id, existante.id));
      return {
        resultat: "doublon", numero: existante.numero, skusInconnus: [],
        avertissement: v.remboursementPartiel && existante.statut !== "annulee" ? `${existante.numero} : remboursement partiel dans ${origineLib}, à vérifier (retour d'article ?)` : undefined,
      };
    }
    if (annulee) return { resultat: "ignoree", skusInconnus: [] };

    const skus = [...new Set(v.lignes.map((l) => l.sku.trim().toUpperCase()).filter(Boolean))];
    const variantes = skus.length ? await tx.select().from(schema.variantes).where(inArray(schema.variantes.sku, skus)) : [];
    const parSku = new Map(variantes.map((x) => [x.sku, x]));
    const skusInconnus = v.lignes.map((l) => l.sku.trim().toUpperCase() || "(sans SKU)").filter((s) => !parSku.has(s));
    if (v.strict && skusInconnus.length) return { resultat: "mise_de_cote", skusInconnus };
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
    return {
      resultat: "creee", numero, skusInconnus,
      avertissement: v.remboursementPartiel ? `${numero} : remboursement partiel dans ${origineLib}, à vérifier (retour d'article ?)` : undefined,
    };
  });
}
