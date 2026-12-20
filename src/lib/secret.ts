/**
 * Clé de signature des sessions. Refuse de démarrer en production avec un secret absent ou trop court :
 * sans cela, n'importe qui pourrait fabriquer un cookie de session valide.
 */
export function cleSession(): Uint8Array {
  const s = process.env.SESSION_SECRET ?? "";
  if (s.length < 32) {
    if (process.env.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build") {
      throw new Error("SESSION_SECRET doit contenir au moins 32 caractères aléatoires (voir docs/INSTALLATION.md).");
    }
    return new TextEncoder().encode(s.padEnd(32, "-dev-uniquement-"));
  }
  return new TextEncoder().encode(s);
}
