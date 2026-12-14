import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { dateCourte, eur, num } from "@/lib/format";

/** Les polices standard PDF ne connaissent pas les espaces fines insécables utilisées par Intl en français. */
const pdfTexte = (s: string) => s.replace(/[  ]/g, " ").replace(/[’]/g, "'");

const ENCRE = rgb(0.08, 0.075, 0.067);
const GRIS = rgb(0.45, 0.43, 0.4);
const OR = rgb(0.66, 0.525, 0.3);

/** Génère le bon de commande PDF d'une commande d'achat. */
export async function genererBonCommande(commandeId: number, lienConfirmation?: string | null) {
  const [c] = await db
    .select({ c: schema.commandesAchat, f: schema.fournisseurs, lieu: schema.lieux, societe: schema.societes })
    .from(schema.commandesAchat)
    .innerJoin(schema.fournisseurs, eq(schema.fournisseurs.id, schema.commandesAchat.fournisseurId))
    .innerJoin(schema.lieux, eq(schema.lieux.id, schema.commandesAchat.lieuId))
    .leftJoin(schema.societes, eq(schema.societes.id, schema.lieux.societeId))
    .where(eq(schema.commandesAchat.id, commandeId));
  if (!c) throw new Error("Commande introuvable.");
  const lignes = await db.select().from(schema.commandeAchatLignes).where(eq(schema.commandeAchatLignes.commandeId, commandeId)).orderBy(schema.commandeAchatLignes.id);

  const pdf = await PDFDocument.create();
  pdf.setTitle(`Bon de commande ${c.c.numero}`);
  pdf.setAuthor(c.societe?.nom ?? "Maison Gamalion");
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
    const w = font.widthOfTextAtSize(texte, size);
    p.drawText(texte, { x: o.droite ? x - w : x, y: yy, size, font, color: o.color ?? ENCRE });
  };
  const couper = (t: string, font: PDFFont, size: number, largeur: number) => {
    const mots = pdfTexte(t).split(" ");
    const res: string[] = [];
    let cur = "";
    for (const m of mots) {
      const essai = cur ? `${cur} ${m}` : m;
      if (font.widthOfTextAtSize(essai, size) > largeur && cur) { res.push(cur); cur = m; } else cur = essai;
    }
    if (cur) res.push(cur);
    return res;
  };

  // En-tête
  ecrire(page, "G A M A L I O N", M, y, { font: serif, size: 20 });
  ecrire(page, "PARIS", M, y - 14, { size: 7.5, color: OR });
  ecrire(page, "BON DE COMMANDE", M + L, y, { font: gras, size: 11, droite: true });
  ecrire(page, c.c.numero, M + L, y - 15, { size: 10, droite: true });
  ecrire(page, `Émis le ${dateCourte(c.c.date)}`, M + L, y - 28, { size: 8.5, color: GRIS, droite: true });
  y -= 70;

  // Émetteur / fournisseur
  const col2 = M + L / 2 + 10;
  ecrire(page, "ACHETEUR", M, y, { font: gras, size: 7.5, color: GRIS });
  ecrire(page, "FOURNISSEUR", col2, y, { font: gras, size: 7.5, color: GRIS });
  y -= 14;
  const acheteur = [c.societe?.nom ?? "Maison Gamalion", c.societe?.adresse ?? "", c.societe?.siren ? `SIREN ${c.societe.siren}` : ""].filter(Boolean);
  const fournisseur = [c.f.nom, c.f.contact ?? "", c.f.email ?? "", c.f.telephone ?? "", c.f.ville ?? ""].filter(Boolean);
  for (let i = 0; i < Math.max(acheteur.length, fournisseur.length); i++) {
    if (acheteur[i]) ecrire(page, acheteur[i], M, y, { font: i === 0 ? gras : regular });
    if (fournisseur[i]) ecrire(page, fournisseur[i], col2, y, { font: i === 0 ? gras : regular });
    y -= 13;
  }
  y -= 10;
  ecrire(page, "LIVRAISON", M, y, { font: gras, size: 7.5, color: GRIS });
  ecrire(page, "CONDITIONS", col2, y, { font: gras, size: 7.5, color: GRIS });
  y -= 14;
  ecrire(page, [c.lieu.nom, c.lieu.adresse, c.lieu.ville].filter(Boolean).join(", "), M, y);
  ecrire(page, c.f.conditionsPaiement ? `Paiement : ${c.f.conditionsPaiement}` : "Paiement : selon accord", col2, y);
  y -= 13;
  ecrire(page, c.c.datePrevue ? `Livraison souhaitée le ${dateCourte(c.c.datePrevue)}` : "Date de livraison à confirmer", M, y);
  y -= 30;

  // Tableau
  const cols = { des: M, qte: M + L * 0.62, pu: M + L * 0.8, tot: M + L };
  const entete = () => {
    page.drawRectangle({ x: M, y: y - 5, width: L, height: 18, color: rgb(0.95, 0.94, 0.91) });
    ecrire(page, "Désignation", cols.des + 6, y, { font: gras, size: 8 });
    ecrire(page, "Quantité", cols.qte, y, { font: gras, size: 8, droite: true });
    ecrire(page, "PU HT", cols.pu, y, { font: gras, size: 8, droite: true });
    ecrire(page, "Total HT", cols.tot - 6, y, { font: gras, size: 8, droite: true });
    y -= 22;
  };
  entete();
  for (const l of lignes) {
    const lignesTexte = couper(l.designation, regular, 9.5, L * 0.55);
    if (y - lignesTexte.length * 12 < 120) {
      page = pdf.addPage([595.28, 841.89]);
      y = 790;
      entete();
    }
    lignesTexte.forEach((t, i) => ecrire(page, t, cols.des + 6, y - i * 12));
    ecrire(page, num(l.quantite), cols.qte, y, { droite: true });
    ecrire(page, eur(l.prixUnitaireHt), cols.pu, y, { droite: true });
    ecrire(page, eur(l.prixUnitaireHt * l.quantite), cols.tot - 6, y, { droite: true });
    y -= lignesTexte.length * 12 + 6;
    page.drawLine({ start: { x: M, y: y + 2 }, end: { x: M + L, y: y + 2 }, thickness: 0.5, color: rgb(0.9, 0.88, 0.84) });
    y -= 8;
  }
  const tva = Math.round(c.c.totalHt * 0.2);
  y -= 6;
  for (const [lib, val, fort] of [["Total HT", c.c.totalHt, false], ["TVA 20 %", tva, false], ["Total TTC", c.c.totalHt + tva, true]] as const) {
    ecrire(page, lib, cols.pu, y, { droite: true, font: fort ? gras : regular });
    ecrire(page, eur(val), cols.tot - 6, y, { droite: true, font: fort ? gras : regular, size: fort ? 11 : 9.5 });
    y -= 16;
  }

  if (c.c.notes) {
    y -= 10;
    ecrire(page, "NOTE", M, y, { font: gras, size: 7.5, color: GRIS });
    y -= 13;
    for (const t of couper(c.c.notes, regular, 9.5, L)) { ecrire(page, t, M, y); y -= 12; }
  }

  // Pied : confirmation en ligne
  if (lienConfirmation) {
    const py = 95;
    page.drawRectangle({ x: M, y: py - 12, width: L, height: 44, borderColor: OR, borderWidth: 0.8 });
    ecrire(page, "Merci de confirmer cette commande et sa date de livraison en ligne, sans compte :", M + 10, py + 16, { size: 8.5 });
    ecrire(page, lienConfirmation, M + 10, py, { size: 8.5, color: OR });
  }
  ecrire(page, pdfTexte(`Merci d'indiquer le numéro ${c.c.numero} sur le bon de livraison et la facture.`), M, 60, { size: 8, color: GRIS });

  return { octets: await pdf.save(), numero: c.c.numero, fournisseur: c.f };
}
