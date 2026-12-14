import type { Metadata } from "next";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePermission } from "@/lib/guard";
import { lieuxVisibles } from "@/lib/queries/lieux";
import { dateCourte, eur, num } from "@/lib/format";
import { Carte, PageHeader, Pastille, Vide } from "@/components/ui";
import { FormAction } from "@/components/form-action";
import { cloturerCaisse } from "@/actions/caisse";
import { totauxJour } from "@/lib/queries/caisse";
import { SelecteurJour } from "./selecteur";

export const metadata: Metadata = { title: "Clôture de caisse" };

const aujourdhuiParis = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(new Date());

export default async function CaissePage({ searchParams }: PageProps<"/caisse">) {
  const user = await requirePermission("caisse");
  const sp = (await searchParams) as Record<string, string | undefined>;
  const lieux = (await lieuxVisibles(user)).filter((l) => l.type === "boutique" || l.type === "salon");
  if (lieux.length === 0) return <Vide titre="Aucun point de vente" texte="Ajoutez une boutique dans Paramètres." />;
  const lieu = lieux.find((l) => l.id === Number(sp.lieu)) ?? lieux[0];
  const jour = /^\d{4}-\d{2}-\d{2}$/.test(sp.jour ?? "") ? sp.jour! : aujourdhuiParis();

  const [totaux, [deja], historique, [precedente]] = await Promise.all([
    totauxJour(lieu.id, jour),
    db.execute<{ id: number; ecart: number; especes_comptees: number; auteur: string | null }>(sql`
      select c.id, c.ecart, c.especes_comptees, u.nom auteur from clotures c left join users u on u.id = c.user_id where c.lieu_id = ${lieu.id} and c.jour = ${jour}`),
    db.execute<{ id: number; jour: string; nb_ventes: number; ca_ttc: number; fond_caisse: number; especes_comptees: number; ecart: number; remise_banque: number; notes: string | null; auteur: string | null }>(sql`
      select c.*, u.nom auteur from clotures c left join users u on u.id = c.user_id where c.lieu_id = ${lieu.id} order by c.jour desc limit 30`),
    db.execute<{ reste: number }>(sql`select (especes_comptees - remise_banque)::int reste from clotures where lieu_id = ${lieu.id} and jour < ${jour}::date order by jour desc limit 1`),
  ]);
  const ca = totaux.reduce((s, t) => s + t.total, 0);
  const especes = totaux.find((t) => t.paiement === "Espèces")?.total ?? 0;
  const fondPropose = precedente?.reste ?? 15000;
  const cumulEcarts = historique.reduce((s, h) => s + h.ecart, 0);

  return (
    <>
      <PageHeader
        surtitre="Commerce"
        titre="Clôture de caisse"
        description="Chaque soir, comptez les espèces du tiroir : le logiciel les rapproche des ventes en espèces importées de la caisse et garde l'historique des écarts et des remises en banque."
        actions={<SelecteurJour lieux={lieux.map((l) => ({ id: l.id, nom: l.nom }))} lieuId={lieu.id} jour={jour} />}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="carte p-5"><p className="surtitre">Ventes du {dateCourte(jour)}</p><p className="mt-2 font-display text-4xl">{num(totaux.reduce((s, t) => s + t.nb, 0))}</p></div>
        <div className="carte p-5"><p className="surtitre">Chiffre d&apos;affaires TTC</p><p className="mt-2 font-display text-4xl">{eur(ca)}</p></div>
        <div className="carte p-5"><p className="surtitre">Écarts cumulés (30 clôtures)</p><p className={`mt-2 font-display text-4xl ${cumulEcarts < 0 ? "text-rouge" : ""}`}>{eur(cumulEcarts)}</p></div>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Carte titre="Encaissements par moyen de paiement" padding={false}>
          {totaux.length === 0 ? <Vide titre="Aucune vente ce jour-là" texte="Importez d'abord les ventes de la caisse (Shopify et caisse), ou choisissez un autre jour." /> : (
            <table className="tableau">
              <thead><tr><th>Moyen de paiement</th><th className="text-right">Ventes</th><th className="text-right">Montant</th></tr></thead>
              <tbody>
                {totaux.map((t) => <tr key={t.paiement}><td>{t.paiement}</td><td className="text-right text-gris">{t.nb}</td><td className="text-right font-medium">{eur(t.total)}</td></tr>)}
                <tr><td className="font-medium">Total</td><td /><td className="text-right font-display text-xl">{eur(ca)}</td></tr>
              </tbody>
            </table>
          )}
        </Carte>
        <Carte titre={deja ? "Journée clôturée" : "Clôturer la journée"}>
          {deja ? (
            <p className="text-sm text-gris">
              Clôturée par {deja.auteur ?? "–"} : {eur(deja.especes_comptees)} comptés,{" "}
              {deja.ecart === 0 ? <Pastille ton="vert">aucun écart</Pastille> : <Pastille ton="rouge">écart {eur(deja.ecart)}</Pastille>}.
            </p>
          ) : (
            <FormAction action={cloturerCaisse} bouton="Clôturer la caisse" className="space-y-3">
              <input type="hidden" name="lieuId" value={lieu.id} />
              <input type="hidden" name="jour" value={jour} />
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="etiquette" htmlFor="fondCaisse">Fond de caisse du matin (€)</label>
                  <input id="fondCaisse" name="fondCaisse" inputMode="decimal" defaultValue={(fondPropose / 100).toFixed(2).replace(".", ",")} className="champ" />
                </div>
                <div>
                  <label className="etiquette" htmlFor="especesComptees">Espèces comptées ce soir (€)</label>
                  <input id="especesComptees" name="especesComptees" inputMode="decimal" required className="champ" />
                </div>
                <div>
                  <label className="etiquette" htmlFor="remiseBanque">Remise en banque (€)</label>
                  <input id="remiseBanque" name="remiseBanque" inputMode="decimal" defaultValue="0" className="champ" />
                </div>
                <div>
                  <label className="etiquette" htmlFor="notes">Commentaire</label>
                  <input id="notes" name="notes" className="champ" placeholder="Rendu monnaie, avance…" />
                </div>
              </div>
              <p className="text-sm text-gris">Attendu dans le tiroir : fond de caisse + {eur(especes)} de ventes en espèces.</p>
            </FormAction>
          )}
        </Carte>
      </div>
      <Carte titre={`Historique · ${lieu.nom}`} padding={false} className="mt-6">
        {historique.length === 0 ? <Vide titre="Aucune clôture" /> : (
          <div className="overflow-x-auto">
            <table className="tableau">
              <thead><tr><th>Jour</th><th className="text-right">Ventes</th><th className="text-right">CA TTC</th><th className="text-right">Espèces comptées</th><th className="text-right">Remise banque</th><th className="text-right">Écart</th></tr></thead>
              <tbody>
                {historique.map((h) => (
                  <tr key={h.id}>
                    <td>{dateCourte(h.jour)}<p className="text-xs text-gris">{h.auteur}{h.notes ? ` · ${h.notes}` : ""}</p></td>
                    <td className="text-right text-gris">{h.nb_ventes}</td>
                    <td className="text-right">{eur(h.ca_ttc)}</td>
                    <td className="text-right">{eur(h.especes_comptees)}</td>
                    <td className="text-right text-gris">{eur(h.remise_banque)}</td>
                    <td className="text-right">{h.ecart === 0 ? <span className="text-gris">–</span> : <Pastille ton={h.ecart < 0 ? "rouge" : "ambre"}>{eur(h.ecart)}</Pastille>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Carte>
    </>
  );
}
