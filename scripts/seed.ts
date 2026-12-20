/**
 * Données de démonstration Maison Gamalion.
 * Le catalogue et les prix viennent du site maisongamalion.fr (décembre 2026).
 * Les ventes, stocks, fournisseurs et coûts de revient sont SIMULÉS pour la démonstration.
 *
 * Usage : npm run db:seed     (vide puis remplit la base avec la démonstration complète)
 *         npm run db:vierge    (vide la base et ne garde que le nécessaire pour démarrer : sociétés, lieux,
 *                               comptes d'accès et catalogue du site, sans stock, vente, client, fournisseur ni coût)
 */
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { PDFDocument, StandardFonts } from "pdf-lib";
import * as schema from "../src/db/schema";
import { motDePasseProvisoire } from "../src/lib/mots-de-passe";

const client = postgres(process.env.DATABASE_URL!, { max: 1 });
const db = drizzle(client, { schema });

// Générateur pseudo-aléatoire déterministe pour des données reproductibles
let graine = 20261214;
const rnd = () => ((graine = (graine * 1664525 + 1013904223) % 4294967296) / 4294967296);
const choix = <T,>(t: T[]) => t[Math.floor(rnd() * t.length)];
const pondere = <T,>(t: [T, number][]) => {
  const total = t.reduce((s, [, p]) => s + p, 0);
  let r = rnd() * total;
  for (const [v, p] of t) if ((r -= p) <= 0) return v;
  return t[t.length - 1][0];
};

const VIERGE = process.argv.includes("--vierge");
/**
 * Installation réelle (--production) : base vierge, un seul compte dirigeant avec un mot de passe provisoire
 * aléatoire (ou ADMIN_PASSWORD), à changer à la première connexion. Aucun compte de démonstration.
 */
const PRODUCTION = process.argv.includes("--production");
const TVA = 0.2;
const ht = (ttc: number) => Math.round(ttc / (1 + TVA));

