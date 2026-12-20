import { timingSafeEqual } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { envoyerEmail } from "@/lib/email";
import { journaliserSync } from "@/lib/reglages";
import { syntheseMois, syntheseTexte } from "@/lib/synthese";

/**
 * Synthèse mensuelle envoyée par e-mail aux dirigeants, à appeler le 1er de chaque mois (cron de l'hébergeur) :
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
  const s = await syntheseMois(mois);
  const base = process.env.APP_URL ?? new URL(req.url).origin;
  const texte = syntheseTexte(s, `${base}/pilotage/synthese?mois=${mois}`);
  const dirigeants = await db.select().from(schema.users).where(and(eq(schema.users.role, "dirigeant"), eq(schema.users.actif, true)));
  const statuts = await Promise.all(dirigeants.map((u) => envoyerEmail({ a: u.email, objet: `Maison Gamalion · synthèse ${mois}`, texte })));
  const echecs = statuts.filter((r) => r.statut === "echec").length;
  await journaliserSync({ source: "synthese", operation: `synthèse mensuelle ${mois}`, statut: echecs ? "partiel" : "ok", resume: `${dirigeants.length - echecs} envoi(s)${statuts.some((r) => r.statut === "simule") ? " (simulés)" : ""}` });
  return Response.json({ mois, destinataires: dirigeants.length, echecs });
}
