import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { ArrowLeft, FileDown, Send } from "lucide-react";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { dateCourte, eur, num } from "@/lib/format";
import { STATUT_COMMANDE } from "@/lib/statuts";
import { Carte, PageHeader, Pastille } from "@/components/ui";
import { FormAction } from "@/components/form-action";
import { changerStatutCommande, receptionner } from "@/actions/achats";
import { envoyerCommande, relancerCommande } from "@/actions/echanges";
import { SuiviFournisseur } from "@/components/suivi-fournisseur";
import { dateHeure } from "@/lib/format";

export default async function CommandePage({ params }: PageProps<"/achats/[id]">) {
  const user = await requirePermission("achats");
  const { id } = await params;
  const [c] = await db.select({ c: schema.commandesAchat, fournisseur: schema.fournisseurs, lieu: schema.lieux.nom })
    .from(schema.commandesAchat)
    .innerJoin(schema.fournisseurs, eq(schema.fournisseurs.id, schema.commandesAchat.fournisseurId))
    .innerJoin(schema.lieux, eq(schema.lieux.id, schema.commandesAchat.lieuId))
    .where(eq(schema.commandesAchat.id, Number(id)));
  if (!c) notFound();
  const lignes = await db.select({ l: schema.commandeAchatLignes, sku: schema.variantes.sku, composant: schema.composants.nom, unite: schema.composants.unite })
    .from(schema.commandeAchatLignes).leftJoin(schema.variantes, eq(schema.variantes.id, schema.commandeAchatLignes.varianteId))
    .leftJoin(schema.composants, eq(schema.composants.id, schema.commandeAchatLignes.composantId))
    .where(eq(schema.commandeAchatLignes.commandeId, c.c.id)).orderBy(schema.commandeAchatLignes.id);
  const s = STATUT_COMMANDE[c.c.statut];
  const ecrire = user.role !== "comptable";
  const aRecevoir = ecrire && (c.c.statut === "envoyee" || c.c.statut === "partielle");

  return (
    <>
      <Link href="/achats" className="btn-discret -ml-3 mb-4"><ArrowLeft size={16} /> Achats</Link>
      <PageHeader
        surtitre={<Link href={`/fournisseurs/${c.fournisseur.id}`} className="hover:text-or">{c.fournisseur.nom}</Link>}
        titre={`Commande ${c.c.numero}`}
        description={`Passée le ${dateCourte(c.c.date)} · livraison à ${c.lieu}${c.c.datePrevue ? ` prévue le ${dateCourte(c.c.datePrevue)}` : ""}`}
        actions={<Pastille ton={s.ton}>{s.label}</Pastille>}
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <Carte titre={aRecevoir ? "Lignes et réception" : "Lignes"} className="lg:col-span-2" padding={false}>
          <FormAction action={receptionner} bouton="Enregistrer la réception" boutonClass={aRecevoir ? "btn-or" : "hidden"} className={aRecevoir ? "pb-5 [&>div:last-child]:px-5" : ""}>
            <input type="hidden" name="id" value={c.c.id} />
            <div className="overflow-x-auto">
              <table className="tableau">
                <thead><tr><th>Désignation</th><th className="text-right">Commandé</th><th className="text-right">Reçu</th><th className="text-right">PU HT</th><th className="text-right">Total HT</th>{aRecevoir && <th className="text-right">Reçu ce jour</th>}</tr></thead>
                <tbody>
                  {lignes.map(({ l, sku, composant, unite }) => (
                    <tr key={l.id}>
                      <td>{l.designation}<p className="text-xs text-gris">{sku ? `Entre en stock : ${sku}` : composant ? `Stock de composants : ${composant} (${unite})` : "Service ou frais (hors stock)"}</p></td>
                      <td className="text-right">{num(l.quantite)}</td>
                      <td className={`text-right ${l.quantiteRecue >= l.quantite ? "text-vert" : ""}`}>{num(l.quantiteRecue)}</td>
                      <td className="text-right text-gris">{eur(l.prixUnitaireHt)}</td>
                      <td className="text-right">{eur(l.prixUnitaireHt * l.quantite)}</td>
                      {aRecevoir && (
                        <td className="text-right">
                          {l.quantiteRecue < l.quantite ? (
                            <input name={`recu_${l.id}`} type="number" min={0} max={l.quantite - l.quantiteRecue} placeholder={String(l.quantite - l.quantiteRecue)} className="champ ml-auto w-24 text-right" aria-label={`Quantité reçue pour ${l.designation}`} />
                          ) : <span className="text-xs text-vert">complet</span>}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end border-t border-ivoire-2 px-5 py-4">
              <p>Total HT <span className="ml-2 font-display text-2xl">{eur(c.c.totalHt)}</span></p>
            </div>
          </FormAction>
        </Carte>
        <div className="space-y-6">
          <Carte titre="Fournisseur">
            <div className="space-y-1 text-sm">
              <p className="font-medium">{c.fournisseur.nom}</p>
              {c.fournisseur.contact && <p className="text-gris">{c.fournisseur.contact}</p>}
              {c.fournisseur.email && <p><a className="text-or hover:underline" href={`mailto:${c.fournisseur.email}?subject=${encodeURIComponent(`Commande ${c.c.numero}`)}`}>{c.fournisseur.email}</a></p>}
              {c.fournisseur.telephone && <p className="text-gris">{c.fournisseur.telephone}</p>}
              {c.fournisseur.conditionsPaiement && <p className="text-gris">Paiement : {c.fournisseur.conditionsPaiement}</p>}
            </div>
            {c.c.notes && <p className="mt-3 border-t border-ivoire-2 pt-3 text-sm text-gris">{c.c.notes}</p>}
          </Carte>
          {ecrire && c.c.statut !== "annulee" && c.c.statut !== "recue" && (
            <Carte titre="Envoi au fournisseur" action={<a href={`/api/achats/${c.c.id}/pdf`} target="_blank" rel="noreferrer" className="btn-discret text-sm"><FileDown size={16} /> PDF</a>}>
              <div className="mb-4 space-y-1 text-sm">
                <p className="text-gris">{c.c.envoyeeLe ? `Envoyée le ${dateHeure(c.c.envoyeeLe)}` : "Pas encore envoyée."}</p>
                {c.c.confirmeeLe
                  ? <p className="text-vert">Confirmée par le fournisseur le {dateCourte(c.c.confirmeeLe)}{c.c.dateConfirmee ? `, livraison le ${dateCourte(c.c.dateConfirmee)}` : ""}.</p>
                  : c.c.envoyeeLe && <p className="text-ambre">En attente de confirmation du fournisseur.</p>}
                {c.c.nbRelances > 0 && <p className="text-gris">{c.c.nbRelances} relance(s), la dernière le {dateCourte(c.c.derniereRelance!)}.</p>}
              </div>
              {!c.c.envoyeeLe ? (
                <FormAction action={envoyerCommande} bouton="Envoyer le bon de commande" className="space-y-2">
                  <input type="hidden" name="id" value={c.c.id} />
                  <textarea name="message" rows={3} className="champ" aria-label="Message au fournisseur" placeholder={`Message (facultatif). Par défaut : « Veuillez trouver ci-joint notre bon de commande ${c.c.numero}. »`} />
                  <p className="text-xs text-gris">Le PDF part par e-mail à {c.fournisseur.email ?? "(e-mail manquant sur la fiche)"}, avec un lien pour confirmer en un clic.</p>
                </FormAction>
              ) : (
                <div className="space-y-3">
                  {(c.c.statut === "envoyee" || c.c.statut === "partielle") && (
                    <FormAction action={relancerCommande} bouton="Relancer le fournisseur" boutonClass="btn-secondaire"><input type="hidden" name="id" value={c.c.id} /></FormAction>
                  )}
                  <FormAction action={envoyerCommande} bouton="Renvoyer le bon de commande" boutonClass="btn-discret text-sm"><input type="hidden" name="id" value={c.c.id} /></FormAction>
                </div>
              )}
              {c.c.statut === "brouillon" && (
                <form action={changerStatutCommande} className="mt-3 border-t border-ivoire-2 pt-3">
                  <input type="hidden" name="id" value={c.c.id} /><input type="hidden" name="statut" value="envoyee" />
                  <button className="btn-discret w-full text-sm"><Send size={14} /> Déjà transmise autrement : marquer comme envoyée</button>
                </form>
              )}
            </Carte>
          )}
          {ecrire && (c.c.statut === "brouillon" || c.c.statut === "envoyee") && (
            <form action={changerStatutCommande}><input type="hidden" name="id" value={c.c.id} /><input type="hidden" name="statut" value="annulee" /><button className="btn-discret w-full text-rouge">Annuler la commande</button></form>
          )}
        </div>
      </div>
      <div className="mt-6">
        <SuiviFournisseur fournisseurId={c.fournisseur.id} commandeId={c.c.id} ecrire={ecrire} />
      </div>
    </>
  );
}
