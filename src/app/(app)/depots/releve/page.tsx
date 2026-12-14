import Link from "next/link";
import type { Metadata } from "next";
import { sql } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { db } from "@/db";
import { requirePermission } from "@/lib/guard";
import { PageHeader, Vide } from "@/components/ui";
import { FormulaireReleve } from "./formulaire";

export const metadata: Metadata = { title: "Relevé de dépôt-vente" };

export default async function RelevePage({ searchParams }: PageProps<"/depots/releve">) {
  await requirePermission("depots");
  const sp = (await searchParams) as Record<string, string | undefined>;
  const depots = await db.execute<{ id: number; nom: string; revendeur: string | null }>(sql`
    select l.id, l.nom, c.nom revendeur from lieux l left join clients c on c.id = l.client_id where l.type = 'depot_revendeur' and l.actif order by l.nom`);
  const stocks = await db.execute<{ lieu_id: number; variante_id: number; label: string; quantite: number; prix: number | null }>(sql`
    select s.lieu_id, v.id variante_id, p.nom || ' · ' || v.format label, s.quantite, v.prix_revendeur_ht prix
    from stocks s join variantes v on v.id = s.variante_id join produits p on p.id = v.produit_id join lieux l on l.id = s.lieu_id
    where l.type = 'depot_revendeur' and s.quantite > 0 order by p.nom, v.prix_ttc desc`);
  return (
    <>
      <Link href="/depots" className="btn-discret -ml-3 mb-4"><ArrowLeft size={16} /> Revendeurs et dépôts</Link>
      <PageHeader surtitre="Dépôt-vente" titre="Relevé des ventes d'un dépôt" description="Saisissez ce que le revendeur a vendu depuis le dernier relevé : la facture est créée au prix revendeur et le stock du dépôt diminue d'autant." />
      {depots.length === 0 ? <Vide titre="Aucun dépôt" /> : (
        <FormulaireReleve depots={depots.map((d) => ({ ...d }))} stocks={stocks.map((s) => ({ ...s }))} lieuInitial={Number(sp.lieu) || depots[0].id} />
      )}
    </>
  );
}
