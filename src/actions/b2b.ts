"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { envoyerEmail } from "@/lib/email";
import { eur, parseEuros } from "@/lib/format";
import { creerCommandeB2b, genererDevisPdf, lieuExpedition, prochainNumeroDevis } from "@/lib/b2b";

export type FormState = { error?: string; ok?: string } | undefined;

const canalPour = (type: string) => (type === "hotel" ? "hotel" : "revendeur") as "hotel" | "revendeur";

/** Le client passe au statut « actif » dès sa première commande (et la date de signature est notée). */
async function clientActif(clientId: number) {
  await db.update(schema.clients).set({
    pipelineStatut: "actif",
    dateSignature: sql`coalesce(${schema.clients.dateSignature}, current_date)`,
  }).where(eq(schema.clients.id, clientId));
}

const Devis = z.object({
  clientId: z.coerce.number().int().positive({ error: "Choisissez le client." }),
  objet: z.string().trim().max(200).optional(),
  notes: z.string().max(1000).optional(),
  validiteJours: z.coerce.number().int().min(1).max(180).default(30),
  lignes: z.array(z.object({
    varianteId: z.coerce.number().int().positive().nullable(),
    designation: z.string().trim().min(1, { error: "Chaque ligne doit avoir une désignation." }).max(200),
    quantite: z.coerce.number().int().min(1).max(99999),
    prixUnitaireHt: z.coerce.number().int().min(0),
  })).min(1, { error: "Ajoutez au moins une ligne." }),
});

export async function creerDevis(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("b2b");
  let data: z.infer<typeof Devis>;
  try {
    data = Devis.parse(JSON.parse(String(fd.get("payload"))));
  } catch (e) {
    return { error: e instanceof z.ZodError ? e.issues[0].message : "Formulaire invalide." };
  }
  let id = 0;
  await db.transaction(async (tx) => {
    const numero = await prochainNumeroDevis(tx);
    const totalHt = data.lignes.reduce((s, l) => s + l.prixUnitaireHt * l.quantite, 0);
    const [d] = await tx.insert(schema.devis).values({
      numero, clientId: data.clientId, validiteJours: data.validiteJours, totalHt, objet: data.objet || null, notes: data.notes || null, userId: user.id,
    }).returning();
    id = d.id;
    await tx.insert(schema.devisLignes).values(data.lignes.map((l) => ({ devisId: d.id, ...l })));
  });
  revalidatePath("/hotels");
  redirect(`/hotels/devis/${id}`);
}

export async function envoyerDevis(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("b2b");
  const id = Number(fd.get("id"));
  const pdf = await genererDevisPdf(id);
  if (!pdf.client.email) return { error: "Ce client n'a pas d'adresse e-mail : ajoutez-la sur sa fiche." };
  const texte = `Bonjour${pdf.client.contact ? ` ${pdf.client.contact}` : ""},\n\nVeuillez trouver ci-joint notre devis ${pdf.devis.numero}${pdf.devis.objet ? ` (${pdf.devis.objet})` : ""}, d'un montant de ${eur(pdf.devis.totalHt)} HT, valable ${pdf.devis.validiteJours} jours.\n\nNous restons à votre disposition.\n\n${user.nom}\nMaison Gamalion`;
  const r = await envoyerEmail({ a: pdf.client.email, objet: `Devis ${pdf.devis.numero} · Maison Gamalion`, texte, pieces: [{ nom: `${pdf.devis.numero}.pdf`, contenu: pdf.octets, type: "application/pdf" }] });
  if (r.statut === "echec") return { error: `Envoi impossible : ${r.erreur}` };
  await db.update(schema.devis).set({ statut: "envoye", date: new Date() }).where(and(eq(schema.devis.id, id), inArray(schema.devis.statut, ["brouillon", "envoye"])));
  await db.insert(schema.activitesPartenaires).values({ clientId: pdf.client.id, type: "Devis", note: `Devis ${pdf.devis.numero} envoyé (${eur(pdf.devis.totalHt)} HT)`, userId: user.id,
    prochaineAction: "Relancer le devis", dateProchaineAction: new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10) });
  revalidatePath("/hotels", "layout");
  return { ok: r.statut === "simule" ? "Devis enregistré comme envoyé (messagerie non configurée : e-mail simulé)." : "Devis envoyé par e-mail." };
}

