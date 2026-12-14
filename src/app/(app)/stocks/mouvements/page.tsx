import Link from "next/link";
import type { Metadata } from "next";
import { and, count, desc, eq, ilike, inArray, or } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { filtreLieux } from "@/lib/queries/lieux";
import { MOUVEMENT_LABELS, dateHeure, num } from "@/lib/format";
import { Carte, PageHeader } from "@/components/ui";
import { Filtres } from "@/components/filtres";
import { FiltreLieu } from "@/components/filtre-lieu";
import { Pagination } from "@/components/pagination";

export const metadata: Metadata = { title: "Mouvements de stock" };
const PAR_PAGE = 50;

export default async function MouvementsPage({ searchParams }: PageProps<"/stocks/mouvements">) {
  const user = await requirePermission("stocks_voir");
  const sp = (await searchParams) as Record<string, string | undefined>;
  const { visibles, ids, choisi } = await filtreLieux(user, sp.lieu);
  const page = Math.max(1, Number(sp.page) || 1);
  const conds = [inArray(schema.mouvements.lieuId, ids)];
  if (sp.type && sp.type in MOUVEMENT_LABELS) conds.push(eq(schema.mouvements.type, sp.type as keyof typeof MOUVEMENT_LABELS));
  if (sp.q) conds.push(or(ilike(schema.produits.nom, `%${sp.q}%`), ilike(schema.variantes.sku, `%${sp.q}%`), ilike(schema.mouvements.reference, `%${sp.q}%`))!);
  const where = and(...conds);
  const [rows, [{ n }]] = await Promise.all([
    db.select({ m: schema.mouvements, produit: schema.produits.nom, format: schema.variantes.format, lieu: schema.lieux.nom, user: schema.users.nom })
      .from(schema.mouvements)
      .innerJoin(schema.variantes, eq(schema.variantes.id, schema.mouvements.varianteId))
      .innerJoin(schema.produits, eq(schema.produits.id, schema.variantes.produitId))
      .innerJoin(schema.lieux, eq(schema.lieux.id, schema.mouvements.lieuId))
      .leftJoin(schema.users, eq(schema.users.id, schema.mouvements.userId))
      .where(where).orderBy(desc(schema.mouvements.date), desc(schema.mouvements.id)).limit(PAR_PAGE).offset((page - 1) * PAR_PAGE),
    db.select({ n: count() }).from(schema.mouvements)
      .innerJoin(schema.variantes, eq(schema.variantes.id, schema.mouvements.varianteId))
      .innerJoin(schema.produits, eq(schema.produits.id, schema.variantes.produitId)).where(where),
  ]);
  return (
    <>
      <Link href="/stocks" className="btn-discret -ml-3 mb-4"><ArrowLeft size={16} /> Stocks</Link>
      <PageHeader surtitre="Logistique" titre="Mouvements de stock" description="Chaque entrée et sortie, avec son origine. Rien ne bouge sans laisser de trace." actions={<FiltreLieu lieux={visibles} valeur={choisi} />} />
      <Filtres recherche="Produit, SKU ou référence" selects={[{ name: "type", label: "Tous les mouvements", options: Object.entries(MOUVEMENT_LABELS).map(([value, label]) => ({ value, label })) }]} />
      <Carte padding={false}>
        <div className="overflow-x-auto">
          <table className="tableau">
            <thead><tr><th>Date</th><th>Article</th><th>Mouvement</th><th className="hidden md:table-cell">Lieu</th><th className="hidden lg:table-cell">Référence</th><th className="hidden lg:table-cell">Par</th><th className="text-right">Quantité</th></tr></thead>
            <tbody>
              {rows.map(({ m, produit, format, lieu, user: par }) => (
                <tr key={m.id}>
                  <td className="whitespace-nowrap text-gris">{dateHeure(m.date)}</td>
                  <td>{produit} <span className="text-gris">{format}</span></td>
                  <td>{MOUVEMENT_LABELS[m.type]}{m.motif && <p className="text-xs text-gris">{m.motif}</p>}</td>
                  <td className="hidden text-gris md:table-cell">{lieu}</td>
                  <td className="hidden text-gris lg:table-cell">{m.reference ?? "–"}</td>
                  <td className="hidden text-gris lg:table-cell">{par ?? "Automatique"}</td>
                  <td className={`text-right font-medium ${m.quantite < 0 ? "text-rouge" : "text-vert"}`}>{m.quantite > 0 ? "+" : ""}{num(m.quantite)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination page={page} pages={Math.ceil(Number(n) / PAR_PAGE)} params={sp} />
      </Carte>
    </>
  );
}
