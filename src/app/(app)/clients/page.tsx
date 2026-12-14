import type { Metadata } from "next";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePermission } from "@/lib/guard";
import { dateCourte, eur0, num } from "@/lib/format";
import { Carte, PageHeader, Pastille } from "@/components/ui";
import { Filtres } from "@/components/filtres";
import { Pagination } from "@/components/pagination";
import { FormAction } from "@/components/form-action";
import { creerClient } from "@/actions/clients";

export const metadata: Metadata = { title: "Clients" };
const PAR_PAGE = 40;

export default async function ClientsPage({ searchParams }: PageProps<"/clients">) {
  await requirePermission("clients");
  const sp = (await searchParams) as Record<string, string | undefined>;
  const page = Math.max(1, Number(sp.page) || 1);
  const q = sp.q ? `%${sp.q}%` : null;
  const type = sp.type === "revendeur" ? true : sp.type === "particulier" ? false : null;
  const rows = await db.execute<{ id: number; nom: string; email: string | null; ville: string | null; est_revendeur: boolean; consentement_marketing: boolean; nb: string; ca: string; derniere: string | null; total: string }>(sql`
    select c.id, c.nom, c.email, c.ville, c.est_revendeur, c.consentement_marketing,
      count(v.id) filter (where v.statut <> 'annulee') nb, coalesce(sum(v.total_ttc) filter (where v.statut <> 'annulee'), 0) ca, max(v.date) derniere,
      count(*) over () total
    from clients c left join ventes v on v.client_id = c.id
    where (${q}::text is null or c.nom ilike ${q} or c.email ilike ${q} or c.ville ilike ${q})
      and (${type}::boolean is null or c.est_revendeur = ${type})
    group by c.id order by ca desc, c.nom limit ${PAR_PAGE} offset ${(page - 1) * PAR_PAGE}`);
  const total = Number(rows[0]?.total ?? 0);
  return (
    <>
      <PageHeader surtitre="Commerce" titre="Clients" description="Une fiche unique par client, que l'achat ait lieu en boutique, en ligne ou chez un revendeur." />
      <Filtres recherche="Nom, e-mail ou ville" selects={[{ name: "type", label: "Tous les clients", options: [{ value: "particulier", label: "Particuliers" }, { value: "revendeur", label: "Revendeurs" }] }]} />
      <div className="grid gap-6 xl:grid-cols-4">
        <Carte padding={false} className="xl:col-span-3">
          <div className="overflow-x-auto">
            <table className="tableau">
              <thead><tr><th>Client</th><th className="hidden md:table-cell">Ville</th><th className="text-right">Achats</th><th className="text-right">Total TTC</th><th className="hidden text-right lg:table-cell">Dernier achat</th></tr></thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <p className="flex flex-wrap items-center gap-2">{c.nom}{c.est_revendeur && <Pastille ton="or">Revendeur</Pastille>}{c.consentement_marketing && !c.est_revendeur && <Pastille ton="vert">Newsletter</Pastille>}</p>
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
