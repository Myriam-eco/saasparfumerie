import Link from "next/link";
import type { Metadata } from "next";
import { sql } from "drizzle-orm";
import { Plus } from "lucide-react";
import { db } from "@/db";
import { requirePermission } from "@/lib/guard";
import { optionsVariantes } from "@/lib/queries/catalogue";
import { PIPELINE, jourIso, dateCourte, eur, eur0, num, percent } from "@/lib/format";
import { Carte, Onglets, PageHeader, Pastille, Vide } from "@/components/ui";
import { FormAction } from "@/components/form-action";
import { arreterReassort, basculerAutomatique, creerReassort, genererReassort } from "@/actions/b2b";
import { STATUT_DEVIS } from "./statuts";

export const metadata: Metadata = { title: "Hôtels et devis" };

export default async function HotelsPage({ searchParams }: PageProps<"/hotels">) {
  await requirePermission("b2b");
  const sp = (await searchParams) as Record<string, string | undefined>;
  const onglet = sp.onglet === "reassorts" || sp.onglet === "clients" ? sp.onglet : "devis";

  const [[k], devis, reassorts, clients, variantes] = await Promise.all([
    db.execute<{ ca_hotels: number; ca_b2b: number; en_cours: number; nb_en_cours: number; acceptes: number; clos: number; reassorts_30j: number; impayes: number }>(sql`
      select
        (select coalesce(sum(total_ht), 0) from ventes where canal = 'hotel' and statut <> 'annulee' and date > now() - interval '12 months')::int ca_hotels,
        (select coalesce(sum(total_ht), 0) from ventes where canal in ('hotel', 'revendeur') and statut <> 'annulee' and date > now() - interval '12 months')::int ca_b2b,
        (select coalesce(sum(total_ht), 0) from devis where statut in ('brouillon', 'envoye') and date + make_interval(days => validite_jours) >= now())::int en_cours,
        (select count(*) from devis where statut in ('brouillon', 'envoye') and date + make_interval(days => validite_jours) >= now())::int nb_en_cours,
        (select count(*) from devis where statut = 'accepte' and date > now() - interval '12 months')::int acceptes,
        (select count(*) from devis where date > now() - interval '12 months' and (statut in ('accepte', 'refuse') or (statut = 'envoye' and date + make_interval(days => validite_jours) < now())))::int clos,
        (select coalesce(sum(quantite * prix_unitaire_ht), 0) from reassorts where actif and prochaine_date <= current_date + 30)::int reassorts_30j,
        (select coalesce(sum(total_ttc), 0) from ventes where canal = 'hotel' and statut = 'a_payer')::int impayes`),
    db.execute<{ id: number; numero: string; date: string; statut: keyof typeof STATUT_DEVIS; total_ht: number; objet: string | null; client: string; client_id: number; expire: boolean }>(sql`
      select d.id, d.numero, d.date, d.statut, d.total_ht, d.objet, c.nom client, c.id client_id,
        (d.statut = 'envoye' and d.date + make_interval(days => d.validite_jours) < now()) expire
      from devis d join clients c on c.id = d.client_id order by d.date desc limit 100`),
    db.execute<{ id: number; client: string; client_id: number; type: string; article: string; quantite: number; prix: number; frequence: number; prochaine: string; actif: boolean; automatique: boolean }>(sql`
      select r.id, c.nom client, c.id client_id, c.type, p.nom || ' · ' || v.format article, r.quantite, r.prix_unitaire_ht prix, r.frequence_jours frequence, r.prochaine_date::text prochaine, r.actif, r.automatique
      from reassorts r join clients c on c.id = r.client_id join variantes v on v.id = r.variante_id join produits p on p.id = v.produit_id
      where r.actif order by r.prochaine_date`),
    db.execute<{ id: number; nom: string; ville: string | null; pays: string | null; pipeline_statut: string | null; ca: number; nb: number; derniere: string | null; diffuseurs: number }>(sql`
      select c.id, c.nom, c.ville, c.pays, c.pipeline_statut,
        coalesce((select sum(total_ht) from ventes v where v.client_id = c.id and v.statut <> 'annulee' and v.date > now() - interval '12 months'), 0)::int ca,
        (select count(*) from ventes v where v.client_id = c.id and v.statut <> 'annulee')::int nb,
        (select max(date)::text from ventes v where v.client_id = c.id and v.statut <> 'annulee') derniere,
        coalesce((select sum(vl.quantite) from vente_lignes vl join ventes v on v.id = vl.vente_id join variantes va on va.id = vl.variante_id join produits p on p.id = va.produit_id
          where v.client_id = c.id and v.statut <> 'annulee' and p.nom ilike 'diffuseur%'), 0)::int diffuseurs
      from clients c where c.type = 'hotel' order by ca desc, c.nom`),
    onglet === "reassorts" ? optionsVariantes() : Promise.resolve([]),
  ]);
  const conversion = k.clos ? k.acceptes / k.clos : null;
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const dans7 = jourIso(7);

  return (
    <>
      <PageHeader
        surtitre="Commerce"
        titre="Hôtels et devis"
        description="Devis, commandes et réassorts des hôtels et des clients professionnels. Un devis accepté devient une commande facturée ; les réassorts programmés (recharges de diffuseurs) se génèrent en un clic."
        actions={<Link href="/hotels/devis/nouveau" className="btn-primaire"><Plus size={16} /> Nouveau devis</Link>}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="carte p-5"><p className="surtitre">CA hôtels (12 mois)</p><p className="mt-2 font-display text-4xl">{eur0(k.ca_hotels)}</p><p className="mt-1 text-xs text-gris">{eur0(k.ca_b2b)} avec les revendeurs</p></div>
        <div className="carte p-5"><p className="surtitre">Devis en cours</p><p className="mt-2 font-display text-4xl">{eur0(k.en_cours)}</p><p className="mt-1 text-xs text-gris">{num(k.nb_en_cours)} devis</p></div>
        <div className="carte p-5"><p className="surtitre">Taux de transformation</p><p className="mt-2 font-display text-4xl">{conversion == null ? "–" : percent(conversion)}</p><p className="mt-1 text-xs text-gris">devis acceptés sur 12 mois</p></div>
        <div className="carte p-5"><p className="surtitre">Réassorts sous 30 jours</p><p className="mt-2 font-display text-4xl">{eur0(k.reassorts_30j)}</p><p className="mt-1 text-xs text-gris">{eur0(k.impayes)} TTC de factures hôtels à encaisser</p></div>
      </div>
      <Onglets items={[{ href: "/hotels", label: "Devis" }, { href: "/hotels?onglet=reassorts", label: `Réassorts (${reassorts.length})` }, { href: "/hotels?onglet=clients", label: `Hôtels (${clients.length})` }]} actif={onglet === "devis" ? "/hotels" : `/hotels?onglet=${onglet}`} />

      {onglet === "devis" && (
        <Carte padding={false}>
          {devis.length === 0 ? <Vide titre="Aucun devis" action={<Link href="/hotels/devis/nouveau" className="btn-primaire">Créer un devis</Link>} /> : (
            <table className="tableau">
              <thead><tr><th>Devis</th><th>Client</th><th>Date</th><th className="text-right">Total HT</th><th>Statut</th></tr></thead>
              <tbody>
                {devis.map((d) => {
                  const s = STATUT_DEVIS[d.expire ? "expire" : d.statut];
                  return (
                    <tr key={d.id}>
                      <td><Link href={`/hotels/devis/${d.id}`} className="font-medium hover:text-or">{d.numero}</Link>{d.objet && <p className="text-xs text-gris-clair">{d.objet}</p>}</td>
                      <td><Link href={`/partenaires/${d.client_id}`} className="hover:text-or">{d.client}</Link></td>
                      <td className="text-sm">{dateCourte(d.date)}</td>
                      <td className="text-right">{eur(d.total_ht)}</td>
                      <td><Pastille ton={s.ton}>{s.label}</Pastille></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Carte>
      )}

      {onglet === "reassorts" && (
        <div className="grid gap-6 xl:grid-cols-3">
          <Carte padding={false} className="xl:col-span-2">
            {reassorts.length === 0 ? <Vide titre="Aucun réassort programmé" texte="Programmez par exemple l'envoi de recharges de diffuseurs tous les 30 jours à un hôtel." /> : (
              <table className="tableau">
                <thead><tr><th>Client</th><th>Article</th><th className="text-right">Montant HT</th><th>Prochain envoi</th><th></th></tr></thead>
                <tbody>
                  {reassorts.map((r) => (
                    <tr key={r.id}>
                      <td><Link href={`/partenaires/${r.client_id}`} className="hover:text-or">{r.client}</Link></td>
                      <td>{num(r.quantite)} × {r.article}<p className="text-xs text-gris-clair">tous les {r.frequence} jours</p>
                        <form action={basculerAutomatique} className="mt-1"><input type="hidden" name="id" value={r.id} /><input type="hidden" name="automatique" value={r.automatique ? "0" : "1"} />
                          <button className="text-xs text-or hover:underline">{r.automatique ? "Automatique : commandé et facturé à la date · désactiver" : "Manuel · passer en automatique"}</button></form></td>
                      <td className="text-right">{eur(r.quantite * r.prix)}</td>
                      <td>{r.prochaine < aujourdhui ? <Pastille ton="rouge">En retard · {dateCourte(r.prochaine)}</Pastille> : r.prochaine <= dans7 ? <Pastille ton="ambre">{dateCourte(r.prochaine)}</Pastille> : dateCourte(r.prochaine)}</td>
                      <td className="text-right">
                        <div className="flex items-center justify-end gap-2">
                          <FormAction action={genererReassort} bouton="Générer la commande" boutonClass="btn-secondaire"><input type="hidden" name="id" value={r.id} /></FormAction>
                          <form action={arreterReassort}><input type="hidden" name="id" value={r.id} /><button className="btn-discret" title="Arrêter ce réassort">Arrêter</button></form>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Carte>
          <Carte titre="Programmer un réassort" className="h-fit">
            <FormAction action={creerReassort} bouton="Programmer" className="space-y-3">
              <div>
                <label className="etiquette" htmlFor="clientId">Client</label>
                <select id="clientId" name="clientId" required className="champ"><option value="">Choisir…</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}</select>
              </div>
              <div>
                <label className="etiquette" htmlFor="varianteId">Article</label>
                <select id="varianteId" name="varianteId" required className="champ"><option value="">Choisir…</option>{variantes.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}</select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div><label className="etiquette" htmlFor="quantite">Quantité</label><input id="quantite" name="quantite" type="number" min={1} defaultValue={10} className="champ" /></div>
                <div><label className="etiquette" htmlFor="prix">Prix HT (€)</label><input id="prix" name="prix" placeholder="tarif pro" className="champ" /></div>
                <div><label className="etiquette" htmlFor="frequenceJours">Tous les (jours)</label><input id="frequenceJours" name="frequenceJours" type="number" min={7} defaultValue={30} className="champ" /></div>
                <div><label className="etiquette" htmlFor="prochaineDate">Premier envoi</label><input id="prochaineDate" name="prochaineDate" type="date" defaultValue={aujourdhui} className="champ" /></div>
              </div>
              <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="automatique" defaultChecked className="mt-1" /> Automatique : la commande est créée, facturée et sortie du stock à chaque échéance, sans intervention</label>
            </FormAction>
          </Carte>
        </div>
      )}

      {onglet === "clients" && (
        <Carte padding={false}>
          {clients.length === 0 ? <Vide titre="Aucun hôtel" texte="Ajoutez vos hôtels depuis les partenaires." action={<Link href="/partenaires" className="btn-secondaire">Partenaires</Link>} /> : (
            <table className="tableau">
              <thead><tr><th>Hôtel</th><th>Suivi</th><th className="text-right">Diffuseurs livrés</th><th className="text-right">CA HT 12 mois</th><th>Dernière commande</th><th></th></tr></thead>
              <tbody>
                {clients.map((c) => (
                  <tr key={c.id}>
                    <td><Link href={`/partenaires/${c.id}`} className="font-medium hover:text-or">{c.nom}</Link><p className="text-xs text-gris-clair">{[c.ville, c.pays].filter(Boolean).join(", ")}</p></td>
                    <td>{c.pipeline_statut ? <Pastille ton={PIPELINE[c.pipeline_statut as keyof typeof PIPELINE].ton}>{PIPELINE[c.pipeline_statut as keyof typeof PIPELINE].label}</Pastille> : "–"}</td>
                    <td className="text-right">{num(c.diffuseurs)}</td>
                    <td className="text-right">{eur0(c.ca)}</td>
                    <td className="text-sm">{c.derniere ? dateCourte(c.derniere) : "–"}</td>
                    <td className="text-right"><Link href={`/hotels/devis/nouveau?client=${c.id}`} className="btn-discret">Devis</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Carte>
      )}
    </>
  );
}
