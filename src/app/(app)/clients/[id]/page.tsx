import Link from "next/link";
import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { ArrowLeft, Download } from "lucide-react";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { voitTousLesLieux } from "@/lib/permissions";
import { CANAL_LABELS, STATUT_VENTE, dateCourte, dateHeure, eur } from "@/lib/format";
import { Carte, Message, PageHeader, Pastille, Vide } from "@/components/ui";
import { FormAction } from "@/components/form-action";
import { anonymiserClient, modifierClient } from "@/actions/clients";

export default async function ClientPage({ params, searchParams }: PageProps<"/clients/[id]">) {
  const user = await requirePermission("clients");
  const { id } = await params;
  const sp = await searchParams;
  const [c] = await db.select().from(schema.clients).where(eq(schema.clients.id, Number(id)));
  if (!c) notFound();
  const achats = await db.select({ v: schema.ventes, lieu: schema.lieux.nom }).from(schema.ventes)
    .innerJoin(schema.lieux, eq(schema.lieux.id, schema.ventes.lieuId))
    .where(eq(schema.ventes.clientId, c.id)).orderBy(desc(schema.ventes.date)).limit(100);
  const visibles = voitTousLesLieux(user.role) ? achats : achats.filter((a) => user.lieuIds.includes(a.v.lieuId));
  const total = achats.filter((a) => a.v.statut !== "annulee").reduce((s, a) => s + a.v.totalTtc, 0);
  const peutEffacer = user.role !== "conseiller";

  return (
    <>
      <Link href="/clients" className="btn-discret -ml-3 mb-4"><ArrowLeft size={16} /> Clients</Link>
      <PageHeader
        surtitre={c.type === "particulier" ? "Client" : "Client professionnel"}
        titre={c.nom}
        description={`Fiche créée le ${dateCourte(c.createdAt)} · ${achats.length} achat(s) · ${eur(total)} TTC`}
        actions={c.anonymiseLe ? <Pastille>Anonymisé le {dateCourte(c.anonymiseLe)}</Pastille> : c.consentementMarketing ? <Pastille ton="vert">Accepte les communications</Pastille> : null}
      />
      {sp.anonymise && <Message>Les données personnelles ont été effacées. Les ventes restent en comptabilité, sans nom.</Message>}
      {sp.erreur === "confirmation" && <Message ton="rouge">Tapez EFFACER en majuscules pour confirmer l&apos;effacement.</Message>}
      <div className="grid gap-6 lg:grid-cols-3">
        <Carte titre="Achats" padding={false} className="lg:col-span-2">
          {visibles.length === 0 ? <Vide titre="Aucun achat" texte={achats.length ? "Les achats de ce client ont eu lieu dans d'autres points de vente." : "Ce client n'a encore rien acheté."} /> : (
            <div className="overflow-x-auto">
              <table className="tableau">
                <thead><tr><th>Vente</th><th className="hidden sm:table-cell">Canal</th><th className="text-right">Total TTC</th><th>Statut</th></tr></thead>
                <tbody>
                  {visibles.map(({ v, lieu }) => (
                    <tr key={v.id}>
                      <td><Link href={`/ventes/${v.id}`} className="hover:text-or">{v.numero}</Link><p className="text-xs text-gris">{dateHeure(v.date)} · {lieu}</p></td>
                      <td className="hidden text-gris sm:table-cell">{CANAL_LABELS[v.canal]}</td>
                      <td className="text-right font-medium">{eur(v.totalTtc)}</td>
                      <td><Pastille ton={STATUT_VENTE[v.statut].ton}>{STATUT_VENTE[v.statut].label}</Pastille></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Carte>
        <div className="space-y-6">
          {!c.anonymiseLe && (
            <Carte titre="Coordonnées">
              <FormAction action={modifierClient} bouton="Enregistrer" className="space-y-3">
                <input type="hidden" name="id" value={c.id} />
                <div><label className="etiquette" htmlFor="nom">Nom</label><input id="nom" name="nom" defaultValue={c.nom} required className="champ" /></div>
                <div><label className="etiquette" htmlFor="email">E-mail</label><input id="email" name="email" type="email" defaultValue={c.email ?? ""} className="champ" /></div>
                <div><label className="etiquette" htmlFor="telephone">Téléphone</label><input id="telephone" name="telephone" type="tel" defaultValue={c.telephone ?? ""} className="champ" /></div>
                <div><label className="etiquette" htmlFor="ville">Ville</label><input id="ville" name="ville" defaultValue={c.ville ?? ""} className="champ" /></div>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="consentement" defaultChecked={c.consentementMarketing} className="accent-or" /> Accepte les communications (RGPD)</label>
                {c.consentementLe && <p className="text-xs text-gris">Choix enregistré le {dateHeure(c.consentementLe)}</p>}
              </FormAction>
            </Carte>
          )}
          <Carte titre="Données personnelles (RGPD)">
            <p className="text-sm text-gris">Si le client demande ses données, téléchargez-les et envoyez-les-lui. S&apos;il demande leur effacement, anonymisez la fiche : les ventes restent pour la comptabilité, sans son nom.</p>
            <a href={`/api/clients/${c.id}/donnees`} className="btn-secondaire mt-4 w-full"><Download size={15} /> Télécharger ses données</a>
            {peutEffacer && !c.anonymiseLe && (
              <form action={anonymiserClient} className="mt-4 space-y-2 border-t border-ivoire-2 pt-4">
                <input type="hidden" name="id" value={c.id} />
                <label className="etiquette" htmlFor="confirmation">Pour effacer, tapez EFFACER</label>
                <input id="confirmation" name="confirmation" autoComplete="off" className="champ" />
                <button className="btn-secondaire w-full text-rouge">Anonymiser définitivement</button>
              </form>
            )}
          </Carte>
        </div>
      </div>
    </>
  );
}
