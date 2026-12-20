import Link from "next/link";
import type { Metadata } from "next";
import { requirePermission } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { dateCourte, jourIso, eur0, num, percent } from "@/lib/format";
import { STATUT_EVENEMENT, bilansEvenements, type BilanEvenement } from "@/lib/queries/evenements";
import { Carte, PageHeader, Pastille, Vide } from "@/components/ui";
import { FormAction } from "@/components/form-action";
import { enregistrerEvenement } from "@/actions/evenements";
import { ChampsEvenement } from "./champs";

export const metadata: Metadata = { title: "Salons et événements" };

export default async function EvenementsPage() {
  const user = await requirePermission("developpement");
  const marges = can(user.role, "voir_marges");
  const evts = await bilansEvenements();
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const avenir = evts.filter((e) => (e.date_fin ?? e.date_debut) >= aujourdhui && e.statut !== "annule").reverse();
  const passes = evts.filter((e) => (e.date_fin ?? e.date_debut) < aujourdhui || e.statut === "annule");
  const annee = evts.filter((e) => e.date_debut > jourIso(-365) && e.statut !== "annule");
  const tot = annee.reduce((s, e) => ({ cout: s.cout + (e.cout_reel ?? e.budget), contacts: s.contacts + e.contacts, convertis: s.convertis + e.convertis, ca: s.ca + e.ca_sur_place + e.ca_contacts, marge: s.marge + e.marge_sur_place + e.marge_contacts }), { cout: 0, contacts: 0, convertis: 0, ca: 0, marge: 0 });

  return (
    <>
      <PageHeader surtitre="Développement" titre="Salons et événements" description="Calendrier des salons et événements, contacts pris sur place et ce qu'ils ont rapporté : ventes sur place, puis commandes des contacts. Le coût d'acquisition est le coût de l'événement divisé par les contacts devenus clients." />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="carte p-5"><p className="surtitre">Contacts (12 mois)</p><p className="mt-2 font-display text-4xl">{num(tot.contacts)}</p></div>
        <div className="carte p-5"><p className="surtitre">Conversion</p><p className="mt-2 font-display text-4xl">{tot.contacts ? percent(tot.convertis / tot.contacts) : "–"}</p><p className="mt-1 text-xs text-gris">{num(tot.convertis)} contacts devenus clients</p></div>
        <div className="carte p-5"><p className="surtitre">Coût par client acquis</p><p className="mt-2 font-display text-4xl">{tot.convertis ? eur0(tot.cout / tot.convertis) : "–"}</p><p className="mt-1 text-xs text-gris">{eur0(tot.cout)} dépensés</p></div>
        <div className="carte p-5"><p className="surtitre">{marges ? "Marge générée" : "CA généré"}</p><p className="mt-2 font-display text-4xl">{eur0(marges ? tot.marge : tot.ca)}</p>{marges && <p className="mt-1 text-xs text-gris">{eur0(tot.marge - tot.cout)} après coûts</p>}</div>
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <Carte titre="À venir" padding={false}>
            {avenir.length === 0 ? <Vide titre="Aucun événement prévu" /> : <Tableau evts={avenir} marges={marges} />}
          </Carte>
          <Carte titre="Passés" padding={false}>
            {passes.length === 0 ? <p className="p-5 text-sm text-gris">Aucun événement passé.</p> : <Tableau evts={passes} marges={marges} />}
          </Carte>
        </div>
        <Carte titre="Nouvel événement" className="h-fit">
          <FormAction action={enregistrerEvenement} bouton="Créer"><ChampsEvenement /></FormAction>
        </Carte>
      </div>
    </>
  );
}

function Tableau({ evts, marges }: { evts: BilanEvenement[]; marges: boolean }) {
  return (
    <table className="tableau">
      <thead><tr><th>Événement</th><th>Dates</th><th className="text-right">Contacts</th><th className="text-right">Devenus clients</th><th className="text-right">{marges ? "Marge" : "CA HT"}</th><th className="text-right">Coût</th><th>Statut</th></tr></thead>
      <tbody>
        {evts.map((e) => (
          <tr key={e.id}>
            <td><Link href={`/evenements/${e.id}`} className="font-medium hover:text-or">{e.nom}</Link><p className="text-xs text-gris-clair">{e.type}{e.ville ? ` · ${e.ville}` : ""}{e.pays && e.pays !== "France" ? ` · ${e.pays}` : ""}</p></td>
            <td className="text-sm">{dateCourte(e.date_debut)}{e.date_fin && e.date_fin !== e.date_debut ? ` au ${dateCourte(e.date_fin)}` : ""}</td>
            <td className="text-right">{num(e.contacts)}{e.objectif_contacts ? <span className="text-xs text-gris-clair"> / {e.objectif_contacts}</span> : null}</td>
            <td className="text-right">{num(e.convertis)}</td>
            <td className="text-right">{eur0(marges ? e.marge_sur_place + e.marge_contacts : e.ca_sur_place + e.ca_contacts)}</td>
            <td className="text-right">{eur0(e.cout_reel ?? e.budget)}{e.cout_reel == null && <p className="text-xs text-gris-clair">budget</p>}</td>
            <td><Pastille ton={STATUT_EVENEMENT[e.statut].ton}>{STATUT_EVENEMENT[e.statut].label}</Pastille></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
