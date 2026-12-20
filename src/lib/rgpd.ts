import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db, schema, type Tx } from "@/db";

/** Durée de conservation des données d'un client particulier sans achat (recommandation CNIL : 3 ans). */
export const CONSERVATION_MOIS = 36;

/**
 * Efface les données personnelles d'un client (droit à l'effacement, ou durée de conservation dépassée).
 * Les ventes sont gardées (obligation comptable de 10 ans) mais ne sont plus rattachées à une personne identifiable.
 */
export async function anonymiserClientTx(tx: Tx, clientId: number) {
  const r = await tx.update(schema.clients).set({
    nom: `Client anonymisé n° ${clientId}`, email: null, telephone: null, ville: null, adresse: null, contact: null,
    consentementMarketing: false, consentementLe: new Date(), notesB2b: null, anonymiseLe: new Date(),
  }).where(and(eq(schema.clients.id, clientId), isNull(schema.clients.anonymiseLe))).returning({ id: schema.clients.id });
  return r.length > 0;
}

/** Particuliers sans achat ni création depuis la durée de conservation, pas encore anonymisés. */
export async function clientsAPurger() {
  return db.execute<{ id: number; nom: string; derniere: string | null }>(sql`
    select c.id, c.nom, max(v.date) derniere from clients c left join ventes v on v.client_id = c.id
    where c.type = 'particulier' and not c.est_revendeur and c.anonymise_le is null
      and c.created_at < now() - make_interval(months => ${CONSERVATION_MOIS})
    group by c.id
    having coalesce(max(v.date), '-infinity') < now() - make_interval(months => ${CONSERVATION_MOIS})
    order by c.id`);
}

/** Toutes les données d'un client (droit d'accès et de portabilité), au format JSON lisible. */
export async function donneesClient(clientId: number) {
  const [client] = await db.select().from(schema.clients).where(eq(schema.clients.id, clientId));
  if (!client) return null;
  const achats = await db.execute<{ numero: string; date: string; canal: string; lieu: string; total_ttc: number; statut: string; articles: string }>(sql`
    select v.numero, v.date, v.canal, l.nom lieu, v.total_ttc, v.statut,
      string_agg(p.nom || ' ' || va.format || ' x' || vl.quantite, ', ') articles
    from ventes v join lieux l on l.id = v.lieu_id join vente_lignes vl on vl.vente_id = v.id
      join variantes va on va.id = vl.variante_id join produits p on p.id = va.produit_id
    where v.client_id = ${clientId} group by v.id, l.nom order by v.date`);
  return {
    exporte_le: new Date().toISOString(),
    responsable_du_traitement: "Maison Gamalion",
    client: {
      nom: client.nom, email: client.email, telephone: client.telephone, ville: client.ville, adresse: client.adresse, pays: client.pays,
      type: client.type, cree_le: client.createdAt, consentement_communications: client.consentementMarketing, consentement_le: client.consentementLe,
    },
    achats: achats.map((a) => ({ ...a, total_ttc_euros: (Number(a.total_ttc) / 100).toFixed(2) })),
  };
}
