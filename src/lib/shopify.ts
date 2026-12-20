import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { and, eq, isNotNull } from "drizzle-orm";
import { db, schema } from "@/db";
import type { VenteExterne } from "@/lib/ventes";

/**
 * Connecteur Shopify (API Admin GraphQL).
 * Configuration par variables d'environnement, à créer dans Shopify : Paramètres > Applications > Développer des applications.
 * Portées nécessaires : read_orders, read_products, read_inventory, write_inventory, read_locations.
 */
export const shopifyConfig = () => ({
  boutique: process.env.SHOPIFY_SHOP ?? "",
  jeton: process.env.SHOPIFY_ADMIN_TOKEN ?? "",
  secretWebhook: process.env.SHOPIFY_WEBHOOK_SECRET ?? "",
  version: process.env.SHOPIFY_API_VERSION ?? "2026-10",
  /** Permet de pointer vers un serveur de test */
  urlApi: process.env.SHOPIFY_API_URL ?? "",
});

export const shopifyConfigure = () => {
  const c = shopifyConfig();
  return Boolean(c.boutique && c.jeton);
};

export async function shopifyGraphql<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const c = shopifyConfig();
  if (!c.boutique || !c.jeton) throw new Error("Shopify n'est pas configuré (SHOPIFY_SHOP et SHOPIFY_ADMIN_TOKEN).");
  const url = c.urlApi || `https://${c.boutique}/admin/api/${c.version}/graphql.json`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": c.jeton },
    body: JSON.stringify({ query, variables }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Shopify a répondu ${res.status}.`);
  const json = (await res.json()) as { data?: T; errors?: { message: string }[] };
  if (json.errors?.length) throw new Error(`Shopify : ${json.errors.map((e) => e.message).join(" ; ")}`);
  return json.data as T;
}

/** Vérifie la signature HMAC d'un webhook Shopify (en-tête X-Shopify-Hmac-Sha256). */
export function verifierWebhook(corpsBrut: string, signature: string | null, secret = shopifyConfig().secretWebhook) {
  if (!secret || !signature) return false;
  const attendu = createHmac("sha256", secret).update(corpsBrut, "utf8").digest();
  const recu = Buffer.from(signature, "base64");
  return recu.length === attendu.length && timingSafeEqual(recu, attendu);
}

const centimes = (montant: string | number | null | undefined) => Math.round(Number(montant ?? 0) * 100);
const idNum = (gid: string | number) => String(gid).split("/").pop()!;

/** Trouve le lieu correspondant : boutique liée à l'emplacement POS, sinon le lieu e-shop. */
async function lieuPour(sourceName: string, locationId: string | null) {
  const lieux = await db.select().from(schema.lieux).where(eq(schema.lieux.actif, true));
  const pos = sourceName === "pos";
  if (pos && locationId) {
    const l = lieux.find((x) => x.shopifyLocationId && idNum(x.shopifyLocationId) === idNum(locationId));
    if (l) return { lieu: l, canal: l.type === "salon" ? ("salon" as const) : ("boutique" as const) };
  }
  if (pos) {
    const l = lieux.find((x) => x.type === "boutique");
    if (l) return { lieu: l, canal: "boutique" as const };
  }
  const l = lieux.find((x) => x.type === "eshop") ?? lieux[0];
  return { lieu: l, canal: "eshop" as const };
}

/** Commande au format webhook (REST, orders/create, orders/updated, orders/cancelled). */
export type CommandeWebhook = {
  id: number | string;
  name?: string;
  created_at: string;
  cancelled_at?: string | null;
  financial_status?: string | null;
  source_name?: string | null;
  location_id?: number | string | null;
  gateway?: string | null;
  payment_gateway_names?: string[];
  customer?: { first_name?: string | null; last_name?: string | null; email?: string | null } | null;
  email?: string | null;
  line_items: { sku?: string | null; quantity: number; price: string; total_discount?: string | null; discount_allocations?: { amount: string }[] }[];
};

export async function depuisWebhook(o: CommandeWebhook): Promise<VenteExterne> {
  const { lieu, canal } = await lieuPour(o.source_name ?? "web", o.location_id ? String(o.location_id) : null);
  const nom = [o.customer?.first_name, o.customer?.last_name].filter(Boolean).join(" ");
  const email = o.customer?.email ?? o.email ?? null;
  return {
    ref: `shopify:${idNum(o.id)}`,
    source: "shopify",
    date: new Date(o.created_at),
    canal,
    lieuId: lieu.id,
    client: nom || email ? { nom: nom || email!, email } : null,
    moyenPaiement: libellePaiement(o.payment_gateway_names?.[0] ?? o.gateway ?? (canal === "eshop" ? "shopify_payments" : "")),
    payee: ["paid", "partially_refunded", "refunded"].includes(o.financial_status ?? "paid"),
    annulee: Boolean(o.cancelled_at) || o.financial_status === "voided",
    remboursee: o.financial_status === "refunded",
    remboursementPartiel: o.financial_status === "partially_refunded",
    lignes: o.line_items.map((l) => ({
      sku: l.sku ?? "",
      quantite: l.quantity,
      prixUnitaireTtc: centimes(l.price),
      remise: l.discount_allocations?.length ? l.discount_allocations.reduce((s, d) => s + centimes(d.amount), 0) : centimes(l.total_discount),
    })),
  };
}

function libellePaiement(g: string) {
  const x = g.toLowerCase();
  if (x.includes("shopify_payments") || x === "") return "Shopify Payments";
  if (x.includes("cash") || x.includes("espèces")) return "Espèces";
  if (x.includes("paypal")) return "PayPal";
  if (x.includes("card") || x.includes("carte")) return "Carte bancaire";
  return g;
}

/** Commande au format GraphQL. */
type CommandeGql = {
  id: string; name: string; createdAt: string; cancelledAt: string | null; displayFinancialStatus: string | null; sourceName: string | null;
  paymentGatewayNames: string[]; retailLocation: { id: string } | null;
  customer: { displayName: string | null; defaultEmailAddress: { emailAddress: string | null } | null } | null;
  lineItems: { nodes: { sku: string | null; quantity: number; originalUnitPriceSet: { shopMoney: { amount: string } }; totalDiscountSet: { shopMoney: { amount: string } } }[] };
};

const REQUETE_COMMANDES = `query Commandes($first: Int!, $after: String, $query: String) {
  orders(first: $first, after: $after, query: $query, sortKey: UPDATED_AT) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id name createdAt cancelledAt displayFinancialStatus sourceName paymentGatewayNames
      retailLocation { id }
      customer { displayName defaultEmailAddress { emailAddress } }
      lineItems(first: 100) { nodes { sku quantity originalUnitPriceSet { shopMoney { amount } } totalDiscountSet { shopMoney { amount } } } }
    }
  }
}`;

/** Récupère les commandes modifiées depuis une date (pagination incluse). */
export async function commandesDepuis(depuis: Date, max = 1000): Promise<VenteExterne[]> {
  const ventes: VenteExterne[] = [];
  let after: string | null = null;
  do {
    const data: { orders: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: CommandeGql[] } } =
      await shopifyGraphql(REQUETE_COMMANDES, { first: 100, after, query: `updated_at:>='${depuis.toISOString()}'` });
    for (const o of data.orders.nodes) {
      ventes.push(await depuisWebhook({
        id: o.id, name: o.name, created_at: o.createdAt, cancelled_at: o.cancelledAt,
        financial_status: o.displayFinancialStatus?.toLowerCase() ?? null, source_name: o.sourceName,
        location_id: o.retailLocation?.id ?? null, payment_gateway_names: o.paymentGatewayNames,
        customer: o.customer ? { first_name: o.customer.displayName, email: o.customer.defaultEmailAddress?.emailAddress } : null,
        line_items: o.lineItems.nodes.map((l) => ({ sku: l.sku, quantity: l.quantity, price: l.originalUnitPriceSet.shopMoney.amount, total_discount: l.totalDiscountSet.shopMoney.amount })),
      }));
    }
    after = data.orders.pageInfo.hasNextPage ? data.orders.pageInfo.endCursor : null;
  } while (after && ventes.length < max);
  return ventes;
}

/** Relie les déclinaisons du catalogue aux variantes Shopify par SKU. */
export async function lierCatalogue() {
  let after: string | null = null;
  let liees = 0;
  const inconnus: string[] = [];
  do {
    const data: { productVariants: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: { id: string; sku: string | null; inventoryItem: { id: string } }[] } } =
      await shopifyGraphql(`query Variantes($after: String) { productVariants(first: 250, after: $after) { pageInfo { hasNextPage endCursor } nodes { id sku inventoryItem { id } } } }`, { after });
    for (const v of data.productVariants.nodes) {
      const sku = v.sku?.trim().toUpperCase();
      if (!sku) continue;
      const r = await db.update(schema.variantes).set({ shopifyVariantId: v.id, shopifyInventoryItemId: v.inventoryItem.id })
        .where(eq(schema.variantes.sku, sku)).returning({ id: schema.variantes.id });
      if (r.length) liees++; else inconnus.push(sku);
    }
    after = data.productVariants.pageInfo.hasNextPage ? data.productVariants.pageInfo.endCursor : null;
  } while (after);
  return { liees, inconnus };
}

/** Envoie à Shopify le stock du lieu e-shop (le logiciel fait foi). */
export async function envoyerStock() {
  const [eshop] = await db.select().from(schema.lieux).where(and(eq(schema.lieux.type, "eshop"), eq(schema.lieux.actif, true)));
  if (!eshop?.shopifyLocationId) throw new Error("Renseignez l'identifiant d'emplacement Shopify du lieu e-shop dans Paramètres > Lieux.");
  const rows = await db.select({ item: schema.variantes.shopifyInventoryItemId, quantite: schema.stocks.quantite })
    .from(schema.variantes)
    .leftJoin(schema.stocks, and(eq(schema.stocks.varianteId, schema.variantes.id), eq(schema.stocks.lieuId, eshop.id)))
    .where(isNotNull(schema.variantes.shopifyInventoryItemId));
  const location = eshop.shopifyLocationId.startsWith("gid://") ? eshop.shopifyLocationId : `gid://shopify/Location/${eshop.shopifyLocationId}`;
  let envoyes = 0;
  const erreurs: string[] = [];
  for (let i = 0; i < rows.length; i += 100) {
    const lot = rows.slice(i, i + 100);
    const data: { inventorySetQuantities: { userErrors: { message: string }[] } } = await shopifyGraphql(
      `mutation Stock($input: InventorySetQuantitiesInput!, $key: String!) {
        inventorySetQuantities(input: $input) @idempotent(key: $key) { userErrors { code field message } }
      }`,
      {
        key: randomUUID(),
        input: {
          name: "available",
          reason: "correction",
          referenceDocumentUri: `gamalion://stock/${new Date().toISOString()}`,
          quantities: lot.map((r) => ({ inventoryItemId: r.item, locationId: location, quantity: Math.max(0, r.quantite ?? 0), changeFromQuantity: null })),
        },
      },
    );
    erreurs.push(...data.inventorySetQuantities.userErrors.map((e) => e.message));
    envoyes += lot.length;
  }
  return { envoyes, erreurs };
}
