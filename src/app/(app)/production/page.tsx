import Link from "next/link";
import type { Metadata } from "next";
import { asc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { lieuxActifs } from "@/lib/queries/lieux";
import { dateCourte, eur, num } from "@/lib/format";
import { Carte, PageHeader, Pastille, Vide } from "@/components/ui";
import { OngletsProduction } from "./onglets";
import { FormulaireFabrication } from "./formulaire";
import { composantsAvecStock, recettesAvecCout } from "./queries";

export const metadata: Metadata = { title: "Production et lots" };

export default async function ProductionPage({ searchParams }: PageProps<"/production">) {
  const sp = (await searchParams) as Record<string, string | undefined>;
  const user = await requirePermission("production");
  const marges = can(user.role, "voir_marges");
  const [lots, recettes, composants, lieux, fournisseurs] = await Promise.all([
    db.execute<{ id: number; numero: string; date_fabrication: string; quantite: number; cout_unitaire: number; produit: string; format: string; lieu: string; fournisseur: string | null }>(sql`
      select l.id, l.numero, l.date_fabrication, l.quantite, l.cout_unitaire, p.nom produit, v.format, li.nom lieu, f.nom fournisseur
      from lots l join variantes v on v.id = l.variante_id join produits p on p.id = v.produit_id join lieux li on li.id = l.lieu_id
      left join fournisseurs f on f.id = l.fournisseur_id
      order by l.date_fabrication desc, l.id desc limit 100`),
    recettesAvecCout(),
    composantsAvecStock(),
    lieuxActifs(),
    db.select({ id: schema.fournisseurs.id, nom: schema.fournisseurs.nom }).from(schema.fournisseurs).where(eq(schema.fournisseurs.actif, true)).orderBy(asc(schema.fournisseurs.nom)),
  ]);
  const alertes = composants.filter((c) => c.actif && c.total < c.seuil_alerte);
  const lieuxProd = lieux.filter((l) => l.type === "atelier" || l.type === "boutique").sort((a, b) => (a.type === "atelier" ? 0 : 1) - (b.type === "atelier" ? 0 : 1));
  const debutAnnee = `${new Date().getFullYear()}-01-01`;
  const lotsAnnee = lots.filter((l) => l.date_fabrication >= debutAnnee);

  return (
    <>
      <PageHeader
        surtitre="Logistique"
        titre="Production et lots"
        description="Fabriquez vos parfums à partir des composants achetés aux fournisseurs (jus, flacons, bouchons, étuis). Chaque fabrication crée un numéro de lot, consomme les composants et fait entrer les flacons en stock."
      />
      <OngletsProduction actif="/production" />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="carte p-5"><p className="surtitre">Lots fabriqués cette année</p><p className="mt-2 font-display text-4xl">{num(lotsAnnee.length)}</p></div>
        <div className="carte p-5"><p className="surtitre">Unités fabriquées cette année</p><p className="mt-2 font-display text-4xl">{num(lotsAnnee.reduce((s, l) => s + l.quantite, 0))}</p></div>
        <Link href="/production/composants?alertes=1" className="carte p-5 transition-colors hover:border-or">
          <p className="surtitre">Composants sous le seuil</p>
          <p className={`mt-2 font-display text-4xl ${alertes.length ? "text-rouge" : ""}`}>{num(alertes.length)}</p>
          {alertes.length > 0 && <p className="mt-1 truncate text-xs text-gris">{alertes.slice(0, 3).map((a) => a.nom).join(", ")}</p>}
        </Link>
      </div>
      <div className="grid gap-6 xl:grid-cols-5">
        <Carte titre="Nouvelle fabrication" className="h-fit xl:col-span-2">
          <FormulaireFabrication
            varianteDefaut={Number(sp.variante) || null}
            quantiteDefaut={Number(sp.quantite) || null}
            produits={recettes.map((r) => ({ id: r.variante_id, label: `${r.produit} · ${r.format}`, lignes: r.lignes ?? [], coutActuel: r.cout_revient }))}
            stocks={Object.fromEntries(composants.map((c) => [c.id, c.stocks ?? {}]))}
            lieux={lieuxProd.map((l) => ({ id: l.id, nom: l.nom }))}
            fournisseurs={fournisseurs}
            voirCouts={marges}
          />
        </Carte>
        <Carte titre="Lots fabriqués" padding={false} className="xl:col-span-3">
          {lots.length === 0 ? <Vide titre="Aucun lot" texte="Lancez une première fabrication pour créer un lot." /> : (
            <div className="overflow-x-auto">
              <table className="tableau">
                <thead><tr><th>Lot</th><th>Produit</th><th className="hidden md:table-cell">Fabriqué le</th><th className="text-right">Qté</th>{marges && <th className="text-right">Coût unitaire</th>}</tr></thead>
                <tbody>
                  {lots.map((l) => (
                    <tr key={l.id}>
                      <td><Link href={`/production/lots/${l.id}`} className="font-medium hover:text-or">{l.numero}</Link><p className="text-xs text-gris md:hidden">{dateCourte(l.date_fabrication)}</p></td>
                      <td>{l.produit} <span className="text-gris">{l.format}</span>{l.fournisseur && <p className="text-xs text-gris">{l.fournisseur}</p>}</td>
                      <td className="hidden text-gris md:table-cell">{dateCourte(l.date_fabrication)}</td>
                      <td className="text-right">{num(l.quantite)}</td>
                      {marges && <td className="text-right">{eur(l.cout_unitaire)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Carte>
      </div>
      {recettes.some((r) => r.nb === 0) && (
        <p className="mt-6 text-sm text-gris">
          <Pastille ton="ambre">{recettes.filter((r) => r.nb === 0).length} produits sans recette</Pastille>{" "}
          <Link href="/production/recettes" className="underline hover:text-or">Compléter les recettes</Link> pour pouvoir les fabriquer.
        </p>
      )}
    </>
  );
}
