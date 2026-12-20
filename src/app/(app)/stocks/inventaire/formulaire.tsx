"use client";

import { useActionState, useMemo, useState } from "react";
import { inventaireLot } from "@/actions/stocks";

type Article = { id: number; label: string; sku: string; ean: string | null; stock: number };

/** Inventaire en lot : saisie des quantités comptées, ou scan article par article (chaque lecture ajoute 1). */
export function FormulaireInventaire({ lieuId, articles }: { lieuId: number; articles: Article[] }) {
  const [state, action, pending] = useActionState(inventaireLot, undefined);
  const [comptes, setComptes] = useState<Record<number, number | undefined>>({});
  const [code, setCode] = useState("");
  const [info, setInfo] = useState<string | null>(null);
  const [filtre, setFiltre] = useState("");
  const parCode = useMemo(() => new Map(articles.flatMap((a) => [[a.sku.toUpperCase(), a], ...(a.ean ? [[a.ean, a] as const] : [])])), [articles]);
  const saisis = Object.entries(comptes).filter(([, v]) => v != null);
  const ecarts = saisis.filter(([id, v]) => articles.find((a) => a.id === Number(id))?.stock !== v).length;
  const visibles = filtre ? articles.filter((a) => `${a.label} ${a.sku}`.toLowerCase().includes(filtre.toLowerCase())) : articles;

  const scanner = () => {
    const a = parCode.get(code.trim().toUpperCase());
    setCode("");
    if (!a) { setInfo(`Code inconnu : ${code}`); return; }
    setComptes((c) => ({ ...c, [a.id]: (c[a.id] ?? 0) + 1 }));
    setInfo(`${a.label} : ${(comptes[a.id] ?? 0) + 1}`);
  };

  return (
    <form action={action}>
      <input type="hidden" name="payload" value={JSON.stringify({ lieuId, lignes: saisis.map(([id, v]) => ({ varianteId: Number(id), compte: v })) })} />
      <div className="carte mb-4 flex flex-wrap items-center gap-3 p-4">
        <input
          autoFocus value={code} onChange={(e) => setCode(e.target.value)} placeholder="Scanner un article (ou taper son SKU puis Entrée)" aria-label="Scanner un article"
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); scanner(); } }} className="champ w-80 rounded-full"
        />
        <input type="search" value={filtre} onChange={(e) => setFiltre(e.target.value)} placeholder="Filtrer" aria-label="Filtrer les articles" className="champ w-48 rounded-full" />
        {info && <span className="text-sm text-gris" aria-live="polite">{info}</span>}
        <span className="ml-auto text-sm text-gris">{saisis.length} compté(s) · {ecarts} écart(s)</span>
        <button type="submit" disabled={pending || !saisis.length} className="btn-primaire">{pending ? "Enregistrement…" : "Valider l'inventaire"}</button>
      </div>
      {state?.error && <p role="alert" className="mb-4 text-sm text-rouge">{state.error}</p>}
      {state?.ok && <p role="status" className="mb-4 rounded-xl bg-vert-pale px-4 py-3 text-sm text-vert">{state.ok}</p>}
      <div className="carte overflow-x-auto">
        <table className="tableau">
          <thead><tr><th>Article</th><th className="text-right">Stock théorique</th><th className="w-40 text-right">Compté</th><th className="text-right">Écart</th></tr></thead>
          <tbody>
            {visibles.map((a) => {
              const c = comptes[a.id];
              const e = c == null ? null : c - a.stock;
              return (
                <tr key={a.id}>
                  <td>{a.label}<p className="text-xs text-gris-clair">{a.sku}{a.ean ? ` · ${a.ean}` : ""}</p></td>
                  <td className="text-right">{a.stock}</td>
                  <td className="text-right">
                    <input
                      type="number" min={0} inputMode="numeric" aria-label={`Compté ${a.sku}`} value={c ?? ""} placeholder="–"
                      onChange={(ev) => setComptes((x) => ({ ...x, [a.id]: ev.target.value === "" ? undefined : Math.max(0, Number(ev.target.value)) }))}
                      className="champ w-24 text-right"
                    />
                  </td>
                  <td className={`text-right ${e ? (e < 0 ? "text-rouge" : "text-vert") : "text-gris-clair"}`}>{e == null ? "" : e > 0 ? `+${e}` : e}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </form>
  );
}
