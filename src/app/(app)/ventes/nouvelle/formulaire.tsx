"use client";

import { useActionState, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { creerVente } from "@/actions/ventes";
import { CANAL_LABELS, MOYENS_PAIEMENT, eur } from "@/lib/format";

type Variante = { id: number; label: string; sku: string; ean?: string | null; prixTtc: number; prixRevendeurHt: number | null };
type Ligne = { cle: number; varianteId: number | null; quantite: number; prix: number; remise: number };

export function FormulaireVente(props: {
  lieux: { id: number; nom: string; type: string }[];
  lieuDefaut: number;
  variantes: Variante[];
  clients: { id: number; nom: string; estRevendeur: boolean }[];
  stock: Record<string, number>;
  remiseLibre: boolean;
}) {
  const [state, action, pending] = useActionState(creerVente, undefined);
  const [canal, setCanal] = useState<keyof typeof CANAL_LABELS>("revendeur");
  const [lieuId, setLieuId] = useState(props.lieux.find((l) => l.type === "atelier")?.id ?? props.lieuDefaut);
  const [clientId, setClientId] = useState<number | null>(null);
  const [paiement, setPaiement] = useState("Virement");
  const [statut, setStatut] = useState<"payee" | "a_payer">("a_payer");
  const [notes, setNotes] = useState("");
  const [lignes, setLignes] = useState<Ligne[]>([{ cle: 1, varianteId: null, quantite: 1, prix: 0, remise: 0 }]);
  const [recherche, setRecherche] = useState("");
  const [code, setCode] = useState("");
  const [scanInfo, setScanInfo] = useState<string | null>(null);

  const parId = useMemo(() => new Map(props.variantes.map((v) => [v.id, v])), [props.variantes]);
  const prixPour = (v: Variante) => (canal === "revendeur" && v.prixRevendeurHt ? Math.round(v.prixRevendeurHt * 1.2) : v.prixTtc);
  const clientsFiltres = props.clients.filter((c) => (canal === "revendeur" ? c.estRevendeur : !c.estRevendeur));
  const total = lignes.reduce((s, l) => s + Math.round(l.prix * l.quantite * (1 - l.remise / 100)), 0);

  const changerCanal = (c: keyof typeof CANAL_LABELS) => {
    setCanal(c);
    setClientId(null);
    setStatut(c === "revendeur" ? "a_payer" : "payee");
    setPaiement(c === "revendeur" ? "Virement" : "Carte bancaire");
    setLignes((ls) => ls.map((l) => {
      const v = l.varianteId ? parId.get(l.varianteId) : null;
      return v ? { ...l, prix: c === "revendeur" && v.prixRevendeurHt ? Math.round(v.prixRevendeurHt * 1.2) : v.prixTtc } : l;
    }));
  };
  /** Lecture d'un code-barres (douchette) ou saisie d'un SKU : ajoute l'article, ou +1 s'il est déjà dans la vente. */
  const scanner = () => {
    const c = code.trim().toUpperCase();
    if (!c) return;
    const v = props.variantes.find((x) => x.sku.toUpperCase() === c || x.ean === c);
    setCode("");
    if (!v) { setScanInfo(`Code inconnu : ${c}`); return; }
    setScanInfo(`${v.label} ajouté`);
    setLignes((ls) => {
      const deja = ls.find((l) => l.varianteId === v.id);
      if (deja) return ls.map((l) => (l === deja ? { ...l, quantite: l.quantite + 1 } : l));
      const vide = ls.find((l) => !l.varianteId);
      const nouvelle = { cle: Date.now(), varianteId: v.id, quantite: 1, prix: prixPour(v), remise: 0 };
      return vide ? ls.map((l) => (l === vide ? { ...nouvelle, cle: l.cle } : l)) : [...ls, nouvelle];
    });
  };
  const maj = (cle: number, patch: Partial<Ligne>) => setLignes((ls) => ls.map((l) => (l.cle === cle ? { ...l, ...patch } : l)));
  const filtrees = recherche
    ? props.variantes.filter((v) => `${v.label} ${v.sku}`.toLowerCase().includes(recherche.toLowerCase()))
    : props.variantes;

  const payload = JSON.stringify({
    canal, lieuId, clientId, moyenPaiement: paiement, statut, notes,
    lignes: lignes.filter((l) => l.varianteId).map((l) => ({ varianteId: l.varianteId, quantite: l.quantite, prixUnitaireTtc: l.prix, remisePct: l.remise })),
  });

  return (
    <form action={action} className="grid gap-6 lg:grid-cols-3">
      <input type="hidden" name="payload" value={payload} />
      <section className="carte p-5 lg:col-span-2">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-xl">Articles</h2>
          <div className="flex flex-wrap items-center gap-2">
            <input
              placeholder="Scanner ou taper un code" aria-label="Scanner un code-barres ou un SKU" value={code} autoFocus
              onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); scanner(); } }}
              className="champ w-56 rounded-full"
            />
            <input type="search" placeholder="Filtrer les articles…" value={recherche} onChange={(e) => setRecherche(e.target.value)} className="champ w-48 rounded-full" />
          </div>
        </div>
        {scanInfo && <p className="mb-3 text-xs text-gris" aria-live="polite">{scanInfo}</p>}
        <div className="space-y-3">
          {lignes.map((l) => {
            const dispo = l.varianteId ? props.stock[`${l.varianteId}:${lieuId}`] ?? 0 : null;
            return (
              <div key={l.cle} className="grid grid-cols-12 items-end gap-2 rounded-xl bg-ivoire/60 p-3">
                <div className="col-span-12 sm:col-span-5">
                  <label className="etiquette">Article</label>
                  <select aria-label="Article"
                    className="champ"
                    value={l.varianteId ?? ""}
                    onChange={(e) => {
                      const v = parId.get(Number(e.target.value));
                      maj(l.cle, { varianteId: v?.id ?? null, prix: v ? prixPour(v) : 0 });
                    }}
                    required
                  >
                    <option value="">Choisir…</option>
                    {filtrees.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
                  </select>
                  {dispo !== null && <p className={`mt-1 text-xs ${dispo < l.quantite ? "text-rouge" : "text-gris"}`}>{dispo} en stock ici</p>}
                </div>
                <div className="col-span-3 sm:col-span-2">
                  <label className="etiquette">Qté</label>
                  <input aria-label="Qté" type="number" min={1} className="champ" value={l.quantite} onChange={(e) => maj(l.cle, { quantite: Math.max(1, Number(e.target.value)) })} />
                </div>
                <div className="col-span-4 sm:col-span-2">
                  <label className="etiquette">Prix TTC</label>
                  <input aria-label="Prix TTC" type="number" min={0} step="0.01" className="champ" value={(l.prix / 100).toFixed(2)} onChange={(e) => maj(l.cle, { prix: Math.round(Number(e.target.value) * 100) })} />
                </div>
                <div className="col-span-3 sm:col-span-2">
                  <label className="etiquette">Remise %</label>
                  <input aria-label="Remise %" type="number" min={0} max={props.remiseLibre ? 100 : 10} className="champ" value={l.remise} onChange={(e) => maj(l.cle, { remise: Number(e.target.value) })} />
                </div>
                <div className="col-span-2 flex justify-end sm:col-span-1">
                  <button type="button" className="btn-discret p-2" aria-label="Retirer la ligne" onClick={() => setLignes((ls) => (ls.length > 1 ? ls.filter((x) => x.cle !== l.cle) : ls))}>
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        <button type="button" className="btn-secondaire mt-4" onClick={() => setLignes((ls) => [...ls, { cle: Date.now(), varianteId: null, quantite: 1, prix: 0, remise: 0 }])}>
          <Plus size={16} /> Ajouter un article
        </button>
        {canal !== "revendeur" && (
          <p className="mt-4 text-xs text-gris">Les 2 échantillons de 2 ml offerts pour chaque parfum vendu sortent automatiquement du stock.</p>
        )}
      </section>

      <section className="carte space-y-4 p-5">
        <h2 className="font-display text-xl">Détails</h2>
        <div>
          <label className="etiquette">Canal</label>
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(CANAL_LABELS) as (keyof typeof CANAL_LABELS)[]).filter((c) => c !== "eshop" && c !== "hotel").map((c) => (
              <button type="button" key={c} onClick={() => changerCanal(c)} className={`rounded-xl border px-3 py-2 text-sm ${canal === c ? "border-encre bg-encre text-ivoire" : "border-sable bg-white"}`}>
                {CANAL_LABELS[c]}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="etiquette" htmlFor="lieu">Stock prélevé sur</label>
          <select id="lieu" className="champ" value={lieuId} onChange={(e) => setLieuId(Number(e.target.value))}>
            {props.lieux.map((l) => <option key={l.id} value={l.id}>{l.nom}</option>)}
          </select>
        </div>
        <div>
          <label className="etiquette" htmlFor="client">{canal === "revendeur" ? "Revendeur" : "Client"}</label>
          <select id="client" className="champ" value={clientId ?? ""} onChange={(e) => setClientId(e.target.value ? Number(e.target.value) : null)} required={canal === "revendeur"}>
            <option value="">{canal === "revendeur" ? "Choisir…" : "Client de passage"}</option>
            {clientsFiltres.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="etiquette" htmlFor="paiement">Paiement</label>
            <select id="paiement" className="champ" value={paiement} onChange={(e) => setPaiement(e.target.value)}>
              {MOYENS_PAIEMENT.map((m) => <option key={m}>{m}</option>)}
            </select>
          </div>
          <div>
            <label className="etiquette" htmlFor="statut">Statut</label>
            <select id="statut" className="champ" value={statut} onChange={(e) => setStatut(e.target.value as "payee" | "a_payer")}>
              <option value="payee">Payée</option>
              <option value="a_payer">À encaisser</option>
            </select>
          </div>
        </div>
        <div>
          <label className="etiquette" htmlFor="notes">Note</label>
          <textarea id="notes" rows={2} className="champ" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <div className="flex items-baseline justify-between border-t border-ivoire-2 pt-4">
          <span className="text-sm text-gris">Total TTC</span>
          <span className="font-display text-3xl">{eur(total)}</span>
        </div>
        {state?.error && <p role="alert" className="rounded-xl bg-rouge-pale px-3 py-2 text-sm text-rouge">{state.error}</p>}
        <button type="submit" disabled={pending || !lignes.some((l) => l.varianteId)} className="btn-primaire w-full py-3">
          {pending ? "Enregistrement…" : "Enregistrer la vente"}
        </button>
      </section>
    </form>
  );
}
