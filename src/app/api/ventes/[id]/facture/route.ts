import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getCurrentUser } from "@/lib/session";
import { accesLieu, can } from "@/lib/permissions";
import { genererFacture } from "@/lib/pdf-facture";

/** Facture (ou avoir avec ?avoir=1) d'une vente, en PDF. */
export async function GET(req: Request, ctx: RouteContext<"/api/ventes/[id]/facture">) {
  const user = await getCurrentUser();
  if (!user || !(can(user.role, "depots") || can(user.role, "finance") || can(user.role, "ventes_annuler"))) return new Response("Accès refusé", { status: 403 });
  const id = Number((await ctx.params).id);
  const [v] = Number.isInteger(id) ? await db.select({ lieuId: schema.ventes.lieuId }).from(schema.ventes).where(eq(schema.ventes.id, id)) : [];
  if (!v || !accesLieu(user, v.lieuId)) return new Response("Introuvable", { status: 404 });
  try {
    const f = await genererFacture(id, new URL(req.url).searchParams.get("avoir") === "1");
    return new Response(new Uint8Array(f.octets), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${f.numero}.pdf"`, "Cache-Control": "private, no-store" },
    });
  } catch {
    return new Response("Introuvable", { status: 404 });
  }
}
