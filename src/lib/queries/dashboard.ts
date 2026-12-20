import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

type Kpi = { ca: number; ht: number; cout: number; nb: number };

const TZ = sql.raw(`'Europe/Paris'`);
const lieuxIn = (ids: number[]) => sql.join(ids.map((i) => sql`${i}`), sql`, `);

async function agreg(ids: number[], debut: string, fin: string): Promise<Kpi> {
  const r = await db.execute<{ ca: string; ht: string; cout: string; nb: string }>(sql`
    select coalesce(sum(total_ttc),0) ca, coalesce(sum(total_ht),0) ht, coalesce(sum(cout_total),0) cout, count(*) nb
    from ventes
    where statut <> 'annulee' and lieu_id in (${lieuxIn(ids)})
      and (date at time zone ${TZ})::date >= ${debut}::date and (date at time zone ${TZ})::date < ${fin}::date`);
  const x = r[0];
  return { ca: Number(x.ca), ht: Number(x.ht), cout: Number(x.cout), nb: Number(x.nb) };
}

/** Date du jour à Paris, au format AAAA-MM-JJ */
export function aujourdhuiParis() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const decaler = (s: string, { j = 0, m = 0, a = 0 }) => {
  const d = new Date(`${s}T00:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() + a, d.getUTCMonth() + m, d.getUTCDate() + j);
  return iso(d);
};

export async function kpis(ids: number[]) {
  const auj = aujourdhuiParis();
  const demain = decaler(auj, { j: 1 });
  const debutMois = `${auj.slice(0, 7)}-01`;
  const debutAnnee = `${auj.slice(0, 4)}-01-01`;
  const [jour, jourN1, mois, moisN1, annee, anneeN1] = await Promise.all([
    agreg(ids, auj, demain),
    agreg(ids, decaler(auj, { j: -7 }), decaler(auj, { j: -6 })),
    agreg(ids, debutMois, demain),
    agreg(ids, decaler(debutMois, { a: -1 }), decaler(demain, { a: -1 })),
    agreg(ids, debutAnnee, demain),
    agreg(ids, decaler(debutAnnee, { a: -1 }), decaler(demain, { a: -1 })),
  ]);
  return { jour, jourN1, mois, moisN1, annee, anneeN1, auj };
}

export async function caMensuel(ids: number[]) {
  const auj = aujourdhuiParis();
  const debut = decaler(`${auj.slice(0, 7)}-01`, { m: -12 });
  const rows = await db.execute<{ mois: string; canal: string; ca: string }>(sql`
    select to_char(date at time zone ${TZ}, 'YYYY-MM') mois, canal, sum(total_ttc) ca
    from ventes
    where statut <> 'annulee' and lieu_id in (${lieuxIn(ids)}) and (date at time zone ${TZ})::date >= ${debut}::date
    group by 1, 2 order by 1`);
  const parMois = new Map<string, Record<string, number>>();
  for (let i = 0; i <= 12; i++) parMois.set(decaler(debut, { m: i }).slice(0, 7), {});
  for (const r of rows) {
    const m = parMois.get(r.mois);
    if (m) m[r.canal] = Number(r.ca) / 100;
  }
  return [...parMois.entries()].map(([mois, v]) => ({
    mois,
    boutique: v.boutique ?? 0,
    eshop: v.eshop ?? 0,
    revendeur: v.revendeur ?? 0,
    hotel: v.hotel ?? 0,
    salon: v.salon ?? 0,
  }));
}

export async function caParLieu(ids: number[]) {
  const auj = aujourdhuiParis();
  const debutMois = `${auj.slice(0, 7)}-01`;
  const rows = await db.execute<{ id: number; nom: string; ca: string; nb: string }>(sql`
    select l.id, l.nom, coalesce(sum(v.total_ttc),0) ca, count(v.id) nb
    from lieux l
    left join ventes v on v.lieu_id = l.id and v.statut <> 'annulee' and (v.date at time zone ${TZ})::date >= ${debutMois}::date
    where l.id in (${lieuxIn(ids)})
    group by l.id, l.nom order by ca desc`);
  return rows.map((r) => ({ id: Number(r.id), nom: r.nom, ca: Number(r.ca), nb: Number(r.nb) }));
}

export async function topProduits(ids: number[], jours = 30) {
  const rows = await db.execute<{ produit: string; format: string; qte: string; ca: string }>(sql`
    select p.nom produit, va.format, sum(vl.quantite) qte, sum(vl.quantite * vl.prix_unitaire_ttc) ca
    from vente_lignes vl
    join ventes v on v.id = vl.vente_id
    join variantes va on va.id = vl.variante_id
    join produits p on p.id = va.produit_id
    where v.statut <> 'annulee' and v.lieu_id in (${lieuxIn(ids)}) and v.date >= now() - make_interval(days => ${jours})
    group by p.nom, va.format order by ca desc limit 8`);
  return rows.map((r) => ({ produit: r.produit, format: r.format, qte: Number(r.qte), ca: Number(r.ca) }));
}

export async function alertesStock(ids: number[]) {
  const rows = await db.execute<{ variante_id: number; produit: string; format: string; sku: string; lieu: string; quantite: number; seuil: number }>(sql`
    select va.id variante_id, p.nom produit, va.format, va.sku, l.nom lieu, coalesce(s.quantite,0) quantite, va.seuil_alerte seuil
    from variantes va
    join produits p on p.id = va.produit_id
    cross join lieux l
    left join stocks s on s.variante_id = va.id and s.lieu_id = l.id
    where va.actif and l.actif and l.type in ('boutique','atelier','eshop') and l.id in (${lieuxIn(ids)})
      and va.seuil_alerte > 0 and coalesce(s.quantite,0) < va.seuil_alerte
      and not exists (select 1 from nomenclatures n where n.kit_variante_id = va.id)
    order by (coalesce(s.quantite,0)::float / va.seuil_alerte), p.nom limit 12`);
  return rows.map((r) => ({ ...r, quantite: Number(r.quantite), seuil: Number(r.seuil) }));
}

export async function dernieresVentes(ids: number[], limite = 6) {
  return db.execute<{ id: number; numero: string; date: string; canal: string; total_ttc: number; client: string | null; lieu: string }>(sql`
    select v.id, v.numero, v.date, v.canal, v.total_ttc, c.nom client, l.nom lieu
    from ventes v left join clients c on c.id = v.client_id join lieux l on l.id = v.lieu_id
    where v.lieu_id in (${lieuxIn(ids)}) and v.statut <> 'annulee'
    order by v.date desc limit ${limite}`);
}

export async function enAttente() {
  const [c] = await db.execute<{ commandes: string; montant: string }>(sql`
    select count(*) commandes, coalesce(sum(total_ht),0) montant from commandes_achat where statut in ('envoyee','partielle')`);
  const [t] = await db.execute<{ transferts: string }>(sql`select count(*) transferts from transferts where statut = 'en_cours'`);
  const [f] = await db.execute<{ nb: string; montant: string }>(sql`
    select count(*) nb, coalesce(sum(total_ttc),0) montant from ventes where statut = 'a_payer'`);
  const [x] = await db.execute<{ a_relancer: number; composants: number; factures_fournisseurs: number }>(sql`
    select
      (select count(*) from commandes_achat where statut in ('envoyee','partielle')
        and ((confirmee_le is null and coalesce(envoyee_le, date) < now() - interval '3 days') or date_prevue < current_date)
        and (derniere_relance is null or derniere_relance < now() - interval '3 days'))::int a_relancer,
      (select count(*) from composants c where c.actif and coalesce((select sum(quantite) from stocks_composants s where s.composant_id = c.id), 0) < c.seuil_alerte)::int composants,
      (select count(*) from documents_fournisseurs where type = 'facture' and not payee and echeance < current_date)::int factures_fournisseurs`);
  return {
    commandes: Number(c.commandes), montantCommandes: Number(c.montant), transferts: Number(t.transferts),
    impayes: Number(f.nb), montantImpayes: Number(f.montant),
    aRelancer: Number(x.a_relancer), composants: Number(x.composants), facturesFournisseurs: Number(x.factures_fournisseurs),
  };
}

/** Ce qui est à lancer : réassorts dus sous 7 jours, devis envoyés en attente de réponse, brouillons de commandes à envoyer. */
export async function aLancer() {
  const [reassorts, [x]] = await Promise.all([
    db.execute<{ id: number; client: string; article: string; quantite: number; prochaine: string; automatique: boolean }>(sql`
      select r.id, c.nom client, p.nom || ' · ' || v.format article, r.quantite, r.prochaine_date::text prochaine, r.automatique
      from reassorts r join clients c on c.id = r.client_id join variantes v on v.id = r.variante_id join produits p on p.id = v.produit_id
      where r.actif and r.prochaine_date <= current_date + 7 order by r.prochaine_date limit 6`),
    db.execute<{ devis: number; devis_montant: number; brouillons: number }>(sql`
      select (select count(*) from devis where statut = 'envoye')::int devis,
        (select coalesce(sum(total_ht), 0) from devis where statut = 'envoye')::int devis_montant,
        (select count(*) from commandes_achat where statut = 'brouillon')::int brouillons`),
  ]);
  return { reassorts, ...x };
}

/** Derniers mouvements de stock des lieux visibles : ventes, réceptions, fabrications, transferts, inventaires. */
export async function derniersMouvements(lieuIds: number[]) {
  if (!lieuIds.length) return [];
  return db.execute<{ id: number; date: string; type: string; quantite: number; article: string; lieu: string; reference: string | null }>(sql`
    select m.id, m.date, m.type, m.quantite, p.nom || ' · ' || v.format article, l.nom lieu, m.reference
    from mouvements m join variantes v on v.id = m.variante_id join produits p on p.id = v.produit_id join lieux l on l.id = m.lieu_id
    where m.lieu_id in ${sql`(${sql.join(lieuIds.map((i) => sql`${i}`), sql`, `)})`} and m.type <> 'echantillon' and m.quantite <> 0
    order by m.date desc, m.id desc limit 8`);
}
