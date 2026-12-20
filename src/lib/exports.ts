import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

export type Periode = { debut: string; fin: string; societeId: number | null };

/**
 * Cellule CSV. Un texte commençant par = + - @ (ou tabulation) serait exécuté comme formule par Excel :
 * on le préfixe d'une apostrophe (injection de formule). Les nombres négatifs restent des nombres.
 */
export const csvCellule = (v: unknown) => {
  let s = v == null ? "" : String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = `'${s}`;
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const versCsv = (entetes: string[], lignes: unknown[][]) =>
  "﻿" + [entetes, ...lignes].map((l) => l.map(csvCellule).join(";")).join("\r\n") + "\r\n";
const euros = (c: number) => (c / 100).toFixed(2).replace(".", ",");

/**
 * Ventes de la période, avec la société qui a vendu (celle du lieu). Les ventes annulées sans facture sont exclues ;
 * une facture annulée reste (elle a été émise) et son avoir est listé à part (avoirsPeriode).
 */
export async function ventesPeriode(p: Periode) {
  return db.execute<{ id: number; numero: string; numero_facture: string | null; jour: string; canal: string; lieu: string; societe: string | null; siren: string | null; client: string | null;
    total_ht: number; total_ttc: number; statut: string; moyen_paiement: string | null; source: string }>(sql`
    select v.id, v.numero, v.numero_facture, to_char(v.date at time zone 'Europe/Paris', 'YYYY-MM-DD') jour, v.canal, l.nom lieu, s.nom societe, s.siren, c.nom client,
      v.total_ht, v.total_ttc, v.statut, v.moyen_paiement, v.source
    from ventes v join lieux l on l.id = v.lieu_id left join societes s on s.id = l.societe_id left join clients c on c.id = v.client_id
    where (v.statut <> 'annulee' or v.numero_facture is not null) and (v.date at time zone 'Europe/Paris')::date between ${p.debut}::date and ${p.fin}::date
      and (${p.societeId}::int is null or l.societe_id = ${p.societeId})
    order by v.date`);
}

/** Avoirs émis sur la période (annulation d'une vente facturée). */
export async function avoirsPeriode(p: Periode) {
  return db.execute<{ id: number; numero: string; numero_facture: string; numero_avoir: string; jour: string; canal: string; lieu: string; societe: string | null; siren: string | null; client: string | null;
    total_ht: number; total_ttc: number; motif: string | null }>(sql`
    select v.id, v.numero, v.numero_facture, v.numero_avoir, to_char(v.annulee_le at time zone 'Europe/Paris', 'YYYY-MM-DD') jour, v.canal, l.nom lieu, s.nom societe, s.siren, c.nom client,
      v.total_ht, v.total_ttc, v.motif_annulation motif
    from ventes v join lieux l on l.id = v.lieu_id left join societes s on s.id = l.societe_id left join clients c on c.id = v.client_id
    where v.numero_avoir is not null and (v.annulee_le at time zone 'Europe/Paris')::date between ${p.debut}::date and ${p.fin}::date
      and (${p.societeId}::int is null or l.societe_id = ${p.societeId})
    order by v.annulee_le`);
}

/** Factures fournisseurs (documents de type facture) de la période. */
export async function achatsPeriode(p: Periode) {
  return db.execute<{ id: number; jour: string; fournisseur: string; nom: string; numero: string | null; montant_ht: number | null; echeance: string | null; payee: boolean }>(sql`
    select d.id, to_char(d.date at time zone 'Europe/Paris', 'YYYY-MM-DD') jour, f.nom fournisseur, d.nom, c.numero, d.montant_ht, d.echeance, d.payee
    from documents_fournisseurs d join fournisseurs f on f.id = d.fournisseur_id left join commandes_achat c on c.id = d.commande_id
      left join lieux l on l.id = c.lieu_id
    where d.type = 'facture' and (d.date at time zone 'Europe/Paris')::date between ${p.debut}::date and ${p.fin}::date
      and (${p.societeId}::int is null or l.societe_id = ${p.societeId})
    order by d.date`);
}

export async function exportVentesCsv(p: Periode) {
  const [rows, avoirs] = await Promise.all([ventesPeriode(p), avoirsPeriode(p)]);
  const STATUTS: Record<string, string> = { payee: "Payée", a_payer: "À payer", annulee: "Annulée (avoir)" };
  return versCsv(
    ["Date", "N° vente", "N° facture / avoir", "Société", "SIREN", "Lieu", "Canal", "Client", "Total HT", "TVA", "Total TTC", "Statut", "Paiement", "Source"],
    [
      ...rows.map((r) => [r.jour, r.numero, r.numero_facture, r.societe, r.siren, r.lieu, r.canal, r.client, euros(r.total_ht), euros(r.total_ttc - r.total_ht), euros(r.total_ttc), STATUTS[r.statut] ?? r.statut, r.moyen_paiement, r.source]),
      ...avoirs.map((a) => [a.jour, a.numero, a.numero_avoir, a.societe, a.siren, a.lieu, a.canal, a.client, euros(-a.total_ht), euros(-(a.total_ttc - a.total_ht)), euros(-a.total_ttc), `Avoir sur ${a.numero_facture}`, "", "avoir"]),
    ].sort((x, y) => String(x[0]).localeCompare(String(y[0]))),
  );
}

export async function exportAchatsCsv(p: Periode) {
  const rows = await achatsPeriode(p);
  return versCsv(
    ["Date", "Fournisseur", "Document", "Commande", "Montant HT", "TVA 20 %", "Montant TTC", "Échéance", "Payée"],
    rows.map((r) => {
      const ht = r.montant_ht ?? 0;
      const tva = Math.round(ht * 0.2);
      return [r.jour, r.fournisseur, r.nom, r.numero, euros(ht), euros(tva), euros(ht + tva), r.echeance, r.payee ? "Oui" : "Non"];
    }),
  );
}

/**
 * Fichier des écritures comptables (FEC, article A47 A-1 du LPF), journaux Ventes (VT) et Achats (HA).
 * Les ventes en caisse sont agrégées par jour et par lieu (comme un Z de caisse) ; les ventes facturées sont détaillées.
 * À faire valider par l'expert-comptable (plan de comptes, comptes clients auxiliaires).
 */
export async function exportFec(p: Periode) {
  const [ventes, avoirs, achats] = await Promise.all([ventesPeriode(p), avoirsPeriode(p), achatsPeriode(p)]);
  const lignes: string[][] = [];
  let num = 0;
  const d8 = (j: string) => j.replace(/-/g, "");
  const ecriture = (journal: "VT" | "HA", libJournal: string, jour: string, piece: string, lib: string, comptes: [string, string, number, number][], aux?: [string, string]) => {
    num++;
    for (const [compte, libCompte, debit, credit] of comptes) {
      const estTiers = compte.startsWith("411") || compte.startsWith("401");
      lignes.push([journal, libJournal, String(num), d8(jour), compte, libCompte, estTiers && aux ? aux[0] : "", estTiers && aux ? aux[1] : "", piece, d8(jour), lib, euros(debit), euros(credit), "", "", d8(jour), "", ""]);
    }
  };
  // Ventes en caisse / e-shop : agrégées par jour et lieu
  const parJour = new Map<string, { jour: string; lieu: string; ht: number; ttc: number }>();
  for (const v of ventes) {
    if (v.numero_facture) {
      ecriture("VT", "Ventes", v.jour, v.numero_facture, `Facture ${v.numero_facture} ${v.client ?? ""}`.trim(), [
        ["411000", "Clients", v.total_ttc, 0], ["707000", "Ventes de marchandises", 0, v.total_ht], ["445710", "TVA collectée", 0, v.total_ttc - v.total_ht],
      ], [`C${v.id}`, v.client ?? "Client"]);
    } else {
      const k = `${v.jour}|${v.lieu}`;
      const e = parJour.get(k) ?? { jour: v.jour, lieu: v.lieu, ht: 0, ttc: 0 };
      e.ht += v.total_ht; e.ttc += v.total_ttc;
      parJour.set(k, e);
    }
  }
  for (const e of [...parJour.values()].sort((a, b) => a.jour.localeCompare(b.jour))) {
    ecriture("VT", "Ventes", e.jour, `Z-${e.jour}-${e.lieu.slice(0, 10)}`, `Ventes du jour ${e.lieu}`, [
      ["411000", "Clients", e.ttc, 0], ["707000", "Ventes de marchandises", 0, e.ht], ["445710", "TVA collectée", 0, e.ttc - e.ht],
    ], ["CDIVERS", "Clients divers"]);
  }
  // Avoirs : écriture inverse de la facture annulée, à la date de l'annulation
  for (const a of avoirs) {
    ecriture("VT", "Ventes", a.jour, a.numero_avoir, `Avoir ${a.numero_avoir} sur ${a.numero_facture} ${a.client ?? ""}`.trim(), [
      ["411000", "Clients", 0, a.total_ttc], ["707000", "Ventes de marchandises", a.total_ht, 0], ["445710", "TVA collectée", a.total_ttc - a.total_ht, 0],
    ], [`C${a.id}`, a.client ?? "Client"]);
  }
  for (const a of achats) {
    const ht = a.montant_ht ?? 0;
    if (!ht) continue;
    const tva = Math.round(ht * 0.2);
    ecriture("HA", "Achats", a.jour, a.numero ?? `DOC${a.id}`, `${a.fournisseur} ${a.nom}`.slice(0, 100), [
      ["607000", "Achats de marchandises", ht, 0], ["445660", "TVA déductible", tva, 0], ["401000", "Fournisseurs", 0, ht + tva],
    ], [`F${a.id}`, a.fournisseur]);
  }
  const entetes = ["JournalCode", "JournalLib", "EcritureNum", "EcritureDate", "CompteNum", "CompteLib", "CompAuxNum", "CompAuxLib", "PieceRef", "PieceDate", "EcritureLib", "Debit", "Credit", "EcritureLet", "DateLet", "ValidDate", "Montantdevise", "Idevise"];
  return [entetes, ...lignes].map((l) => l.map((c) => c.replace(/[\t\r\n|]/g, " ")).join("\t")).join("\r\n") + "\r\n";
}
