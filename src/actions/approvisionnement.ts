"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { preparerCommandes } from "@/lib/approvisionnement";

export type FormState = { error?: string; ok?: string } | undefined;

/** Crée les bons de commande en brouillon (tous les fournisseurs, ou un seul). */
export async function preparerCommandesAction(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("achats");
  const fid = Number(fd.get("fournisseurId")) || null;
  const crees = await preparerCommandes(user.id, fid ? [fid] : undefined);
  if (!crees.length) return { error: "Rien à commander pour le moment." };
  await db.insert(schema.journal).values({ userId: user.id, action: "commandes_preparees", details: crees });
  revalidatePath("/", "layout");
  if (crees.length === 1) redirect(`/achats/${crees[0].id}`);
  return { ok: `${crees.length} bons de commande préparés : ${crees.map((c) => `${c.numero} (${c.fournisseur})`).join(", ")}. Vérifiez-les puis envoyez-les depuis les achats.` };
}

export async function definirFournisseurHabituel(_: FormState, fd: FormData): Promise<FormState> {
  await requirePermission("achats");
  const varianteId = Number(fd.get("varianteId"));
  const fournisseurId = Number(fd.get("fournisseurId")) || null;
  if (!varianteId) return { error: "Choisissez une référence." };
  await db.update(schema.variantes).set({ fournisseurId }).where(eq(schema.variantes.id, varianteId));
  revalidatePath("/approvisionnement");
  return { ok: "Fournisseur habituel enregistré." };
}
