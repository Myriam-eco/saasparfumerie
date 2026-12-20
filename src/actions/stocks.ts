"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { accesLieu } from "@/lib/permissions";
import { appliquerMouvement, prochainNumero, stockDisponible, verrouillerLieu } from "@/lib/stock";

export type FormState = { error?: string; ok?: string } | undefined;

const Ajustement = z.object({
  varianteId: z.coerce.number().int().positive({ error: "Choisissez un article." }),
  lieuId: z.coerce.number().int().positive(),
  mode: z.enum(["compte", "ecart"]),
  valeur: z.coerce.number().int(),
  motif: z.string().trim().min(2, { error: "Indiquez un motif." }).max(120),
});

/** Ajustement d'inventaire : on saisit soit la quantité comptée, soit un écart (+/-). */
export async function ajusterStock(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("stocks_ajuster");
  const p = Ajustement.safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: p.error.issues[0].message };
  const { varianteId, lieuId, mode, valeur, motif } = p.data;
  if (!accesLieu(user, lieuId)) return { error: "Vous n'avez pas accès à ce lieu." };
  let delta = 0;
  try {
  await db.transaction(async (tx) => {
    await verrouillerLieu(tx, lieuId);
    const actuel = (await stockDisponible(tx, lieuId, [varianteId])).get(varianteId) ?? 0;
    delta = mode === "compte" ? valeur - actuel : valeur;
    if (actuel + delta < 0) throw new Error("Le stock ne peut pas devenir négatif.");
    await appliquerMouvement(tx, { varianteId, lieuId, quantite: delta, type: mode === "compte" ? "inventaire" : "ajustement", motif, userId: user.id });
    await tx.insert(schema.journal).values({ userId: user.id, action: "ajustement_stock", details: { varianteId, lieuId, avant: actuel, apres: actuel + delta, motif } });
  });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Erreur." };
  }
  revalidatePath("/", "layout");
  return { ok: delta === 0 ? "Aucun écart : stock confirmé." : `Stock ajusté (${delta > 0 ? "+" : ""}${delta}).` };
}

const Transfert = z.object({
  sourceLieuId: z.coerce.number().int().positive(),
  destLieuId: z.coerce.number().int().positive(),
  notes: z.string().max(300).optional(),
  lignes: z.array(z.object({ varianteId: z.coerce.number().int().positive(), quantite: z.coerce.number().int().min(1) })).min(1, { error: "Ajoutez au moins un article." }),
});

export async function creerTransfert(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("transferts");
  let data: z.infer<typeof Transfert>;
  try {
    data = Transfert.parse(JSON.parse(String(fd.get("payload"))));
  } catch (e) {
    return { error: e instanceof z.ZodError ? e.issues[0].message : "Formulaire invalide." };
  }
  if (data.sourceLieuId === data.destLieuId) return { error: "Le lieu de départ et d'arrivée doivent être différents." };
  if (!accesLieu(user, data.sourceLieuId)) return { error: "Vous ne pouvez envoyer que depuis vos propres lieux." };
  let id = 0;
  try {
    await db.transaction(async (tx) => {
      await verrouillerLieu(tx, data.sourceLieuId);
      const dispo = await stockDisponible(tx, data.sourceLieuId, data.lignes.map((l) => l.varianteId));
      for (const l of data.lignes) {
        if ((dispo.get(l.varianteId) ?? 0) < l.quantite) {
          const [v] = await tx.select({ sku: schema.variantes.sku }).from(schema.variantes).where(eq(schema.variantes.id, l.varianteId));
          throw new Error(`Stock insuffisant au départ pour ${v?.sku}.`);
        }
      }
      const numero = await prochainNumero(tx, "TR", "transferts");
      const [t] = await tx.insert(schema.transferts).values({ numero, sourceLieuId: data.sourceLieuId, destLieuId: data.destLieuId, notes: data.notes || null, userId: user.id }).returning();
      id = t.id;
      await tx.insert(schema.transfertLignes).values(data.lignes.map((l) => ({ transfertId: t.id, ...l })));
      for (const l of data.lignes) {
        await appliquerMouvement(tx, { varianteId: l.varianteId, lieuId: data.sourceLieuId, quantite: -l.quantite, type: "transfert_sortie", reference: numero, userId: user.id });
      }
    });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Erreur." };
  }
  revalidatePath("/", "layout");
  redirect(`/transferts/${id}`);
}

