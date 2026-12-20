import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { CANAL_LABELS, eur0 } from "@/lib/format";
import { alertes } from "@/lib/alertes";
import { referencesPilotage } from "@/lib/queries/pilotage";

const n = (x: unknown) => Number(x ?? 0);

/** Synthèse d'un mois (AAAA-MM) : ventes et marge par canal comparées, références, B2B, événements, alertes. */
export async function syntheseMois(mois: string) {
  const debut = `${mois}-01`;
  const canaux = await db.execute<{ canal: string; ca: number; marge: number; encaisse: number; ca_prec: number; ca_n1: number }>(sql`
    with p as (select ${debut}::date d)
    select c.canal::text canal,
      coalesce(sum(v.total_ht) filter (where v.date >= p.d and v.date < p.d + interval '1 month'), 0)::int ca,
      coalesce(sum(v.total_ht - v.cout_total) filter (where v.date >= p.d and v.date < p.d + interval '1 month'), 0)::int marge,
      coalesce(sum(v.total_ht) filter (where v.statut = 'payee' and v.date >= p.d and v.date < p.d + interval '1 month'), 0)::int encaisse,
      coalesce(sum(v.total_ht) filter (where v.date >= p.d - interval '1 month' and v.date < p.d), 0)::int ca_prec,
      coalesce(sum(v.total_ht) filter (where v.date >= p.d - interval '1 year' and v.date < p.d - interval '1 year' + interval '1 month'), 0)::int ca_n1
    from unnest(enum_range(null::canal)) c(canal) cross join p
    left join ventes v on v.canal = c.canal and v.statut <> 'annulee' and v.date >= p.d - interval '1 year' and v.date < p.d + interval '1 month'
    group by c.canal order by 2 desc`);
  const top = await db.execute<{ article: string; qte: number; ca: number }>(sql`
    select p.nom || ' · ' || va.format article, sum(vl.quantite)::int qte, sum(round(vl.prix_unitaire_ttc * vl.quantite * (1 - vl.remise_pct / 100.0) / 1.2))::int ca
    from vente_lignes vl join ventes v on v.id = vl.vente_id join variantes va on va.id = vl.variante_id join produits p on p.id = va.produit_id
    where v.statut <> 'annulee' and v.date >= ${debut}::date and v.date < ${debut}::date + interval '1 month'
    group by 1 order by 3 desc limit 5`);
  const [b2b] = await db.execute<Record<string, number>>(sql`
    select
      (select count(*) from devis where date >= ${debut}::date and date < ${debut}::date + interval '1 month')::int devis,
      (select coalesce(sum(total_ht), 0) from devis where date >= ${debut}::date and date < ${debut}::date + interval '1 month')::int devis_montant,
      (select count(*) from devis where statut = 'accepte' and date >= ${debut}::date and date < ${debut}::date + interval '1 month')::int devis_acceptes,
      (select count(*) from clients where type <> 'particulier' and date_signature >= ${debut}::date and date_signature < ${debut}::date + interval '1 month')::int signes,
      (select count(*) from clients where type <> 'particulier' and pipeline_statut in ('qualifie', 'negociation'))::int en_cours,
      (select count(*) from ventes where notes = 'Réassort programmé' and statut <> 'annulee' and date >= ${debut}::date and date < ${debut}::date + interval '1 month')::int reassorts,
      (select count(*) from clients where evenement_id in (select id from evenements where date_debut >= ${debut}::date and date_debut < ${debut}::date + interval '1 month'))::int contacts_salons,
      (select count(*) from evenements where statut <> 'annule' and date_debut >= ${debut}::date and date_debut < ${debut}::date + interval '1 month')::int evenements`);
  const refs = await referencesPilotage({ jours: 90, gammeId: null, zone: null, lieuId: null, provenance: null, pilote: false });
  return {
    mois, canaux, top, b2b,
    ruptures: refs.filter((r) => r.statut === "rupture"),
    reappro: refs.filter((r) => r.statut === "a_reapprovisionner"),
    dormants: refs.filter((r) => r.statut === "dormant").length,
    alertes: await alertes("dirigeant"),
  };
}

/** Version texte, pour l'e-mail mensuel envoyé aux dirigeants. */
export function syntheseTexte(s: Awaited<ReturnType<typeof syntheseMois>>, lien: string) {
  const ca = s.canaux.reduce((t, c) => t + c.ca, 0);
  const marge = s.canaux.reduce((t, c) => t + c.marge, 0);
  const caPrec = s.canaux.reduce((t, c) => t + c.ca_prec, 0);
  const evo = (a: number, b: number) => (b ? `${a >= b ? "+" : ""}${Math.round(((a - b) / b) * 100)} %` : "–");
  const titre = new Date(`${s.mois}-15`).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  return [
    `Synthèse de ${titre}`,
    "",
    `Chiffre d'affaires HT : ${eur0(ca)} (${evo(ca, caPrec)} sur le mois précédent), marge brute ${eur0(marge)}.`,
    ...s.canaux.filter((c) => c.ca || c.ca_prec).map((c) => `  ${CANAL_LABELS[c.canal as keyof typeof CANAL_LABELS]} : ${eur0(c.ca)} (N-1 : ${eur0(c.ca_n1)}), marge ${eur0(c.marge)}, encaissé ${eur0(c.encaisse)}`),
    "",
    `Meilleures ventes : ${s.top.map((t) => `${t.article} (${t.qte})`).join(", ") || "aucune"}.`,
    `Stocks : ${s.ruptures.length} rupture(s), ${s.reappro.length} référence(s) à réapprovisionner, ${s.dormants} sans vente depuis 90 jours.`,
    `Professionnels : ${s.b2b.devis} devis (${eur0(n(s.b2b.devis_montant))} HT), ${s.b2b.devis_acceptes} accepté(s), ${s.b2b.signes} nouveau(x) partenaire(s), ${s.b2b.reassorts} réassort(s).`,
    `Événements : ${s.b2b.evenements} ce mois, ${s.b2b.contacts_salons} contact(s) pris.`,
    "",
    s.alertes.length ? "À traiter :" : "Rien d'urgent à traiter.",
    ...s.alertes.map((a) => `  - ${a.titre}`),
    "",
    `Le détail : ${lien}`,
  ].join("\n");
}
