import "server-only";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";

export async function lireReglage<T>(cle: string, defaut: T): Promise<T> {
  const [r] = await db.select().from(schema.reglages).where(eq(schema.reglages.cle, cle));
  return (r?.valeur as T) ?? defaut;
}

export async function ecrireReglage(cle: string, valeur: unknown) {
  await db.insert(schema.reglages).values({ cle, valeur }).onConflictDoUpdate({
    target: schema.reglages.cle, set: { valeur, majLe: sql`now()` },
  });
}

export async function journaliserSync(e: { source: string; operation: string; statut: "ok" | "partiel" | "erreur"; resume: string; details?: unknown; userId?: number | null }) {
  await db.insert(schema.synchronisations).values({ ...e, details: e.details ?? null, userId: e.userId ?? null });
}
