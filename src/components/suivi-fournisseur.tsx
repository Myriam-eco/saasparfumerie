import { sql } from "drizzle-orm";
import { FileText, Mail, MessageSquare, Phone, Reply } from "lucide-react";
import { db } from "@/db";
import { TYPE_DOCUMENT, dateCourte, dateHeure, eur, taille } from "@/lib/format";
import { Carte, Pastille, Vide } from "@/components/ui";
import { FormAction } from "@/components/form-action";
import { ajouterEchange, basculerFacturePayee, deposerDocument } from "@/actions/echanges";

const ICONES = { email: Mail, portail: Reply, appel: Phone, note: MessageSquare } as const;
const STATUT = { envoye: null, recu: <Pastille ton="vert">Réponse du fournisseur</Pastille>, simule: <Pastille ton="ambre">Non envoyé (démo)</Pastille>, echec: <Pastille ton="rouge">Échec</Pastille> } as const;

/** Documents et historique des échanges d'un fournisseur, éventuellement limités à une commande. */
export async function SuiviFournisseur({ fournisseurId, commandeId, ecrire }: { fournisseurId: number; commandeId?: number; ecrire: boolean }) {
  const cmd = commandeId ?? null;
  const [documents, echanges] = await Promise.all([
    db.execute<{ id: number; type: string; nom: string; taille: number; montant_ht: number | null; echeance: string | null; payee: boolean; date: string; numero: string | null; commande_id: number | null }>(sql`
      select d.id, d.type, d.nom, d.taille, d.montant_ht, d.echeance, d.payee, d.date, c.numero, d.commande_id
      from documents_fournisseurs d left join commandes_achat c on c.id = d.commande_id
      where d.fournisseur_id = ${fournisseurId} and (${cmd}::int is null or d.commande_id = ${cmd})
      order by d.date desc limit 100`),
    db.execute<{ id: number; date: string; canal: keyof typeof ICONES; sens: string; objet: string; contenu: string | null; statut: keyof typeof STATUT; auteur: string | null; numero: string | null }>(sql`
      select e.id, e.date, e.canal, e.sens, e.objet, e.contenu, e.statut, u.nom auteur, c.numero
      from echanges_fournisseurs e left join users u on u.id = e.user_id left join commandes_achat c on c.id = e.commande_id
      where e.fournisseur_id = ${fournisseurId} and (${cmd}::int is null or e.commande_id = ${cmd})
      order by e.date desc limit 100`),
  ]);
  const aujourdhui = new Date().toISOString().slice(0, 10);

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Carte titre="Échanges" padding={false}>
        {ecrire && (
          <div className="border-b border-ivoire-2 p-5">
            <FormAction action={ajouterEchange} bouton="Enregistrer" className="space-y-3">
              <input type="hidden" name="fournisseurId" value={fournisseurId} />
              {cmd && <input type="hidden" name="commandeId" value={cmd} />}
              <div className="grid gap-2 sm:grid-cols-3">
                <select name="canal" aria-label="Type d'échange" className="champ">
                  <option value="appel">Appel ou rendez-vous</option>
                  <option value="note">Note interne</option>
                  <option value="email">E-mail au fournisseur</option>
                </select>
                <input name="objet" required placeholder="Objet : prix 2027, retard verrerie…" aria-label="Objet" className="champ sm:col-span-2" />
              </div>
              <textarea name="contenu" rows={2} placeholder="Ce qui a été dit ou décidé" aria-label="Contenu" className="champ" />
            </FormAction>
          </div>
        )}
        {echanges.length === 0 ? <Vide titre="Aucun échange" texte="E-mails envoyés, réponses du fournisseur, appels et notes s'afficheront ici." /> : (
          <ol className="divide-y divide-ivoire-2">
            {echanges.map((e) => {
              const Icone = ICONES[e.canal] ?? MessageSquare;
              return (
                <li key={e.id} className="flex gap-3 px-5 py-3">
                  <Icone size={16} className={`mt-1 shrink-0 ${e.sens === "entrant" ? "text-vert" : "text-gris"}`} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm"><span className="font-medium">{e.objet}</span> {STATUT[e.statut]}</p>
                    {e.contenu && <p className="mt-1 line-clamp-4 whitespace-pre-line text-sm text-gris">{e.contenu}</p>}
                    <p className="mt-1 text-xs text-gris-clair">{dateHeure(e.date)}{e.auteur ? ` · ${e.auteur}` : e.sens === "entrant" ? " · fournisseur" : ""}{!cmd && e.numero ? ` · ${e.numero}` : ""}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </Carte>
      <Carte titre="Documents" padding={false}>
        {ecrire && (
          <div className="border-b border-ivoire-2 p-5">
            <FormAction action={deposerDocument} bouton="Ajouter le document" className="space-y-3">
              <input type="hidden" name="fournisseurId" value={fournisseurId} />
              {cmd && <input type="hidden" name="commandeId" value={cmd} />}
              <div className="grid gap-2 sm:grid-cols-2">
                <select name="type" aria-label="Type de document" className="champ" defaultValue={cmd ? "bon_livraison" : "facture"}>
                  {Object.entries(TYPE_DOCUMENT).filter(([k]) => k !== "bon_commande").map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
                <input name="fichier" type="file" required accept=".pdf,image/*,.csv,.xlsx,.xls,.doc,.docx" aria-label="Fichier" className="champ" />
                <input name="montantHt" inputMode="decimal" placeholder="Montant HT € (factures, devis)" aria-label="Montant HT" className="champ" />
                <input name="echeance" type="date" aria-label="Échéance de paiement" title="Échéance de paiement" className="champ" />
              </div>
              <p className="text-xs text-gris">Une photo du bon de livraison prise au téléphone suffit.</p>
            </FormAction>
          </div>
        )}
        {documents.length === 0 ? <Vide titre="Aucun document" texte="Devis, bons de commande, bons de livraison et factures, rangés au même endroit." /> : (
          <ul className="divide-y divide-ivoire-2">
            {documents.map((d) => {
              const enRetard = d.type === "facture" && !d.payee && d.echeance && d.echeance < aujourdhui;
              return (
                <li key={d.id} className="flex items-start gap-3 px-5 py-3">
                  <FileText size={16} className="mt-1 shrink-0 text-or" />
                  <div className="min-w-0 flex-1">
                    <a href={`/api/documents/${d.id}`} target="_blank" rel="noreferrer" className="block truncate text-sm hover:text-or">{d.nom}</a>
                    <p className="text-xs text-gris">
                      {TYPE_DOCUMENT[d.type] ?? d.type} · {dateCourte(d.date)} · {taille(d.taille)}{!cmd && d.numero ? ` · ${d.numero}` : ""}
                      {d.montant_ht != null && ` · ${eur(d.montant_ht)} HT`}
                      {d.echeance && ` · échéance ${dateCourte(d.echeance)}`}
                    </p>
                  </div>
                  {d.type === "facture" && (
                    <form action={basculerFacturePayee}>
                      <input type="hidden" name="id" value={d.id} />
                      <button title="Changer le statut de paiement" className="cursor-pointer">
                        {d.payee ? <Pastille ton="vert">Payée</Pastille> : <Pastille ton={enRetard ? "rouge" : "ambre"}>{enRetard ? "En retard" : "À payer"}</Pastille>}
                      </button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Carte>
    </div>
  );
}
