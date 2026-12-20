import "server-only";

/** Modèle de relevé à envoyer aux revendeurs sans connexion directe. */
export const MODELE_RELEVE = [
  "sku;produit;vendus;stock_restant",
  "GAM-HDO-100;Héritage d'Or 100 ml;3;5",
  "GAM-TOM-15;Tombouctou 15 ml;6;2",
].join("\n");

const ALIAS: Record<string, string[]> = {
  sku: ["sku", "reference", "ref", "code_article", "code", "article_ref"],
  ean: ["ean", "ean13", "code_barre", "gencod", "barcode"],
  vendus: ["vendus", "quantite_vendue", "ventes", "qte_vendue", "sold", "quantite", "qte"],
  stock: ["stock_restant", "stock", "reste", "en_stock", "inventaire", "stock_final"],
};
const normaliser = (s: string) => s.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\s°.'-]+/g, "_");
const entier = (s: string | undefined) => {
  if (s == null || s.trim() === "") return null;
  const n = Number(s.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? Math.round(n) : NaN;
};

export type LigneReleve = { varianteId: number; sku: string; vendus: number; stock: number | null };

export type Correspondance = { entete: number; sku: number; ean: number; vendus: number; stock: number };

/** Repère la ligne d'en-têtes et les colonnes utiles d'après leur nom (-1 si absente). */
export function detecterColonnes(tableau: string[][]): Correspondance | null {
  const entete = tableau.findIndex((l) => l.some((c) => Object.values(ALIAS).flat().includes(normaliser(c))));
  if (entete < 0) return null;
  const entetes = tableau[entete].map(normaliser);
  const col = (k: string) => entetes.findIndex((e) => ALIAS[k].includes(e));
  return { entete, sku: col("sku"), ean: col("ean"), vendus: col("vendus"), stock: col("stock") };
}

/** Analyse le tableau du revendeur : colonnes repérées par leur nom ou choisies à l'aperçu, articles rapprochés par SKU ou EAN. */
export function analyserReleve(tableau: string[][], catalogue: { id: number; sku: string; ean: string | null }[], choix?: Correspondance | null) {
  const erreurs: string[] = [];
  const c = choix ?? detecterColonnes(tableau);
  if (!c) return { lignes: [], erreurs: ["En-têtes introuvables : il faut au moins une colonne « sku » (ou « ean ») et une colonne « vendus »."], inconnus: [] };
  const { entete: debut, sku: iSku, ean: iEan, vendus: iVendus, stock: iStock } = c;
  if ((iSku < 0 && iEan < 0) || iVendus < 0) return { lignes: [], erreurs: ["Colonnes « sku » (ou « ean ») et « vendus » obligatoires."], inconnus: [] };
  const parSku = new Map(catalogue.map((v) => [v.sku.toUpperCase(), v]));
  const parEan = new Map(catalogue.filter((v) => v.ean).map((v) => [v.ean!, v]));
  const lignes = new Map<number, LigneReleve>();
  const inconnus: string[] = [];
  tableau.slice(debut + 1).forEach((l, i) => {
    const sku = iSku >= 0 ? (l[iSku] ?? "").trim().toUpperCase() : "";
    const ean = iEan >= 0 ? (l[iEan] ?? "").replace(/\s/g, "") : "";
    if (!sku && !ean) return;
    const v = parSku.get(sku) ?? parEan.get(ean);
    if (!v) { inconnus.push(sku || ean); return; }
    const vendus = entier(l[iVendus]) ?? 0;
    const stock = iStock >= 0 ? entier(l[iStock]) : null;
    if (Number.isNaN(vendus) || vendus < 0 || (stock != null && (Number.isNaN(stock) || stock < 0))) { erreurs.push(`Ligne ${debut + i + 2} : quantité illisible.`); return; }
    const e = lignes.get(v.id);
    if (e) { e.vendus += vendus; if (stock != null) e.stock = (e.stock ?? 0) + stock; }
    else lignes.set(v.id, { varianteId: v.id, sku: v.sku, vendus, stock });
  });
  return { lignes: [...lignes.values()], erreurs, inconnus };
}
