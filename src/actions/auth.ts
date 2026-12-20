"use server";

import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { and, eq, gte, sql } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db, schema } from "@/db";
import { createSession, deleteSession, getCurrentUser, requireUser } from "@/lib/session";
import { ipClient } from "@/lib/requete";
import { motDePasseTropSimple } from "@/lib/mots-de-passe";

const Schema = z.object({
  email: z.email({ error: "Adresse e-mail invalide." }).trim().toLowerCase(),
  password: z.string().min(1, { error: "Mot de passe requis." }).max(200),
});

export type LoginState = { error?: string; email?: string } | undefined;

/** Au-delà, la connexion est bloquée 15 minutes (par compte et par adresse IP). */
const MAX_ECHECS_COMPTE = 5;
const MAX_ECHECS_IP = 20;
const FENETRE_MS = 15 * 60 * 1000;

// Empreinte factice : le temps de réponse est le même que le compte existe ou non
const EMPREINTE_FACTICE = "$2b$10$l2w7R/JLPnw9jUp.t1dL8On6sq2Ib0E33oR8hZMzM.w/z2uLw4cF.";

async function echecsRecents(champ: "email" | "ip", valeur: string) {
  const depuis = new Date(Date.now() - FENETRE_MS);
  const filtre = champ === "email" ? sql`${schema.journal.details}->>'email' = ${valeur}` : eq(schema.journal.ip, valeur);
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.journal)
    .where(and(eq(schema.journal.action, "connexion_echec"), gte(schema.journal.date, depuis), filtre));
  return r?.n ?? 0;
}

export async function login(_: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = Schema.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0].message, email: String(formData.get("email") ?? "") };
  const { email, password } = parsed.data;
  const ip = await ipClient();
  if ((await echecsRecents("email", email)) >= MAX_ECHECS_COMPTE || (ip && (await echecsRecents("ip", ip)) >= MAX_ECHECS_IP)) {
    return { error: "Trop de tentatives de connexion. Réessayez dans 15 minutes ou demandez à un dirigeant de vérifier votre compte.", email };
  }
  const user = await db.query.users.findFirst({ where: eq(schema.users.email, email) });
  const correct = await bcrypt.compare(password, user?.passwordHash ?? EMPREINTE_FACTICE);
  if (!user || !user.actif || !correct) {
    await db.insert(schema.journal).values({ userId: user?.id ?? null, action: "connexion_echec", details: { email }, ip });
    return { error: "Identifiants incorrects.", email };
  }
  await createSession(user.id, user.versionSession);
  await db.update(schema.users).set({ derniereConnexion: new Date() }).where(eq(schema.users.id, user.id));
  await db.insert(schema.journal).values({ userId: user.id, action: "connexion", ip });
  redirect(user.doitChangerMdp ? "/mon-compte?premiere=1" : "/");
}

export async function logout() {
  const user = await getCurrentUser();
  if (user) await db.insert(schema.journal).values({ userId: user.id, action: "deconnexion" });
  await deleteSession();
  redirect("/connexion");
}

export type CompteState = { error?: string; ok?: string } | undefined;

const MotDePasse = z.object({
  actuel: z.string().min(1, { error: "Saisissez votre mot de passe actuel." }).max(200),
  nouveau: z.string().min(10, { error: "Le nouveau mot de passe doit contenir au moins 10 caractères." }).max(200),
  confirmation: z.string(),
}).refine((d) => d.nouveau === d.confirmation, { error: "Les deux saisies du nouveau mot de passe ne correspondent pas.", path: ["confirmation"] })
  .refine((d) => d.nouveau !== d.actuel, { error: "Choisissez un mot de passe différent de l'actuel.", path: ["nouveau"] });

/** Changement de son propre mot de passe : toutes les autres sessions sont déconnectées. */
export async function changerMotDePasse(_: CompteState, fd: FormData): Promise<CompteState> {
  const u = await requireUser();
  const p = MotDePasse.safeParse({ actuel: fd.get("actuel"), nouveau: fd.get("nouveau"), confirmation: fd.get("confirmation") });
  if (!p.success) return { error: p.error.issues[0].message };
  if (motDePasseTropSimple(p.data.nouveau, u.email)) return { error: "Mot de passe trop simple : évitez votre e-mail, « gamalion » ou une suite répétée." };
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, u.id));
  if (!(await bcrypt.compare(p.data.actuel, user.passwordHash))) return { error: "Mot de passe actuel incorrect." };
  const version = user.versionSession + 1;
  await db.update(schema.users).set({ passwordHash: await bcrypt.hash(p.data.nouveau, 10), doitChangerMdp: false, versionSession: version }).where(eq(schema.users.id, u.id));
  await db.insert(schema.journal).values({ userId: u.id, action: "mot_de_passe_change", ip: await ipClient() });
  await createSession(u.id, version);
  if (fd.get("premiere") === "1") redirect("/");
  return { ok: "Mot de passe changé. Vos autres appareils ont été déconnectés." };
}

/** Déconnecte tous les appareils (téléphone perdu, poste partagé…). */
export async function deconnecterPartout() {
  const u = await requireUser();
  await db.update(schema.users).set({ versionSession: sql`${schema.users.versionSession} + 1` }).where(eq(schema.users.id, u.id));
  await db.insert(schema.journal).values({ userId: u.id, action: "deconnexion_partout", ip: await ipClient() });
  await deleteSession();
  redirect("/connexion");
}
