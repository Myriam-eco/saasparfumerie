"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq, inArray } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { envoyerEmail } from "@/lib/email";
import { genererFacture } from "@/lib/pdf-facture";
import { prochainNumeroFacture } from "@/lib/ventes";
import { prochainNumero, sortieVente, stockDisponible } from "@/lib/stock";
import { dateCourte, eur, htDepuisTtc } from "@/lib/format";

export type FormState = { error?: string; ok?: string } | undefined;

const MSG_SIMULE = "Messagerie non configurée : l'envoi est enregistré mais aucun e-mail n'est parti (mode démo).";

/** Envoie la facture PDF au revendeur. */
export async function envoyerFacture(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("depots");
  const id = Number(fd.get("id"));
  const f = await genererFacture(id).catch(() => null);
  if (!f) return { error: "Facture introuvable." };
  if (!f.client?.email) return { error: "Le revendeur n'a pas d'e-mail sur sa fiche client." };
  const r = await envoyerEmail({
    a: f.client.email,
    objet: `Facture ${f.numero} · Maison Gamalion`,
    texte: `Bonjour,\n\nVeuillez trouver ci-jointe notre facture ${f.numero} d'un montant de ${eur(f.vente.totalTtc)} TTC${f.vente.echeance ? `, payable au plus tard le ${dateCourte(f.vente.echeance)}` : ""}.\n\nMerci pour votre confiance,\n${user.nom}\nMaison Gamalion`,
    pieces: [{ nom: `${f.numero}.pdf`, contenu: f.octets, type: "application/pdf" }],
  });
  if (r.statut === "echec") return { error: `Échec de l'envoi : ${r.erreur}` };
  await db.insert(schema.journal).values({ userId: user.id, action: "facture_envoyee", details: { venteId: id, numero: f.numero, statut: r.statut } });
  revalidatePath(`/ventes/${id}`);
  return { ok: r.statut === "envoye" ? `Facture envoyée à ${f.client.email}.` : MSG_SIMULE };
}

/** Relance amiable d'une facture impayée. */
export async function relancerFacture(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("depots");
  const id = Number(fd.get("id"));
  const f = await genererFacture(id).catch(() => null);
  if (!f || f.vente.statut !== "a_payer") return { error: "Cette facture n'est pas en attente de paiement." };
  if (!f.client?.email) return { error: "Le revendeur n'a pas d'e-mail sur sa fiche client." };
  const echue = f.vente.echeance && f.vente.echeance < new Date().toISOString().slice(0, 10);
  const r = await envoyerEmail({
    a: f.client.email,
    objet: `${echue ? "Relance" : "Rappel"} facture ${f.numero} · Maison Gamalion`,
    texte: `Bonjour,\n\nSauf erreur de notre part, la facture ${f.numero} de ${eur(f.vente.totalTtc)} TTC${f.vente.echeance ? ` (échéance ${dateCourte(f.vente.echeance)})` : ""} reste à régler. Vous la trouverez ci-jointe.\n\nSi le règlement est déjà parti, merci de ne pas tenir compte de ce message.\n\nBien cordialement,\n${user.nom}\nMaison Gamalion`,
    pieces: [{ nom: `${f.numero}.pdf`, contenu: f.octets, type: "application/pdf" }],
  });
  if (r.statut === "echec") return { error: `Échec de l'envoi : ${r.erreur}` };
  await db.insert(schema.journal).values({ userId: user.id, action: "relance_facture", details: { venteId: id, numero: f.numero, statut: r.statut } });
  revalidatePath(`/ventes/${id}`);
  revalidatePath("/depots");
  return { ok: r.statut === "envoye" ? `Relance envoyée à ${f.client.email}.` : MSG_SIMULE };
}

const Releve = z.object({
  lieuId: z.number().int().positive(),
  lignes: z.array(z.object({ varianteId: z.number().int().positive(), quantite: z.number().int().min(1).max(9999) })).min(1, { error: "Ajoutez au moins un article vendu." }),
  notes: z.string().max(300).optional(),
});

/**
 * Relevé de dépôt-vente : le revendeur déclare ce qu'il a vendu sur la période.
 * Crée une vente revendeur facturée (prix revendeur HT) et sort les articles du stock du dépôt.
 */
export async function releveDepot(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("depots");
  let d: z.infer<typeof Releve>;
  try {
    d = Releve.parse(JSON.parse(String(fd.get("payload"))));
  } catch (e) {
    return { error: e instanceof z.ZodError ? e.issues[0].message : "Formulaire invalide." };
  }
  const [lieu] = await db.select().from(schema.lieux).where(eq(schema.lieux.id, d.lieuId));
  if (!lieu || lieu.type !== "depot_revendeur") return { error: "Choisissez un dépôt." };
  if (!lieu.clientId) return { error: "Ce dépôt n'est rattaché à aucun revendeur (Paramètres, Lieux)." };
  let venteId = 0;
  try {
    await db.transaction(async (tx) => {
      const ids = d.lignes.map((l) => l.varianteId);
      const variantes = await tx.select().from(schema.variantes).where(inArray(schema.variantes.id, ids));
      const parId = new Map(variantes.map((v) => [v.id, v]));
      const dispo = await stockDisponible(tx, lieu.id, ids);
      for (const l of d.lignes) {
        const v = parId.get(l.varianteId);
        if (!v) throw new Error("Article inconnu.");
        if ((dispo.get(l.varianteId) ?? 0) < l.quantite) throw new Error(`Le dépôt n'a que ${dispo.get(l.varianteId) ?? 0} ${v.sku} en stock.`);
        if (!v.prixRevendeurHt) throw new Error(`Pas de prix revendeur pour ${v.sku} (fiche catalogue).`);
      }
      const prix = (vid: number) => Math.round(parId.get(vid)!.prixRevendeurHt! * 1.2);
      const totalTtc = d.lignes.reduce((s, l) => s + prix(l.varianteId) * l.quantite, 0);
      const numero = await prochainNumero(tx, "V", "ventes");
      const [v] = await tx.insert(schema.ventes).values({
        numero, numeroFacture: await prochainNumeroFacture(tx), echeance: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10),
        canal: "revendeur", lieuId: lieu.id, clientId: lieu.clientId, userId: user.id, totalTtc, totalHt: htDepuisTtc(totalTtc),
        coutTotal: d.lignes.reduce((s, l) => s + parId.get(l.varianteId)!.coutRevient * l.quantite, 0),
        statut: "a_payer", moyenPaiement: "Virement", source: "depot", notes: d.notes || `Relevé de dépôt-vente ${lieu.nom}`,
      }).returning();
      venteId = v.id;
      await tx.insert(schema.venteLignes).values(d.lignes.map((l) => ({
        venteId: v.id, varianteId: l.varianteId, quantite: l.quantite, prixUnitaireTtc: prix(l.varianteId), coutUnitaire: parId.get(l.varianteId)!.coutRevient,
      })));
      for (const l of d.lignes) {
        await sortieVente(tx, { varianteId: l.varianteId, quantite: l.quantite, lieuId: lieu.id, reference: numero, userId: user.id, echantillons: false });
      }
    });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Erreur." };
  }
  revalidatePath("/", "layout");
  redirect(`/ventes/${venteId}?ok=1`);
}
