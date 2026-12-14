import Link from "next/link";
import type { Metadata } from "next";
import { sql } from "drizzle-orm";
import { ArrowLeftRight, ClipboardList } from "lucide-react";
import { db } from "@/db";
import { requirePermission } from "@/lib/guard";
import { dateCourte, eur, eur0, num } from "@/lib/format";
import { Carte, PageHeader, Pastille, Vide } from "@/components/ui";
import { FormAction } from "@/components/form-action";
import { relancerFacture } from "@/actions/revendeurs";

export const metadata: Metadata = { title: "Revendeurs et dépôts" };

export default async function DepotsPage() {
  await requirePermission("depots");
  const [revendeurs, depots, impayes] = await Promise.all([
    db.execute<{ id: number; nom: string; ville: string | null; email: string | null; ca12: number; nb12: number; du: number; en_retard: number; derniere: string | null }>(sql`
      select c.id, c.nom, c.ville, c.email,
        coalesce(sum(v.total_ht) filter (where v.statut <> 'annulee' and v.date > now() - interval '12 months'), 0)::int ca12,
        count(v.id) filter (where v.statut <> 'annulee' and v.date > now() - interval '12 months')::int nb12,
        coalesce(sum(v.total_ttc) filter (where v.statut = 'a_payer'), 0)::int du,
        coalesce(sum(v.total_ttc) filter (where v.statut = 'a_payer' and v.echeance < current_date), 0)::int en_retard,
        max(v.date) derniere
      from clients c left join ventes v on v.client_id = c.id and v.canal = 'revendeur'
      where c.est_revendeur group by c.id order by ca12 desc`),
    db.execute<{ id: number; nom: string; ville: string | null; revendeur: string | null; unites: number; valeur: number; derniere_vente: string | null }>(sql`
      select l.id, l.nom, l.ville, c.nom revendeur,
        coalesce((select sum(s.quantite) from stocks s where s.lieu_id = l.id), 0)::int unites,
        coalesce((select sum(s.quantite * coalesce(v.prix_revendeur_ht, 0)) from stocks s join variantes v on v.id = s.variante_id where s.lieu_id = l.id), 0)::int valeur,
        (select max(date) from ventes where lieu_id = l.id and statut <> 'annulee') derniere_vente
      from lieux l left join clients c on c.id = l.client_id
      where l.type = 'depot_revendeur' and l.actif order by l.nom`),
    db.execute<{ id: number; numero_facture: string; date: string; echeance: string | null; total_ttc: number; client: string | null; relances: number }>(sql`
      select v.id, v.numero_facture, v.date, v.echeance, v.total_ttc, c.nom client,
        (select count(*) from journal j where j.action = 'relance_facture' and (j.details->>'venteId')::int = v.id)::int relances
      from ventes v left join clients c on c.id = v.client_id
      where v.statut = 'a_payer' and v.numero_facture is not null order by v.echeance nulls last`),
  ]);
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const totalDu = impayes.reduce((s, i) => s + i.total_ttc, 0);
  const enRetard = impayes.filter((i) => i.echeance && i.echeance < aujourdhui);

  return (
    <>
      <PageHeader
        surtitre="Commerce"
        titre="Revendeurs et dépôts"
        description="Concept-stores et parfumeries partenaires : ventes, factures, impayés et stock confié en dépôt-vente. Le revendeur déclare ses ventes, le logiciel facture et sort le stock du dépôt."
        actions={
          <>
            <Link href="/transferts/nouveau" className="btn-secondaire"><ArrowLeftRight size={16} /> Réassort d&apos;un dépôt</Link>
            <Link href="/depots/releve" className="btn-primaire"><ClipboardList size={16} /> Saisir un relevé de ventes</Link>
          </>
        }
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="carte p-5"><p className="surtitre">CA revendeurs 12 mois</p><p className="mt-2 font-display text-4xl">{eur0(revendeurs.reduce((s, r) => s + r.ca12, 0))}</p><p className="text-xs text-gris">HT</p></div>
        <div className="carte p-5"><p className="surtitre">À encaisser</p><p className="mt-2 font-display text-4xl">{eur0(totalDu)}</p><p className="text-xs text-gris">{impayes.length} facture(s) TTC</p></div>
        <div className="carte p-5"><p className="surtitre">Échues</p><p className={`mt-2 font-display text-4xl ${enRetard.length ? "text-rouge" : ""}`}>{eur0(enRetard.reduce((s, i) => s + i.total_ttc, 0))}</p><p className="text-xs text-gris">{enRetard.length} facture(s) en retard</p></div>
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <Carte titre="Revendeurs" padding={false}>
          {revendeurs.length === 0 ? <Vide titre="Aucun revendeur" texte="Cochez « revendeur » sur une fiche client." /> : (
            <table className="tableau">
              <thead><tr><th>Revendeur</th><th className="text-right">CA 12 mois HT</th><th className="text-right">Dû</th></tr></thead>
              <tbody>
                {revendeurs.map((r) => (
                  <tr key={r.id}>
                    <td><Link href={`/ventes?canal=revendeur&q=${encodeURIComponent(r.nom)}`} className="hover:text-or">{r.nom}</Link><p className="text-xs text-gris">{[r.ville, `${r.nb12} commande(s)`, r.derniere ? `dernière le ${dateCourte(r.derniere)}` : null].filter(Boolean).join(" · ")}</p></td>
                    <td className="text-right">{eur(r.ca12)}</td>
                    <td className="text-right">{r.du ? <Pastille ton={r.en_retard ? "rouge" : "ambre"}>{eur(r.du)}</Pastille> : <span className="text-gris">–</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Carte>
        <Carte titre="Dépôts-ventes" padding={false}>
          {depots.length === 0 ? <Vide titre="Aucun dépôt" texte="Créez un lieu de type « Dépôt revendeur » dans Paramètres et rattachez-le au revendeur." /> : (
            <table className="tableau">
              <thead><tr><th>Dépôt</th><th className="text-right">Unités</th><th className="text-right">Valeur (prix revendeur)</th></tr></thead>
              <tbody>
                {depots.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <Link href={`/depots/releve?lieu=${d.id}`} className="hover:text-or">{d.nom}</Link>
                      <p className="text-xs text-gris">{d.revendeur ?? <span className="text-rouge">aucun revendeur rattaché</span>}{d.derniere_vente ? ` · dernier relevé le ${dateCourte(d.derniere_vente)}` : " · aucun relevé"}</p>
                    </td>
                    <td className="text-right">{num(d.unites)}</td>
                    <td className="text-right">{eur(d.valeur)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Carte>
      </div>
      <Carte titre="Factures à encaisser" padding={false} className="mt-6">
        {impayes.length === 0 ? <Vide titre="Tout est réglé" /> : (
          <div className="overflow-x-auto">
            <table className="tableau">
              <thead><tr><th>Facture</th><th>Revendeur</th><th>Échéance</th><th className="text-right">Montant TTC</th><th /></tr></thead>
              <tbody>
                {impayes.map((i) => {
                  const retard = i.echeance && i.echeance < aujourdhui;
                  return (
                    <tr key={i.id}>
                      <td><Link href={`/ventes/${i.id}`} className="font-medium hover:text-or">{i.numero_facture}</Link><p className="text-xs text-gris">{dateCourte(i.date)}</p></td>
                      <td>{i.client ?? "–"}</td>
                      <td className={retard ? "text-rouge" : "text-gris"}>{i.echeance ? dateCourte(i.echeance) : "–"}{i.relances ? <p className="text-xs text-gris">{i.relances} relance(s)</p> : null}</td>
                      <td className="text-right font-medium">{eur(i.total_ttc)}</td>
                      <td className="text-right">
                        <FormAction action={relancerFacture} bouton="Relancer" boutonClass="btn-discret text-sm"><input type="hidden" name="id" value={i.id} /></FormAction>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Carte>
    </>
  );
}
