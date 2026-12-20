"use client";

import { useActionState, useState } from "react";
import { FlaskConical } from "lucide-react";
import { lancerFabrication } from "@/actions/production";
import { eur, num, unite } from "@/lib/format";

type Ligne = { composantId: number; nom: string; unite: string; quantite: number; cout: number };

export function FormulaireFabrication(props: {
  produits: { id: number; label: string; lignes: Ligne[]; coutActuel: number }[];
  stocks: Record<number, Record<string, number>>;
  lieux: { id: number; nom: string }[];
  fournisseurs: { id: number; nom: string }[];
  voirCouts: boolean;
  /** Pré-remplissage depuis les propositions de fabrication */
  varianteDefaut?: number | null;
  quantiteDefaut?: number | null;
}) {
  const [state, action, pending] = useActionState(lancerFabrication, undefined);
  const [varianteId, setVarianteId] = useState<number | null>(props.varianteDefaut ?? null);
  const [lieuId, setLieuId] = useState(props.lieux[0]?.id ?? 0);
  const [quantite, setQuantite] = useState(props.quantiteDefaut ?? 50);
  const [facon, setFacon] = useState("0");
  const [aujourdhui] = useState(() => new Date().toISOString().slice(0, 10));
  const produit = props.produits.find((p) => p.id === varianteId);
  const besoins = (produit?.lignes ?? []).map((l) => {
    const stock = props.stocks[l.composantId]?.[lieuId] ?? 0;
    return { ...l, besoin: l.quantite * quantite, stock };
  });
  const manque = besoins.some((b) => b.stock < b.besoin);
  const matiere = Math.round((produit?.lignes ?? []).reduce((s, l) => s + l.quantite * l.cout, 0) / 100);
  const coutFacon = Math.round((Number(facon.replace(",", ".")) || 0) * 100);
  const maxPossible = besoins.length ? Math.min(...besoins.map((b) => Math.floor(b.stock / (b.besoin / quantite)))) : 0;

  return (
    <form action={action} className="space-y-3">
      <div>
        <label className="etiquette" htmlFor="varianteId">Produit à fabriquer</label>
        <select id="varianteId" name="varianteId" required className="champ" value={varianteId ?? ""} onChange={(e) => setVarianteId(Number(e.target.value) || null)}>
          <option value="">Choisir…</option>
          {props.produits.map((p) => <option key={p.id} value={p.id} disabled={p.lignes.length === 0}>{p.label}{p.lignes.length === 0 ? " (sans recette)" : ""}</option>)}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="etiquette" htmlFor="quantite">Quantité</label>
          <input id="quantite" name="quantite" type="number" min={1} required className="champ" value={quantite} onChange={(e) => setQuantite(Math.max(1, Number(e.target.value) || 1))} />
        </div>
        <div>
          <label className="etiquette" htmlFor="lieuId">Lieu</label>
          <select id="lieuId" name="lieuId" className="champ" value={lieuId} onChange={(e) => setLieuId(Number(e.target.value))}>
            {props.lieux.map((l) => <option key={l.id} value={l.id}>{l.nom}</option>)}
          </select>
        </div>
      </div>
      {produit && (
        <div className="rounded-xl bg-ivoire/70 p-3 text-sm">
          <p className="mb-2 surtitre">Composants nécessaires</p>
          <ul className="space-y-1">
            {besoins.map((b) => (
              <li key={b.composantId} className="flex justify-between gap-3">
                <span className="truncate">{b.nom}</span>
                <span className={b.stock < b.besoin ? "whitespace-nowrap text-rouge" : "whitespace-nowrap text-gris"}>
                  {num(b.besoin)} {unite(b.unite)} <span className="text-xs">/ {num(b.stock)} en stock</span>
                </span>
              </li>
            ))}
          </ul>
          {manque && <p className="mt-2 text-xs text-rouge">Stock insuffisant : au plus {num(maxPossible)} unités possibles dans ce lieu.</p>}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="etiquette" htmlFor="dateFabrication">Date</label>
          <input id="dateFabrication" name="dateFabrication" type="date" required className="champ" defaultValue={aujourdhui} />
        </div>
        <div>
          <label className="etiquette" htmlFor="coutFacon">Façon par unité €</label>
          <input id="coutFacon" name="coutFacon" inputMode="decimal" className="champ" value={facon} onChange={(e) => setFacon(e.target.value)} />
        </div>
      </div>
      <div>
        <label className="etiquette" htmlFor="fournisseurId">Conditionné par</label>
        <select id="fournisseurId" name="fournisseurId" className="champ">
          <option value="">En interne, à l&apos;atelier</option>
          {props.fournisseurs.map((f) => <option key={f.id} value={f.id}>{f.nom}</option>)}
        </select>
      </div>
      <div>
        <label className="etiquette" htmlFor="notes">Note</label>
        <input id="notes" name="notes" className="champ" placeholder="Macération 4 semaines, contrôle olfactif OK…" />
      </div>
      {props.voirCouts && produit && (
        <div className="flex items-baseline justify-between border-t border-ivoire-2 pt-3 text-sm">
          <span className="text-gris">Coût de revient unitaire</span>
          <span className="font-display text-2xl">{eur(matiere + coutFacon)}</span>
        </div>
      )}
      {props.voirCouts && (
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="majCout" defaultChecked className="accent-or" /> Mettre à jour le coût de revient du produit</label>
      )}
      {state?.error && <p role="alert" className="rounded-xl bg-rouge-pale px-3 py-2 text-sm text-rouge">{state.error}</p>}
      <button disabled={pending || !produit || manque} className="btn-primaire w-full py-3"><FlaskConical size={16} /> {pending ? "Enregistrement…" : "Fabriquer et créer le lot"}</button>
    </form>
  );
}
