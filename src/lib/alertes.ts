import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { can, type Role } from "@/lib/permissions";
import { referencesPilotage } from "@/lib/queries/pilotage";

export type Alerte = { niveau: "critique" | "attention" | "info"; titre: string; detail?: string; href: string };

const n = (x: unknown) => Number(x ?? 0);

/** Alertes automatiques, calculées à la volée à partir des données (aucune saisie). */
export async function alertes(role: Role): Promise<Alerte[]> {
  const res: Alerte[] = [];
  const [x] = await db.execute<Record<string, number>>(sql`
    select
      (select count(*) from reassorts where actif and prochaine_date <= current_date + 7) reassorts,
      (select count(*) from reassorts where actif and prochaine_date < current_date) reassorts_retard,
      (select count(*) from devis where statut = 'envoye' and date + make_interval(days => validite_jours) < now()) devis_expires,
      (select count(*) from devis where statut = 'envoye' and date + make_interval(days => validite_jours) between now() and now() + interval '7 days') devis_bientot,
      (select count(*) from ventes where statut = 'a_payer' and echeance < current_date) factures_echues,
      (select coalesce(sum(total_ttc), 0) from ventes where statut = 'a_payer' and echeance < current_date) montant_echu,
      (select count(*) from documents_fournisseurs where type = 'facture' and not payee and echeance < current_date) factures_fournisseurs,
      (select count(*) from commandes_achat where statut in ('envoyee','partielle')
        and ((confirmee_le is null and coalesce(envoyee_le, date) < now() - interval '3 days') or date_prevue < current_date)
        and (derniere_relance is null or derniere_relance < now() - interval '3 days')) fournisseurs_relance,
      (select count(*) from composants c where c.actif and coalesce((select sum(quantite) from stocks_composants s where s.composant_id = c.id), 0) < c.seuil_alerte) composants,
      (select count(*) from activites_partenaires where date_prochaine_action < current_date) actions_retard,
      (select count(*) from evenements where statut = 'envisage' and date_debut between current_date and current_date + 45) evenements_a_confirmer,
      (select count(*) from synchronisations where statut = 'erreur' and date > now() - interval '7 days') syncs_erreur,
      (select count(*) from lieux l where l.actif and l.type = 'boutique'
        and exists (select 1 from ventes v where v.lieu_id = l.id and v.statut <> 'annulee' and (v.date at time zone 'Europe/Paris')::date = current_date - 1)
        and not exists (select 1 from clotures c where c.lieu_id = l.id and c.jour = current_date - 1)) clotures_manquantes,
      (select count(*) from stocks s join lieux l on l.id = s.lieu_id where s.quantite < 0) stocks_negatifs`);

  if (can(role, "pilotage")) {
    const refs = await referencesPilotage({ jours: 90, gammeId: null, zone: null, lieuId: null, provenance: null, pilote: false });
    const ruptures = refs.filter((r) => r.statut === "rupture");
    const reappro = refs.filter((r) => r.statut === "a_reapprovisionner");
    if (ruptures.length) res.push({ niveau: "critique", titre: `${ruptures.length} référence(s) en rupture`, detail: ruptures.slice(0, 3).map((r) => `${r.produit} ${r.format}`).join(", "), href: "/pilotage?statut=rupture" });
    if (reappro.length) res.push({ niveau: "attention", titre: `${reappro.length} référence(s) à réapprovisionner`, detail: "Couverture inférieure à la cible", href: "/pilotage?statut=a_reapprovisionner" });
    if (n(x.stocks_negatifs)) res.push({ niveau: "critique", titre: `${x.stocks_negatifs} stock(s) négatif(s)`, detail: "Ventes importées sans stock suffisant : inventaire à faire", href: "/pilotage/fiabilite" });
  }
  if (can(role, "b2b")) {
    if (n(x.reassorts)) res.push({ niveau: n(x.reassorts_retard) ? "critique" : "attention", titre: `${x.reassorts} réassort(s) hôtel ou revendeur à livrer sous 7 jours`, detail: n(x.reassorts_retard) ? `${x.reassorts_retard} en retard` : undefined, href: "/hotels?onglet=reassorts" });
    if (n(x.devis_expires)) res.push({ niveau: "attention", titre: `${x.devis_expires} devis expiré(s) sans réponse`, href: "/hotels" });
    if (n(x.devis_bientot)) res.push({ niveau: "info", titre: `${x.devis_bientot} devis expire(nt) dans la semaine`, detail: "À relancer", href: "/hotels" });
  }
  if (can(role, "finance") || can(role, "depots")) {
    if (n(x.factures_echues)) res.push({ niveau: "critique", titre: `${x.factures_echues} facture(s) client échue(s)`, detail: `${(n(x.montant_echu) / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" })} à encaisser`, href: can(role, "depots") ? "/depots" : "/finance" });
  }
  if (can(role, "finance") && n(x.factures_fournisseurs)) res.push({ niveau: "attention", titre: `${x.factures_fournisseurs} facture(s) fournisseur échue(s)`, href: "/finance" });
  if (can(role, "achats") && n(x.fournisseurs_relance)) res.push({ niveau: "attention", titre: `${x.fournisseurs_relance} commande(s) fournisseur à relancer`, href: "/achats" });
  if (can(role, "production") && n(x.composants)) res.push({ niveau: "attention", titre: `${x.composants} composant(s) de fabrication sous le seuil`, href: "/production/composants?alertes=1" });
  if (can(role, "developpement")) {
    if (n(x.actions_retard)) res.push({ niveau: "attention", titre: `${x.actions_retard} action(s) commerciale(s) en retard`, href: "/partenaires" });
    if (n(x.evenements_a_confirmer)) res.push({ niveau: "info", titre: `${x.evenements_a_confirmer} salon(s) dans moins de 45 jours encore à confirmer`, href: "/evenements" });
  }
  if (can(role, "integrations") && n(x.syncs_erreur)) res.push({ niveau: "critique", titre: `${x.syncs_erreur} synchronisation(s) en erreur cette semaine`, href: "/connexions" });
  if (can(role, "caisse") && n(x.clotures_manquantes)) res.push({ niveau: "attention", titre: "Clôture de caisse d'hier non faite", href: "/caisse" });

  const ordre = { critique: 0, attention: 1, info: 2 };
  return res.sort((a, b) => ordre[a.niveau] - ordre[b.niveau]);
}
