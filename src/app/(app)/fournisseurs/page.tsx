import Link from "next/link";
import type { Metadata } from "next";
import { sql } from "drizzle-orm";
import { Plus } from "lucide-react";
import { db } from "@/db";
import { requirePermission } from "@/lib/guard";
import { eur0 } from "@/lib/format";
import { Carte, PageHeader, Pastille, Vide } from "@/components/ui";

export const metadata: Metadata = { title: "Fournisseurs" };

export default async function FournisseursPage() {
  await requirePermission("fournisseurs");
  const rows = await db.execute<{ id: number; nom: string; categorie: string; ville: string | null; delai_jours: number | null; email: string | null; actif: boolean; achats_12m: string; en_cours: string; derniere: string | null }>(sql`
    select f.id, f.nom, f.categorie, f.ville, f.delai_jours, f.email, f.actif,
      coalesce(sum(c.total_ht) filter (where c.statut <> 'annulee' and c.date > now() - interval '12 months'), 0) achats_12m,
      count(c.id) filter (where c.statut in ('envoyee','partielle')) en_cours,
      max(c.date) derniere
    from fournisseurs f left join commandes_achat c on c.fournisseur_id = f.id
    group by f.id order by f.actif desc, achats_12m desc, f.nom`);
  return (
    <>
      <PageHeader
        surtitre="Logistique"
        titre="Fournisseurs"
        description="Laboratoires, verriers, bouchonniers, cartonniers, conditionneurs : tous les partenaires de la chaîne."
        actions={<Link href="/fournisseurs/nouveau" className="btn-primaire"><Plus size={16} /> Nouveau fournisseur</Link>}
      />
      <Carte padding={false}>
        {rows.length === 0 ? <Vide titre="Aucun fournisseur" /> : (
          <div className="overflow-x-auto">
            <table className="tableau">
              <thead><tr><th>Fournisseur</th><th>Catégorie</th><th className="hidden md:table-cell">Délai</th><th className="text-right">Achats 12 mois</th><th className="text-right">En cours</th></tr></thead>
              <tbody>
                {rows.map((f) => (
                  <tr key={f.id} className={f.actif ? "" : "opacity-50"}>
                    <td><Link href={`/fournisseurs/${f.id}`} className="font-medium hover:text-or">{f.nom}</Link><p className="text-xs text-gris">{[f.ville, f.email].filter(Boolean).join(" · ")}</p></td>
                    <td><Pastille>{f.categorie}</Pastille></td>
                    <td className="hidden text-gris md:table-cell">{f.delai_jours != null ? `${f.delai_jours} j` : "–"}</td>
                    <td className="text-right">{eur0(Number(f.achats_12m))}</td>
                    <td className="text-right">{Number(f.en_cours) > 0 ? <Pastille ton="ambre">{f.en_cours}</Pastille> : <span className="text-gris-clair">–</span>}</td>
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
