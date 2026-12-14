"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { parseEuros } from "@/lib/format";

const texte = (max = 200) => z.string().trim().max(max).transform((v) => v || null);

const Produit = z.object({
  nom: z.string().trim().min(2, { error: "Nom trop court." }).max(120),
  type: z.enum(["parfum", "coffret", "maison", "voiture", "accessoire"]),
  gammeId: z.coerce.number().int().positive().nullable(),
  nez: texte(),
  notesTete: texte(),
  notesCoeur: texte(),
  notesFond: texte(),
  description: texte(1000),
});

export type FormState = { error?: string; ok?: string } | undefined;

function lireProduit(fd: FormData) {
  return Produit.safeParse({
    nom: fd.get("nom"), type: fd.get("type"), gammeId: fd.get("gammeId") ? fd.get("gammeId") : null,
    nez: fd.get("nez") ?? "", notesTete: fd.get("notesTete") ?? "", notesCoeur: fd.get("notesCoeur") ?? "", notesFond: fd.get("notesFond") ?? "", description: fd.get("description") ?? "",
  });
}

export async function creerProduit(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("catalogue_modifier");
  const p = lireProduit(fd);
  if (!p.success) return { error: p.error.issues[0].message };
  const sku = String(fd.get("sku") ?? "").trim().toUpperCase();
  const format = String(fd.get("format") ?? "").trim();
  if (!sku || !format) return { error: "Indiquez au moins une déclinaison (format et SKU)." };
  let id = 0;
  try {
    await db.transaction(async (tx) => {
      const [prod] = await tx.insert(schema.produits).values(p.data).returning();
      id = prod.id;
      await tx.insert(schema.variantes).values({
        produitId: prod.id, format, sku, contenanceMl: Number(fd.get("contenanceMl")) || null, prixTtc: parseEuros(fd.get("prixTtc")),
        prixRevendeurHt: parseEuros(fd.get("prixRevendeurHt")) || null, coutRevient: parseEuros(fd.get("coutRevient")), seuilAlerte: Number(fd.get("seuilAlerte")) || 0,
      });
      await tx.insert(schema.journal).values({ userId: user.id, action: "produit_cree", details: { nom: p.data.nom, sku } });
    });
  } catch {
    return { error: "Ce SKU existe déjà." };
  }
  revalidatePath("/catalogue");
  redirect(`/catalogue/${id}`);
}

export async function modifierProduit(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("catalogue_modifier");
  const id = Number(fd.get("id"));
  const p = lireProduit(fd);
  if (!p.success) return { error: p.error.issues[0].message };
  await db.update(schema.produits).set({ ...p.data, actif: fd.get("actif") === "on" }).where(eq(schema.produits.id, id));
  await db.insert(schema.journal).values({ userId: user.id, action: "produit_modifie", details: { id, ...p.data } });
  revalidatePath("/catalogue", "layout");
  return { ok: "Fiche enregistrée." };
}

const Variante = z.object({
  format: z.string().trim().min(1).max(40),
  sku: z.string().trim().min(2).max(40).transform((s) => s.toUpperCase()),
  ean: z.string().trim().max(14).transform((v) => v || null),
  contenanceMl: z.coerce.number().int().min(0).nullable(),
  seuilAlerte: z.coerce.number().int().min(0),
});

export async function enregistrerVariante(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("catalogue_modifier");
  const produitId = Number(fd.get("produitId"));
  const id = Number(fd.get("id")) || null;
  const v = Variante.safeParse({
    format: fd.get("format"), sku: fd.get("sku"), ean: fd.get("ean") ?? "", contenanceMl: fd.get("contenanceMl") || null, seuilAlerte: fd.get("seuilAlerte") || 0,
  });
  if (!v.success) return { error: v.error.issues[0].message };
  const valeurs = {
    ...v.data, prixTtc: parseEuros(fd.get("prixTtc")), prixRevendeurHt: parseEuros(fd.get("prixRevendeurHt")) || null, coutRevient: parseEuros(fd.get("coutRevient")),
    actif: id ? fd.get("actif") === "on" : true,
  };
  try {
    if (id) {
      const [avant] = await db.select().from(schema.variantes).where(eq(schema.variantes.id, id));
      await db.update(schema.variantes).set(valeurs).where(eq(schema.variantes.id, id));
      if (avant && (avant.prixTtc !== valeurs.prixTtc || avant.coutRevient !== valeurs.coutRevient)) {
        await db.insert(schema.journal).values({ userId: user.id, action: "prix_modifie", details: { sku: valeurs.sku, avant: { prixTtc: avant.prixTtc, cout: avant.coutRevient }, apres: { prixTtc: valeurs.prixTtc, cout: valeurs.coutRevient } } });
      }
    } else {
      await db.insert(schema.variantes).values({ ...valeurs, produitId });
    }
  } catch {
    return { error: "Ce SKU est déjà utilisé." };
  }
  revalidatePath("/catalogue", "layout");
  return { ok: id ? "Déclinaison enregistrée." : "Déclinaison ajoutée." };
}
