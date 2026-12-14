import { sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { getCurrentUser } from "@/lib/session";
import { can } from "@/lib/permissions";
import { SEGMENTS, statsClients } from "@/lib/queries/clients";
import { versCsv } from "@/lib/exports";

/** Export des e-mails d'un segment, uniquement pour les clients ayant consenti aux communications (RGPD). */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "clients") || user.role === "conseiller") return new Response("Accès refusé", { status: 403 });
  const segment = new URL(req.url).searchParams.get("segment") ?? "";
  if (!(segment in SEGMENTS)) return new Response("Segment inconnu", { status: 400 });
  const rows = await db.execute<{ nom: string; email: string; ville: string | null; nb: number; ca: number; derniere: string | null }>(sql`
    with stats as (${statsClients}) select nom, email, ville, nb, ca, derniere from stats
    where segment = ${segment} and consentement_marketing and email is not null order by ca desc`);
  await db.insert(schema.journal).values({ userId: user.id, action: "export_clients", details: { segment, nb: rows.length } });
  const csv = versCsv(["Nom", "E-mail", "Ville", "Achats", "Total TTC", "Dernier achat"],
    rows.map((r) => [r.nom, r.email, r.ville, r.nb, (Number(r.ca) / 100).toFixed(2).replace(".", ","), r.derniere ? new Date(r.derniere).toISOString().slice(0, 10) : ""]));
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="clients-${segment}.csv"` } });
}
