import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireUser } from "@/lib/session";
import { ROLE_LABELS } from "@/lib/permissions";
import { deconnecterPartout } from "@/actions/auth";
import { FormulaireMotDePasse } from "./formulaire";

export const metadata: Metadata = { title: "Mon compte" };

export default async function MonComptePage({ searchParams }: PageProps<"/mon-compte">) {
  const user = await requireUser();
  const premiere = (await searchParams).premiere === "1" || user.doitChangerMdp;
  return (
    <main className="mx-auto max-w-xl px-5 py-10">
      {!user.doitChangerMdp && <Link href="/" className="btn-discret -ml-3 mb-4"><ArrowLeft size={16} /> Retour</Link>}
      <p className="surtitre">Mon compte</p>
      <h1 className="mt-1 text-4xl">{user.nom}</h1>
      <p className="mt-1 text-sm text-gris">{user.email} · {ROLE_LABELS[user.role]}</p>
      {premiere && user.doitChangerMdp && (
        <p role="status" className="mt-6 rounded-xl bg-ambre-pale px-4 py-3 text-sm text-ambre">
          Votre mot de passe est provisoire. Choisissez-en un personnel pour continuer.
        </p>
      )}
      <section className="carte mt-6 p-5">
        <h2 className="font-display text-2xl">Changer de mot de passe</h2>
        <p className="mt-1 text-sm text-gris">10 caractères minimum. Une phrase courte que vous retenez facilement est un bon choix.</p>
        <FormulaireMotDePasse premiere={user.doitChangerMdp} />
      </section>
      {!user.doitChangerMdp && (
        <section className="carte mt-6 p-5">
          <h2 className="font-display text-2xl">Appareil perdu ou poste partagé</h2>
          <p className="mt-1 text-sm text-gris">Déconnecte votre compte de tous les appareils, y compris celui-ci.</p>
          <form action={deconnecterPartout} className="mt-4">
            <button type="submit" className="btn-secondaire">Déconnecter tous mes appareils</button>
          </form>
        </section>
      )}
    </main>
  );
}
