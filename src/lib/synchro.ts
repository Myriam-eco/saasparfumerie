import "server-only";
import { commandesDepuis } from "@/lib/shopify";
import { importerVente, type ResultatImport, type VenteExterne } from "@/lib/ventes";
import { ecrireReglage, journaliserSync, lireReglage } from "@/lib/reglages";

export type BilanImport = {
  creees: number; doublons: number; annulees: number; ignorees: number;
  /** Tickets non importés car un article est inconnu : à réimporter après ajout du SKU au catalogue */
  misesDeCote: number;
  skusInconnus: string[]; erreurs: string[];
  /** Points à vérifier (remboursements partiels…) */
  avertissements: string[];
};

/** Importe un lot de ventes externes (caisse, Shopify) : chaque vente est atomique et reconnue si déjà importée. */
export async function importerLot(ventes: VenteExterne[], userId: number | null): Promise<BilanImport> {
  const r: BilanImport = { creees: 0, doublons: 0, annulees: 0, ignorees: 0, misesDeCote: 0, skusInconnus: [], erreurs: [], avertissements: [] };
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
    else if (res.resultat === "mise_de_cote") r.misesDeCote++;
    else r.ignorees++;
    if (res.avertissement) r.avertissements.push(res.avertissement);
    r.skusInconnus.push(...res.skusInconnus);
  }
  r.skusInconnus = [...new Set(r.skusInconnus)];
  return r;
}

export const resumeImport = (r: Partial<BilanImport>) =>
  `${r.creees ?? 0} vente(s) créée(s), ${r.doublons ?? 0} déjà connue(s), ${r.annulees ?? 0} annulée(s), ${r.ignorees ?? 0} ignorée(s)` +
  (r.misesDeCote ? `, ${r.misesDeCote} ticket(s) mis de côté (article inconnu : ajoutez-le au catalogue puis réimportez le même fichier)` : "") +
  (r.skusInconnus?.length ? `. SKU inconnus : ${r.skusInconnus.join(", ")}` : "") +
  (r.avertissements?.length ? `. À vérifier : ${r.avertissements.join(" ; ")}` : "");

/** Rattrapage des commandes Shopify modifiées depuis la dernière synchronisation (si un webhook a été manqué). */
export async function rattrapageShopify(userId: number | null) {
  const derniere = await lireReglage<string | null>("shopify.derniere_sync", null);
  const depuis = derniere ? new Date(new Date(derniere).getTime() - 3600_000) : new Date(Date.now() - 30 * 86400_000);
  const debut = new Date();
  try {
    const ventes = await commandesDepuis(depuis);
    const r = await importerLot(ventes, userId);
    await ecrireReglage("shopify.derniere_sync", debut.toISOString());
    await journaliserSync({ source: "shopify", operation: "import des commandes", statut: r.erreurs.length || r.skusInconnus.length || r.avertissements.length ? "partiel" : "ok", resume: resumeImport(r), details: r, userId });
    return { ...r, lues: ventes.length };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Erreur inconnue.";
    await journaliserSync({ source: "shopify", operation: "import des commandes", statut: "erreur", resume: msg, userId });
    throw new Error(msg);
  }
}
