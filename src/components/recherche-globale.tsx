"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { rechercher, type Resultat } from "@/actions/recherche";

export type Raccourci = { titre: string; href: string };

/** Recherche globale et actions rapides, ouverte avec Ctrl+K (ou ⌘K) ou le bouton de la barre latérale. */
export function RechercheGlobale({ raccourcis, clavier = true }: { raccourcis: Raccourci[]; clavier?: boolean }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [q, setQ] = useState("");
  const [res, setRes] = useState<Resultat[]>([]);
  const [sel, setSel] = useState(0);
  const [ouvert, setOuvert] = useState(false);
  const ouvrir = () => { setOuvert(true); dialog.current?.showModal(); };

  useEffect(() => {
    if (!clavier) return;
    const touche = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); ouvrir(); }
    };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [clavier]);

  useEffect(() => {
    if (q.trim().length < 2) return;
    let annule = false;
    const t = setTimeout(() => { rechercher(q).then((r) => { if (!annule) { setRes(r); setSel(0); } }); }, 180);
    return () => { annule = true; clearTimeout(t); };
  }, [q]);

  const actions = raccourcis.filter((r) => !q || r.titre.toLowerCase().includes(q.toLowerCase())).map((r) => ({ type: "Action", titre: r.titre, href: r.href }) as Resultat);
  const liste = [...(q.trim().length >= 2 ? res : []), ...actions];
  const aller = (r: Resultat) => { dialog.current?.close(); setQ(""); setRes([]); router.push(r.href); };

  return (
    <>
      <button type="button" onClick={ouvrir} className="mx-3 mb-4 flex w-[calc(100%-1.5rem)] items-center gap-2 rounded-xl bg-white/5 px-3 py-2 text-sm text-gris-clair hover:bg-white/10">
        <Search size={15} /> Rechercher <kbd className="ml-auto rounded border border-white/15 px-1.5 text-[10px]">Ctrl K</kbd>
      </button>
      <dialog ref={dialog} aria-label="Recherche" className="m-auto w-[min(640px,92vw)] rounded-2xl bg-white p-0 shadow-2xl backdrop:bg-encre/40" onClose={() => { setQ(""); setOuvert(false); }}>
        {ouvert && <>
        <div className="flex items-center gap-2 border-b border-ivoire-2 px-4">
          <Search size={17} className="text-gris" />
          <input
            autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Article, code-barres, client, hôtel, facture, devis, fournisseur… ou une action"
            aria-label="Rechercher" className="w-full bg-transparent py-4 text-sm outline-none"
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, liste.length - 1)); }
              if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
              if (e.key === "Enter" && liste[sel]) { e.preventDefault(); aller(liste[sel]); }
            }}
          />
        </div>
        <ul className="max-h-[60vh] overflow-y-auto p-2" role="listbox">
          {liste.length === 0 && <li className="px-3 py-6 text-center text-sm text-gris">Aucun résultat</li>}
          {liste.map((r, i) => (
            <li key={`${r.type}-${r.href}-${r.titre}`} role="option" aria-selected={i === sel}>
              <button type="button" onMouseEnter={() => setSel(i)} onClick={() => aller(r)} className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm ${i === sel ? "bg-ivoire" : ""}`}>
                <span className="w-28 shrink-0 text-xs text-gris">{r.type}</span>
                <span className="truncate">{r.titre}</span>
                {r.detail && <span className="ml-auto shrink-0 text-xs text-gris-clair">{r.detail}</span>}
              </button>
            </li>
          ))}
        </ul>
        </>}
      </dialog>
    </>
  );
}
