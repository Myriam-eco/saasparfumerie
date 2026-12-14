"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { appliquerMouvement } from "@/lib/stock";
import { appliquerMouvementComposant, prochainNumeroLot, stockComposants } from "@/lib/composants";
import { parseEuros, parseEurosPrecis } from "@/lib/format";

export type FormState = { error?: string; ok?: string } | undefined;

const CATEGORIES = ["jus", "flacon", "bouchon", "etui", "coffret", "etiquette", "autre"] as const;

const Composant = z.object({
  nom: z.string().trim().min(2, { error: "Indiquez un nom." }).max(120),
  categorie: z.enum(CATEGORIES),
  unite: z.enum(["pièce", "ml", "g"]),
  fournisseurId: z.coerce.number().int().positive().nullable(),
  coutUnitaire: z.number().int().min(0, { error: "Coût invalide." }),
  seuilAlerte: z.coerce.number().int().min(0).max(10_000_000),
});

function lireComposant(fd: FormData) {
  return Composant.safeParse({
    nom: fd.get("nom"),
    categorie: fd.get("categorie"),
    unite: fd.get("unite"),
    fournisseurId: Number(fd.get("fournisseurId")) || null,
    coutUnitaire: parseEurosPrecis(fd.get("coutUnitaire")),
    seuilAlerte: fd.get("seuilAlerte") || 0,
  });
}

export async function creerComposant(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("production");
  const p = lireComposant(fd);
  if (!p.success) return { error: p.error.issues[0].message };
  const [c] = await db.insert(schema.composants).values(p.data).returning();
  await db.insert(schema.journal).values({ userId: user.id, action: "composant_cree", details: { id: c.id, nom: c.nom } });
  revalidatePath("/production", "layout");
  redirect(`/production/composants/${c.id}`);
}

export async function modifierComposant(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("production");
  const id = Number(fd.get("id"));
  const p = lireComposant(fd);
  if (!p.success) return { error: p.error.issues[0].message };
  const [avant] = await db.select().from(schema.composants).where(eq(schema.composants.id, id));
  if (!avant) return { error: "Composant introuvable." };
  await db.update(schema.composants).set({ ...p.data, actif: fd.get("actif") === "on" }).where(eq(schema.composants.id, id));
  if (avant.coutUnitaire !== p.data.coutUnitaire) {
    await db.insert(schema.journal).values({ userId: user.id, action: "composant_cout", details: { id, avant: avant.coutUnitaire, apres: p.data.coutUnitaire } });
  }
  revalidatePath("/production", "layout");
  return { ok: "Composant enregistré." };
}

const AjustementComposant = z.object({
  composantId: z.coerce.number().int().positive({ error: "Choisissez un composant." }),
  lieuId: z.coerce.number().int().positive(),
  mode: z.enum(["reception", "compte", "perte"]),
  valeur: z.coerce.number().int().min(0, { error: "La quantité doit être positive." }).max(100_000_000),
  reference: z.string().trim().max(80).optional(),
});

/** Réception hors commande, inventaire compté, ou perte. */
export async function ajusterComposant(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("production");
  const p = AjustementComposant.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: p.error.issues[0].message };
  const { composantId, lieuId, mode, valeur, reference } = p.data;
  let delta = 0;
  try {
    await db.transaction(async (tx) => {
      const actuel = (await stockComposants(tx, lieuId, [composantId])).get(composantId) ?? 0;
      delta = mode === "reception" ? valeur : mode === "perte" ? -valeur : valeur - actuel;
      if (actuel + delta < 0) throw new Error("Le stock ne peut pas devenir négatif.");
      await appliquerMouvementComposant(tx, {
        composantId, lieuId, quantite: delta, userId: user.id, reference: reference || null,
        type: mode === "reception" ? "reception" : mode === "perte" ? "perte" : "inventaire",
      });
      await tx.insert(schema.journal).values({ userId: user.id, action: "stock_composant", details: { composantId, lieuId, avant: actuel, apres: actuel + delta, mode } });
    });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Erreur." };
  }
  revalidatePath("/production", "layout");
  return { ok: delta === 0 ? "Aucun écart : stock confirmé." : `Stock mis à jour (${delta > 0 ? "+" : ""}${delta}).` };
}

const Recette = z.object({
  varianteId: z.number().int().positive(),
  lignes: z.array(z.object({ composantId: z.number().int().positive(), quantite: z.number().int().min(1, { error: "Quantité minimale : 1." }).max(100_000) })),
});

