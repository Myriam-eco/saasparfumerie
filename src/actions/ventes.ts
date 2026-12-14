"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq, inArray } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { voitTousLesLieux } from "@/lib/permissions";
import { prochainNumero, sortieVente, stockDisponible } from "@/lib/stock";
import { htDepuisTtc } from "@/lib/format";

const Ligne = z.object({
  varianteId: z.coerce.number().int().positive(),
  quantite: z.coerce.number().int().min(1).max(9999, { error: "Quantité trop élevée." }),
  prixUnitaireTtc: z.coerce.number().int().min(0),
  remisePct: z.coerce.number().int().min(0).max(100).default(0),
});
const Vente = z.object({
  canal: z.enum(["boutique", "eshop", "revendeur", "salon"]),
  lieuId: z.coerce.number().int().positive(),
  clientId: z.coerce.number().int().positive().nullable(),
  moyenPaiement: z.string().max(40),
  statut: z.enum(["payee", "a_payer"]),
  notes: z.string().max(500).optional(),
  lignes: z.array(Ligne).min(1, { error: "Ajoutez au moins un article." }),
});

export type VenteState = { error?: string } | undefined;

export async function creerVente(_: VenteState, formData: FormData): Promise<VenteState> {
  const user = await requirePermission("ventes_creer");
  let data: z.infer<typeof Vente>;
  try {
    data = Vente.parse(JSON.parse(String(formData.get("payload"))));
  } catch (e) {
    return { error: e instanceof z.ZodError ? e.issues[0].message : "Formulaire invalide." };
  }
  if (!voitTousLesLieux(user.role) && !user.lieuIds.includes(data.lieuId)) return { error: "Vous n'avez pas accès à ce lieu." };

  // Regroupe les lignes identiques
  const lignes = new Map<number, z.infer<typeof Ligne>>();
  for (const l of data.lignes) {
    const e = lignes.get(l.varianteId);
    if (e && e.prixUnitaireTtc === l.prixUnitaireTtc && e.remisePct === l.remisePct) e.quantite += l.quantite;
    else lignes.set(l.varianteId, { ...l });
  }
  if ([...lignes.values()].some((l) => l.remisePct > 10) && user.role === "conseiller") {
    return { error: "Une remise de plus de 10 % doit être validée par un responsable." };
  }

  let venteId = 0;
  try {
    await db.transaction(async (tx) => {
      const ids = [...lignes.keys()];
      const variantes = await tx.select().from(schema.variantes).where(inArray(schema.variantes.id, ids));
      const couts = new Map(variantes.map((v) => [v.id, v.coutRevient]));
      const composes = await tx.select().from(schema.nomenclatures).where(inArray(schema.nomenclatures.kitVarianteId, ids));
      // Contrôle de stock (sur les composants pour les coffrets composés)
      const besoin = new Map<number, number>();
      for (const l of lignes.values()) {
        const comps = composes.filter((c) => c.kitVarianteId === l.varianteId);
        if (comps.length) comps.forEach((c) => besoin.set(c.composantVarianteId, (besoin.get(c.composantVarianteId) ?? 0) + c.quantite * l.quantite));
        else besoin.set(l.varianteId, (besoin.get(l.varianteId) ?? 0) + l.quantite);
      }
      const dispo = await stockDisponible(tx, data.lieuId, [...besoin.keys()]);
      for (const [vid, q] of besoin) {
        if ((dispo.get(vid) ?? 0) < q) {
          const [v] = await tx.select({ sku: schema.variantes.sku }).from(schema.variantes).where(eq(schema.variantes.id, vid));
          throw new Error(`Stock insuffisant pour ${v?.sku} dans ce lieu (${dispo.get(vid) ?? 0} disponible${(dispo.get(vid) ?? 0) > 1 ? "s" : ""}).`);
        }
      }

      const montant = (l: z.infer<typeof Ligne>) => Math.round(l.prixUnitaireTtc * l.quantite * (1 - l.remisePct / 100));
      const totalTtc = [...lignes.values()].reduce((s, l) => s + montant(l), 0);
      const coutTotal = [...lignes.values()].reduce((s, l) => s + (couts.get(l.varianteId) ?? 0) * l.quantite, 0);
      const numero = await prochainNumero(tx, "V", "ventes");
      const [v] = await tx.insert(schema.ventes).values({
        numero, canal: data.canal, lieuId: data.lieuId, clientId: data.clientId, userId: user.id, totalTtc, totalHt: htDepuisTtc(totalTtc), coutTotal,
        statut: data.statut, moyenPaiement: data.moyenPaiement, source: "manuel", notes: data.notes || null,
      }).returning();
      venteId = v.id;
      await tx.insert(schema.venteLignes).values([...lignes.values()].map((l) => ({
        venteId: v.id, varianteId: l.varianteId, quantite: l.quantite, prixUnitaireTtc: l.prixUnitaireTtc, remisePct: l.remisePct, coutUnitaire: couts.get(l.varianteId) ?? 0,
      })));
      for (const l of lignes.values()) {
        await sortieVente(tx, { varianteId: l.varianteId, quantite: l.quantite, lieuId: data.lieuId, reference: numero, userId: user.id });
      }
      if ([...lignes.values()].some((l) => l.remisePct > 10)) {
        await tx.insert(schema.journal).values({ userId: user.id, action: "remise_exceptionnelle", details: { numero, lignes: [...lignes.values()] } });
      }
    });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Erreur lors de l'enregistrement." };
  }
  revalidatePath("/", "layout");
  redirect(`/ventes/${venteId}?ok=1`);
}

export async function annulerVente(formData: FormData) {
  const user = await requirePermission("ventes_annuler");
  const id = Number(formData.get("id"));
  const motif = String(formData.get("motif") ?? "").slice(0, 200);
  await db.transaction(async (tx) => {
    const [v] = await tx.select().from(schema.ventes).where(eq(schema.ventes.id, id)).for("update");
    if (!v || v.statut === "annulee") return;
    if (!voitTousLesLieux(user.role) && !user.lieuIds.includes(v.lieuId)) throw new Error("Accès refusé");
    const lignes = await tx.select().from(schema.venteLignes).where(eq(schema.venteLignes.venteId, id));
    for (const l of lignes) {
      await sortieVente(tx, { varianteId: l.varianteId, quantite: l.quantite, lieuId: v.lieuId, reference: v.numero, userId: user.id, type: "retour" });
    }
    await tx.update(schema.ventes).set({ statut: "annulee" }).where(eq(schema.ventes.id, id));
    await tx.insert(schema.journal).values({ userId: user.id, action: "annulation_vente", details: { numero: v.numero, motif, montant: v.totalTtc } });
  });
  revalidatePath("/", "layout");
  redirect(`/ventes/${id}`);
}

export async function marquerPayee(formData: FormData) {
  const user = await requirePermission("ventes_creer");
  const id = Number(formData.get("id"));
  await db.update(schema.ventes).set({ statut: "payee" }).where(eq(schema.ventes.id, id));
  await db.insert(schema.journal).values({ userId: user.id, action: "vente_encaissee", details: { id } });
  revalidatePath("/", "layout");
}
