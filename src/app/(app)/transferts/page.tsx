import Link from "next/link";
import type { Metadata } from "next";
import { sql } from "drizzle-orm";
import { Plus } from "lucide-react";
import { db } from "@/db";
import { requirePermission } from "@/lib/guard";
import { voitTousLesLieux } from "@/lib/permissions";
import { dateCourte, num } from "@/lib/format";
import { Carte, PageHeader, Pastille, Vide } from "@/components/ui";

export const metadata: Metadata = { title: "Transferts" };
const STATUT_TRANSFERT = { en_cours: ["En route", "ambre"], recu: ["Reçu", "vert"], annule: ["Annulé", "rouge"] } as const;

export default async function TransfertsPage() {
  const user = await requirePermission("transferts");
  // Un responsable ne voit que les transferts qui partent de ses lieux ou y arrivent
  const lieux = voitTousLesLieux(user.role) ? null : user.lieuIds.length ? user.lieuIds : [0];
  const rows = await db.execute<{ id: number; numero: string; date: string; statut: keyof typeof STATUT_TRANSFERT; source: string; dest: string; unites: string; notes: string | null }>(sql`
    select t.id, t.numero, t.date, t.statut, s.nom source, d.nom dest, t.notes,
      (select coalesce(sum(quantite),0) from transfert_lignes l where l.transfert_id = t.id) unites
    from transferts t join lieux s on s.id = t.source_lieu_id join lieux d on d.id = t.dest_lieu_id
    where ${lieux === null} or t.source_lieu_id in ${lieux === null ? sql`(0)` : sql`(${sql.join(lieux.map((l) => sql`${l}`), sql`, `)})`}
      or t.dest_lieu_id in ${lieux === null ? sql`(0)` : sql`(${sql.join(lieux.map((l) => sql`${l}`), sql`, `)})`}
    order by (t.statut = 'en_cours') desc, t.date desc limit 100`);
  return (
    <>
      <PageHeader
        surtitre="Logistique"
        titre="Transferts"
        description="Le stock part du lieu de départ à l'envoi, et arrive au lieu de destination quand il est réceptionné."
        actions={<Link href="/transferts/nouveau" className="btn-primaire"><Plus size={16} /> Nouveau transfert</Link>}
      />
      <Carte padding={false}>
        {rows.length === 0 ? <Vide titre="Aucun transfert" texte="Créez un transfert pour réassortir une boutique depuis l'atelier." /> : (
          <table className="tableau">
            <thead><tr><th>N°</th><th>Date</th><th>Trajet</th><th className="text-right">Unités</th><th>Statut</th></tr></thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id}>
                  <td><Link href={`/transferts/${t.id}`} className="font-medium hover:text-or">{t.numero}</Link></td>
                  <td className="text-gris">{dateCourte(t.date)}</td>
                  <td>{t.source} → {t.dest}{t.notes && <p className="text-xs text-gris">{t.notes}</p>}</td>
                  <td className="text-right">{num(Number(t.unites))}</td>
                  <td><Pastille ton={STATUT_TRANSFERT[t.statut][1]}>{STATUT_TRANSFERT[t.statut][0]}</Pastille></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Carte>
    </>
  );
}