export async function enregistrerRecette(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("production");
  let d: z.infer<typeof Recette>;
  try {
    d = Recette.parse(JSON.parse(String(fd.get("payload"))));
  } catch (e) {
    return { error: e instanceof z.ZodError ? e.issues[0].message : "Formulaire invalide." };
  }
  const ids = d.lignes.map((l) => l.composantId);
  if (new Set(ids).size !== ids.length) return { error: "Un composant apparaît deux fois." };
  await db.transaction(async (tx) => {
    await tx.delete(schema.recettes).where(eq(schema.recettes.varianteId, d.varianteId));
    if (d.lignes.length) await tx.insert(schema.recettes).values(d.lignes.map((l) => ({ ...l, varianteId: d.varianteId })));
    await tx.insert(schema.journal).values({ userId: user.id, action: "recette_modifiee", details: d });
  });
  revalidatePath("/production", "layout");
  return { ok: "Recette enregistrée." };
}

const Fabrication = z.object({
  varianteId: z.coerce.number().int().positive({ error: "Choisissez le produit à fabriquer." }),
  lieuId: z.coerce.number().int().positive(),
  quantite: z.coerce.number().int().min(1, { error: "Indiquez une quantité." }).max(100_000),
  dateFabrication: z.iso.date({ error: "Date invalide." }),
  fournisseurId: z.coerce.number().int().positive().nullable(),
  coutFacon: z.number().int().min(0, { error: "Coût de façon invalide." }),
  majCout: z.boolean(),
  notes: z.string().trim().max(300).optional(),
});

/**
 * Ordre de fabrication : consomme les composants de la recette dans le lieu,
 * fait entrer les produits finis en stock et crée un numéro de lot avec son coût de revient.
 */
export async function lancerFabrication(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("production");
  const p = Fabrication.safeParse({
    varianteId: fd.get("varianteId"),
    lieuId: fd.get("lieuId"),
    quantite: fd.get("quantite"),
    dateFabrication: fd.get("dateFabrication"),
    fournisseurId: Number(fd.get("fournisseurId")) || null,
    coutFacon: parseEuros(fd.get("coutFacon") || "0"),
    majCout: fd.get("majCout") === "on",
    notes: fd.get("notes") || undefined,
  });
  if (!p.success) return { error: p.error.issues[0].message };
  const d = p.data;
  let lotId = 0;
  try {
    await db.transaction(async (tx) => {
      const [v] = await tx.select().from(schema.variantes).where(eq(schema.variantes.id, d.varianteId));
      if (!v) throw new Error("Produit introuvable.");
      const recette = await tx
        .select({ composantId: schema.recettes.composantId, quantite: schema.recettes.quantite, nom: schema.composants.nom, unite: schema.composants.unite, cout: schema.composants.coutUnitaire })
        .from(schema.recettes)
        .innerJoin(schema.composants, eq(schema.composants.id, schema.recettes.composantId))
        .where(eq(schema.recettes.varianteId, d.varianteId));
      if (recette.length === 0) throw new Error("Ce produit n'a pas encore de recette : définissez-la dans l'onglet Recettes.");
      const dispo = await stockComposants(tx, d.lieuId, recette.map((r) => r.composantId));
      const manques = recette
        .map((r) => ({ ...r, besoin: r.quantite * d.quantite, stock: dispo.get(r.composantId) ?? 0 }))
        .filter((r) => r.stock < r.besoin);
      if (manques.length) {
        throw new Error(`Composants insuffisants : ${manques.map((m) => `${m.nom} (${m.stock} ${m.unite} sur ${m.besoin})`).join(", ")}.`);
      }
      const numero = await prochainNumeroLot(tx, v.sku, d.dateFabrication);
      const matiere = Math.round(recette.reduce((s, r) => s + r.quantite * r.cout, 0) / 100);
      const coutUnitaire = matiere + d.coutFacon;
      const [lot] = await tx.insert(schema.lots).values({
        numero, varianteId: v.id, lieuId: d.lieuId, fournisseurId: d.fournisseurId, dateFabrication: d.dateFabrication,
        quantite: d.quantite, coutUnitaire, coutFacon: d.coutFacon, notes: d.notes || null, userId: user.id,
      }).returning();
      lotId = lot.id;
      for (const r of recette) {
        await appliquerMouvementComposant(tx, { composantId: r.composantId, lieuId: d.lieuId, quantite: -r.quantite * d.quantite, type: "fabrication", reference: numero, userId: user.id });
      }
      await appliquerMouvement(tx, { varianteId: v.id, lieuId: d.lieuId, quantite: d.quantite, type: "production", reference: numero, motif: `Lot ${numero}`, userId: user.id });
      if (d.majCout && coutUnitaire !== v.coutRevient) {
        await tx.update(schema.variantes).set({ coutRevient: coutUnitaire }).where(eq(schema.variantes.id, v.id));
      }
      await tx.insert(schema.journal).values({ userId: user.id, action: "fabrication", details: { lot: numero, varianteId: v.id, quantite: d.quantite, coutUnitaire } });
    });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Erreur." };
  }
  revalidatePath("/", "layout");
  redirect(`/production/lots/${lotId}`);
}
