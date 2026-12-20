import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, ArrowLeftRight, ClipboardList, FlaskConical, Handshake, Hotel, Receipt, ScanLine, Truck, Upload, Wallet } from "lucide-react";

const ICONES = { Receipt, Hotel, ScanLine, Truck, ClipboardList, FlaskConical, Upload, Handshake, Wallet, ArrowLeftRight } as const;
import { requireUser } from "@/lib/session";
import { can } from "@/lib/permissions";
import { filtreLieux } from "@/lib/queries/lieux";
import { alertes as alertesAuto } from "@/lib/alertes";
import { kpis, caMensuel, caParLieu, topProduits, alertesStock, dernieresVentes, enAttente, aLancer, derniersMouvements } from "@/lib/queries/dashboard";
import { raccourcisPour } from "@/lib/raccourcis";
import { propositions } from "@/lib/approvisionnement";
import { genererReassort } from "@/actions/b2b";
import { FormAction } from "@/components/form-action";
import { eur, eur0, num, percent, dateHeure, dateCourte, jourIso, CANAL_LABELS, MOUVEMENT_LABELS } from "@/lib/format";
import { Carte, PageHeader, Pastille, Message } from "@/components/ui";
import { FiltreLieu } from "@/components/filtre-lieu";
import { GraphCA } from "@/components/graph-ca";

const DEMARRAGE: { titre: string; detail: string; href: string; permission: Parameters<typeof can>[1] }[] = [
  { titre: "Compter le stock de départ", detail: "Inventaire rapide par lieu, au scan ou à la saisie", href: "/stocks/inventaire", permission: "stocks_ajuster" },
  { titre: "Compléter le catalogue", detail: "Coûts de revient, codes-barres, seuils d'alerte", href: "/catalogue", permission: "catalogue_modifier" },
  { titre: "Ajouter les fournisseurs", detail: "Contacts, délais, composants et produits revendus", href: "/fournisseurs", permission: "achats" },
  { titre: "Ajouter hôtels, revendeurs et clients", detail: "Suivi des partenaires et conditions professionnelles", href: "/partenaires", permission: "b2b" },
  { titre: "Brancher Shopify et la caisse", detail: "Les ventes arrivent alors toutes seules", href: "/connexions", permission: "integrations" },
  { titre: "Inviter l'équipe", detail: "Un accès par personne, selon son rôle et sa boutique", href: "/parametres", permission: "parametres" },
];

