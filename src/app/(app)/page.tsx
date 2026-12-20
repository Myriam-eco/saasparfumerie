import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertTriangle, ArrowDownRight, ArrowUpRight } from "lucide-react";
import { requireUser } from "@/lib/session";
import { can } from "@/lib/permissions";
import { filtreLieux } from "@/lib/queries/lieux";
import { alertes as alertesAuto } from "@/lib/alertes";
import { kpis, caMensuel, caParLieu, topProduits, alertesStock, dernieresVentes, enAttente } from "@/lib/queries/dashboard";
import { eur, eur0, num, percent, dateHeure, CANAL_LABELS } from "@/lib/format";
import { Carte, PageHeader, Pastille, Message } from "@/components/ui";
import { FiltreLieu } from "@/components/filtre-lieu";
import { GraphCA } from "@/components/graph-ca";

export default async function TableauDeBord({ searchParams }: PageProps<"/">) {
  const user = await requireUser();
  if (!can(user.role, "dashboard")) redirect(can(user.role, "ventes_voir") ? "/ventes" : "/stocks");
  const sp = await searchParams;
  const { visibles, ids, choisi } = await filtreLieux(user, sp.lieu as string | undefined);
  const marges = can(user.role, "voir_marges");

  const [k, mensuel, parLieu, top, alertes, dernieres, attente, auto] = await Promise.all([
    kpis(ids), caMensuel(ids), caParLieu(ids), topProduits(ids), alertesStock(ids), dernieresVentes(ids), enAttente(), alertesAuto(user.role),
  ]);
  const margeMois = k.mois.ht ? (k.mois.ht - k.mois.cout) / k.mois.ht : 0;
  const panier = k.mois.nb ? k.mois.ca / k.mois.nb : 0;
  const panierN1 = k.moisN1.nb ? k.moisN1.ca / k.moisN1.nb : 0;
  const maxLieu = Math.max(1, ...parLieu.map((l) => l.ca));
  const dateLongue = new Date(`${k.auj}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  return (
    <>
      <PageHeader
        surtitre={dateLongue}
        titre={`Bonjour${user.role === "dirigeant" ? "" : `, ${user.nom.split(" ")[0]}`}`}
        description="Le chiffre d'affaires, les stocks et ce qui attend votre attention, en temps réel."
        actions={<FiltreLieu lieux={visibles} valeur={choisi} />}
      />
      {sp.refus && <Message ton="ambre">Cette page n&apos;est pas accessible avec votre rôle.</Message>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Aujourd'hui" valeur={eur0(k.jour.ca)} detail={`${num(k.jour.nb)} vente${k.jour.nb > 1 ? "s" : ""}`} evol={evol(k.jour.ca, k.jourN1.ca)} compare="vs même jour sem. dernière" />
        <Stat label="Ce mois-ci" valeur={eur0(k.mois.ca)} detail={`${num(k.mois.nb)} ventes`} evol={evol(k.mois.ca, k.moisN1.ca)} compare="vs même période N-1" accent />
        <Stat label="Depuis le 1er janvier" valeur={eur0(k.annee.ca)} detail={`${num(k.annee.nb)} ventes`} evol={evol(k.annee.ca, k.anneeN1.ca)} compare="vs N-1 à date" />
        {marges ? (
          <Stat label="Marge brute du mois" valeur={percent(margeMois)} detail={`${eur0(k.mois.ht - k.mois.cout)} HT · panier moyen ${eur0(panier)}`} evol={evol(panier, panierN1)} compare="panier vs N-1" />
        ) : (
          <Stat label="Panier moyen du mois" valeur={eur0(panier)} detail="TTC" evol={evol(panier, panierN1)} compare="vs N-1" />
        )}
      </div>

      {auto.length > 0 && (
        <Carte titre="À traiter" className="mt-6" padding={false} action={can(user.role, "pilotage") ? <Link href="/pilotage/synthese" className="text-xs text-or hover:underline">Synthèse du mois</Link> : undefined}>
          <ul className="grid divide-ivoire-2 sm:grid-cols-2 xl:grid-cols-3">
            {auto.map((a) => (
              <li key={a.titre} className="border-b border-ivoire-2">
                <Link href={a.href} className="flex items-start gap-3 px-5 py-3 text-sm hover:bg-ivoire/60">
                  <span className={`mt-1.5 size-2 shrink-0 rounded-full ${a.niveau === "critique" ? "bg-rouge" : a.niveau === "attention" ? "bg-ambre" : "bg-or"}`} />
                  <span>{a.titre}{a.detail && <span className="block text-xs text-gris">{a.detail}</span>}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Carte>
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Carte titre="Chiffre d'affaires par mois" className="xl:col-span-2" action={<span className="text-xs text-gris">TTC · 13 mois</span>}>
          <GraphCA data={mensuel} />
        </Carte>
        <Carte titre="Ce mois par lieu">
          <ul className="space-y-4">
            {parLieu.map((l) => (
              <li key={l.id}>
                <div className="mb-1.5 flex items-baseline justify-between text-sm">
                  <span>{l.nom}</span>
                  <span className="font-medium">{eur0(l.ca)}</span>
                </div>
                <div className="h-1.5 rounded-full bg-ivoire-2">
                  <div className="h-1.5 rounded-full bg-or" style={{ width: `${(l.ca / maxLieu) * 100}%` }} />
                </div>
                <p className="mt-1 text-xs text-gris">{num(l.nb)} ventes</p>
              </li>
            ))}
          </ul>
          {(attente.commandes > 0 || attente.transferts > 0 || attente.impayes > 0 || attente.composants > 0) && (
            <div className="mt-6 space-y-2 border-t border-ivoire-2 pt-4 text-sm">
              <p className="surtitre mb-2">En attente</p>
              {attente.commandes > 0 && can(user.role, "achats") && (
                <Link href="/achats" className="flex justify-between hover:text-or"><span>{attente.commandes} commande{attente.commandes > 1 ? "s" : ""} fournisseur</span><span className="text-gris">{eur0(attente.montantCommandes)} HT</span></Link>
              )}
              {attente.aRelancer > 0 && can(user.role, "achats") && (
                <Link href="/achats" className="flex justify-between text-rouge hover:text-or"><span>{attente.aRelancer} fournisseur{attente.aRelancer > 1 ? "s" : ""} à relancer</span><span>→</span></Link>
              )}
              {attente.composants > 0 && can(user.role, "production") && (
                <Link href="/production/composants?alertes=1" className="flex justify-between hover:text-or"><span>{attente.composants} composant{attente.composants > 1 ? "s" : ""} de fabrication sous le seuil</span><span className="text-gris">→</span></Link>
              )}
              {attente.facturesFournisseurs > 0 && can(user.role, "finance") && (
                <Link href="/finance" className="flex justify-between text-rouge hover:text-or"><span>{attente.facturesFournisseurs} facture{attente.facturesFournisseurs > 1 ? "s" : ""} fournisseur échue{attente.facturesFournisseurs > 1 ? "s" : ""}</span><span>→</span></Link>
              )}
              {attente.transferts > 0 && can(user.role, "transferts") && (
                <Link href="/transferts" className="flex justify-between hover:text-or"><span>{attente.transferts} transfert{attente.transferts > 1 ? "s" : ""} à réceptionner</span><span className="text-gris">→</span></Link>
              )}
              {attente.impayes > 0 && marges && (
                <Link href={can(user.role, "depots") ? "/depots" : "/ventes?statut=a_payer"} className="flex justify-between hover:text-or"><span>{attente.impayes} facture{attente.impayes > 1 ? "s" : ""} revendeur à encaisser</span><span className="text-gris">{eur0(attente.montantImpayes)}</span></Link>
              )}
            </div>
          )}
        </Carte>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Carte titre="Meilleures ventes" action={<span className="text-xs text-gris">30 derniers jours</span>} padding={false}>
          <table className="tableau">
            <tbody>
              {top.map((t, i) => (
                <tr key={`${t.produit}-${t.format}`}>
                  <td className="w-8 text-gris">{i + 1}</td>
                  <td><p>{t.produit}</p><p className="text-xs text-gris">{t.format} · {num(t.qte)} vendus</p></td>
                  <td className="text-right font-medium">{eur0(t.ca)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Carte>
        <Carte
          titre={<span className="inline-flex items-center gap-2">Alertes de stock {alertes.length > 0 && <Pastille ton="rouge">{alertes.length}</Pastille>}</span>}
          action={<Link href="/stocks?alertes=1" className="text-xs text-or hover:underline">Tout voir</Link>}
          padding={false}
        >
          {alertes.length === 0 ? (
            <p className="p-5 text-sm text-gris">Aucune déclinaison sous son seuil.</p>
          ) : (
            <table className="tableau">
              <tbody>
                {alertes.map((a) => (
                  <tr key={`${a.sku}-${a.lieu}`}>
                    <td><p className="flex items-center gap-1.5">{a.quantite === 0 && <AlertTriangle size={13} className="text-rouge" />}{a.produit} <span className="text-gris">{a.format}</span></p><p className="text-xs text-gris">{a.lieu}</p></td>
                    <td className="text-right"><Pastille ton={a.quantite === 0 ? "rouge" : "ambre"}>{a.quantite} / {a.seuil}</Pastille></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Carte>
        <Carte titre="Dernières ventes" action={<Link href="/ventes" className="text-xs text-or hover:underline">Toutes les ventes</Link>} padding={false}>
          <table className="tableau">
            <tbody>
              {dernieres.map((v) => (
                <tr key={v.id}>
                  <td>
                    <Link href={`/ventes/${v.id}`} className="hover:text-or">{v.client ?? "Client de passage"}</Link>
                    <p className="text-xs text-gris">{CANAL_LABELS[v.canal as keyof typeof CANAL_LABELS]} · {dateHeure(v.date)}</p>
                  </td>
                  <td className="text-right font-medium">{eur(Number(v.total_ttc))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Carte>
      </div>
    </>
  );
}

function evol(a: number, b: number) {
  if (!b) return null;
  return (a - b) / b;
}

function Stat({ label, valeur, detail, evol, compare, accent }: { label: string; valeur: string; detail: string; evol: number | null; compare: string; accent?: boolean }) {
  return (
    <div className={`carte p-5 ${accent ? "!border-or/40 bg-gradient-to-br from-white to-or-pale/60" : ""}`}>
      <p className="surtitre">{label}</p>
      <p className="mt-3 font-display text-[2.4rem] leading-none">{valeur}</p>
      <p className="mt-2 text-xs text-gris">{detail}</p>
      {evol !== null && (
        <p className={`mt-3 inline-flex items-center gap-1 text-xs font-medium ${evol >= 0 ? "text-vert" : "text-rouge"}`}>
          {evol >= 0 ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
          {evol >= 0 ? "+" : ""}{percent(evol)} <span className="font-normal text-gris">{compare}</span>
        </p>
      )}
    </div>
  );
}
