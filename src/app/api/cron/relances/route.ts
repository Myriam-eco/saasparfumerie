import { timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { relancer } from "@/lib/relances";
import { journaliserSync } from "@/lib/reglages";

/**
 * Relances automatiques des fournisseurs, à appeler une fois par jour (cron de l'hébergeur) :
 *   GET /api/cron/relances  avec l'en-tête  Authorization: Bearer <CRON_SECRET>
 * Relance : commande envoyée non confirmée depuis 3 jours, ou livraison en retard ; au plus 3 relances, espacées de 3 jours.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const recu = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!secret || recu.length !== secret.length || !timingSafeEqual(Buffer.from(recu), Buffer.from(secret))) {
    return new Response("Accès refusé", { status: 401 });
  }
  const aRelancer = await db.execute<{ id: number }>(sql`
    select id from commandes_achat
    where statut in ('envoyee', 'partielle') and nb_relances < 3
      and (derniere_relance is null or derniere_relance < now() - interval '3 days')
      and ((confirmee_le is null and coalesce(envoyee_le, date) < now() - interval '3 days') or date_prevue < current_date)`);
  let ok = 0;
  const erreurs: string[] = [];
  for (const c of aRelancer) {
    const r = await relancer(c.id, null, "Le service achats");
    if (r.ok) ok++; else if (r.error) erreurs.push(`${c.id} : ${r.error}`);
  }
  if (aRelancer.length) {
    await journaliserSync({ source: "fournisseurs", operation: "relances automatiques", statut: erreurs.length ? "partiel" : "ok", resume: `${ok} relance(s) envoyée(s)${erreurs.length ? `, ${erreurs.length} impossible(s)` : ""}`, details: erreurs });
  }
  return Response.json({ relances: ok, erreurs });
}
