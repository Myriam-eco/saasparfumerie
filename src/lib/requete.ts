import "server-only";
import { headers } from "next/headers";

/** Adresse IP du client (derrière le proxy de l'hébergeur : premier élément de X-Forwarded-For). */
export async function ipClient(): Promise<string | null> {
  const h = await headers();
  const fwd = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return (fwd || h.get("x-real-ip") || null)?.slice(0, 64) ?? null;
}