export async function recevoirTransfert(fd: FormData) {
  const user = await requirePermission("transferts");
  const id = Number(fd.get("id"));
  await db.transaction(async (tx) => {
    const [t] = await tx.select().from(schema.transferts).where(and(eq(schema.transferts.id, id), eq(schema.transferts.statut, "en_cours"))).for("update");
    // Seul le lieu d'arrivée confirme la réception
    if (!t || !accesLieu(user, t.destLieuId)) return;
    const lignes = await tx.select().from(schema.transfertLignes).where(eq(schema.transfertLignes.transfertId, id));
    for (const l of lignes) {
      await appliquerMouvement(tx, { varianteId: l.varianteId, lieuId: t.destLieuId, quantite: l.quantite, type: "transfert_entree", reference: t.numero, userId: user.id });
    }
    await tx.update(schema.transferts).set({ statut: "recu", recuLe: new Date() }).where(eq(schema.transferts.id, id));
  });
  revalidatePath("/", "layout");
}

export async function annulerTransfert(fd: FormData) {
  const user = await requirePermission("transferts");
  const id = Number(fd.get("id"));
  await db.transaction(async (tx) => {
    const [t] = await tx.select().from(schema.transferts).where(and(eq(schema.transferts.id, id), eq(schema.transferts.statut, "en_cours"))).for("update");
    if (!t || !accesLieu(user, t.sourceLieuId)) return;
    const lignes = await tx.select().from(schema.transfertLignes).where(eq(schema.transfertLignes.transfertId, id));
    for (const l of lignes) {
      await appliquerMouvement(tx, { varianteId: l.varianteId, lieuId: t.sourceLieuId, quantite: l.quantite, type: "transfert_entree", reference: t.numero, motif: "Annulation du transfert", userId: user.id });
    }
    await tx.update(schema.transferts).set({ statut: "annule" }).where(eq(schema.transferts.id, id));
  });
  revalidatePath("/", "layout");
}

const InventaireLot = z.object({
  lieuId: z.number().int().positive(),
  lignes: z.array(z.object({ varianteId: z.number().int().positive(), compte: z.number().int().min(0).max(100000) })).min(1, { error: "Saisissez ou scannez au moins un article compté." }),
});

/**
 * Inventaire en lot : toutes les quantités comptées d'un lieu sont appliquées en une seule fois (tout ou rien).
 * Chaque article compté reçoit un mouvement « inventaire », même sans écart, pour dater le dernier comptage.
 */
export async function inventaireLot(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("stocks_ajuster");
  let d: z.infer<typeof InventaireLot>;
  try {
    d = InventaireLot.parse(JSON.parse(String(fd.get("payload"))));
  } catch (e) {
    return { error: e instanceof z.ZodError ? e.issues[0].message : "Formulaire invalide." };
  }
  if (!accesLieu(user, d.lieuId)) return { error: "Vous n'avez pas accès à ce lieu." };
  let ecarts = 0, unites = 0;
  const reference = `INV-${new Date().toISOString().slice(0, 10)}`;
  await db.transaction(async (tx) => {
    await verrouillerLieu(tx, d.lieuId);
    const actuels = await stockDisponible(tx, d.lieuId, d.lignes.map((l) => l.varianteId));
    for (const l of d.lignes) {
      const delta = l.compte - (actuels.get(l.varianteId) ?? 0);
      if (delta !== 0) { ecarts++; unites += Math.abs(delta); }
      if (delta === 0) await tx.insert(schema.mouvements).values({ varianteId: l.varianteId, lieuId: d.lieuId, quantite: 0, type: "inventaire", reference, motif: "Inventaire en lot : sans écart", userId: user.id });
      else await appliquerMouvement(tx, { varianteId: l.varianteId, lieuId: d.lieuId, quantite: delta, type: "inventaire", reference, motif: "Inventaire en lot", userId: user.id });
    }
    await tx.insert(schema.journal).values({ userId: user.id, action: "inventaire_lot", details: { lieuId: d.lieuId, articles: d.lignes.length, ecarts, unites } });
  });
  revalidatePath("/", "layout");
  return { ok: `${d.lignes.length} article(s) inventorié(s) : ${ecarts ? `${ecarts} écart(s) corrigé(s) (${unites} unité(s))` : "aucun écart"}.` };
}
