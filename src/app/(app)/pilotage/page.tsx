import Link from "next/link";
import type { Metadata } from "next";
import { sql } from "drizzle-orm";
import { Download, ShieldCheck } from "lucide-react";
import { db } from "@/db";
import { requirePermission } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { CANAL_LABELS, LIEU_TYPE_LABELS, eur0, num, percent } from "@/lib/format";
import { PROVENANCE, PROVENANCE_COURT, STATUT_PILOTAGE, margeParCanal, referencesPilotage, syntheseParLieu, type LignePilotage } from "@/lib/queries/pilotage";
import { Carte, PageHeader, Pastille, Vide } from "@/components/ui";
import { Filtres } from "@/components/filtres";
import { FormAction } from "@/components/form-action";
import { reglerReference } from "@/actions/pilotage";

export const metadata: Metadata = { title: "Pilotage des références" };

const PERIODES = [30, 90, 180, 365];

export default async function PilotagePage({ searchParams }: PageProps<"/pilotage">) {
  const user = await requirePermission("pilotage");
  const sp = (await searchParams) as Record<string, string | undefined>;
  const marges = can(user.role, "voir_marges");
  const jours = PERIODES.includes(Number(sp.jours)) ? Number(sp.jours) : 90;
  const filtres = {
    jours,
    gammeId: Number(sp.gamme) || null,
    zone: sp.zone || null,
    lieuId: Number(sp.lieu) || null,
    provenance: sp.provenance && sp.provenance in PROVENANCE ? sp.provenance : null,
    pilote: sp.pilote === "1",
  };

  const [refs, lieux, canaux, gammes, zones] = await Promise.all([
    referencesPilotage(filtres),
    syntheseParLieu(jours),
    margeParCanal(jours),
    db.execute<{ id: number; nom: string }>(sql`select id, nom from gammes order by ordre`),
    db.execute<{ zone: string }>(sql`select distinct zone from lieux where zone is not null and actif order by zone`),
  ]);

  const lignes = sp.statut && sp.statut in STATUT_PILOTAGE ? refs.filter((r) => r.statut === sp.statut) : refs;
  const total = (k: keyof LignePilotage) => refs.reduce((s, r) => s + Number(r[k]), 0);
  const ca = total("ca_ht");
  const marge = total("marge");
  const valeurStock = refs.reduce((s, r) => s + r.cout * r.stock_propre, 0);
  const coutVendu = ca - marge;
  // Rotation annualisée : coût des ventes sur un an / valeur du stock au coût de revient
  const rotation = valeurStock > 0 ? (coutVendu * (365 / jours)) / valeurStock : 0;
  const compte = (s: LignePilotage["statut"]) => refs.filter((r) => r.statut === s).length;
  const nbPilote = refs.filter((r) => r.pilote).length;

  // Synthèse par gamme
  const parGamme = new Map<string, { ca: number; marge: number; stock: number; besoin: number; ruptures: number }>();
  for (const r of refs) {
    const k = r.gamme ?? "Sans gamme";
    const g = parGamme.get(k) ?? { ca: 0, marge: 0, stock: 0, besoin: 0, ruptures: 0 };
    g.ca += r.ca_ht; g.marge += r.marge; g.stock += r.stock_propre; g.besoin += r.besoin; g.ruptures += r.statut === "rupture" ? 1 : 0;
    parGamme.set(k, g);
  }
  // Synthèse par zone
  const parZone = new Map<string, { ca: number; marge: number; stock: number; lieux: number }>();
  for (const l of lieux) {
    const k = l.zone ?? "Sans zone";
    const z = parZone.get(k) ?? { ca: 0, marge: 0, stock: 0, lieux: 0 };
    z.ca += l.ca_ht; z.marge += l.marge; z.stock += l.stock_unites; z.lieux += 1;
    parZone.set(k, z);
  }
  const caCanaux = canaux.reduce((s, c) => s + c.ca_ht, 0);

  const lienStatut = (s: string) => {
    const p = new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]);
    if (sp.statut === s) p.delete("statut"); else p.set("statut", s);
    return `/pilotage?${p.toString()}`;
  };
  const exportHref = `/api/exports/pilotage?${new URLSearchParams(Object.entries(sp).filter(([, v]) => v) as [string, string][]).toString()}`;

  return (
    <>
      <PageHeader
        surtitre="Pilotage"
        titre="Pilotage des références"
        description="Chaque référence avec ses ventes, sa marge, son stock propre et en dépôt, sa couverture et le besoin de réapprovisionnement. Filtrez par gamme, zone, point de vente ou provenance."
        actions={
          <>
            <Link href="/pilotage/fiabilite" className="btn-secondaire"><ShieldCheck size={16} /> Fiabilité des données</Link>
            <a href={exportHref} className="btn-secondaire"><Download size={16} /> Export CSV</a>
          </>
        }
      />

      <Filtres
        selects={[
          { name: "jours", label: "90 derniers jours", options: PERIODES.filter((p) => p !== 90).map((p) => ({ value: String(p), label: `${p} derniers jours` })) },
          { name: "gamme", label: "Toutes les gammes", options: gammes.map((g) => ({ value: String(g.id), label: g.nom })) },
          { name: "zone", label: "Toutes les zones", options: zones.map((z) => ({ value: z.zone, label: z.zone })) },
          { name: "lieu", label: "Tous les points de vente", options: lieux.map((l) => ({ value: String(l.id), label: l.nom })) },
          { name: "provenance", label: "Toutes provenances", options: Object.entries(PROVENANCE).map(([value, label]) => ({ value, label })) },
          { name: "statut", label: "Tous les statuts", options: Object.entries(STATUT_PILOTAGE).map(([value, s]) => ({ value, label: s.label })) },
          { name: "pilote", label: "Toutes les références", options: [{ value: "1", label: `Suivi rapproché (${nbPilote})` }] },
        ]}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <div className="carte p-5"><p className="surtitre">CA HT ({jours} j)</p><p className="mt-2 font-display text-4xl">{eur0(ca)}</p></div>
        {marges && <div className="carte p-5"><p className="surtitre">Marge brute</p><p className="mt-2 font-display text-4xl">{eur0(marge)}</p><p className="mt-1 text-xs text-gris">{ca ? percent(marge / ca) : "–"} du CA</p></div>}
        {marges && <div className="carte p-5"><p className="surtitre">Rotation du stock</p><p className="mt-2 font-display text-4xl">{rotation.toFixed(1).replace(".", ",")}×</p><p className="mt-1 text-xs text-gris">par an · stock {eur0(valeurStock)} au coût</p></div>}
        <Link href={lienStatut("rupture")} className={`carte p-5 transition-colors hover:border-or ${sp.statut === "rupture" ? "!border-or" : ""}`}>
          <p className="surtitre">Ruptures</p><p className="mt-2 font-display text-4xl text-rouge">{num(compte("rupture"))}</p><p className="mt-1 text-xs text-gris">références vendues sans stock</p>
        </Link>
        <Link href={lienStatut("a_reapprovisionner")} className={`carte p-5 transition-colors hover:border-or ${sp.statut === "a_reapprovisionner" ? "!border-or" : ""}`}>
          <p className="surtitre">À réapprovisionner</p><p className="mt-2 font-display text-4xl text-ambre">{num(compte("a_reapprovisionner"))}</p><p className="mt-1 text-xs text-gris">sous la couverture visée</p>
        </Link>
      </div>


      <div className="mb-6 grid gap-6 xl:grid-cols-2">
        <Carte titre="Par point de vente" padding={false}>
          <table className="tableau">
            <thead><tr><th>Point de vente</th><th className="text-right">Ventes</th><th className="text-right">CA HT</th>{marges && <th className="text-right">Marge</th>}<th className="text-right">Stock</th></tr></thead>
            <tbody>
              {lieux.map((l) => (
                <tr key={l.id}>
                  <td>{l.nom}<p className="text-xs text-gris-clair">{LIEU_TYPE_LABELS[l.type as keyof typeof LIEU_TYPE_LABELS] ?? l.type}{l.zone ? ` · ${l.zone}` : ""}</p></td>
                  <td className="text-right">{num(l.nb)}</td>
                  <td className="text-right">{eur0(l.ca_ht)}</td>
                  {marges && <td className="text-right">{eur0(l.marge)}</td>}
                  <td className="text-right">{num(l.stock_unites)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Carte>
        <div className="space-y-6">
          <Carte titre="Marge par canal" padding={false}>
            <table className="tableau">
              <thead><tr><th>Canal</th><th className="text-right">CA HT</th><th className="text-right">Part</th>{marges && <th className="text-right">Marge</th>}<th className="text-right">Encaissé HT</th></tr></thead>
              <tbody>
                {canaux.map((c) => (
                  <tr key={c.canal}>
                    <td>{CANAL_LABELS[c.canal as keyof typeof CANAL_LABELS] ?? c.canal}</td>
                    <td className="text-right">{eur0(c.ca_ht)}</td>
                    <td className="text-right text-gris">{caCanaux ? percent(c.ca_ht / caCanaux) : "–"}</td>
                    {marges && <td className="text-right">{eur0(c.marge)}<p className="text-xs text-gris-clair">{c.ca_ht ? percent(c.marge / c.ca_ht) : "–"}</p></td>}
                    <td className="text-right">{eur0(c.encaisse_ht)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Carte>
          <Carte titre="Par zone" padding={false}>
            <table className="tableau">
              <thead><tr><th>Zone</th><th className="text-right">Lieux</th><th className="text-right">CA HT</th>{marges && <th className="text-right">Marge</th>}<th className="text-right">Stock</th></tr></thead>
              <tbody>
                {[...parZone].map(([k, z]) => (
                  <tr key={k}><td>{k}</td><td className="text-right">{z.lieux}</td><td className="text-right">{eur0(z.ca)}</td>{marges && <td className="text-right">{eur0(z.marge)}</td>}<td className="text-right">{num(z.stock)}</td></tr>
                ))}
              </tbody>
            </table>
          </Carte>
        </div>
      </div>

      <Carte titre={`Références (${lignes.length})`} padding={false} className="mb-6">
        {lignes.length === 0 ? <Vide titre="Rien à afficher" texte="Aucune référence ne correspond à ces filtres." /> : (
          <div className="overflow-x-auto">
            <table className="tableau">
              <thead>
                <tr>
                  <th>Référence</th><th>Provenance</th><th className="text-right">Vendus</th><th className="text-right">CA HT</th>
                  {marges && <th className="text-right">Marge</th>}
                  <th className="text-right">Stock propre</th><th className="text-right">En dépôt</th><th className="text-right">Commandé</th>
                  <th className="text-right">Couverture</th><th className="text-right">À commander</th><th>Statut</th>
                </tr>
              </thead>
              <tbody>
                {lignes.map((r) => {
                  const s = STATUT_PILOTAGE[r.statut];
                  return (
                    <tr key={r.id}>
                      <td className="min-w-64">
                        <Link href={`/catalogue/${r.produit_id}`} className="hover:text-or">{r.produit}</Link> <span className="text-gris">{r.format}</span>
                        {r.pilote && <span className="ml-2"><Pastille ton="or">suivi</Pastille></span>}
                        <p className="text-xs text-gris-clair">{r.sku}{r.gamme ? ` · ${r.gamme}` : ""}</p>
                      </td>
                      <td className="whitespace-nowrap text-xs text-gris">{PROVENANCE_COURT[r.provenance]}</td>
                      <td className="text-right">{num(r.qte)}{r.sellout > 0 && <p className="text-xs text-gris-clair">+{num(r.sellout)} chez revendeurs</p>}</td>
                      <td className="text-right">{eur0(r.ca_ht)}</td>
                      {marges && <td className="text-right">{eur0(r.marge)}<p className="text-xs text-gris-clair">{r.ca_ht ? percent(r.marge / r.ca_ht) : "–"}</p></td>}
                      <td className="text-right">{num(r.stock_propre)}</td>
                      <td className="text-right text-gris">{num(r.stock_depot)}</td>
                      <td className="text-right text-gris">{r.en_commande ? num(r.en_commande) : "–"}</td>
                      <td className="text-right">{r.couverture == null ? "–" : `${num(r.couverture)} j`}<p className="text-xs text-gris-clair">visé {r.couverture_cible} j</p></td>
                      <td className="text-right font-medium">{r.besoin ? num(r.besoin) : "–"}</td>
                      <td><Pastille ton={s.ton}>{s.label}</Pastille></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Carte>

      <div className="grid gap-6 xl:grid-cols-3">
        <Carte titre="Par gamme" padding={false} className="xl:col-span-2">
          <table className="tableau">
            <thead><tr><th>Gamme</th><th className="text-right">CA HT</th>{marges && <th className="text-right">Marge</th>}<th className="text-right">Stock propre</th><th className="text-right">À commander</th><th className="text-right">Ruptures</th></tr></thead>
            <tbody>
              {[...parGamme].map(([k, g]) => (
                <tr key={k}>
                  <td>{k}</td><td className="text-right">{eur0(g.ca)}</td>{marges && <td className="text-right">{eur0(g.marge)}</td>}
                  <td className="text-right">{num(g.stock)}</td><td className="text-right">{g.besoin ? num(g.besoin) : "–"}</td>
                  <td className="text-right">{g.ruptures ? <Pastille ton="rouge">{g.ruptures}</Pastille> : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Carte>
        <Carte titre="Règles d'une référence" className="h-fit">
          <p className="mb-3 text-xs text-gris">Le besoin à commander = ventes moyennes par jour × couverture visée, moins le stock propre et les commandes en cours (au minimum le seuil d&apos;alerte).</p>
          <FormAction action={reglerReference} bouton="Enregistrer" className="space-y-3">
            <div>
              <label className="etiquette" htmlFor="varianteId">Référence</label>
              <select id="varianteId" name="varianteId" required className="champ">
                <option value="">Choisir…</option>
                {refs.map((r) => <option key={r.id} value={r.id}>{r.produit} {r.format} ({r.sku})</option>)}
              </select>
            </div>
            <div>
              <label className="etiquette" htmlFor="provenance">Provenance</label>
              <select id="provenance" name="provenance" className="champ">
                {Object.entries(PROVENANCE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className="etiquette" htmlFor="couvertureCibleJours">Couverture visée (j)</label><input id="couvertureCibleJours" name="couvertureCibleJours" type="number" min={7} max={365} defaultValue={60} className="champ" /></div>
              <div><label className="etiquette" htmlFor="seuilAlerte">Seuil d&apos;alerte</label><input id="seuilAlerte" name="seuilAlerte" type="number" min={0} defaultValue={3} className="champ" /></div>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="pilote" /> Suivi rapproché (contrôle de fiabilité)</label>
          </FormAction>
        </Carte>
      </div>
    </>
  );
}
