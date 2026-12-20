import Link from "next/link";

export default function Introuvable() {
  return (
    <main className="grid min-h-screen place-items-center p-6">
      <div className="max-w-md text-center">
        <p className="font-display text-2xl tracking-[0.3em]">GAMALION</p>
        <h1 className="mt-8 text-4xl">Page introuvable</h1>
        <p className="mt-3 text-sm text-gris">Ce lien n&apos;existe pas ou plus, ou vous n&apos;avez pas accès à cet élément.</p>
        <Link href="/" className="btn-primaire mt-6">Retour à l&apos;accueil</Link>
      </div>
    </main>
  );
}