export async function accepterDevis(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("b2b");
  const id = Number(fd.get("id"));
  const lieuId = Number(fd.get("lieuId")) || (await lieuExpedition());
  if (!lieuId) return { error: "Aucun lieu d'expédition." };
  let venteId = 0;
  try {
    await db.transaction(async (tx) => {
      const [d] = await tx.select({ d: schema.devis, type: schema.clients.type }).from(schema.devis).innerJoin(schema.clients, eq(schema.clients.id, schema.devis.clientId)).where(eq(schema.devis.id, id)).for("update");
      if (!d || d.d.venteId || d.d.statut === "refuse") throw new Error("Ce devis ne peut plus être accepté.");
      const lignes = await tx.select().from(schema.devisLignes).where(eq(schema.devisLignes.devisId, id));
      const articles = lignes.filter((l) => l.varianteId).map((l) => ({ varianteId: l.varianteId!, quantite: l.quantite, prixUnitaireHt: l.prixUnitaireHt }));
      const v = await creerCommandeB2b(tx, { clientId: d.d.clientId, canal: canalPour(d.type), lieuId, lignes: articles, userId: user.id, notes: `Devis ${d.d.numero}` });
      venteId = v.id;
      await tx.update(schema.devis).set({ statut: "accepte", venteId: v.id }).where(eq(schema.devis.id, id));
      await tx.insert(schema.activitesPartenaires).values({ clientId: d.d.clientId, type: "Commande", note: `Devis ${d.d.numero} accepté : commande ${v.numero}, facture ${v.numeroFacture}`, userId: user.id });
    });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Erreur." };
  }
  const [d] = await db.select().from(schema.devis).where(eq(schema.devis.id, id));
  if (d) await clientActif(d.clientId);
  revalidatePath("/", "layout");
  redirect(`/ventes/${venteId}?ok=1`);
}

export async function changerStatutDevis(fd: FormData) {
  const user = await requirePermission("b2b");
  const id = Number(fd.get("id"));
  const statut = z.enum(["refuse", "brouillon"]).parse(fd.get("statut"));
  await db.update(schema.devis).set({ statut }).where(and(eq(schema.devis.id, id), notInArray(schema.devis.statut, ["accepte"])));
  await db.insert(schema.journal).values({ userId: user.id, action: "devis_statut", details: { id, statut } });
  revalidatePath("/hotels", "layout");
}

const Reassort = z.object({
  clientId: z.coerce.number().int().positive({ error: "Choisissez le client." }),
  varianteId: z.coerce.number().int().positive({ error: "Choisissez l'article." }),
  quantite: z.coerce.number().int().min(1).max(9999),
  frequenceJours: z.coerce.number().int().min(7).max(365),
  prochaineDate: z.iso.date({ error: "Date invalide." }),
});

export async function creerReassort(_: FormState, fd: FormData): Promise<FormState> {
  await requirePermission("b2b");
  const p = Reassort.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: p.error.issues[0].message };
  let prix = parseEuros(fd.get("prix"));
  if (!prix) {
    const [v] = await db.select().from(schema.variantes).where(eq(schema.variantes.id, p.data.varianteId));
    prix = v?.prixRevendeurHt ?? Math.round((v?.prixTtc ?? 0) / 1.2);
  }
  await db.insert(schema.reassorts).values({ ...p.data, prixUnitaireHt: prix });
  revalidatePath("/hotels", "layout");
  return { ok: "Réassort programmé." };
}

/** Génère la commande du réassort (facture et sortie de stock) et programme le suivant. */
export async function genererReassort(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("b2b");
  const id = Number(fd.get("id"));
  const lieuId = await lieuExpedition();
  if (!lieuId) return { error: "Aucun lieu d'expédition." };
  let numero = "";
  try {
    await db.transaction(async (tx) => {
      const [r] = await tx.select({ r: schema.reassorts, type: schema.clients.type }).from(schema.reassorts).innerJoin(schema.clients, eq(schema.clients.id, schema.reassorts.clientId)).where(eq(schema.reassorts.id, id)).for("update");
      if (!r || !r.r.actif) throw new Error("Réassort introuvable.");
      const v = await creerCommandeB2b(tx, { clientId: r.r.clientId, canal: canalPour(r.type), lieuId, lignes: [{ varianteId: r.r.varianteId, quantite: r.r.quantite, prixUnitaireHt: r.r.prixUnitaireHt }], userId: user.id, notes: "Réassort programmé" });
      numero = v.numero;
      const base = new Date(Math.max(Date.now(), new Date(r.r.prochaineDate).getTime()));
      await tx.update(schema.reassorts).set({ prochaineDate: new Date(base.getTime() + r.r.frequenceJours * 864e5).toISOString().slice(0, 10) }).where(eq(schema.reassorts.id, id));
      await tx.insert(schema.activitesPartenaires).values({ clientId: r.r.clientId, type: "Réassort", note: `Réassort livré : commande ${v.numero}`, userId: user.id });
    });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Erreur." };
  }
  revalidatePath("/", "layout");
  return { ok: `Commande ${numero} créée et facturée.` };
}

export async function arreterReassort(fd: FormData) {
  await requirePermission("b2b");
  await db.update(schema.reassorts).set({ actif: false }).where(eq(schema.reassorts.id, Number(fd.get("id"))));
  revalidatePath("/hotels", "layout");
}
