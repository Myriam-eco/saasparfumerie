import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { ArrowLeft } from "lucide-react";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { accesLieu } from "@/lib/permissions";
import { dateHeure, num } from "@/lib/format";
import { Carte, PageHeader, Pastille } from "@/components/ui";
import { annulerTransfert, recevoirTransfert } from "@/actions/stocks";

const STATUT = { en_cours: ["En route", "ambre"], recu: ["Reçu", "vert"], annule: ["Annulé", "rouge"] } as const;

export default async function TransfertPage({ params }: PageProps<"/transferts/[id]">) {
  const user = await requirePermission("transferts");
  const { id } = await params;
  const src = alias(schema.lieux, "src");
  const dst = alias(schema.lieux, "dst");
  const [t] = await db.select({ t: schema.transferts, source: src.nom, dest: dst.nom, par: schema.users.nom })
    .from(schema.transferts)
    .innerJoin(src, eq(src.id, schema.transferts.sourceLieuId))
    .innerJoin(dst, eq(dst.id, schema.transferts.destLieuId))
    .leftJoin(schema.users, eq(schema.users.id, schema.transferts.userId))
    .where(eq(schema.transferts.id, Number(id)));
  if (!t || !(accesLieu(user, t.t.sourceLieuId) || accesLieu(user, t.t.destLieuId))) notFound();
  const peutRecevoir = accesLieu(user, t.t.destLieuId);
  const peutAnnuler = accesLieu(user, t.t.sourceLieuId);
  const lignes = await db.select({ l: schema.transfertLignes, produit: schema.produits.nom, format: schema.variantes.format, sku: schema.variantes.sku })
    .from(schema.transfertLignes)
    .innerJoin(schema.variantes, eq(schema.variantes.id, schema.transfertLignes.varianteId))
    .innerJoin(schema.produits, eq(schema.produits.id, schema.variantes.produitId))
    .where(eq(schema.transfertLignes.transfertId, t.t.id));
  const [label, ton] = STATUT[t.t.statut];
  return (
    <>
      <Link href="/transferts" className="btn-discret -ml-3 mb-4"><ArrowLeft size={16} /> Transferts</Link>
      <PageHeader
        surtitre={`${t.source} → ${t.dest}`}
        titre={`Transfert ${t.t.numero}`}
        description={`Envoyé le ${dateHeure(t.t.date)}${t.par ? ` par ${t.par}` : ""}${t.t.recuLe ? ` · reçu le ${dateHeure(t.t.recuLe)}` : ""}`}
        actions={<Pastille ton={ton}>{label}</Pastille>}
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <Carte titre="Articles" padding={false} className="lg:col-span-2">
          <table className="tableau">
            <tbody>
              {lignes.map(({ l, produit, format, sku }) => (
                <tr key={l.id}><td>{produit} <span className="text-gris">{format}</span><p className="text-xs text-gris-clair">{sku}</p></td><td className="text-right font-medium">{num(l.quantite)}</td></tr>
              ))}
            </tbody>
          </table>
          {t.t.notes && <p className="border-t border-ivoire-2 px-5 py-3 text-sm text-gris">{t.t.notes}</p>}
        </Carte>
        {t.t.statut === "en_cours" && (
          <Carte titre="Réception">
            <p className="mb-4 text-sm text-gris">Vérifiez le colis à l&apos;arrivée à {t.dest}, puis confirmez : le stock y sera ajouté.</p>
            {peutRecevoir ? (
              <form action={recevoirTransfert}><input type="hidden" name="id" value={t.t.id} /><button className="btn-or w-full">Confirmer la réception</button></form>
            ) : <p className="text-sm text-gris">La réception sera confirmée par {t.dest}.</p>}
            {peutAnnuler && <form action={annulerTransfert} className="mt-2"><input type="hidden" name="id" value={t.t.id} /><button className="btn-discret w-full">Annuler et remettre en stock au départ</button></form>}
          </Carte>
        )}
      </div>
    </>
  );
}