async function main() {
  console.log("Nettoyage…");
  await db.execute(sql`truncate table activites_partenaires, sellout_revendeurs, reassorts, devis_lignes, devis, evenements, documents_fournisseurs, echanges_fournisseurs, reglages, synchronisations, clotures, lots, recettes, mouvements_composants, stocks_composants, composants, journal, commande_achat_lignes, commandes_achat, fournisseurs, vente_lignes, ventes, clients,
    transfert_lignes, transferts, mouvements, stocks, nomenclatures, variantes, produits, gammes, user_lieux, users, lieux, societes restart identity cascade`);

  // ---------- Sociétés et lieux ----------
  const [paris, parfums] = await db.insert(schema.societes).values([
    { nom: "Gamalion Paris", siren: "940777162", adresse: "23 rue du Capitaine Dreyfus, 93100 Montreuil" },
    { nom: "Parfums Maison Gamalion", siren: "979616661", adresse: "13 rue Léopold Survage, 94000 Créteil" },
  ]).returning();

  const lieuxRows = await db.insert(schema.lieux).values([
    { nom: "Boutique Montreuil", type: "boutique", societeId: paris.id, adresse: "23 rue du Capitaine Dreyfus", ville: "Montreuil", zone: "Île-de-France" },
    { nom: "Atelier et réserve", type: "atelier", societeId: parfums.id, adresse: "13 rue Léopold Survage", ville: "Créteil", zone: "Île-de-France" },
    { nom: "E-shop", type: "eshop", societeId: parfums.id, ville: "En ligne", zone: "France entière (en ligne)" },
    ...(VIERGE ? [] : [{ nom: "Dépôt revendeur (exemple)", type: "depot_revendeur" as const, societeId: parfums.id, ville: "Paris", zone: "Île-de-France" }]),
  ]).returning();
  const [boutique, atelier, eshop, depot] = lieuxRows;

  // ---------- Équipe (comptes de démonstration) ----------
  if (PRODUCTION) {
    const email = (process.env.ADMIN_EMAIL || "direction@gamalion.fr").trim().toLowerCase();
    const mdp = process.env.ADMIN_PASSWORD || motDePasseProvisoire();
    await db.insert(schema.users).values({ nom: "Direction", email, passwordHash: await bcrypt.hash(mdp, 10), role: "dirigeant", doitChangerMdp: true });
    console.log("──────────────────────────────────────────────────────────");
    console.log(` Premier compte : ${email}`);
    console.log(` Mot de passe provisoire : ${process.env.ADMIN_PASSWORD ? "(celui de ADMIN_PASSWORD)" : mdp}`);
    console.log(" À changer à la première connexion. Créez ensuite l'équipe dans Paramètres.");
    console.log("──────────────────────────────────────────────────────────");
  }
  const hash = await bcrypt.hash("Gamalion2026!", 10);
  const usersRows = PRODUCTION ? [] : await db.insert(schema.users).values([
    { nom: "Direction Gamalion", email: "direction@gamalion.fr", passwordHash: hash, role: "dirigeant" },
    { nom: "Responsable Montreuil", email: "montreuil@gamalion.fr", passwordHash: hash, role: "responsable" },
    { nom: "Conseiller Montreuil", email: "conseil@gamalion.fr", passwordHash: hash, role: "conseiller" },
    { nom: "Logistique", email: "logistique@gamalion.fr", passwordHash: hash, role: "logistique" },
    { nom: "Cabinet comptable", email: "compta@gamalion.fr", passwordHash: hash, role: "comptable" },
  ]).returning();
  const [direction, responsable, conseiller] = usersRows;
  if (PRODUCTION && !VIERGE) throw new Error("--production s'utilise avec --vierge.");
  if (!PRODUCTION) {
    await db.insert(schema.userLieux).values([
      { userId: responsable.id, lieuId: boutique.id },
      { userId: conseiller.id, lieuId: boutique.id },
    ]);
  }

  // ---------- Catalogue (source : maisongamalion.fr) ----------
  const [promesse, yelimane, coffrets, maison] = await db.insert(schema.gammes).values([
    { nom: "La Promesse du Lion", description: "Six extraits de parfum composés par Emna Doghri.", ordre: 1 },
    { nom: "Yélimané", description: "Collection inspirée des matières et rituels d'Afrique de l'Ouest.", ordre: 2 },
    { nom: "Coffrets", description: "Coffrets découverte et coffrets à composer.", ordre: 3 },
    { nom: "Maison et voiture", description: "Sprays d'intérieur, bâtonnets, diffuseurs et recharges.", ordre: 4 },
  ]).returning();

  type V = { format: string; ml?: number; prix: number; cout: number; seuil: number; revendeur?: number };
  const parfumsDef: { nom: string; gamme: number; nez: string; tete?: string; coeur?: string; fond?: string; desc: string; v: V[]; code: string; poids: number }[] = [];
  const promesseFormats = (): V[] => [
    { format: "100 ml", ml: 100, prix: 19000, cout: 3400, seuil: 4, revendeur: 9500 },
    { format: "50 ml", ml: 50, prix: 12000, cout: 2300, seuil: 4, revendeur: 6000 },
    { format: "15 ml", ml: 15, prix: 4900, cout: 950, seuil: 6, revendeur: 2450 },
    { format: "2 ml", ml: 2, prix: 600, cout: 140, seuil: 40 },
  ];
  const yelFormats = (p100: number, p15: number): V[] => [
    { format: "100 ml", ml: 100, prix: p100, cout: Math.round(p100 * 0.19), seuil: 3, revendeur: Math.round(p100 / 2) },
    { format: "15 ml", ml: 15, prix: p15, cout: Math.round(p15 * 0.2), seuil: 6, revendeur: Math.round(p15 / 2) },
    { format: "2 ml", ml: 2, prix: 800, cout: 160, seuil: 40 },
  ];
  for (const [nom, code, desc, poids] of [
    ["Sublime Saison", "SUB", "Un verger en plein épanouissement, du matin au soir.", 1.0],
    ["L'Heure Dorée", "HDO", "La lumière chaude d'une fin de journée ensoleillée.", 1.3],
    ["Jardin Secret", "JAR", "Un jardin caché où fruits et fleurs s'entrelacent.", 1.0],
    ["Noble Caractère", "NOB", "Boisé et épicé, une élégance intemporelle.", 1.2],
    ["Palmier Royal", "PAL", "Boisé, fruité et épicé, inspiré des palmeraies du Golfe.", 1.1],
    ["Éclat de Rubis", "RUB", "Une énergie éclatante et un sillage lumineux.", 0.9],
  ] as const) {
    parfumsDef.push({ nom, code, gamme: promesse.id, nez: "Emna Doghri", desc, v: promesseFormats(), poids });
  }
  parfumsDef.push(
    { nom: "Tombouctou", code: "TOM", gamme: yelimane.id, nez: "Chris Maurice", fond: "Encens thiouraye", desc: "Autour du thiouraye, l'encens ancestral, en hommage à Mansa Moussa.", v: yelFormats(27000, 6900), poids: 1.2 },
    { nom: "Bissap Niogomera", code: "BIS", gamme: yelimane.id, nez: "Chris Maurice", coeur: "Hibiscus rouge", desc: "L'hibiscus rouge du bissap, vif puis enveloppant.", v: yelFormats(25000, 5900), poids: 1.0 },
    { nom: "Gingembre Nianiela", code: "GIN", gamme: yelimane.id, nez: "Emna Doghri", tete: "Gingembre", desc: "Un hommage au village maternel du fondateur.", v: yelFormats(25000, 5900), poids: 0.9 },
  );

  type Ref = { id: number; prix: number; cout: number; poids: number; ml?: number; nom: string; revendeur?: number };
  const vendables: Ref[] = [];
  const echantillons2ml: Ref[] = [];
  const parSku = new Map<string, Ref>();

  for (const p of parfumsDef) {
    const [prod] = await db.insert(schema.produits).values({
      gammeId: p.gamme, nom: p.nom, type: "parfum", nez: p.nez, notesTete: p.tete, notesCoeur: p.coeur, notesFond: p.fond, description: p.desc,
    }).returning();
    for (const v of p.v) {
      const sku = `GAM-${p.code}-${v.ml}`;
      const [row] = await db.insert(schema.variantes).values({
        produitId: prod.id, format: v.format, contenanceMl: v.ml, sku, prixTtc: v.prix, prixRevendeurHt: v.revendeur, coutRevient: VIERGE ? 0 : v.cout, seuilAlerte: VIERGE ? 0 : v.seuil,
      }).returning();
      const ref = { id: row.id, prix: v.prix, cout: v.cout, ml: v.ml, nom: `${p.nom} ${v.format}`, revendeur: v.revendeur,
        poids: p.poids * (v.ml === 100 ? 1 : v.ml === 50 ? 0.7 : v.ml === 15 ? 1.1 : 0.5) };
      parSku.set(sku, ref);
      if (v.ml === 2) echantillons2ml.push(ref); else vendables.push(ref);
    }
  }

  const autres: { nom: string; type: "coffret" | "maison" | "voiture"; gamme: number; sku: string; format: string; prix: number; cout: number; seuil: number; poids: number; ml?: number; desc?: string }[] = [
    { nom: "Coffret découverte La Promesse du Lion", type: "coffret", gamme: coffrets.id, sku: "GAM-COF-PDL", format: "6 x 2 ml", prix: 2990, cout: 1100, seuil: 5, poids: 0.8 },
    { nom: "Coffret découverte Yélimané", type: "coffret", gamme: coffrets.id, sku: "GAM-COF-YEL", format: "3 x 2 ml", prix: 3990, cout: 900, seuil: 5, poids: 0.6 },
    { nom: "Coffret spray", type: "coffret", gamme: coffrets.id, sku: "GAM-COF-SPR", format: "Coffret", prix: 2990, cout: 900, seuil: 4, poids: 0.3 },
    { nom: "Coffret à composer La Promesse du Lion", type: "coffret", gamme: coffrets.id, sku: "GAM-CAC-PDL", format: "3 x 15 ml", prix: 12000, cout: 3200, seuil: 0, poids: 0.3, desc: "Composé à la demande : sort 3 flacons de 15 ml du stock." },
    ...["Vanille Ambre", "Musc Jasmin", "Pomme Orange", "Coco Violette", "Framboise Bergamote", "Anis Musc", "Cassis Patchouli"].map((n, i) => ({
      nom: `Spray d'intérieur ${n}`, type: "maison" as const, gamme: maison.id, sku: `GAM-SPR-${String(i + 1).padStart(2, "0")}`, format: "Spray", prix: 990, cout: 250, seuil: 10, poids: 0.35,
    })),
    { nom: "Bâtonnets parfumés", type: "maison", gamme: maison.id, sku: "GAM-BAT-01", format: "Coffret", prix: 4490, cout: 1100, seuil: 4, poids: 0.3 },
    ...["Noir", "Gris", "Or"].map((c) => ({ nom: `Diffuseur voiture et maison ${c}`, type: "voiture" as const, gamme: maison.id, sku: `GAM-DIF-${c.toUpperCase()}`, format: "Diffuseur", prix: 8900, cout: 2600, seuil: 3, poids: 0.15 })),
    ...["Musc Jasmin", "Vanille Ambre", "Coco Violette"].flatMap((n, i) => [
      { nom: `Recharge ${n}`, type: "voiture" as const, gamme: maison.id, sku: `GAM-REC-${i + 1}-120`, format: "120 ml", ml: 120, prix: 3990, cout: 900, seuil: 4, poids: 0.15 },
      { nom: `Recharge ${n}`, type: "voiture" as const, gamme: maison.id, sku: `GAM-REC-${i + 1}-15`, format: "15 ml", ml: 15, prix: 1200, cout: 300, seuil: 6, poids: 0.2 },
    ]),
  ];
  const produitsCache = new Map<string, number>();
  for (const a of autres) {
    let prodId = produitsCache.get(a.nom);
    if (!prodId) {
      const [prod] = await db.insert(schema.produits).values({ gammeId: a.gamme, nom: a.nom, type: a.type, description: a.desc }).returning();
      prodId = prod.id;
      produitsCache.set(a.nom, prodId);
    }
    const [row] = await db.insert(schema.variantes).values({
      produitId: prodId, format: a.format, contenanceMl: a.ml, sku: a.sku, prixTtc: a.prix, coutRevient: VIERGE ? 0 : a.cout, seuilAlerte: VIERGE ? 0 : a.seuil, prixRevendeurHt: Math.round(a.prix / 2.4),
      // Diffuseurs, recharges et bâtonnets : achetés finis et revendus ; parfums et coffrets : fabriqués par la Maison
      provenance: a.type === "voiture" || a.sku === "GAM-BAT-01" ? "negoce" : "fabrication",
      couvertureCibleJours: a.type === "voiture" ? 45 : 60,
    }).returning();
    const ref = { id: row.id, prix: a.prix, cout: a.cout, poids: a.poids, nom: `${a.nom} ${a.format}` };
    parSku.set(a.sku, ref);
    vendables.push(ref);
  }

  // Nomenclature : le coffret à composer consomme 3 flacons de 15 ml (L'Heure Dorée, Noble Caractère, Palmier Royal par défaut)
  const cac = parSku.get("GAM-CAC-PDL")!;
  await db.insert(schema.nomenclatures).values(
    ["GAM-HDO-15", "GAM-NOB-15", "GAM-PAL-15"].map((s) => ({ kitVarianteId: cac.id, composantVarianteId: parSku.get(s)!.id, quantite: 1 })),
  );
  const nomencl = new Map<number, number[]>([[cac.id, ["GAM-HDO-15", "GAM-NOB-15", "GAM-PAL-15"].map((s) => parSku.get(s)!.id)]]);
  if (VIERGE) {
    // Démarrage à zéro : aucune donnée chiffrée, tout se saisit ou s'importe depuis l'outil
    await db.insert(schema.reglages).values({ cle: "donnees.mode", valeur: "vierge" });
    console.log(PRODUCTION ? "Base prête, sans aucune donnée chiffrée." : "Base prête, sans aucune donnée chiffrée. Connexion : direction@gamalion.fr / Gamalion2026!");
    await client.end();
    return;
  }
  const echantillonDe = new Map<number, number>();
  for (const p of parfumsDef) for (const ml of [100, 50, 15]) {
    const v = parSku.get(`GAM-${p.code}-${ml}`);
    const e = parSku.get(`GAM-${p.code}-2`);
    if (v && e) echantillonDe.set(v.id, e.id);
  }

  // ---------- Clients ----------
  const prenoms = ["Awa", "Moussa", "Claire", "Yanis", "Fatou", "Julien", "Inès", "Karim", "Sophie", "Ibrahima", "Léa", "Omar", "Camille", "Aminata", "Thomas", "Nadia", "Hugo", "Salimata", "Lucas", "Mariam"];
  const noms = ["Diallo", "Martin", "Traoré", "Bernard", "Keita", "Dubois", "Coulibaly", "Laurent", "Camara", "Moreau", "Sissoko", "Lefèvre", "Konaté", "Girard", "Touré"];
  const villes = ["Montreuil", "Paris 11e", "Vincennes", "Bagnolet", "Paris 20e", "Romainville", "Créteil", "Saint-Mandé", "Lyon", "Marseille", "Bordeaux", "Lille"];
  const clientsRows = await db.insert(schema.clients).values(
    Array.from({ length: 180 }, (_, i) => {
      const prenom = choix(prenoms), nom = choix(noms);
      return { nom: `${prenom} ${nom}`, email: `client${i + 1}@exemple.fr`, ville: choix(villes), consentementMarketing: rnd() < 0.55 };
    }),
  ).returning();
  const revendeursRows = await db.insert(schema.clients).values([
    { nom: "Concept-store partenaire (exemple)", email: "contact@revendeur-exemple.fr", ville: "Paris", estRevendeur: true, type: "revendeur", pays: "France", pipelineStatut: "actif", dateSignature: "2025-04-15", origine: "Prospection", contact: "Responsable achats" },
    { nom: "Parfumerie de niche partenaire (exemple)", email: "achat@niche-exemple.fr", ville: "Lyon", estRevendeur: true, type: "revendeur", pays: "France", pipelineStatut: "actif", dateSignature: "2025-09-02", origine: "Recommandation", contact: "Gérante" },
  ]).returning();

  // ---------- Hôtels et partenaires professionnels (exemples) ----------
  const auj = new Date();
  const ilYa = (jours: number) => new Date(auj.getTime() - jours * 864e5).toISOString().slice(0, 10);
  const hotelsRows = await db.insert(schema.clients).values([
    { nom: "Hôtel particulier Le Marais (exemple)", type: "hotel", email: "direction@hotel-marais-exemple.fr", contact: "Directrice d'exploitation", ville: "Paris 3e", pays: "France", pipelineStatut: "actif", dateSignature: "2025-06-10", origine: "Recommandation", notesB2b: "32 chambres. Diffuseurs dans le hall et les suites, recharges Musc Jasmin chaque mois." },
    { nom: "Boutique-hôtel Montmartre (exemple)", type: "hotel", email: "contact@hotel-montmartre-exemple.fr", contact: "Gouvernante générale", ville: "Paris 18e", pays: "France", pipelineStatut: "actif", dateSignature: "2025-11-20", origine: "Salon ou événement", notesB2b: "Coffrets découverte en chambre pour les suites." },
    { nom: "Hôtel spa bord de Marne (exemple)", type: "hotel", email: "achats@spa-marne-exemple.fr", contact: "Responsable spa", ville: "Nogent-sur-Marne", pays: "France", pipelineStatut: "actif", dateSignature: "2026-03-05", origine: "Prospection" },
    { nom: "Palace Côte d'Azur (exemple)", type: "hotel", email: "achats@palace-exemple.fr", contact: "Directeur des achats", ville: "Nice", pays: "France", pipelineStatut: "negociation", origine: "Salon ou événement" },
    { nom: "Hôtel boutique Bruxelles (exemple)", type: "hotel", email: "info@hotel-bruxelles-exemple.be", ville: "Bruxelles", pays: "Belgique", pipelineStatut: "qualifie", origine: "Site internet" },
    { nom: "Résidence hôtelière Dakar (exemple)", type: "hotel", ville: "Dakar", pays: "Sénégal", pipelineStatut: "contacte", origine: "Recommandation", notesB2b: "Piste à l'international : pas de contact e-mail pour l'instant." },
    { nom: "Concept-store Genève (exemple)", type: "revendeur", email: "hello@geneve-exemple.ch", ville: "Genève", pays: "Suisse", pipelineStatut: "prospect", origine: "Réseaux sociaux" },
    { nom: "Agence événementielle (exemple)", type: "entreprise", email: "projets@agence-exemple.fr", contact: "Cheffe de projet", ville: "Paris", pays: "France", pipelineStatut: "perdu", origine: "Prospection", notesB2b: "Budget cadeaux trop serré cette année, à recontacter en septembre." },
  ]).returning();
  const hotelsActifs = hotelsRows.slice(0, 3);

  // ---------- Salons et événements (exemples) ----------
  const salonDate = new Date(auj.getFullYear() - 1, 11, 6);
  const isoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const evenementsRows = await db.insert(schema.evenements).values([
    { nom: "Marché de Noël des créateurs (exemple)", type: "Salon grand public", ville: "Paris", pays: "France", dateDebut: isoDate(salonDate), dateFin: isoDate(new Date(salonDate.getTime() + 864e5)), statut: "termine", budget: 120000, coutReel: 138000, objectifContacts: 40 },
    { nom: "Salon de l'hôtellerie et du bien-être (exemple)", type: "Salon professionnel", ville: "Paris", pays: "France", dateDebut: ilYa(400), dateFin: ilYa(397), statut: "termine", budget: 350000, coutReel: 320000, objectifContacts: 25 },
    { nom: "Masterclass olfactive à la boutique", type: "Masterclass olfactive", ville: "Montreuil", pays: "France", dateDebut: ilYa(45), statut: "termine", budget: 30000, coutReel: 26000, objectifContacts: 15 },
    { nom: "Salon professionnel hôtellerie de luxe (exemple)", type: "Salon professionnel", ville: "Cannes", pays: "France", dateDebut: ilYa(-40), dateFin: ilYa(-38), statut: "envisage", budget: 450000, objectifContacts: 30, notes: "Stand partagé à confirmer." },
    { nom: "Pop-up Saint-Valentin", type: "Pop-up", ville: "Paris", pays: "France", dateDebut: ilYa(-55), dateFin: ilYa(-52), statut: "confirme", budget: 80000, objectifContacts: 50 },
  ]).returning();
  // Contacts pris sur les salons passés : une partie des clients et des partenaires
  await db.update(schema.clients).set({ evenementId: evenementsRows[1].id, origine: "Salon ou événement" }).where(sql`id in (${sql.join([hotelsRows[1].id, hotelsRows[3].id].map((i) => sql`${i}`), sql`, `)})`);
  for (const [ev, nb] of [[evenementsRows[0], 28], [evenementsRows[2], 11]] as const) {
    const ids = Array.from({ length: nb }, () => choix(clientsRows).id);
    await db.update(schema.clients).set({ evenementId: ev.id, origine: "Salon ou événement" }).where(sql`id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)}) and evenement_id is null`);
  }
  // Le dépôt d'exemple est tenu par le premier revendeur (dépôt-vente)
  await db.update(schema.lieux).set({ clientId: revendeursRows[0].id }).where(eq(schema.lieux.id, depot.id));

  // ---------- Fournisseurs (exemples génériques) ----------
  const fournisseursRows = await db.insert(schema.fournisseurs).values([
    { nom: "Laboratoire de composition (exemple)", categorie: "Jus et concentrés", ville: "Grasse", delaiJours: 30, conditionsPaiement: "30 jours fin de mois", contact: "Service client", email: "commandes@labo-exemple.fr" },
    { nom: "Verrerie flacons recyclés (exemple)", categorie: "Flacons", ville: "Normandie", delaiJours: 45, conditionsPaiement: "50 % à la commande", email: "ventes@verrerie-exemple.fr" },
    { nom: "Bouchons bois naturel (exemple)", categorie: "Bouchons", ville: "Jura", delaiJours: 35, conditionsPaiement: "30 jours", email: "contact@bouchons-exemple.fr" },
    { nom: "Cartonnage étuis certifiés (exemple)", categorie: "Étuis et coffrets", ville: "Île-de-France", delaiJours: 21, conditionsPaiement: "30 jours", email: "devis@etuis-exemple.fr" },
    { nom: "Conditionneur sous-traitant (exemple)", categorie: "Conditionnement", ville: "Grasse", delaiJours: 15, conditionsPaiement: "À réception", email: "prod@conditionnement-exemple.fr" },
    { nom: "Transporteur (exemple)", categorie: "Logistique", ville: "Île-de-France", delaiJours: 2, conditionsPaiement: "Prélèvement mensuel" },
    { nom: "Grossiste diffuseurs et parfums d'ambiance (exemple)", categorie: "Produits finis (négoce)", ville: "Lyon", delaiJours: 10, conditionsPaiement: "30 jours", email: "commandes@ambiance-exemple.fr" },
  ]).returning();
  // Diffuseurs, recharges et bâtonnets : achetés finis chez le grossiste
  await db.execute(sql`update variantes set fournisseur_id = ${fournisseursRows[6].id} where provenance = 'negoce'`);

  // ---------- Ventes simulées depuis l'ouverture ----------
  console.log("Simulation des ventes…");
  const fin = new Date();
  // Début d'activité de la boutique : février 2025 (création de Gamalion Paris)
  const debut = new Date(2025, 1, 7);
  type LigneSim = { ref: Ref; q: number; prix: number };
  type VenteSim = { date: Date; canal: "boutique" | "eshop" | "revendeur" | "salon" | "hotel"; lieuId: number; clientId: number | null; lignes: LigneSim[]; paiement: string; statut: "payee" | "a_payer" };
  const ventesSim: VenteSim[] = [];
  const poidsVendables = vendables.map((v) => [v, v.poids] as [Ref, number]);
  const saison = (m: number) => [0.8, 1.15, 0.85, 0.9, 1.0, 1.05, 0.85, 0.7, 0.9, 1.0, 1.25, 1.9][m];

  for (let d = new Date(debut); d <= fin; d.setDate(d.getDate() + 1)) {
    const jour = d.getDay();
    const anciennete = (d.getTime() - debut.getTime()) / (fin.getTime() - debut.getTime());
    const croissance = 0.75 + 0.6 * anciennete;
    const s = saison(d.getMonth()) * croissance;
    const ouvert = jour >= 2 && jour <= 6;
    const nbBoutique = ouvert ? Math.round((jour === 6 ? 5 : 3) * s * (0.6 + rnd() * 0.8)) : 0;
    const nbEshop = Math.round(1.6 * s * (0.4 + rnd() * 1.2));
    const add = (canal: VenteSim["canal"], lieuId: number, heureMin: number, heureMax: number) => {
      const nLignes = pondere([[1, 70], [2, 24], [3, 6]] as [number, number][]);
      const lignes: LigneSim[] = [];
      for (let i = 0; i < nLignes; i++) {
        const ref = pondere(poidsVendables);
        if (lignes.some((l) => l.ref.id === ref.id)) continue;
        lignes.push({ ref, q: rnd() < 0.08 ? 2 : 1, prix: ref.prix });
      }
      const date = new Date(d);
      date.setHours(heureMin + Math.floor(rnd() * (heureMax - heureMin)), Math.floor(rnd() * 60));
      if (date > fin) return;
      ventesSim.push({
        date, canal, lieuId, lignes, statut: "payee",
        clientId: rnd() < (canal === "eshop" ? 1 : 0.45) ? choix(clientsRows).id : null,
        paiement: canal === "eshop" ? "Shopify Payments" : pondere([["Carte bancaire", 82], ["Espèces", 10], ["Virement", 8]] as [string, number][]),
      });
    };
    for (let i = 0; i < nbBoutique; i++) add("boutique", boutique.id, 11, 19);
    for (let i = 0; i < nbEshop; i++) add("eshop", eshop.id, 7, 23);
    // Commande revendeur environ deux fois par mois
    if (rnd() < 0.065) {
      const rev = choix(revendeursRows);
      const lignes: LigneSim[] = vendables.filter((v) => v.revendeur && v.nom.match(/100 ml|15 ml|50 ml/)).filter(() => rnd() < 0.35)
        .map((ref) => ({ ref, q: 2 + Math.floor(rnd() * 4), prix: Math.round(ref.revendeur! * (1 + TVA)) }));
      if (lignes.length) {
        const date = new Date(d); date.setHours(10, 0);
        ventesSim.push({ date, canal: "revendeur", lieuId: atelier.id, clientId: rev.id, lignes, paiement: "Virement", statut: anciennete > 0.95 ? "a_payer" : "payee" });
      }
    }
  }
  // Hôtels : première commande de diffuseurs à la signature, puis recharges tous les mois
  const dif = ["GAM-DIF-NOIR", "GAM-DIF-OR"].map((s) => parSku.get(s)!);
  const recharges = ["GAM-REC-1-120", "GAM-REC-2-120"].map((s) => parSku.get(s)!);
  const coffretsDec = parSku.get("GAM-COF-PDL")!;
  const prixPro = (r: Ref) => Math.round(Math.round(r.prix / 2.4) * (1 + TVA));
  [["2025-06-10", 8, 6], ["2025-11-20", 4, 3], ["2026-03-05", 6, 5]].forEach(([sig, nbDif, nbRec], i) => {
    const h = hotelsActifs[i];
    const d0 = new Date(`${sig}T10:00:00`);
    ventesSim.push({ date: d0, canal: "hotel", lieuId: atelier.id, clientId: h.id, paiement: "Virement", statut: "payee",
      lignes: [{ ref: dif[i % 2], q: nbDif as number, prix: prixPro(dif[i % 2]) }, { ref: recharges[i % 2], q: nbDif as number, prix: prixPro(recharges[i % 2]) }] });
    for (let m = new Date(d0.getTime() + 30 * 864e5); m <= fin; m = new Date(m.getTime() + 30 * 864e5)) {
      const lignes: LigneSim[] = [{ ref: recharges[i % 2], q: (nbRec as number) + Math.floor(rnd() * 3), prix: prixPro(recharges[i % 2]) }];
      if (i === 1) lignes.push({ ref: coffretsDec, q: 6 + Math.floor(rnd() * 6), prix: prixPro(coffretsDec) });
      ventesSim.push({ date: new Date(m), canal: "hotel", lieuId: atelier.id, clientId: h.id, paiement: "Virement", statut: "payee", lignes });
    }
  });
  // Salon de décembre dernier
  for (let i = 0; i < 25; i++) {
    const ref = pondere(poidsVendables);
    const date = new Date(salonDate); date.setHours(12 + Math.floor(rnd() * 7));
    ventesSim.push({ date, canal: "salon", lieuId: atelier.id, clientId: null, lignes: [{ ref, q: 1, prix: ref.prix }], paiement: "Carte bancaire", statut: "payee" });
  }
  ventesSim.sort((a, b) => a.date.getTime() - b.date.getTime());

  // Consommation par variante et lieu, pour calculer un stock initial cohérent
  const conso = new Map<string, number>();
  const k = (v: number, l: number) => `${v}:${l}`;
  const consommer = (v: number, l: number, q: number) => conso.set(k(v, l), (conso.get(k(v, l)) ?? 0) + q);
  for (const vs of ventesSim) for (const l of vs.lignes) {
    const comps = nomencl.get(l.ref.id);
    if (comps) comps.forEach((c) => consommer(c, vs.lieuId, l.q)); else consommer(l.ref.id, vs.lieuId, l.q);
    const e = vs.canal === "revendeur" || vs.canal === "hotel" ? undefined : echantillonDe.get(l.ref.id);
    if (e) consommer(e, vs.lieuId, 2 * l.q);
  }

  // Stock initial (inventaire d'ouverture) = consommation + stock final visé
  console.log("Stocks initiaux…");
  const toutesVariantes = await db.select().from(schema.variantes);
  const mouvementsInit: (typeof schema.mouvements.$inferInsert)[] = [];
  const stocksInit = new Map<string, number>();
  const dateOuverture = new Date(debut.getTime() - 86400000);
  for (const v of toutesVariantes) {
    if (nomencl.has(v.id)) continue;
    for (const lieu of [boutique, atelier, eshop, depot]) {
      const c = conso.get(k(v.id, lieu.id)) ?? 0;
      let cible: number;
      if (lieu.id === atelier.id) cible = Math.round(v.seuilAlerte * (2 + rnd() * 4));
      else if (lieu.id === depot.id) cible = v.contenanceMl && v.contenanceMl >= 15 && rnd() < 0.5 ? 1 + Math.floor(rnd() * 3) : 0;
      else cible = rnd() < 0.12 ? Math.floor(rnd() * v.seuilAlerte) : v.seuilAlerte + Math.floor(rnd() * v.seuilAlerte * 2);
      const q = c + cible;
      if (q <= 0) continue;
      stocksInit.set(k(v.id, lieu.id), q);
      mouvementsInit.push({ varianteId: v.id, lieuId: lieu.id, quantite: q, type: "inventaire", reference: "INV-OUVERTURE", motif: "Inventaire d'ouverture", userId: direction.id, date: dateOuverture });
    }
  }
  for (let i = 0; i < mouvementsInit.length; i += 500) await db.insert(schema.mouvements).values(mouvementsInit.slice(i, i + 500));

  // Insertion des ventes et des mouvements
  console.log(`Insertion de ${ventesSim.length} ventes…`);
  const stockFinal = new Map(stocksInit);
  const annees = new Map<number, number>();
  const BATCH = 400;
  for (let b = 0; b < ventesSim.length; b += BATCH) {
    const lot = ventesSim.slice(b, b + BATCH);
    const ventesVals = lot.map((vs) => {
      const a = vs.date.getFullYear();
      const n = (annees.get(a) ?? 0) + 1; annees.set(a, n);
      const totalTtc = vs.lignes.reduce((s, l) => s + l.prix * l.q, 0);
      const coutTotal = vs.lignes.reduce((s, l) => s + l.ref.cout * l.q, 0);
      return {
        numero: `V-${a}-${String(n).padStart(5, "0")}`, date: vs.date, canal: vs.canal, lieuId: vs.lieuId, clientId: vs.clientId,
        userId: vs.canal === "boutique" ? choix([responsable.id, conseiller.id]) : null,
        totalTtc, totalHt: ht(totalTtc), coutTotal, statut: vs.statut, moyenPaiement: vs.paiement,
        source: vs.canal === "eshop" ? "shopify" : vs.canal === "revendeur" || vs.canal === "hotel" ? "manuel" : "caisse",
        notes: vs.canal === "hotel" && vs.lignes.length && vs.lignes[0].ref.nom.startsWith("Recharge") ? "Réassort programmé" : null,
      };
    });
    const inserted = await db.insert(schema.ventes).values(ventesVals).returning({ id: schema.ventes.id, numero: schema.ventes.numero });
    const lignesVals: (typeof schema.venteLignes.$inferInsert)[] = [];
    const mvts: (typeof schema.mouvements.$inferInsert)[] = [];
    lot.forEach((vs, i) => {
      const { id, numero } = inserted[i];
      for (const l of vs.lignes) {
        lignesVals.push({ venteId: id, varianteId: l.ref.id, quantite: l.q, prixUnitaireTtc: l.prix, coutUnitaire: l.ref.cout });
        const comps = nomencl.get(l.ref.id);
        for (const c of comps ?? [l.ref.id]) {
          mvts.push({ varianteId: c, lieuId: vs.lieuId, quantite: -l.q, type: "vente", reference: numero, date: vs.date, motif: comps ? "Composant de coffret" : null });
          stockFinal.set(k(c, vs.lieuId), (stockFinal.get(k(c, vs.lieuId)) ?? 0) - l.q);
        }
        const e = vs.canal === "revendeur" || vs.canal === "hotel" ? undefined : echantillonDe.get(l.ref.id);
        if (e) {
          mvts.push({ varianteId: e, lieuId: vs.lieuId, quantite: -2 * l.q, type: "echantillon", reference: numero, date: vs.date, motif: "2 échantillons offerts par parfum" });
          stockFinal.set(k(e, vs.lieuId), (stockFinal.get(k(e, vs.lieuId)) ?? 0) - 2 * l.q);
        }
      }
    });
    await db.insert(schema.venteLignes).values(lignesVals);
    for (let i = 0; i < mvts.length; i += 1000) await db.insert(schema.mouvements).values(mvts.slice(i, i + 1000));
  }
  const stockRows = [...stockFinal.entries()].map(([key, quantite]) => {
    const [varianteId, lieuId] = key.split(":").map(Number);
    return { varianteId, lieuId, quantite };
  });
  for (let i = 0; i < stockRows.length; i += 500) await db.insert(schema.stocks).values(stockRows.slice(i, i + 500));

  // ---------- Fabrication : composants, recettes, lots ----------
  console.log("Composants et fabrication…");
  const [labo, verrerie, bouchons, etuis, conditionneur] = fournisseursRows;
  type CompDef = { nom: string; categorie: "jus" | "flacon" | "bouchon" | "etui" | "etiquette" | "autre"; unite: string; f: typeof labo; cout: number; seuil: number; stock: number };
  // Coûts en centièmes de centime par unité de base (1 € = 10 000)
  const compDefs: CompDef[] = [];
  const jusDe = new Map<string, string>();
  for (const p of parfumsDef) {
    const nom = `Jus ${p.nom} (extrait prêt à conditionner)`;
    jusDe.set(p.code, nom);
    compDefs.push({ nom, categorie: "jus", unite: "ml", f: labo, cout: p.gamme === yelimane.id ? 3400 : 2600, seuil: 1500, stock: Math.round(2500 + rnd() * 4000) });
  }
  compDefs.push(
    { nom: "Flacon verre recyclé 100 ml", categorie: "flacon", unite: "pièce", f: verrerie, cout: 21000, seuil: 150, stock: 420 },
    { nom: "Flacon verre recyclé 50 ml", categorie: "flacon", unite: "pièce", f: verrerie, cout: 16000, seuil: 100, stock: 260 },
    { nom: "Flacon verre recyclé 15 ml", categorie: "flacon", unite: "pièce", f: verrerie, cout: 9500, seuil: 200, stock: 640 },
    { nom: "Vaporisateur échantillon 2 ml", categorie: "flacon", unite: "pièce", f: verrerie, cout: 3500, seuil: 1000, stock: 2400 },
    { nom: "Bouchon bois naturel 100 ml", categorie: "bouchon", unite: "pièce", f: bouchons, cout: 14000, seuil: 150, stock: 380 },
    { nom: "Bouchon bois naturel 50 ml", categorie: "bouchon", unite: "pièce", f: bouchons, cout: 12000, seuil: 100, stock: 90 },
    { nom: "Bouchon bois naturel 15 ml", categorie: "bouchon", unite: "pièce", f: bouchons, cout: 6000, seuil: 200, stock: 560 },
    { nom: "Étui La Promesse du Lion 100 ml", categorie: "etui", unite: "pièce", f: etuis, cout: 8500, seuil: 120, stock: 310 },
    { nom: "Étui La Promesse du Lion 50 ml", categorie: "etui", unite: "pièce", f: etuis, cout: 7000, seuil: 80, stock: 190 },
    { nom: "Étui 15 ml", categorie: "etui", unite: "pièce", f: etuis, cout: 4000, seuil: 150, stock: 450 },
    { nom: "Étui Yélimané 100 ml", categorie: "etui", unite: "pièce", f: etuis, cout: 11000, seuil: 60, stock: 45 },
    { nom: "Étiquette réglementaire (INCI, lot, allergènes)", categorie: "etiquette", unite: "pièce", f: etuis, cout: 300, seuil: 500, stock: 3200 },
  );
  const compRows = await db.insert(schema.composants).values(compDefs.map((c) => ({
    nom: c.nom, categorie: c.categorie, unite: c.unite, fournisseurId: c.f.id, coutUnitaire: c.cout, seuilAlerte: c.seuil,
  }))).returning();
  const compId = new Map(compRows.map((c) => [c.nom, c.id]));
  const compCout = new Map(compRows.map((c) => [c.id, c.coutUnitaire]));

  // Recettes : 1 unité de produit fini = jus (contenance + 2 % de perte) + flacon + bouchon + étui + étiquette
  const recettesVals: (typeof schema.recettes.$inferInsert)[] = [];
  const recetteDe = new Map<number, { composantId: number; quantite: number }[]>();
  for (const p of parfumsDef) for (const v of p.v) {
    const variante = parSku.get(`GAM-${p.code}-${v.ml}`)!;
    const ml = v.ml!;
    const lignes = [{ nom: jusDe.get(p.code)!, q: Math.ceil(ml * 1.02) }];
    if (ml === 2) lignes.push({ nom: "Vaporisateur échantillon 2 ml", q: 1 });
    else {
      lignes.push({ nom: `Flacon verre recyclé ${ml} ml`, q: 1 }, { nom: `Bouchon bois naturel ${ml} ml`, q: 1 });
      const etui = ml === 15 ? "Étui 15 ml" : p.gamme === yelimane.id ? "Étui Yélimané 100 ml" : `Étui La Promesse du Lion ${ml} ml`;
      lignes.push({ nom: etui, q: 1 });
    }
    lignes.push({ nom: "Étiquette réglementaire (INCI, lot, allergènes)", q: 1 });
    const r = lignes.map((l) => ({ composantId: compId.get(l.nom)!, quantite: l.q }));
    recetteDe.set(variante.id, r);
    for (const l of r) recettesVals.push({ varianteId: variante.id, ...l });
  }
  await db.insert(schema.recettes).values(recettesVals);

  // Quelques ordres de fabrication passés (lots), avec la consommation de composants correspondante
  const stockComp = new Map(compRows.map((c, i) => [c.id, compDefs[i].stock]));
  const mvtsComp: (typeof schema.mouvementsComposants.$inferInsert)[] = [];
  const lotsDefs: { sku: string; jours: number; q: number; facon: number }[] = [
    { sku: "GAM-HDO-100", jours: 150, q: 120, facon: 180 }, { sku: "GAM-NOB-100", jours: 140, q: 100, facon: 180 },
    { sku: "GAM-TOM-100", jours: 110, q: 60, facon: 220 }, { sku: "GAM-HDO-15", jours: 90, q: 200, facon: 90 },
    { sku: "GAM-PAL-50", jours: 60, q: 80, facon: 150 }, { sku: "GAM-BIS-100", jours: 35, q: 50, facon: 220 },
    { sku: "GAM-SUB-100", jours: 20, q: 80, facon: 180 }, { sku: "GAM-HDO-100", jours: 8, q: 100, facon: 180 },
  ];
  const parFab = new Map<string, number>();
  for (const l of lotsDefs) {
    const v = parSku.get(l.sku)!;
    const date = new Date(fin.getTime() - l.jours * 86400000);
    const jour = date.toISOString().slice(0, 10);
    const cle = `${l.sku.slice(4).replace(/-/g, "")}-${jour.slice(2, 4)}${jour.slice(5, 7)}`;
    const n = (parFab.get(cle) ?? 0) + 1; parFab.set(cle, n);
    const numero = `${cle}-${String(n).padStart(2, "0")}`;
    const recette = recetteDe.get(v.id)!;
    const matiere = Math.round(recette.reduce((s, r) => s + r.quantite * (compCout.get(r.composantId) ?? 0), 0) / 100);
    await db.insert(schema.lots).values({
      numero, varianteId: v.id, lieuId: atelier.id, fournisseurId: conditionneur.id, dateFabrication: jour, quantite: l.q,
      coutUnitaire: matiere + l.facon, coutFacon: l.facon, userId: direction.id, notes: "Conditionné par le sous-traitant (exemple)",
    });
    for (const r of recette) {
      mvtsComp.push({ composantId: r.composantId, lieuId: atelier.id, quantite: -r.quantite * l.q, type: "fabrication", reference: numero, date, userId: direction.id });
    }
  }
  // Inventaire d'ouverture = stock actuel visé + consommation des lots
  const inventaire = new Map(stockComp);
  for (const m of mvtsComp) inventaire.set(m.composantId, (inventaire.get(m.composantId) ?? 0) - m.quantite);
  const dateInventaireComp = new Date(fin.getTime() - 180 * 86400000);
  await db.insert(schema.mouvementsComposants).values([
    ...[...inventaire.entries()].map(([composantId, quantite]) => ({ composantId, lieuId: atelier.id, quantite, type: "inventaire", reference: "Inventaire d'ouverture", date: dateInventaireComp })),
    ...mvtsComp,
  ]);
  await db.insert(schema.stocksComposants).values([...stockComp.entries()].map(([composantId, quantite]) => ({ composantId, lieuId: atelier.id, quantite })));

  // ---------- Factures revendeurs (numérotation continue, échéance à 30 jours) ----------
  await db.execute(sql`
    with f as (
      select id, date, row_number() over (partition by extract(year from date) order by date, id) as n
      from ventes where canal in ('revendeur', 'hotel')
    )
    update ventes v set numero_facture = 'F-' || extract(year from f.date)::int || '-' || lpad(f.n::text, 5, '0'),
      echeance = (f.date at time zone 'Europe/Paris')::date + 30
    from f where v.id = f.id`);
  // Les trois dernières factures revendeurs restent à encaisser (dont une échue en général)
  await db.execute(sql`update ventes set statut = 'a_payer' where id in (select id from ventes where canal = 'revendeur' order by date desc limit 3)`);
  await db.execute(sql`update ventes set statut = 'a_payer' where id in (select id from ventes where canal = 'hotel' order by date desc limit 2)`);

  // ---------- Achats ----------
  console.log("Commandes d'achat…");
  const anneeCourante = fin.getFullYear();
  const cmd = async (numero: number, f: typeof labo, statut: "brouillon" | "envoyee" | "partielle" | "recue", joursAvant: number, lignes: { designation: string; varianteSku?: string; composant?: string; q: number; recu: number; pu: number }[]) => {
    const date = new Date(fin.getTime() - joursAvant * 86400000);
    const prevue = new Date(date.getTime() + (f.delaiJours ?? 30) * 86400000);
    const [c] = await db.insert(schema.commandesAchat).values({
      numero: `CA-${anneeCourante}-${String(numero).padStart(5, "0")}`, fournisseurId: f.id, lieuId: atelier.id, date, datePrevue: prevue.toISOString().slice(0, 10),
      statut, totalHt: lignes.reduce((s, l) => s + l.q * l.pu, 0), userId: direction.id,
    }).returning();
    await db.insert(schema.commandeAchatLignes).values(lignes.map((l) => ({
      commandeId: c.id, designation: l.designation, varianteId: l.varianteSku ? parSku.get(l.varianteSku)!.id : null,
      composantId: l.composant ? compId.get(l.composant)! : null, quantite: l.q, quantiteRecue: l.recu, prixUnitaireHt: l.pu,
    })));
  };
  await cmd(1, verrerie, "recue", 120, [{ designation: "Flacon verre recyclé 100 ml", composant: "Flacon verre recyclé 100 ml", q: 400, recu: 400, pu: 210 }, { designation: "Flacon verre recyclé 15 ml", composant: "Flacon verre recyclé 15 ml", q: 600, recu: 600, pu: 95 }]);
  await cmd(2, bouchons, "recue", 95, [{ designation: "Bouchon bois naturel 100 ml", composant: "Bouchon bois naturel 100 ml", q: 400, recu: 400, pu: 140 }]);
  await cmd(3, etuis, "partielle", 40, [{ designation: "Étui La Promesse du Lion 100 ml", composant: "Étui La Promesse du Lion 100 ml", q: 600, recu: 300, pu: 85 }, { designation: "Étui Yélimané 100 ml", composant: "Étui Yélimané 100 ml", q: 300, recu: 0, pu: 110 }]);
  await cmd(4, labo, "envoyee", 12, [{ designation: "Jus Tombouctou (ml)", composant: jusDe.get("TOM"), q: 4000, recu: 0, pu: 34 }, { designation: "Jus L'Heure Dorée (ml)", composant: jusDe.get("HDO"), q: 5000, recu: 0, pu: 26 }]);
  await cmd(5, conditionneur, "brouillon", 1, [
    { designation: "Conditionnement L'Heure Dorée 100 ml", varianteSku: "GAM-HDO-100", q: 60, recu: 0, pu: 1200 },
    { designation: "Conditionnement Noble Caractère 50 ml", varianteSku: "GAM-NOB-50", q: 40, recu: 0, pu: 900 },
  ]);

  // ---------- Échanges et documents fournisseurs (exemples) ----------
  const pdfExemple = async (titre: string, lignes: string[]) => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([595, 842]);
    page.drawText(titre, { x: 50, y: 780, size: 16, font });
    lignes.forEach((l, i) => page.drawText(l, { x: 50, y: 740 - i * 16, size: 10, font }));
    return Buffer.from(await doc.save());
  };
  const commandes = await db.select().from(schema.commandesAchat).orderBy(schema.commandesAchat.id);
  for (const c of commandes) {
    if (c.statut === "brouillon") continue;
    const f = fournisseursRows.find((x) => x.id === c.fournisseurId)!;
    const envoi = new Date(c.date.getTime() + 2 * 3600_000);
    const confirme = c.statut !== "envoyee";
    await db.update(schema.commandesAchat).set({
      jetonFournisseur: randomBytes(24).toString("base64url"), envoyeeLe: envoi,
      confirmeeLe: confirme ? new Date(envoi.getTime() + 86400_000) : null, dateConfirmee: confirme ? c.datePrevue : null,
    }).where(eq(schema.commandesAchat.id, c.id));
    await db.insert(schema.echangesFournisseurs).values([
      { fournisseurId: f.id, commandeId: c.id, date: envoi, canal: "email", sens: "sortant", objet: `Bon de commande ${c.numero} · Maison Gamalion`, contenu: `Bonjour,\n\nVeuillez trouver ci-joint notre bon de commande ${c.numero}.`, statut: "envoye", userId: direction.id },
      ...(confirme ? [{ fournisseurId: f.id, commandeId: c.id, date: new Date(envoi.getTime() + 86400_000), canal: "portail", sens: "entrant", objet: `Commande ${c.numero} confirmée, livraison le ${c.datePrevue}`, contenu: "Bonne réception, nous lançons la préparation.", statut: "recu" }] : []),
    ]);
    await db.insert(schema.documentsFournisseurs).values({
      fournisseurId: f.id, commandeId: c.id, type: "bon_commande", nom: `${c.numero}.pdf`, mime: "application/pdf",
      contenu: await pdfExemple(`Bon de commande ${c.numero}`, [f.nom, `Total HT : ${(c.totalHt / 100).toFixed(2)} EUR`]), taille: 1500, montantHt: c.totalHt, date: envoi, userId: direction.id,
    });
    if (c.statut === "recue" || c.statut === "partielle") {
      const facture = await pdfExemple(`Facture ${f.nom}`, [`Commande ${c.numero}`, `Montant HT : ${(c.totalHt / 100).toFixed(2)} EUR`, "Document d'exemple"]);
      const echeance = new Date(c.date.getTime() + 75 * 86400_000).toISOString().slice(0, 10);
      await db.insert(schema.documentsFournisseurs).values([
        { fournisseurId: f.id, commandeId: c.id, type: "bon_livraison", nom: `BL ${c.numero}.pdf`, mime: "application/pdf", contenu: await pdfExemple(`Bon de livraison`, [c.numero]), taille: 1200, userId: direction.id },
        { fournisseurId: f.id, commandeId: c.id, type: "facture", nom: `Facture ${c.numero}.pdf`, mime: "application/pdf", contenu: facture, taille: facture.length, montantHt: c.totalHt, echeance, payee: c.numero.endsWith("1"), userId: direction.id },
      ]);
    }
  }
  await db.insert(schema.echangesFournisseurs).values([
    { fournisseurId: labo.id, canal: "appel", sens: "note", objet: "Tarifs 2027 des jus", contenu: "Hausse annoncée de 4 % au 1er février sur les extraits. Négocier un volume annuel sur L'Heure Dorée.", statut: "envoye", userId: direction.id, date: new Date(fin.getTime() - 5 * 86400_000) },
    { fournisseurId: verrerie.id, canal: "note", sens: "note", objet: "Minimum de commande", contenu: "Minimum 400 flacons par référence, délai 6 semaines en fin d'année.", statut: "envoye", userId: direction.id, date: new Date(fin.getTime() - 30 * 86400_000) },
  ]);

  // ---------- Un transfert en cours ----------
  const [tr] = await db.insert(schema.transferts).values({
    numero: `TR-${anneeCourante}-00001`, sourceLieuId: atelier.id, destLieuId: boutique.id, statut: "en_cours", userId: direction.id, notes: "Réassort avant les fêtes",
    date: new Date(fin.getTime() - 86400000),
  }).returning();
  await db.insert(schema.transfertLignes).values([
    { transfertId: tr.id, varianteId: parSku.get("GAM-HDO-100")!.id, quantite: 4 },
    { transfertId: tr.id, varianteId: parSku.get("GAM-TOM-100")!.id, quantite: 3 },
  ]);

  // ---------- Devis, réassorts et suivi commercial ----------
  console.log("Hôtels, partenaires et pilotage…");
  const anneeDevis = auj.getFullYear();
  const prixHt = (sku: string) => Math.round(parSku.get(sku)!.prix / 2.4);
  const ligneDevis = (sku: string, q: number) => ({ varianteId: parSku.get(sku)!.id, designation: parSku.get(sku)!.nom.replace(/ (Diffuseur|Coffret|120 ml|6 x 2 ml)$/, " · $1"), quantite: q, prixUnitaireHt: prixHt(sku) });
  const devisDefs = [
    { client: hotelsRows[3], statut: "envoye" as const, jours: 6, objet: "Diffuseurs pour le hall et les 12 suites", lignes: [ligneDevis("GAM-DIF-OR", 14), ligneDevis("GAM-REC-2-120", 28)], libre: { designation: "Installation et formation des équipes", quantite: 1, prixUnitaireHt: 35000 } },
    { client: hotelsRows[4], statut: "brouillon" as const, jours: 1, objet: "Coffrets d'accueil en chambre", lignes: [ligneDevis("GAM-COF-PDL", 40), ligneDevis("GAM-SPR-01", 20)] },
    { client: hotelsRows[1], statut: "accepte" as const, jours: 70, objet: "Coffrets découverte pour les suites", lignes: [ligneDevis("GAM-COF-PDL", 24)] },
    { client: hotelsRows[7], statut: "refuse" as const, jours: 120, objet: "Cadeaux de fin d'année clients", lignes: [ligneDevis("GAM-COF-YEL", 150)] },
    { client: hotelsRows[0], statut: "envoye" as const, jours: 40, objet: "Extension aux chambres du 2e étage", lignes: [ligneDevis("GAM-DIF-NOIR", 10), ligneDevis("GAM-REC-1-120", 10)] },
  ];
  for (const [i, d] of devisDefs.entries()) {
    const lignes = [...d.lignes, ...(d.libre ? [{ varianteId: null, ...d.libre }] : [])];
    const [dv] = await db.insert(schema.devis).values({
      numero: `D-${anneeDevis}-${String(i + 1).padStart(5, "0")}`, clientId: d.client.id, date: new Date(auj.getTime() - d.jours * 864e5), statut: d.statut,
      totalHt: lignes.reduce((t, l) => t + l.prixUnitaireHt * l.quantite, 0), objet: d.objet, userId: direction.id,
      notes: "Tarifs professionnels HT, livraison offerte en France métropolitaine.",
    }).returning();
    await db.insert(schema.devisLignes).values(lignes.map((l) => ({ devisId: dv.id, ...l })));
  }
  await db.insert(schema.reassorts).values([
    { clientId: hotelsActifs[0].id, varianteId: parSku.get("GAM-REC-1-120")!.id, quantite: 8, prixUnitaireHt: prixHt("GAM-REC-1-120"), frequenceJours: 30, prochaineDate: ilYa(2), automatique: true },
    { clientId: hotelsActifs[1].id, varianteId: parSku.get("GAM-REC-2-120")!.id, quantite: 4, prixUnitaireHt: prixHt("GAM-REC-2-120"), frequenceJours: 30, prochaineDate: ilYa(-5) },
    { clientId: hotelsActifs[2].id, varianteId: parSku.get("GAM-REC-1-120")!.id, quantite: 6, prixUnitaireHt: prixHt("GAM-REC-1-120"), frequenceJours: 45, prochaineDate: ilYa(-20) },
    { clientId: revendeursRows[1].id, varianteId: parSku.get("GAM-HDO-100")!.id, quantite: 3, prixUnitaireHt: prixHt("GAM-HDO-100"), frequenceJours: 60, prochaineDate: ilYa(-12) },
  ]);
  await db.insert(schema.activitesPartenaires).values([
    { clientId: hotelsRows[3].id, date: new Date(auj.getTime() - 20 * 864e5), type: "Rendez-vous", note: "Visite du palace avec le directeur des achats : intéressé par une signature olfactive pour le hall.", userId: direction.id },
    { clientId: hotelsRows[3].id, date: new Date(auj.getTime() - 6 * 864e5), type: "Devis", note: "Devis envoyé pour 14 diffuseurs et l'installation.", prochaineAction: "Relancer le devis", dateProchaineAction: ilYa(-1), userId: direction.id },
    { clientId: hotelsRows[4].id, date: new Date(auj.getTime() - 12 * 864e5), type: "Envoi d'échantillons", note: "Coffret découverte envoyé à la directrice.", prochaineAction: "Appeler pour le retour sur les échantillons", dateProchaineAction: ilYa(3), userId: direction.id },
    { clientId: hotelsRows[5].id, date: new Date(auj.getTime() - 30 * 864e5), type: "Appel", note: "Premier échange via un client de la boutique, ouverture prévue au printemps.", prochaineAction: "Envoyer la plaquette et les tarifs export", dateProchaineAction: ilYa(-10), userId: direction.id },
    { clientId: hotelsRows[6].id, date: new Date(auj.getTime() - 4 * 864e5), type: "E-mail", note: "Le concept-store nous a écrit sur Instagram.", prochaineAction: "Proposer un rendez-vous en visio", dateProchaineAction: ilYa(-6), userId: direction.id },
    { clientId: hotelsActifs[0].id, date: new Date(auj.getTime() - 15 * 864e5), type: "Visite", note: "Point trimestriel : diffuseurs bien appréciés des clients, demande d'extension au 2e étage.", userId: direction.id },
  ]);
  // Ventes déclarées par le revendeur en achat ferme (sans connexion directe)
  const moisPrec = new Date(auj.getFullYear(), auj.getMonth() - 1, 1);
  const finMoisPrec = new Date(auj.getFullYear(), auj.getMonth(), 0);
  await db.insert(schema.selloutRevendeurs).values(["GAM-HDO-100", "GAM-TOM-15", "GAM-BIS-15", "GAM-NOB-100"].filter((s) => parSku.has(s)).map((s, i) => ({
    clientId: revendeursRows[1].id, varianteId: parSku.get(s)!.id, periodeDebut: isoDate(moisPrec), periodeFin: isoDate(finMoisPrec), quantiteVendue: 2 + i, stockRestant: 3 - (i % 3),
    importeLe: new Date(auj.getTime() - 12 * 864e5),
  })));
  // Références en suivi rapproché : boutique, en ligne, revendeur et hôtels
  const pilotes = ["GAM-HDO-100", "GAM-HDO-15", "GAM-TOM-100", "GAM-TOM-15", "GAM-BIS-15", "GAM-COF-PDL", "GAM-SPR-01", "GAM-DIF-NOIR", "GAM-REC-1-120", "GAM-BAT-01"].filter((s) => parSku.has(s));
  await db.update(schema.variantes).set({ pilote: true }).where(sql`sku in (${sql.join(pilotes.map((p) => sql`${p}`), sql`, `)})`);
  await db.update(schema.variantes).set({ ean: sql`'376' || lpad(id::text, 10, '0')` }).where(sql`sku in (${sql.join(pilotes.slice(0, 8).map((p) => sql`${p}`), sql`, `)})`);
  // Comptage tournant récent sur 7 des 10 références (sans écart)
  await db.insert(schema.mouvements).values(pilotes.slice(0, 7).map((s) => ({ varianteId: parSku.get(s)!.id, lieuId: boutique.id, quantite: 0, type: "inventaire" as const, reference: "INV-TOURNANT", motif: "Comptage tournant", userId: responsable.id, date: new Date(auj.getTime() - 20 * 864e5) })));
  await db.insert(schema.synchronisations).values([
    { source: "shopify", operation: "import des commandes", statut: "ok", resume: "Commandes du jour importées", date: new Date(auj.getTime() - 3 * 3600e3) },
    { source: "caisse", operation: "import CSV caisse-boutique.csv (Boutique Montreuil)", statut: "ok", resume: "Tickets de la veille importés", date: new Date(auj.getTime() - 20 * 3600e3) },
    { source: "revendeur", operation: "relevé Parfumerie de niche partenaire (exemple)", statut: "ok", resume: "4 références", date: new Date(auj.getTime() - 12 * 864e5) },
  ]);

  console.log("Terminé. Connexion : direction@gamalion.fr / Gamalion2026!");
  await client.end();
}

main().catch(async (e) => { console.error(e); await client.end(); process.exit(1); });
