import Link from "next/link";
import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { ArrowLeft, Plus } from "lucide-react";
import { db, schema } from "@/db";
import { requirePermission } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { dateCourte, eur } from "@/lib/format";
import { Carte, PageHeader, Pastille } from "@/components/ui";
import { FormAction } from "@/components/form-action";
import { ChampsFournisseur } from "@/components/champs-fournisseur";
import { modifierFournisseur } from "@/actions/achats";
import { STATUT_COMMANDE } from "@/lib/statuts";
import { SuiviFournisseur } from "@/components/suivi-fournisseur";

export default async function FournisseurPage({ params }: PageProps<"/fournisseurs/[id]">) {
  const user = await requirePermission("fournisseurs");
  const { id } = await params;
  const f = await db.query.fournisseurs.findFirst({ where: eq(schema.fournisseurs.id, Number(id)) });
  if (!f) notFound();
  const commandes = await db.select().from(schema.commandesAchat).where(eq(schema.commandesAchat.fournisseurId, f.id)).orderBy(desc(schema.commandesAchat.date));
  const ecrire = user.role !== "comptable";
  return (
    <>
      <Link href="/fournisseurs" className="btn-discret -ml-3 mb-4"><ArrowLeft size={16} /> Fournisseurs</Link>
      <PageHeader
        surtitre={f.categorie}
        titre={f.nom}
        description={[f.ville, f.conditionsPaiement].filter(Boolean).join(" · ")}
        actions={can(user.role, "achats") && ecrire && <Link href={`/achats/nouvelle?fournisseur=${f.id}`} className="btn-primaire"><Plus size={16} /> Commander</Link>}
      />
      <div className="grid gap-6 xl:grid-cols-5">
        <Carte titre="Fiche" className="xl:col-span-3">
          {ecrire ? (
            <FormAction action={modifierFournisseur} bouton="Enregistrer">
              <input type="hidden" name="id" value={f.id} />
              <ChampsFournisseur f={f} />
              <label className="mt-4 flex items-center gap-2 text-sm text-gris"><input type="checkbox" name="actif" defaultChecked={f.actif} className="accent-or" /> Fournisseur actif</label>
            </FormAction>
          ) : <fieldset disabled><ChampsFournisseur f={f} /></fieldset>}
        </Carte>
        <Carte titre="Commandes" className="xl:col-span-2" padding={false}>
          {commandes.length === 0 ? <p className="p-5 text-sm text-gris">Aucune commande pour l&apos;instant.</p> : (
            <table className="tableau">
              <tbody>
                {commandes.map((c) => (
                  <tr key={c.id}>
                    <td><Link href={`/achats/${c.id}`} className="hover:text-or">{c.numero}</Link><p className="text-xs text-gris">{dateCourte(c.date)}</p></td>
                    <td>
                      <Pastille ton={STATUT_COMMANDE[c.statut].ton}>{STATUT_COMMANDE[c.statut].label}</Pastille>
                      {c.confirmeeLe && c.statut !== "recue" && <p className="mt-1 text-xs text-vert">Confirmée{c.dateConfirmee ? ` pour le ${dateCourte(c.dateConfirmee)}` : ""}</p>}
                    </td>
                    <td className="text-right">{eur(c.totalHt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Carte>
      </div>
      <div className="mt-6">
        <SuiviFournisseur fournisseurId={f.id} ecrire={ecrire} />
      </div>
    </>
  );
}
