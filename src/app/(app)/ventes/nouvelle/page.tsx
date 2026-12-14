import Link from "next/link";
import type { Metadata } from "next";
import { asc } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { lieuxVisibles } from "@/lib/queries/lieux";
import { optionsVariantes } from "@/lib/queries/catalogue";
import { PageHeader } from "@/components/ui";
import { FormulaireVente } from "./formulaire";

export const metadata: Metadata = { title: "Nouvelle vente" };

export default async function NouvelleVente() {
  const user = await requirePermission("ventes_creer");
  const [lieux, variantes, clients, stocks] = await Promise.all([
    lieuxVisibles(user),
    optionsVariantes(),
    db.select({ id: schema.clients.id, nom: schema.clients.nom, estRevendeur: schema.clients.estRevendeur }).from(schema.clients).orderBy(asc(schema.clients.nom)),
    db.select().from(schema.stocks),
  ]);
  const stockParLieu: Record<string, number> = {};
  for (const s of stocks) stockParLieu[`${s.varianteId}:${s.lieuId}`] = s.quantite;
  const lieuxVente = lieux.filter((l) => l.type !== "depot_revendeur");
  const defaut = lieuxVente.find((l) => user.lieuIds.includes(l.id)) ?? lieuxVente.find((l) => l.type === "boutique") ?? lieuxVente[0];

  return (
    <>
      <Link href="/ventes" className="btn-discret -ml-3 mb-4"><ArrowLeft size={16} /> Ventes</Link>
      <PageHeader
        surtitre="Commerce"
        titre="Nouvelle vente"
        description="Pour les ventes aux revendeurs et les ventes hors caisse. Les ventes boutique arrivent de la caisse certifiée, les commandes e-shop de Shopify."
      />
      <FormulaireVente
        lieux={lieuxVente.map((l) => ({ id: l.id, nom: l.nom, type: l.type }))}
        lieuDefaut={defaut?.id ?? 0}
        variantes={variantes.map((v) => ({ id: v.id, label: v.label, sku: v.sku, prixTtc: v.prixTtc, prixRevendeurHt: v.prixRevendeurHt }))}
        clients={clients}
        stock={stockParLieu}
        remiseLibre={user.role !== "conseiller"}
      />
    </>
  );
}
