"use server";

import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { z } from "@/lib/zod";
import { db, schema } from "@/db";
import { createSession, deleteSession } from "@/lib/session";

const Schema = z.object({
  email: z.email({ error: "Adresse e-mail invalide." }).trim().toLowerCase(),
  password: z.string().min(1, { error: "Mot de passe requis." }),
});

export type LoginState = { error?: string; email?: string } | undefined;

export async function login(_: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = Schema.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0].message, email: String(formData.get("email") ?? "") };
  const user = await db.query.users.findFirst({ where: eq(schema.users.email, parsed.data.email) });
  const ok = user && user.actif && (await bcrypt.compare(parsed.data.password, user.passwordHash));
  if (!ok) return { error: "Identifiants incorrects.", email: parsed.data.email };
  await createSession(user.id);
  await db.insert(schema.journal).values({ userId: user.id, action: "connexion" });
  redirect("/");
}

export async function logout() {
  await deleteSession();
  redirect("/connexion");
}
