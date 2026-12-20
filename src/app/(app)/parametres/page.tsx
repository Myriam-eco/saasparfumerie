import type { Metadata } from "next";
import { and, asc, desc, eq, gte, lt, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { ROLE_LABELS, type Role } from "@/lib/permissions";
import { LIEU_TYPE_LABELS, dateHeure } from "@/lib/format";
import { Carte, Onglets, PageHeader, Pastille } from "@/components/ui";
import { FormAction } from "@/components/form-action";
import { enregistrerLieu, enregistrerMembre, enregistrerSociete, lancerTaches } from "@/actions/parametres";
import { purgerClientsInactifs } from "@/actions/clients";
import { Pagination } from "@/components/pagination";
import { CONSERVATION_MOIS, clientsAPurger } from "@/lib/rgpd";
import { lireReglage } from "@/lib/reglages";
import { AUTOMATISMES, type BilanTaches } from "@/lib/taches";

export const metadata: Metadata = { title: "Paramètres" };

const ACTIONS: Record<string, string> = {
  connexion: "Connexion", annulation_vente: "Vente annulée", remise_exceptionnelle: "Remise exceptionnelle", ajustement_stock: "Ajustement de stock",
  prix_modifie: "Prix modifié", produit_cree: "Produit créé", produit_modifie: "Fiche produit modifiée", vente_encaissee: "Vente encaissée",
  commande_envoyee: "Commande envoyée", commande_annulee: "Commande annulée", lieu_cree: "Lieu créé", lieu_modifie: "Lieu modifié",
  membre_cree: "Compte créé", membre_modifie: "Compte modifié",
  connexion_echec: "Connexion refusée", deconnexion: "Déconnexion", deconnexion_partout: "Déconnexion de tous les appareils", mot_de_passe_change: "Mot de passe changé",
  inventaire_lot: "Inventaire en lot", cloture_caisse: "Clôture de caisse", export_comptable: "Export comptable", export_clients: "Export d'e-mails clients",
  export_donnees_client: "Données d'un client téléchargées", client_anonymise: "Client anonymisé", clients_purges: "Clients anciens anonymisés",
  consentement_donne: "Consentement donné", consentement_retire: "Consentement retiré", societe_modifiee: "Société modifiée",
  facture_fournisseur_payee: "Facture fournisseur payée", facture_fournisseur_non_payee: "Facture fournisseur remise à payer",
};
const PAR_PAGE_JOURNAL = 50;

export default async function ParametresPage({ searchParams }: PageProps<"/parametres">) {
  const user = await requirePermission("parametres");
  const sp = await searchParams;
  const onglet = sp.onglet === "lieux" || sp.onglet === "journal" || sp.onglet === "automatismes" || sp.onglet === "donnees" ? sp.onglet : "equipe";
  // Filtres du journal
  const jAction = typeof sp.action === "string" && sp.action ? sp.action : null;
  const jUser = Number(sp.qui) || null;
  const jDu = typeof sp.du === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.du) ? sp.du : null;
  const jAu = typeof sp.au === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.au) ? sp.au : null;
  const jPage = Math.max(1, Number(sp.page) || 1);
  const jConds = and(
    jAction ? eq(schema.journal.action, jAction) : undefined,
    jUser ? eq(schema.journal.userId, jUser) : undefined,
    jDu ? gte(schema.journal.date, new Date(`${jDu}T00:00:00`)) : undefined,
    jAu ? lt(schema.journal.date, new Date(new Date(`${jAu}T00:00:00`).getTime() + 864e5)) : undefined,
  );
  const [societes, lieux, membres, liens, journal, revendeurs, jTotal, aPurger] = await Promise.all([
    db.select().from(schema.societes).orderBy(asc(schema.societes.id)),
    db.select().from(schema.lieux).orderBy(asc(schema.lieux.id)),
    db.select().from(schema.users).orderBy(asc(schema.users.id)),
    db.select().from(schema.userLieux),
    onglet === "journal"
      ? db.select({ j: schema.journal, nom: schema.users.nom }).from(schema.journal).leftJoin(schema.users, eq(schema.users.id, schema.journal.userId))
        .where(jConds).orderBy(desc(schema.journal.date)).limit(PAR_PAGE_JOURNAL).offset((jPage - 1) * PAR_PAGE_JOURNAL)
      : Promise.resolve([]),
    db.select({ id: schema.clients.id, nom: schema.clients.nom }).from(schema.clients).where(eq(schema.clients.estRevendeur, true)).orderBy(asc(schema.clients.nom)),
    onglet === "journal" ? db.select({ n: sql<number>`count(*)::int` }).from(schema.journal).where(jConds).then((r) => r[0]?.n ?? 0) : Promise.resolve(0),
    onglet === "donnees" ? clientsAPurger() : Promise.resolve([]),
  ]);

  const champsLieu = (l?: (typeof lieux)[number]) => (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <label className="block"><span className="etiquette">Nom</span><input name="nom" required defaultValue={l?.nom} className="champ" /></label>
      <div>
        <label className="etiquette">Type</label>
        <select aria-label="Type" name="type" defaultValue={l?.type ?? "boutique"} className="champ">{Object.entries(LIEU_TYPE_LABELS).map(([v, lab]) => <option key={v} value={v}>{lab}</option>)}</select>
      </div>
      <div>
        <label className="etiquette">Société</label>
        <select aria-label="Société" name="societeId" defaultValue={l?.societeId ?? ""} className="champ"><option value="">–</option>{societes.map((s) => <option key={s.id} value={s.id}>{s.nom}</option>)}</select>
      </div>
      <label className="block"><span className="etiquette">Adresse</span><input name="adresse" defaultValue={l?.adresse ?? ""} className="champ" /></label>
      <label className="block"><span className="etiquette">Ville</span><input name="ville" defaultValue={l?.ville ?? ""} className="champ" /></label>
      <label className="block"><span className="etiquette">Zone</span><input name="zone" defaultValue={l?.zone ?? ""} className="champ" placeholder="Île-de-France, Europe…" /></label>
      <label className="block"><span className="etiquette">Pays</span><input name="pays" defaultValue={l?.pays ?? "France"} className="champ" /></label>
      <div className="sm:col-span-2">
        <label className="etiquette">Revendeur (dépôt-vente)</label>
        <select aria-label="Revendeur (dépôt-vente)" name="clientId" defaultValue={l?.clientId ?? ""} className="champ"><option value="">–</option>{revendeurs.map((r) => <option key={r.id} value={r.id}>{r.nom}</option>)}</select>
      </div>
      <div className="sm:col-span-2">
        <label className="etiquette">Emplacement Shopify (identifiant)</label>
        <input aria-label="Emplacement Shopify (identifiant)" name="shopifyLocationId" defaultValue={l?.shopifyLocationId ?? ""} className="champ" placeholder="gid://shopify/Location/123 ou 123" />
      </div>
    </div>
  );

  const champsMembre = (m?: (typeof membres)[number]) => {
    const sesLieux = liens.filter((x) => x.userId === m?.id).map((x) => x.lieuId);
    return (
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block"><span className="etiquette">Nom</span><input name="nom" required defaultValue={m?.nom} className="champ" /></label>
        <label className="block"><span className="etiquette">E-mail</span><input name="email" type="email" required defaultValue={m?.email} className="champ" /></label>
        <div>
          <label className="etiquette">Rôle</label>
          <select aria-label="Rôle" name="role" defaultValue={m?.role ?? "conseiller"} className="champ">{(Object.keys(ROLE_LABELS) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select>
        </div>
        <label className="block"><span className="etiquette">{m ? "Nouveau mot de passe provisoire" : "Mot de passe provisoire"}</span><input name="password" type="password" autoComplete="new-password" placeholder={m ? "Inchangé si vide" : "10 caractères, à changer à la 1re connexion"} className="champ" /></label>
        <fieldset className="sm:col-span-2 lg:col-span-4">
          <legend className="etiquette">Lieux rattachés (pour les responsables et conseillers)</legend>
          <div className="flex flex-wrap gap-3">
            {lieux.filter((l) => l.actif).map((l) => (
              <label key={l.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name="lieux" value={l.id} defaultChecked={sesLieux.includes(l.id)} className="accent-or" /> {l.nom}</label>
            ))}
          </div>
        </fieldset>
      </div>
    );
  };

  return (
    <>
      <PageHeader surtitre="Maison" titre="Paramètres" description="Équipe, rôles, points de vente et journal des actions sensibles." />
      <Onglets actif={`/parametres${onglet === "equipe" ? "" : `?onglet=${onglet}`}`} items={[
        { href: "/parametres", label: "Équipe" }, { href: "/parametres?onglet=lieux", label: "Lieux et sociétés" }, { href: "/parametres?onglet=automatismes", label: "Automatismes" }, { href: "/parametres?onglet=journal", label: "Journal" }, { href: "/parametres?onglet=donnees", label: "Données et RGPD" },
      ]} />

      {onglet === "equipe" && (
        <div className="space-y-4">
          {membres.map((m) => (
            <Carte key={m.id} titre={<span className="flex items-center gap-3">{m.nom} <Pastille ton={m.role === "dirigeant" ? "or" : "neutre"}>{ROLE_LABELS[m.role]}</Pastille>{!m.actif && <Pastille ton="rouge">Désactivé</Pastille>}</span>}>
              <FormAction action={enregistrerMembre} bouton="Enregistrer" boutonClass="btn-secondaire">
                <input type="hidden" name="id" value={m.id} />
                {champsMembre(m)}
                <label className="mt-3 flex items-center gap-2 text-sm text-gris"><input type="checkbox" name="actif" defaultChecked={m.actif} disabled={m.id === user.id} className="accent-or" /> Compte actif{m.id === user.id && <input type="hidden" name="actif" value="on" />}</label>
              </FormAction>
            </Carte>
          ))}
          <Carte titre="Ajouter un membre">
            <FormAction action={enregistrerMembre} bouton="Créer le compte" boutonClass="btn-or">{champsMembre()}</FormAction>
          </Carte>
        </div>
      )}

      {onglet === "lieux" && (
        <div className="space-y-4">
          <Carte titre="Sociétés">
            <p className="mb-4 text-sm text-gris">Ces informations figurent sur les factures et les avoirs. Chaque société a sa propre suite de numéros de facture (préfixe indiqué), continue et sans trou.</p>
            <div className="grid gap-4 xl:grid-cols-2">
              {societes.map((s) => (
                <div key={s.id} className="rounded-xl bg-ivoire/60 p-4">
                  <p className="mb-3 text-xs text-gris">Factures {s.prefixeFacture ?? `F${s.id}`}-AAAA-00001 · avoirs {s.prefixeFacture ?? `F${s.id}`}AV-AAAA-00001</p>
                  <FormAction action={enregistrerSociete} bouton="Enregistrer" boutonClass="btn-secondaire">
                    <input type="hidden" name="id" value={s.id} />
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block sm:col-span-2"><span className="etiquette">Raison sociale</span><input name="nom" required defaultValue={s.nom} className="champ" /></label>
                      <label className="block"><span className="etiquette">SIREN</span><input name="siren" defaultValue={s.siren ?? ""} inputMode="numeric" className="champ" /></label>
                      <label className="block"><span className="etiquette">TVA intracommunautaire</span><input name="numeroTva" defaultValue={s.numeroTva ?? ""} placeholder="FR12345678901" className="champ" /></label>
                      <label className="block sm:col-span-2"><span className="etiquette">Adresse du siège</span><input name="adresse" defaultValue={s.adresse ?? ""} className="champ" /></label>
                    </div>
                  </FormAction>
                </div>
              ))}
            </div>
          </Carte>
          {lieux.map((l) => (
            <Carte key={l.id} titre={<span className="flex items-center gap-3">{l.nom} <Pastille>{LIEU_TYPE_LABELS[l.type]}</Pastille>{!l.actif && <Pastille ton="rouge">Fermé</Pastille>}</span>}>
              <FormAction action={enregistrerLieu} bouton="Enregistrer" boutonClass="btn-secondaire">
                <input type="hidden" name="id" value={l.id} />
                {champsLieu(l)}
                <label className="mt-3 flex items-center gap-2 text-sm text-gris"><input type="checkbox" name="actif" defaultChecked={l.actif} className="accent-or" /> Lieu actif</label>
              </FormAction>
            </Carte>
          ))}
          <Carte titre="Ajouter un point de vente ou un lieu de stockage">
            <FormAction action={enregistrerLieu} bouton="Ajouter le lieu" boutonClass="btn-or">{champsLieu()}</FormAction>
          </Carte>
        </div>
      )}

      {onglet === "automatismes" && <Automatismes />}

      {onglet === "journal" && (
        <Carte padding={false}>
          <form className="flex flex-wrap items-end gap-3 border-b border-ivoire-2 p-4" role="search" aria-label="Filtrer le journal">
            <input type="hidden" name="onglet" value="journal" />
            <label className="block"><span className="etiquette">Action</span>
              <select name="action" defaultValue={jAction ?? ""} className="champ"><option value="">Toutes</option>{Object.entries(ACTIONS).sort((a, b) => a[1].localeCompare(b[1])).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            </label>
            <label className="block"><span className="etiquette">Qui</span>
              <select name="qui" defaultValue={jUser ?? ""} className="champ"><option value="">Tout le monde</option>{membres.map((m) => <option key={m.id} value={m.id}>{m.nom}</option>)}</select>
            </label>
            <label className="block"><span className="etiquette">Du</span><input type="date" name="du" defaultValue={jDu ?? ""} className="champ" /></label>
            <label className="block"><span className="etiquette">Au</span><input type="date" name="au" defaultValue={jAu ?? ""} className="champ" /></label>
            <button className="btn-secondaire">Filtrer</button>
            <span className="ml-auto text-sm text-gris">{jTotal} action(s)</span>
          </form>
          <div className="overflow-x-auto">
          <table className="tableau">
            <thead><tr><th>Date</th><th>Qui</th><th>Action</th><th className="hidden md:table-cell">Détail</th></tr></thead>
            <tbody>
              {journal.map(({ j, nom }) => (
                <tr key={j.id}>
                  <td className="whitespace-nowrap text-gris">{dateHeure(j.date)}</td>
                  <td>{nom ?? "–"}</td>
                  <td>{ACTIONS[j.action] ?? j.action}</td>
                  <td className="hidden max-w-md truncate text-xs text-gris md:table-cell" title={j.details ? JSON.stringify(j.details) : undefined}>{j.details ? JSON.stringify(j.details) : ""}{j.ip ? ` · IP ${j.ip}` : ""}</td>
                </tr>
              ))}
              {journal.length === 0 && <tr><td colSpan={4} className="py-10 text-center text-gris">Aucune action ne correspond à ces filtres.</td></tr>}
            </tbody>
          </table>
          </div>
          <Pagination page={jPage} pages={Math.ceil(jTotal / PAR_PAGE_JOURNAL)} params={{ onglet: "journal", action: jAction ?? undefined, qui: jUser ? String(jUser) : undefined, du: jDu ?? undefined, au: jAu ?? undefined }} />
        </Carte>
      )}

      {onglet === "donnees" && (
        <div className="grid gap-6 xl:grid-cols-2">
          <Carte titre="Durée de conservation des clients">
            <p className="text-sm text-gris">
              Les données d&apos;un client particulier qui n&apos;a rien acheté depuis {CONSERVATION_MOIS / 12} ans doivent être effacées (recommandation de la CNIL).
              L&apos;anonymisation efface nom, e-mail, téléphone et adresse ; les ventes restent pour la comptabilité.
            </p>
            <p className="mt-4 text-sm"><strong>{aPurger.length}</strong> client(s) concerné(s) aujourd&apos;hui.</p>
            {aPurger.length > 0 && <FormAction action={purgerClientsInactifs} bouton={`Anonymiser ces ${aPurger.length} client(s)`} boutonClass="btn-secondaire" className="mt-2">{null}</FormAction>}
          </Carte>
          <Carte titre="Demandes des clients">
            <ul className="list-inside list-disc space-y-1 text-sm text-gris">
              <li>Accès ou copie de ses données : fiche du client &gt; « Télécharger ses données ».</li>
              <li>Correction : fiche du client &gt; Coordonnées.</li>
              <li>Retrait du consentement aux communications : décocher la case sur la fiche (la date est conservée comme preuve).</li>
              <li>Effacement : fiche du client &gt; « Anonymiser définitivement ».</li>
            </ul>
            <p className="mt-3 text-sm text-gris">Répondre sous un mois. Chaque action est tracée dans le journal.</p>
          </Carte>
          <Carte titre="Sauvegardes" className="xl:col-span-2">
            <p className="text-sm text-gris">La base est sauvegardée par l&apos;hébergeur et par la sauvegarde quotidienne décrite dans la documentation d&apos;exploitation (docs/EXPLOITATION.md). Une restauration doit être testée au moins une fois par trimestre.</p>
          </Carte>
        </div>
      )}
    </>
  );
}

async function Automatismes() {
  const bilan = await lireReglage<BilanTaches | null>("taches.dernier_bilan", null);
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Carte titre="Ce qui se fait tout seul" padding={false}>
        <ul className="divide-y divide-ivoire-2">
          {AUTOMATISMES.map((a) => {
            const l = bilan?.lignes.find((x) => x.tache === a.tache);
            return (
              <li key={a.tache} className="px-5 py-3 text-sm">
                <div className="flex items-center justify-between gap-3"><span className="font-medium">{a.tache}</span>{l && <Pastille ton={l.erreurs.length ? "ambre" : "vert"}>{l.resultat}</Pastille>}</div>
                <p className="mt-1 text-xs text-gris">{a.detail}</p>
                {l?.erreurs.map((e) => <p key={e} className="mt-1 text-xs text-ambre">{e}</p>)}
              </li>
            );
          })}
        </ul>
      </Carte>
      <Carte titre="Exécution" className="h-fit">
        <p className="text-sm text-gris">Les tâches tournent chaque jour si l&apos;hébergeur appelle <code className="rounded bg-ivoire-2 px-1">/api/cron/quotidien</code> (voir la documentation). Vous pouvez aussi les lancer à la main.</p>
        <p className="mt-3 text-sm">Dernière exécution : {bilan ? dateHeure(bilan.date) : "jamais"}</p>
        <FormAction action={lancerTaches} bouton="Lancer maintenant" className="mt-2">{null}</FormAction>
        <p className="mt-6 text-sm text-gris">En continu, sans tâche planifiée : les ventes Shopify arrivent dès qu&apos;elles sont passées, chaque vente, réception, fabrication, relevé ou commande d&apos;hôtel met à jour le stock, les marges, le pilotage et les alertes au même instant.</p>
      </Carte>
    </div>
  );
}
