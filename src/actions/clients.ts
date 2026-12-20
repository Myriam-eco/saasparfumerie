"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, ne, sql } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { anonymiserClientTx, clientsAPurger } from "@/lib/rgpd";

export type FormState = { error?: string; ok?: string } | undefined;

const Client = z.object({
  nom: z.string().trim().min(2, { error: "Nom requis." }).max(120),
  email: z.union([z.email({ error: "E-mail invalide." }), z.literal("")]).transform((v) => v?.toLowerCase() || null),
  telephone: z.string().trim().max(40).regex(/^[0-9+().\s-]*$/, { error: "Téléphone : chiffres, espaces, + ( ) - uniquement." }).transform((v) => v || null),
  ville: z.string().trim().max(80).transform((v) => v || null),
});

const lire = (fd: FormData) => Client.safeParse({ nom: fd.get("nom"), email: String(fd.get("email") ?? "").trim(), telephone: fd.get("telephone") ?? "", ville: fd.get("ville") ?? "" });

async function emailPris(email: string | null, saufId?: number) {
  if (!email) return false;
  const [c] = await db.select({ id: schema.clients.id }).from(schema.clients)
    .where(and(sql`lower(${schema.clients.email}) = ${email}`, saufId ? ne(schema.clients.id, saufId) : undefined));
  return Boolean(c);
}

export async function creerClient(_: FormState, fd: FormData): Promise<FormState> {
  await requirePermission("clients");
  const p = lire(fd);
  if (!p.success) return { error: p.error.issues[0].message };
  if (await emailPris(p.data.email)) return { error: "Un client existe déjà avec cet e-mail : utilisez la recherche pour retrouver sa fiche." };
  const consentement = fd.get("consentement") === "on";
  await db.insert(schema.clients).values({
    ...p.data, estRevendeur: fd.get("estRevendeur") === "on", type: fd.get("estRevendeur") === "on" ? "revendeur" : "particulier",
    consentementMarketing: consentement, consentementLe: consentement ? new Date() : null,
  });
  revalidatePath("/clients");
  return { ok: `${p.data.nom} ajouté.` };
}

export async function modifierClient(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("clients");
  const id = Number(fd.get("id"));
  const [avant] = await db.select().from(schema.clients).where(eq(schema.clients.id, id));
  if (!avant) return { error: "Client introuvable." };
  if (avant.anonymiseLe) return { error: "Ce client a été anonymisé : sa fiche ne peut plus être modifiée." };
  const p = lire(fd);
  if (!p.success) return { error: p.error.issues[0].message };
  if (await emailPris(p.data.email, id)) return { error: "Un autre client a déjà cet e-mail." };
  const consentement = fd.get("consentement") === "on";
  await db.update(schema.clients).set({
    ...p.data, consentementMarketing: consentement,
    ...(consentement !== avant.consentementMarketing ? { consentementLe: new Date() } : {}),
  }).where(eq(schema.clients.id, id));
  if (consentement !== avant.consentementMarketing) {
    await db.insert(schema.journal).values({ userId: user.id, action: consentement ? "consentement_donne" : "consentement_retire", details: { clientId: id } });
  }
  revalidatePath(`/clients/${id}`);
  revalidatePath("/clients");
  return { ok: "Fiche enregistrée." };
}

/** Droit à l'effacement : réservé aux dirigeants et responsables, irréversible, tracé. */
export async function anonymiserClient(fd: FormData) {
  const user = await requirePermission("clients");
  if (user.role === "conseiller") redirect("/?refus=1");
  const id = Number(fd.get("id"));
  if (fd.get("confirmation") !== "EFFACER") redirect(`/clients/${id}?erreur=confirmation`);
  await db.transaction(async (tx) => {
    if (await anonymiserClientTx(tx, id)) {
      await tx.insert(schema.journal).values({ userId: user.id, action: "client_anonymise", details: { clientId: id, motif: "demande d'effacement" } });
    }
  });
  revalidatePath("/clients");
  redirect(`/clients/${id}?anonymise=1`);
}

/** Durée de conservation : anonymise d'un coup les particuliers sans achat depuis 3 ans. */
export async function purgerClientsInactifs(): Promise<FormState> {
  const user = await requirePermission("parametres");
  const cibles = await clientsAPurger();
  if (!cibles.length) return { ok: "Aucun client à anonymiser." };
  let n = 0;
  await db.transaction(async (tx) => {
    for (const c of cibles) if (await anonymiserClientTx(tx, c.id)) n++;
    await tx.insert(schema.journal).values({ userId: user.id, action: "clients_purges", details: { nombre: n } });
  });
  revalidatePath("/clients");
  return { ok: `${n} client(s) anonymisé(s).` };
}
