"use client";

import { useRouter } from "next/navigation";

export function SelecteurJour({ lieux, lieuId, jour }: { lieux: { id: number; nom: string }[]; lieuId: number; jour: string }) {
  const router = useRouter();
  const aller = (l: number, j: string) => router.push(`/caisse?lieu=${l}&jour=${j}`);
  return (
    <div className="flex gap-2">
      {lieux.length > 1 && (
        <select aria-label="Point de vente" className="champ" value={lieuId} onChange={(e) => aller(Number(e.target.value), jour)}>
          {lieux.map((l) => <option key={l.id} value={l.id}>{l.nom}</option>)}
        </select>
      )}
      <input aria-label="Jour" type="date" className="champ" value={jour} onChange={(e) => e.target.value && aller(lieuId, e.target.value)} />
    </div>
  );
}
