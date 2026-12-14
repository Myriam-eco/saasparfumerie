import "server-only";
import nodemailer from "nodemailer";

export type ResultatEmail = { statut: "envoye" | "simule" | "echec"; erreur?: string };

/**
 * Envoi d'e-mails par SMTP. Configuration :
 *   SMTP_URL   ex. smtps://utilisateur:motdepasse@smtp.fournisseur.fr:465
 *   MAIL_FROM  ex. "Maison Gamalion <commandes@maisongamalion.fr>"
 *   MAIL_REPLY_TO (facultatif) : adresse qui reçoit les réponses des fournisseurs
 * Sans SMTP_URL (démo), l'envoi est simulé : l'échange est tout de même enregistré dans l'historique.
 */
export const emailConfigure = () => Boolean(process.env.SMTP_URL);

export async function envoyerEmail(m: {
  a: string;
  objet: string;
  texte: string;
  pieces?: { nom: string; contenu: Buffer | Uint8Array; type: string }[];
}): Promise<ResultatEmail> {
  if (!process.env.SMTP_URL) return { statut: "simule" };
  try {
    const transport = nodemailer.createTransport(process.env.SMTP_URL);
    await transport.sendMail({
      from: process.env.MAIL_FROM ?? "Maison Gamalion <no-reply@maisongamalion.fr>",
      replyTo: process.env.MAIL_REPLY_TO || undefined,
      to: m.a,
      subject: m.objet,
      text: m.texte,
      attachments: m.pieces?.map((p) => ({ filename: p.nom, content: Buffer.from(p.contenu), contentType: p.type })),
    });
    return { statut: "envoye" };
  } catch (e) {
    return { statut: "echec", erreur: e instanceof Error ? e.message : "Erreur SMTP" };
  }
}
