import { db, schema } from "@/db";
import { getCurrentUser } from "@/lib/session";
import { can } from "@/lib/permissions";
import { donneesClient } from "@/lib/rgpd";

/** Droit d'accès et de portabilité : toutes les données d'un client, en JSON. */
export async function GET(_: Request, ctx: RouteContext<"/api/clients/[id]/donnees">) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "clients")) return new Response("Accès refusé", { status: 403 });
  const id = Number((await ctx.params).id);
  const d = Number.isInteger(id) ? await donneesClient(id) : null;
  if (!d) return new Response("Introuvable", { status: 404 });
  await db.insert(schema.journal).values({ userId: user.id, action: "export_donnees_client", details: { clientId: id } });
  return new Response(JSON.stringify(d, null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="donnees-client-${id}.json"`, "Cache-Control": "private, no-store" },
  });
}
