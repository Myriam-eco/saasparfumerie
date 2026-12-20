"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { envoyerStock, lierCatalogue } from "@/lib/shopify";
import { importerLot, rattrapageShopify, resumeImport } from "@/lib/synchro";
import { analyserCsvCaisse } from "@/lib/csv-caisse";
import { journaliserSync } from "@/lib/reglages";
import { lireTableau } from "@/lib/tableur";
import { analyserReleve, detecterColonnes, type Correspondance } from "@/lib/sellout";
import { prochainNumero, sortieVente, stockDisponible } from "@/lib/stock";
import { prochainNumeroFacture } from "@/lib/ventes";
import { htDepuisTtc } from "@/lib/format";

export type RapportImport = {
  error?: string;
  ok?: string;
  creees?: number;
  doublons?: number;
  annulees?: number;
  ignorees?: number;
  misesDeCote?: number;
  avertissements?: string[];
  skusInconnus?: string[];
  erreurs?: string[];
};

const resume = resumeImport;

/** Importe les commandes Shopify modifiées depuis la dernière synchronisation (rattrapage si un webhook a été manqué). */
export async function importerShopify(): Promise<RapportImport> {
  const user = await requirePermission("integrations");
  try {
    const r = await rattrapageShopify(user.id);
    revalidatePath("/", "layout");
    return { ...r, ok: `${r.lues} commande(s) lue(s) dans Shopify.` };
  } catch (e) {
    revalidatePath("/connexions");
    return { error: e instanceof Error ? e.message : "Erreur inconnue." };
  }
}

export async function lierCatalogueShopify(): Promise<RapportImport> {
  const user = await requirePermission("integrations");
  try {
    const r = await lierCatalogue();
    const msg = `${r.liees} déclinaison(s) reliée(s) par SKU${r.inconnus.length ? `. Absents du logiciel : ${r.inconnus.slice(0, 20).join(", ")}` : ""}`;
    await journaliserSync({ source: "shopify", operation: "liaison du catalogue", statut: r.inconnus.length ? "partiel" : "ok", resume: msg, userId: user.id });
    revalidatePath("/connexions");
    return { ok: msg };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Erreur inconnue.";
    await journaliserSync({ source: "shopify", operation: "liaison du catalogue", statut: "erreur", resume: msg, userId: user.id });
    revalidatePath("/connexions");
    return { error: msg };
  }
}

export async function envoyerStockShopify(): Promise<RapportImport> {
  const user = await requirePermission("integrations");
  try {
    const r = await envoyerStock();
    const msg = `${r.envoyes} stock(s) envoyé(s) à Shopify${r.erreurs.length ? `, ${r.erreurs.length} refusé(s) : ${r.erreurs.slice(0, 5).join(" ; ")}` : ""}`;
    await journaliserSync({ source: "shopify", operation: "envoi du stock", statut: r.erreurs.length ? "partiel" : "ok", resume: msg, userId: user.id });
    revalidatePath("/connexions");
    return r.erreurs.length ? { error: msg } : { ok: msg };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Erreur inconnue.";
    await journaliserSync({ source: "shopify", operation: "envoi du stock", statut: "erreur", resume: msg, userId: user.id });
    revalidatePath("/connexions");
    return { error: msg };
  }
}

/** Import du fichier CSV exporté par la caisse certifiée. Ré-importer le même fichier ne crée pas de doublon. */
export async function importerCsvCaisse(_: RapportImport | undefined, fd: FormData): Promise<RapportImport> {
  const user = await requirePermission("integrations");
  const fichier = fd.get("fichier");
  const lieuId = Number(fd.get("lieuId"));
  if (!(fichier instanceof File) || fichier.size === 0) return { error: "Choisissez le fichier exporté par la caisse." };
  if (fichier.size > 5_000_000) return { error: "Fichier trop volumineux (5 Mo maximum)." };
  const [lieu] = await db.select().from(schema.lieux).where(eq(schema.lieux.id, lieuId));
  if (!lieu) return { error: "Choisissez le point de vente." };
  const octets = Buffer.from(await fichier.arrayBuffer());
  // Les caisses exportent souvent en Windows-1252 : on bascule si l'UTF-8 est invalide
  let texte = new TextDecoder("utf-8").decode(octets);
  if (texte.includes("�")) texte = new TextDecoder("windows-1252").decode(octets);
  const analyse = analyserCsvCaisse(texte, lieu.id, lieu.type === "salon" ? "salon" : "boutique");
  if (analyse.ventes.length === 0) return { error: analyse.erreurs[0] ?? "Aucune vente lisible dans ce fichier.", erreurs: analyse.erreurs };
  const r = await importerLot(analyse.ventes, user.id);
  r.erreurs.unshift(...analyse.erreurs);
  await journaliserSync({
    source: "caisse", operation: `import CSV ${fichier.name} (${lieu.nom})`, statut: r.erreurs.length || r.skusInconnus.length || r.misesDeCote ? "partiel" : "ok",
    resume: resume(r), details: r, userId: user.id,
  });
  revalidatePath("/", "layout");
  return { ...r, ok: `${analyse.lignes} ligne(s) lue(s), ${analyse.ventes.length} ticket(s).` };
}

