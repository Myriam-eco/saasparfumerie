import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { dateCourte, eur, num } from "@/lib/format";
import { societeFacturante } from "@/lib/ventes";

const pdfTexte = (s: string) => s.replace(/[  ]/g, " ").replace(/[’]/g, "'");
const ENCRE = rgb(0.08, 0.075, 0.067);
const GRIS = rgb(0.45, 0.43, 0.4);
const OR = rgb(0.66, 0.525, 0.3);

/**
 * Facture d'une vente à un revendeur, avec les mentions obligatoires entre professionnels
 * (numéro unique, dates, SIREN, échéance, pénalités de retard, indemnité forfaitaire de 40 €).
 */
export async function genererFacture(venteId: number, avoir = false) {
  const [v] = await db
    .select({ v: schema.ventes, client: schema.clients, lieu: schema.lieux, societe: schema.societes })
    .from(schema.ventes)
    .innerJoin(schema.lieux, eq(schema.lieux.id, schema.ventes.lieuId))
    .leftJoin(schema.societes, eq(schema.societes.id, schema.lieux.societeId))
    .leftJoin(schema.clients, eq(schema.clients.id, schema.ventes.clientId))
    .where(eq(schema.ventes.id, venteId));
  if (!v?.v.numeroFacture) throw new Error("Cette vente n'a pas de facture.");
  if (avoir && !v.v.numeroAvoir) throw new Error("Cette vente n'a pas d'avoir.");
  // La société qui facture les revendeurs : celle du lieu, sinon Parfums Maison Gamalion (éditeur et grossiste)
  const societe = v.societe ?? (await societeFacturante(db, v.v.lieuId));
  const numeroPiece = avoir ? v.v.numeroAvoir! : v.v.numeroFacture;
  const signe = avoir ? -1 : 1;
  const lignes = await db
    .select({ l: schema.venteLignes, produit: schema.produits.nom, format: schema.variantes.format, sku: schema.variantes.sku })
    .from(schema.venteLignes)
    .innerJoin(schema.variantes, eq(schema.variantes.id, schema.venteLignes.varianteId))
    .innerJoin(schema.produits, eq(schema.produits.id, schema.variantes.produitId))
    .where(eq(schema.venteLignes.venteId, venteId));

  const pdf = await PDFDocument.create();
  pdf.setTitle(`${avoir ? "Avoir" : "Facture"} ${numeroPiece}`);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const gras = await pdf.embedFont(StandardFonts.HelveticaBold);
  const serif = await pdf.embedFont(StandardFonts.TimesRoman);
  let page = pdf.addPage([595.28, 841.89]);
  const M = 50;
  const L = 595.28 - 2 * M;
  let y = 790;
  const ecrire = (p: PDFPage, t: string, x: number, yy: number, o: { font?: PDFFont; size?: number; color?: ReturnType<typeof rgb>; droite?: boolean } = {}) => {
    const font = o.font ?? regular;
    const size = o.size ?? 9.5;
    const texte = pdfTexte(t);
    p.drawText(texte, { x: o.droite ? x - font.widthOfTextAtSize(texte, size) : x, y: yy, size, font, color: o.color ?? ENCRE });
  };

  ecrire(page, "G A M A L I O N", M, y, { font: serif, size: 20 });
  ecrire(page, "PARIS", M, y - 14, { size: 7.5, color: OR });
  ecrire(page, avoir ? "AVOIR" : "FACTURE", M + L, y, { font: gras, size: 12, droite: true });
  ecrire(page, `N° ${numeroPiece}`, M + L, y - 15, { size: 10, droite: true });
  ecrire(page, `Date : ${dateCourte(avoir ? (v.v.annuleeLe ?? v.v.date) : v.v.date)}`, M + L, y - 28, { size: 8.5, color: GRIS, droite: true });
  if (avoir) ecrire(page, `Annule la facture ${v.v.numeroFacture} du ${dateCourte(v.v.date)}`, M + L, y - 40, { size: 8.5, color: GRIS, droite: true });
  y -= 70;
  const col2 = M + L / 2 + 10;
  ecrire(page, "ÉMETTEUR", M, y, { font: gras, size: 7.5, color: GRIS });
  ecrire(page, "CLIENT", col2, y, { font: gras, size: 7.5, color: GRIS });
  y -= 14;
  const emetteur = [societe?.nom ?? "Maison Gamalion", societe?.adresse ?? "", societe?.siren ? `SIREN ${societe.siren}` : "", societe?.numeroTva ? `TVA intracommunautaire : ${societe.numeroTva}` : ""].filter(Boolean);
  const client = [v.client?.nom ?? "Client", v.client?.adresse ?? "", v.client?.ville ?? "", v.client?.email ?? ""].filter(Boolean);
  for (let i = 0; i < Math.max(emetteur.length, client.length); i++) {
    if (emetteur[i]) ecrire(page, emetteur[i], M, y, { font: i === 0 ? gras : regular });
    if (client[i]) ecrire(page, client[i], col2, y, { font: i === 0 ? gras : regular });
    y -= 13;
  }
  y -= 20;

  const cols = { des: M, qte: M + L * 0.6, pu: M + L * 0.78, tot: M + L };
  const entete = () => {
    page.drawRectangle({ x: M, y: y - 5, width: L, height: 18, color: rgb(0.95, 0.94, 0.91) });
    ecrire(page, "Désignation", cols.des + 6, y, { font: gras, size: 8 });
    ecrire(page, "Quantité", cols.qte, y, { font: gras, size: 8, droite: true });
    ecrire(page, "PU HT", cols.pu, y, { font: gras, size: 8, droite: true });
    ecrire(page, "Total HT", cols.tot - 6, y, { font: gras, size: 8, droite: true });
    y -= 22;
  };
  entete();
  for (const { l, produit, format, sku } of lignes) {
    // Plus de place : page suivante (aucune ligne n'est jamais omise)
    if (y < 120) {
      ecrire(page, "Suite page suivante", M + L, 60, { size: 7.5, color: GRIS, droite: true });
      page = pdf.addPage([595.28, 841.89]);
      y = 790;
      ecrire(page, `${avoir ? "Avoir" : "Facture"} ${numeroPiece} (suite)`, M, y, { font: gras, size: 10 });
      y -= 30;
      entete();
    }
    const puTtc = Math.round(l.prixUnitaireTtc * (1 - l.remisePct / 100));
    const puHt = Math.round(puTtc / 1.2);
    ecrire(page, `${produit} ${format}`, cols.des + 6, y);
    ecrire(page, sku, cols.des + 6, y - 11, { size: 7.5, color: GRIS });
    ecrire(page, num(l.quantite), cols.qte, y, { droite: true });
    ecrire(page, eur(signe * puHt), cols.pu, y, { droite: true });
    ecrire(page, eur(signe * puHt * l.quantite), cols.tot - 6, y, { droite: true });
    y -= 28;
  }
  if (y < 200) {
    page = pdf.addPage([595.28, 841.89]);
    y = 790;
  }
  y -= 4;
  for (const [lib, val, fort] of [["Total HT", v.v.totalHt, false], ["TVA 20 %", v.v.totalTtc - v.v.totalHt, false], ["Total TTC", v.v.totalTtc, true]] as const) {
    ecrire(page, lib, cols.pu, y, { droite: true, font: fort ? gras : regular });
    ecrire(page, eur(signe * val), cols.tot - 6, y, { droite: true, font: fort ? gras : regular, size: fort ? 11 : 9.5 });
    y -= 16;
  }
  y -= 14;
  if (avoir) ecrire(page, v.v.motifAnnulation ? `Motif : ${v.v.motifAnnulation}` : "Avoir d'annulation.", M, y, { font: gras });
  else {
    ecrire(page, v.v.echeance ? `Échéance de paiement : ${dateCourte(v.v.echeance)}, par virement.` : "Paiement à réception.", M, y, { font: gras });
    if (v.v.statut === "payee") ecrire(page, "ACQUITTÉE", M + L, y, { font: gras, color: OR, droite: true });
    if (v.v.statut === "annulee") ecrire(page, `ANNULÉE PAR L'AVOIR ${v.v.numeroAvoir ?? ""}`.trim(), M + L, y, { font: gras, color: rgb(0.64, 0.23, 0.17), droite: true });
  }
  const mentions = [
    "Pas d'escompte pour paiement anticipé.",
    "En cas de retard de paiement : pénalités au taux de 3 fois le taux d'intérêt légal, exigibles dès le lendemain de l'échéance,",
    "et indemnité forfaitaire pour frais de recouvrement de 40 € (articles L441-10 et D441-5 du Code de commerce).",
  ];
  mentions.forEach((m, i) => ecrire(page, m, M, 90 - i * 11, { size: 7.5, color: GRIS }));
  return { octets: await pdf.save(), numero: numeroPiece, client: v.client, vente: v.v };
}
