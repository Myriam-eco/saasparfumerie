import Link from "next/link";
import type { Metadata } from "next";
import { requirePermission } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { CANAL_LABELS, eur0, num, percent } from "@/lib/format";
import { syntheseMois } from "@/lib/synthese";
import { Carte, PageHeader, Pastille } from "@/components/ui";
import { Filtres } from "@/components/filtres";

export const metadata: Metadata = { title: "Synthèse du mois" };

const evo = (a: number, b: number) => (b ? (a - b) / b : null);
function Evo({ a, b }: { a: number; b: number }) {
  const e = evo(a, b);
  if (e == null) return <span className="text-gris-clair">–</span>;
  return <span className={e >= 0 ? "text-vert" : "text-rouge"}>{e >= 0 ? "+" : ""}{percent(e)}</span>;
}

export default async function SynthesePage({ searchParams }: PageProps<"/pilotage/synthese">) {
  const user = await requirePermission("pilotage");
  const sp = (await searchParams) as Record<string, string | undefined>;
  const d = new Date();
  const courant = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  const mois = sp.mois && /^\d{4}-\d{2}$/.test(sp.mois) ? sp.mois : courant;
  const s = await syntheseMois(mois);
  const marges = can(user.role, "voir_marges");
  const ca = s.canaux.reduce((t, c) => t + c.ca, 0);
  const marge = s.canaux.reduce((t, c) => t + c.marge, 0);
  const caPrec = s.canaux.reduce((t, c) => t + c.ca_prec, 0);
  const caN1 = s.canaux.reduce((t, c) => t + c.ca_n1, 0);
  const titre = new Date(`${mois}-15`).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });

  return (
    <>
      <PageHeader surtitre="Pilotage" titre={`Synthèse de ${titre}`} description={`Le point du mois en une page${mois === courant ? " (mois en cours, à date)" : ""}. Elle part aussi par e-mail aux dirigeants le 1er de chaque mois si l'envoi automatique est activé.`} />
      <Filtres mois />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="carte p-5"><p className="surtitre">CA HT</p><p className="mt-2 font-display text-4xl">{eur0(ca)}</p><p className="mt-1 text-xs text-gris"><Evo a={ca} b={caPrec} /> vs mois précédent · <Evo a={ca} b={caN1} /> vs N-1</p></div>
        {marges && <div className="carte p-5"><p className="surtitre">Marge brute</p><p className="mt-2 font-display text-4xl">{eur0(marge)}</p><p className="mt-1 text-xs text-gris">{ca ? percent(marge / ca) : "–"} du CA</p></div>}
        <Link href="/pilotage?statut=rupture" className="carte p-5 hover:border-or"><p className="surtitre">Ruptures</p><p className="mt-2 font-display text-4xl text-rouge">{s.ruptures.length}</p><p className="mt-1 text-xs text-gris">{s.reappro.length} à réapprovisionner · {s.dormants} sans vente</p></Link>
        <Link href="/hotels" className="carte p-5 hover:border-or"><p className="surtitre">Professionnels</p><p className="mt-2 font-display text-4xl">{num(Number(s.b2b.devis_acceptes))} / {num(Number(s.b2b.devis))}</p><p className="mt-1 text-xs text-gris">devis acceptés · {num(Number(s.b2b.signes))} nouveau(x) partenaire(s)</p></Link>
      </div>
      <div className="grid gap-6 xl:grid-cols-3">
        <Carte titre="Par canal" padding={false} className="xl:col-span-2">
          <table className="tableau">
            <thead><tr><th>Canal</th><th className="text-right">CA HT</th><th className="text-right">vs mois préc.</th><th className="text-right">vs N-1</th>{marges && <th className="text-right">Marge</th>}<th className="text-right">Encaissé</th></tr></thead>
            <tbody>
              {s.canaux.map((c) => (
                <tr key={c.canal}>
                  <td>{CANAL_LABELS[c.canal as keyof typeof CANAL_LABELS]}</td><td className="text-right">{eur0(c.ca)}</td>
                  <td className="text-right"><Evo a={c.ca} b={c.ca_prec} /></td><td className="text-right"><Evo a={c.ca} b={c.ca_n1} /></td>
                  {marges && <td className="text-right">{eur0(c.marge)}</td>}<td className="text-right">{eur0(c.encaisse)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Carte>
        <Carte titre="Meilleures ventes" padding={false}>
          <ul className="divide-y divide-ivoire-2">
            {s.top.length === 0 && <li className="px-5 py-3 text-sm text-gris">Aucune vente ce mois-ci.</li>}
            {s.top.map((t) => <li key={t.article} className="flex justify-between px-5 py-3 text-sm"><span>{t.article}</span><span className="text-gris">{num(t.qte)} · {eur0(t.ca)}</span></li>)}
          </ul>
        </Carte>
        <Carte titre="À commander" padding={false} className="xl:col-span-2">
          <ul className="divide-y divide-ivoire-2">
            {[...s.ruptures, ...s.reappro].length === 0 && <li className="px-5 py-3 text-sm text-gris">Aucun besoin de réapprovisionnement.</li>}
            {[...s.ruptures, ...s.reappro].slice(0, 12).map((r) => (
              <li key={r.id} className="flex items-center justify-between px-5 py-3 text-sm">
                <span>{r.produit} · {r.format}</span>
                <span className="flex items-center gap-3"><span className="text-gris">{num(r.besoin)} à commander</span><Pastille ton={r.statut === "rupture" ? "rouge" : "ambre"}>{r.statut === "rupture" ? "Rupture" : `${r.couverture ?? 0} j de stock`}</Pastille></span>
              </li>
            ))}
          </ul>
        </Carte>
        <Carte titre="Salons et partenaires">
          <ul className="space-y-2 text-sm">
            <li>{num(Number(s.b2b.evenements))} événement(s) ce mois, {num(Number(s.b2b.contacts_salons))} contact(s) pris</li>
            <li>{num(Number(s.b2b.en_cours))} partenaire(s) qualifié(s) ou en négociation</li>
            <li>{num(Number(s.b2b.reassorts))} réassort(s) livré(s)</li>
            <li>{eur0(Number(s.b2b.devis_montant))} HT de devis émis</li>
          </ul>
        </Carte>
      </div>
    </>
  );
}
