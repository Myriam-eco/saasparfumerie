import { getCurrentUser } from "@/lib/session";
import { can } from "@/lib/permissions";
import { versCsv } from "@/lib/exports";
import { PROVENANCE, STATUT_PILOTAGE, referencesPilotage } from "@/lib/queries/pilotage";

const euros = (c: number) => (c / 100).toFixed(2).replace(".", ",");

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "pilotage")) return new Response("Accès refusé", { status: 403 });
  const sp = new URL(req.url).searchParams;
  const jours = [30, 90, 180, 365].includes(Number(sp.get("jours"))) ? Number(sp.get("jours")) : 90;
  const prov = sp.get("provenance");
  const refs = await referencesPilotage({
    jours,
    gammeId: Number(sp.get("gamme")) || null,
    zone: sp.get("zone") || null,
    lieuId: Number(sp.get("lieu")) || null,
    provenance: prov && prov in PROVENANCE ? prov : null,
    pilote: sp.get("pilote") === "1",
  });
  const statut = sp.get("statut");
  const lignes = statut ? refs.filter((r) => r.statut === statut) : refs;
  const marges = can(user.role, "voir_marges");
  const csv = versCsv(
    ["SKU", "Produit", "Format", "Gamme", "Provenance", "Vendus", "Vendus chez revendeurs", "CA HT", ...(marges ? ["Marge"] : []), "Stock propre", "En dépôt", "Commandé", "Couverture (j)", "Couverture visée (j)", "À commander", "Statut"],
    lignes.map((r) => [r.sku, r.produit, r.format, r.gamme ?? "", PROVENANCE[r.provenance], r.qte, r.sellout, euros(r.ca_ht), ...(marges ? [euros(r.marge)] : []),
      r.stock_propre, r.stock_depot, r.en_commande, r.couverture ?? "", r.couverture_cible, r.besoin, STATUT_PILOTAGE[r.statut].label]),
  );
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="pilotage-${jours}j.csv"` } });
}
