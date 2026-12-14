"use client";

import { useActionState, useState } from "react";
import { releveDepot } from "@/actions/revendeurs";
import { eur } from "@/lib/format";

export function FormulaireReleve(props: {
  depots: { id: number; nom: string; revendeur: string | null }[];
  stocks: { lieu_id: number; variante_id: number; label: string; quantite: number; prix: number | null }[];
  lieuInitial: number;
}) {
  const [state, action, pending] = useActionState(releveDepot, undefined);
  const [lieuId, setLieuId] = useState(props.lieuInitial);
  const [qtes, setQtes] = useState<Record<number, number>>({});
  const lignes = props.stocks.filter((s) => s.lieu_id === lieuId);
  const choisies = lignes.filter((l) => (qtes[l.variante_id] ?? 0) > 0);
  const totalHt = choisies.reduce((s, l) => s + (l.prix ?? 0) * qtes[l.variante_id], 0);
  const depot = props.depots.find((d) => d.id === lieuId);
  const payload = JSON.stringify({ lieuId, lignes: choisies.map((l) => ({ varianteId: l.variante_id, quantite: qtes[l.variante_id] })) });

  return (
    <form action={action} className="grid gap-6 lg:grid-cols-3">
      <input type="hidden" name="payload" value={payload} />
      <section className="carte lg:col-span-2">
        <div className="border-b border-ivoire-2 p-5">
          <label className="etiquette" htmlFor="lieu">Dépôt</label>
          <select id="lieu" className="champ max-w-md" value={lieuId} onChange={(e) => { setLieuId(Number(e.target.value)); setQtes({}); }}>
            {props.depots.map((d) => <option key={d.id} value={d.id}>{d.nom}{d.revendeur ? ` (${d.revendeur})` : ""}</option>)}
          </select>
        </div>
        {lignes.length === 0 ? <p className="p-5 text-sm text-gris">Aucun article en stock dans ce dépôt. Faites d&apos;abord un transfert de réassort.</p> : (
          <table className="tableau">
            <thead><tr><th>Article</th><th className="text-right">En dépôt</th><th className="text-right">Prix revendeur HT</th><th className="text-right">Vendus</th></tr></thead>
            <tbody>
              {lignes.map((l) => (
                <tr key={l.variante_id}>
                  <td>{l.label}</td>
                  <td className="text-right text-gris">{l.quantite}</td>
                  <td className="text-right text-gris">{l.prix ? eur(l.prix) : "–"}</td>
                  <td className="text-right">
                    <input type="number" min={0} max={l.quantite} aria-label={`Vendus : ${l.label}`} className="champ ml-auto w-24 text-right" value={qtes[l.variante_id] ?? ""}
                      onChange={(e) => setQtes((q) => ({ ...q, [l.variante_id]: Math.min(l.quantite, Math.max(0, Number(e.target.value) || 0)) }))} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <section className="carte h-fit space-y-4 p-5">
        <p className="text-sm text-gris">Facturé à {depot?.revendeur ?? "aucun revendeur rattaché"}, échéance à 30 jours.</p>
        <div className="flex items-baseline justify-between"><span className="text-sm text-gris">Total HT</span><span className="font-display text-3xl">{eur(totalHt)}</span></div>
        <div className="flex items-baseline justify-between text-sm text-gris"><span>Total TTC</span><span>{eur(Math.round(totalHt * 1.2))}</span></div>
        {state?.error && <p role="alert" className="rounded-xl bg-rouge-pale px-3 py-2 text-sm text-rouge">{state.error}</p>}
        <button disabled={pending || choisies.length === 0} className="btn-primaire w-full py-3">{pending ? "Enregistrement…" : "Créer la facture du relevé"}</button>
      </section>
    </form>
  );
}
