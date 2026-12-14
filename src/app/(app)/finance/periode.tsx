"use client";

import { useRouter } from "next/navigation";

export function SelecteurPeriode({ debut, fin }: { debut: string; fin: string }) {
  const router = useRouter();
  const aller = (d: string, f: string) => router.push(`/finance?debut=${d}&fin=${f}`);
  const annee = Number(fin.slice(0, 4));
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select aria-label="Raccourci" className="champ w-auto" value="" onChange={(e) => {
        const v = e.target.value;
        if (v === "annee") aller(`${annee}-01-01`, `${annee}-12-31`);
        if (v === "precedente") aller(`${annee - 1}-01-01`, `${annee - 1}-12-31`);
        if (v.startsWith("t")) { const t = Number(v.slice(1)); const m = (t - 1) * 3 + 1; aller(`${annee}-${String(m).padStart(2, "0")}-01`, new Date(Date.UTC(annee, m + 2, 0)).toISOString().slice(0, 10)); }
      }}>
        <option value="">Période…</option>
        <option value="annee">Année {annee}</option>
        <option value="precedente">Année {annee - 1}</option>
        {[1, 2, 3, 4].map((t) => <option key={t} value={`t${t}`}>T{t} {annee}</option>)}
      </select>
      <input type="date" aria-label="Début" className="champ w-auto" value={debut} onChange={(e) => e.target.value && aller(e.target.value, fin)} />
      <input type="date" aria-label="Fin" className="champ w-auto" value={fin} onChange={(e) => e.target.value && aller(debut, e.target.value)} />
    </div>
  );
}
