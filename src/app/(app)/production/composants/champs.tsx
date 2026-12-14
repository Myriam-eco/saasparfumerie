import { CATEGORIE_COMPOSANT } from "@/lib/format";

type Valeurs = { nom?: string; categorie?: string; unite?: string; fournisseurId?: number | null; coutUnitaire?: number; seuilAlerte?: number };

/** Champs communs à la création et à la modification d'un composant. */
export function ChampsComposant({ v = {}, fournisseurs }: { v?: Valeurs; fournisseurs: { id: number; nom: string }[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <label className="etiquette" htmlFor="nom">Nom</label>
        <input id="nom" name="nom" required defaultValue={v.nom} className="champ" placeholder="Flacon verre 100 ml, Jus Tombouctou…" />
      </div>
      <div>
        <label className="etiquette" htmlFor="categorie">Catégorie</label>
        <select id="categorie" name="categorie" defaultValue={v.categorie ?? "flacon"} className="champ">
          {Object.entries(CATEGORIE_COMPOSANT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>
      <div>
        <label className="etiquette" htmlFor="unite">Unité de stock</label>
        <select id="unite" name="unite" defaultValue={v.unite ?? "pièce"} className="champ">
          <option value="pièce">Pièce</option><option value="ml">Millilitre (ml)</option><option value="g">Gramme (g)</option>
        </select>
      </div>
      <div className="sm:col-span-2">
        <label className="etiquette" htmlFor="fournisseurId">Fournisseur habituel</label>
        <select id="fournisseurId" name="fournisseurId" defaultValue={v.fournisseurId ?? ""} className="champ">
          <option value="">Aucun</option>
          {fournisseurs.map((f) => <option key={f.id} value={f.id}>{f.nom}</option>)}
        </select>
      </div>
      <div>
        <label className="etiquette" htmlFor="coutUnitaire">Coût HT par unité (€)</label>
        <input id="coutUnitaire" name="coutUnitaire" inputMode="decimal" required defaultValue={v.coutUnitaire != null ? String(v.coutUnitaire / 10000).replace(".", ",") : ""} className="champ" placeholder="0,26" />
        <p className="mt-1 text-xs text-gris">Jusqu&apos;à 4 décimales, utile pour un prix au ml.</p>
      </div>
      <div>
        <label className="etiquette" htmlFor="seuilAlerte">Seuil d&apos;alerte</label>
        <input id="seuilAlerte" name="seuilAlerte" type="number" min={0} defaultValue={v.seuilAlerte ?? 0} className="champ" />
      </div>
    </div>
  );
}
