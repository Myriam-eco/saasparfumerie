"use server";

import { revalidatePath } from "next/cache";
import { and, eq, gte, sql } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { envoyerEmail } from "@/lib/email";
import { genererBonCommande } from "@/lib/pdf-commande";
import { LIBELLE_STATUT, lienDe, relancer } from "@/lib/relances";
import { dateCourte, parseEuros } from "@/lib/format";

export type FormState = { error?: string; ok?: string } | undefined;

/** Envoie le bon de commande PDF au fournisseur par e-mail, avec le lien de confirmation. */
export async function envoyerCommande(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("achats");
  if (user.role === "comptable") return { error: "Action réservée aux achats." };
  const id = Number(fd.get("id"));
  const message = String(fd.get("message") ?? "").trim().slice(0, 2000);
  const [c] = await db.select().from(schema.commandesAchat).where(eq(schema.commandesAchat.id, id));
  if (!c || c.statut === "annulee" || c.statut === "recue") return { error: "Cette commande ne peut plus être envoyée." };
  const lien = await lienDe(id);
  const pdf = await genererBonCommande(id, lien);
  if (!pdf.fournisseur.email) return { error: "Ajoutez l'e-mail du fournisseur sur sa fiche avant d'envoyer." };
  const objet = `Bon de commande ${pdf.numero} · Maison Gamalion`;
  const texte = [
    `Bonjour${pdf.fournisseur.contact ? ` ${pdf.fournisseur.contact}` : ""},`,
    "",
    message || `Veuillez trouver ci-joint notre bon de commande ${pdf.numero}.`,
    "",
    `Merci de confirmer la commande et la date de livraison en un clic, sans créer de compte :`,
    lien,
    "",
    "Vous pouvez aussi y déposer votre confirmation, votre bon de livraison ou votre facture.",
    "",
    "Bien cordialement,",
    user.nom,
    "Maison Gamalion",
  ].join("\n");
  const r = await envoyerEmail({ a: pdf.fournisseur.email, objet, texte, pieces: [{ nom: `${pdf.numero}.pdf`, contenu: pdf.octets, type: "application/pdf" }] });
  await db.transaction(async (tx) => {
    await tx.insert(schema.echangesFournisseurs).values({
      fournisseurId: c.fournisseurId, commandeId: id, canal: "email", sens: "sortant", objet, contenu: texte, statut: r.statut, userId: user.id,
    });
    await tx.insert(schema.documentsFournisseurs).values({
      fournisseurId: c.fournisseurId, commandeId: id, type: "bon_commande", nom: `${pdf.numero}.pdf`, mime: "application/pdf",
      taille: pdf.octets.length, contenu: Buffer.from(pdf.octets), montantHt: c.totalHt, userId: user.id,
    });
    if (r.statut !== "echec") {
      await tx.update(schema.commandesAchat).set({ statut: c.statut === "brouillon" ? "envoyee" : c.statut, envoyeeLe: new Date() }).where(eq(schema.commandesAchat.id, id));
    }
  });
  revalidatePath("/achats", "layout");
  revalidatePath(`/fournisseurs/${c.fournisseurId}`);
  if (r.statut === "echec") return { error: `${LIBELLE_STATUT.echec} : ${r.erreur}` };
  return { ok: r.statut === "envoye" ? `Bon de commande envoyé à ${pdf.fournisseur.email}.` : LIBELLE_STATUT.simule };
}

/** Relance un fournisseur : commande non confirmée ou livraison en retard. */
export async function relancerCommande(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("achats");
  const id = Number(fd.get("id"));
  const r = await relancer(id, user.id, user.nom);
  revalidatePath("/achats", "layout");
  return r;
}

const Echange = z.object({
  fournisseurId: z.coerce.number().int().positive(),
  commandeId: z.coerce.number().int().positive().nullable(),
  canal: z.enum(["appel", "note", "email"]),
  objet: z.string().trim().min(2, { error: "Indiquez un objet." }).max(160),
  contenu: z.string().trim().max(5000).optional(),
});

