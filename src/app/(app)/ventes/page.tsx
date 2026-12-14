import Link from "next/link";
import type { Metadata } from "next";
import { and, count, desc, eq, ilike, inArray, or, sql, sum } from "drizzle-orm";
import { Plus } from "lucide-react";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { filtreLieux } from "@/lib/queries/lieux";
import { CANAL_LABELS, SOURCE_LABELS as SOURCE, STATUT_VENTE, dateHeure, eur, num } from "@/lib/format";
import { Carte, PageHeader, Pastille, Vide } from "@/components/ui";
import { Filtres } from "@/components/filtres";
import { FiltreLieu } from "@/components/filtre-lieu";
import { Pagination } from "@/components/pagination";

export const metadata: Metadata = { title: "Ventes" };
const PAR_PAGE = 30;


export default async function VentesPage({ searchParams }: PageProps<"/ventes">) {
  const user = await requirePermission("ventes_voir");
  const sp = (await searchParams) as Record<string, string | undefined>;
  const { visibles, ids, choisi } = await filtreLieux(user, sp.lieu);
  const page = Math.max(1, Number(sp.page) || 1);

  const conds = [inArray(schema.ventes.lieuId, ids)];
  if (sp.canal && sp.canal in CANAL_LABELS) conds.push(eq(schema.ventes.canal, sp.canal as keyof typeof CANAL_LABELS));
  if (sp.statut && sp.statut in STATUT_VENTE) conds.push(eq(schema.ventes.statut, sp.statut as keyof typeof STATUT_VENTE));
  if (sp.mois && /^\d{4}-\d{2}$/.test(sp.mois)) conds.push(sql`to_char(${schema.ventes.date} at time zone 'Europe/Paris', 'YYYY-MM') = ${sp.mois}`);
  if (sp.q) conds.push(or(ilike(schema.ventes.numero, `%${sp.q}%`), ilike(schema.clients.nom, `%${sp.q}%`))!);
  const where = and(...conds);

  const [rows, [tot]] = await Promise.all([
    db.select({
      id: schema.ventes.id, numero: schema.ventes.numero, date: schema.ventes.date, canal: schema.ventes.canal, statut: schema.ventes.statut,
      totalTtc: schema.ventes.totalTtc, source: schema.ventes.source, paiement: schema.ventes.moyenPaiement, client: schema.clients.nom, lieu: schema.lieux.nom,
    })
      .from(schema.ventes)
      .leftJoin(schema.clients, eq(schema.clients.id, schema.ventes.clientId))
      .innerJoin(schema.lieux, eq(schema.lieux.id, schema.ventes.lieuId))
      .where(where).orderBy(desc(schema.ventes.date)).limit(PAR_PAGE).offset((page - 1) * PAR_PAGE),
    db.select({ n: count(), ca: sum(sql`case when ${schema.ventes.statut} <> 'annulee' then ${schema.ventes.totalTtc} else 0 end`) })
      .from(schema.ventes).leftJoin(schema.clients, eq(schema.clients.id, schema.ventes.clientId)).where(where),
  ]);
  const n = Number(tot.n);

  return (
    <>
      <PageHeader
        surtitre="Commerce"
        titre="Ventes"
        description="Toutes les ventes : boutique et salons (caisse), e-shop (Shopify) et revendeurs."
        actions={
          <>
            <FiltreLieu lieux={visibles} valeur={choisi} />
            {can(user.role, "ventes_creer") && <Link href="/ventes/nouvelle" className="btn-primaire"><Plus size={16} /> Nouvelle vente</Link>}
          </>
        }
      />
      <Filtres
        recherche="N° de vente ou client"
        mois
        selects={[
          { name: "canal", label: "Tous les canaux", options: Object.entries(CANAL_LABELS).map(([value, label]) => ({ value, label })) },
          { name: "statut", label: "Tous les statuts", options: Object.entries(STATUT_VENTE).map(([value, s]) => ({ value, label: s.label })) },
        ]}
      />
      <Carte padding={false}>
        <div className="flex items-baseline justify-between border-b border-ivoire-2 px-5 py-3 text-sm">
          <span className="text-gris">{num(n)} vente{n > 1 ? "s" : ""}</span>
          <span>Total <strong className="font-display text-xl font-medium">{eur(Number(tot.ca ?? 0))}</strong> TTC</span>
        </div>
        {rows.length === 0 ? (
          <Vide titre="Aucune vente" texte="Aucune vente ne correspond à ces filtres." />
        ) : (
          <div className="overflow-x-auto">
            <table className="tableau">
              <thead>
                <tr><th>N°</th><th>Date</th><th>Client</th><th>Canal</th><th className="hidden md:table-cell">Lieu</th><th className="hidden lg:table-cell">Paiement</th><th>Statut</th><th className="text-right">Montant TTC</th></tr>
              </thead>
              <tbody>
                {rows.map((v) => (
                  <tr key={v.id}>
                    <td><Link href={`/ventes/${v.id}`} className="font-medium hover:text-or">{v.numero}</Link></td>
                    <td className="whitespace-nowrap text-gris">{dateHeure(v.date)}</td>
                    <td>{v.client ?? <span className="text-gris">Client de passage</span>}</td>
                    <td><span>{CANAL_LABELS[v.canal]}</span><span className="ml-1.5 text-xs text-gris-clair">{SOURCE[v.source] ?? v.source}</span></td>
                    <td className="hidden text-gris md:table-cell">{v.lieu}</td>
                    <td className="hidden text-gris lg:table-cell">{v.paiement}</td>
                    <td><Pastille ton={STATUT_VENTE[v.statut].ton}>{STATUT_VENTE[v.statut].label}</Pastille></td>
                    <td className={`text-right font-medium ${v.statut === "annulee" ? "text-gris line-through" : ""}`}>{eur(v.totalTtc)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} pages={Math.ceil(n / PAR_PAGE)} params={sp} />
      </Carte>
    </>
  );
}
