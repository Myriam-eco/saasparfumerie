"use client";

import { startTransition, useActionState, useRef, useState, type ReactNode } from "react";
import { Eye, Upload } from "lucide-react";
import type { Apercu, RapportImport } from "@/actions/connexions";
import type { Correspondance } from "@/lib/sellout";

function Rapport({ r }: { r?: RapportImport }) {
  if (!r) return null;
  return (
    <div className="mt-3 space-y-1 text-sm">
      {r.error && <p role="alert" className="rounded-xl bg-rouge-pale px-3 py-2 text-rouge">{r.error}</p>}
      {r.ok && <p role="status" className="rounded-xl bg-vert-pale px-3 py-2 text-vert">{r.ok}</p>}
      {r.creees != null && (
        <p className="text-gris">
          <strong className="text-encre">{r.creees}</strong> vente(s) créée(s) · {r.doublons} déjà connue(s) · {r.annulees} annulée(s) · {r.ignorees} ignorée(s)
          {!!r.misesDeCote && <> · <strong className="text-ambre">{r.misesDeCote} ticket(s) mis de côté</strong></>}
        </p>
      )}
      {!!r.misesDeCote && (
        <p className="rounded-xl bg-ambre-pale px-3 py-2 text-ambre">
          Les tickets mis de côté contiennent un article inconnu du catalogue : rien n&apos;a été enregistré pour eux.
          Ajoutez le SKU manquant au catalogue (ou corrigez-le dans la caisse), puis réimportez le même fichier : les tickets déjà importés ne seront pas dupliqués.
        </p>
      )}
      {!!r.skusInconnus?.length && <p className="text-ambre">SKU inconnus du catalogue : {r.skusInconnus.join(", ")}</p>}
      {!!r.avertissements?.length && (
        <ul className="list-inside list-disc text-ambre">{r.avertissements.slice(0, 8).map((e) => <li key={e}>{e}</li>)}</ul>
      )}
      {!!r.erreurs?.length && (
        <ul className="list-inside list-disc text-rouge">{r.erreurs.slice(0, 8).map((e) => <li key={e}>{e}</li>)}</ul>
      )}
      {(r.erreurs?.length ?? 0) > 8 && <p className="text-rouge">… et {r.erreurs!.length - 8} autre(s) : le détail complet est dans le journal des synchronisations ci-dessous.</p>}
    </div>
  );
}

export function BoutonAction({ action, children, desactive, classe = "btn-secondaire" }: {
  action: (s: RapportImport | undefined) => Promise<RapportImport>;
  children: ReactNode;
  desactive?: boolean;
  classe?: string;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <form action={formAction}>
      <button className={classe} disabled={desactive || pending}>{pending ? "En cours…" : children}</button>
      <Rapport r={state} />
    </form>
  );
}

export function ImportCsv({ action, lieux }: {
  action: (s: RapportImport | undefined, fd: FormData) => Promise<RapportImport>;
  lieux: { id: number; nom: string }[];
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <form action={formAction} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="etiquette" htmlFor="lieuId">Point de vente</label>
          <select id="lieuId" name="lieuId" className="champ">{lieux.map((l) => <option key={l.id} value={l.id}>{l.nom}</option>)}</select>
        </div>
        <div>
          <label className="etiquette" htmlFor="fichier">Fichier CSV de la caisse</label>
          <input id="fichier" name="fichier" type="file" accept=".csv,.txt,text/csv" required className="champ file:mr-3 file:rounded-full file:border-0 file:bg-ivoire-2 file:px-3 file:py-1 file:text-sm" />
        </div>
      </div>
      <button className="btn-primaire" disabled={pending}><Upload size={16} /> {pending ? "Import en cours…" : "Importer les ventes"}</button>
      <Rapport r={state} />
    </form>
  );
}

