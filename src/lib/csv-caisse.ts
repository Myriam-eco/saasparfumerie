import type { VenteExterne } from "@/lib/ventes";

/**
 * Import des ventes exportées par la caisse certifiée, au format CSV.
 * Une ligne par article ; les lignes d'un même ticket forment une vente.
 * Colonnes reconnues (l'ordre et la casse n'importent pas) :
 *   date, ticket, sku, quantite, prix_ttc, remise (facultatif, montant € de la ligne), paiement (facultatif),
 *   client (facultatif), email (facultatif), annule (facultatif : oui/non)
 */
export const MODELE_CSV = [
  "date;ticket;sku;quantite;prix_ttc;remise;paiement;client;email",
  "14/12/2026 15:32;T-000421;GAM-HDO-100;1;190,00;0;Carte bancaire;Awa Diallo;awa@exemple.fr",
  "14/12/2026 15:32;T-000421;GAM-SPR-01;2;9,90;0;Carte bancaire;Awa Diallo;awa@exemple.fr",
  "14/12/2026 16:05;T-000422;GAM-TOM-15;1;69,00;6,90;Espèces;;",
].join("\n");

const ALIAS: Record<string, string[]> = {
  date: ["date", "date_vente", "datetime", "horodatage"],
  ticket: ["ticket", "numero_ticket", "n_ticket", "receipt", "transaction", "id"],
  sku: ["sku", "reference", "ref", "code_article", "ean"],
  quantite: ["quantite", "qte", "quantity", "qty"],
  prix: ["prix_ttc", "prix", "prix_unitaire", "price", "pu_ttc"],
  remise: ["remise", "discount", "remise_ttc"],
  paiement: ["paiement", "moyen_paiement", "payment", "mode_paiement"],
  client: ["client", "nom_client", "customer"],
  email: ["email", "e-mail", "mail"],
  annule: ["annule", "annulee", "cancelled", "statut"],
};

const normaliser = (s: string) => s.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[\s°.]+/g, "_");

function decouper(ligne: string, sep: string) {
  const out: string[] = [];
  let cur = "", guillemets = false;
  for (let i = 0; i < ligne.length; i++) {
    const c = ligne[i];
    if (c === '"') {
      if (guillemets && ligne[i + 1] === '"') { cur += '"'; i++; } else guillemets = !guillemets;
    } else if (c === sep && !guillemets) { out.push(cur); cur = ""; } else cur += c;
  }
  out.push(cur);
  return out.map((x) => x.trim());
}

const montant = (s: string | undefined) => {
  if (!s) return 0;
  const n = Number(s.replace(/\s|€/g, "").replace(",", "."));
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
};

function lireDate(s: string): Date | null {
  const fr = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (fr) {
    const [, j, m, a, h = "12", mi = "00", se = "00"] = fr;
    // heure locale de Paris
    const iso = `${a}-${m.padStart(2, "0")}-${j.padStart(2, "0")}T${h.padStart(2, "0")}:${mi}:${se}`;
    return dateParis(iso);
  }
  const isoM = s.match(/^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}(?::\d{2})?))?$/);
  if (isoM) return dateParis(`${isoM[1]}T${isoM[2] ?? "12:00"}${isoM[2]?.length === 5 ? ":00" : ""}`);
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Interprète une date-heure « murale » comme une heure de Paris. */
function dateParis(local: string) {
  const naive = new Date(`${local}Z`);
  const enParis = new Date(naive.toLocaleString("en-US", { timeZone: "Europe/Paris" }));
  const enUtc = new Date(naive.toLocaleString("en-US", { timeZone: "UTC" }));
  return new Date(naive.getTime() - (enParis.getTime() - enUtc.getTime()));
}

export type AnalyseCsv = { ventes: VenteExterne[]; erreurs: string[]; lignes: number };

export function analyserCsvCaisse(texte: string, lieuId: number, canal: "boutique" | "salon" = "boutique"): AnalyseCsv {
  const lignes = texte.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  if (lignes.length < 2) return { ventes: [], erreurs: ["Le fichier ne contient aucune vente."], lignes: 0 };
  const entete = lignes[0];
  const sep = [";", "\t", ","].sort((a, b) => entete.split(b).length - entete.split(a).length)[0];
  const cols = decouper(entete, sep).map(normaliser);
  const idx = (k: string) => cols.findIndex((c) => ALIAS[k].includes(c));
  const I = Object.fromEntries(Object.keys(ALIAS).map((k) => [k, idx(k)]));
  const manquantes = ["date", "ticket", "sku", "quantite", "prix"].filter((k) => I[k] < 0);
  if (manquantes.length) return { ventes: [], erreurs: [`Colonnes manquantes : ${manquantes.join(", ")}.`], lignes: 0 };

  const erreurs: string[] = [];
  const tickets = new Map<string, VenteExterne>();
  lignes.slice(1).forEach((brut, n) => {
    const c = decouper(brut, sep);
    const no = n + 2;
    const date = lireDate(c[I.date] ?? "");
    const quantite = Number((c[I.quantite] ?? "").replace(",", "."));
    const prix = montant(c[I.prix]);
    const remise = I.remise >= 0 ? montant(c[I.remise]) : 0;
    const ticket = c[I.ticket];
    if (!date) return void erreurs.push(`Ligne ${no} : date illisible « ${c[I.date]} ».`);
    if (!ticket) return void erreurs.push(`Ligne ${no} : numéro de ticket manquant.`);
    if (!Number.isInteger(quantite) || quantite === 0) return void erreurs.push(`Ligne ${no} : quantité invalide.`);
    if (Number.isNaN(prix) || Number.isNaN(remise)) return void erreurs.push(`Ligne ${no} : montant invalide.`);
    if (quantite < 0) return void erreurs.push(`Ligne ${no} : retour d'article (quantité négative) ; saisissez-le comme annulation dans le logiciel.`);
    let v = tickets.get(ticket);
    if (!v) {
      const annule = I.annule >= 0 && /^(oui|o|yes|true|1|annul)/i.test(c[I.annule] ?? "");
      const nom = I.client >= 0 ? c[I.client] : "";
      const email = I.email >= 0 ? c[I.email] : "";
      v = {
        ref: `caisse:${lieuId}:${ticket}`, source: "caisse", strict: true, date, canal, lieuId, payee: true, annulee: annule,
        moyenPaiement: (I.paiement >= 0 && c[I.paiement]) || "Carte bancaire",
        client: nom || email ? { nom: nom || email, email: email || null } : null,
        lignes: [],
      };
      tickets.set(ticket, v);
    }
    v.lignes.push({ sku: c[I.sku] ?? "", quantite, prixUnitaireTtc: prix, remise });
  });
  return { ventes: [...tickets.values()], erreurs, lignes: lignes.length - 1 };
}
