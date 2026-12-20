import { getCurrentUser } from "@/lib/session";
import { can } from "@/lib/permissions";
import { genererDevisPdf } from "@/lib/b2b";

export async function GET(_: Request, ctx: RouteContext<"/api/devis/[id]/pdf">) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "b2b")) return new Response("Accès refusé", { status: 403 });
  const { id } = await ctx.params;
  try {
    const r = await genererDevisPdf(Number(id));
    return new Response(Buffer.from(r.octets), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${r.devis.numero}.pdf"` } });
  } catch {
    return new Response("Devis introuvable", { status: 404 });
  }
}
