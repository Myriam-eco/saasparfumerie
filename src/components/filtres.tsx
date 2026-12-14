"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

type Option = { value: string; label: string };

/** Barre de filtres synchronisée avec l'URL. */
export function Filtres({ selects = [], recherche, mois }: { selects?: { name: string; label: string; options: Option[] }[]; recherche?: string; mois?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");

  const maj = (name: string, value: string) => {
    const p = new URLSearchParams(params);
    if (value) p.set(name, value); else p.delete(name);
    p.delete("page");
    router.push(`${pathname}?${p.toString()}`);
  };

  useEffect(() => {
    if (!recherche) return;
    const t = setTimeout(() => { if ((params.get("q") ?? "") !== q) maj("q", q); }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      {recherche && (
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={recherche} className="champ w-full rounded-full sm:w-64" aria-label={recherche} />
      )}
      {selects.map((s) => (
        <select key={s.name} aria-label={s.label} className="champ w-auto rounded-full" value={params.get(s.name) ?? ""} onChange={(e) => maj(s.name, e.target.value)}>
          <option value="">{s.label}</option>
          {s.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      ))}
      {mois && (
        <input type="month" aria-label="Mois" className="champ w-auto rounded-full" value={params.get("mois") ?? ""} onChange={(e) => maj("mois", e.target.value)} />
      )}
    </div>
  );
}
