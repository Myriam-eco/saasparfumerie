import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { eq, inArray, sql } from "drizzle-orm";
import { db, schema, type Tx } from "@/db";
import { dateCourte, eur, num } from "@/lib/format";
import { prochainNumero, sortieVente, stockDisponible } from "@/lib/stock";
import { prochainNumeroFacture } from "@/lib/ventes";

export type LigneB2b = { varianteId: number; quantite: number; prixUnitaireHt: number };

/** Numéro de devis séquentiel : D-AAAA-00001 */
export async function prochainNumeroDevis(tx: Tx) {
  const annee = new Date().getFullYear();
  const [r] = await tx.execute<{ n: number }>(sql`select pg_advisory_xact_lock(424243), (select count(*)::int from devis where numero like ${`D-${annee}-%`}) as n`);
  return `D-${annee}-${String(Number(r?.n ?? 0) + 1).padStart(5, "0")}`;
}

/** Lieu d'expédition par défaut des commandes professionnelles : l'atelier. */
export async function lieuExpedition(tx: Tx | typeof db = db) {
  const [l] = await tx.execute<{ id: number }>(sql`select id from lieux where actif and type in ('atelier', 'reserve') order by type, id limit 1`);
  return l?.id ?? null;
}

/**
 * Crée la commande d'un hôtel ou d'un revendeur : vente à payer avec facture (échéance 30 jours),
 * sortie de stock du lieu d'expédition, sans échantillons offerts.
 */
export async function creerCommandeB2b(tx: Tx, p: { clientId: number; canal: "hotel" | "revendeur"; lieuId: number; lignes: LigneB2b[]; userId: number | null; notes?: string | null }) {
  const lignes = p.lignes.filter((l) => l.quantite > 0);
  if (!lignes.length) throw new Error("La commande ne contient aucun article.");
  const ids = [...new Set(lignes.map((l) => l.varianteId))];
  const variantes = await tx.select().from(schema.variantes).where(inArray(schema.variantes.id, ids));
  const couts = new Map(variantes.map((v) => [v.id, v.coutRevient]));
  const composes = await tx.select().from(schema.nomenclatures).where(inArray(schema.nomenclatures.kitVarianteId, ids));
  const besoin = new Map<number, number>();
  for (const l of lignes) {
    const comps = composes.filter((c) => c.kitVarianteId === l.varianteId);
    if (comps.length) comps.forEach((c) => besoin.set(c.composantVarianteId, (besoin.get(c.composantVarianteId) ?? 0) + c.quantite * l.quantite));
    else besoin.set(l.varianteId, (besoin.get(l.varianteId) ?? 0) + l.quantite);
  }
  const dispo = await stockDisponible(tx, p.lieuId, [...besoin.keys()]);
  for (const [vid, q] of besoin) {
    if ((dispo.get(vid) ?? 0) < q) {
      const v = variantes.find((x) => x.id === vid) ?? (await tx.select().from(schema.variantes).where(eq(schema.variantes.id, vid)))[0];
      throw new Error(`Stock insuffisant pour ${v?.sku} au lieu d'expédition (${dispo.get(vid) ?? 0} disponible(s), ${q} demandé(s)).`);
    }
  }
  const totalHt = lignes.reduce((s, l) => s + l.prixUnitaireHt * l.quantite, 0);
  const totalTtc = lignes.reduce((s, l) => s + Math.round(l.prixUnitaireHt * 1.2) * l.quantite, 0);
  const coutTotal = lignes.reduce((s, l) => s + (couts.get(l.varianteId) ?? 0) * l.quantite, 0);
  const numero = await prochainNumero(tx, "V", "ventes");
  const [v] = await tx.insert(schema.ventes).values({
    numero, canal: p.canal, lieuId: p.lieuId, clientId: p.clientId, userId: p.userId, totalTtc, totalHt, coutTotal,
    statut: "a_payer", moyenPaiement: "Virement", source: "manuel", notes: p.notes ?? null,
    numeroFacture: await prochainNumeroFacture(tx), echeance: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10),
  }).returning();
  await tx.insert(schema.venteLignes).values(lignes.map((l) => ({
    venteId: v.id, varianteId: l.varianteId, quantite: l.quantite, prixUnitaireTtc: Math.round(l.prixUnitaireHt * 1.2), remisePct: 0, coutUnitaire: couts.get(l.varianteId) ?? 0,
  })));
  for (const l of lignes) await sortieVente(tx, { varianteId: l.varianteId, quantite: l.quantite, lieuId: p.lieuId, reference: numero, userId: p.userId, echantillons: false });
  return v;
}

