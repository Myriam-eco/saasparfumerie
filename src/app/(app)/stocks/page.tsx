import Link from "next/link";
import type { Metadata } from "next";
import { sql } from "drizzle-orm";
import { ArrowLeftRight, History, ScanLine } from "lucide-react";
import { db } from "@/db";
import { requirePermission } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { lieuxVisibles } from "@/lib/queries/lieux";
import { optionsVariantes } from "@/lib/queries/catalogue";
import { eur0, num } from "@/lib/format";
import { Carte, PageHeader, Pastille, Vide } from "@/components/ui";
import { Filtres } from "@/components/filtres";
import { FormAction } from "@/components/form-action";
import { ajusterStock } from "@/actions/stocks";

export const metadata: Metadata = { title: "Stocks" };

export default async function StocksPage({ searchParams }: PageProps<"/stocks">) {
  const user = await requirePermission("stocks_voir");
  const sp = (await searchParams) as Record<string, string | undefined>;
  const lieux = await lieuxVisibles(user);
  const ids = lieux.map((l) => l.id);
  const marges = can(user.role, "voir_marges");
  const q = sp.q ? `%${sp.q}%` : null;
  const gamme = Number(sp.gamme) || null;

  const [rows, gammes, variantes] = await Promise.all([
    db.execute<{ id: number; produit: string; produit_id: number; format: string; sku: string; seuil: number; cout: number; gamme: string | null; stocks: Record<string, number> | null }>(sql`
      select v.id, p.nom produit, p.id produit_id, v.format, v.sku, v.seuil_alerte seuil, v.cout_revient cout, g.nom gamme,
        (select json_object_agg(s.lieu_id, s.quantite) from stocks s where s.variante_id = v.id) stocks
      from variantes v join produits p on p.id = v.produit_id left join gammes g on g.id = p.gamme_id
      where v.actif and not exists (select 1 from nomenclatures n where n.kit_variante_id = v.id)
        and (${q}::text is null or p.nom ilike ${q} or v.sku ilike ${q})
        and (${gamme}::int is null or p.gamme_id = ${gamme})
      order by g.ordre nulls last, p.nom, v.prix_ttc desc`),
    db.execute<{ id: number; nom: string }>(sql`select id, nom from gammes order by ordre`),
    can(user.role, "stocks_ajuster") ? optionsVariantes() : Promise.resolve([]),
  ]);

  const enAlerte = (r: (typeof rows)[number]) =>
    lieux.some((l) => l.type !== "depot_revendeur" && l.type !== "salon" && (r.stocks?.[l.id] ?? 0) < r.seuil);
  const lignes = sp.alertes ? rows.filter(enAlerte) : rows;
  const totalUnites = rows.reduce((s, r) => s + ids.reduce((t, i) => t + (r.stocks?.[i] ?? 0), 0), 0);
  const valeur = rows.reduce((s, r) => s + r.cout * ids.reduce((t, i) => t + (r.stocks?.[i] ?? 0), 0), 0);
  const nbAlertes = rows.filter(enAlerte).length;

  return (
    <>
      <PageHeader
        surtitre="Logistique"
        titre="Stocks"
        description="Stock de chaque déclinaison dans chaque lieu. En rouge : sous le seuil d'alerte."
        actions={
          <>
            <Link href="/stocks/mouvements" className="btn-secondaire"><History size={16} /> Mouvements</Link>
            {can(user.role, "stocks_ajuster") && <Link href="/stocks/inventaire" className="btn-secondaire"><ScanLine size={16} /> Inventaire rapide</Link>}
            {can(user.role, "transferts") && <Link href="/transferts/nouveau" className="btn-primaire"><ArrowLeftRight size={16} /> Transférer</Link>}
          </>
        }
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="carte p-5"><p className="surtitre">Unités en stock</p><p className="mt-2 font-display text-4xl">{num(totalUnites)}</p></div>
        {marges && <div className="carte p-5"><p className="surtitre">Valeur au coût de revient</p><p className="mt-2 font-display text-4xl">{eur0(valeur)}</p></div>}
        <Link href={sp.alertes ? "/stocks" : "/stocks?alertes=1"} className={`carte p-5 transition-colors hover:border-or ${sp.alertes ? "!border-or" : ""}`}>
          <p className="surtitre">Déclinaisons en alerte</p>
          <p className="mt-2 font-display text-4xl text-rouge">{num(nbAlertes)}</p>
          <p className="mt-1 text-xs text-gris">{sp.alertes ? "Afficher tout" : "N'afficher que celles-ci"}</p>
        </Link>
      </div>
      <Filtres recherche="Produit ou SKU" selects={[{ name: "gamme", label: "Toutes les gammes", options: gammes.map((g) => ({ value: String(g.id), label: g.nom })) }]} />
      <div className="grid gap-6 xl:grid-cols-4">
        <Carte padding={false} className="xl:col-span-3">
          {lignes.length === 0 ? <Vide titre="Rien à afficher" texte="Aucune déclinaison ne correspond." /> : (
            <div className="overflow-x-auto">
              <table className="tableau">
                <thead>
                  <tr><th>Article</th>{lieux.map((l) => <th key={l.id} className="text-right">{l.nom}</th>)}<th className="text-right">Total</th></tr>
                </thead>
                <tbody>
                  {lignes.map((r) => {
                    const tot = ids.reduce((t, i) => t + (r.stocks?.[i] ?? 0), 0);
                    return (
                      <tr key={r.id}>
                        <td>
                          <Link href={`/catalogue/${r.produit_id}`} className="hover:text-or">{r.produit}</Link> <span className="text-gris">{r.format}</span>
                          <p className="text-xs text-gris-clair">{r.sku} · seuil {r.seuil}</p>
                        </td>
                        {lieux.map((l) => {
                          const qte = r.stocks?.[l.id] ?? 0;
                          const surveille = l.type !== "depot_revendeur" && l.type !== "salon";
                          return (
                            <td key={l.id} className="text-right">
                              {surveille && qte < r.seuil ? <Pastille ton={qte === 0 ? "rouge" : "ambre"}>{num(qte)}</Pastille> : <span className={qte === 0 ? "text-gris-clair" : ""}>{num(qte)}</span>}
                            </td>
                          );
                        })}
                        <td className="text-right font-medium">{num(tot)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Carte>
        {can(user.role, "stocks_ajuster") && (
          <Carte titre="Ajuster un stock" className="h-fit">
            <FormAction action={ajusterStock} bouton="Enregistrer" className="space-y-3">
              <div>
                <label className="etiquette" htmlFor="varianteId">Article</label>
                <select id="varianteId" name="varianteId" required className="champ">
                  <option value="">Choisir…</option>
                  {variantes.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
                </select>
              </div>
              <div>
                <label className="etiquette" htmlFor="lieuId">Lieu</label>
                <select id="lieuId" name="lieuId" className="champ">{lieux.map((l) => <option key={l.id} value={l.id}>{l.nom}</option>)}</select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="etiquette" htmlFor="mode">Saisie</label>
                  <select id="mode" name="mode" className="champ"><option value="compte">Quantité comptée</option><option value="ecart">Écart (+/−)</option></select>
                </div>
                <div>
                  <label className="etiquette" htmlFor="valeur">Valeur</label>
                  <input id="valeur" name="valeur" type="number" required className="champ" />
                </div>
              </div>
              <div>
                <label className="etiquette" htmlFor="motif">Motif</label>
                <select id="motif" name="motif" className="champ">
                  <option>Inventaire</option><option>Casse</option><option>Testeur mis en rayon</option><option>Cadeau ou influence</option><option>Vol ou perte</option><option>Erreur de saisie</option>
                </select>
              </div>
              <p className="text-xs text-gris">Chaque ajustement est tracé dans le journal avec son motif.</p>
            </FormAction>
          </Carte>
        )}
      </div>
    </>
  );
}
