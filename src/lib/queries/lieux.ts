import "server-only";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { CurrentUser } from "@/lib/session";
import { voitTousLesLieux } from "@/lib/permissions";

export async function lieuxActifs() {
  return db.select().from(schema.lieux).where(eq(schema.lieux.actif, true)).orderBy(asc(schema.lieux.id));
}

/** Lieux visibles par l'utilisateur. */
export async function lieuxVisibles(user: CurrentUser) {
  const tous = await lieuxActifs();
  return voitTousLesLieux(user.role) ? tous : tous.filter((l) => user.lieuIds.includes(l.id));
}

/** Résout le filtre ?lieu= en liste d'identifiants autorisés. */
export async function filtreLieux(user: CurrentUser, lieuParam?: string) {
  const visibles = await lieuxVisibles(user);
  const ids = visibles.map((l) => l.id);
  const choisi = lieuParam ? Number(lieuParam) : NaN;
  return { visibles, ids: ids.includes(choisi) ? [choisi] : ids, choisi: ids.includes(choisi) ? choisi : null };
}
