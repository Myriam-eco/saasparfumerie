import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

export type FiltresPilotage = { jours: number; gammeId: number | null; zone: string | null; lieuId: number | null; provenance: string | null; pilote: boolean };

export type LignePilotage = {
  id: number; sku: string; produit: string; produit_id: number; format: string; gamme: string | null; provenance: "fabrication" | "negoce" | "depot_recu"; pilote: boolean;
  seuil: number; couverture_cible: number; cout: number;
  qte: number; ca_ht: number; marge: number; stock_propre: number; stock_depot: number; en_commande: number; sellout: number;
  /** Ventes moyennes par jour sur la période */
  vitesse: number; couverture: number | null; besoin: number;
  statut: "rupture" | "a_reapprovisionner" | "surstock" | "dormant" | "ok";
};

/**
 * Catalogue de pilotage : pour chaque référence, ventes, marge, stock propre et en dépôt,
 * couverture en jours et besoin de réapprovisionnement, filtrables par gamme, zone et point de vente.
 */
export async function referencesPilotage(f: FiltresPilotage): Promise<LignePilotage[]> {
  const rows = await db.execute<Omit<LignePilotage, "vitesse" | "couverture" | "besoin" | "statut">>(sql`
    with lieux_f as (
      select id, type from lieux
      where actif and (${f.lieuId}::int is null or id = ${f.lieuId}) and (${f.zone}::text is null or zone = ${f.zone})
    ),
    v as (
      select vl.variante_id, sum(vl.quantite)::int qte,
        sum(round(vl.prix_unitaire_ttc * vl.quantite * (1 - vl.remise_pct / 100.0) / 1.2))::int ca_ht,
        sum(round(vl.prix_unitaire_ttc * vl.quantite * (1 - vl.remise_pct / 100.0) / 1.2) - vl.cout_unitaire * vl.quantite)::int marge
      from vente_lignes vl join ventes ve on ve.id = vl.vente_id
      where ve.statut <> 'annulee' and ve.date >= now() - make_interval(days => ${f.jours}) and ve.lieu_id in (select id from lieux_f)
      group by vl.variante_id
    ),
    s as (
      select st.variante_id,
        coalesce(sum(st.quantite) filter (where lf.type <> 'depot_revendeur'), 0)::int stock_propre,
        coalesce(sum(st.quantite) filter (where lf.type = 'depot_revendeur'), 0)::int stock_depot
      from stocks st join lieux_f lf on lf.id = st.lieu_id group by st.variante_id
    ),
    c as (
      select l.variante_id, sum(l.quantite - l.quantite_recue)::int en_commande
      from commande_achat_lignes l join commandes_achat ca on ca.id = l.commande_id
      where ca.statut in ('brouillon', 'envoyee', 'partielle') and l.variante_id is not null group by l.variante_id
    ),
    so as (
      select variante_id, sum(quantite_vendue)::int sellout from sellout_revendeurs
      where periode_fin >= current_date - ${f.jours}::int
        -- un dépôt-vente facturé apparaît déjà dans les ventes : on ne compte ici que les revendeurs en achat ferme
        and client_id not in (select client_id from lieux where type = 'depot_revendeur' and client_id is not null)
      group by variante_id
    )
    select va.id, va.sku, p.nom produit, p.id produit_id, va.format, g.nom gamme, va.provenance, va.pilote,
      va.seuil_alerte seuil, va.couverture_cible_jours couverture_cible, va.cout_revient cout,
      coalesce(v.qte, 0) qte, coalesce(v.ca_ht, 0) ca_ht, coalesce(v.marge, 0) marge,
      coalesce(s.stock_propre, 0) stock_propre, coalesce(s.stock_depot, 0) stock_depot, coalesce(c.en_commande, 0) en_commande, coalesce(so.sellout, 0) sellout
    from variantes va join produits p on p.id = va.produit_id left join gammes g on g.id = p.gamme_id
      left join v on v.variante_id = va.id left join s on s.variante_id = va.id left join c on c.variante_id = va.id left join so on so.variante_id = va.id
    where va.actif and not exists (select 1 from nomenclatures n where n.kit_variante_id = va.id)
      and (${f.gammeId}::int is null or p.gamme_id = ${f.gammeId})
      and (${f.provenance}::text is null or va.provenance::text = ${f.provenance})
      and (${f.pilote}::boolean is false or va.pilote)
    order by g.ordre nulls last, p.nom, va.prix_ttc desc`);

  return rows.map((r) => {
    const vitesse = r.qte / f.jours;
    const couverture = vitesse > 0 ? Math.round(r.stock_propre / vitesse) : null;
    const besoin = Math.max(0, Math.ceil(vitesse * r.couverture_cible) - r.stock_propre - r.en_commande, r.stock_propre + r.en_commande < r.seuil ? r.seuil - r.stock_propre - r.en_commande : 0);
    const statut: LignePilotage["statut"] =
      r.stock_propre <= 0 && r.qte > 0 ? "rupture"
        : besoin > 0 ? "a_reapprovisionner"
          : r.qte === 0 && r.stock_propre > 0 ? "dormant"
            : couverture != null && couverture > 3 * r.couverture_cible ? "surstock"
              : "ok";
    return { ...r, vitesse, couverture, besoin, statut };
  });
}

