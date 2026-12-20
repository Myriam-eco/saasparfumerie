"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";

export type FormState = { error?: string; ok?: string } | undefined;

const Reglage = z.object({
  varianteId: z.coerce.number().int().positive({ error: "Choisissez une référence." }),
  provenance: z.enum(["fabrication", "negoce", "depot_recu"]),
  couvertureCibleJours: z.coerce.number().int().min(7, { error: "Couverture minimale : 7 jours." }).max(365),
  seuilAlerte: z.coerce.number().int().min(0).max(10000),
  pilote: z.literal("on").optional(),
});

/** Règles de réapprovisionnement d'une référence : provenance, couverture visée, seuil, suivi rapproché. */
export async function reglerReference(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("pilotage");
  const p = Reglage.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: p.error.issues[0].message };
  const { varianteId, pilote, ...rest } = p.data;
  await db.update(schema.variantes).set({ ...rest, pilote: pilote === "on" }).where(eq(schema.variantes.id, varianteId));
  await db.insert(schema.journal).values({ userId: user.id, action: "reglage_reference", details: { varianteId, ...rest, pilote: pilote === "on" } });
  revalidatePath("/pilotage", "layout");
  return { ok: "Référence mise à jour." };
}
