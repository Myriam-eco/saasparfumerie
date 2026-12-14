import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { dateHeure, MOUVEMENT_LABELS, num } from "@/lib/format";
import { lieuxActifs } from "@/lib/queries/lieux";
import { Carte, PageHeader, Pastille } from "@/components/ui";
import { FormAction } from "@/components/form-action";
import { ChampsProduit, ChampsVariante } from "@/components/champs-produit";
import { enregistrerVariante, modifierProduit } from "@/actions/catalogue";

export default async function ProduitPage({ params }: PageProps<"/catalogue/[id]">) {
  const user = await requirePermission("catalogue_voir");
  const { id } = await params;
  const produit = await db.query.produits.findFirst({ where: eq(schema.produits.id, Number(id)) });
  if (!produit) notFound();
  const modifiable = can(user.role, "catalogue_modifier");
  const marges = can(user.role, "voir_marges");
  const [gammes, variantes, lieux] = await Promise.all([
    db.select().from(schema.gammes).orderBy(asc(schema.gammes.ordre)),
    db.select().from(schema.variantes).where(eq(schema.variantes.produitId, produit.id)).orderBy(desc(schema.variantes.prixTtc)),
    lieuxActifs(),
  ]);
  const vIds = variantes.map((v) => v.id);
  const [stocks, mvts, compos] = vIds.length
    ? await Promise.all([
        db.select().from(schema.stocks).where(inArray(schema.stocks.varianteId, vIds)),
        db.select({ m: schema.mouvements, lieu: schema.lieux.nom }).from(schema.mouvements)
          .innerJoin(schema.lieux, eq(schema.lieux.id, schema.mouvements.lieuId))
          .where(inArray(schema.mouvements.varianteId, vIds)).orderBy(desc(schema.mouvements.date)).limit(15),
        db.select({ n: schema.nomenclatures, sku: schema.variantes.sku, format: schema.variantes.format, produit: schema.produits.nom })
          .from(schema.nomenclatures)
          .innerJoin(schema.variantes, eq(schema.variantes.id, schema.nomenclatures.composantVarianteId))
          .innerJoin(schema.produits, eq(schema.produits.id, schema.variantes.produitId))
          .where(inArray(schema.nomenclatures.kitVarianteId, vIds)),
      ])
    : [[], [], []];
  const stock = (v: number, l: number) => stocks.find((s) => s.varianteId === v && s.lieuId === l)?.quantite ?? 0;
  const formatDe = new Map(variantes.map((v) => [v.id, v.format]));

  return (
    <>
      <Link href="/catalogue" className="btn-discret -ml-3 mb-4"><ArrowLeft size={16} /> Catalogue</Link>
      <PageHeader
        surtitre={gammes.find((g) => g.id === produit.gammeId)?.nom ?? "Catalogue"}
        titre={produit.nom}
        description={produit.nez ? `Composé par ${produit.nez}` : undefined}
        actions={!produit.actif && <Pastille ton="rouge">Retiré de la vente</Pastille>}
      />

      <Carte titre="Stock par lieu" padding={false} className="mb-6">
        <div className="overflow-x-auto">
          <table className="tableau">
            <thead><tr><th>Format</th>{lieux.map((l) => <th key={l.id} className="text-right">{l.nom}</th>)}<th className="text-right">Total</th></tr></thead>
            <tbody>
              {variantes.map((v) => {
                const tot = lieux.reduce((s, l) => s + stock(v.id, l.id), 0);
                return (
                  <tr key={v.id}>
                    <td>{v.format} <span className="text-xs text-gris">{v.sku}</span></td>
                    {lieux.map((l) => {
                      const q = stock(v.id, l.id);
                      return <td key={l.id} className={`text-right ${q < v.seuilAlerte && l.type !== "depot_revendeur" ? "text-rouge" : ""}`}>{num(q)}</td>;
                    })}
                    <td className="text-right font-medium">{num(tot)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {compos.length > 0 && (
          <p className="border-t border-ivoire-2 px-5 py-3 text-sm text-gris">
            Composé à la demande de : {compos.map((c) => `${c.n.quantite} × ${c.produit} ${c.format}`).join(", ")}. Sa vente sort ces flacons du stock.
          </p>
        )}
      </Carte>

      <div className="grid gap-6 xl:grid-cols-5">
        <div className="space-y-6 xl:col-span-3">
          <Carte titre="Fiche produit">
            {modifiable ? (
              <FormAction action={modifierProduit} bouton="Enregistrer la fiche">
                <input type="hidden" name="id" value={produit.id} />
                <ChampsProduit p={produit} gammes={gammes} />
                <label className="mt-4 flex items-center gap-2 text-sm text-gris"><input type="checkbox" name="actif" defaultChecked={produit.actif} className="accent-or" /> Produit en vente</label>
              </FormAction>
            ) : (
              <ChampsProduit p={produit} gammes={gammes} lectureSeule />
            )}
          </Carte>
          <Carte titre="Déclinaisons">
            <div className="space-y-5">
              {variantes.map((v) =>
                modifiable ? (
                  <FormAction key={v.id} action={enregistrerVariante} bouton="Enregistrer" boutonClass="btn-secondaire" className="rounded-xl bg-ivoire/60 p-4">
                    <input type="hidden" name="id" value={v.id} />
                    <input type="hidden" name="produitId" value={produit.id} />
                    <ChampsVariante v={v} marges={marges} actif />
                  </FormAction>
                ) : (
                  <div key={v.id} className="rounded-xl bg-ivoire/60 p-4"><fieldset disabled><ChampsVariante v={v} marges={marges} /></fieldset></div>
                ),
              )}
              {modifiable && (
                <FormAction action={enregistrerVariante} bouton="Ajouter la déclinaison" boutonClass="btn-or" className="rounded-xl border border-dashed border-sable p-4">
                  <p className="mb-3 text-sm font-medium">Nouvelle déclinaison</p>
                  <input type="hidden" name="produitId" value={produit.id} />
                  <ChampsVariante marges={marges} />
                </FormAction>
              )}
            </div>
          </Carte>
        </div>
        <Carte titre="Derniers mouvements" className="xl:col-span-2" padding={false}>
          <table className="tableau">
            <tbody>
              {mvts.map(({ m, lieu }) => (
                <tr key={m.id}>
                  <td>
                    <p>{MOUVEMENT_LABELS[m.type]} <span className="text-gris">· {formatDe.get(m.varianteId)}</span></p>
                    <p className="text-xs text-gris">{lieu} · {dateHeure(m.date)}{m.reference ? ` · ${m.reference}` : ""}</p>
                  </td>
                  <td className={`text-right font-medium ${m.quantite < 0 ? "text-rouge" : "text-vert"}`}>{m.quantite > 0 ? "+" : ""}{m.quantite}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Carte>
      </div>
    </>
  );
}
