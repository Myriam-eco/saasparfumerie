import "server-only";
import { sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { referencesPilotage } from "@/lib/queries/pilotage";
import { prochainNumero } from "@/lib/stock";

export type LigneAchat = { varianteId: number | null; composantId: number | null; designation: string; quantite: number; prixUnitaireHt: number; raison: string };
export type PropositionAchat = { fournisseurId: number; fournisseur: string; email: string | null; delai: number | null; lignes: LigneAchat[] };
export type PropositionFabrication = { varianteId: number; designation: string; besoin: number; fabricable: number; manque: string | null; raison: string };

/**
 * Ce qu'il faut commander ou fabriquer, calculé à partir des ventes, des stocks, des commandes en cours et des seuils :
 * - produits revendus (négoce) sous leur couverture visée : commande au fournisseur habituel ;
 * - produits fabriqués sous leur couverture visée : ordre de fabrication, limité par les composants disponibles ;
 * - composants sous leur seuil : commande pour revenir à deux fois le seuil.
 * Les quantités déjà commandées et non reçues sont déduites : rien n'est commandé deux fois.
 */
export async function propositions() {
  const refs = (await referencesPilotage({ jours: 90, gammeId: null, zone: null, lieuId: null, provenance: null, pilote: false }))
    .filter((r) => r.besoin > 0 && r.provenance !== "depot_recu");
  const fournisseursVar = await db.execute<{ id: number; fournisseur_id: number | null }>(sql`select id, fournisseur_id from variantes where fournisseur_id is not null`);
  const fournisseurDe = new Map(fournisseursVar.map((v) => [v.id, v.fournisseur_id!]));
  const composants = await db.execute<{ id: number; nom: string; unite: string; fournisseur_id: number | null; cout: number; seuil: number; stock: number; commande: number }>(sql`
    select c.id, c.nom, c.unite, c.fournisseur_id, c.cout_unitaire cout, c.seuil_alerte seuil,
      coalesce((select sum(quantite) from stocks_composants s where s.composant_id = c.id), 0)::int stock,
      coalesce((select sum(l.quantite - l.quantite_recue) from commande_achat_lignes l join commandes_achat ca on ca.id = l.commande_id
        where l.composant_id = c.id and ca.statut in ('brouillon', 'envoyee', 'partielle')), 0)::int commande
    from composants c where c.actif`);
  const fournisseurs = await db.execute<{ id: number; nom: string; email: string | null; delai: number | null }>(sql`select id, nom, email, delai_jours delai from fournisseurs where actif`);
  const parF = new Map<number, PropositionAchat>();
  const ajouter = (fid: number, l: LigneAchat) => {
    const f = fournisseurs.find((x) => x.id === fid);
    if (!f) return false;
    const p = parF.get(fid) ?? { fournisseurId: fid, fournisseur: f.nom, email: f.email, delai: f.delai, lignes: [] };
    p.lignes.push(l);
    parF.set(fid, p);
    return true;
  };
  const sansFournisseur: string[] = [];
  const fabrications: PropositionFabrication[] = [];

  // Recettes et stock des composants, pour savoir combien on peut fabriquer
  const recettes = await db.execute<{ variante_id: number; composant_id: number; quantite: number }>(sql`select variante_id, composant_id, quantite from recettes`);
  const stockComp = new Map(composants.map((c) => [c.id, c.stock]));
  const raison = (r: (typeof refs)[number]) => r.statut === "rupture" ? "Rupture" : `${r.couverture ?? 0} j de stock pour ${r.couverture_cible} visés`;

  for (const r of refs) {
    const designation = `${r.produit} ${r.format}`;
    if (r.provenance === "negoce") {
      const fid = fournisseurDe.get(r.id);
      if (!fid || !ajouter(fid, { varianteId: r.id, composantId: null, designation, quantite: r.besoin, prixUnitaireHt: r.cout, raison: raison(r) })) sansFournisseur.push(designation);
    } else {
      const rec = recettes.filter((x) => x.variante_id === r.id);
      if (!rec.length) { fabrications.push({ varianteId: r.id, designation, besoin: r.besoin, fabricable: 0, manque: "Pas de recette", raison: raison(r) }); continue; }
      const fabricable = Math.min(...rec.map((x) => Math.floor((stockComp.get(x.composant_id) ?? 0) / x.quantite)));
      const manquant = rec.filter((x) => (stockComp.get(x.composant_id) ?? 0) < x.quantite * r.besoin).map((x) => composants.find((c) => c.id === x.composant_id)?.nom).filter(Boolean);
      fabrications.push({ varianteId: r.id, designation, besoin: r.besoin, fabricable: Math.min(fabricable, r.besoin), manque: manquant.length ? `Manque : ${manquant.join(", ")}` : null, raison: raison(r) });
    }
  }
  for (const c of composants) {
    const dispo = c.stock + c.commande;
    if (c.seuil <= 0 || dispo >= c.seuil) continue;
    const quantite = 2 * c.seuil - dispo;
    if (!c.fournisseur_id || !ajouter(c.fournisseur_id, { varianteId: null, composantId: c.id, designation: c.nom, quantite, prixUnitaireHt: Math.round(c.cout / 100), raison: `${c.stock} ${c.unite} en stock pour un seuil de ${c.seuil}` })) sansFournisseur.push(c.nom);
  }
  return { achats: [...parF.values()], fabrications, sansFournisseur };
}

/** Crée les bons de commande en brouillon (un par fournisseur), prêts à vérifier puis envoyer. */
export async function preparerCommandes(userId: number | null, fournisseurIds?: number[]) {
  const { achats } = await propositions();
  const cibles = achats.filter((a) => !fournisseurIds || fournisseurIds.includes(a.fournisseurId));
  const numeros: { id: number; numero: string; fournisseur: string }[] = [];
  if (!cibles.length) return numeros;
  await db.transaction(async (tx) => {
    const [atelier] = await tx.execute<{ id: number }>(sql`select id from lieux where actif and type in ('atelier', 'reserve') order by type, id limit 1`);
    for (const a of cibles) {
      const numero = await prochainNumero(tx, "CA", "commandes_achat");
      const [c] = await tx.insert(schema.commandesAchat).values({
        numero, fournisseurId: a.fournisseurId, lieuId: atelier.id, statut: "brouillon", userId,
        totalHt: a.lignes.reduce((s, l) => s + l.quantite * l.prixUnitaireHt, 0),
        datePrevue: a.delai ? new Date(Date.now() + a.delai * 864e5).toISOString().slice(0, 10) : null,
        notes: "Préparée automatiquement à partir des ventes et des stocks.",
      }).returning();
      await tx.insert(schema.commandeAchatLignes).values(a.lignes.map((l) => ({ varianteId: l.varianteId, composantId: l.composantId, designation: l.designation, quantite: l.quantite, prixUnitaireHt: l.prixUnitaireHt, commandeId: c.id })));
      numeros.push({ id: c.id, numero, fournisseur: a.fournisseur });
    }
  });
  return numeros;
}
