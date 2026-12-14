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
  const [fournisseurs, lieux, variantes] = await Promise.all([
    db.select({ id: schema.fournisseurs.id, nom: schema.fournisseurs.nom, delaiJours: schema.fournisseurs.delaiJours }).from(schema.fournisseurs).where(eq(schema.fournisseurs.actif, true)).orderBy(asc(schema.fournisseurs.nom)),
    lieuxActifs(),
    optionsVariantes(),
  ]);
  return (
    <>
      <Link href="/achats" className="btn-discret -ml-3 mb-4"><ArrowLeft size={16} /> Achats</Link>
      <PageHeader surtitre="Logistique" titre="Nouvelle commande fournisseur" description="Liez une ligne à un article du catalogue pour qu'il entre en stock à la réception ; laissez-la libre pour un composant ou un service." />
      <FormulaireCommande
        fournisseurs={fournisseurs}
        fournisseurDefaut={Number(sp.fournisseur) || null}
        lieux={lieux.filter((l) => l.type !== "eshop").map((l) => ({ id: l.id, nom: l.nom, type: l.type }))}
        variantes={variantes.map((v) => ({ id: v.id, label: v.label, cout: v.coutRevient }))}
      />
    </>
  );
}
