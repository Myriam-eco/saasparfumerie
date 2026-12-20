import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { can, voitTousLesLieux } from "@/lib/permissions";
import { CANAL_LABELS, SOURCE_LABELS, STATUT_VENTE, dateHeure, eur, percent } from "@/lib/format";
import { Carte, Message, PageHeader, Pastille } from "@/components/ui";
import { annulerVente, marquerPayee } from "@/actions/ventes";
import { envoyerFacture, relancerFacture } from "@/actions/revendeurs";
import { FormAction } from "@/components/form-action";
import { dateCourte } from "@/lib/format";

export default async function VentePage({ params, searchParams }: PageProps<"/ventes/[id]">) {
  const user = await requirePermission("ventes_voir");
  const { id } = await params;
  const sp = await searchParams;
  const [v] = await db
    .select({ vente: schema.ventes, client: schema.clients, lieu: schema.lieux.nom, vendeur: schema.users.nom })
    .from(schema.ventes)
    .leftJoin(schema.clients, eq(schema.clients.id, schema.ventes.clientId))
    .innerJoin(schema.lieux, eq(schema.lieux.id, schema.ventes.lieuId))
    .leftJoin(schema.users, eq(schema.users.id, schema.ventes.userId))
    .where(eq(schema.ventes.id, Number(id)));
  if (!v || (!voitTousLesLieux(user.role) && !user.lieuIds.includes(v.vente.lieuId))) notFound();
  const lignes = await db
    .select({ l: schema.venteLignes, produit: schema.produits.nom, format: schema.variantes.format, sku: schema.variantes.sku })
    .from(schema.venteLignes)
    .innerJoin(schema.variantes, eq(schema.variantes.id, schema.venteLignes.varianteId))
    .innerJoin(schema.produits, eq(schema.produits.id, schema.variantes.produitId))
    .where(eq(schema.venteLignes.venteId, v.vente.id));
  const marges = can(user.role, "voir_marges");
  const s = STATUT_VENTE[v.vente.statut];
  const marge = v.vente.totalHt - v.vente.coutTotal;

  return (
    <>
      <Link href="/ventes" className="btn-discret -ml-3 mb-4"><ArrowLeft size={16} /> Ventes</Link>
      <PageHeader
        surtitre={`${CANAL_LABELS[v.vente.canal]} · ${v.lieu}`}
        titre={`Vente ${v.vente.numero}`}
        description={`${dateHeure(v.vente.date)} · ${SOURCE_LABELS[v.vente.source] ?? v.vente.source}${v.vendeur ? ` · ${v.vendeur}` : ""}`}
        actions={<Pastille ton={s.ton}>{s.label}</Pastille>}
      />
      {sp.ok && <Message>Vente enregistrée. Le stock et le chiffre d&apos;affaires sont à jour.</Message>}
      {v.vente.statut === "annulee" && (
        <Message ton="ambre">
          Vente annulée{v.vente.annuleeLe ? ` le ${dateHeure(v.vente.annuleeLe)}` : ""}{v.vente.motifAnnulation ? ` : ${v.vente.motifAnnulation}` : ""}. Les articles sont revenus en stock
          {v.vente.numeroAvoir ? `, et l'avoir ${v.vente.numeroAvoir} annule la facture ${v.vente.numeroFacture} en comptabilité` : ""}.
        </Message>
      )}
      <div className="grid gap-6 lg:grid-cols-3">
        <Carte titre="Articles" className="lg:col-span-2" padding={false}>
          <table className="tableau">
            <thead><tr><th>Article</th><th className="text-right">Qté</th><th className="text-right">Prix unitaire</th><th className="text-right">Remise</th><th className="text-right">Total TTC</th></tr></thead>
            <tbody>
              {lignes.map(({ l, produit, format, sku }) => (
                <tr key={l.id}>
                  <td><p>{produit} <span className="text-gris">{format}</span></p><p className="text-xs text-gris-clair">{sku}</p></td>
                  <td className="text-right">{l.quantite}</td>
                  <td className="text-right">{eur(l.prixUnitaireTtc)}</td>
                  <td className="text-right text-gris">{l.remisePct ? `${l.remisePct} %` : "–"}</td>
                  <td className="text-right font-medium">{eur(Math.round(l.prixUnitaireTtc * l.quantite * (1 - l.remisePct / 100)))}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <dl className="space-y-1 border-t border-ivoire-2 px-5 py-4 text-sm">
            <div className="flex justify-between text-gris"><dt>Total HT</dt><dd>{eur(v.vente.totalHt)}</dd></div>
            <div className="flex justify-between text-gris"><dt>TVA 20 %</dt><dd>{eur(v.vente.totalTtc - v.vente.totalHt)}</dd></div>
            <div className="flex justify-between pt-1 text-base"><dt>Total TTC</dt><dd className="font-display text-2xl">{eur(v.vente.totalTtc)}</dd></div>
            {marges && <div className="flex justify-between text-gris"><dt>Marge brute</dt><dd>{eur(marge)} ({v.vente.totalHt ? percent(marge / v.vente.totalHt) : "–"})</dd></div>}
          </dl>
        </Carte>
        <div className="space-y-6">
          <Carte titre="Client">
            {v.client ? (
              <div className="text-sm">
                <p className="font-medium">{v.client.nom}</p>
                {v.client.email && <p className="text-gris">{v.client.email}</p>}
                {v.client.ville && <p className="text-gris">{v.client.ville}</p>}
              </div>
            ) : <p className="text-sm text-gris">Client de passage</p>}
          </Carte>
          <Carte titre="Paiement">
            <p className="text-sm">{v.vente.moyenPaiement ?? "–"}</p>
            {v.vente.notes && <p className="mt-2 text-sm text-gris">{v.vente.notes}</p>}
            {v.vente.statut === "a_payer" && can(user.role, "ventes_creer") && (
              <form action={marquerPayee} className="mt-4">
                <input type="hidden" name="id" value={v.vente.id} />
                <button className="btn-or w-full">Marquer comme encaissée</button>
              </form>
            )}
          </Carte>
          {v.vente.numeroFacture && (
            <Carte titre={`Facture ${v.vente.numeroFacture}`} action={<a href={`/api/ventes/${v.vente.id}/facture`} target="_blank" rel="noreferrer" className="btn-discret text-sm">PDF</a>}>
              {v.vente.numeroAvoir && (
                <p className="mb-3 text-sm">
                  Annulée par l&apos;avoir <strong>{v.vente.numeroAvoir}</strong>.{" "}
                  <a href={`/api/ventes/${v.vente.id}/facture?avoir=1`} target="_blank" rel="noreferrer" className="text-or underline">Avoir en PDF</a>
                </p>
              )}
              {v.vente.echeance && v.vente.statut !== "annulee" && (
                <p className={`mb-3 text-sm ${v.vente.statut === "a_payer" && v.vente.echeance < new Date().toISOString().slice(0, 10) ? "text-rouge" : "text-gris"}`}>
                  Échéance le {dateCourte(v.vente.echeance)}{v.vente.statut === "a_payer" && v.vente.echeance < new Date().toISOString().slice(0, 10) ? " : en retard" : ""}
                </p>
              )}
              {can(user.role, "depots") && v.vente.statut !== "annulee" && (
                <div className="space-y-2">
                  <FormAction action={envoyerFacture} bouton="Envoyer la facture par e-mail" boutonClass="btn-secondaire"><input type="hidden" name="id" value={v.vente.id} /></FormAction>
                  {v.vente.statut === "a_payer" && (
                    <FormAction action={relancerFacture} bouton="Relancer le paiement" boutonClass="btn-discret text-sm"><input type="hidden" name="id" value={v.vente.id} /></FormAction>
                  )}
                </div>
              )}
            </Carte>
          )}
          {v.vente.statut !== "annulee" && can(user.role, "ventes_annuler") && (
            <Carte titre="Annuler la vente">
              <form action={annulerVente} className="space-y-3">
                <input type="hidden" name="id" value={v.vente.id} />
                <p className="text-xs text-gris">Les articles reviennent en stock. L&apos;annulation est tracée dans le journal{v.vente.numeroFacture ? " et un avoir est émis : la facture n'est jamais supprimée" : ""}.</p>
                <input name="motif" required placeholder="Motif (retour client, erreur…)" className="champ" />
                <button className="btn-secondaire w-full text-rouge">Annuler la vente</button>
              </form>
            </Carte>
          )}
        </div>
      </div>
    </>
  );
}
