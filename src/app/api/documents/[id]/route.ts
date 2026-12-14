import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getCurrentUser } from "@/lib/session";
import { can } from "@/lib/permissions";

/** Téléchargement (ou affichage) d'un document fournisseur. */
export async function GET(_: Request, ctx: RouteContext<"/api/documents/[id]">) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "fournisseurs")) return new Response("Accès refusé", { status: 403 });
  const [d] = await db.select().from(schema.documentsFournisseurs).where(eq(schema.documentsFournisseurs.id, Number((await ctx.params).id)));
  if (!d) return new Response("Introuvable", { status: 404 });
  return new Response(new Uint8Array(d.contenu), {
    headers: {
      "Content-Type": d.mime,
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(d.nom)}`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox",
    },
  });
}
