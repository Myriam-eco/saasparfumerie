"use client";

import { useActionState } from "react";
import { changerMotDePasse } from "@/actions/auth";

export function FormulaireMotDePasse({ premiere }: { premiere: boolean }) {
  const [state, action, pending] = useActionState(changerMotDePasse, undefined);
  return (
    <form action={action} className="mt-4 space-y-4">
      {premiere && <input type="hidden" name="premiere" value="1" />}
      <div>
        <label htmlFor="actuel" className="etiquette">Mot de passe actuel{premiere ? " (provisoire)" : ""}</label>
        <input id="actuel" name="actuel" type="password" autoComplete="current-password" required className="champ" />
      </div>
      <div>
        <label htmlFor="nouveau" className="etiquette">Nouveau mot de passe</label>
        <input id="nouveau" name="nouveau" type="password" autoComplete="new-password" minLength={10} required className="champ" />
      </div>
      <div>
        <label htmlFor="confirmation" className="etiquette">Confirmez le nouveau mot de passe</label>
        <input id="confirmation" name="confirmation" type="password" autoComplete="new-password" minLength={10} required className="champ" />
      </div>
      {state?.error && <p role="alert" className="rounded-xl bg-rouge-pale px-3 py-2 text-sm text-rouge">{state.error}</p>}
      {state?.ok && <p role="status" className="rounded-xl bg-vert-pale px-3 py-2 text-sm text-vert">{state.ok}</p>}
      <button type="submit" disabled={pending} className="btn-primaire">{pending ? "Enregistrement…" : "Changer le mot de passe"}</button>
    </form>
  );
}
