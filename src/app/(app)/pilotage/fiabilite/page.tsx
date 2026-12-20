import Link from "next/link";
import type { Metadata } from "next";
import { requirePermission } from "@/lib/guard";
import { dateCourte, num } from "@/lib/format";
import { controlesGlobaux, controlesReferences } from "@/lib/queries/fiabilite";
import { Carte, Onglets, PageHeader, Pastille, Vide } from "@/components/ui";

export const metadata: Metadata = { title: "Fiabilité des données" };

const ageJours = (d: unknown) => (typeof d === "string" ? Math.floor((Date.now() - new Date(d.replace(" ", "T")).getTime()) / 86400000) : null);

/** Règles de mise à jour : qui met à jour quoi, à quelle fréquence, et où on en est. */
const REGLES = [
  { donnee: "Ventes e-shop", source: "Shopify (automatique à chaque commande, import de rattrapage)", frequence: "En continu", maxJours: 2, responsable: "E-commerce", cle: "derniere_shopify", href: "/connexions" },
  { donnee: "Ventes boutique et salons", source: "Export de la caisse certifiée, puis clôture", frequence: "Chaque soir d'ouverture", maxJours: 3, responsable: "Responsable boutique", cle: "derniere_caisse", href: "/connexions" },
  { donnee: "Clôture de caisse", source: "Comptage du tiroir", frequence: "Chaque soir d'ouverture", maxJours: 3, responsable: "Responsable boutique", cle: "derniere_cloture", href: "/caisse" },
  { donnee: "Ventes chez les revendeurs", source: "Relevé du revendeur (fichier CSV ou Excel)", frequence: "Mensuelle", maxJours: 35, responsable: "Dirigeant", cle: "dernier_sellout", href: "/connexions#revendeurs" },
  { donnee: "Réceptions fournisseurs", source: "Réception de la commande dans l'outil", frequence: "À chaque livraison", maxJours: 60, responsable: "Atelier", cle: "derniere_reception", href: "/achats" },
  { donnee: "Inventaire", source: "Comptage tournant des références suivies, complet chaque trimestre", frequence: "Mensuelle", maxJours: 35, responsable: "Atelier et boutique", cle: "dernier_inventaire", href: "/stocks" },
] as const;

