import { getCurrentUser } from "@/lib/session";
import { can } from "@/lib/permissions";
import { genererBonCommande } from "@/lib/pdf-commande";
import { lienDe } from "@/lib/relances";

/** Aperçu du bon de commande PDF. */
export async function GET(_: Request, ctx: RouteContext<"/api/achats/[id]/pdf">) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "achats")) return new Response("Accès refusé", { status: 403 });
  const id = Number((await ctx.params).id);
  try {
    const pdf = await genererBonCommande(id, await lienDe(id));
    return new Response(new Uint8Array(pdf.octets), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${pdf.numero}.pdf"` },
    });
  } catch {
    return new Response("Introuvable", { status: 404 });
  }
}
