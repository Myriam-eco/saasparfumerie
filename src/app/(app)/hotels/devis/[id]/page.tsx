import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { FileDown } from "lucide-react";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { lieuxActifs } from "@/lib/queries/lieux";
import { dateCourte, eur, jourIso, num } from "@/lib/format";
import { Carte, PageHeader, Pastille } from "@/components/ui";
import { FormAction } from "@/components/form-action";
import { accepterDevis, changerStatutDevis, envoyerDevis } from "@/actions/b2b";
import { STATUT_DEVIS } from "../../statuts";

export const metadata: Metadata = { title: "Devis" };

export default async function DevisPage({ params }: PageProps<"/hotels/devis/[id]">) {
  await requirePermission("b2b");
  const { id } = await params;
  const [d] = await db.select({ d: schema.devis, client: schema.clients }).from(schema.devis).innerJoin(schema.clients, eq(schema.clients.id, schema.devis.clientId)).where(eq(schema.devis.id, Number(id)));
  if (!d) notFound();
  const [lignes, lieux, vente] = await Promise.all([
    db.select().from(schema.devisLignes).where(eq(schema.devisLignes.devisId, d.d.id)).orderBy(schema.devisLignes.id),
    lieuxActifs(),
    d.d.venteId ? db.select().from(schema.ventes).where(eq(schema.ventes.id, d.d.venteId)).then((r) => r[0]) : null,
  ]);
  const expire = new Date(new Date(d.d.date).getTime() + d.d.validiteJours * 864e5).toISOString().slice(0, 10) < jourIso();
  const statut = d.d.statut === "envoye" && expire ? "expire" : d.d.statut;
  const s = STATUT_DEVIS[statut];
  const ouvert = d.d.statut === "brouillon" || d.d.statut === "envoye";
  const sansArticle = lignes.every((l) => !l.varianteId);

  return (
    <>
      <PageHeader
        surtitre={<Link href="/hotels" className="hover:text-or">Hôtels et devis</Link>}
        titre={`Devis ${d.d.numero}`}
        description={<>{d.client.nom} · {dateCourte(d.d.date)} · valable {d.d.validiteJours} jours {d.d.objet ? `· ${d.d.objet}` : ""}</>}
        actions={<><Pastille ton={s.ton}>{s.label}</Pastille><a href={`/api/devis/${d.d.id}/pdf`} target="_blank" className="btn-secondaire"><FileDown size={16} /> PDF</a></>}
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <Carte padding={false} className="lg:col-span-2">
          <table className="tableau">
            <thead><tr><th>Désignation</th><th className="text-right">Quantité</th><th className="text-right">PU HT</th><th className="text-right">Total HT</th></tr></thead>
            <tbody>
              {lignes.map((l) => (
                <tr key={l.id}><td>{l.designation}</td><td className="text-right">{num(l.quantite)}</td><td className="text-right">{eur(l.prixUnitaireHt)}</td><td className="text-right">{eur(l.prixUnitaireHt * l.quantite)}</td></tr>
              ))}
              <tr><td colSpan={3} className="text-right font-medium">Total HT</td><td className="text-right font-display text-xl">{eur(d.d.totalHt)}</td></tr>
            </tbody>
          </table>
          {d.d.notes && <p className="whitespace-pre-line border-t border-ivoire-2 p-5 text-sm text-gris">{d.d.notes}</p>}
        </Carte>
        <div className="space-y-6">
          {vente && (
            <Carte titre="Commande">
              <p className="text-sm">Devis accepté : commande <Link href={`/ventes/${vente.id}`} className="text-or underline">{vente.numero}</Link>, facture {vente.numeroFacture}.</p>
            </Carte>
          )}
          {ouvert && (
            <>
              <Carte titre="Envoyer au client">
                <p className="mb-2 text-sm text-gris">Le PDF part par e-mail à {d.client.email ?? "(aucune adresse sur la fiche)"} et une relance est programmée à 7 jours.</p>
                <FormAction action={envoyerDevis} bouton={d.d.statut === "envoye" ? "Renvoyer" : "Envoyer le devis"}><input type="hidden" name="id" value={d.d.id} /></FormAction>
              </Carte>
              <Carte titre="Le client accepte">
                {sansArticle ? <p className="text-sm text-gris">Ce devis ne contient que des prestations libres : enregistrez la commande depuis les ventes.</p> : (
                  <FormAction action={accepterDevis} bouton="Transformer en commande" className="space-y-3">
                    <input type="hidden" name="id" value={d.d.id} />
                    <p className="text-sm text-gris">Crée la commande et sa facture (échéance 30 jours) et sort le stock du lieu d&apos;expédition.</p>
                    <div>
                      <label className="etiquette" htmlFor="lieuId">Expédié depuis</label>
                      <select id="lieuId" name="lieuId" defaultValue={lieux.find((l) => l.type === "atelier")?.id} className="champ">{lieux.filter((l) => l.type === "atelier" || l.type === "reserve" || l.type === "boutique").map((l) => <option key={l.id} value={l.id}>{l.nom}</option>)}</select>
                    </div>
                  </FormAction>
                )}
              </Carte>
              <form action={changerStatutDevis}>
                <input type="hidden" name="id" value={d.d.id} /><input type="hidden" name="statut" value="refuse" />
                <button className="btn-discret text-rouge">Marquer comme refusé</button>
              </form>
            </>
          )}
          <Link href={`/partenaires/${d.client.id}`} className="btn-secondaire">Fiche partenaire</Link>
        </div>
      </div>
    </>
  );
}
