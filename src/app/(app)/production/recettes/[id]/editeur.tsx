"use client";

import { useActionState, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { enregistrerRecette } from "@/actions/production";
import { CATEGORIE_COMPOSANT, eur, eurPrecis } from "@/lib/format";

type Composant = { id: number; nom: string; unite: string; cout: number; categorie: string };

export function EditeurRecette(props: {
  varianteId: number;
  initiales: { composantId: number; quantite: number }[];
  composants: Composant[];
  voirCouts: boolean;
  coutFiche: number;
}) {
  const [state, action, pending] = useActionState(enregistrerRecette, undefined);
  const [lignes, setLignes] = useState(props.initiales.map((l, i) => ({ ...l, cle: i + 1 })));
  const parId = new Map(props.composants.map((c) => [c.id, c]));
  const maj = (cle: number, p: Partial<{ composantId: number; quantite: number }>) => setLignes((ls) => ls.map((l) => (l.cle === cle ? { ...l, ...p } : l)));
  const valides = lignes.filter((l) => l.composantId > 0);
  const cout = Math.round(valides.reduce((s, l) => s + l.quantite * (parId.get(l.composantId)?.cout ?? 0), 0) / 100);
  const payload = JSON.stringify({ varianteId: props.varianteId, lignes: valides.map(({ composantId, quantite }) => ({ composantId, quantite })) });
  const categories = Object.entries(CATEGORIE_COMPOSANT) as [string, string][];

  return (
    <form action={action} className="grid gap-6 lg:grid-cols-3">
      <input type="hidden" name="payload" value={payload} />
      <section className="carte p-5 lg:col-span-2">
        <div className="space-y-2">
          {lignes.length === 0 && <p className="text-sm text-gris">Aucun composant pour l&apos;instant.</p>}
          {lignes.map((l) => {
            const c = parId.get(l.composantId);
            return (
              <div key={l.cle} className="grid grid-cols-12 items-end gap-2 rounded-xl bg-ivoire/60 p-3">
                <div className="col-span-12 md:col-span-7">
                  <label className="etiquette">Composant</label>
                  <select aria-label="Composant" className="champ" value={l.composantId || ""} onChange={(e) => maj(l.cle, { composantId: Number(e.target.value) })}>
                    <option value="">Choisir…</option>
                    {categories.map(([k, label]) => {
                      const items = props.composants.filter((x) => x.categorie === k);
                      return items.length ? <optgroup key={k} label={label}>{items.map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}</optgroup> : null;
                    })}
                  </select>
                </div>
                <div className="col-span-6 md:col-span-2">
                  <label className="etiquette">Qté {c ? `(${c.unite})` : ""}</label>
                  <input aria-label="Qté" type="number" min={1} className="champ" value={l.quantite} onChange={(e) => maj(l.cle, { quantite: Math.max(1, Number(e.target.value) || 1) })} />
                </div>
                <div className="col-span-4 pb-2 text-right text-sm text-gris md:col-span-2">{props.voirCouts && c ? eurPrecis(c.cout * l.quantite) : ""}</div>
                <button type="button" aria-label="Retirer" className="btn-discret col-span-2 p-2 md:col-span-1" onClick={() => setLignes((ls) => ls.filter((x) => x.cle !== l.cle))}><Trash2 size={16} /></button>
              </div>
            );
          })}
        </div>
        <button type="button" className="btn-secondaire mt-4" onClick={() => setLignes((ls) => [...ls, { cle: Math.max(0, ...ls.map((x) => x.cle)) + 1, composantId: 0, quantite: 1 }])}><Plus size={16} /> Ajouter un composant</button>
      </section>
      <section className="carte h-fit space-y-4 p-5">
        {props.voirCouts && (
          <>
            <div className="flex items-baseline justify-between"><span className="text-sm text-gris">Coût matière</span><span className="font-display text-3xl">{eur(cout)}</span></div>
            <div className="flex items-baseline justify-between text-sm"><span className="text-gris">Coût de revient sur la fiche produit</span><span>{eur(props.coutFiche)}</span></div>
            <p className="text-xs text-gris">Le coût de revient de la fiche est mis à jour à chaque fabrication (matière + façon).</p>
          </>
        )}
        {state?.error && <p role="alert" className="rounded-xl bg-rouge-pale px-3 py-2 text-sm text-rouge">{state.error}</p>}
        {state?.ok && <p role="status" className="rounded-xl bg-vert-pale px-3 py-2 text-sm text-vert">{state.ok}</p>}
        <button disabled={pending} className="btn-primaire w-full py-3">{pending ? "Enregistrement…" : "Enregistrer la recette"}</button>
      </section>
    </form>
  );
}