/**
 * Relevé d'un revendeur sans connexion directe (CSV ou Excel) : ventes de la période et stock restant.
 * Enregistre les ventes déclarées ; si la marchandise est en dépôt chez lui, peut aussi facturer
 * ce qui a été vendu (sortie du stock du dépôt) et signale les écarts de stock.
 */
export async function importerReleveRevendeur(_: RapportImport | undefined, fd: FormData): Promise<RapportImport> {
  const user = await requirePermission("integrations");
  const clientId = Number(fd.get("clientId"));
  const debut = String(fd.get("periodeDebut") ?? "");
  const fin = String(fd.get("periodeFin") ?? "");
  const fichier = fd.get("fichier");
  if (!clientId) return { error: "Choisissez le revendeur." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(debut) || !/^\d{4}-\d{2}-\d{2}$/.test(fin) || fin < debut) return { error: "Période invalide." };
  if (!(fichier instanceof File) || fichier.size === 0) return { error: "Choisissez le fichier du revendeur." };
  if (fichier.size > 5 * 1024 * 1024) return { error: "Fichier trop volumineux (5 Mo maximum)." };
  const [client] = await db.select().from(schema.clients).where(eq(schema.clients.id, clientId));
  if (!client) return { error: "Revendeur introuvable." };
  let tableau: string[][];
  try {
    tableau = lireTableau(Buffer.from(await fichier.arrayBuffer()), fichier.name);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Fichier illisible." };
  }
  const catalogue = await db.select({ id: schema.variantes.id, sku: schema.variantes.sku, ean: schema.variantes.ean }).from(schema.variantes);
  let choix: Correspondance | null = null;
  try { choix = fd.get("correspondance") ? JSON.parse(String(fd.get("correspondance"))) as Correspondance : null; } catch { choix = null; }
  const a = analyserReleve(tableau, catalogue, choix);
  if (!a.lignes.length) return { error: a.erreurs[0] ?? "Aucun article reconnu dans ce fichier.", skusInconnus: a.inconnus, erreurs: a.erreurs };

  const [depot] = await db.select().from(schema.lieux).where(and(eq(schema.lieux.clientId, clientId), eq(schema.lieux.type, "depot_revendeur")));
  const facturer = Boolean(depot) && fd.get("facturer") === "on";
  const infos: string[] = [...a.erreurs];
  let numero: string | null = null;
  try {
    await db.transaction(async (tx) => {
      for (const l of a.lignes) {
        await tx.insert(schema.selloutRevendeurs).values({ clientId, varianteId: l.varianteId, periodeDebut: debut, periodeFin: fin, quantiteVendue: l.vendus, stockRestant: l.stock })
          .onConflictDoUpdate({ target: [schema.selloutRevendeurs.clientId, schema.selloutRevendeurs.varianteId, schema.selloutRevendeurs.periodeDebut, schema.selloutRevendeurs.periodeFin], set: { quantiteVendue: l.vendus, stockRestant: l.stock, importeLe: new Date() } });
      }
      if (!depot) return;
      const ids = a.lignes.map((l) => l.varianteId);
      const dispo = await stockDisponible(tx, depot.id, ids);
      const vendues = a.lignes.filter((l) => l.vendus > 0);
      for (const l of a.lignes) {
        const theorique = (dispo.get(l.varianteId) ?? 0) - (facturer ? l.vendus : 0);
        if (l.stock != null && l.stock !== theorique) infos.push(`${l.sku} : le revendeur déclare ${l.stock} en stock, le logiciel en attend ${theorique}.`);
      }
      if (!facturer || !vendues.length) return;
      const variantes = await tx.select().from(schema.variantes).where(inArray(schema.variantes.id, ids));
      const parId = new Map(variantes.map((v) => [v.id, v]));
      for (const l of vendues) {
        if ((dispo.get(l.varianteId) ?? 0) < l.vendus) throw new Error(`Le dépôt n'a que ${dispo.get(l.varianteId) ?? 0} ${l.sku} en stock : vérifiez le relevé ou faites un inventaire du dépôt.`);
        if (!parId.get(l.varianteId)?.prixRevendeurHt) throw new Error(`Pas de prix revendeur pour ${l.sku} (fiche catalogue).`);
      }
      const prix = (vid: number) => Math.round(parId.get(vid)!.prixRevendeurHt! * 1.2);
      const totalTtc = vendues.reduce((s, l) => s + prix(l.varianteId) * l.vendus, 0);
      numero = await prochainNumero(tx, "V", "ventes");
      const [v] = await tx.insert(schema.ventes).values({
        numero, numeroFacture: await prochainNumeroFacture(tx, depot.id), echeance: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10),
        canal: "revendeur", lieuId: depot.id, clientId, userId: user.id, totalTtc, totalHt: htDepuisTtc(totalTtc),
        coutTotal: vendues.reduce((s, l) => s + parId.get(l.varianteId)!.coutRevient * l.vendus, 0),
        statut: "a_payer", moyenPaiement: "Virement", source: "depot", notes: `Relevé du ${debut} au ${fin} (${fichier.name})`,
      }).returning();
      await tx.insert(schema.venteLignes).values(vendues.map((l) => ({ venteId: v.id, varianteId: l.varianteId, quantite: l.vendus, prixUnitaireTtc: prix(l.varianteId), coutUnitaire: parId.get(l.varianteId)!.coutRevient })));
      for (const l of vendues) await sortieVente(tx, { varianteId: l.varianteId, quantite: l.vendus, lieuId: depot.id, reference: numero, userId: user.id, echantillons: false });
    });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Erreur lors de l'import.", skusInconnus: a.inconnus };
  }
  const total = a.lignes.reduce((s, l) => s + l.vendus, 0);
  const ok = `${a.lignes.length} référence(s), ${total} article(s) vendu(s) chez ${client.nom}${numero ? `, facturés (vente ${numero})` : ""}.`;
  await journaliserSync({ source: "revendeur", operation: `relevé ${client.nom} (${fichier.name})`, statut: a.inconnus.length || infos.length ? "partiel" : "ok", resume: ok, details: { inconnus: a.inconnus, infos }, userId: user.id });
  revalidatePath("/", "layout");
  return { ok, skusInconnus: a.inconnus, erreurs: infos };
}