/** Génère la commande d'un réassort programmé (facture et sortie de stock) et programme le suivant, en une seule transaction. */
export async function genererReassortTx(id: number, userId: number | null) {
  const lieuId = await lieuExpedition();
  if (!lieuId) throw new Error("Aucun lieu d'expédition.");
  return db.transaction(async (tx) => {
    const [r] = await tx.select({ r: schema.reassorts, type: schema.clients.type }).from(schema.reassorts).innerJoin(schema.clients, eq(schema.clients.id, schema.reassorts.clientId)).where(eq(schema.reassorts.id, id)).for("update");
    if (!r || !r.r.actif) throw new Error("Réassort introuvable.");
    const v = await creerCommandeB2b(tx, { clientId: r.r.clientId, canal: r.type === "hotel" ? "hotel" : "revendeur", lieuId, lignes: [{ varianteId: r.r.varianteId, quantite: r.r.quantite, prixUnitaireHt: r.r.prixUnitaireHt }], userId, notes: "Réassort programmé" });
    const base = new Date(Math.max(Date.now(), new Date(r.r.prochaineDate).getTime()));
    await tx.update(schema.reassorts).set({ prochaineDate: new Date(base.getTime() + r.r.frequenceJours * 864e5).toISOString().slice(0, 10) }).where(eq(schema.reassorts.id, id));
    await tx.insert(schema.activitesPartenaires).values({ clientId: r.r.clientId, type: "Réassort", note: `Réassort livré : commande ${v.numero}${userId ? "" : " (automatique)"}`, userId });
    return v;
  });
}

const pdfTexte = (s: string) => s.replace(/[\u202f\u00a0]/g, " ").replace(/[’]/g, "'");
const ENCRE = rgb(0.08, 0.075, 0.067);
const GRIS = rgb(0.45, 0.43, 0.4);
const OR = rgb(0.66, 0.525, 0.3);

