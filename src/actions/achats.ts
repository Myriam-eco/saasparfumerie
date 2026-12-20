"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { appliquerMouvementComposant } from "@/lib/composants";
import { appliquerMouvement, prochainNumero } from "@/lib/stock";

export type FormState = { error?: string; ok?: string } | undefined;

const opt = (max = 200) => z.string().trim().max(max).transform((v) => v || null);
const Fournisseur = z.object({
  nom: z.string().trim().min(2, { error: "Nom requis." }).max(120),
  categorie: z.string().trim().min(2, { error: "Catégorie requise." }).max(60),
  contact: opt(), email: opt(), telephone: opt(40), ville: opt(80),
  delaiJours: z.coerce.number().int().min(0).max(365).nullable(),
  conditionsPaiement: opt(), notes: opt(1000),
});
const lireF = (fd: FormData) => Fournisseur.safeParse({
  nom: fd.get("nom"), categorie: fd.get("categorie"), contact: fd.get("contact") ?? "", email: fd.get("email") ?? "", telephone: fd.get("telephone") ?? "",
  ville: fd.get("ville") ?? "", delaiJours: fd.get("delaiJours") || null, conditionsPaiement: fd.get("conditionsPaiement") ?? "", notes: fd.get("notes") ?? "",
});

export async function creerFournisseur(_: FormState, fd: FormData): Promise<FormState> {
  await requirePermission("fournisseurs");
  const p = lireF(fd);
  if (!p.success) return { error: p.error.issues[0].message };
  const [f] = await db.insert(schema.fournisseurs).values(p.data).returning();
  revalidatePath("/fournisseurs");
  redirect(`/fournisseurs/${f.id}`);
}

export async function modifierFournisseur(_: FormState, fd: FormData): Promise<FormState> {
  await requirePermission("fournisseurs");
  const p = lireF(fd);
  if (!p.success) return { error: p.error.issues[0].message };
  await db.update(schema.fournisseurs).set({ ...p.data, actif: fd.get("actif") === "on" }).where(eq(schema.fournisseurs.id, Number(fd.get("id"))));
  revalidatePath("/fournisseurs", "layout");
  return { ok: "Fiche enregistrée." };
}

const Commande = z.object({
  fournisseurId: z.coerce.number().int().positive({ error: "Choisissez un fournisseur." }),
  lieuId: z.coerce.number().int().positive(),
  datePrevue: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  notes: z.string().max(500).optional(),
  envoyer: z.boolean(),
  lignes: z.array(z.object({
    varianteId: z.coerce.number().int().positive().nullable(),
    composantId: z.coerce.number().int().positive().nullable().default(null),
    designation: z.string().trim().min(1, { error: "Chaque ligne doit avoir une désignation." }).max(160),
    quantite: z.coerce.number().int().min(1),
    prixUnitaireHt: z.coerce.number().int().min(0),
  })).min(1, { error: "Ajoutez au moins une ligne." }),
});

export async function creerCommande(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("achats");
  let d: z.infer<typeof Commande>;
  try {
    d = Commande.parse(JSON.parse(String(fd.get("payload"))));
  } catch (e) {
    return { error: e instanceof z.ZodError ? e.issues[0].message : "Formulaire invalide." };
  }
  let id = 0;
  await db.transaction(async (tx) => {
    const numero = await prochainNumero(tx, "CA", "commandes_achat");
    const [c] = await tx.insert(schema.commandesAchat).values({
      numero, fournisseurId: d.fournisseurId, lieuId: d.lieuId, datePrevue: d.datePrevue, notes: d.notes || null, userId: user.id,
      statut: d.envoyer ? "envoyee" : "brouillon", totalHt: d.lignes.reduce((s, l) => s + l.quantite * l.prixUnitaireHt, 0),
    }).returning();
    id = c.id;
    await tx.insert(schema.commandeAchatLignes).values(d.lignes.map((l) => ({ ...l, commandeId: c.id })));
  });
  revalidatePath("/achats");
  redirect(`/achats/${id}`);
}

export async function changerStatutCommande(fd: FormData) {
  const user = await requirePermission("achats");
  const id = Number(fd.get("id"));
  const statut = fd.get("statut") === "annulee" ? "annulee" : "envoyee";
  await db.update(schema.commandesAchat).set({ statut }).where(and(eq(schema.commandesAchat.id, id)));
  await db.insert(schema.journal).values({ userId: user.id, action: `commande_${statut}`, details: { id } });
  revalidatePath("/achats", "layout");
}

/** Réception (totale ou partielle) : les lignes liées à un article du catalogue ou à un composant entrent en stock. */
export async function receptionner(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("achats");
  const id = Number(fd.get("id"));
  let recu = 0;
  await db.transaction(async (tx) => {
    const [c] = await tx.select().from(schema.commandesAchat).where(eq(schema.commandesAchat.id, id)).for("update");
    if (!c || c.statut === "annulee" || c.statut === "recue") return;
    const lignes = await tx.select().from(schema.commandeAchatLignes).where(eq(schema.commandeAchatLignes.commandeId, id));
    let complet = true;
    for (const l of lignes) {
      const q = Math.max(0, Math.min(Number(fd.get(`recu_${l.id}`)) || 0, l.quantite - l.quantiteRecue));
      if (q > 0) {
        recu += q;
        await tx.update(schema.commandeAchatLignes).set({ quantiteRecue: l.quantiteRecue + q }).where(eq(schema.commandeAchatLignes.id, l.id));
        if (l.varianteId) {
          // Produit acheté fini : le coût de revient devient le coût moyen pondéré (stock existant + quantité reçue)
          const [v] = await tx.select().from(schema.variantes).where(eq(schema.variantes.id, l.varianteId));
          if (v && v.provenance !== "fabrication" && l.prixUnitaireHt > 0) {
            const [{ total }] = await tx.execute<{ total: number }>(sql`select coalesce(sum(quantite), 0)::int total from stocks where variante_id = ${l.varianteId}`);
            const avant = Math.max(0, Number(total));
            const cout = Math.round((avant * v.coutRevient + q * l.prixUnitaireHt) / (avant + q));
            if (cout !== v.coutRevient) await tx.update(schema.variantes).set({ coutRevient: cout }).where(eq(schema.variantes.id, v.id));
          }
          await appliquerMouvement(tx, { varianteId: l.varianteId, lieuId: c.lieuId, quantite: q, type: "achat", reference: c.numero, userId: user.id });
        } else if (l.composantId) {
          await appliquerMouvementComposant(tx, { composantId: l.composantId, lieuId: c.lieuId, quantite: q, type: "reception", reference: c.numero, userId: user.id });
          // Le dernier prix d'achat devient le coût du composant (utilisé pour le coût de revient des prochains lots)
          if (l.prixUnitaireHt > 0) await tx.update(schema.composants).set({ coutUnitaire: l.prixUnitaireHt * 100 }).where(eq(schema.composants.id, l.composantId));
        }
      }
      if (l.quantiteRecue + q < l.quantite) complet = false;
    }
    if (recu > 0) await tx.update(schema.commandesAchat).set({ statut: complet ? "recue" : "partielle" }).where(eq(schema.commandesAchat.id, id));
  });
  revalidatePath("/", "layout");
  return recu ? { ok: `${recu} unité${recu > 1 ? "s" : ""} réceptionnée${recu > 1 ? "s" : ""}.` } : { error: "Aucune quantité saisie." };
}
