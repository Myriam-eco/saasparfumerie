import "server-only";
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { envoyerEmail } from "@/lib/email";
import { origine } from "@/lib/origine";
import { dateCourte } from "@/lib/format";

type Resultat = { error?: string; ok?: string };

export const LIBELLE_STATUT = { envoye: "E-mail envoyé", simule: "Messagerie non configurée : e-mail enregistré mais non envoyé (mode démo)", echec: "Échec de l'envoi" } as const;

export async function lienDe(commandeId: number) {
  const [c] = await db.select({ jeton: schema.commandesAchat.jetonFournisseur }).from(schema.commandesAchat).where(eq(schema.commandesAchat.id, commandeId));
  let jeton = c?.jeton;
  if (!jeton) {
    jeton = randomBytes(24).toString("base64url");
    await db.update(schema.commandesAchat).set({ jetonFournisseur: jeton }).where(eq(schema.commandesAchat.id, commandeId));
  }
  return `${await origine()}/fournisseur/${jeton}`;
}

/** Utilisé aussi par la relance automatique (route /api/cron/relances). */
export async function relancer(id: number, userId: number | null, signature: string): Promise<Resultat> {
  const [c] = await db.select({ c: schema.commandesAchat, f: schema.fournisseurs }).from(schema.commandesAchat)
    .innerJoin(schema.fournisseurs, eq(schema.fournisseurs.id, schema.commandesAchat.fournisseurId)).where(eq(schema.commandesAchat.id, id));
  if (!c || !["envoyee", "partielle"].includes(c.c.statut)) return { error: "Seule une commande envoyée et non reçue peut être relancée." };
  if (!c.f.email) return { error: "Le fournisseur n'a pas d'e-mail." };
  const lien = await lienDe(id);
  const enRetard = c.c.datePrevue && c.c.datePrevue < new Date().toISOString().slice(0, 10);
  const objet = enRetard ? `Relance livraison ${c.c.numero} · Maison Gamalion` : `Confirmation attendue ${c.c.numero} · Maison Gamalion`;
  const texte = [
    "Bonjour,",
    "",
    enRetard
      ? `Sauf erreur de notre part, la commande ${c.c.numero} prévue le ${dateCourte(c.c.datePrevue!)} n'est pas encore arrivée${c.c.statut === "partielle" ? " en totalité" : ""}. Pouvez-vous nous indiquer une nouvelle date de livraison ?`
      : `Nous n'avons pas encore reçu votre confirmation pour la commande ${c.c.numero}. Pouvez-vous la confirmer avec votre date de livraison ?`,
    "",
    `Réponse en un clic : ${lien}`,
    "",
    "Merci d'avance,",
    signature,
    "Maison Gamalion",
  ].join("\n");
  const r = await envoyerEmail({ a: c.f.email, objet, texte });
  await db.insert(schema.echangesFournisseurs).values({ fournisseurId: c.f.id, commandeId: id, canal: "email", sens: "sortant", objet, contenu: texte, statut: r.statut, userId });
  if (r.statut !== "echec") {
    await db.update(schema.commandesAchat).set({ derniereRelance: new Date(), nbRelances: c.c.nbRelances + 1 }).where(eq(schema.commandesAchat.id, id));
  }
  if (r.statut === "echec") return { error: `${LIBELLE_STATUT.echec} : ${r.erreur}` };
  return { ok: r.statut === "envoye" ? `Relance envoyée à ${c.f.email}.` : LIBELLE_STATUT.simule };
}

