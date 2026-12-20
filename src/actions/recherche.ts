"use server";

import { sql } from "drizzle-orm";
import { db } from "@/db";
import { getCurrentUser } from "@/lib/session";
import { can, voitTousLesLieux } from "@/lib/permissions";

export type Resultat = { type: string; titre: string; detail?: string; href: string };

/** Recherche globale (Ctrl+K) : articles, clients, partenaires, ventes, factures, devis, fournisseurs, commandes, lots. */
export async function rechercher(q: string): Promise<Resultat[]> {
  const user = await getCurrentUser();
  if (!user) return [];
  const t = q.trim();
  if (t.length < 2 || t.length > 100) return [];
  // Ventes : seulement celles des lieux de la personne (responsable, conseiller)
  const lieux = voitTousLesLieux(user.role) ? null : user.lieuIds.length ? user.lieuIds : [0];
  const m = `%${t.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
  const res: Resultat[] = [];
  const tasks: Promise<void>[] = [];
  if (can(user.role, "catalogue_voir")) tasks.push(db.execute<{ id: number; nom: string; format: string; sku: string }>(sql`
    select p.id, p.nom, v.format, v.sku from variantes v join produits p on p.id = v.produit_id
    where v.actif and (p.nom ilike ${m} or v.sku ilike ${m} or v.ean = ${t}) order by p.nom limit 6`).then((r) => {
    for (const x of r) res.push({ type: "Article", titre: `${x.nom} · ${x.format}`, detail: x.sku, href: `/catalogue/${x.id}` });
  }));
  if (can(user.role, "clients") || can(user.role, "developpement")) tasks.push(db.execute<{ id: number; nom: string; type: string; ville: string | null }>(sql`
    select id, nom, type, ville from clients where nom ilike ${m} or email ilike ${m} or telephone ilike ${m} order by (type = 'particulier'), nom limit 6`).then((r) => {
    for (const x of r) {
      const pro = x.type !== "particulier";
      if (pro && can(user.role, "developpement")) res.push({ type: x.type === "hotel" ? "Hôtel" : x.type === "revendeur" ? "Revendeur" : "Entreprise", titre: x.nom, detail: x.ville ?? undefined, href: `/partenaires/${x.id}` });
      else if (can(user.role, "clients")) res.push({ type: "Client", titre: x.nom, detail: x.ville ?? undefined, href: `/clients/${x.id}` });
    }
  }));
  if (can(user.role, "ventes_voir")) tasks.push(db.execute<{ id: number; numero: string; numero_facture: string | null; total_ttc: number }>(sql`
    select id, numero, numero_facture, total_ttc from ventes where (numero ilike ${m} or numero_facture ilike ${m} or numero_avoir ilike ${m} or ref_externe ilike ${m})
      and (${lieux === null} or lieu_id in ${lieux === null ? sql`(0)` : sql`(${sql.join(lieux.map((l) => sql`${l}`), sql`, `)})`}) order by date desc limit 5`).then((r) => {
    for (const x of r) res.push({ type: x.numero_facture ? "Facture" : "Vente", titre: x.numero_facture ? `${x.numero_facture} · ${x.numero}` : x.numero, detail: `${(x.total_ttc / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" })}`, href: `/ventes/${x.id}` });
  }));
  if (can(user.role, "b2b")) tasks.push(db.execute<{ id: number; numero: string; objet: string | null }>(sql`
    select id, numero, objet from devis where numero ilike ${m} or objet ilike ${m} order by date desc limit 4`).then((r) => {
    for (const x of r) res.push({ type: "Devis", titre: x.numero, detail: x.objet ?? undefined, href: `/hotels/devis/${x.id}` });
  }));
  if (can(user.role, "fournisseurs")) tasks.push(db.execute<{ id: number; nom: string; categorie: string }>(sql`
    select id, nom, categorie from fournisseurs where nom ilike ${m} or categorie ilike ${m} limit 4`).then((r) => {
    for (const x of r) res.push({ type: "Fournisseur", titre: x.nom, detail: x.categorie, href: `/fournisseurs/${x.id}` });
  }));
  if (can(user.role, "achats")) tasks.push(db.execute<{ id: number; numero: string; fournisseur: string }>(sql`
    select c.id, c.numero, f.nom fournisseur from commandes_achat c join fournisseurs f on f.id = c.fournisseur_id where c.numero ilike ${m} order by c.date desc limit 4`).then((r) => {
    for (const x of r) res.push({ type: "Commande fournisseur", titre: x.numero, detail: x.fournisseur, href: `/achats/${x.id}` });
  }));
  if (can(user.role, "production")) tasks.push(db.execute<{ id: number; numero: string }>(sql`select id, numero from lots where numero ilike ${m} order by id desc limit 4`).then((r) => {
    for (const x of r) res.push({ type: "Lot", titre: x.numero, href: `/production/lots/${x.id}` });
  }));
  await Promise.all(tasks);
  return res;
}
