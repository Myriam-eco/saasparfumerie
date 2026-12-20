import { timingSafeEqual } from "node:crypto";
import { tachesQuotidiennes } from "@/lib/taches";

/**
 * Tâches automatiques du jour (relances, devis expirés, réassorts automatiques, relances de factures,
 * rattrapage Shopify, synthèse le 1er du mois). À appeler une fois par jour :
 *   GET /api/cron/quotidien  avec l'en-tête  Authorization: Bearer <CRON_SECRET>
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const recu = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!secret || recu.length !== secret.length || !timingSafeEqual(Buffer.from(recu), Buffer.from(secret))) {
    return new Response("Accès refusé", { status: 401 });
  }
  return Response.json(await tachesQuotidiennes());
}
