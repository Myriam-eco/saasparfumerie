"use client";

import { useActionState, type ReactNode } from "react";

type State = { error?: string; ok?: string } | undefined;

/** Formulaire relié à une action serveur, avec retour de succès ou d'erreur. */
export function FormAction({
  action, children, bouton, className = "", boutonClass = "btn-primaire",
}: {
  action: (s: State, fd: FormData) => Promise<State>;
  children: ReactNode;
  bouton: string;
  className?: string;
  boutonClass?: string;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <form action={formAction} className={className}>
      {children}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={boutonClass}>{pending ? "Enregistrement…" : bouton}</button>
        {state?.error && <p role="alert" className="text-sm text-rouge">{state.error}</p>}
        {state?.ok && <p role="status" className="text-sm text-vert">{state.ok}</p>}
      </div>
    </form>
  );
}