export const STATUT_PILOTAGE = {
  rupture: { label: "Rupture", ton: "rouge" },
  a_reapprovisionner: { label: "À réapprovisionner", ton: "ambre" },
  surstock: { label: "Surstock", ton: "or" },
  dormant: { label: "Sans vente", ton: "neutre" },
  ok: { label: "OK", ton: "vert" },
} as const;

export const PROVENANCE_COURT = { fabrication: "Fabriqué", negoce: "Revendu", depot_recu: "Reçu en dépôt" } as const;

export const PROVENANCE = {
  fabrication: "Stock propre (fabriqué)",
  negoce: "Produit revendu (négoce)",
  depot_recu: "Reçu en dépôt",
} as const;

/** Ventes, marge et stock par point de vente (lieu) et par zone. */
export async function syntheseParLieu(jours: number) {
  return db.execute<{ id: number; nom: string; type: string; zone: string | null; ca_ht: number; marge: number; nb: number; stock_unites: number; stock_valeur: number }>(sql`
    select l.id, l.nom, l.type, l.zone,
      coalesce((select sum(total_ht) from ventes where lieu_id = l.id and statut <> 'annulee' and date >= now() - make_interval(days => ${jours})), 0)::int ca_ht,
      coalesce((select sum(total_ht - cout_total) from ventes where lieu_id = l.id and statut <> 'annulee' and date >= now() - make_interval(days => ${jours})), 0)::int marge,
      (select count(*) from ventes where lieu_id = l.id and statut <> 'annulee' and date >= now() - make_interval(days => ${jours}))::int nb,
      coalesce((select sum(quantite) from stocks where lieu_id = l.id), 0)::int stock_unites,
      coalesce((select sum(s.quantite * v.cout_revient) from stocks s join variantes v on v.id = s.variante_id where s.lieu_id = l.id), 0)::int stock_valeur
    from lieux l where l.actif order by l.id`);
}

/** Chiffre d'affaires, marge et part encaissée par canal sur la période. */
export async function margeParCanal(jours: number) {
  return db.execute<{ canal: string; ca_ht: number; marge: number; encaisse_ht: number; nb: number }>(sql`
    select canal::text, coalesce(sum(total_ht), 0)::int ca_ht, coalesce(sum(total_ht - cout_total), 0)::int marge,
      coalesce(sum(total_ht) filter (where statut = 'payee'), 0)::int encaisse_ht, count(*)::int nb
    from ventes where statut <> 'annulee' and date >= now() - make_interval(days => ${jours})
    group by canal order by 2 desc`);
}
