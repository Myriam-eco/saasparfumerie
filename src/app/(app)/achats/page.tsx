import Link from "next/link";
import type { Metadata } from "next";
import { sql } from "drizzle-orm";
import { Plus } from "lucide-react";
import { db } from "@/db";
import { requirePermission } from "@/lib/guard";
import { dateCourte, eur, eur0 } from "@/lib/format";
import { STATUT_COMMANDE } from "@/lib/statuts";
import { Carte, PageHeader, Pastille, Vide } from "@/components/ui";
import { Filtres } from "@/components/filtres";

export const metadata: Metadata = { title: "Achats" };

export default async function AchatsPage({ searchParams }: PageProps<"/achats">) {
  const user = await requirePermission("achats");
  const sp = (await searchParams) as Record<string, string | undefined>;
  const statut = sp.statut && sp.statut in STATUT_COMMANDE ? sp.statut : null;
  const rows = await db.execute<{ id: number; numero: string; date: string; date_prevue: string | null; statut: keyof typeof STATUT_COMMANDE; total_ht: number; fournisseur: string; lieu: string; en_retard: boolean }>(sql`
    select c.id, c.numero, c.date, c.date_prevue, c.statut, c.total_ht, f.nom fournisseur, l.nom lieu,
      (c.statut in ('envoyee','partielle') and c.date_prevue < current_date) en_retard
    from commandes_achat c join fournisseurs f on f.id = c.fournisseur_id join lieux l on l.id = c.lieu_id
    where (${statut}::text is null or c.statut::text = ${statut})
    order by case c.statut when 'brouillon' then 0 when 'envoyee' then 1 when 'partielle' then 1 else 2 end, c.date desc`);
  const enCours = rows.filter((r) => r.statut === "envoyee" || r.statut === "partielle");
  return (
    <>
      <PageHeader
        surtitre="Logistique"
        titre="Achats"
        description="Commandes aux fournisseurs, de l'envoi à la réception. Les articles reçus entrent automatiquement en stock."
        actions={user.role !== "comptable" && <Link href="/achats/nouvelle" className="btn-primaire"><Plus size={16} /> Nouvelle commande</Link>}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="carte p-5"><p className="surtitre">Commandes en cours</p><p className="mt-2 font-display text-4xl">{enCours.length}</p></div>
        <div className="carte p-5"><p className="surtitre">Montant en cours</p><p className="mt-2 font-display text-4xl">{eur0(enCours.reduce((s, r) => s + Number(r.total_ht), 0))}</p><p className="text-xs text-gris">HT</p></div>
        <div className="carte p-5"><p className="surtitre">En retard</p><p className="mt-2 font-display text-4xl text-rouge">{rows.filter((r) => r.en_retard).length}</p></div>
      </div>
      <Filtres selects={[{ name: "statut", label: "Tous les statuts", options: Object.entries(STATUT_COMMANDE).map(([value, s]) => ({ value, label: s.label })) }]} />
      <Carte padding={false}>
        {rows.length === 0 ? <Vide titre="Aucune commande" /> : (
          <div className="overflow-x-auto">
            <table className="tableau">
              <thead><tr><th>N°</th><th>Fournisseur</th><th className="hidden md:table-cell">Passée le</th><th>Livraison prévue</th><th>Statut</th><th className="text-right">Total HT</th></tr></thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id}>
                    <td><Link href={`/achats/${c.id}`} className="font-medium hover:text-or">{c.numero}</Link></td>
                    <td>{c.fournisseur}<p className="text-xs text-gris">vers {c.lieu}</p></td>
                    <td className="hidden text-gris md:table-cell">{dateCourte(c.date)}</td>
                    <td className={c.en_retard ? "text-rouge" : "text-gris"}>{c.date_prevue ? dateCourte(c.date_prevue) : "–"}{c.en_retard && " · en retard"}</td>
                    <td><Pastille ton={STATUT_COMMANDE[c.statut].ton}>{STATUT_COMMANDE[c.statut].label}</Pastille></td>
                    <td className="text-right font-medium">{eur(Number(c.total_ht))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Carte>
    </>
  );
}
