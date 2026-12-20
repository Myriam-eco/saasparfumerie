"use client";

import { useActionState, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { creerTransfert } from "@/actions/stocks";

export function FormulaireTransfert({ lieux, destinations = lieux, variantes, stock }: { lieux: { id: number; nom: string; type: string }[]; destinations?: { id: number; nom: string; type: string }[]; variantes: { id: number; label: string }[]; stock: Record<string, number> }) {
  const [state, action, pending] = useActionState(creerTransfert, undefined);
  const [source, setSource] = useState(lieux.find((l) => l.type === "atelier")?.id ?? lieux[0]?.id);
  const [dest, setDest] = useState(destinations.find((l) => l.type === "boutique" && l.id !== source)?.id ?? destinations.find((l) => l.id !== source)?.id);
  const [notes, setNotes] = useState("");
  const [lignes, setLignes] = useState([{ cle: 1, varianteId: 0, quantite: 1 }]);
  const dispo = (v: number) => stock[`${v}:${source}`] ?? 0;
  const payload = JSON.stringify({ sourceLieuId: source, destLieuId: dest, notes, lignes: lignes.filter((l) => l.varianteId).map(({ varianteId, quantite }) => ({ varianteId, quantite })) });

  return (
    <form action={action} className="grid gap-6 lg:grid-cols-3">
      <input type="hidden" name="payload" value={payload} />
      <section className="carte p-5 lg:col-span-2">
        <h2 className="mb-4 font-display text-xl">Articles</h2>
        <div className="space-y-2">
          {lignes.map((l) => (
            <div key={l.cle} className="grid grid-cols-12 items-end gap-2 rounded-xl bg-ivoire/60 p-3">
              <div className="col-span-8">
                <label className="etiquette">Article</label>
                <select aria-label="Article" className="champ" value={l.varianteId || ""} required onChange={(e) => setLignes((ls) => ls.map((x) => (x.cle === l.cle ? { ...x, varianteId: Number(e.target.value) } : x)))}>
                  <option value="">Choisir…</option>
                  {variantes.map((v) => <option key={v.id} value={v.id} disabled={dispo(v.id) <= 0}>{v.label} ({dispo(v.id)} dispo.)</option>)}
                </select>
              </div>
              <div className="col-span-3">
                <label className="etiquette">Quantité</label>
                <input aria-label="Quantité" type="number" min={1} className="champ" value={l.quantite} onChange={(e) => setLignes((ls) => ls.map((x) => (x.cle === l.cle ? { ...x, quantite: Math.max(1, Number(e.target.value)) } : x)))} />
              </div>
              <button type="button" aria-label="Retirer" className="btn-discret col-span-1 p-2" onClick={() => setLignes((ls) => (ls.length > 1 ? ls.filter((x) => x.cle !== l.cle) : ls))}><Trash2 size={16} /></button>
            </div>
          ))}
        </div>
        <button type="button" className="btn-secondaire mt-4" onClick={() => setLignes((ls) => [...ls, { cle: Date.now(), varianteId: 0, quantite: 1 }])}><Plus size={16} /> Ajouter un article</button>
      </section>
      <section className="carte h-fit space-y-4 p-5">
        <div>
          <label className="etiquette" htmlFor="source">Départ</label>
          <select id="source" className="champ" value={source} onChange={(e) => setSource(Number(e.target.value))}>{lieux.map((l) => <option key={l.id} value={l.id}>{l.nom}</option>)}</select>
        </div>
        <div>
          <label className="etiquette" htmlFor="dest">Destination</label>
          <select id="dest" className="champ" value={dest} onChange={(e) => setDest(Number(e.target.value))}>{destinations.map((l) => <option key={l.id} value={l.id}>{l.nom}</option>)}</select>
        </div>
        <div>
          <label className="etiquette" htmlFor="notes">Note</label>
          <textarea id="notes" rows={2} className="champ" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Réassort du week-end…" />
        </div>
        {state?.error && <p role="alert" className="rounded-xl bg-rouge-pale px-3 py-2 text-sm text-rouge">{state.error}</p>}
        <button disabled={pending} className="btn-primaire w-full py-3">{pending ? "Envoi…" : "Envoyer le transfert"}</button>
      </section>
    </form>
  );
}
