import "server-only";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { envoyerEmail } from "@/lib/email";
import { genererFacture } from "@/lib/pdf-facture";
import { dateCourte, eur } from "@/lib/format";

/** Relance amiable d'une facture client impayée (hôtel, revendeur), avec la facture en pièce jointe. */
export async function relancerFactureClient(id: number, userId: number | null, signature: string) {
  const f = await genererFacture(id).catch(() => null);
  if (!f || f.vente.statut !== "a_payer") return { error: "Cette facture n'est pas en attente de paiement." };
  if (!f.client?.email) return { error: "Le client n'a pas d'e-mail sur sa fiche." };
  const echue = f.vente.echeance && f.vente.echeance < new Date().toISOString().slice(0, 10);
  const r = await envoyerEmail({
    a: f.client.email,
    objet: `${echue ? "Relance" : "Rappel"} facture ${f.numero} · Maison Gamalion`,
    texte: `Bonjour,\n\nSauf erreur de notre part, la facture ${f.numero} de ${eur(f.vente.totalTtc)} TTC${f.vente.echeance ? ` (échéance ${dateCourte(f.vente.echeance)})` : ""} reste à régler. Vous la trouverez ci-jointe.\n\nSi le règlement est déjà parti, merci de ne pas tenir compte de ce message.\n\nBien cordialement,\n${signature}\nMaison Gamalion`,
    pieces: [{ nom: `${f.numero}.pdf`, contenu: f.octets, type: "application/pdf" }],
  });
  if (r.statut === "echec") return { error: `Échec de l'envoi : ${r.erreur}` };
  await db.update(schema.ventes).set({ nbRelances: sql`${schema.ventes.nbRelances} + 1`, derniereRelance: new Date() }).where(eq(schema.ventes.id, id));
  await db.insert(schema.journal).values({ userId, action: "relance_facture", details: { venteId: id, numero: f.numero, statut: r.statut } });
  return { ok: r.statut, email: f.client.email };
}
