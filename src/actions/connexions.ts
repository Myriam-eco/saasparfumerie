"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { commandesDepuis, envoyerStock, lierCatalogue } from "@/lib/shopify";
import { importerVente, type ResultatImport, type VenteExterne } from "@/lib/ventes";
import { analyserCsvCaisse } from "@/lib/csv-caisse";
import { ecrireReglage, journaliserSync, lireReglage } from "@/lib/reglages";

export type RapportImport = {
  error?: string;
  ok?: string;
  creees?: number;
  doublons?: number;
  annulees?: number;
  ignorees?: number;
  skusInconnus?: string[];
  erreurs?: string[];
};

async function importerLot(ventes: VenteExterne[], userId: number) {
  const r: Required<Pick<RapportImport, "creees" | "doublons" | "annulees" | "ignorees" | "skusInconnus" | "erreurs">> = {
    creees: 0, doublons: 0, annulees: 0, ignorees: 0, skusInconnus: [], erreurs: [],
  };
  for (const v of ventes) {
    let res: ResultatImport;
    try {
      res = await importerVente(v, userId);
    } catch (e) {
      r.erreurs.push(`${v.ref} : ${e instanceof Error ? e.message : "erreur"}`);
      continue;
    }
    if (res.resultat === "creee") r.creees++;
    else if (res.resultat === "doublon") r.doublons++;
    else if (res.resultat === "annulee") r.annulees++;
    else r.ignorees++;
    r.skusInconnus.push(...res.skusInconnus);
  }
  r.skusInconnus = [...new Set(r.skusInconnus)];
  return r;
}

const resume = (r: Omit<RapportImport, "error" | "ok">) =>
  `${r.creees} vente(s) créée(s), ${r.doublons} déjà connue(s), ${r.annulees} annulée(s), ${r.ignorees} ignorée(s)` +
  (r.skusInconnus?.length ? `. SKU inconnus : ${r.skusInconnus.join(", ")}` : "");

/** Importe les commandes Shopify modifiées depuis la dernière synchronisation (rattrapage si un webhook a été manqué). */
export async function importerShopify(): Promise<RapportImport> {
  const user = await requirePermission("integrations");
  const derniere = await lireReglage<string | null>("shopify.derniere_sync", null);
  const depuis = derniere ? new Date(new Date(derniere).getTime() - 3600_000) : new Date(Date.now() - 30 * 86400_000);
  const debut = new Date();
  try {
    const ventes = await commandesDepuis(depuis);
    const r = await importerLot(ventes, user.id);
    await ecrireReglage("shopify.derniere_sync", debut.toISOString());
    await journaliserSync({ source: "shopify", operation: "import des commandes", statut: r.erreurs.length || r.skusInconnus.length ? "partiel" : "ok", resume: resume(r), details: r, userId: user.id });
    revalidatePath("/", "layout");
    return { ...r, ok: `${ventes.length} commande(s) lue(s) dans Shopify.` };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Erreur inconnue.";
    await journaliserSync({ source: "shopify", operation: "import des commandes", statut: "erreur", resume: msg, userId: user.id });
    revalidatePath("/connexions");
    return { error: msg };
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
    source: "caisse", operation: `import CSV ${fichier.name} (${lieu.nom})`, statut: r.erreurs.length || r.skusInconnus.length ? "partiel" : "ok",
    resume: resume(r), details: r, userId: user.id,
  });
  revalidatePath("/", "layout");
  return { ...r, ok: `${analyse.lignes} ligne(s) lue(s), ${analyse.ventes.length} ticket(s).` };
}
