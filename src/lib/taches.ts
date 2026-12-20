import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { relancer } from "@/lib/relances";
import { relancerFactureClient } from "@/lib/relance-factures";
import { genererReassortTx } from "@/lib/b2b";
import { rattrapageShopify } from "@/lib/synchro";
import { shopifyConfigure } from "@/lib/shopify";
import { envoyerEmail } from "@/lib/email";
import { syntheseMois, syntheseTexte } from "@/lib/synthese";
import { ecrireReglage, journaliserSync, lireReglage } from "@/lib/reglages";

export type BilanTaches = { date: string; lignes: { tache: string; resultat: string; erreurs: string[] }[] };

/** Les automatismes, avec ce qu'ils font : affichés dans les paramètres. */
export const AUTOMATISMES = [
  { tache: "Relances fournisseurs", detail: "Commande envoyée non confirmée depuis 3 jours, ou livraison en retard : relance par e-mail avec le lien de confirmation (3 au plus, tous les 3 jours)." },
  { tache: "Devis expirés", detail: "Un devis envoyé dont la validité est dépassée passe en « expiré »." },
  { tache: "Réassorts automatiques", detail: "Les réassorts marqués « automatique » sont commandés, facturés et sortis du stock à leur date." },
  { tache: "Relances des factures clients", detail: "Facture d'hôtel ou de revendeur échue : rappel par e-mail avec la facture (3 au plus, tous les 7 jours)." },
  { tache: "Rattrapage Shopify", detail: "Les commandes de l'e-shop arrivent en temps réel ; chaque jour, un rattrapage récupère celles qu'un incident aurait fait manquer." },
  { tache: "Synthèse du mois", detail: "Le 1er du mois, la synthèse du mois écoulé part par e-mail aux dirigeants." },
] as const;

async function etape(bilan: BilanTaches, tache: string, f: () => Promise<{ resultat: string; erreurs?: string[] }>) {
  try {
    const r = await f();
    bilan.lignes.push({ tache, resultat: r.resultat, erreurs: r.erreurs ?? [] });
  } catch (e) {
    bilan.lignes.push({ tache, resultat: "Erreur", erreurs: [e instanceof Error ? e.message : "Erreur inconnue"] });
  }
}

/** Tâches quotidiennes, à lancer une fois par jour (cron de l'hébergeur ou bouton dans les paramètres). Chaque tâche est indépendante. */
export async function tachesQuotidiennes(userId: number | null = null): Promise<BilanTaches> {
  const bilan: BilanTaches = { date: new Date().toISOString(), lignes: [] };

  await etape(bilan, "Relances fournisseurs", async () => {
    const ids = await db.execute<{ id: number }>(sql`
      select id from commandes_achat where statut in ('envoyee', 'partielle') and nb_relances < 3
        and (derniere_relance is null or derniere_relance < now() - interval '3 days')
        and ((confirmee_le is null and coalesce(envoyee_le, date) < now() - interval '3 days') or date_prevue < current_date)`);
    const erreurs: string[] = []; let ok = 0;
    for (const { id } of ids) { const r = await relancer(id, userId, "Le service achats"); if (r.ok) ok++; else if (r.error) erreurs.push(r.error); }
    return { resultat: `${ok} relance(s)`, erreurs };
  });

  await etape(bilan, "Devis expirés", async () => {
    const r = await db.execute(sql`update devis set statut = 'expire' where statut = 'envoye' and date + make_interval(days => validite_jours) < now() returning id`);
    return { resultat: `${r.length} devis expiré(s)` };
  });

  await etape(bilan, "Réassorts automatiques", async () => {
    const dus = await db.select().from(schema.reassorts).where(and(eq(schema.reassorts.actif, true), eq(schema.reassorts.automatique, true), sql`${schema.reassorts.prochaineDate} <= current_date`));
    const erreurs: string[] = []; const faits: string[] = [];
    for (const r of dus) {
      try { faits.push((await genererReassortTx(r.id, userId)).numero); } catch (e) { erreurs.push(`Réassort ${r.id} : ${e instanceof Error ? e.message : "erreur"}`); }
    }
    return { resultat: faits.length ? `${faits.length} commande(s) : ${faits.join(", ")}` : "Aucun réassort dû", erreurs };
  });

  await etape(bilan, "Relances des factures clients", async () => {
    const ids = await db.execute<{ id: number }>(sql`
      select v.id from ventes v join clients c on c.id = v.client_id
      where v.statut = 'a_payer' and v.numero_facture is not null and v.echeance < current_date and v.nb_relances < 3 and c.email is not null
        and (v.derniere_relance is null or v.derniere_relance < now() - interval '7 days')`);
    const erreurs: string[] = []; let ok = 0;
    for (const { id } of ids) { const r = await relancerFactureClient(id, userId, "Le service comptabilité"); if (r.ok) ok++; else if (r.error) erreurs.push(r.error); }
    return { resultat: `${ok} relance(s)`, erreurs };
  });

  await etape(bilan, "Rattrapage Shopify", async () => {
    if (!shopifyConfigure()) return { resultat: "Shopify non connecté" };
    const r = await rattrapageShopify(userId);
    return { resultat: `${r.creees} nouvelle(s) vente(s) sur ${r.lues} commande(s) lue(s)`, erreurs: [...r.erreurs, ...(r.skusInconnus.length ? [`SKU inconnus : ${r.skusInconnus.join(", ")}`] : [])] };
  });

  await etape(bilan, "Synthèse du mois", async () => {
    const d = new Date();
    const prec = new Date(d.getFullYear(), d.getMonth() - 1, 1);
    const mois = `${prec.getFullYear()}-${String(prec.getMonth() + 1).padStart(2, "0")}`;
    if (d.getDate() !== 1 || (await lireReglage<string | null>("synthese.dernier_mois", null)) === mois) return { resultat: "Prévue le 1er du mois" };
    const n = await envoyerSynthese(mois);
    await ecrireReglage("synthese.dernier_mois", mois);
    return { resultat: `Envoyée à ${n} dirigeant(s)` };
  });

  const erreurs = bilan.lignes.flatMap((l) => l.erreurs);
  await ecrireReglage("taches.dernier_bilan", bilan);
  await journaliserSync({ source: "automatismes", operation: "tâches quotidiennes", statut: erreurs.length ? "partiel" : "ok", resume: bilan.lignes.map((l) => `${l.tache} : ${l.resultat}`).join(" · "), details: bilan, userId });
  return bilan;
}

export async function envoyerSynthese(mois: string) {
  const s = await syntheseMois(mois);
  const base = process.env.APP_URL ?? "";
  const texte = syntheseTexte(s, `${base}/pilotage/synthese?mois=${mois}`);
  const dirigeants = await db.select().from(schema.users).where(and(eq(schema.users.role, "dirigeant"), eq(schema.users.actif, true)));
  for (const u of dirigeants) await envoyerEmail({ a: u.email, objet: `Maison Gamalion · synthèse ${mois}`, texte });
  return dirigeants.length;
}
