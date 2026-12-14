import { sql } from "drizzle-orm";

/** Segments de fidélité (particuliers uniquement), du plus prioritaire au moins prioritaire. */
export const SEGMENTS = {
  vip: { label: "Fidèles", aide: "3 achats ou plus, ou 400 € et plus", ton: "or" },
  nouveau: { label: "Nouveaux", aide: "Premier achat il y a moins de 3 mois", ton: "vert" },
  a_relancer: { label: "À relancer", aide: "Pas d'achat depuis 6 à 18 mois", ton: "ambre" },
  occasionnel: { label: "Occasionnels", aide: "Achat récent, une ou deux fois", ton: "neutre" },
  inactif: { label: "Inactifs", aide: "Plus d'achat depuis 18 mois", ton: "neutre" },
} as const;

/** Statistiques et segment de chaque client (sous-requête réutilisable dans un WITH). */
export const statsClients = sql`
  select c.id, c.nom, c.email, c.ville, c.est_revendeur, c.consentement_marketing,
    count(v.id) filter (where v.statut <> 'annulee') nb,
    coalesce(sum(v.total_ttc) filter (where v.statut <> 'annulee'), 0) ca,
    max(v.date) filter (where v.statut <> 'annulee') derniere,
    case
      when c.est_revendeur or count(v.id) filter (where v.statut <> 'annulee') = 0 then null
      when max(v.date) filter (where v.statut <> 'annulee') < now() - interval '18 months' then 'inactif'
      when max(v.date) filter (where v.statut <> 'annulee') < now() - interval '6 months' then 'a_relancer'
      when count(v.id) filter (where v.statut <> 'annulee') >= 3 or sum(v.total_ttc) filter (where v.statut <> 'annulee') >= 40000 then 'vip'
      when min(v.date) filter (where v.statut <> 'annulee') > now() - interval '3 months' then 'nouveau'
      else 'occasionnel'
    end segment
  from clients c left join ventes v on v.client_id = c.id
  group by c.id`;
