"use client";

import { useActionState, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { creerDevis } from "@/actions/b2b";
import { eur } from "@/lib/format";

type Variante = { id: number; label: string; sku: string; prixTtc: number; prixRevendeurHt: number | null };
type Ligne = { cle: number; varianteId: number | null; designation: string; quantite: number; prix: number };

export function FormulaireDevis({ clients, variantes, clientDefaut }: { clients: { id: number; nom: string; type: string }[]; variantes: Variante[]; clientDefaut: number | null }) {
  const [state, action, pending] = useActionState(creerDevis, undefined);
  const [clientId, setClientId] = useState<number | null>(clientDefaut);
  const [objet, setObjet] = useState("");
  const [notes, setNotes] = useState("");
  const [validite, setValidite] = useState(30);
  const [lignes, setLignes] = useState<Ligne[]>([{ cle: 1, varianteId: null, designation: "", quantite: 1, prix: 0 }]);
  const parId = useMemo(() => new Map(variantes.map((v) => [v.id, v])), [variantes]);
  const maj = (cle: number, patch: Partial<Ligne>) => setLignes((ls) => ls.map((l) => (l.cle === cle ? { ...l, ...patch } : l)));
  const total = lignes.reduce((s, l) => s + l.prix * l.quantite, 0);
  const payload = JSON.stringify({
    clientId, objet, notes, validiteJours: validite,
    lignes: lignes.filter((l) => l.designation).map((l) => ({ varianteId: l.varianteId, designation: l.designation, quantite: l.quantite, prixUnitaireHt: l.prix })),
  });

  return (
    <form action={action} className="grid gap-6 lg:grid-cols-3">
      <input type="hidden" name="payload" value={payload} />
      <section className="carte p-5 lg:col-span-2">
        <h2 className="mb-4 font-display text-xl">Lignes du devis</h2>
        <div className="space-y-3">
          {lignes.map((l) => (
            <div key={l.cle} className="grid grid-cols-12 items-end gap-2 rounded-xl bg-ivoire/60 p-3">
              <div className="col-span-12 sm:col-span-5">
                <label className="etiquette">Article</label>
                <select className="champ" aria-label="Article" value={l.varianteId ?? ""} onChange={(e) => {
                  const v = parId.get(Number(e.target.value));
                  maj(l.cle, v ? { varianteId: v.id, designation: v.label, prix: v.prixRevendeurHt ?? Math.round(v.prixTtc / 1.2) } : { varianteId: null });
                }}>
                  <option value="">Prestation libre…</option>
                  {variantes.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
                </select>
                {!l.varianteId && <input className="champ mt-2" placeholder="Désignation (ex. installation, personnalisation)" aria-label="Désignation" value={l.designation} onChange={(e) => maj(l.cle, { designation: e.target.value })} />}
              </div>
              <div className="col-span-4 sm:col-span-2">
                <label className="etiquette">Quantité</label>
                <input type="number" min={1} className="champ" aria-label="Quantité" value={l.quantite} onChange={(e) => maj(l.cle, { quantite: Math.max(1, Number(e.target.value)) })} />
              </div>
              <div className="col-span-5 sm:col-span-3">
                <label className="etiquette">Prix unitaire HT (€)</label>
                <input type="number" min={0} step="0.01" className="champ" aria-label="Prix unitaire HT" value={l.prix / 100} onChange={(e) => maj(l.cle, { prix: Math.round(Number(e.target.value) * 100) })} />
              </div>
              <div className="col-span-3 flex items-center justify-end gap-2 sm:col-span-2">
                <span className="text-sm">{eur(l.prix * l.quantite)}</span>
                <button type="button" className="btn-discret" aria-label="Retirer la ligne" onClick={() => setLignes((ls) => (ls.length > 1 ? ls.filter((x) => x.cle !== l.cle) : ls))}><Trash2 size={15} /></button>
              </div>
            </div>
          ))}
        </div>
        <button type="button" className="btn-secondaire mt-3" onClick={() => setLignes((ls) => [...ls, { cle: Date.now(), varianteId: null, designation: "", quantite: 1, prix: 0 }])}><Plus size={15} /> Ajouter une ligne</button>
      </section>
      <section className="carte h-fit space-y-3 p-5">
        <div>
          <label className="etiquette" htmlFor="client">Client</label>
          <select id="client" className="champ" value={clientId ?? ""} onChange={(e) => setClientId(Number(e.target.value) || null)} required>
            <option value="">Choisir…</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
          </select>
        </div>
        <div><label className="etiquette" htmlFor="objet">Objet</label><input id="objet" className="champ" value={objet} onChange={(e) => setObjet(e.target.value)} placeholder="Diffuseurs pour les chambres" /></div>
        <div><label className="etiquette" htmlFor="validite">Validité (jours)</label><input id="validite" type="number" min={1} max={180} className="champ" value={validite} onChange={(e) => setValidite(Number(e.target.value))} /></div>
        <div><label className="etiquette" htmlFor="notes">Conditions et remarques</label><textarea id="notes" rows={3} className="champ" value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
        <div className="flex items-baseline justify-between border-t border-ivoire-2 pt-3"><span className="text-sm text-gris">Total HT</span><span className="font-display text-2xl">{eur(total)}</span></div>
        <button type="submit" disabled={pending} className="btn-primaire w-full justify-center">{pending ? "Enregistrement…" : "Créer le devis"}</button>
        {state?.error && <p role="alert" className="text-sm text-rouge">{state.error}</p>}
      </section>
    </form>
  );
}
