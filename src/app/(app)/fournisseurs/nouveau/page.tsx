import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import { requirePermission } from "@/lib/guard";
import { Carte, PageHeader } from "@/components/ui";
import { FormAction } from "@/components/form-action";
import { ChampsFournisseur } from "@/components/champs-fournisseur";
import { creerFournisseur } from "@/actions/achats";

export const metadata: Metadata = { title: "Nouveau fournisseur" };

export default async function NouveauFournisseur() {
  await requirePermission("fournisseurs");
  return (
    <>
      <Link href="/fournisseurs" className="btn-discret -ml-3 mb-4"><ArrowLeft size={16} /> Fournisseurs</Link>
      <PageHeader surtitre="Logistique" titre="Nouveau fournisseur" />
      <Carte className="max-w-3xl"><FormAction action={creerFournisseur} bouton="Créer le fournisseur"><ChampsFournisseur /></FormAction></Carte>
    </>
  );
}
