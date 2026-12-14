import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { sql } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { db } from "@/db";
import { requirePermission } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { PageHeader } from "@/components/ui";
import { EditeurRecette } from "./editeur";

export const metadata: Metadata = { title: "Recette" };

export default async function RecettePage({ params }: PageProps<"/production/recettes/[id]">) {
  const user = await requirePermission("production");
  const id = Number((await params).id);
  const [v] = await db.execute<{ id: number; produit: string; format: string; sku: string; cout_revient: number }>(sql`
    select v.id, p.nom produit, v.format, v.sku, v.cout_revient from variantes v join produits p on p.id = v.produit_id where v.id = ${id}`);
  if (!v) notFound();
  const [lignes, composants] = await Promise.all([
    db.execute<{ composant_id: number; quantite: number }>(sql`select composant_id, quantite from recettes where variante_id = ${id}`),
    db.execute<{ id: number; nom: string; unite: string; cout: number; categorie: string }>(sql`select id, nom, unite, cout_unitaire cout, categorie from composants where actif order by categorie, nom`),
  ]);
  return (
    <>
      <Link href="/production/recettes" className="btn-discret -ml-3 mb-4"><ArrowLeft size={16} /> Recettes</Link>
      <PageHeader surtitre={`Recette · ${v.sku}`} titre={`${v.produit} ${v.format}`} description="Composants consommés pour fabriquer une unité. Prévoyez quelques pourcents de jus en plus pour la perte au remplissage." />
      <EditeurRecette
        varianteId={v.id}
        initiales={lignes.map((l) => ({ composantId: l.composant_id, quantite: l.quantite }))}
        composants={composants}
        voirCouts={can(user.role, "voir_marges")}
        coutFiche={v.cout_revient}
      />
    </>
  );
}
