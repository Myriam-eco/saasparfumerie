import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePermission } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { PIPELINE, TYPE_CLIENT, dateCourte, eur0, num, percent } from "@/lib/format";
import { STATUT_EVENEMENT, bilansEvenements } from "@/lib/queries/evenements";
import { Carte, PageHeader, Pastille } from "@/components/ui";
import { FormAction } from "@/components/form-action";
import { ajouterContactEvenement, enregistrerEvenement } from "@/actions/evenements";
import { ChampsEvenement } from "../champs";

export const metadata: Metadata = { title: "Événement" };

export default async function EvenementPage({ params }: PageProps<"/evenements/[id]">) {
  const user = await requirePermission("developpement");
  const id = Number((await params).id);
  const [e] = await bilansEvenements(id);
  if (!e) notFound();
  const marges = can(user.role, "voir_marges");
  const contacts = await db.execute<{ id: number; nom: string; type: keyof typeof TYPE_CLIENT; ville: string | null; pipeline: keyof typeof PIPELINE | null; ca: number }>(sql`
    select c.id, c.nom, c.type, c.ville, c.pipeline_statut pipeline, coalesce((select sum(total_ht) from ventes v where v.client_id = c.id and v.statut <> 'annulee'), 0)::int ca
    from clients c where c.evenement_id = ${id} order by ca desc, c.nom`);
  const cout = e.cout_reel ?? e.budget;
  const marge = e.marge_sur_place + e.marge_contacts;

  return (
    <>
      <PageHeader
        surtitre={<Link href="/evenements" className="hover:text-or">Salons et événements</Link>}
        titre={e.nom}
        description={<>{e.type}{e.ville ? ` · ${e.ville}` : ""} · {dateCourte(e.date_debut)}{e.date_fin && e.date_fin !== e.date_debut ? ` au ${dateCourte(e.date_fin)}` : ""}</>}
        actions={<Pastille ton={STATUT_EVENEMENT[e.statut].ton}>{STATUT_EVENEMENT[e.statut].label}</Pastille>}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="carte p-5"><p className="surtitre">Contacts</p><p className="mt-2 font-display text-4xl">{num(e.contacts)}</p><p className="mt-1 text-xs text-gris">{num(e.contacts_pro)} professionnels{e.objectif_contacts ? ` · objectif ${e.objectif_contacts}` : ""}</p></div>
        <div className="carte p-5"><p className="surtitre">Conversion</p><p className="mt-2 font-display text-4xl">{e.contacts ? percent(e.convertis / e.contacts) : "–"}</p><p className="mt-1 text-xs text-gris">coût par client {e.convertis ? eur0(cout / e.convertis) : "–"}</p></div>
        <div className="carte p-5"><p className="surtitre">Ventes sur place</p><p className="mt-2 font-display text-4xl">{eur0(e.ca_sur_place)}</p><p className="mt-1 text-xs text-gris">puis {eur0(e.ca_contacts)} commandés par les contacts</p></div>
        <div className="carte p-5"><p className="surtitre">{marges ? "Marge après coûts" : "Coût"}</p><p className={`mt-2 font-display text-4xl ${marges && marge - cout < 0 ? "text-rouge" : ""}`}>{eur0(marges ? marge - cout : cout)}</p>{marges && <p className="mt-1 text-xs text-gris">{eur0(marge)} de marge, {eur0(cout)} de coûts</p>}</div>
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Carte titre="Contacts pris sur place" padding={false}>
            {contacts.length === 0 ? <p className="p-5 text-sm text-gris">Aucun contact enregistré.</p> : (
              <table className="tableau">
                <thead><tr><th>Contact</th><th>Type</th><th>Suivi</th><th className="text-right">CA HT</th></tr></thead>
                <tbody>
                  {contacts.map((c) => (
                    <tr key={c.id}>
                      <td>{c.type === "particulier" ? <Link href={`/clients?q=${encodeURIComponent(c.nom)}`} className="hover:text-or">{c.nom}</Link> : <Link href={`/partenaires/${c.id}`} className="hover:text-or">{c.nom}</Link>}{c.ville && <p className="text-xs text-gris-clair">{c.ville}</p>}</td>
                      <td className="text-sm">{TYPE_CLIENT[c.type]}</td>
                      <td>{c.pipeline ? <Pastille ton={PIPELINE[c.pipeline].ton}>{PIPELINE[c.pipeline].label}</Pastille> : "–"}</td>
                      <td className="text-right">{c.ca ? eur0(c.ca) : "–"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Carte>
          <Carte titre="Ajouter un contact">
            <FormAction action={ajouterContactEvenement} bouton="Ajouter" className="grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="evenementId" value={e.id} />
              <div><label className="etiquette" htmlFor="nomC">Nom (personne ou établissement)</label><input id="nomC" name="nom" required className="champ" /></div>
              <div><label className="etiquette" htmlFor="typeC">Type</label><select id="typeC" name="type" className="champ"><option value="particulier">Particulier</option><option value="hotel">Hôtel</option><option value="revendeur">Revendeur</option><option value="entreprise">Entreprise</option></select></div>
              <div><label className="etiquette" htmlFor="contactC">Interlocuteur</label><input id="contactC" name="contact" className="champ" /></div>
              <div><label className="etiquette" htmlFor="emailC">E-mail</label><input id="emailC" name="email" type="email" className="champ" /></div>
              <div><label className="etiquette" htmlFor="telC">Téléphone</label><input id="telC" name="telephone" className="champ" /></div>
              <div><label className="etiquette" htmlFor="villeC">Ville</label><input id="villeC" name="ville" className="champ" /></div>
              <div className="sm:col-span-2"><label className="etiquette" htmlFor="noteC">Ce qui a été dit</label><input id="noteC" name="note" className="champ" /></div>
              <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="consentement" /> Accepte de recevoir nos actualités</label>
            </FormAction>
          </Carte>
        </div>
        <Carte titre="Fiche de l'événement" className="h-fit">
          <FormAction action={enregistrerEvenement} bouton="Enregistrer"><ChampsEvenement e={e} /></FormAction>
        </Carte>
      </div>
    </>
  );
}