/** Devis PDF pour un hôtel, un revendeur ou une entreprise. */
export async function genererDevisPdf(devisId: number) {
  const [d] = await db.select({ d: schema.devis, client: schema.clients }).from(schema.devis)
    .innerJoin(schema.clients, eq(schema.clients.id, schema.devis.clientId)).where(eq(schema.devis.id, devisId));
  if (!d) throw new Error("Devis introuvable.");
  const lignes = await db.select().from(schema.devisLignes).where(eq(schema.devisLignes.devisId, devisId)).orderBy(schema.devisLignes.id);
  const societes = await db.select().from(schema.societes).orderBy(schema.societes.id);
  const societe = societes[1] ?? societes[0] ?? null;

  const pdf = await PDFDocument.create();
  pdf.setTitle(`Devis ${d.d.numero}`);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const gras = await pdf.embedFont(StandardFonts.HelveticaBold);
  const serif = await pdf.embedFont(StandardFonts.TimesRoman);
  const page = pdf.addPage([595.28, 841.89]);
  const M = 50;
  const L = 595.28 - 2 * M;
  let y = 790;
  const ecrire = (p: PDFPage, t: string, x: number, yy: number, o: { font?: PDFFont; size?: number; color?: ReturnType<typeof rgb>; droite?: boolean } = {}) => {
    const font = o.font ?? regular;
    const size = o.size ?? 9.5;
    const texte = pdfTexte(t);
    p.drawText(texte, { x: o.droite ? x - font.widthOfTextAtSize(texte, size) : x, y: yy, size, font, color: o.color ?? ENCRE });
  };
  const validite = new Date(new Date(d.d.date).getTime() + d.d.validiteJours * 864e5);
  ecrire(page, "G A M A L I O N", M, y, { font: serif, size: 20 });
  ecrire(page, "PARIS", M, y - 14, { size: 7.5, color: OR });
  ecrire(page, "DEVIS", M + L, y, { font: gras, size: 12, droite: true });
  ecrire(page, `N° ${d.d.numero}`, M + L, y - 15, { size: 10, droite: true });
  ecrire(page, `Date : ${dateCourte(d.d.date)} · valable jusqu'au ${dateCourte(validite)}`, M + L, y - 28, { size: 8.5, color: GRIS, droite: true });
  y -= 70;
  const col2 = M + L / 2 + 10;
  ecrire(page, "ÉMETTEUR", M, y, { font: gras, size: 7.5, color: GRIS });
  ecrire(page, "CLIENT", col2, y, { font: gras, size: 7.5, color: GRIS });
  y -= 14;
  const emetteur = [societe?.nom ?? "Maison Gamalion", societe?.adresse ?? "", societe?.siren ? `SIREN ${societe.siren}` : ""].filter(Boolean);
  const client = [d.client.nom, d.client.contact ? `À l'attention de ${d.client.contact}` : "", d.client.adresse ?? d.client.ville ?? "", d.client.email ?? ""].filter(Boolean);
  for (let i = 0; i < Math.max(emetteur.length, client.length); i++) {
    if (emetteur[i]) ecrire(page, emetteur[i], M, y, { font: i === 0 ? gras : regular });
    if (client[i]) ecrire(page, client[i], col2, y, { font: i === 0 ? gras : regular });
    y -= 13;
  }
  y -= 10;
  if (d.d.objet) { ecrire(page, `Objet : ${d.d.objet}`, M, y, { font: gras }); y -= 22; }

  const cols = { des: M, qte: M + L * 0.6, pu: M + L * 0.78, tot: M + L };
  page.drawRectangle({ x: M, y: y - 5, width: L, height: 18, color: rgb(0.95, 0.94, 0.91) });
  ecrire(page, "Désignation", cols.des + 6, y, { font: gras, size: 8 });
  ecrire(page, "Quantité", cols.qte, y, { font: gras, size: 8, droite: true });
  ecrire(page, "PU HT", cols.pu, y, { font: gras, size: 8, droite: true });
  ecrire(page, "Total HT", cols.tot - 6, y, { font: gras, size: 8, droite: true });
  y -= 22;
  for (const l of lignes) {
    ecrire(page, l.designation, cols.des + 6, y);
    ecrire(page, num(l.quantite), cols.qte, y, { droite: true });
    ecrire(page, eur(l.prixUnitaireHt), cols.pu, y, { droite: true });
    ecrire(page, eur(l.prixUnitaireHt * l.quantite), cols.tot - 6, y, { droite: true });
    y -= 20;
    if (y < 230) break;
  }
  y -= 4;
  const tva = Math.round(d.d.totalHt * 0.2);
  for (const [lib, val, fort] of [["Total HT", d.d.totalHt, false], ["TVA 20 %", tva, false], ["Total TTC", d.d.totalHt + tva, true]] as const) {
    ecrire(page, lib, cols.pu, y, { droite: true, font: fort ? gras : regular });
    ecrire(page, eur(val), cols.tot - 6, y, { droite: true, font: fort ? gras : regular, size: fort ? 11 : 9.5 });
    y -= 16;
  }
  y -= 14;
  if (d.d.notes) for (const ligne of d.d.notes.split("\n").slice(0, 6)) { ecrire(page, ligne.slice(0, 110), M, y, { color: GRIS }); y -= 12; }
  const mentions = [
    "Livraison depuis notre atelier de Créteil. Paiement à 30 jours par virement à réception de facture.",
    "Bon pour accord : date, signature et cachet du client.",
  ];
  mentions.forEach((m, i) => ecrire(page, m, M, 110 - i * 12, { size: 8, color: GRIS }));
  return { octets: await pdf.save(), devis: d.d, client: d.client };
}