export default async function FiabilitePage({ searchParams }: PageProps<"/pilotage/fiabilite">) {
  await requirePermission("pilotage");
  const sp = (await searchParams) as Record<string, string | undefined>;
  const tout = sp.vue === "tout";
  const [refs, g] = await Promise.all([controlesReferences(!tout), controlesGlobaux()]);
  const score = refs.length ? Math.round(refs.reduce((s, r) => s + r.score, 0) / refs.length) : 0;
  const fiables = refs.filter((r) => r.anomalies.length === 0).length;

  const globaux = [
    { label: "Ventes B2B sans client rattaché", n: Number(g.b2b_sans_client), href: "/ventes" },
    { label: "Factures à payer sans échéance", n: Number(g.factures_sans_echeance), href: "/depots" },
    { label: "Ventes dont le total ne correspond pas aux lignes", n: Number(g.ventes_ecart_lignes), href: "/ventes" },
    { label: "Synchronisations incomplètes (30 j)", n: Number(g.syncs_incompletes), href: "/connexions" },
    { label: "Dépôts sans relevé depuis 45 jours", n: Number(g.depots_sans_releve), href: "/depots" },
    { label: "Points de vente sans zone", n: Number(g.lieux_sans_zone), href: "/parametres" },
    { label: "Hôtels et revendeurs sans e-mail ni téléphone", n: Number(g.partenaires_sans_contact), href: "/partenaires" },
  ];

  return (
    <>
      <PageHeader
        surtitre="Pilotage"
        titre="Fiabilité des données"
        description="Avant de piloter sur les chiffres, on vérifie qu'ils sont justes : fiches complètes, stock rapproché de l'historique, sources à jour. Commencez par les références en suivi rapproché, puis élargissez."
      />
      <Onglets items={[{ href: "/pilotage/fiabilite", label: "Références en suivi rapproché" }, { href: "/pilotage/fiabilite?vue=tout", label: "Tout le catalogue" }]} actif={tout ? "/pilotage/fiabilite?vue=tout" : "/pilotage/fiabilite"} />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="carte p-5"><p className="surtitre">Score de fiabilité</p><p className={`mt-2 font-display text-4xl ${score >= 90 ? "text-vert" : score >= 70 ? "text-ambre" : "text-rouge"}`}>{score} %</p></div>
        <div className="carte p-5"><p className="surtitre">Références sans anomalie</p><p className="mt-2 font-display text-4xl">{fiables} / {refs.length}</p></div>
        <div className="carte p-5"><p className="surtitre">Anomalies générales</p><p className="mt-2 font-display text-4xl">{num(globaux.reduce((s, x) => s + x.n, 0))}</p></div>
      </div>

      <Carte titre="Contrôle par référence" padding={false} className="mb-6">
        {refs.length === 0 ? (
          <Vide titre="Aucune référence en suivi rapproché" texte="Choisissez une dizaine de références représentatives (boutique, e-shop, un revendeur) dans le pilotage des références." action={<Link href="/pilotage" className="btn-secondaire">Pilotage des références</Link>} />
        ) : (
          <div className="overflow-x-auto">
            <table className="tableau">
              <thead><tr><th>Référence</th><th className="text-right">Ventes 90 j</th><th>Dernier inventaire</th><th>Anomalies</th><th className="text-right">Score</th></tr></thead>
              <tbody>
                {refs.map((r) => (
                  <tr key={r.id}>
                    <td><Link href={`/catalogue/${r.produit_id}`} className="hover:text-or">{r.produit}</Link> <span className="text-gris">{r.format}</span><p className="text-xs text-gris-clair">{r.sku}</p></td>
                    <td className="text-right">{num(r.ventes_90j)}</td>
                    <td className="text-sm">{r.dernier_inventaire ? dateCourte(r.dernier_inventaire) : <span className="text-gris-clair">Jamais</span>}</td>
                    <td>{r.anomalies.length === 0 ? <Pastille ton="vert">Aucune</Pastille> : <ul className="space-y-0.5 text-xs text-ambre">{r.anomalies.map((a) => <li key={a}>{a}</li>)}</ul>}</td>
                    <td className="text-right"><Pastille ton={r.score >= 90 ? "vert" : r.score >= 70 ? "ambre" : "rouge"}>{r.score} %</Pastille></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Carte>

      <div className="grid gap-6 xl:grid-cols-2">
        <Carte titre="Règles de mise à jour" padding={false}>
          <table className="tableau">
            <thead><tr><th>Donnée</th><th>Fréquence</th><th>Responsable</th><th>Dernière mise à jour</th></tr></thead>
            <tbody>
              {REGLES.map((r) => {
                const age = ageJours(g[r.cle]);
                return (
                  <tr key={r.donnee}>
                    <td><Link href={r.href} className="hover:text-or">{r.donnee}</Link><p className="text-xs text-gris-clair">{r.source}</p></td>
                    <td className="text-sm">{r.frequence}</td>
                    <td className="text-sm">{r.responsable}</td>
                    <td>{age == null ? <Pastille ton="rouge">Jamais</Pastille> : <Pastille ton={age <= r.maxJours ? "vert" : "ambre"}>{age === 0 ? "Aujourd'hui" : `Il y a ${age} j`}</Pastille>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Carte>
        <Carte titre="Rapprochements et données manquantes" padding={false}>
          <ul className="divide-y divide-ivoire-2">
            {globaux.map((x) => (
              <li key={x.label} className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
                <Link href={x.href} className="hover:text-or">{x.label}</Link>
                {x.n ? <Pastille ton="ambre">{num(x.n)}</Pastille> : <Pastille ton="vert">0</Pastille>}
              </li>
            ))}
          </ul>
        </Carte>
      </div>
    </>
  );
}
