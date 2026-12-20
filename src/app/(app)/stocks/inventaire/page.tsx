import type { Metadata } from "next";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePermission } from "@/lib/guard";
import { lieuxVisibles } from "@/lib/queries/lieux";
import { PageHeader } from "@/components/ui";
import { Filtres } from "@/components/filtres";
import { FormulaireInventaire } from "./formulaire";

export const metadata: Metadata = { title: "Inventaire rapide" };

export default async function InventairePage({ searchParams }: PageProps<"/stocks/inventaire">) {
  const user = await requirePermission("stocks_ajuster");
  const sp = (await searchParams) as Record<string, string | undefined>;
  const lieux = (await lieuxVisibles(user)).filter((l) => l.type !== "eshop");
  const lieu = lieux.find((l) => l.id === Number(sp.lieu)) ?? lieux[0];
  const gamme = Number(sp.gamme) || null;
  const pilote = sp.selection === "suivi";
  const [articles, gammes] = await Promise.all([
    db.execute<{ id: number; label: string; sku: string; ean: string | null; stock: number }>(sql`
      select v.id, p.nom || ' · ' || v.format label, v.sku, v.ean, coalesce(s.quantite, 0)::int stock
      from variantes v join produits p on p.id = v.produit_id left join gammes g on g.id = p.gamme_id
      left join stocks s on s.variante_id = v.id and s.lieu_id = ${lieu?.id ?? 0}
      where v.actif and not exists (select 1 from nomenclatures n where n.kit_variante_id = v.id)
        and (${gamme}::int is null or p.gamme_id = ${gamme}) and (${pilote}::boolean is false or v.pilote)
      order by g.ordre nulls last, p.nom, v.prix_ttc desc`),
    db.execute<{ id: number; nom: string }>(sql`select id, nom from gammes order by ordre`),
  ]);
  return (
    <>
      <PageHeader surtitre="Logistique" titre="Inventaire rapide" description="Comptez un rayon, une gamme ou tout le lieu : tapez les quantités ou scannez chaque article (chaque lecture ajoute 1). Seuls les articles comptés sont mis à jour, en une seule fois." />
      <Filtres selects={[
        { name: "lieu", label: lieux[0]?.nom ?? "Lieu", options: lieux.slice(1).map((l) => ({ value: String(l.id), label: l.nom })) },
        { name: "gamme", label: "Toutes les gammes", options: gammes.map((g) => ({ value: String(g.id), label: g.nom })) },
        { name: "selection", label: "Tout le catalogue", options: [{ value: "suivi", label: "Références en suivi rapproché" }] },
      ]} />
      {lieu ? <FormulaireInventaire key={`${lieu.id}-${gamme}-${pilote}`} lieuId={lieu.id} articles={articles} /> : <p>Aucun lieu.</p>}
    </>
  );
}
