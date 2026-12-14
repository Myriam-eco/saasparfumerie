import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { asc, eq, sql } from "drizzle-orm";
import { ArrowLeft, ShoppingBag } from "lucide-react";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { CATEGORIE_COMPOSANT, MOUVEMENT_COMPOSANT, dateHeure, num, unite } from "@/lib/format";
import { Carte, PageHeader, Vide } from "@/components/ui";
import { FormAction } from "@/components/form-action";
import { modifierComposant } from "@/actions/production";
import { ChampsComposant } from "../champs";

export const metadata: Metadata = { title: "Composant" };

export default async function ComposantPage({ params }: PageProps<"/production/composants/[id]">) {
  const user = await requirePermission("production");
  const id = Number((await params).id);
  const [c] = await db.select().from(schema.composants).where(eq(schema.composants.id, id));
  if (!c) notFound();
  const [fournisseurs, stocks, mouvements, utilisations] = await Promise.all([
    db.select({ id: schema.fournisseurs.id, nom: schema.fournisseurs.nom }).from(schema.fournisseurs).orderBy(asc(schema.fournisseurs.nom)),
    db.execute<{ lieu: string; quantite: number }>(sql`select l.nom lieu, s.quantite from stocks_composants s join lieux l on l.id = s.lieu_id where s.composant_id = ${id} order by l.id`),
    db.execute<{ id: number; date: string; quantite: number; type: string; reference: string | null; lieu: string; auteur: string | null }>(sql`
      select m.id, m.date, m.quantite, m.type, m.reference, l.nom lieu, u.nom auteur
      from mouvements_composants m join lieux l on l.id = m.lieu_id left join users u on u.id = m.user_id
      where m.composant_id = ${id} order by m.date desc, m.id desc limit 50`),
    db.execute<{ variante_id: number; produit: string; format: string; quantite: number }>(sql`
      select v.id variante_id, p.nom produit, v.format, r.quantite from recettes r join variantes v on v.id = r.variante_id join produits p on p.id = v.produit_id
      where r.composant_id = ${id} order by p.nom, v.prix_ttc desc`),
  ]);
  const total = stocks.reduce((s, x) => s + x.quantite, 0);

  return (
    <>
      <Link href="/production/composants" className="btn-discret -ml-3 mb-4"><ArrowLeft size={16} /> Composants</Link>
      <PageHeader
        surtitre={CATEGORIE_COMPOSANT[c.categorie]}
        titre={c.nom}
        description={`${num(total)} ${unite(c.unite)} en stock${stocks.length > 1 ? ` (${stocks.map((s) => `${s.lieu} : ${num(s.quantite)}`).join(", ")})` : ""}.`}
        actions={can(user.role, "achats") && <Link href={`/achats/nouvelle${c.fournisseurId ? `?fournisseur=${c.fournisseurId}` : ""}`} className="btn-secondaire"><ShoppingBag size={16} /> Commander</Link>}
      />
      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-2">
          <Carte titre="Fiche">
            <FormAction action={modifierComposant} bouton="Enregistrer">
              <input type="hidden" name="id" value={c.id} />
              <ChampsComposant v={c} fournisseurs={fournisseurs} />
              <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" name="actif" defaultChecked={c.actif} className="accent-or" /> Composant utilisé</label>
            </FormAction>
          </Carte>
          <Carte titre="Entre dans la recette de" padding={false}>
            {utilisations.length === 0 ? <Vide titre="Aucune recette" texte="Ajoutez ce composant à une recette dans l'onglet Recettes." /> : (
              <ul className="divide-y divide-ivoire-2">
                {utilisations.map((u) => (
                  <li key={u.variante_id} className="flex justify-between px-5 py-2.5 text-sm">
                    <Link href={`/production/recettes/${u.variante_id}`} className="hover:text-or">{u.produit} <span className="text-gris">{u.format}</span></Link>
                    <span className="text-gris">{num(u.quantite)} {unite(c.unite)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Carte>
        </div>
        <Carte titre="Derniers mouvements" padding={false} className="lg:col-span-3">
          {mouvements.length === 0 ? <Vide titre="Aucun mouvement" /> : (
            <table className="tableau">
              <thead><tr><th>Date</th><th>Type</th><th className="hidden md:table-cell">Lieu</th><th className="text-right">Quantité</th></tr></thead>
              <tbody>
                {mouvements.map((m) => (
                  <tr key={m.id}>
                    <td className="text-gris">{dateHeure(m.date)}</td>
                    <td>
                      {MOUVEMENT_COMPOSANT[m.type] ?? m.type}
                      {m.reference && <p className="text-xs text-gris">{m.reference}{m.auteur ? ` · ${m.auteur}` : ""}</p>}
                    </td>
                    <td className="hidden text-gris md:table-cell">{m.lieu}</td>
                    <td className={`text-right font-medium ${m.quantite < 0 ? "text-rouge" : "text-vert"}`}>{m.quantite > 0 ? "+" : ""}{num(m.quantite)}</td>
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
