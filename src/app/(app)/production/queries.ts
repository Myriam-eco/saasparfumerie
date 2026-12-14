import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/** Recettes de toutes les déclinaisons, avec coût matière unitaire (centimes). */
export async function recettesAvecCout() {
  return db.execute<{ variante_id: number; produit: string; format: string; sku: string; cout_revient: number; nb: number; cout_matiere: number | null;
    lignes: { composantId: number; nom: string; unite: string; quantite: number; cout: number }[] | null }>(sql`
    select v.id variante_id, p.nom produit, v.format, v.sku, v.cout_revient,
      count(r.composant_id)::int nb,
      round(sum(r.quantite * c.cout_unitaire) / 100.0)::int cout_matiere,
      json_agg(json_build_object('composantId', c.id, 'nom', c.nom, 'unite', c.unite, 'quantite', r.quantite, 'cout', c.cout_unitaire) order by c.categorie, c.nom)
        filter (where c.id is not null) lignes
    from variantes v join produits p on p.id = v.produit_id left join gammes g on g.id = p.gamme_id
      left join recettes r on r.variante_id = v.id left join composants c on c.id = r.composant_id
    where v.actif and not exists (select 1 from nomenclatures n where n.kit_variante_id = v.id)
    group by v.id, p.nom, g.ordre, p.id
    order by g.ordre nulls last, p.nom, v.prix_ttc desc`);
}

/** Composants avec stock par lieu et total. */
export async function composantsAvecStock() {
  return db.execute<{ id: number; nom: string; categorie: string; unite: string; cout_unitaire: number; seuil_alerte: number; actif: boolean;
    fournisseur: string | null; fournisseur_id: number | null; total: number; stocks: Record<string, number> | null; en_commande: number }>(sql`
    select c.id, c.nom, c.categorie, c.unite, c.cout_unitaire, c.seuil_alerte, c.actif, f.nom fournisseur, c.fournisseur_id,
      coalesce((select sum(s.quantite) from stocks_composants s where s.composant_id = c.id), 0)::int total,
      (select json_object_agg(s.lieu_id, s.quantite) from stocks_composants s where s.composant_id = c.id) stocks,
      coalesce((select sum(l.quantite - l.quantite_recue) from commande_achat_lignes l join commandes_achat ca on ca.id = l.commande_id
        where l.composant_id = c.id and ca.statut in ('envoyee', 'partielle')), 0)::int en_commande
    from composants c left join fournisseurs f on f.id = c.fournisseur_id
    order by c.actif desc, c.categorie, c.nom`);
}