export default async function TableauDeBord({ searchParams }: PageProps<"/">) {
  const user = await requireUser();
  if (!can(user.role, "dashboard")) redirect(can(user.role, "ventes_voir") ? "/ventes" : "/stocks");
  const sp = await searchParams;
  const { visibles, ids, choisi } = await filtreLieux(user, sp.lieu as string | undefined);
  const marges = can(user.role, "voir_marges");

  const [k, mensuel, parLieu, top, alertes, dernieres, attente, auto, lancer, mouvements, appro] = await Promise.all([
    kpis(ids), caMensuel(ids), caParLieu(ids), topProduits(ids), alertesStock(ids), dernieresVentes(ids), enAttente(), alertesAuto(user.role),
    can(user.role, "b2b") ? aLancer() : null, derniersMouvements(ids), can(user.role, "achats") ? propositions() : null,
  ]);
  const raccourcis = raccourcisPour(user.role).slice(0, 6);
  const aujourdhui = jourIso();
  const margeMois = k.mois.ht ? (k.mois.ht - k.mois.cout) / k.mois.ht : 0;
  const panier = k.mois.nb ? k.mois.ca / k.mois.nb : 0;
  const panierN1 = k.moisN1.nb ? k.moisN1.ca / k.moisN1.nb : 0;
  const maxLieu = Math.max(1, ...parLieu.map((l) => l.ca));
  const demarrage = dernieres.length === 0 && mouvements.length === 0;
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

      {raccourcis.length > 0 && (
        <nav aria-label="Actions rapides" className="mb-6 flex flex-wrap gap-2">
          {raccourcis.map((r) => {
            const I = ICONES[r.icone as keyof typeof ICONES] ?? Receipt;
            return <Link key={r.href} href={r.href} className="btn-secondaire"><I size={16} /> {r.titre}</Link>;
          })}
        </nav>
      )}

      {demarrage && (
        <Carte titre="Pour bien démarrer" className="mb-6">
          <p className="mb-4 text-sm text-gris">L&apos;outil est vide : les chiffres se rempliront au fil des saisies et des imports. Dans l&apos;ordre conseillé :</p>
          <ol className="grid gap-2 text-sm sm:grid-cols-2 xl:grid-cols-3">
            {DEMARRAGE.filter((e) => can(user.role, e.permission)).map((e, i) => (
              <li key={e.href}>
                <Link href={e.href} className="flex h-full gap-3 rounded-xl border border-ivoire-2 p-3 hover:border-or">
                  <span className="font-serif text-lg text-or">{i + 1}</span>
                  <span><span className="block font-medium">{e.titre}</span><span className="text-xs text-gris">{e.detail}</span></span>
                </Link>
              </li>
            ))}
          </ol>
        </Carte>
      )}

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
        {(lancer || appro) && (
          <Carte titre="À lancer" padding={false}>
            <ul className="divide-y divide-ivoire-2 text-sm">
              {appro && (appro.achats.length > 0 || appro.fabrications.length > 0) && (
                <li className="px-5 py-3">
                  <Link href="/approvisionnement" className="flex justify-between hover:text-or">
                    <span>{appro.achats.length} bon(s) de commande et {appro.fabrications.length} fabrication(s) à préparer</span><span className="text-gris">→</span>
                  </Link>
                </li>
              )}
              {lancer?.reassorts.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <span>{r.client}<span className="block text-xs text-gris">{r.quantite} × {r.article} · {r.prochaine < aujourdhui ? <span className="text-rouge">en retard</span> : dateCourte(r.prochaine)}{r.automatique ? " · automatique" : ""}</span></span>
                  <FormAction action={genererReassort} bouton="Lancer" boutonClass="btn-discret"><input type="hidden" name="id" value={r.id} /></FormAction>
                </li>
              ))}
              {lancer && lancer.reassorts.length === 0 && (!appro || (!appro.achats.length && !appro.fabrications.length)) && <li className="px-5 py-3 text-gris">Rien à lancer cette semaine.</li>}
            </ul>
          </Carte>
        )}
        <Carte titre="En attente" padding={false}>
          <ul className="divide-y divide-ivoire-2 text-sm">
            {lancer && lancer.devis > 0 && <li><Link href="/hotels" className="flex justify-between px-5 py-3 hover:text-or"><span>{lancer.devis} devis envoyé(s) sans réponse</span><span className="text-gris">{eur0(lancer.devis_montant)} HT</span></Link></li>}
            {lancer && lancer.brouillons > 0 && can(user.role, "achats") && <li><Link href="/achats" className="flex justify-between px-5 py-3 hover:text-or"><span>{lancer.brouillons} bon(s) de commande à vérifier et envoyer</span><span className="text-gris">→</span></Link></li>}
            {attente.commandes > 0 && can(user.role, "achats") && <li><Link href="/achats" className="flex justify-between px-5 py-3 hover:text-or"><span>{attente.commandes} commande(s) fournisseur en cours</span><span className="text-gris">{eur0(attente.montantCommandes)} HT</span></Link></li>}
            {attente.impayes > 0 && marges && <li><Link href={can(user.role, "depots") ? "/depots" : "/ventes?statut=a_payer"} className="flex justify-between px-5 py-3 hover:text-or"><span>{attente.impayes} facture(s) client à encaisser</span><span className="text-gris">{eur0(attente.montantImpayes)} TTC</span></Link></li>}
            {attente.transferts > 0 && can(user.role, "transferts") && <li><Link href="/transferts" className="flex justify-between px-5 py-3 hover:text-or"><span>{attente.transferts} transfert(s) à réceptionner</span><span className="text-gris">→</span></Link></li>}
            {!(lancer?.devis || attente.commandes || attente.impayes || attente.transferts) && <li className="px-5 py-3 text-gris">Rien en attente.</li>}
          </ul>
        </Carte>
        <Carte titre="Derniers mouvements de stock" action={can(user.role, "stocks_voir") ? <Link href="/stocks/mouvements" className="text-xs text-or hover:underline">Tout voir</Link> : undefined} padding={false}>
          <ul className="divide-y divide-ivoire-2 text-sm">
            {mouvements.length === 0 && <li className="px-5 py-3 text-gris">Aucun mouvement.</li>}
            {mouvements.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                <span className="min-w-0"><span className="block truncate">{m.article}</span><span className="text-xs text-gris">{MOUVEMENT_LABELS[m.type as keyof typeof MOUVEMENT_LABELS] ?? m.type} · {m.lieu} · {dateHeure(m.date)}</span></span>
                <span className={`shrink-0 font-medium ${m.quantite > 0 ? "text-vert" : "text-encre"}`}>{m.quantite > 0 ? "+" : ""}{m.quantite}</span>
              </li>
            ))}
          </ul>
        </Carte>
      </div>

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
        </Carte>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Carte titre="Meilleures ventes" action={<span className="text-xs text-gris">30 derniers jours</span>} padding={false}>
          <table className="tableau">
            <tbody>
              {top.length === 0 && <tr><td className="text-gris">Aucune vente sur les 30 derniers jours.</td></tr>}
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
              {dernieres.length === 0 && <tr><td className="text-gris">Aucune vente pour l&apos;instant. <Link href="/ventes/nouvelle" className="text-or hover:underline">Saisir une vente</Link></td></tr>}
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
