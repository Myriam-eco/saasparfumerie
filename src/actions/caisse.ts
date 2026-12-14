"use server";

import { revalidatePath } from "next/cache";
import { z } from "@/lib/zod";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { voitTousLesLieux } from "@/lib/permissions";
import { parseEuros } from "@/lib/format";
import { totauxJour } from "@/lib/queries/caisse";

export type FormState = { error?: string; ok?: string } | undefined;

const Cloture = z.object({
  lieuId: z.coerce.number().int().positive(),
  jour: z.iso.date({ error: "Date invalide." }),
  fondCaisse: z.number().int().min(0),
  especesComptees: z.number().int().min(0),
  remiseBanque: z.number().int().min(0),
  notes: z.string().trim().max(300).optional(),
});

/** Clôture de caisse : rapproche les espèces comptées du fond de caisse et des ventes en espèces du jour. */
export async function cloturerCaisse(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requirePermission("caisse");
  const p = Cloture.safeParse({
    lieuId: fd.get("lieuId"),
    jour: fd.get("jour"),
    fondCaisse: parseEuros(fd.get("fondCaisse")),
    especesComptees: parseEuros(fd.get("especesComptees")),
    remiseBanque: parseEuros(fd.get("remiseBanque")),
    notes: fd.get("notes") || undefined,
  });
  if (!p.success) return { error: p.error.issues[0].message };
  const d = p.data;
  if (!voitTousLesLieux(user.role) && !user.lieuIds.includes(d.lieuId)) return { error: "Vous n'avez pas accès à ce lieu." };
  if (d.remiseBanque > d.especesComptees) return { error: "La remise en banque dépasse les espèces comptées." };
  const totaux = await totauxJour(d.lieuId, d.jour);
  const especes = totaux.find((t) => t.paiement === "Espèces")?.total ?? 0;
  const ecart = d.especesComptees - (d.fondCaisse + especes);
  try {
    await db.insert(schema.clotures).values({
      lieuId: d.lieuId, jour: d.jour, nbVentes: totaux.reduce((s, t) => s + t.nb, 0), caTtc: totaux.reduce((s, t) => s + t.total, 0),
      parPaiement: Object.fromEntries(totaux.map((t) => [t.paiement, t.total])), fondCaisse: d.fondCaisse, especesComptees: d.especesComptees,
      ecart, remiseBanque: d.remiseBanque, notes: d.notes || null, userId: user.id,
    });
  } catch {
    return { error: "Cette journée est déjà clôturée pour ce lieu." };
  }
  await db.insert(schema.journal).values({ userId: user.id, action: "cloture_caisse", details: { lieuId: d.lieuId, jour: d.jour, ecart } });
  revalidatePath("/caisse");
  return { ok: ecart === 0 ? "Caisse clôturée, aucun écart." : `Caisse clôturée avec un écart de ${(ecart / 100).toFixed(2).replace(".", ",")} €.` };
}
