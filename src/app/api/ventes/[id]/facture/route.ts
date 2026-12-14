import { getCurrentUser } from "@/lib/session";
import { can } from "@/lib/permissions";
import { genererFacture } from "@/lib/pdf-facture";

export async function GET(_: Request, ctx: RouteContext<"/api/ventes/[id]/facture">) {
  const user = await getCurrentUser();
  if (!user || !(can(user.role, "depots") || can(user.role, "finance") || can(user.role, "ventes_annuler"))) return new Response("Accès refusé", { status: 403 });
  try {
    const f = await genererFacture(Number((await ctx.params).id));
    return new Response(new Uint8Array(f.octets), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${f.numero}.pdf"` } });
  } catch {
    return new Response("Introuvable", { status: 404 });
  }
}
