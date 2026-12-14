const euro = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const euroRond = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const nombre = new Intl.NumberFormat("fr-FR");
const pct = new Intl.NumberFormat("fr-FR", { style: "percent", maximumFractionDigits: 1 });

/** Montant en centimes → « 1 234,50 € » */
export const eur = (centimes: number) => euro.format(centimes / 100);
/** Montant en centimes → « 1 235 € » */
export const eur0 = (centimes: number) => euroRond.format(centimes / 100);
export const num = (n: number) => nombre.format(n);
export const percent = (ratio: number) => pct.format(ratio);

const TZ = "Europe/Paris";
export const dateCourte = (d: Date | string) =>
  new Date(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric", timeZone: TZ });
export const dateHeure = (d: Date | string) =>
  new Date(d).toLocaleString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: TZ });

/** « 12,50 » ou « 12.5 » → 1250 centimes */
export function parseEuros(v: FormDataEntryValue | null): number {
  if (v == null) return 0;
  const n = Number(String(v).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

export const TVA = 0.2;
export const htDepuisTtc = (ttc: number) => Math.round(ttc / (1 + TVA));

export const CANAL_LABELS = { boutique: "Boutique", eshop: "E-shop", revendeur: "Revendeurs", salon: "Salons" } as const;
export const LIEU_TYPE_LABELS = {
  boutique: "Boutique",
  atelier: "Atelier",
  reserve: "Réserve",
  eshop: "E-shop",
  depot_revendeur: "Dépôt revendeur",
  salon: "Salon",
} as const;
export const MOUVEMENT_LABELS = {
  vente: "Vente",
  retour: "Retour",
  achat: "Réception achat",
  transfert_sortie: "Transfert sortant",
  transfert_entree: "Transfert entrant",
  ajustement: "Ajustement",
  echantillon: "Échantillons offerts",
  production: "Conditionnement",
  inventaire: "Inventaire",
} as const;

export const STATUT_VENTE = {
  payee: { label: "Payée", ton: "vert" },
  a_payer: { label: "À encaisser", ton: "ambre" },
  annulee: { label: "Annulée", ton: "rouge" },
} as const;
export const SOURCE_LABELS: Record<string, string> = { caisse: "Caisse", shopify: "Shopify", manuel: "Saisie", depot: "Relevé de dépôt-vente" };
export const MOYENS_PAIEMENT = ["Carte bancaire", "Espèces", "Virement", "Chèque", "Shopify Payments"];

/** Coûts de composants : stockés en centièmes de centime (1 € = 10 000), pour les petites unités (ml). */
const euroPrecis = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 4 });
export const eurPrecis = (centiemesDeCentime: number) => euroPrecis.format(centiemesDeCentime / 10000);
export function parseEurosPrecis(v: FormDataEntryValue | null): number {
  const n = Number(String(v ?? "").replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? Math.round(n * 10000) : NaN;
}

export const CATEGORIE_COMPOSANT = {
  jus: "Jus et concentrés",
  flacon: "Flacons",
  bouchon: "Bouchons et capots",
  etui: "Étuis",
  coffret: "Coffrets",
  etiquette: "Étiquettes",
  autre: "Autres",
} as const;

export const MOUVEMENT_COMPOSANT: Record<string, string> = {
  reception: "Réception fournisseur",
  fabrication: "Consommé en fabrication",
  inventaire: "Inventaire",
  ajustement: "Ajustement",
  perte: "Perte ou casse",
  transfert: "Transfert",
};

/** « pièce » s'affiche « u. » dans les quantités (20 u., 2 040 ml). */
export const unite = (u: string) => (u === "pièce" ? "u." : u);

export const TYPE_DOCUMENT: Record<string, string> = {
  devis: "Devis",
  bon_commande: "Bon de commande",
  confirmation: "Confirmation",
  bon_livraison: "Bon de livraison",
  facture: "Facture",
  fiche_technique: "Fiche technique, IFRA, FDS",
  certificat: "Certificat",
  autre: "Autre",
};
export const taille = (o: number) => (o < 1024 * 1024 ? `${Math.max(1, Math.round(o / 1024))} Ko` : `${(o / 1024 / 1024).toFixed(1).replace(".", ",")} Mo`);
