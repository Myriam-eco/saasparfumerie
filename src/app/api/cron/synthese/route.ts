import { timingSafeEqual } from "node:crypto";
import { journaliserSync } from "@/lib/reglages";
import { envoyerSynthese } from "@/lib/taches";

/**
 * Synthèse mensuelle envoyée par e-mail aux dirigeants (déjà comprise dans /api/cron/quotidien le 1er du mois) :
 *   GET /api/cron/synthese  avec l'en-tête  Authorization: Bearer <CRON_SECRET>
 * Porte sur le mois écoulé.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const recu = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!secret || recu.length !== secret.length || !timingSafeEqual(Buffer.from(recu), Buffer.from(secret))) {
    return new Response("Accès refusé", { status: 401 });
  }
  const d = new Date();
  const prec = new Date(d.getFullYear(), d.getMonth() - 1, 1);
  const mois = `${prec.getFullYear()}-${String(prec.getMonth() + 1).padStart(2, "0")}`;
  const n = await envoyerSynthese(mois);
  await journaliserSync({ source: "synthese", operation: `synthèse mensuelle ${mois}`, statut: "ok", resume: `${n} envoi(s)` });
  return Response.json({ mois, destinataires: n });
}
