"use server";

import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { tachesQuotidiennes } from "@/lib/taches";

export type FormState = { error?: string; ok?: string } | undefined;

const Lieu = z.object({
  nom: z.string().trim().min(2, { error: "Nom requis." }).max(80),
  type: z.enum(["boutique", "atelier", "reserve", "eshop", "depot_revendeur", "salon"]),
  societeId: z.coerce.number().int().positive().nullable(),
  adresse: z.string().trim().max(200).transform((v) => v || null),
  ville: z.string().trim().max(80).transform((v) => v || null),
  zone: z.string().trim().max(60).transform((v) => v || null),
  pays: z.string().trim().max(60).transform((v) => v || null),
  clientId: z.coerce.number().int().positive().nullable(),
  shopifyLocationId: z.string().trim().max(80).transform((v) => v || null),
});

export async function enregistrerLieu(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("parametres");
  const id = Number(fd.get("id")) || null;
  const p = Lieu.safeParse({ nom: fd.get("nom"), type: fd.get("type"), societeId: fd.get("societeId") || null, adresse: fd.get("adresse") ?? "", ville: fd.get("ville") ?? "",
    zone: fd.get("zone") ?? "", pays: fd.get("pays") ?? "", clientId: fd.get("clientId") || null, shopifyLocationId: fd.get("shopifyLocationId") ?? "" });
  if (!p.success) return { error: p.error.issues[0].message };
  if (id) await db.update(schema.lieux).set({ ...p.data, actif: fd.get("actif") === "on" }).where(eq(schema.lieux.id, id));
  else await db.insert(schema.lieux).values(p.data);
  await db.insert(schema.journal).values({ userId: user.id, action: id ? "lieu_modifie" : "lieu_cree", details: p.data });
  revalidatePath("/", "layout");
  return { ok: id ? "Lieu enregistré." : `${p.data.nom} ajouté.` };
}

const Membre = z.object({
  nom: z.string().trim().min(2, { error: "Nom requis." }).max(80),
  email: z.email({ error: "E-mail invalide." }).trim().toLowerCase(),
  role: z.enum(["dirigeant", "responsable", "conseiller", "logistique", "comptable"]),
  password: z.string().max(100),
});

export async function enregistrerMembre(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("parametres");
  const id = Number(fd.get("id")) || null;
  const p = Membre.safeParse({ nom: fd.get("nom"), email: fd.get("email"), role: fd.get("role"), password: String(fd.get("password") ?? "") });
  if (!p.success) return { error: p.error.issues[0].message };
  if (!id && p.data.password.length < 10) return { error: "Mot de passe initial : 10 caractères minimum." };
  if (id && p.data.password && p.data.password.length < 10) return { error: "Nouveau mot de passe : 10 caractères minimum." };
  if (id === user.id && (p.data.role !== "dirigeant" || fd.get("actif") !== "on")) return { error: "Vous ne pouvez pas retirer vos propres droits de dirigeant." };
  const lieuIds = fd.getAll("lieux").map(Number).filter(Boolean);
  try {
    await db.transaction(async (tx) => {
      const valeurs = { nom: p.data.nom, email: p.data.email, role: p.data.role, ...(p.data.password ? { passwordHash: await bcrypt.hash(p.data.password, 10) } : {}) };
      let uid = id;
      if (id) await tx.update(schema.users).set({ ...valeurs, actif: fd.get("actif") === "on" }).where(eq(schema.users.id, id));
      else uid = (await tx.insert(schema.users).values({ ...valeurs, passwordHash: valeurs.passwordHash! }).returning())[0].id;
      await tx.delete(schema.userLieux).where(eq(schema.userLieux.userId, uid!));
      if (lieuIds.length) await tx.insert(schema.userLieux).values(lieuIds.map((lieuId) => ({ userId: uid!, lieuId })));
      await tx.insert(schema.journal).values({ userId: user.id, action: id ? "membre_modifie" : "membre_cree", details: { email: p.data.email, role: p.data.role, lieuIds } });
    });
  } catch {
    return { error: "Cet e-mail est déjà utilisé." };
  }
  revalidatePath("/parametres");
  return { ok: id ? "Compte enregistré." : `Compte créé pour ${p.data.nom}.` };
}

/** Lance tout de suite les tâches automatiques du jour (sinon lancées chaque jour par l'hébergeur). */
export async function lancerTaches(): Promise<FormState> {
  const user = await requirePermission("parametres");
  const bilan = await tachesQuotidiennes(user.id);
  revalidatePath("/", "layout");
  const erreurs = bilan.lignes.flatMap((l) => l.erreurs);
  return erreurs.length ? { error: `Terminé avec ${erreurs.length} point(s) à vérifier : ${erreurs.slice(0, 3).join(" ; ")}` } : { ok: "Tâches exécutées." };
}
