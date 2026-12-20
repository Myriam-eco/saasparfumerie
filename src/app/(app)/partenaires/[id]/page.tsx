import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { desc, eq, sql } from "drizzle-orm";
import { Plus } from "lucide-react";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { CANAL_LABELS, PIPELINE, STATUT_VENTE, TYPES_ACTIVITE, TYPE_CLIENT, dateCourte, dateHeure, eur, eur0, num } from "@/lib/format";
import { Carte, PageHeader, Pastille } from "@/components/ui";
import { FormAction } from "@/components/form-action";
import { actionFaite, ajouterActivite, enregistrerPartenaire } from "@/actions/partenaires";
import { ChampsPartenaire } from "../champs";
import { STATUT_DEVIS } from "../../hotels/statuts";

export const metadata: Metadata = { title: "Partenaire" };

export default async function PartenairePage({ params }: PageProps<"/partenaires/[id]">) {
  const user = await requirePermission("developpement");
  const id = Number((await params).id);
  const [c] = await db.select().from(schema.clients).where(eq(schema.clients.id, id));
  if (!c || c.type === "particulier") notFound();
  const [activites, ventes, devis, sellout, evenements, [k]] = await Promise.all([
    db.select().from(schema.activitesPartenaires).where(eq(schema.activitesPartenaires.clientId, id)).orderBy(desc(schema.activitesPartenaires.date)).limit(50),
    db.select().from(schema.ventes).where(eq(schema.ventes.clientId, id)).orderBy(desc(schema.ventes.date)).limit(30),
    db.select().from(schema.devis).where(eq(schema.devis.clientId, id)).orderBy(desc(schema.devis.date)),
    db.execute<{ article: string; quantite: number; stock: number | null; fin: string }>(sql`
      select p.nom || ' · ' || v.format article, s.quantite_vendue quantite, s.stock_restant stock, s.periode_fin::text fin
      from sellout_revendeurs s join variantes v on v.id = s.variante_id join produits p on p.id = v.produit_id
      where s.client_id = ${id} order by s.periode_fin desc, p.nom limit 30`),
    db.execute<{ id: number; nom: string }>(sql`select id, nom from evenements order by date_debut desc`),
    db.execute<{ ca: number; marge: number; du: number }>(sql`
      select coalesce(sum(total_ht) filter (where date > now() - interval '12 months'), 0)::int ca,
        coalesce(sum(total_ht - cout_total) filter (where date > now() - interval '12 months'), 0)::int marge,
        coalesce(sum(total_ttc) filter (where statut = 'a_payer'), 0)::int du
      from ventes where client_id = ${id} and statut <> 'annulee'`),
  ]);
  const ouverte = activites.find((a) => a.dateProchaineAction);
  const statut = PIPELINE[c.pipelineStatut ?? "prospect"];

  return (
    <>
      <PageHeader
        surtitre={<Link href="/partenaires" className="hover:text-or">Partenaires</Link>}
        titre={c.nom}
        description={<>{TYPE_CLIENT[c.type]}{c.ville ? ` · ${c.ville}` : ""}{c.pays ? ` · ${c.pays}` : ""}{c.contact ? ` · ${c.contact}` : ""}{c.dateSignature ? ` · client depuis le ${dateCourte(c.dateSignature)}` : ""}</>}
        actions={<><Pastille ton={statut.ton}>{statut.label}</Pastille>{can(user.role, "b2b") && <Link href={`/hotels/devis/nouveau?client=${c.id}`} className="btn-primaire"><Plus size={16} /> Devis</Link>}</>}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="carte p-5"><p className="surtitre">CA HT 12 mois</p><p className="mt-2 font-display text-4xl">{eur0(k.ca)}</p></div>
        {can(user.role, "voir_marges") && <div className="carte p-5"><p className="surtitre">Marge 12 mois</p><p className="mt-2 font-display text-4xl">{eur0(k.marge)}</p></div>}
        <div className="carte p-5"><p className="surtitre">Reste à encaisser</p><p className={`mt-2 font-display text-4xl ${k.du ? "text-ambre" : ""}`}>{eur0(k.du)}</p></div>
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Carte titre="Échanges">
            {ouverte && (
              <div className="mb-4 flex items-center justify-between gap-3 rounded-xl bg-ambre-pale px-4 py-3 text-sm text-ambre">
                <span>Prochaine action : {ouverte.prochaineAction ?? "à définir"} · {dateCourte(ouverte.dateProchaineAction!)}</span>
                <form action={actionFaite}><input type="hidden" name="id" value={ouverte.id} /><button className="btn-discret">Fait</button></form>
              </div>
            )}
            <FormAction action={ajouterActivite} bouton="Enregistrer l'échange" className="mb-5 grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="clientId" value={c.id} />
              <div><label className="etiquette" htmlFor="typeAct">Type</label><select id="typeAct" name="type" className="champ">{TYPES_ACTIVITE.map((t) => <option key={t}>{t}</option>)}</select></div>
              <div className="sm:col-span-2"><label className="etiquette" htmlFor="note">Compte rendu</label><textarea id="note" name="note" rows={2} required className="champ" /></div>
              <div><label className="etiquette" htmlFor="prochaineAction">Prochaine action</label><input id="prochaineAction" name="prochaineAction" className="champ" placeholder="Rappeler, envoyer des échantillons…" /></div>
              <div><label className="etiquette" htmlFor="dateProchaineAction">Pour le</label><input id="dateProchaineAction" name="dateProchaineAction" type="date" className="champ" /></div>
            </FormAction>
            <ul className="space-y-3 border-t border-ivoire-2 pt-4">
              {activites.length === 0 && <li className="text-sm text-gris">Aucun échange enregistré.</li>}
              {activites.map((a) => (
                <li key={a.id} className="text-sm"><span className="text-xs text-gris">{dateHeure(a.date)} · {a.type}</span><p>{a.note}</p></li>
              ))}
            </ul>
          </Carte>
          <Carte titre="Commandes et factures" padding={false}>
            {ventes.length === 0 ? <p className="p-5 text-sm text-gris">Aucune commande.</p> : (
              <table className="tableau">
                <thead><tr><th>Commande</th><th>Date</th><th>Canal</th><th className="text-right">HT</th><th>Statut</th></tr></thead>
                <tbody>
                  {ventes.map((v) => (
                    <tr key={v.id}>
                      <td><Link href={`/ventes/${v.id}`} className="hover:text-or">{v.numero}</Link>{v.numeroFacture && <p className="text-xs text-gris-clair">{v.numeroFacture}</p>}</td>
                      <td className="text-sm">{dateCourte(v.date)}</td><td className="text-sm">{CANAL_LABELS[v.canal]}</td><td className="text-right">{eur(v.totalHt)}</td>
                      <td><Pastille ton={STATUT_VENTE[v.statut].ton}>{STATUT_VENTE[v.statut].label}</Pastille></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Carte>
          {sellout.length > 0 && (
            <Carte titre="Ventes déclarées par le revendeur" padding={false}>
              <table className="tableau">
                <thead><tr><th>Article</th><th>Période jusqu&apos;au</th><th className="text-right">Vendus</th><th className="text-right">Stock restant</th></tr></thead>
                <tbody>{sellout.map((s, i) => <tr key={i}><td>{s.article}</td><td className="text-sm">{dateCourte(s.fin)}</td><td className="text-right">{num(s.quantite)}</td><td className="text-right">{s.stock == null ? "–" : num(s.stock)}</td></tr>)}</tbody>
              </table>
            </Carte>
          )}
        </div>
        <div className="space-y-6">
          {devis.length > 0 && (
            <Carte titre="Devis" padding={false}>
              <ul className="divide-y divide-ivoire-2">
                {devis.map((d) => <li key={d.id} className="flex items-center justify-between px-5 py-3 text-sm"><Link href={`/hotels/devis/${d.id}`} className="hover:text-or">{d.numero} · {eur(d.totalHt)}</Link><Pastille ton={STATUT_DEVIS[d.statut].ton}>{STATUT_DEVIS[d.statut].label}</Pastille></li>)}
              </ul>
            </Carte>
          )}
          <Carte titre="Fiche">
            <FormAction action={enregistrerPartenaire} bouton="Enregistrer"><ChampsPartenaire v={c} evenements={evenements} /></FormAction>
          </Carte>
        </div>
      </div>
    </>
  );
}
