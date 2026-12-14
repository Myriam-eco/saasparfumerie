import Link from "next/link";
import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { requirePermission } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { lieuxActifs } from "@/lib/queries/lieux";
import { CATEGORIE_COMPOSANT, eur0, eurPrecis, num, unite } from "@/lib/format";
import { Carte, PageHeader, Pastille, Vide } from "@/components/ui";
import { FormAction } from "@/components/form-action";
import { ajusterComposant } from "@/actions/production";
import { OngletsProduction } from "../onglets";
import { composantsAvecStock } from "../queries";

export const metadata: Metadata = { title: "Composants" };

export default async function ComposantsPage({ searchParams }: PageProps<"/production/composants">) {
  const user = await requirePermission("production");
  const marges = can(user.role, "voir_marges");
  const sp = (await searchParams) as Record<string, string | undefined>;
  const [tous, lieux] = await Promise.all([composantsAvecStock(), lieuxActifs()]);
  const lieuxProd = lieux.filter((l) => l.type === "atelier" || l.type === "boutique").sort((a, b) => (a.type === "atelier" ? 0 : 1) - (b.type === "atelier" ? 0 : 1));
  const actifs = tous.filter((c) => c.actif);
  const enAlerte = (c: (typeof tous)[number]) => c.actif && c.total < c.seuil_alerte;
  const lignes = sp.alertes ? tous.filter(enAlerte) : tous;
  const valeur = actifs.reduce((s, c) => s + (c.total * c.cout_unitaire) / 100, 0);
  const parCategorie = Object.entries(CATEGORIE_COMPOSANT)
    .map(([k, label]) => ({ k, label, items: lignes.filter((c) => c.categorie === k) }))
    .filter((g) => g.items.length);

  return (
    <>
      <PageHeader
        surtitre="Logistique"
        titre="Production et lots"
        description="Matières et composants achetés aux fournisseurs. Ils entrent en stock à la réception des commandes d'achat et sont consommés à chaque fabrication."
        actions={<Link href="/production/composants/nouveau" className="btn-primaire"><Plus size={16} /> Nouveau composant</Link>}
      />
      <OngletsProduction actif="/production/composants" />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="carte p-5"><p className="surtitre">Composants suivis</p><p className="mt-2 font-display text-4xl">{num(actifs.length)}</p></div>
        {marges && <div className="carte p-5"><p className="surtitre">Valeur du stock</p><p className="mt-2 font-display text-4xl">{eur0(valeur)}</p><p className="text-xs text-gris">HT, au dernier coût connu</p></div>}
        <Link href={sp.alertes ? "/production/composants" : "/production/composants?alertes=1"} className={`carte p-5 transition-colors hover:border-or ${sp.alertes ? "!border-or" : ""}`}>
          <p className="surtitre">Sous le seuil d&apos;alerte</p>
          <p className="mt-2 font-display text-4xl text-rouge">{num(tous.filter(enAlerte).length)}</p>
          <p className="mt-1 text-xs text-gris">{sp.alertes ? "Afficher tout" : "N'afficher que ceux-ci"}</p>
        </Link>
      </div>
      <div className="grid gap-6 xl:grid-cols-4">
        <div className="space-y-6 xl:col-span-3">
          {parCategorie.length === 0 && <Carte><Vide titre="Rien à afficher" /></Carte>}
          {parCategorie.map((g) => (
            <Carte key={g.k} titre={g.label} padding={false}>
              <div className="overflow-x-auto">
                <table className="tableau">
                  <thead><tr><th>Composant</th>{marges && <th className="text-right">Coût unitaire</th>}<th className="text-right">En commande</th><th className="text-right">En stock</th></tr></thead>
                  <tbody>
                    {g.items.map((c) => (
                      <tr key={c.id} className={c.actif ? "" : "opacity-50"}>
                        <td>
                          <Link href={`/production/composants/${c.id}`} className="hover:text-or">{c.nom}</Link>
                          <p className="text-xs text-gris">{c.fournisseur ?? "Sans fournisseur"} · seuil {num(c.seuil_alerte)} {unite(c.unite)}</p>
                        </td>
                        {marges && <td className="text-right text-gris">{eurPrecis(c.cout_unitaire)} / {c.unite}</td>}
                        <td className="text-right text-gris">{c.en_commande ? `${num(c.en_commande)} ${unite(c.unite)}` : "–"}</td>
                        <td className="text-right">
                          {enAlerte(c) ? <Pastille ton={c.total <= 0 ? "rouge" : "ambre"}>{num(c.total)} {unite(c.unite)}</Pastille> : <span className="font-medium">{num(c.total)} {unite(c.unite)}</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Carte>
          ))}
        </div>
        <Carte titre="Mouvement de stock" className="h-fit">
          <FormAction action={ajusterComposant} bouton="Enregistrer" className="space-y-3">
            <div>
              <label className="etiquette" htmlFor="composantId">Composant</label>
              <select id="composantId" name="composantId" required className="champ">
                <option value="">Choisir…</option>
                {actifs.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
              </select>
            </div>
            <div>
              <label className="etiquette" htmlFor="lieuId">Lieu</label>
              <select id="lieuId" name="lieuId" className="champ">{lieuxProd.map((l) => <option key={l.id} value={l.id}>{l.nom}</option>)}</select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="etiquette" htmlFor="mode">Type</label>
                <select id="mode" name="mode" className="champ">
                  <option value="reception">Réception (+)</option><option value="compte">Inventaire compté</option><option value="perte">Perte ou casse (−)</option>
                </select>
              </div>
              <div>
                <label className="etiquette" htmlFor="valeur">Quantité</label>
                <input id="valeur" name="valeur" type="number" min={0} required className="champ" />
              </div>
            </div>
            <div>
              <label className="etiquette" htmlFor="reference">Référence</label>
              <input id="reference" name="reference" className="champ" placeholder="Bon de livraison, motif…" />
            </div>
            <p className="text-xs text-gris">Pour une livraison liée à une commande, utilisez plutôt la réception dans Achats.</p>
          </FormAction>
        </Carte>
      </div>
    </>
  );
}
