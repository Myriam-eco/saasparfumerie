import Link from "next/link";
import type { Metadata } from "next";
import { asc, eq } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { Carte, PageHeader } from "@/components/ui";
import { FormAction } from "@/components/form-action";
import { creerComposant } from "@/actions/production";
import { ChampsComposant } from "../champs";

export const metadata: Metadata = { title: "Nouveau composant" };

export default async function NouveauComposant() {
  await requirePermission("production");
  const fournisseurs = await db.select({ id: schema.fournisseurs.id, nom: schema.fournisseurs.nom }).from(schema.fournisseurs).where(eq(schema.fournisseurs.actif, true)).orderBy(asc(schema.fournisseurs.nom));
  return (
    <>
      <Link href="/production/composants" className="btn-discret -ml-3 mb-4"><ArrowLeft size={16} /> Composants</Link>
      <PageHeader surtitre="Production" titre="Nouveau composant" description="Jus, flacon, bouchon, étui, étiquette… tout ce qui entre dans la fabrication d'un produit fini." />
      <Carte className="max-w-2xl">
        <FormAction action={creerComposant} bouton="Créer le composant">
          <ChampsComposant fournisseurs={fournisseurs} />
        </FormAction>
      </Carte>
    </>
  );
}
