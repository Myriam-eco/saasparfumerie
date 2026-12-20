import type { Metadata } from "next";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePermission } from "@/lib/guard";
import { dateCourte, eur0, num } from "@/lib/format";
import Link from "next/link";
import { Download } from "lucide-react";
import { Carte, PageHeader, Pastille } from "@/components/ui";
import { Filtres } from "@/components/filtres";
import { Pagination } from "@/components/pagination";
import { FormAction } from "@/components/form-action";
import { creerClient } from "@/actions/clients";
import { SEGMENTS, statsClients } from "@/lib/queries/clients";

export const metadata: Metadata = { title: "Clients" };
const PAR_PAGE = 40;

export default async function ClientsPage({ searchParams }: PageProps<"/clients">) {
  await requirePermission("clients");
  const sp = (await searchParams) as Record<string, string | undefined>;
  const page = Math.max(1, Number(sp.page) || 1);
  const q = sp.q ? `%${sp.q}%` : null;
  const type = sp.type === "revendeur" ? true : sp.type === "particulier" ? false : null;
  const segment = sp.segment && sp.segment in SEGMENTS ? sp.segment : null;
  const [rows, comptes] = await Promise.all([
    db.execute<{ id: number; nom: string; email: string | null; ville: string | null; est_revendeur: boolean; consentement_marketing: boolean; nb: string; ca: string; derniere: string | null; segment: string | null; total: string }>(sql`
      with stats as (${statsClients}) select *, count(*) over () total from stats
      where (${q}::text is null or nom ilike ${q} or email ilike ${q} or ville ilike ${q})
        and (${type}::boolean is null or est_revendeur = ${type})
        and (${segment}::text is null or segment = ${segment})
      order by ca desc, nom limit ${PAR_PAGE} offset ${(page - 1) * PAR_PAGE}`),
    db.execute<{ segment: string; n: number; optin: number }>(sql`with stats as (${statsClients}) select segment, count(*)::int n, count(*) filter (where consentement_marketing and email is not null)::int optin from stats where segment is not null group by segment`),
  ]);
  const total = Number(rows[0]?.total ?? 0);
  return (
    <>
      <PageHeader surtitre="Commerce" titre="Clients" description="Une fiche unique par client, que l'achat ait lieu en boutique, en ligne ou chez un revendeur. Les segments aident à fidéliser : remercier les meilleurs clients, relancer ceux qui ne reviennent plus." />
      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {(Object.entries(SEGMENTS) as [keyof typeof SEGMENTS, (typeof SEGMENTS)[keyof typeof SEGMENTS]][]).filter(([k]) => k !== "inactif").map(([k, seg]) => {
          const c = comptes.find((x) => x.segment === k);
          return (
            <div key={k} className={`carte p-4 ${segment === k ? "!border-or" : ""}`}>
              <Link href={segment === k ? "/clients" : `/clients?segment=${k}`} className="block hover:text-or">
                <p className="surtitre">{seg.label}</p>
                <p className="mt-1 font-display text-3xl">{num(c?.n ?? 0)}</p>
                <p className="text-xs text-gris">{seg.aide}</p>
              </Link>
              {(c?.optin ?? 0) > 0 && <a href={`/api/exports/clients?segment=${k}`} className="mt-2 inline-flex items-center gap-1 text-xs text-or hover:underline"><Download size={12} /> {c!.optin} e-mail(s) avec consentement</a>}
            </div>
          );
        })}
      </div>
      <Filtres recherche="Nom, e-mail ou ville" selects={[{ name: "type", label: "Tous les clients", options: [{ value: "particulier", label: "Particuliers" }, { value: "revendeur", label: "Revendeurs" }] },
        { name: "segment", label: "Tous les segments", options: Object.entries(SEGMENTS).map(([value, s]) => ({ value, label: s.label })) }]} />
      <div className="grid gap-6 xl:grid-cols-4">
        <Carte padding={false} className="xl:col-span-3">
          <div className="overflow-x-auto">
            <table className="tableau">
              <thead><tr><th>Client</th><th className="hidden md:table-cell">Ville</th><th className="text-right">Achats</th><th className="text-right">Total TTC</th><th className="hidden text-right lg:table-cell">Dernier achat</th></tr></thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <p className="flex flex-wrap items-center gap-2"><Link href={`/clients/${c.id}`} className="font-medium hover:text-or">{c.nom}</Link>{c.est_revendeur && <Pastille ton="or">Revendeur</Pastille>}{c.consentement_marketing && !c.est_revendeur && <Pastille ton="vert">Newsletter</Pastille>}{c.segment && c.segment !== "inactif" && <Pastille ton={SEGMENTS[c.segment as keyof typeof SEGMENTS].ton}>{SEGMENTS[c.segment as keyof typeof SEGMENTS].label}</Pastille>}</p>
                      {c.email && <p className="text-xs text-gris">{c.email}</p>}
                    </td>
                    <td className="hidden text-gris md:table-cell">{c.ville ?? "–"}</td>
                    <td className="text-right">{num(Number(c.nb))}</td>
                    <td className="text-right font-medium">{eur0(Number(c.ca))}</td>
                    <td className="hidden text-right text-gris lg:table-cell">{c.derniere ? dateCourte(c.derniere) : "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pages={Math.ceil(total / PAR_PAGE)} params={sp} />
        </Carte>
        <Carte titre="Nouveau client" className="h-fit">
          <FormAction action={creerClient} bouton="Ajouter" className="space-y-3">
            <div><label className="etiquette" htmlFor="nom">Nom</label><input id="nom" name="nom" required className="champ" /></div>
            <div><label className="etiquette" htmlFor="email">E-mail</label><input id="email" name="email" type="email" className="champ" /></div>
            <div><label className="etiquette" htmlFor="telephone">Téléphone</label><input id="telephone" name="telephone" type="tel" className="champ" /></div>
            <div><label className="etiquette" htmlFor="ville">Ville</label><input id="ville" name="ville" className="champ" /></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="estRevendeur" className="accent-or" /> Revendeur</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="consentement" className="accent-or" /> Accepte les communications (RGPD)</label>
          </FormAction>
        </Carte>
      </div>
    </>
  );
}