/** Note d'appel ou de rendez-vous, ou e-mail libre au fournisseur. */
export async function ajouterEchange(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("fournisseurs");
  const p = Echange.safeParse({
    fournisseurId: fd.get("fournisseurId"), commandeId: Number(fd.get("commandeId")) || null, canal: fd.get("canal"), objet: fd.get("objet"), contenu: fd.get("contenu") || undefined,
  });
  if (!p.success) return { error: p.error.issues[0].message };
  const d = p.data;
  let statut: string = "envoye";
  if (d.canal === "email") {
    const [f] = await db.select().from(schema.fournisseurs).where(eq(schema.fournisseurs.id, d.fournisseurId));
    if (!f?.email) return { error: "Ce fournisseur n'a pas d'e-mail." };
    const r = await envoyerEmail({ a: f.email, objet: d.objet, texte: `${d.contenu ?? ""}\n\n${user.nom}\nMaison Gamalion` });
    if (r.statut === "echec") return { error: `${LIBELLE_STATUT.echec} : ${r.erreur}` };
    statut = r.statut;
  }
  await db.insert(schema.echangesFournisseurs).values({
    fournisseurId: d.fournisseurId, commandeId: d.commandeId, canal: d.canal, sens: d.canal === "email" ? "sortant" : "note",
    objet: d.objet, contenu: d.contenu ?? null, statut, userId: user.id,
  });
  revalidatePath(`/fournisseurs/${d.fournisseurId}`);
  if (d.commandeId) revalidatePath(`/achats/${d.commandeId}`);
  return { ok: d.canal === "email" ? (statut === "envoye" ? "E-mail envoyé." : LIBELLE_STATUT.simule) : "Échange enregistré." };
}

const TYPES_DOC = ["devis", "bon_commande", "confirmation", "bon_livraison", "facture", "fiche_technique", "certificat", "autre"] as const;
const MIMES = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp", "image/heic", "text/csv", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/vnd.ms-excel", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"]);

/** Dépôt d'un document (photo de BL prise au téléphone, facture PDF, devis…). */
export async function deposerDocument(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("fournisseurs");
  const fournisseurId = Number(fd.get("fournisseurId"));
  const commandeId = Number(fd.get("commandeId")) || null;
  const type = z.enum(TYPES_DOC).safeParse(fd.get("type"));
  const fichier = fd.get("fichier");
  if (!type.success) return { error: "Type de document invalide." };
  if (!(fichier instanceof File) || fichier.size === 0) return { error: "Choisissez un fichier." };
  if (fichier.size > 10_000_000) return { error: "Fichier trop volumineux (10 Mo maximum)." };
  if (!MIMES.has(fichier.type)) return { error: "Format accepté : PDF, image, Excel, Word ou CSV." };
  const [f] = await db.select({ id: schema.fournisseurs.id }).from(schema.fournisseurs).where(eq(schema.fournisseurs.id, fournisseurId));
  if (!f) return { error: "Fournisseur introuvable." };
  const montant = fd.get("montantHt") ? parseEuros(fd.get("montantHt")) : null;
  if (montant != null && (!Number.isFinite(montant) || montant < 0)) return { error: "Montant HT invalide." };
  const echeance = /^\d{4}-\d{2}-\d{2}$/.test(String(fd.get("echeance") ?? "")) ? String(fd.get("echeance")) : null;
  await db.insert(schema.documentsFournisseurs).values({
    fournisseurId, commandeId, type: type.data, nom: fichier.name.slice(0, 160), mime: fichier.type, taille: fichier.size,
    contenu: Buffer.from(await fichier.arrayBuffer()), montantHt: montant, echeance, userId: user.id,
  });
  revalidatePath(`/fournisseurs/${fournisseurId}`);
  if (commandeId) revalidatePath(`/achats/${commandeId}`);
  revalidatePath("/finance");
  return { ok: "Document ajouté." };
}

export async function basculerFacturePayee(fd: FormData) {
  const user = await requirePermission("fournisseurs");
  const id = Number(fd.get("id"));
  const [d] = await db.select({ payee: schema.documentsFournisseurs.payee, f: schema.documentsFournisseurs.fournisseurId }).from(schema.documentsFournisseurs).where(eq(schema.documentsFournisseurs.id, id));
  if (!d) return;
  await db.update(schema.documentsFournisseurs).set({ payee: !d.payee }).where(eq(schema.documentsFournisseurs.id, id));
  await db.insert(schema.journal).values({ userId: user.id, action: d.payee ? "facture_fournisseur_non_payee" : "facture_fournisseur_payee", details: { id } });
  revalidatePath(`/fournisseurs/${d.f}`);
  revalidatePath("/finance");
}

