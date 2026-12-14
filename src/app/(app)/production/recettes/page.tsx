import Link from "next/link";
import type { Metadata } from "next";
import { requirePermission } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { eur, percent } from "@/lib/format";
import { Carte, PageHeader, Pastille } from "@/components/ui";
import { OngletsProduction } from "../onglets";
import { recettesAvecCout } from "../queries";

export const metadata: Metadata = { title: "Recettes" };

export default async function RecettesPage() {
  const user = await requirePermission("production");
  const marges = can(user.role, "voir_marges");
  const recettes = await recettesAvecCout();
  return (
    <>
      <PageHeader
        surtitre="Logistique"
        titre="Production et lots"
        description="La recette (nomenclature) d'un produit fini indique les composants consommés pour en fabriquer une unité : quantité de jus, flacon, bouchon, étui, étiquette."
      />
      <OngletsProduction actif="/production/recettes" />
      <Carte padding={false}>
        <div className="overflow-x-auto">
          <table className="tableau">
            <thead>
              <tr><th>Produit</th><th className="hidden md:table-cell">Composants</th>{marges && <><th className="text-right">Coût matière</th><th className="text-right">Coût de revient fiche</th></>}</tr>
            </thead>
            <tbody>
              {recettes.map((r) => (
                <tr key={r.variante_id}>
                  <td>
                    <Link href={`/production/recettes/${r.variante_id}`} className="hover:text-or">{r.produit} <span className="text-gris">{r.format}</span></Link>
                    <p className="text-xs text-gris-clair">{r.sku}</p>
                  </td>
                  <td className="hidden text-sm text-gris md:table-cell">
                    {r.nb === 0 ? <Pastille ton="ambre">Pas de recette</Pastille> : (r.lignes ?? []).map((l) => `${l.quantite} ${l.unite === "pièce" ? "×" : l.unite} ${l.nom}`).join(" · ")}
                  </td>
                  {marges && (
                    <>
                      <td className="text-right">{r.cout_matiere != null ? eur(r.cout_matiere) : "–"}</td>
                      <td className="text-right text-gris">
                        {eur(r.cout_revient)}
                        {r.cout_matiere != null && r.cout_revient > 0 && <p className="text-xs">matière {percent(r.cout_matiere / r.cout_revient)}</p>}
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Carte>
    </>
  );
}
