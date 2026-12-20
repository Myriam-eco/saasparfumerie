import Link from "next/link";
import type { Metadata } from "next";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { requirePermission } from "@/lib/guard";
import { PIPELINE, TYPE_CLIENT, dateCourte, eur0, num } from "@/lib/format";
import { Carte, PageHeader, Pastille } from "@/components/ui";
import { Filtres } from "@/components/filtres";
import { FormAction } from "@/components/form-action";
import { enregistrerPartenaire } from "@/actions/partenaires";
import { ChampsPartenaire } from "./champs";

export const metadata: Metadata = { title: "Partenaires hôtels et revendeurs" };

type Ligne = { id: number; nom: string; type: keyof typeof TYPE_CLIENT; ville: string | null; pays: string | null; statut: keyof typeof PIPELINE; ca: number; action: string | null; date_action: string | null };

export default async function PartenairesPage({ searchParams }: PageProps<"/partenaires">) {
  await requirePermission("developpement");
  const sp = (await searchParams) as Record<string, string | undefined>;
  const type = sp.type && sp.type in TYPE_CLIENT ? sp.type : null;
  const q = sp.q ? `%${sp.q}%` : null;

  const [lignes, [k], evenements] = await Promise.all([
    db.execute<Ligne>(sql`
      select c.id, c.nom, c.type, c.ville, c.pays, coalesce(c.pipeline_statut, 'prospect') statut,
        coalesce((select sum(total_ht) from ventes v where v.client_id = c.id and v.statut <> 'annulee' and v.date > now() - interval '12 months'), 0)::int ca,
        a.prochaine_action action, a.date_prochaine_action::text date_action
      from clients c
      left join lateral (select prochaine_action, date_prochaine_action from activites_partenaires a where a.client_id = c.id and a.date_prochaine_action is not null order by a.date_prochaine_action limit 1) a on true
      where c.type <> 'particulier' and (${type}::text is null or c.type::text = ${type}) and (${q}::text is null or c.nom ilike ${q} or c.ville ilike ${q})
      order by ca desc, c.nom`),
    db.execute<{ qualifies: number; signes: number; encaisse: number; reassorts: number; retard: number }>(sql`
      select
        (select count(*) from clients where type <> 'particulier' and pipeline_statut in ('qualifie', 'negociation', 'signe', 'actif'))::int qualifies,
        (select count(*) from clients where type <> 'particulier' and date_signature > current_date - 365)::int signes,
        (select coalesce(sum(total_ht), 0) from ventes where canal in ('hotel', 'revendeur') and statut = 'payee' and date > now() - interval '12 months')::int encaisse,
        (select count(*) from ventes where canal in ('hotel', 'revendeur') and statut <> 'annulee' and notes = 'Réassort programmé' and date > now() - interval '12 months')::int reassorts,
        (select count(*) from activites_partenaires where date_prochaine_action < current_date)::int retard`),
    db.execute<{ id: number; nom: string }>(sql`select id, nom from evenements order by date_debut desc`),
  ]);
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const actions = lignes.filter((l) => l.date_action).sort((a, b) => a.date_action!.localeCompare(b.date_action!));

  return (
    <>
      <PageHeader surtitre="Développement" titre="Partenaires hôtels et revendeurs" description="Le suivi commercial de chaque hôtel, revendeur ou entreprise : où il en est, le dernier échange et la prochaine action." />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="carte p-5"><p className="surtitre">Partenaires qualifiés</p><p className="mt-2 font-display text-4xl">{num(k.qualifies)}</p><p className="mt-1 text-xs text-gris">qualifiés, en négociation ou clients</p></div>
        <div className="carte p-5"><p className="surtitre">Signés sur 12 mois</p><p className="mt-2 font-display text-4xl">{num(k.signes)}</p></div>
        <div className="carte p-5"><p className="surtitre">Commandes pro encaissées</p><p className="mt-2 font-display text-4xl">{eur0(k.encaisse)}</p><p className="mt-1 text-xs text-gris">HT sur 12 mois · {num(k.reassorts)} réassort(s)</p></div>
        <div className="carte p-5"><p className="surtitre">Actions en retard</p><p className={`mt-2 font-display text-4xl ${k.retard ? "text-rouge" : ""}`}>{num(k.retard)}</p></div>
      </div>
      <Filtres recherche="Nom ou ville" selects={[{ name: "type", label: "Tous les types", options: Object.entries(TYPE_CLIENT).filter(([v]) => v !== "particulier").map(([value, label]) => ({ value, label })) }]} />
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-7">
        {(Object.keys(PIPELINE) as (keyof typeof PIPELINE)[]).map((s) => {
          const col = lignes.filter((l) => l.statut === s);
          return (
            <div key={s} className="min-w-0">
              <div className="mb-2 flex items-center justify-between px-1"><Pastille ton={PIPELINE[s].ton}>{PIPELINE[s].label}</Pastille><span className="text-xs text-gris">{col.length}</span></div>
              <div className="space-y-2">
                {col.map((l) => (
                  <Link key={l.id} href={`/partenaires/${l.id}`} className="carte block p-3 transition-colors hover:border-or">
                    <p className="font-medium">{l.nom}</p>
                    <p className="text-xs text-gris">{TYPE_CLIENT[l.type]}{l.ville ? ` · ${l.ville}` : ""}{l.pays && l.pays !== "France" ? ` · ${l.pays}` : ""}</p>
                    {l.ca > 0 && <p className="mt-1 text-xs">{eur0(l.ca)} HT sur 12 mois</p>}
                    {l.action && <p className={`mt-1 text-xs ${l.date_action! < aujourdhui ? "text-rouge" : "text-ambre"}`}>{l.action} · {dateCourte(l.date_action!)}</p>}
                  </Link>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <Carte titre="Prochaines actions" padding={false}>
          {actions.length === 0 ? <p className="p-5 text-sm text-gris">Aucune action programmée.</p> : (
            <ul className="divide-y divide-ivoire-2">
              {actions.slice(0, 15).map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
                  <span><Link href={`/partenaires/${a.id}`} className="font-medium hover:text-or">{a.nom}</Link> · {a.action}</span>
                  <Pastille ton={a.date_action! < aujourdhui ? "rouge" : "neutre"}>{dateCourte(a.date_action!)}</Pastille>
                </li>
              ))}
            </ul>
          )}
        </Carte>
        <Carte titre="Ajouter un partenaire">
          <FormAction action={enregistrerPartenaire} bouton="Ajouter"><ChampsPartenaire evenements={evenements} /></FormAction>
        </Carte>
      </div>
    </>
  );
}
