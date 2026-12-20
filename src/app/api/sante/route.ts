import { sql } from "drizzle-orm";
import { db } from "@/db";

/** Sonde de disponibilité pour l'hébergeur et la surveillance : 200 si l'application et la base répondent. */
export async function GET() {
  try {
    await db.execute(sql`select 1`);
    return Response.json({ ok: true, base: "ok", date: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ ok: false, base: "injoignable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
