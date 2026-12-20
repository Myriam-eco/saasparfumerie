"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";

export type FormState = { error?: string; ok?: string } | undefined;

const texte = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);

const Partenaire = z.object({
  id: z.coerce.number().int().positive().optional(),
  nom: z.string().trim().min(2, { error: "Nom requis." }).max(120),
  type: z.enum(["revendeur", "hotel", "entreprise"]),
  contact: texte(120),
  email: z.union([z.email({ error: "E-mail invalide." }), z.literal("")]).optional().transform((v) => v || null),
  telephone: texte(40),
  adresse: texte(200),
  ville: texte(80),
  pays: texte(60),
  pipelineStatut: z.enum(["prospect", "contacte", "qualifie", "negociation", "signe", "actif", "perdu"]),
  origine: texte(60),
  evenementId: z.coerce.number().int().positive().optional().or(z.literal("").transform(() => undefined)),
  notesB2b: texte(2000),
});

/** Création ou mise à jour d'un hôtel, revendeur ou client professionnel. */
export async function enregistrerPartenaire(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("developpement");
  const p = Partenaire.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: p.error.issues[0].message };
  const { id, evenementId, ...d } = p.data;
  const valeurs = { ...d, evenementId: evenementId ?? null, estRevendeur: d.type === "revendeur" };
  const signe = d.pipelineStatut === "signe" || d.pipelineStatut === "actif";
  const aujourdhui = new Date().toISOString().slice(0, 10);
  let cible = id ?? 0;
  if (id) {
    const [avant] = await db.select().from(schema.clients).where(eq(schema.clients.id, id));
    if (!avant) return { error: "Partenaire introuvable." };
    await db.update(schema.clients).set({ ...valeurs, dateSignature: avant.dateSignature ?? (signe ? aujourdhui : null) }).where(eq(schema.clients.id, id));
    if (avant.pipelineStatut !== d.pipelineStatut) {
      await db.insert(schema.activitesPartenaires).values({ clientId: id, type: "Note", note: `Statut : ${avant.pipelineStatut ?? "aucun"} → ${d.pipelineStatut}`, userId: user.id });
    }
  } else {
    const [c] = await db.insert(schema.clients).values({ ...valeurs, dateSignature: signe ? aujourdhui : null }).returning();
    cible = c.id;
  }
  revalidatePath("/partenaires", "layout");
  if (!id) redirect(`/partenaires/${cible}`);
  return { ok: "Fiche enregistrée." };
}

const Activite = z.object({
  clientId: z.coerce.number().int().positive(),
  type: z.string().trim().min(1).max(40),
  note: z.string().trim().min(2, { error: "Décrivez l'échange." }).max(1000),
  prochaineAction: texte(200),
  dateProchaineAction: z.union([z.iso.date(), z.literal("")]).optional().transform((v) => v || null),
});

export async function ajouterActivite(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("developpement");
  const p = Activite.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: p.error.issues[0].message };
  // La prochaine action remplace les précédentes encore ouvertes
  await db.update(schema.activitesPartenaires).set({ dateProchaineAction: null }).where(eq(schema.activitesPartenaires.clientId, p.data.clientId));
  await db.insert(schema.activitesPartenaires).values({ ...p.data, userId: user.id });
  revalidatePath("/partenaires", "layout");
  return { ok: "Échange enregistré." };
}

export async function actionFaite(fd: FormData) {
  await requirePermission("developpement");
  await db.update(schema.activitesPartenaires).set({ dateProchaineAction: null }).where(eq(schema.activitesPartenaires.id, Number(fd.get("id"))));
  revalidatePath("/partenaires", "layout");
}
