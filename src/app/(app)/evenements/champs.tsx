import { STATUT_EVENEMENT, TYPES_EVENEMENT, type BilanEvenement } from "@/lib/queries/evenements";

export function ChampsEvenement({ e }: { e?: BilanEvenement }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {e && <input type="hidden" name="id" value={e.id} />}
      <div className="sm:col-span-2"><label className="etiquette" htmlFor="nomEv">Nom</label><input id="nomEv" name="nom" required defaultValue={e?.nom} className="champ" /></div>
      <div><label className="etiquette" htmlFor="typeEv">Type</label><select id="typeEv" name="type" defaultValue={e?.type} className="champ">{TYPES_EVENEMENT.map((t) => <option key={t}>{t}</option>)}</select></div>
      <div><label className="etiquette" htmlFor="statutEv">Statut</label><select id="statutEv" name="statut" defaultValue={e?.statut ?? "envisage"} className="champ">{Object.entries(STATUT_EVENEMENT).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}</select></div>
      <div><label className="etiquette" htmlFor="villeEv">Ville</label><input id="villeEv" name="ville" defaultValue={e?.ville ?? ""} className="champ" /></div>
      <div><label className="etiquette" htmlFor="paysEv">Pays</label><input id="paysEv" name="pays" defaultValue={e?.pays ?? "France"} className="champ" /></div>
      <div><label className="etiquette" htmlFor="dateDebut">Du</label><input id="dateDebut" name="dateDebut" type="date" required defaultValue={e?.date_debut} className="champ" /></div>
      <div><label className="etiquette" htmlFor="dateFin">Au</label><input id="dateFin" name="dateFin" type="date" defaultValue={e?.date_fin ?? ""} className="champ" /></div>
      <div><label className="etiquette" htmlFor="budget">Budget (€)</label><input id="budget" name="budget" defaultValue={e ? String(e.budget / 100) : ""} className="champ" /></div>
      <div><label className="etiquette" htmlFor="coutReel">Coût réel (€)</label><input id="coutReel" name="coutReel" defaultValue={e?.cout_reel != null ? String(e.cout_reel / 100) : ""} className="champ" placeholder="stand, déplacement, échantillons" /></div>
      <div><label className="etiquette" htmlFor="objectifContacts">Objectif de contacts</label><input id="objectifContacts" name="objectifContacts" type="number" min={0} defaultValue={e?.objectif_contacts ?? ""} className="champ" /></div>
      <div className="sm:col-span-2"><label className="etiquette" htmlFor="notesEv">Notes</label><textarea id="notesEv" name="notes" rows={2} defaultValue={e?.notes ?? ""} className="champ" /></div>
    </div>
  );
}
