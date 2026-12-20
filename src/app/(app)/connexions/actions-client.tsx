"use client";

import { useActionState, type ReactNode } from "react";
import { Upload } from "lucide-react";
import type { RapportImport } from "@/actions/connexions";

function Rapport({ r }: { r?: RapportImport }) {
  if (!r) return null;
  return (
    <div className="mt-3 space-y-1 text-sm">
      {r.error && <p role="alert" className="rounded-xl bg-rouge-pale px-3 py-2 text-rouge">{r.error}</p>}
      {r.ok && <p role="status" className="rounded-xl bg-vert-pale px-3 py-2 text-vert">{r.ok}</p>}
      {r.creees != null && (
        <p className="text-gris">
          <strong className="text-encre">{r.creees}</strong> vente(s) créée(s) · {r.doublons} déjà connue(s) · {r.annulees} annulée(s) · {r.ignorees} ignorée(s)
        </p>
      )}
      {!!r.skusInconnus?.length && <p className="text-ambre">SKU inconnus du catalogue (lignes ignorées) : {r.skusInconnus.join(", ")}</p>}
      {!!r.erreurs?.length && (
        <ul className="list-inside list-disc text-rouge">{r.erreurs.slice(0, 8).map((e) => <li key={e}>{e}</li>)}</ul>
      )}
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

export function ImportReleve({ action, revendeurs, debut, fin }: {
  action: (s: RapportImport | undefined, fd: FormData) => Promise<RapportImport>;
  revendeurs: { id: number; nom: string; depot: boolean }[];
  debut: string;
  fin: string;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <form action={formAction} className="space-y-3">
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
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="facturer" defaultChecked /> Pour un dépôt-vente : facturer les articles vendus et les sortir du stock du dépôt</label>
      <button className="btn-primaire" disabled={pending}><Upload size={16} /> {pending ? "Import en cours…" : "Importer le relevé"}</button>
      <Rapport r={state} />
    </form>
  );
}
