import type { Metadata } from "next";
import { asc, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { ROLE_LABELS, type Role } from "@/lib/permissions";
import { LIEU_TYPE_LABELS, dateHeure } from "@/lib/format";
import { Carte, Onglets, PageHeader, Pastille } from "@/components/ui";
import { FormAction } from "@/components/form-action";
import { enregistrerLieu, enregistrerMembre, lancerTaches } from "@/actions/parametres";
import { lireReglage } from "@/lib/reglages";
import { AUTOMATISMES, type BilanTaches } from "@/lib/taches";

export const metadata: Metadata = { title: "Paramètres" };

const ACTIONS: Record<string, string> = {
  connexion: "Connexion", annulation_vente: "Vente annulée", remise_exceptionnelle: "Remise exceptionnelle", ajustement_stock: "Ajustement de stock",
  prix_modifie: "Prix modifié", produit_cree: "Produit créé", produit_modifie: "Fiche produit modifiée", vente_encaissee: "Vente encaissée",
  commande_envoyee: "Commande envoyée", commande_annulee: "Commande annulée", lieu_cree: "Lieu créé", lieu_modifie: "Lieu modifié",
  membre_cree: "Compte créé", membre_modifie: "Compte modifié",
};

export default async function ParametresPage({ searchParams }: PageProps<"/parametres">) {
  const user = await requirePermission("parametres");
  const sp = await searchParams;
  const onglet = sp.onglet === "lieux" || sp.onglet === "journal" || sp.onglet === "automatismes" ? sp.onglet : "equipe";
  const [societes, lieux, membres, liens, journal, revendeurs] = await Promise.all([
    db.select().from(schema.societes).orderBy(asc(schema.societes.id)),
    db.select().from(schema.lieux).orderBy(asc(schema.lieux.id)),
    db.select().from(schema.users).orderBy(asc(schema.users.id)),
    db.select().from(schema.userLieux),
    onglet === "journal"
      ? db.select({ j: schema.journal, nom: schema.users.nom }).from(schema.journal).leftJoin(schema.users, eq(schema.users.id, schema.journal.userId)).orderBy(desc(schema.journal.date)).limit(100)
      : Promise.resolve([]),
    db.select({ id: schema.clients.id, nom: schema.clients.nom }).from(schema.clients).where(eq(schema.clients.estRevendeur, true)).orderBy(asc(schema.clients.nom)),
  ]);

  const champsLieu = (l?: (typeof lieux)[number]) => (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <div><label className="etiquette">Nom</label><input name="nom" required defaultValue={l?.nom} className="champ" /></div>
      <div>
        <label className="etiquette">Type</label>
        <select name="type" defaultValue={l?.type ?? "boutique"} className="champ">{Object.entries(LIEU_TYPE_LABELS).map(([v, lab]) => <option key={v} value={v}>{lab}</option>)}</select>
      </div>
      <div>
        <label className="etiquette">Société</label>
        <select name="societeId" defaultValue={l?.societeId ?? ""} className="champ"><option value="">–</option>{societes.map((s) => <option key={s.id} value={s.id}>{s.nom}</option>)}</select>
      </div>
      <div><label className="etiquette">Adresse</label><input name="adresse" defaultValue={l?.adresse ?? ""} className="champ" /></div>
      <div><label className="etiquette">Ville</label><input name="ville" defaultValue={l?.ville ?? ""} className="champ" /></div>
      <div><label className="etiquette">Zone</label><input name="zone" defaultValue={l?.zone ?? ""} className="champ" placeholder="Île-de-France, Europe…" /></div>
      <div><label className="etiquette">Pays</label><input name="pays" defaultValue={l?.pays ?? "France"} className="champ" /></div>
      <div className="sm:col-span-2">
        <label className="etiquette">Revendeur (dépôt-vente)</label>
        <select name="clientId" defaultValue={l?.clientId ?? ""} className="champ"><option value="">–</option>{revendeurs.map((r) => <option key={r.id} value={r.id}>{r.nom}</option>)}</select>
      </div>
      <div className="sm:col-span-2">
        <label className="etiquette">Emplacement Shopify (identifiant)</label>
        <input name="shopifyLocationId" defaultValue={l?.shopifyLocationId ?? ""} className="champ" placeholder="gid://shopify/Location/123 ou 123" />
      </div>
    </div>
  );

  const champsMembre = (m?: (typeof membres)[number]) => {
    const sesLieux = liens.filter((x) => x.userId === m?.id).map((x) => x.lieuId);
    return (
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div><label className="etiquette">Nom</label><input name="nom" required defaultValue={m?.nom} className="champ" /></div>
        <div><label className="etiquette">E-mail</label><input name="email" type="email" required defaultValue={m?.email} className="champ" /></div>
        <div>
          <label className="etiquette">Rôle</label>
          <select name="role" defaultValue={m?.role ?? "conseiller"} className="champ">{(Object.keys(ROLE_LABELS) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select>
        </div>
        <div><label className="etiquette">{m ? "Nouveau mot de passe" : "Mot de passe initial"}</label><input name="password" type="password" autoComplete="new-password" placeholder={m ? "Inchangé si vide" : "10 caractères minimum"} className="champ" /></div>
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
        { href: "/parametres", label: "Équipe" }, { href: "/parametres?onglet=lieux", label: "Lieux et sociétés" }, { href: "/parametres?onglet=automatismes", label: "Automatismes" }, { href: "/parametres?onglet=journal", label: "Journal" },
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
            <ul className="grid gap-3 sm:grid-cols-2">
              {societes.map((s) => (
                <li key={s.id} className="rounded-xl bg-ivoire/60 p-4 text-sm"><p className="font-medium">{s.nom}</p><p className="text-gris">SIREN {s.siren} · {s.adresse}</p></li>
              ))}
            </ul>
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
          <table className="tableau">
            <thead><tr><th>Date</th><th>Qui</th><th>Action</th><th className="hidden md:table-cell">Détail</th></tr></thead>
            <tbody>
              {journal.map(({ j, nom }) => (
                <tr key={j.id}>
                  <td className="whitespace-nowrap text-gris">{dateHeure(j.date)}</td>
                  <td>{nom ?? "–"}</td>
                  <td>{ACTIONS[j.action] ?? j.action}</td>
                  <td className="hidden max-w-md truncate text-xs text-gris md:table-cell">{j.details ? JSON.stringify(j.details) : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Carte>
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
