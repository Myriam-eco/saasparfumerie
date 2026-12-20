import type { Metadata } from "next";
import { inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { optionsVariantes } from "@/lib/queries/catalogue";
import { PageHeader } from "@/components/ui";
import { FormulaireDevis } from "./formulaire";

export const metadata: Metadata = { title: "Nouveau devis" };

export default async function NouveauDevisPage({ searchParams }: PageProps<"/hotels/devis/nouveau">) {
  await requirePermission("b2b");
  const sp = (await searchParams) as Record<string, string | undefined>;
  const [clients, variantes] = await Promise.all([
    db.select({ id: schema.clients.id, nom: schema.clients.nom, type: schema.clients.type }).from(schema.clients).where(inArray(schema.clients.type, ["hotel", "revendeur", "entreprise"])).orderBy(schema.clients.nom),
    optionsVariantes(),
  ]);
  return (
    <>
      <PageHeader surtitre="Hôtels et devis" titre="Nouveau devis" description="Le prix proposé par défaut est le tarif professionnel HT de chaque article. Vous pouvez ajouter des prestations libres (installation, personnalisation)." />
      <FormulaireDevis clients={clients} variantes={variantes} clientDefaut={Number(sp.client) || null} />
    </>
  );
}
