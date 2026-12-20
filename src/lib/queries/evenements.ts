import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

export type BilanEvenement = {
  id: number; nom: string; type: string; ville: string | null; pays: string | null; date_debut: string; date_fin: string | null; statut: "envisage" | "confirme" | "termine" | "annule";
  budget: number; cout_reel: number | null; objectif_contacts: number | null; notes: string | null;
  contacts: number; contacts_pro: number; convertis: number; ca_sur_place: number; marge_sur_place: number; ca_contacts: number; marge_contacts: number;
};

/**
 * Bilan des salons et événements : contacts pris, contacts devenus clients,
 * ventes réalisées sur place (canal salon pendant les dates) et commandes passées ensuite par ces contacts.
 */
export async function bilansEvenements(id?: number) {
  return db.execute<BilanEvenement>(sql`
    select e.id, e.nom, e.type, e.ville, e.pays, e.date_debut::text, e.date_fin::text, e.statut, e.budget, e.cout_reel, e.objectif_contacts, e.notes,
      (select count(*) from clients c where c.evenement_id = e.id)::int contacts,
      (select count(*) from clients c where c.evenement_id = e.id and c.type <> 'particulier')::int contacts_pro,
      (select count(*) from clients c where c.evenement_id = e.id and exists (select 1 from ventes v where v.client_id = c.id and v.statut <> 'annulee'))::int convertis,
      coalesce((select sum(v.total_ht) from ventes v where v.canal = 'salon' and v.statut <> 'annulee' and (v.date at time zone 'Europe/Paris')::date between e.date_debut and coalesce(e.date_fin, e.date_debut)), 0)::int ca_sur_place,
      coalesce((select sum(v.total_ht - v.cout_total) from ventes v where v.canal = 'salon' and v.statut <> 'annulee' and (v.date at time zone 'Europe/Paris')::date between e.date_debut and coalesce(e.date_fin, e.date_debut)), 0)::int marge_sur_place,
      coalesce((select sum(v.total_ht) from ventes v join clients c on c.id = v.client_id where c.evenement_id = e.id and v.canal <> 'salon' and v.statut <> 'annulee'), 0)::int ca_contacts,
      coalesce((select sum(v.total_ht - v.cout_total) from ventes v join clients c on c.id = v.client_id where c.evenement_id = e.id and v.canal <> 'salon' and v.statut <> 'annulee'), 0)::int marge_contacts
    from evenements e where (${id ?? null}::int is null or e.id = ${id ?? null})
    order by e.date_debut desc`);
}

export const STATUT_EVENEMENT = {
  envisage: { label: "Envisagé", ton: "neutre" },
  confirme: { label: "Confirmé", ton: "or" },
  termine: { label: "Terminé", ton: "vert" },
  annule: { label: "Annulé", ton: "rouge" },
} as const;
export const TYPES_EVENEMENT = ["Salon professionnel", "Salon grand public", "Événement Maison Gamalion", "Pop-up", "Masterclass olfactive", "Rencontre B2B"];
