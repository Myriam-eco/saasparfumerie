"use client";

import Link from "next/link";
import { useEffect } from "react";

/** Erreur inattendue dans un écran : message clair, réessai, sans perdre la navigation. */
export default function Erreur({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="carte mx-auto mt-10 max-w-lg p-8 text-center" role="alert">
      <p className="surtitre">Oups</p>
      <h1 className="mt-2 text-3xl">Cet écran n&apos;a pas pu s&apos;afficher</h1>
      <p className="mt-3 text-sm text-gris">
        Rien n&apos;a été perdu : chaque enregistrement est fait en entier ou pas du tout. Réessayez ; si le problème continue,
        notez l&apos;heure{error.digest ? ` et le code ${error.digest}` : ""} et prévenez la personne qui gère le logiciel.
      </p>
      <div className="mt-6 flex justify-center gap-3">
        <button onClick={reset} className="btn-primaire">Réessayer</button>
        <Link href="/" className="btn-secondaire">Accueil</Link>
      </div>
    </div>
  );
}
