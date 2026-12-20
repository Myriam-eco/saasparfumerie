"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { parseEuros } from "@/lib/format";

export type FormState = { error?: string; ok?: string } | undefined;

const Evenement = z.object({
  id: z.coerce.number().int().positive().optional(),
  nom: z.string().trim().min(2, { error: "Nom requis." }).max(120),
  type: z.string().trim().min(1).max(40),
  ville: z.string().trim().max(80).optional().transform((v) => v || null),
  pays: z.string().trim().max(60).optional().transform((v) => v || null),
  dateDebut: z.iso.date({ error: "Date de début invalide." }),
  dateFin: z.union([z.iso.date(), z.literal("")]).optional().transform((v) => v || null),
  statut: z.enum(["envisage", "confirme", "termine", "annule"]),
  objectifContacts: z.union([z.coerce.number().int().min(0), z.literal("")]).optional().transform((v) => (v === "" || v == null ? null : v)),
  notes: z.string().max(2000).optional().transform((v) => v || null),
});

export async function enregistrerEvenement(_: FormState, fd: FormData): Promise<FormState> {
  await requirePermission("developpement");
  const p = Evenement.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: p.error.issues[0].message };
  const { id, ...d } = p.data;
  if (d.dateFin && d.dateFin < d.dateDebut) return { error: "La date de fin précède la date de début." };
  const valeurs = { ...d, budget: parseEuros(fd.get("budget")), coutReel: fd.get("coutReel") ? parseEuros(fd.get("coutReel")) : null };
  if (id) {
    await db.update(schema.evenements).set(valeurs).where(eq(schema.evenements.id, id));
    revalidatePath("/evenements", "layout");
    return { ok: "Événement enregistré." };
  }
  const [e] = await db.insert(schema.evenements).values(valeurs).returning();
  revalidatePath("/evenements", "layout");
  redirect(`/evenements/${e.id}`);
}

const Contact = z.object({
  evenementId: z.coerce.number().int().positive(),
  nom: z.string().trim().min(2, { error: "Nom requis." }).max(120),
  type: z.enum(["particulier", "revendeur", "hotel", "entreprise"]),
  contact: z.string().trim().max(120).optional().transform((v) => v || null),
  email: z.union([z.email({ error: "E-mail invalide." }), z.literal("")]).optional().transform((v) => v || null),
  telephone: z.string().trim().max(40).optional().transform((v) => v || null),
  ville: z.string().trim().max(80).optional().transform((v) => v || null),
  note: z.string().trim().max(500).optional().transform((v) => v || null),
});

/** Contact pris sur un salon : il rejoint les clients (ou le suivi des partenaires) avec son origine. */
export async function ajouterContactEvenement(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("developpement");
  const p = Contact.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: p.error.issues[0].message };
  const { evenementId, note, ...c } = p.data;
  const pro = c.type !== "particulier";
  const [client] = await db.insert(schema.clients).values({
    ...c, evenementId, origine: "Salon ou événement", estRevendeur: c.type === "revendeur",
    pipelineStatut: pro ? "contacte" : null, consentementMarketing: fd.get("consentement") === "on",
  }).returning();
  if (pro) {
    await db.insert(schema.activitesPartenaires).values({ clientId: client.id, type: "Rendez-vous", note: note ?? "Rencontré sur le salon", userId: user.id,
      prochaineAction: "Relancer après le salon", dateProchaineAction: new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10) });
  }
  revalidatePath("/evenements", "layout");
  return { ok: `${c.nom} ajouté${pro ? " au suivi des partenaires" : " aux clients"}.` };
}
