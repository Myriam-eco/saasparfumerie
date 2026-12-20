import Link from "next/link";
import type { Metadata } from "next";
import { sql } from "drizzle-orm";
import { FlaskConical, ShoppingBag } from "lucide-react";
import { db } from "@/db";
import { requirePermission } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { eur, num } from "@/lib/format";
import { propositions } from "@/lib/approvisionnement";
import { Carte, PageHeader, Pastille, Vide } from "@/components/ui";
import { FormAction } from "@/components/form-action";
import { definirFournisseurHabituel, preparerCommandesAction } from "@/actions/approvisionnement";

export const metadata: Metadata = { title: "À commander et à fabriquer" };

export default async function ApprovisionnementPage() {
  const user = await requirePermission("achats");
  const [{ achats, fabrications, sansFournisseur }, negoce, fournisseurs] = await Promise.all([
    propositions(),
    db.execute<{ id: number; label: string; fournisseur: string | null }>(sql`
      select v.id, p.nom || ' · ' || v.format label, f.nom fournisseur from variantes v join produits p on p.id = v.produit_id left join fournisseurs f on f.id = v.fournisseur_id
      where v.actif and v.provenance = 'negoce' order by p.nom, v.format`),
    db.execute<{ id: number; nom: string }>(sql`select id, nom from fournisseurs where actif order by nom`),
  ]);
  const total = achats.reduce((s, a) => s + a.lignes.reduce((t, l) => t + l.quantite * l.prixUnitaireHt, 0), 0);

  return (
    <>
      <PageHeader
        surtitre="Logistique"
        titre="À commander et à fabriquer"
        description="Calculé chaque fois à partir des ventes des 90 derniers jours, des stocks, des commandes déjà passées et des seuils : rien n'est à ressaisir, et rien n'est commandé deux fois."
        actions={achats.length > 0 && (
          <FormAction action={preparerCommandesAction} bouton={`Préparer les ${achats.length} bon(s) de commande`}>{null}</FormAction>
        )}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="carte p-5"><p className="surtitre">Fournisseurs à solliciter</p><p className="mt-2 font-display text-4xl">{num(achats.length)}</p>{can(user.role, "voir_marges") && <p className="mt-1 text-xs text-gris">{eur(total)} HT estimés</p>}</div>
        <div className="carte p-5"><p className="surtitre">Fabrications à lancer</p><p className="mt-2 font-display text-4xl">{num(fabrications.length)}</p></div>
        <div className="carte p-5"><p className="surtitre">Sans fournisseur habituel</p><p className={`mt-2 font-display text-4xl ${sansFournisseur.length ? "text-ambre" : ""}`}>{num(sansFournisseur.length)}</p></div>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <div className="space-y-6">
          {achats.length === 0 && <Carte titre="Commandes fournisseurs"><Vide titre="Rien à commander" texte="Tous les produits revendus et les composants sont au-dessus de leur seuil." /></Carte>}
          {achats.map((a) => (
            <Carte key={a.fournisseurId} titre={<span className="flex items-center gap-2"><ShoppingBag size={18} /> {a.fournisseur}</span>}
              action={<FormAction action={preparerCommandesAction} bouton="Préparer ce bon" boutonClass="btn-secondaire"><input type="hidden" name="fournisseurId" value={a.fournisseurId} /></FormAction>} padding={false}>
              <table className="tableau">
                <thead><tr><th>Article</th><th>Pourquoi</th><th className="text-right">Quantité</th><th className="text-right">PU HT</th></tr></thead>
                <tbody>
                  {a.lignes.map((l) => (
                    <tr key={`${l.varianteId}-${l.composantId}`}><td>{l.designation}</td><td className="text-xs text-gris">{l.raison}</td><td className="text-right">{num(l.quantite)}</td><td className="text-right">{eur(l.prixUnitaireHt)}</td></tr>
                  ))}
                </tbody>
              </table>
              <p className="px-5 py-3 text-xs text-gris">{a.email ? `Envoi par e-mail à ${a.email}` : "Pas d'e-mail sur la fiche fournisseur"}{a.delai ? ` · livraison estimée sous ${a.delai} jours` : ""}</p>
            </Carte>
          ))}
        </div>
        <div className="space-y-6">
          <Carte titre={<span className="flex items-center gap-2"><FlaskConical size={18} /> Fabrications à lancer</span>} padding={false}>
            {fabrications.length === 0 ? <p className="p-5 text-sm text-gris">Aucune fabrication nécessaire.</p> : (
              <table className="tableau">
                <thead><tr><th>Produit</th><th className="text-right">À fabriquer</th><th>Composants</th><th></th></tr></thead>
                <tbody>
                  {fabrications.map((f) => (
                    <tr key={f.varianteId}>
                      <td>{f.designation}<p className="text-xs text-gris-clair">{f.raison}</p></td>
                      <td className="text-right">{num(f.besoin)}</td>
                      <td>{f.manque ? <span className="text-xs text-ambre">{f.manque}{f.fabricable > 0 ? ` (${f.fabricable} possibles)` : ""}</span> : <Pastille ton="vert">Disponibles</Pastille>}</td>
                      <td className="text-right">{f.fabricable > 0 && <Link href={`/production?variante=${f.varianteId}&quantite=${f.fabricable}`} className="btn-discret">Lancer</Link>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Carte>
          <Carte titre="Fournisseur habituel des produits revendus">
            {sansFournisseur.length > 0 && <p className="mb-3 text-sm text-ambre">Sans fournisseur habituel, ces besoins ne peuvent pas être commandés automatiquement : {sansFournisseur.join(", ")}.</p>}
            <FormAction action={definirFournisseurHabituel} bouton="Enregistrer" className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="etiquette" htmlFor="varianteIdF">Produit revendu</label>
                <select id="varianteIdF" name="varianteId" className="champ"><option value="">Choisir…</option>{negoce.map((v) => <option key={v.id} value={v.id}>{v.label}{v.fournisseur ? ` (${v.fournisseur})` : ""}</option>)}</select>
              </div>
              <div>
                <label className="etiquette" htmlFor="fournisseurIdF">Fournisseur</label>
                <select id="fournisseurIdF" name="fournisseurId" className="champ"><option value="">Aucun</option>{fournisseurs.map((f) => <option key={f.id} value={f.id}>{f.nom}</option>)}</select>
              </div>
            </FormAction>
          </Carte>
        </div>
      </div>
    </>
  );
}
