import Link from "next/link";
import type { Metadata } from "next";
import { sql } from "drizzle-orm";
import { Plus } from "lucide-react";
import { db } from "@/db";
import { requirePermission } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { eur, num, percent, htDepuisTtc } from "@/lib/format";
import { Carte, PageHeader, Pastille } from "@/components/ui";
import { Filtres } from "@/components/filtres";

export const metadata: Metadata = { title: "Catalogue" };

const TYPES = { parfum: "Parfum", coffret: "Coffret", maison: "Maison", voiture: "Voiture", accessoire: "Accessoire" } as const;

export default async function CataloguePage({ searchParams }: PageProps<"/catalogue">) {
  const user = await requirePermission("catalogue_voir");
  const sp = (await searchParams) as Record<string, string | undefined>;
  const marges = can(user.role, "voir_marges");
  const q = sp.q ? `%${sp.q}%` : null;
  const rows = await db.execute<{
    produit_id: number; produit: string; type: keyof typeof TYPES; nez: string | null; gamme: string | null; gamme_ordre: number | null; pactif: boolean;
    variante_id: number; format: string; sku: string; prix_ttc: number; prix_revendeur_ht: number | null; cout_revient: number; seuil_alerte: number; vactif: boolean;
    stock: string; kit: boolean;
  }>(sql`
    select p.id produit_id, p.nom produit, p.type, p.nez, g.nom gamme, g.ordre gamme_ordre, p.actif pactif,
      v.id variante_id, v.format, v.sku, v.prix_ttc, v.prix_revendeur_ht, v.cout_revient, v.seuil_alerte, v.actif vactif,
      coalesce((select sum(s.quantite) from stocks s where s.variante_id = v.id), 0) stock,
      exists (select 1 from nomenclatures n where n.kit_variante_id = v.id) kit
    from produits p left join gammes g on g.id = p.gamme_id join variantes v on v.produit_id = p.id
    where (${q}::text is null or p.nom ilike ${q} or v.sku ilike ${q})
      and (${sp.type ?? null}::text is null or p.type::text = ${sp.type ?? null})
    order by g.ordre nulls last, p.nom, v.prix_ttc desc`);

  const gammes = new Map<string, Map<number, typeof rows>>();
  for (const r of rows) {
    const g = r.gamme ?? "Sans gamme";
    if (!gammes.has(g)) gammes.set(g, new Map());
    const prods = gammes.get(g)!;
    if (!prods.has(r.produit_id)) prods.set(r.produit_id, [] as unknown as typeof rows);
    prods.get(r.produit_id)!.push(r);
  }
  const nbProduits = new Set(rows.map((r) => r.produit_id)).size;

  return (
    <>
      <PageHeader
        surtitre="Commerce"
        titre="Catalogue"
        description={`${num(nbProduits)} produits, ${num(rows.length)} déclinaisons. Prix publics alignés sur maisongamalion.fr.`}
        actions={can(user.role, "catalogue_modifier") && <Link href="/catalogue/nouveau" className="btn-primaire"><Plus size={16} /> Nouveau produit</Link>}
      />
      <Filtres recherche="Produit ou SKU" selects={[{ name: "type", label: "Tous les types", options: Object.entries(TYPES).map(([value, label]) => ({ value, label })) }]} />
      <div className="space-y-6">
        {[...gammes.entries()].map(([gamme, prods]) => (
          <Carte key={gamme} titre={gamme} action={<span className="text-xs text-gris">{prods.size} produit{prods.size > 1 ? "s" : ""}</span>} padding={false}>
            <div className="overflow-x-auto">
              <table className="tableau">
                <thead>
                  <tr>
                    <th>Produit</th><th>Format</th><th className="hidden md:table-cell">SKU</th><th className="text-right">Prix TTC</th>
                    {marges && <th className="hidden text-right lg:table-cell">Revendeur HT</th>}
                    {marges && <th className="hidden text-right lg:table-cell">Coût</th>}
                    {marges && <th className="text-right">Marge</th>}
                    <th className="text-right">Stock</th>
                  </tr>
                </thead>
                <tbody>
                  {[...prods.values()].map((vs) =>
                    vs.map((v, i) => {
                      const ht = htDepuisTtc(v.prix_ttc);
                      const stock = Number(v.stock);
                      return (
                        <tr key={v.variante_id} className={!v.vactif || !v.pactif ? "opacity-50" : ""}>
                          {i === 0 && (
                            <td rowSpan={vs.length} className="align-top">
                              <Link href={`/catalogue/${v.produit_id}`} className="font-medium hover:text-or">{v.produit}</Link>
                              <p className="text-xs text-gris">{TYPES[v.type]}{v.nez ? ` · ${v.nez}` : ""}</p>
                            </td>
                          )}
                          <td>{v.format}</td>
                          <td className="hidden text-xs text-gris md:table-cell">{v.sku}</td>
                          <td className="text-right">{eur(v.prix_ttc)}</td>
                          {marges && <td className="hidden text-right text-gris lg:table-cell">{v.prix_revendeur_ht ? eur(v.prix_revendeur_ht) : "–"}</td>}
                          {marges && <td className="hidden text-right text-gris lg:table-cell">{eur(v.cout_revient)}</td>}
                          {marges && <td className="text-right">{ht ? percent((ht - v.cout_revient) / ht) : "–"}</td>}
                          <td className="text-right">
                            {v.kit ? <span className="text-xs text-gris">composé</span> : (
                              <Pastille ton={stock <= 0 ? "rouge" : stock < v.seuil_alerte * 2 ? "ambre" : "neutre"}>{num(stock)}</Pastille>
                            )}
                          </td>
                        </tr>
                      );
                    }),
                  )}
                </tbody>
              </table>
            </div>
          </Carte>
        ))}
      </div>
    </>
  );
}
