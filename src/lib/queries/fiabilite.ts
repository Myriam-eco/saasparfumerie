import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { shopifyConfigure } from "@/lib/shopify";

export type ControleReference = {
  id: number; sku: string; produit: string; produit_id: number; format: string; pilote: boolean;
  ean: string | null; cout: number; prix_revendeur: number | null; shopify: boolean;
  stock_negatif: number; ecart_mouvements: number; dernier_inventaire: string | null; ventes_90j: number;
};

/** Contrôles de cohérence par référence : fiche complète, stock réconcilié avec les mouvements, inventaire récent. */
export async function controlesReferences(piloteSeulement: boolean) {
  const rows = await db.execute<ControleReference>(sql`
    select va.id, va.sku, p.nom produit, p.id produit_id, va.format, va.pilote, va.ean, va.cout_revient cout, va.prix_revendeur_ht prix_revendeur,
      va.shopify_variant_id is not null shopify,
      (select count(*) from stocks s where s.variante_id = va.id and s.quantite < 0)::int stock_negatif,
      (select coalesce(sum(abs(s.quantite - coalesce((select sum(m.quantite) from mouvements m where m.variante_id = s.variante_id and m.lieu_id = s.lieu_id), 0))), 0)
        from stocks s where s.variante_id = va.id)::int ecart_mouvements,
      (select to_char(max(m.date) at time zone 'Europe/Paris', 'YYYY-MM-DD') from mouvements m where m.variante_id = va.id and m.type = 'inventaire') dernier_inventaire,
      (select coalesce(sum(vl.quantite), 0) from vente_lignes vl join ventes ve on ve.id = vl.vente_id where vl.variante_id = va.id and ve.statut <> 'annulee' and ve.date > now() - interval '90 days')::int ventes_90j
    from variantes va join produits p on p.id = va.produit_id
    where va.actif and not exists (select 1 from nomenclatures n where n.kit_variante_id = va.id)
      and (${piloteSeulement}::boolean is false or va.pilote)
    order by va.pilote desc, p.nom, va.prix_ttc desc`);
  const shopify = shopifyConfigure();
  return rows.map((r) => {
    const anomalies: string[] = [];
    if (!r.ean) anomalies.push("Code EAN manquant");
    if (r.cout <= 0) anomalies.push("Coût de revient à zéro : marge faussée");
    if (r.prix_revendeur == null) anomalies.push("Prix revendeur non renseigné");
    if (shopify && !r.shopify) anomalies.push("Non reliée à Shopify");
    if (r.stock_negatif) anomalies.push("Stock négatif");
    if (r.ecart_mouvements) anomalies.push(`Stock différent de l'historique des mouvements (${r.ecart_mouvements} u.)`);
    const ageInventaire = r.dernier_inventaire ? Math.floor((Date.now() - new Date(r.dernier_inventaire).getTime()) / 86400000) : null;
    if (ageInventaire == null || ageInventaire > 90) anomalies.push(ageInventaire == null ? "Jamais inventoriée" : `Dernier inventaire il y a ${ageInventaire} jours`);
    const controles = 6 + (shopify ? 1 : 0);
    return { ...r, anomalies, ageInventaire, score: Math.round(((controles - anomalies.length) / controles) * 100) };
  });
}

/** Contrôles globaux : sources de données, rapprochements et données manquantes. */
export async function controlesGlobaux() {
  const [x] = await db.execute<Record<string, number | string | null>>(sql`
    select
      (select to_char(max(date) at time zone 'Europe/Paris', 'YYYY-MM-DD HH24:MI') from synchronisations where source = 'shopify' and operation = 'import des commandes' and statut <> 'erreur') derniere_shopify,
      (select to_char(max(date) at time zone 'Europe/Paris', 'YYYY-MM-DD HH24:MI') from synchronisations where source = 'caisse' and statut <> 'erreur') derniere_caisse,
      (select to_char(max(importe_le) at time zone 'Europe/Paris', 'YYYY-MM-DD HH24:MI') from sellout_revendeurs) dernier_sellout,
      (select to_char(max(date) at time zone 'Europe/Paris', 'YYYY-MM-DD HH24:MI') from mouvements where type = 'inventaire') dernier_inventaire,
      (select to_char(max(jour), 'YYYY-MM-DD') from clotures) derniere_cloture,
      (select to_char(max(date) at time zone 'Europe/Paris', 'YYYY-MM-DD HH24:MI') from commandes_achat where statut in ('recue', 'partielle')) derniere_reception,
      (select count(*) from synchronisations where statut in ('partiel', 'erreur') and date > now() - interval '30 days')::int syncs_incompletes,
      (select count(*) from ventes where statut <> 'annulee' and canal in ('revendeur', 'hotel') and client_id is null)::int b2b_sans_client,
      (select count(*) from ventes where statut = 'a_payer' and echeance is null)::int factures_sans_echeance,
      (select count(*) from ventes v where v.statut <> 'annulee' and v.total_ht <> (select coalesce(sum(round(vl.prix_unitaire_ttc * vl.quantite * (1 - vl.remise_pct / 100.0) / 1.2)), 0) from vente_lignes vl where vl.vente_id = v.id)
        and abs(v.total_ht - (select coalesce(sum(round(vl.prix_unitaire_ttc * vl.quantite * (1 - vl.remise_pct / 100.0) / 1.2)), 0) from vente_lignes vl where vl.vente_id = v.id)) > 100)::int ventes_ecart_lignes,
      (select count(*) from lieux where actif and zone is null)::int lieux_sans_zone,
      (select count(*) from lieux l where l.actif and l.type = 'depot_revendeur' and exists (select 1 from stocks s where s.lieu_id = l.id and s.quantite > 0)
        and not exists (select 1 from ventes v where v.lieu_id = l.id and v.date > now() - interval '45 days')
        and not exists (select 1 from sellout_revendeurs so where so.client_id = l.client_id and so.importe_le > now() - interval '45 days'))::int depots_sans_releve,
      (select count(*) from clients where type in ('hotel', 'revendeur') and (email is null and telephone is null))::int partenaires_sans_contact`);
  return x;
}
