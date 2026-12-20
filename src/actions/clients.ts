"use server";

import { revalidatePath } from "next/cache";
import { z } from "@/lib/zod";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";

export type FormState = { error?: string; ok?: string } | undefined;

const Client = z.object({
  nom: z.string().trim().min(2, { error: "Nom requis." }).max(120),
  email: z.union([z.email({ error: "E-mail invalide." }), z.literal("")]).transform((v) => v || null),
  telephone: z.string().trim().max(40).transform((v) => v || null),
  ville: z.string().trim().max(80).transform((v) => v || null),
});

export async function creerClient(_: FormState, fd: FormData): Promise<FormState> {
  await requirePermission("clients");
  const p = Client.safeParse({ nom: fd.get("nom"), email: String(fd.get("email") ?? "").trim(), telephone: fd.get("telephone") ?? "", ville: fd.get("ville") ?? "" });
  if (!p.success) return { error: p.error.issues[0].message };
  await db.insert(schema.clients).values({ ...p.data, estRevendeur: fd.get("estRevendeur") === "on", type: fd.get("estRevendeur") === "on" ? "revendeur" : "particulier", consentementMarketing: fd.get("consentement") === "on" });
  revalidatePath("/clients");
  return { ok: `${p.data.nom} ajouté.` };
}
