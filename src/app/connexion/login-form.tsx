"use client";

import { useActionState } from "react";
import { login } from "@/actions/auth";

export function LoginForm() {
  const [state, action, pending] = useActionState(login, undefined);
  return (
    <form action={action} className="mt-8 space-y-5">
      <div>
        <label htmlFor="email" className="etiquette">E-mail</label>
        <input id="email" name="email" type="email" autoComplete="username" required defaultValue={state?.email} className="champ py-2.5" />
      </div>
      <div>
        <label htmlFor="password" className="etiquette">Mot de passe</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required className="champ py-2.5" />
      </div>
      {state?.error && <p role="alert" className="rounded-xl bg-rouge-pale px-3 py-2 text-sm text-rouge">{state.error}</p>}
      <button type="submit" disabled={pending} className="btn-primaire w-full py-3">
        {pending ? "Connexion…" : "Se connecter"}
      </button>
    </form>
  );
}
