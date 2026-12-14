type Produit = { nom?: string; type?: string; gammeId?: number | null; nez?: string | null; notesTete?: string | null; notesCoeur?: string | null; notesFond?: string | null; description?: string | null };

export function ChampsProduit({ p = {}, gammes, lectureSeule = false }: { p?: Produit; gammes: { id: number; nom: string }[]; lectureSeule?: boolean }) {
  return (
    <fieldset disabled={lectureSeule} className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <label className="etiquette" htmlFor="nom">Nom</label>
        <input id="nom" name="nom" required defaultValue={p.nom} className="champ" />
      </div>
      <div>
        <label className="etiquette" htmlFor="type">Type</label>
        <select id="type" name="type" defaultValue={p.type ?? "parfum"} className="champ">
          <option value="parfum">Parfum</option><option value="coffret">Coffret</option><option value="maison">Maison</option>
          <option value="voiture">Voiture</option><option value="accessoire">Accessoire</option>
        </select>
      </div>
      <div>
        <label className="etiquette" htmlFor="gammeId">Gamme</label>
        <select id="gammeId" name="gammeId" defaultValue={p.gammeId ?? ""} className="champ">
          <option value="">Sans gamme</option>
          {gammes.map((g) => <option key={g.id} value={g.id}>{g.nom}</option>)}
        </select>
      </div>
      <div>
        <label className="etiquette" htmlFor="nez">Nez</label>
        <input id="nez" name="nez" defaultValue={p.nez ?? ""} className="champ" />
      </div>
      <div>
        <label className="etiquette" htmlFor="notesTete">Notes de tête</label>
        <input id="notesTete" name="notesTete" defaultValue={p.notesTete ?? ""} className="champ" />
      </div>
      <div>
        <label className="etiquette" htmlFor="notesCoeur">Notes de cœur</label>
        <input id="notesCoeur" name="notesCoeur" defaultValue={p.notesCoeur ?? ""} className="champ" />
      </div>
      <div>
        <label className="etiquette" htmlFor="notesFond">Notes de fond</label>
        <input id="notesFond" name="notesFond" defaultValue={p.notesFond ?? ""} className="champ" />
      </div>
      <div className="sm:col-span-2">
        <label className="etiquette" htmlFor="description">Argumentaire de vente</label>
        <textarea id="description" name="description" rows={3} defaultValue={p.description ?? ""} className="champ" />
      </div>
    </fieldset>
  );
}

type Var = { id?: number; format?: string; sku?: string; ean?: string | null; contenanceMl?: number | null; prixTtc?: number; prixRevendeurHt?: number | null; coutRevient?: number; seuilAlerte?: number; actif?: boolean };
const e = (c?: number | null) => (c == null ? "" : (c / 100).toFixed(2));

export function ChampsVariante({ v = {}, marges, actif = false }: { v?: Var; marges: boolean; actif?: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
      <div><label className="etiquette">Format</label><input name="format" required defaultValue={v.format} placeholder="100 ml" className="champ" /></div>
      <div><label className="etiquette">ml</label><input name="contenanceMl" type="number" min={0} defaultValue={v.contenanceMl ?? ""} className="champ" /></div>
      <div className="col-span-2 sm:col-span-1 lg:col-span-1"><label className="etiquette">SKU</label><input name="sku" required defaultValue={v.sku} className="champ" /></div>
      <div><label className="etiquette">EAN</label><input name="ean" defaultValue={v.ean ?? ""} className="champ" /></div>
      <div><label className="etiquette">Prix TTC €</label><input name="prixTtc" required inputMode="decimal" defaultValue={e(v.prixTtc)} className="champ" /></div>
      {marges ? (
        <>
          <div><label className="etiquette">Revendeur HT €</label><input name="prixRevendeurHt" inputMode="decimal" defaultValue={e(v.prixRevendeurHt)} className="champ" /></div>
          <div><label className="etiquette">Coût €</label><input name="coutRevient" inputMode="decimal" defaultValue={e(v.coutRevient)} className="champ" /></div>
        </>
      ) : (
        <>
          <input type="hidden" name="prixRevendeurHt" value={e(v.prixRevendeurHt)} />
          <input type="hidden" name="coutRevient" value={e(v.coutRevient)} />
        </>
      )}
      <div><label className="etiquette">Seuil alerte</label><input name="seuilAlerte" type="number" min={0} defaultValue={v.seuilAlerte ?? 3} className="champ" /></div>
      {actif && (
        <label className="col-span-2 flex items-center gap-2 text-sm text-gris sm:col-span-4 lg:col-span-8">
          <input type="checkbox" name="actif" defaultChecked={v.actif} className="accent-or" /> Déclinaison active (en vente)
        </label>
      )}
    </div>
  );
}
