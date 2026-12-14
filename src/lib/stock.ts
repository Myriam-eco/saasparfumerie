import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { schema, type Tx } from "@/db";

type TypeMouvement = (typeof schema.mouvementTypeEnum.enumValues)[number];

export type Mouvement = {
  varianteId: number;
  lieuId: number;
  /** Positif = entrée, négatif = sortie */
  quantite: number;
  type: TypeMouvement;
  reference?: string | null;
  motif?: string | null;
  userId?: number | null;
  date?: Date;
};

/** Enregistre un mouvement et met à jour le stock du lieu, dans la transaction fournie. */
export async function appliquerMouvement(tx: Tx, m: Mouvement) {
  if (m.quantite === 0) return;
  await tx.insert(schema.mouvements).values({
    varianteId: m.varianteId,
    lieuId: m.lieuId,
    quantite: m.quantite,
    type: m.type,
    reference: m.reference ?? null,
    motif: m.motif ?? null,
    userId: m.userId ?? null,
    ...(m.date ? { date: m.date } : {}),
  });
  await tx
    .insert(schema.stocks)
    .values({ varianteId: m.varianteId, lieuId: m.lieuId, quantite: m.quantite })
    .onConflictDoUpdate({
      target: [schema.stocks.varianteId, schema.stocks.lieuId],
      set: { quantite: sql`${schema.stocks.quantite} + ${m.quantite}` },
    });
}

/**
 * Sortie de stock pour une vente : un coffret composé consomme ses composants,
 * et chaque parfum vendu (15 ml et plus) entraîne la sortie des 2 échantillons de 2 ml offerts.
 */
export async function sortieVente(
  tx: Tx,
  params: { varianteId: number; quantite: number; lieuId: number; reference: string; userId?: number | null; date?: Date; type?: "vente" | "retour"; echantillons?: boolean },
) {
  const signe = params.type === "retour" ? 1 : -1;
  const type = params.type ?? "vente";
  const composants = await tx
    .select()
    .from(schema.nomenclatures)
    .where(eq(schema.nomenclatures.kitVarianteId, params.varianteId));

  if (composants.length > 0) {
    for (const c of composants) {
      await appliquerMouvement(tx, {
        varianteId: c.composantVarianteId,
        lieuId: params.lieuId,
        quantite: signe * c.quantite * params.quantite,
        type,
        reference: params.reference,
        motif: "Composant de coffret",
        userId: params.userId,
        date: params.date,
      });
    }
  } else {
    await appliquerMouvement(tx, {
      varianteId: params.varianteId,
      lieuId: params.lieuId,
      quantite: signe * params.quantite,
      type,
      reference: params.reference,
      userId: params.userId,
      date: params.date,
    });
  }

  // Les ventes aux revendeurs (B2B) ne donnent pas lieu aux échantillons offerts au client final
  if (type === "vente" && params.echantillons !== false) {
    const echantillon = await echantillonAssocie(tx, params.varianteId);
    if (echantillon) {
      await appliquerMouvement(tx, {
        varianteId: echantillon,
        lieuId: params.lieuId,
        quantite: -2 * params.quantite,
        type: "echantillon",
        reference: params.reference,
        motif: "2 échantillons offerts par parfum",
        userId: params.userId,
        date: params.date,
      });
    }
  }
}

/** Variante 2 ml du même parfum, si la variante vendue est un flacon de 15 ml ou plus. */
async function echantillonAssocie(tx: Tx, varianteId: number): Promise<number | null> {
  const [v] = await tx
    .select({ produitId: schema.variantes.produitId, ml: schema.variantes.contenanceMl, type: schema.produits.type })
    .from(schema.variantes)
    .innerJoin(schema.produits, eq(schema.produits.id, schema.variantes.produitId))
    .where(eq(schema.variantes.id, varianteId));
  if (!v || v.type !== "parfum" || !v.ml || v.ml < 15) return null;
  const [e] = await tx
    .select({ id: schema.variantes.id })
    .from(schema.variantes)
    .where(and(eq(schema.variantes.produitId, v.produitId), eq(schema.variantes.contenanceMl, 2)));
  return e?.id ?? null;
}

export async function stockDisponible(tx: Tx, lieuId: number, varianteIds: number[]) {
  if (varianteIds.length === 0) return new Map<number, number>();
  const rows = await tx
    .select()
    .from(schema.stocks)
    .where(and(eq(schema.stocks.lieuId, lieuId), inArray(schema.stocks.varianteId, varianteIds)));
  return new Map(rows.map((r) => [r.varianteId, r.quantite]));
}

/** Prochain numéro de pièce : PREFIXE-AAAA-00001 */
export async function prochainNumero(tx: Tx, prefixe: "V" | "CA" | "TR", table: "ventes" | "commandes_achat" | "transferts") {
  const annee = new Date().getFullYear();
  const motif = `${prefixe}-${annee}-%`;
  const res = await tx.execute<{ n: number }>(
    sql`select count(*)::int as n from ${sql.identifier(table)} where numero like ${motif}`,
  );
  const n = Number(res[0]?.n ?? 0) + 1;
  return `${prefixe}-${annee}-${String(n).padStart(5, "0")}`;
}