export type Apercu = { error?: string; entetes?: string[]; exemples?: string[][]; correspondance?: Correspondance; reconnus?: number; inconnus?: string[]; nom?: string };

/** Aperçu d'un relevé avant import : colonnes repérées (modifiables), premières lignes, articles reconnus. Rien n'est enregistré. */
export async function apercuReleve(_: Apercu | undefined, fd: FormData): Promise<Apercu> {
  await requirePermission("integrations");
  const fichier = fd.get("fichier");
  if (!(fichier instanceof File) || fichier.size === 0) return { error: "Choisissez d'abord le fichier du revendeur." };
  if (fichier.size > 5 * 1024 * 1024) return { error: "Fichier trop volumineux (5 Mo maximum)." };
  let tableau: string[][];
  try {
    tableau = lireTableau(Buffer.from(await fichier.arrayBuffer()), fichier.name);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Fichier illisible." };
  }
  if (!tableau.length) return { error: "Le fichier est vide." };
  const c = detecterColonnes(tableau) ?? { entete: 0, sku: -1, ean: -1, vendus: -1, stock: -1 };
  const catalogue = await db.select({ id: schema.variantes.id, sku: schema.variantes.sku, ean: schema.variantes.ean }).from(schema.variantes);
  const a = analyserReleve(tableau, catalogue, c);
  return { entetes: tableau[c.entete], exemples: tableau.slice(c.entete + 1, c.entete + 6), correspondance: c, reconnus: a.lignes.length, inconnus: a.inconnus, nom: fichier.name };
}
