import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { dateCourte, eur, num } from "@/lib/format";
import { FormulaireFournisseur } from "./formulaire";

export const metadata: Metadata = { title: "Confirmation de commande", robots: { index: false, follow: false } };

/** Page publique, sans compte : le fournisseur confirme la commande et sa date de livraison. */
export default async function PageFournisseur({ params }: PageProps<"/fournisseur/[jeton]">) {
  const { jeton } = await params;
  if (jeton.length < 20) notFound();
  const [c] = await db.select({ c: schema.commandesAchat, f: schema.fournisseurs.nom, lieu: schema.lieux })
    .from(schema.commandesAchat)
    .innerJoin(schema.fournisseurs, eq(schema.fournisseurs.id, schema.commandesAchat.fournisseurId))
    .innerJoin(schema.lieux, eq(schema.lieux.id, schema.commandesAchat.lieuId))
    .where(eq(schema.commandesAchat.jetonFournisseur, jeton));
  if (!c || c.c.statut === "annulee") notFound();
  const lignes = await db.select().from(schema.commandeAchatLignes).where(eq(schema.commandeAchatLignes.commandeId, c.c.id)).orderBy(schema.commandeAchatLignes.id);

  return (
    <main className="mx-auto max-w-3xl px-5 py-10">
      <p className="font-display text-3xl tracking-[0.3em]">GAMALION</p>
      <p className="surtitre mt-1">Paris · Espace fournisseur</p>
      <h1 className="mt-8 text-4xl">Commande {c.c.numero}</h1>
      <p className="mt-2 text-sm text-gris">
        Pour {c.f} · émise le {dateCourte(c.c.date)} · livraison à {[c.lieu.nom, c.lieu.adresse, c.lieu.ville].filter(Boolean).join(", ")}
        {c.c.datePrevue ? ` · souhaitée le ${dateCourte(c.c.datePrevue)}` : ""}
      </p>
      <section className="carte mt-6 overflow-x-auto">
        <table className="tableau">
          <thead><tr><th>Désignation</th><th className="text-right">Quantité</th><th className="text-right">PU HT</th><th className="text-right">Total HT</th></tr></thead>
          <tbody>
            {lignes.map((l) => (
              <tr key={l.id}><td>{l.designation}</td><td className="text-right">{num(l.quantite)}</td><td className="text-right">{eur(l.prixUnitaireHt)}</td><td className="text-right">{eur(l.quantite * l.prixUnitaireHt)}</td></tr>
            ))}
            <tr><td className="font-medium">Total HT</td><td /><td /><td className="text-right font-display text-xl">{eur(c.c.totalHt)}</td></tr>
          </tbody>
        </table>
      </section>
      {c.c.confirmeeLe && (
        <p className="mt-6 rounded-xl bg-vert-pale px-4 py-3 text-sm text-vert">
          Commande confirmée le {dateCourte(c.c.confirmeeLe)}{c.c.dateConfirmee ? `, livraison prévue le ${dateCourte(c.c.dateConfirmee)}` : ""}. Vous pouvez mettre à jour la date ci-dessous si besoin.
        </p>
      )}
      {c.c.statut === "recue" ? (
        <p className="mt-6 rounded-xl bg-ivoire-2 px-4 py-3 text-sm">Cette commande a été entièrement réceptionnée. Merci !</p>
      ) : (
        <section className="carte mt-6 p-5">
          <FormulaireFournisseur jeton={jeton} dateSouhaitee={c.c.dateConfirmee ?? c.c.datePrevue ?? ""} />
        </section>
      )}
      <p className="mt-8 text-xs text-gris">Ce lien est personnel à cette commande. Ne le partagez pas.</p>
    </main>
  );
}
