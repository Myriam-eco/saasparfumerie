import { ORIGINES, PIPELINE } from "@/lib/format";

type Valeurs = Partial<{ id: number; nom: string; type: string; contact: string | null; email: string | null; telephone: string | null; adresse: string | null; ville: string | null; pays: string | null; pipelineStatut: string | null; origine: string | null; evenementId: number | null; notesB2b: string | null }>;

/** Champs de la fiche d'un partenaire professionnel (hôtel, revendeur, entreprise). */
export function ChampsPartenaire({ v = {}, evenements }: { v?: Valeurs; evenements: { id: number; nom: string }[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {v.id && <input type="hidden" name="id" value={v.id} />}
      <div className="sm:col-span-2"><label className="etiquette" htmlFor="nom">Nom</label><input id="nom" name="nom" required defaultValue={v.nom} className="champ" /></div>
      <div>
        <label className="etiquette" htmlFor="type">Type</label>
        <select id="type" name="type" defaultValue={v.type ?? "hotel"} className="champ">
          <option value="hotel">Hôtel</option><option value="revendeur">Revendeur</option><option value="entreprise">Entreprise (cadeaux, événements)</option>
        </select>
      </div>
      <div>
        <label className="etiquette" htmlFor="pipelineStatut">Statut</label>
        <select id="pipelineStatut" name="pipelineStatut" defaultValue={v.pipelineStatut ?? "prospect"} className="champ">
          {Object.entries(PIPELINE).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}
        </select>
      </div>
      <div><label className="etiquette" htmlFor="contact">Interlocuteur</label><input id="contact" name="contact" defaultValue={v.contact ?? ""} className="champ" /></div>
      <div><label className="etiquette" htmlFor="email">E-mail</label><input id="email" name="email" type="email" defaultValue={v.email ?? ""} className="champ" /></div>
      <div><label className="etiquette" htmlFor="telephone">Téléphone</label><input id="telephone" name="telephone" defaultValue={v.telephone ?? ""} className="champ" /></div>
      <div><label className="etiquette" htmlFor="adresse">Adresse</label><input id="adresse" name="adresse" defaultValue={v.adresse ?? ""} className="champ" /></div>
      <div><label className="etiquette" htmlFor="ville">Ville</label><input id="ville" name="ville" defaultValue={v.ville ?? ""} className="champ" /></div>
      <div><label className="etiquette" htmlFor="pays">Pays</label><input id="pays" name="pays" defaultValue={v.pays ?? "France"} className="champ" /></div>
      <div>
        <label className="etiquette" htmlFor="origine">Origine du contact</label>
        <select id="origine" name="origine" defaultValue={v.origine ?? ""} className="champ"><option value="">Non renseignée</option>{ORIGINES.map((o) => <option key={o}>{o}</option>)}</select>
      </div>
      <div>
        <label className="etiquette" htmlFor="evenementId">Rencontré lors de</label>
        <select id="evenementId" name="evenementId" defaultValue={v.evenementId ?? ""} className="champ"><option value="">Aucun événement</option>{evenements.map((e) => <option key={e.id} value={e.id}>{e.nom}</option>)}</select>
      </div>
      <div className="sm:col-span-2"><label className="etiquette" htmlFor="notesB2b">Notes (conditions, besoins, nombre de chambres…)</label><textarea id="notesB2b" name="notesB2b" rows={3} defaultValue={v.notesB2b ?? ""} className="champ" /></div>
    </div>
  );
}
