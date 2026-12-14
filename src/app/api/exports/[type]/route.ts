import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getCurrentUser } from "@/lib/session";
import { can } from "@/lib/permissions";
import { exportAchatsCsv, exportFec, exportVentesCsv } from "@/lib/exports";

const date = (v: string | null, defaut: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : defaut);

export async function GET(req: Request, ctx: RouteContext<"/api/exports/[type]">) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "finance")) return new Response("Accès refusé", { status: 403 });
  const u = new URL(req.url);
  const annee = new Date().getFullYear();
  const p = { debut: date(u.searchParams.get("debut"), `${annee}-01-01`), fin: date(u.searchParams.get("fin"), `${annee}-12-31`), societeId: Number(u.searchParams.get("societe")) || null };
  const { type } = await ctx.params;
  await db.insert(schema.journal).values({ userId: user.id, action: "export_comptable", details: { type, ...p } });
  if (type === "ventes") return fichier(await exportVentesCsv(p), `ventes-${p.debut}-${p.fin}.csv`, "text/csv");
  if (type === "achats") return fichier(await exportAchatsCsv(p), `achats-${p.debut}-${p.fin}.csv`, "text/csv");
  if (type === "fec") {
    const [s] = p.societeId ? await db.select().from(schema.societes).where(eq(schema.societes.id, p.societeId)) : [];
    return fichier(await exportFec(p), `${s?.siren ?? "SIREN"}FEC${p.fin.replace(/-/g, "")}.txt`, "text/plain");
  }
  return new Response("Export inconnu", { status: 404 });
}

function fichier(contenu: string, nom: string, type: string) {
  return new Response(contenu, { headers: { "Content-Type": `${type}; charset=utf-8`, "Content-Disposition": `attachment; filename="${nom}"` } });
}
