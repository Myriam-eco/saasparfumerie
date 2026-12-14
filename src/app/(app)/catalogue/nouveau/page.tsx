import Link from "next/link";
import type { Metadata } from "next";
import { asc } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { Carte, PageHeader } from "@/components/ui";
import { FormAction } from "@/components/form-action";
import { ChampsProduit, ChampsVariante } from "@/components/champs-produit";
import { creerProduit } from "@/actions/catalogue";

export const metadata: Metadata = { title: "Nouveau produit" };

export default async function NouveauProduit() {
  await requirePermission("catalogue_modifier");
  const gammes = await db.select().from(schema.gammes).orderBy(asc(schema.gammes.ordre));
  return (
    <>
      <Link href="/catalogue" className="btn-discret -ml-3 mb-4"><ArrowLeft size={16} /> Catalogue</Link>
      <PageHeader surtitre="Catalogue" titre="Nouveau produit" description="Créez la fiche et sa première déclinaison ; les autres formats s'ajoutent ensuite." />
      <Carte>
        <FormAction action={creerProduit} bouton="Créer le produit">
          <ChampsProduit gammes={gammes} />
          <p className="mb-3 mt-6 text-sm font-medium">Première déclinaison</p>
          <ChampsVariante marges />
        </FormAction>
      </Carte>
    </>
  );
}
