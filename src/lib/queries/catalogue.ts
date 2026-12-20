import "server-only";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";

/** Déclinaisons actives, pour les listes de choix (vente, transfert, achat). */
export async function optionsVariantes() {
  const rows = await db
    .select({
      id: schema.variantes.id, sku: schema.variantes.sku, ean: schema.variantes.ean, format: schema.variantes.format, prixTtc: schema.variantes.prixTtc,
      prixRevendeurHt: schema.variantes.prixRevendeurHt, coutRevient: schema.variantes.coutRevient, produit: schema.produits.nom, gamme: schema.gammes.nom,
    })
    .from(schema.variantes)
    .innerJoin(schema.produits, eq(schema.produits.id, schema.variantes.produitId))
    .leftJoin(schema.gammes, eq(schema.gammes.id, schema.produits.gammeId))
    .where(eq(schema.variantes.actif, true))
    .orderBy(asc(schema.gammes.ordre), asc(schema.produits.nom), asc(schema.variantes.prixTtc));
  return rows.map((r) => ({ ...r, label: `${r.produit} · ${r.format}` }));
}
export type OptionVariante = Awaited<ReturnType<typeof optionsVariantes>>[number];
