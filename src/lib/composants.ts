import "server-only";
import { inArray, and, eq, sql } from "drizzle-orm";
import { schema, type Tx } from "@/db";

export type MouvementComposant = {
  composantId: number;
  lieuId: number;
  /** Positif = entrée, négatif = sortie, en unité de base (ml, g ou pièce) */
  quantite: number;
  type: "reception" | "fabrication" | "inventaire" | "ajustement" | "perte";
  reference?: string | null;
  userId?: number | null;
};

/** Enregistre un mouvement de composant et met à jour son stock dans le lieu. */
export async function appliquerMouvementComposant(tx: Tx, m: MouvementComposant) {
  if (m.quantite === 0) return;
  await tx.insert(schema.mouvementsComposants).values({
    composantId: m.composantId, lieuId: m.lieuId, quantite: m.quantite, type: m.type, reference: m.reference ?? null, userId: m.userId ?? null,
  });
  await tx
    .insert(schema.stocksComposants)
    .values({ composantId: m.composantId, lieuId: m.lieuId, quantite: m.quantite })
    .onConflictDoUpdate({
      target: [schema.stocksComposants.composantId, schema.stocksComposants.lieuId],
      set: { quantite: sql`${schema.stocksComposants.quantite} + ${m.quantite}` },
    });
}

/** Stock de composants dans un lieu, verrouillé pour la transaction. */
export async function stockComposants(tx: Tx, lieuId: number, ids: number[]) {
  if (ids.length === 0) return new Map<number, number>();
  const rows = await tx
    .select({ id: schema.stocksComposants.composantId, q: schema.stocksComposants.quantite })
    .from(schema.stocksComposants)
    .where(and(eq(schema.stocksComposants.lieuId, lieuId), inArray(schema.stocksComposants.composantId, ids)))
    .for("update");
  return new Map(rows.map((r) => [r.id, r.q]));
}

/** Numéro de lot lisible : SKU court + AAMM + rang du mois, ex. HDO100-2612-02. */
export async function prochainNumeroLot(tx: Tx, sku: string, date: string) {
  const court = sku.replace(/^GAM-/, "").replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 14);
  const prefixe = `${court}-${date.slice(2, 4)}${date.slice(5, 7)}-`;
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${prefixe}))`);
  const res = await tx.execute<{ n: number }>(sql`select count(*)::int n from lots where numero like ${prefixe + "%"}`);
  return `${prefixe}${String(Number(res[0]?.n ?? 0) + 1).padStart(2, "0")}`;
}
