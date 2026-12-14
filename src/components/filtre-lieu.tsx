"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

export function FiltreLieu({ lieux, valeur, tous = "Tous les lieux" }: { lieux: { id: number; nom: string }[]; valeur: number | null; tous?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  if (lieux.length <= 1) return null;
  return (
    <select
      aria-label="Filtrer par lieu"
      className="champ w-auto rounded-full pr-8"
      value={valeur ?? ""}
      onChange={(e) => {
        const p = new URLSearchParams(params);
        if (e.target.value) p.set("lieu", e.target.value); else p.delete("lieu");
        p.delete("page");
        router.push(`${pathname}?${p.toString()}`);
      }}
    >
      <option value="">{tous}</option>
      {lieux.map((l) => <option key={l.id} value={l.id}>{l.nom}</option>)}
    </select>
  );
}
