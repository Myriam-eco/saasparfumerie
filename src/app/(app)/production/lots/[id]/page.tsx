import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { sql } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { db } from "@/db";
import { requirePermission } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { dateCourte, eur, eurPrecis, num, unite } from "@/lib/format";
import { Carte, PageHeader, Vide } from "@/components/ui";

export const metadata: Metadata = { title: "Lot" };

export default async function LotPage({ params }: PageProps<"/production/lots/[id]">) {
  const user = await requirePermission("production");
  const marges = can(user.role, "voir_marges");
  const id = Number((await params).id);
  const [lot] = await db.execute<{ id: number; numero: string; variante_id: number; date_fabrication: string; quantite: number; cout_unitaire: number; cout_facon: number;
    notes: string | null; produit: string; produit_id: number; format: string; lieu: string; lieu_id: number; fournisseur: string | null; auteur: string | null; suivant: string | null }>(sql`
    select l.*, p.nom produit, p.id produit_id, v.format, li.nom lieu, f.nom fournisseur, u.nom auteur,
      (select min(l2.date_fabrication)::text from lots l2 where l2.variante_id = l.variante_id and l2.date_fabrication > l.date_fabrication) suivant
    from lots l join variantes v on v.id = l.variante_id join produits p on p.id = v.produit_id join lieux li on li.id = l.lieu_id
    left join fournisseurs f on f.id = l.fournisseur_id left join users u on u.id = l.user_id
    where l.id = ${id}`);
  if (!lot) notFound();

  const [consommes, ventes] = await Promise.all([
    db.execute<{ id: number; nom: string; unite: string; quantite: number; cout: number; fournisseur: string | null }>(sql`
      select c.id, c.nom, c.unite, -sum(m.quantite)::int quantite, c.cout_unitaire cout, f.nom fournisseur
      from mouvements_composants m join composants c on c.id = m.composant_id left join fournisseurs f on f.id = c.fournisseur_id
      where m.reference = ${lot.numero} and m.type = 'fabrication' group by c.id, f.nom order by c.categorie, c.nom`),
    // Traçabilité approchée : ventes de ce produit entre la fabrication du lot et celle du lot suivant (premier entré, premier sorti)
    db.execute<{ id: number; numero: string; date: string; quantite: number; client: string | null; canal: string }>(sql`
      select v.id, v.numero, v.date, vl.quantite, c.nom client, v.canal
      from vente_lignes vl join ventes v on v.id = vl.vente_id left join clients c on c.id = v.client_id
      where vl.variante_id = ${lot.variante_id} and v.statut <> 'annulee'
        and v.date >= ${lot.date_fabrication}::date
        and (${lot.suivant}::date is null or v.date < ${lot.suivant}::date)
      order by v.date limit 200`),
  ]);
  const vendus = ventes.reduce((s, v) => s + v.quantite, 0);

  return (
    <>
      <Link href="/production" className="btn-discret -ml-3 mb-4"><ArrowLeft size={16} /> Production</Link>
      <PageHeader
        surtitre={`Lot fabriqué le ${dateCourte(lot.date_fabrication)}`}
        titre={lot.numero}
        description={<><Link href={`/catalogue/${lot.produit_id}`} className="hover:text-or">{lot.produit} {lot.format}</Link> · {num(lot.quantite)} unités · {lot.lieu}{lot.fournisseur ? ` · conditionné par ${lot.fournisseur}` : " · conditionné en interne"}</>}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="carte p-5"><p className="surtitre">Unités fabriquées</p><p className="mt-2 font-display text-4xl">{num(lot.quantite)}</p></div>
        {marges && <div className="carte p-5"><p className="surtitre">Coût de revient unitaire</p><p className="mt-2 font-display text-4xl">{eur(lot.cout_unitaire)}</p><p className="text-xs text-gris">dont façon {eur(lot.cout_facon)}</p></div>}
        <div className="carte p-5"><p className="surtitre">Vendues depuis (estimation)</p><p className="mt-2 font-display text-4xl">{num(Math.min(vendus, lot.quantite))}</p><p className="text-xs text-gris">sur {num(lot.quantite)}</p></div>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Carte titre="Composants consommés" padding={false}>
          {consommes.length === 0 ? <Vide titre="Aucun composant enregistré" /> : (
            <table className="tableau">
              <thead><tr><th>Composant</th><th className="text-right">Quantité</th>{marges && <th className="text-right">Coût</th>}</tr></thead>
              <tbody>
                {consommes.map((c) => (
                  <tr key={c.id}>
                    <td><Link href={`/production/composants/${c.id}`} className="hover:text-or">{c.nom}</Link>{c.fournisseur && <p className="text-xs text-gris">{c.fournisseur}</p>}</td>
                    <td className="text-right">{num(c.quantite)} {unite(c.unite)}</td>
                    {marges && <td className="text-right">{eurPrecis(c.quantite * c.cout)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {lot.notes && <p className="border-t border-ivoire-2 px-5 py-3 text-sm text-gris">{lot.notes}</p>}
          <p className="border-t border-ivoire-2 px-5 py-3 text-xs text-gris">Enregistré par {lot.auteur ?? "–"}.</p>
        </Carte>
        <Carte titre="Où sont partis les flacons" padding={false}>
          <p className="px-5 pt-4 text-xs text-gris">
            Estimation par ordre d&apos;arrivée : ventes de ce produit entre ce lot et le lot suivant{lot.suivant ? ` (${dateCourte(lot.suivant)})` : ""}. Utile en cas de rappel ou de réclamation.
          </p>
          {ventes.length === 0 ? <Vide titre="Aucune vente pour l'instant" /> : (
            <table className="tableau">
              <thead><tr><th>Vente</th><th>Client</th><th className="text-right">Qté</th></tr></thead>
              <tbody>
                {ventes.map((v) => (
                  <tr key={`${v.id}-${v.quantite}`}>
                    <td><Link href={`/ventes/${v.id}`} className="hover:text-or">{v.numero}</Link><p className="text-xs text-gris">{dateCourte(v.date)}</p></td>
                    <td className="text-gris">{v.client ?? "Client de passage"}</td>
                    <td className="text-right">{v.quantite}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Carte>
      </div>
    </>
  );
}