function Correspondances({ apercu }: { apercu: Apercu }) {
  const [c, setC] = useState<Correspondance>(apercu.correspondance!);
  const options = (apercu.entetes ?? []).map((e, i) => ({ i, label: e || `Colonne ${i + 1}` }));
  const champ = (cle: keyof Omit<Correspondance, "entete">, label: string, requis?: boolean) => (
    <div>
      <label className="etiquette" htmlFor={`col-${cle}`}>{label}</label>
      <select id={`col-${cle}`} className="champ" value={c[cle]} onChange={(e) => setC({ ...c, [cle]: Number(e.target.value) })}>
        <option value={-1}>{requis ? "À choisir" : "Aucune"}</option>
        {options.map((o) => <option key={o.i} value={o.i}>{o.label}</option>)}
      </select>
    </div>
  );
  return (
    <div className="space-y-3 rounded-xl bg-ivoire/60 p-4">
      <input type="hidden" name="correspondance" value={JSON.stringify(c)} />
      <p className="text-sm"><strong>{apercu.nom}</strong> : {apercu.reconnus} article(s) reconnu(s){apercu.inconnus?.length ? `, inconnus : ${apercu.inconnus.join(", ")}` : ""}. Vérifiez les colonnes :</p>
      <div className="grid gap-2 sm:grid-cols-4">
        {champ("sku", "Référence (SKU)")}{champ("ean", "Code-barres (EAN)")}{champ("vendus", "Quantité vendue", true)}{champ("stock", "Stock restant")}
      </div>
      <div className="overflow-x-auto">
        <table className="tableau text-xs">
          <thead><tr>{options.map((o) => <th key={o.i}>{o.label}</th>)}</tr></thead>
          <tbody>{apercu.exemples?.map((l, i) => <tr key={i}>{options.map((o) => <td key={o.i}>{l[o.i]}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </div>
  );
}

export function ImportReleve({ action, apercuAction, revendeurs, debut, fin }: {
  action: (s: RapportImport | undefined, fd: FormData) => Promise<RapportImport>;
  apercuAction: (s: Apercu | undefined, fd: FormData) => Promise<Apercu>;
  revendeurs: { id: number; nom: string; depot: boolean }[];
  debut: string;
  fin: string;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const [apercu, lancerApercu, enApercu] = useActionState(apercuAction, undefined);
  const form = useRef<HTMLFormElement>(null);
  return (
    <form ref={form} action={formAction} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="etiquette" htmlFor="clientIdReleve">Revendeur</label>
          <select id="clientIdReleve" name="clientId" required className="champ">
            <option value="">Choisir…</option>
            {revendeurs.map((r) => <option key={r.id} value={r.id}>{r.nom}{r.depot ? " (dépôt-vente)" : ""}</option>)}
          </select>
        </div>
        <div><label className="etiquette" htmlFor="periodeDebut">Ventes du</label><input id="periodeDebut" name="periodeDebut" type="date" defaultValue={debut} required className="champ" /></div>
        <div><label className="etiquette" htmlFor="periodeFin">au</label><input id="periodeFin" name="periodeFin" type="date" defaultValue={fin} required className="champ" /></div>
        <div className="sm:col-span-2">
          <label className="etiquette" htmlFor="fichierReleve">Fichier du revendeur (CSV ou Excel .xlsx)</label>
          <input id="fichierReleve" name="fichier" type="file" accept=".csv,.txt,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required className="champ file:mr-3 file:rounded-full file:border-0 file:bg-ivoire-2 file:px-3 file:py-1 file:text-sm" />
        </div>
      </div>
      {apercu?.error && <p role="alert" className="text-sm text-rouge">{apercu.error}</p>}
      {apercu?.correspondance && <Correspondances key={JSON.stringify(apercu)} apercu={apercu} />}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="facturer" defaultChecked /> Pour un dépôt-vente : facturer les articles vendus et les sortir du stock du dépôt</label>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-secondaire" disabled={enApercu} onClick={() => { if (form.current) { const fd = new FormData(form.current); startTransition(() => lancerApercu(fd)); } }}>
          <Eye size={16} /> {enApercu ? "Lecture…" : "Aperçu"}
        </button>
        <button className="btn-primaire" disabled={pending}><Upload size={16} /> {pending ? "Import en cours…" : "Importer le relevé"}</button>
      </div>
      <Rapport r={state} />
    </form>
  );
}
