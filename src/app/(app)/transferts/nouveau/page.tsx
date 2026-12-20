import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { lieuxActifs, lieuxVisibles } from "@/lib/queries/lieux";
import { optionsVariantes } from "@/lib/queries/catalogue";
import { PageHeader } from "@/components/ui";
import { FormulaireTransfert } from "./formulaire";

export const metadata: Metadata = { title: "Nouveau transfert" };

export default async function NouveauTransfert() {
  const user = await requirePermission("transferts");
  const [lieux, tous, variantes, stocks] = await Promise.all([lieuxVisibles(user), lieuxActifs(), optionsVariantes(), db.select().from(schema.stocks)]);
  const stock: Record<string, number> = {};
  for (const s of stocks) stock[`${s.varianteId}:${s.lieuId}`] = s.quantite;
  return (
    <>
      <Link href="/transferts" className="btn-discret -ml-3 mb-4"><ArrowLeft size={16} /> Transferts</Link>
      <PageHeader surtitre="Logistique" titre="Nouveau transfert" description="Réassort d'une boutique, dépôt chez un revendeur ou retour à l'atelier." />
      <FormulaireTransfert lieux={lieux.map((l) => ({ id: l.id, nom: l.nom, type: l.type }))} destinations={tous.map((l) => ({ id: l.id, nom: l.nom, type: l.type }))} variantes={variantes.map((v) => ({ id: v.id, label: v.label }))} stock={stock} />
    </>
  );
}
