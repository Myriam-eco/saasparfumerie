import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Role } from "./permissions";

const key = new TextEncoder().encode(process.env.SESSION_SECRET);
const COOKIE = "gamalion_session";
const DUREE_MS = 7 * 24 * 60 * 60 * 1000;

type Payload = { userId: number; expiresAt: string };

export async function createSession(userId: number) {
  const expiresAt = new Date(Date.now() + DUREE_MS);
  const token = await new SignJWT({ userId, expiresAt: expiresAt.toISOString() })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(key);
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    expires: expiresAt,
    sameSite: "lax",
    path: "/",
  });
}

export async function deleteSession() {
  (await cookies()).delete(COOKIE);
}

export async function decryptFull(token?: string): Promise<Payload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key, { algorithms: ["HS256"] });
    return payload as unknown as Payload;
  } catch {
    return null;
  }
}

export type CurrentUser = {
  id: number;
  nom: string;
  email: string;
  role: Role;
  lieuIds: number[];
};

/** Utilisateur connecté (ou null). Mis en cache pour la durée d'une requête. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  const payload = await decryptFull(token);
  if (!payload) return null;
  const user = await db.query.users.findFirst({ where: eq(schema.users.id, payload.userId) });
  if (!user || !user.actif) return null;
  const liens = await db.select().from(schema.userLieux).where(eq(schema.userLieux.userId, user.id));
  return { id: user.id, nom: user.nom, email: user.email, role: user.role, lieuIds: liens.map((l) => l.lieuId) };
});

/** Exige une session ; redirige vers la connexion sinon. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/connexion");
  return user;
}
