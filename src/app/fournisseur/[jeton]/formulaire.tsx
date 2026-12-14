"use client";

import { useActionState, useState } from "react";
import { repondreFournisseur } from "@/actions/echanges";

export function FormulaireFournisseur({ jeton, dateSouhaitee }: { jeton: string; dateSouhaitee: string }) {
  const [state, action, pending] = useActionState(repondreFournisseur, undefined);
  const [decision, setDecision] = useState<"confirme" | "probleme">("confirme");
  if (state?.ok) return <p role="status" className="rounded-xl bg-vert-pale px-4 py-3 text-sm text-vert">{state.ok}</p>;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="jeton" value={jeton} />
      <input type="hidden" name="decision" value={decision} />
      <div className="flex gap-2">
        <button type="button" onClick={() => setDecision("confirme")} className={decision === "confirme" ? "btn-primaire" : "btn-secondaire"}>Je confirme la commande</button>
        <button type="button" onClick={() => setDecision("probleme")} className={decision === "probleme" ? "btn-primaire" : "btn-secondaire"}>Je signale un problème</button>
      </div>
      {decision === "confirme" && (
        <div>
          <label className="etiquette" htmlFor="dateLivraison">Date de livraison prévue</label>
          <input id="dateLivraison" name="dateLivraison" type="date" required defaultValue={dateSouhaitee} className="champ max-w-xs" />
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="etiquette" htmlFor="nom">Votre nom</label>
          <input id="nom" name="nom" className="champ" />
        </div>
        <div>
          <label className="etiquette" htmlFor="fichier">Joindre un document (facultatif)</label>
          <input id="fichier" name="fichier" type="file" accept=".pdf,image/*" className="champ" />
        </div>
      </div>
      <div>
        <label className="etiquette" htmlFor="message">{decision === "confirme" ? "Message (facultatif)" : "Décrivez le problème (rupture, prix, quantité…)"}</label>
        <textarea id="message" name="message" rows={3} required={decision === "probleme"} className="champ" />
      </div>
      {state?.error && <p role="alert" className="rounded-xl bg-rouge-pale px-3 py-2 text-sm text-rouge">{state.error}</p>}
      <button disabled={pending} className="btn-or">{pending ? "Envoi…" : "Envoyer ma réponse"}</button>
    </form>
  );
}
