import Link from "next/link";
import type { Metadata } from "next";
import { sql } from "drizzle-orm";
import { Download } from "lucide-react";
import { db } from "@/db";
import { requirePermission } from "@/lib/guard";
import { CANAL_LABELS, dateCourte, eur, eur0, percent } from "@/lib/format";
import { Carte, PageHeader, Pastille, Vide } from "@/components/ui";
import { SelecteurPeriode } from "./periode";

export const metadata: Metadata = { title: "Finance" };

const valide = (v: string | undefined) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

export default async function FinancePage({ searchParams }: PageProps<"/finance">) {
  await requirePermission("finance");
  const sp = (await searchParams) as Record<string, string | undefined>;
  const auj = new Date();
  const debut = valide(sp.debut) ?? `${auj.getFullYear()}-01-01`;
  const fin = valide(sp.fin) ?? auj.toISOString().slice(0, 10);
  const qs = `debut=${debut}&fin=${fin}`;

  const [parSociete, parMois, creances, dettes, societes] = await Promise.all([
    db.execute<{ id: number | null; nom: string | null; siren: string | null; ht: number; ttc: number; cout: number; nb: number }>(sql`
      select s.id, s.nom, s.siren, coalesce(sum(v.total_ht), 0)::int ht, coalesce(sum(v.total_ttc), 0)::int ttc, coalesce(sum(v.cout_total), 0)::int cout, count(v.id)::int nb
      from ventes v join lieux l on l.id = v.lieu_id left join societes s on s.id = l.societe_id
      where v.statut <> 'annulee' and (v.date at time zone 'Europe/Paris')::date between ${debut}::date and ${fin}::date
      group by s.id order by s.id`),
    db.execute<{ mois: string; canal: keyof typeof CANAL_LABELS; ht: number }>(sql`
      select to_char(date_trunc('month', v.date at time zone 'Europe/Paris'), 'YYYY-MM') mois, v.canal, sum(v.total_ht)::int ht
      from ventes v where v.statut <> 'annulee' and (v.date at time zone 'Europe/Paris')::date between ${debut}::date and ${fin}::date
      group by 1, 2 order by 1`),
    db.execute<{ total: number; echu: number; nb: number }>(sql`
      select coalesce(sum(total_ttc), 0)::int total, coalesce(sum(total_ttc) filter (where echeance < current_date), 0)::int echu, count(*)::int nb from ventes where statut = 'a_payer'`),
    db.execute<{ id: number; fournisseur: string; fournisseur_id: number; nom: string; montant_ht: number | null; echeance: string | null }>(sql`
      select d.id, f.nom fournisseur, f.id fournisseur_id, d.nom, d.montant_ht, d.echeance
      from documents_fournisseurs d join fournisseurs f on f.id = d.fournisseur_id where d.type = 'facture' and not d.payee order by d.echeance nulls last`),
    db.execute<{ id: number; nom: string }>(sql`select id, nom from societes order by id`),
  ]);
  const ht = parSociete.reduce((s, r) => s + r.ht, 0);
  const ttc = parSociete.reduce((s, r) => s + r.ttc, 0);
  const cout = parSociete.reduce((s, r) => s + r.cout, 0);
  const totalDettes = dettes.reduce((s, d) => s + Math.round((d.montant_ht ?? 0) * 1.2), 0);
  const mois = [...new Set(parMois.map((m) => m.mois))];
  const canaux = Object.keys(CANAL_LABELS) as (keyof typeof CANAL_LABELS)[];
  const val = (m: string, c: string) => parMois.find((x) => x.mois === m && x.canal === c)?.ht ?? 0;
  const auj10 = auj.toISOString().slice(0, 10);

  return (
    <>
      <PageHeader
        surtitre="Pilotage"
        titre="Finance"
        description="Chiffre d'affaires, TVA collectée par société, créances et dettes, et exports pour l'expert-comptable."
        actions={<SelecteurPeriode debut={debut} fin={fin} />}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="carte p-5"><p className="surtitre">CA HT</p><p className="mt-2 font-display text-4xl">{eur0(ht)}</p><p className="text-xs text-gris">du {dateCourte(debut)} au {dateCourte(fin)}</p></div>
        <div className="carte p-5"><p className="surtitre">Marge brute</p><p className="mt-2 font-display text-4xl">{eur0(ht - cout)}</p><p className="text-xs text-gris">{ht ? percent((ht - cout) / ht) : "–"} du CA HT</p></div>
        <Link href="/depots" className="carte p-5 hover:border-or"><p className="surtitre">À encaisser (clients)</p><p className="mt-2 font-display text-4xl">{eur0(creances[0].total)}</p><p className={`text-xs ${creances[0].echu ? "text-rouge" : "text-gris"}`}>{eur0(creances[0].echu)} échus</p></Link>
        <div className="carte p-5"><p className="surtitre">À payer (fournisseurs)</p><p className="mt-2 font-display text-4xl">{eur0(totalDettes)}</p><p className="text-xs text-gris">{dettes.length} facture(s) TTC</p></div>
      </div>
      <div className="grid gap-6 xl:grid-cols-5">
        <Carte titre="TVA collectée par société" padding={false} className="xl:col-span-3">
          <table className="tableau">
            <thead><tr><th>Société</th><th className="text-right">Ventes</th><th className="text-right">CA HT</th><th className="text-right">TVA 20 %</th><th className="text-right">CA TTC</th></tr></thead>
            <tbody>
              {parSociete.map((s) => (
                <tr key={s.id ?? 0}>
                  <td>{s.nom ?? "Sans société"}{s.siren && <p className="text-xs text-gris">SIREN {s.siren}</p>}</td>
                  <td className="text-right text-gris">{s.nb}</td>
                  <td className="text-right">{eur(s.ht)}</td>
                  <td className="text-right font-medium">{eur(s.ttc - s.ht)}</td>
                  <td className="text-right">{eur(s.ttc)}</td>
                </tr>
              ))}
              <tr><td className="font-medium">Total</td><td /><td className="text-right">{eur(ht)}</td><td className="text-right font-display text-xl">{eur(ttc - ht)}</td><td className="text-right">{eur(ttc)}</td></tr>
            </tbody>
          </table>
          <p className="border-t border-ivoire-2 px-5 py-3 text-xs text-gris">Chaque vente est rattachée à la société du lieu où elle a été faite (boutique : Gamalion Paris ; e-shop, atelier et revendeurs : Parfums Maison Gamalion).</p>
        </Carte>
        <Carte titre="Exports comptables" className="xl:col-span-2">
          <ul className="space-y-3 text-sm">
            <li className="flex items-center justify-between gap-3"><span>Journal des ventes (CSV)</span><a className="btn-secondaire" href={`/api/exports/ventes?${qs}`}><Download size={16} /> Télécharger</a></li>
            <li className="flex items-center justify-between gap-3"><span>Factures fournisseurs (CSV)</span><a className="btn-secondaire" href={`/api/exports/achats?${qs}`}><Download size={16} /> Télécharger</a></li>
            {societes.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3"><span>FEC {s.nom}</span><a className="btn-secondaire" href={`/api/exports/fec?${qs}&societe=${s.id}`}><Download size={16} /> FEC</a></li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-gris">
            Le FEC de chaque société reprend ses ventes (caisse et e-shop agrégées par jour, factures détaillées : comptes 411, 707, 44571) et les factures fournisseurs des commandes livrées dans ses lieux (607, 44566, 401). À faire valider par l&apos;expert-comptable.
            Facturation électronique : réception obligatoire depuis septembre 2026, émission en septembre 2027 pour les PME, via une plateforme agréée à brancher sur ces exports.
          </p>
        </Carte>
      </div>
      <Carte titre="CA HT par mois et par canal" padding={false} className="mt-6">
        {mois.length === 0 ? <Vide titre="Aucune vente sur la période" /> : (
          <div className="overflow-x-auto">
            <table className="tableau">
              <thead><tr><th>Mois</th>{canaux.map((c) => <th key={c} className="text-right">{CANAL_LABELS[c]}</th>)}<th className="text-right">Total</th></tr></thead>
              <tbody>
                {mois.map((m) => (
                  <tr key={m}>
                    <td className="capitalize">{new Date(`${m}-01T12:00:00`).toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}</td>
                    {canaux.map((c) => <td key={c} className="text-right text-gris">{val(m, c) ? eur0(val(m, c)) : "–"}</td>)}
                    <td className="text-right font-medium">{eur0(canaux.reduce((s, c) => s + val(m, c), 0))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Carte>
      <Carte titre="Factures fournisseurs à payer" padding={false} className="mt-6">
        {dettes.length === 0 ? <Vide titre="Rien à payer" texte="Les factures déposées sur les fiches fournisseurs apparaissent ici." /> : (
          <table className="tableau">
            <thead><tr><th>Fournisseur</th><th>Document</th><th>Échéance</th><th className="text-right">Montant TTC</th></tr></thead>
            <tbody>
              {dettes.map((d) => (
                <tr key={d.id}>
                  <td><Link href={`/fournisseurs/${d.fournisseur_id}`} className="hover:text-or">{d.fournisseur}</Link></td>
                  <td><a href={`/api/documents/${d.id}`} target="_blank" rel="noreferrer" className="text-sm hover:text-or">{d.nom}</a></td>
                  <td>{d.echeance ? (d.echeance < auj10 ? <Pastille ton="rouge">{dateCourte(d.echeance)}</Pastille> : dateCourte(d.echeance)) : "–"}</td>
                  <td className="text-right">{d.montant_ht != null ? eur(Math.round(d.montant_ht * 1.2)) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Carte>
    </>
  );
}