/* ---------- Côté fournisseur (page publique, accès par lien secret) ---------- */

const Reponse = z.object({
  jeton: z.string().min(20).max(64),
  decision: z.enum(["confirme", "probleme"]),
  dateLivraison: z.iso.date().optional(),
  message: z.string().trim().max(2000).optional(),
  nom: z.string().trim().max(80).optional(),
});

export async function repondreFournisseur(_: FormState, fd: FormData): Promise<FormState> {
  const p = Reponse.safeParse({
    jeton: fd.get("jeton"), decision: fd.get("decision"), dateLivraison: fd.get("dateLivraison") || undefined,
    message: fd.get("message") || undefined, nom: fd.get("nom") || undefined,
  });
  if (!p.success) return { error: p.error.issues[0].message };
  const d = p.data;
  const [c] = await db.select().from(schema.commandesAchat).where(eq(schema.commandesAchat.jetonFournisseur, d.jeton));
  if (!c || c.statut === "annulee") return { error: "Ce lien n'est plus valide." };
  if (c.statut === "recue") return { error: "Cette commande a déjà été entièrement réceptionnée." };
  if (d.decision === "confirme" && !d.dateLivraison) return { error: "Indiquez la date de livraison prévue." };
  if (d.dateLivraison && (d.dateLivraison < new Date(Date.now() - 864e5).toISOString().slice(0, 10) || d.dateLivraison > new Date(Date.now() + 400 * 864e5).toISOString().slice(0, 10))) {
    return { error: "La date de livraison doit être comprise entre aujourd'hui et dans un an." };
  }
  // Page publique : au plus 20 réponses par commande et par jour (protège contre l'envoi en boucle)
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.echangesFournisseurs)
    .where(and(eq(schema.echangesFournisseurs.commandeId, c.id), eq(schema.echangesFournisseurs.canal, "portail"), gte(schema.echangesFournisseurs.date, new Date(Date.now() - 864e5))));
  if (n >= 20) return { error: "Trop de réponses aujourd'hui pour cette commande. Contactez Maison Gamalion par e-mail." };
  const fichier = fd.get("fichier");
  if (fichier instanceof File && fichier.size > 0) {
    if (fichier.size > 10_000_000) return { error: "Fichier trop volumineux (10 Mo maximum)." };
    if (!MIMES.has(fichier.type)) return { error: "Format de fichier accepté : PDF, image, Excel, Word ou CSV." };
  }
  await db.transaction(async (tx) => {
    if (d.decision === "confirme") {
      await tx.update(schema.commandesAchat).set({
        confirmeeLe: new Date(), dateConfirmee: d.dateLivraison, datePrevue: d.dateLivraison, statut: c.statut === "brouillon" ? "envoyee" : c.statut,
      }).where(and(eq(schema.commandesAchat.id, c.id)));
    }
    await tx.insert(schema.echangesFournisseurs).values({
      fournisseurId: c.fournisseurId, commandeId: c.id, canal: "portail", sens: "entrant", statut: "recu",
      objet: d.decision === "confirme" ? `Commande ${c.numero} confirmée, livraison le ${dateCourte(d.dateLivraison!)}` : `Problème signalé sur ${c.numero}`,
      contenu: [d.nom ? `De : ${d.nom}` : "", d.message ?? ""].filter(Boolean).join("\n") || null,
    });
    if (fichier instanceof File && fichier.size > 0 && fichier.size <= 10_000_000 && MIMES.has(fichier.type)) {
      await tx.insert(schema.documentsFournisseurs).values({
        fournisseurId: c.fournisseurId, commandeId: c.id, type: "confirmation", nom: fichier.name.slice(0, 160), mime: fichier.type,
        taille: fichier.size, contenu: Buffer.from(await fichier.arrayBuffer()),
      });
    }
  });
  revalidatePath(`/fournisseur/${d.jeton}`);
  revalidatePath("/achats", "layout");
  return { ok: d.decision === "confirme" ? "Merci, votre confirmation a bien été transmise à Maison Gamalion." : "Merci, votre message a bien été transmis à Maison Gamalion." };
}
