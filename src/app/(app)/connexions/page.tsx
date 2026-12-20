import type { Metadata } from "next";
import { headers } from "next/headers";
import { sql } from "drizzle-orm";
import { CheckCircle2, CircleDashed, Download } from "lucide-react";
import { db } from "@/db";
import { requirePermission } from "@/lib/guard";
import { lieuxActifs } from "@/lib/queries/lieux";
import { shopifyConfig, shopifyConfigure } from "@/lib/shopify";
import { lireReglage } from "@/lib/reglages";
import { dateHeure, num } from "@/lib/format";
import { Carte, PageHeader, Pastille, Vide } from "@/components/ui";
import { envoyerStockShopify, importerCsvCaisse, apercuReleve, importerReleveRevendeur, importerShopify, lierCatalogueShopify } from "@/actions/connexions";
import { BoutonAction, ImportCsv, ImportReleve } from "./actions-client";

export const metadata: Metadata = { title: "Shopify et caisse" };

const TON = { ok: "vert", partiel: "ambre", erreur: "rouge" } as const;

function Etape({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className="flex gap-2">{ok ? <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-vert" /> : <CircleDashed size={18} className="mt-0.5 shrink-0 text-gris-clair" />}<span>{children}</span></li>
  );
}

export default async function ConnexionsPage() {
  await requirePermission("integrations");
  const configure = shopifyConfigure();
  const cfg = shopifyConfig();
  const h = await headers();
  const origine = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  const [lieux, derniere, [liaison], journal, revendeurs] = await Promise.all([
    lieuxActifs(),
    lireReglage<string | null>("shopify.derniere_sync", null),
    db.execute<{ liees: number; total: number }>(sql`select count(shopify_variant_id)::int liees, count(*)::int total from variantes where actif`),
    db.execute<{ id: number; date: string; source: string; operation: string; statut: keyof typeof TON; resume: string; auteur: string | null }>(sql`
      select s.id, s.date, s.source, s.operation, s.statut, s.resume, u.nom auteur from synchronisations s left join users u on u.id = s.user_id
      order by s.date desc limit 30`),
    db.execute<{ id: number; nom: string; depot: boolean }>(sql`
      select c.id, c.nom, exists (select 1 from lieux l where l.client_id = c.id and l.type = 'depot_revendeur') depot
      from clients c where c.type = 'revendeur' order by c.nom`),
  ]);
  const maintenant = new Date();
  const debutMois = new Date(maintenant.getFullYear(), maintenant.getMonth() - 1, 1);
  const finMois = new Date(maintenant.getFullYear(), maintenant.getMonth(), 0);
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const eshop = lieux.find((l) => l.type === "eshop");
  const pointsDeVente = lieux.filter((l) => l.type === "boutique" || l.type === "salon");
  return (
    <>
      <PageHeader
        surtitre="Maison"
        titre="Shopify, caisse et revendeurs"
        description="Les ventes de l'e-shop arrivent toutes seules depuis Shopify. Celles de la boutique viennent de la caisse certifiée NF525 (obligatoire depuis le 1er septembre 2026) : le logiciel ne fait pas office de caisse, il importe ses tickets."
      />
      <div className="grid gap-6 xl:grid-cols-2">
        <Carte titre="E-shop Shopify" action={configure ? <Pastille ton="vert">Connecté · {cfg.boutique}</Pastille> : <Pastille ton="ambre">Non connecté</Pastille>}>
          <ol className="space-y-2 text-sm">
            <Etape ok={configure}>
              Créer une application personnalisée dans Shopify (Paramètres, Applications, Développer des applications) avec les accès commandes, produits, stocks et emplacements, puis renseigner
              <code className="mx-1 rounded bg-ivoire-2 px-1">SHOPIFY_SHOP</code> et <code className="rounded bg-ivoire-2 px-1">SHOPIFY_ADMIN_TOKEN</code> dans l&apos;hébergement.
            </Etape>
            <Etape ok={liaison.liees > 0}>Relier le catalogue par SKU : {num(liaison.liees)} déclinaison(s) sur {num(liaison.total)} reliée(s).</Etape>
            <Etape ok={Boolean(cfg.secretWebhook)}>
              Déclarer le webhook « Création, mise à jour et annulation de commande » vers
              <code className="mx-1 break-all rounded bg-ivoire-2 px-1">{origine}/api/webhooks/shopify</code>
              et renseigner son secret dans <code className="rounded bg-ivoire-2 px-1">SHOPIFY_WEBHOOK_SECRET</code>.
            </Etape>
            <Etape ok={Boolean(eshop?.shopifyLocationId)}>Indiquer l&apos;identifiant d&apos;emplacement Shopify du lieu « {eshop?.nom ?? "E-shop"} » dans Paramètres, Lieux, pour envoyer le stock.</Etape>
          </ol>
          <p className="mt-4 text-xs text-gris">Dernier import manuel : {derniere ? dateHeure(derniere) : "jamais"}. Les commandes passées en boutique avec Shopify POS sont rattachées au lieu dont l&apos;emplacement correspond.</p>
          <div className="mt-4 flex flex-wrap items-start gap-2">
            <BoutonAction action={importerShopify} desactive={!configure} classe="btn-primaire">Importer les commandes</BoutonAction>
            <BoutonAction action={lierCatalogueShopify} desactive={!configure}>Relier le catalogue</BoutonAction>
            <BoutonAction action={envoyerStockShopify} desactive={!configure}>Envoyer le stock</BoutonAction>
          </div>
        </Carte>
        <Carte titre="Caisse de la boutique" action={<a href="/api/modele-caisse" className="btn-discret text-sm"><Download size={16} /> Modèle CSV</a>}>
          <p className="mb-4 text-sm text-gris">
            Exportez chaque soir (ou chaque semaine) les ventes de la caisse au format CSV, puis importez le fichier ici. Les ventes déjà importées sont reconnues grâce au numéro de ticket :
            importer deux fois le même fichier ne crée pas de doublon. Colonnes attendues : date, ticket, sku, quantité, prix TTC ; facultatives : remise, paiement, client, email, annulé.
          </p>
          <ImportCsv action={importerCsvCaisse} lieux={pointsDeVente.map((l) => ({ id: l.id, nom: l.nom }))} />
        </Carte>
      </div>
      <Carte titre="Relevés des revendeurs" className="mt-6 scroll-mt-6" action={<a href="/api/modele-releve" className="btn-discret text-sm"><Download size={16} /> Modèle à envoyer</a>}>
        <div id="revendeurs" className="grid gap-6 lg:grid-cols-2">
          <p className="text-sm text-gris">
            Pour les revendeurs sans connexion directe : chaque mois, ils renvoient le modèle (ou leur propre export) avec ce qu&apos;ils ont vendu et leur stock restant, en CSV ou en Excel.
            Les colonnes sont reconnues par leur nom (sku ou ean, vendus, stock restant). Les ventes déclarées alimentent le pilotage des références ; pour un dépôt-vente, l&apos;import peut aussi
            facturer et signale tout écart entre le stock déclaré et le stock attendu. Réimporter la même période remplace les chiffres précédents.
          </p>
          <ImportReleve action={importerReleveRevendeur} apercuAction={apercuReleve} revendeurs={revendeurs} debut={iso(debutMois)} fin={iso(finMois)} />
        </div>
      </Carte>
      <Carte titre="Journal des synchronisations" padding={false} className="mt-6">
        {journal.length === 0 ? <Vide titre="Aucune synchronisation" texte="Les imports, webhooks et envois de stock apparaîtront ici." /> : (
          <div className="overflow-x-auto">
            <table className="tableau">
              <thead><tr><th>Date</th><th>Opération</th><th>Résultat</th></tr></thead>
              <tbody>
                {journal.map((j) => (
                  <tr key={j.id}>
                    <td className="whitespace-nowrap text-gris">{dateHeure(j.date)}</td>
                    <td>{j.source === "shopify" ? "Shopify" : "Caisse"} · {j.operation}{j.auteur && <p className="text-xs text-gris">{j.auteur}</p>}</td>
                    <td><Pastille ton={TON[j.statut] ?? "neutre"}>{j.statut === "ok" ? "OK" : j.statut === "partiel" ? "Partiel" : "Erreur"}</Pastille> <span className="text-sm text-gris">{j.resume}</span></td>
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
