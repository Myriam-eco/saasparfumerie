"use client";

import { useActionState, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { creerCommande } from "@/actions/achats";
import { eur } from "@/lib/format";

type Ligne = { cle: number; varianteId: number | null; designation: string; quantite: number; pu: number };

export function FormulaireCommande(props: {
  fournisseurs: { id: number; nom: string; delaiJours: number | null }[];
  fournisseurDefaut: number | null;
  lieux: { id: number; nom: string; type: string }[];
  variantes: { id: number; label: string; cout: number }[];
}) {
  const [state, action, pending] = useActionState(creerCommande, undefined);
  const [fournisseurId, setFournisseurId] = useState<number | null>(props.fournisseurDefaut);
  const [lieuId, setLieuId] = useState(props.lieux.find((l) => l.type === "atelier")?.id ?? props.lieux[0]?.id);
  const delai = props.fournisseurs.find((f) => f.id === fournisseurId)?.delaiJours;
  const [datePrevue, setDatePrevue] = useState("");
  const [maintenant] = useState(() => Date.now());
  const [notes, setNotes] = useState("");
  const [envoyer, setEnvoyer] = useState(false);
  const [lignes, setLignes] = useState<Ligne[]>([{ cle: 1, varianteId: null, designation: "", quantite: 1, pu: 0 }]);
  const maj = (cle: number, p: Partial<Ligne>) => setLignes((ls) => ls.map((l) => (l.cle === cle ? { ...l, ...p } : l)));
  const total = lignes.reduce((s, l) => s + l.quantite * l.pu, 0);
  const prevue = datePrevue || (delai ? new Date(maintenant + delai * 864e5).toISOString().slice(0, 10) : "");
  const payload = JSON.stringify({
    fournisseurId, lieuId, datePrevue: prevue || null, notes, envoyer,
    lignes: lignes.map((l) => ({ varianteId: l.varianteId, designation: l.designation, quantite: l.quantite, prixUnitaireHt: l.pu })),
  });

  return (
    <form action={action} className="grid gap-6 lg:grid-cols-3">
      <input type="hidden" name="payload" value={payload} />
      <section className="carte p-5 lg:col-span-2">
        <h2 className="mb-4 font-display text-xl">Lignes</h2>
        <div className="space-y-2">
          {lignes.map((l) => (
            <div key={l.cle} className="grid grid-cols-12 items-end gap-2 rounded-xl bg-ivoire/60 p-3">
              <div className="col-span-12 md:col-span-4">
                <label className="etiquette">Article du catalogue (facultatif)</label>
                <select className="champ" value={l.varianteId ?? ""} onChange={(e) => {
                  const v = props.variantes.find((x) => x.id === Number(e.target.value));
                  maj(l.cle, { varianteId: v?.id ?? null, designation: v ? v.label : l.designation, pu: v ? v.cout : l.pu });
                }}>
                  <option value="">Aucun (composant, service)</option>
                  {props.variantes.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
                </select>
              </div>
              <div className="col-span-12 md:col-span-4">
                <label className="etiquette">Désignation</label>
                <input className="champ" required value={l.designation} onChange={(e) => maj(l.cle, { designation: e.target.value })} placeholder="Flacon 100 ml verre recyclé" />
              </div>
              <div className="col-span-4 md:col-span-1">
                <label className="etiquette">Qté</label>
                <input type="number" min={1} className="champ" value={l.quantite} onChange={(e) => maj(l.cle, { quantite: Math.max(1, Number(e.target.value)) })} />
              </div>
              <div className="col-span-6 md:col-span-2">
                <label className="etiquette">PU HT €</label>
                <input type="number" min={0} step="0.01" className="champ" value={(l.pu / 100).toFixed(2)} onChange={(e) => maj(l.cle, { pu: Math.round(Number(e.target.value) * 100) })} />
              </div>
              <button type="button" aria-label="Retirer" className="btn-discret col-span-2 p-2 md:col-span-1" onClick={() => setLignes((ls) => (ls.length > 1 ? ls.filter((x) => x.cle !== l.cle) : ls))}><Trash2 size={16} /></button>
            </div>
          ))}
        </div>
        <button type="button" className="btn-secondaire mt-4" onClick={() => setLignes((ls) => [...ls, { cle: Date.now(), varianteId: null, designation: "", quantite: 1, pu: 0 }])}><Plus size={16} /> Ajouter une ligne</button>
      </section>
      <section className="carte h-fit space-y-4 p-5">
        <div>
          <label className="etiquette" htmlFor="f">Fournisseur</label>
          <select id="f" className="champ" required value={fournisseurId ?? ""} onChange={(e) => setFournisseurId(Number(e.target.value) || null)}>
            <option value="">Choisir…</option>
            {props.fournisseurs.map((f) => <option key={f.id} value={f.id}>{f.nom}</option>)}
          </select>
        </div>
        <div>
          <label className="etiquette" htmlFor="l">Livraison à</label>
          <select id="l" className="champ" value={lieuId} onChange={(e) => setLieuId(Number(e.target.value))}>{props.lieux.map((l) => <option key={l.id} value={l.id}>{l.nom}</option>)}</select>
        </div>
        <div>
          <label className="etiquette" htmlFor="d">Livraison prévue</label>
          <input id="d" type="date" className="champ" value={prevue} onChange={(e) => setDatePrevue(e.target.value)} />
          {delai != null && !datePrevue && <p className="mt-1 text-xs text-gris">Calculée avec le délai habituel de {delai} jours.</p>}
        </div>
        <div>
          <label className="etiquette" htmlFor="n">Note</label>
          <textarea id="n" rows={2} className="champ" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={envoyer} onChange={(e) => setEnvoyer(e.target.checked)} className="accent-or" /> Déjà envoyée au fournisseur</label>
        <div className="flex items-baseline justify-between border-t border-ivoire-2 pt-4"><span className="text-sm text-gris">Total HT</span><span className="font-display text-3xl">{eur(total)}</span></div>
        {state?.error && <p role="alert" className="rounded-xl bg-rouge-pale px-3 py-2 text-sm text-rouge">{state.error}</p>}
        <button disabled={pending} className="btn-primaire w-full py-3">{pending ? "Enregistrement…" : "Créer la commande"}</button>
      </section>
    </form>
  );
}
