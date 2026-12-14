type F = { nom?: string; categorie?: string; contact?: string | null; email?: string | null; telephone?: string | null; ville?: string | null; delaiJours?: number | null; conditionsPaiement?: string | null; notes?: string | null };

export const CATEGORIES_FOURNISSEUR = ["Jus et concentrés", "Flacons", "Bouchons", "Étuis et coffrets", "Conditionnement", "Impression", "Logistique", "Marketing", "Autre"];

export function ChampsFournisseur({ f = {} }: { f?: F }) {
  const champ = (name: keyof F, label: string, type = "text", span = "") => (
    <div className={span}>
      <label className="etiquette" htmlFor={name}>{label}</label>
      <input id={name} name={name} type={type} defaultValue={(f[name] as string | number | null) ?? ""} className="champ" />
    </div>
  );
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2"><label className="etiquette" htmlFor="nom">Raison sociale</label><input id="nom" name="nom" required defaultValue={f.nom} className="champ" /></div>
      <div>
        <label className="etiquette" htmlFor="categorie">Catégorie</label>
        <select id="categorie" name="categorie" defaultValue={f.categorie ?? CATEGORIES_FOURNISSEUR[0]} className="champ">
          {[...new Set([...(f.categorie ? [f.categorie] : []), ...CATEGORIES_FOURNISSEUR])].map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      {champ("ville", "Ville")}
      {champ("contact", "Contact")}
      {champ("email", "E-mail", "email")}
      {champ("telephone", "Téléphone", "tel")}
      {champ("delaiJours", "Délai habituel (jours)", "number")}
      {champ("conditionsPaiement", "Conditions de paiement", "text", "sm:col-span-2")}
      <div className="sm:col-span-2"><label className="etiquette" htmlFor="notes">Notes</label><textarea id="notes" name="notes" rows={3} defaultValue={f.notes ?? ""} className="champ" /></div>
    </div>
  );
}
