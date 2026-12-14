import Link from "next/link";
import type { Metadata } from "next";
import { asc, eq } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { lieuxActifs } from "@/lib/queries/lieux";
import { optionsVariantes } from "@/lib/queries/catalogue";
import { PageHeader } from "@/components/ui";
import { FormulaireCommande } from "./formulaire";

export const metadata: Metadata = { title: "Nouvelle commande" };

export default async function NouvelleCommande({ searchParams }: PageProps<"/achats/nouvelle">) {
  await requirePermission("achats");
  const sp = await searchParams;
  const [fournisseurs, lieux, variantes, composants] = await Promise.all([
    db.select({ id: schema.fournisseurs.id, nom: schema.fournisseurs.nom, delaiJours: schema.fournisseurs.delaiJours }).from(schema.fournisseurs).where(eq(schema.fournisseurs.actif, true)).orderBy(asc(schema.fournisseurs.nom)),
    lieuxActifs(),
    optionsVariantes(),
    db.select({ id: schema.composants.id, nom: schema.composants.nom, unite: schema.composants.unite, cout: schema.composants.coutUnitaire, fournisseurId: schema.composants.fournisseurId })
      .from(schema.composants).where(eq(schema.composants.actif, true)).orderBy(asc(schema.composants.categorie), asc(schema.composants.nom)),
  ]);
  return (
    <>
      <Link href="/achats" className="btn-discret -ml-3 mb-4"><ArrowLeft size={16} /> Achats</Link>
      <PageHeader surtitre="Logistique" titre="Nouvelle commande fournisseur" description="Liez chaque ligne à un composant de fabrication (jus, flacons, bouchons, étuis) ou à un produit fini : il entrera en stock à la réception. Laissez-la libre pour un service ou des frais." />
      <FormulaireCommande
        fournisseurs={fournisseurs}
        fournisseurDefaut={Number(sp.fournisseur) || null}
        lieux={lieux.filter((l) => l.type !== "eshop").map((l) => ({ id: l.id, nom: l.nom, type: l.type }))}
        variantes={variantes.map((v) => ({ id: v.id, label: v.label, cout: v.coutRevient }))}
        composants={composants}
      />
    </>
  );
}
