import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Connexion" };

export default async function ConnexionPage() {
  if (await getCurrentUser()) redirect("/");
  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      <section className="relative hidden flex-col justify-between overflow-hidden bg-encre p-12 text-ivoire lg:flex">
        <div className="absolute -right-32 -top-32 h-96 w-96 rounded-full bg-or/20 blur-3xl" aria-hidden />
        <div className="absolute -bottom-40 -left-20 h-96 w-96 rounded-full bg-or/10 blur-3xl" aria-hidden />
        <div className="relative">
          <p className="font-display text-3xl tracking-[0.3em]">GAMALION</p>
          <p className="mt-1 text-xs tracking-[0.5em] text-or-clair">PARIS</p>
        </div>
        <div className="relative max-w-md">
          <p className="font-display text-4xl leading-tight">
            Ventes, stocks et fournisseurs de la maison, réunis en un seul endroit.
          </p>
          <p className="mt-6 text-sm text-gris-clair">Maison de haute parfumerie indépendante · Montreuil</p>
        </div>
      </section>
      <section className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-sm">
          <div className="mb-10 lg:hidden">
            <p className="font-display text-2xl tracking-[0.3em]">GAMALION</p>
            <p className="text-[10px] tracking-[0.5em] text-or">PARIS</p>
          </div>
          <p className="surtitre">Espace de gestion</p>
          <h1 className="mt-2 text-4xl">Connexion</h1>
          <LoginForm />
          {process.env.DEMO === "1" && (
            <div className="mt-8 rounded-xl border border-or/40 bg-or-pale/60 p-4 text-sm">
              <p className="font-medium">Démonstration</p>
              <p className="mt-1 text-gris">Données de démonstration. Mot de passe pour tous les comptes : <strong className="text-encre">Gamalion2026!</strong></p>
              <ul className="mt-2 space-y-0.5 text-gris">
                <li><strong className="text-encre">direction@gamalion.fr</strong> · dirigeant</li>
                <li>montreuil@gamalion.fr · responsable de boutique</li>
                <li>conseil@gamalion.fr · conseiller de vente</li>
                <li>logistique@gamalion.fr · logistique</li>
                <li>compta@gamalion.fr · comptable</li>
              </ul>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
