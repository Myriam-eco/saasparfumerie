"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const SERIES = [
  { key: "boutique", label: "Boutique", couleur: "#141311" },
  { key: "eshop", label: "E-shop", couleur: "#a8864d" },
  { key: "revendeur", label: "Revendeurs", couleur: "#d9c39a" },
  { key: "hotel", label: "Hôtels", couleur: "#5b6b7a" },
  { key: "salon", label: "Salons", couleur: "#8a9a8e" },
] as const;

const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const libelle = (m: string) => `${MOIS[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`;
const euros = (v: number) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(v);

export function GraphCA({ data }: { data: { mois: string; boutique: number; eshop: number; revendeur: number; hotel: number; salon: number }[] }) {
  const presentes = SERIES.filter((s) => data.some((d) => d[s.key] > 0));
  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-4 text-xs text-gris">
        {presentes.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.couleur }} />
            {s.label}
          </span>
        ))}
      </div>
      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 4, right: 4, left: 4, bottom: 0 }} barCategoryGap="22%">
            <CartesianGrid vertical={false} stroke="#efebe3" />
            <XAxis dataKey="mois" tickFormatter={libelle} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#6f6a62" }} />
            <YAxis tickFormatter={(v) => `${Math.round(v / 1000)} k€`} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#6f6a62" }} width={48} />
            <Tooltip
              cursor={{ fill: "#f7f5f0" }}
              formatter={(v, name) => [euros(Number(v)), SERIES.find((s) => s.key === name)?.label ?? name]}
              labelFormatter={(m) => libelle(String(m))}
              contentStyle={{ borderRadius: 12, border: "1px solid #e4ddd0", fontSize: 12 }}
            />
            {presentes.map((s, i) => (
              <Bar key={s.key} dataKey={s.key} stackId="ca" fill={s.couleur} radius={i === presentes.length - 1 ? [4, 4, 0, 0] : 0} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
