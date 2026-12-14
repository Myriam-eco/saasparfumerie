import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/** Totaux d'une journée pour un lieu, par moyen de paiement (heure de Paris). */
export async function totauxJour(lieuId: number, jour: string) {
  const rows = await db.execute<{ paiement: string; nb: number; total: number }>(sql`
    select coalesce(moyen_paiement, 'Non précisé') paiement, count(*)::int nb, sum(total_ttc)::int total
    from ventes
    where lieu_id = ${lieuId} and statut <> 'annulee' and (date at time zone 'Europe/Paris')::date = ${jour}::date
    group by 1 order by 3 desc`);
  return rows.map((r) => ({ ...r, nb: Number(r.nb), total: Number(r.total) }));
}
