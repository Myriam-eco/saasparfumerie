import { NextResponse, type NextRequest } from "next/server";
import { decrypt } from "@/lib/session-edge";

// Vérification optimiste : redirige vers /connexion si aucune session valide.
// Les autorisations fines sont contrôlées dans chaque page et action serveur.
export async function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname;
  const publique = path.startsWith("/connexion") || path.startsWith("/api/webhooks/") || path.startsWith("/api/cron/") || path.startsWith("/fournisseur/") || path === "/api/sante";
  const session = await decrypt(req.cookies.get("gamalion_session")?.value);
  if (!publique && !session) return NextResponse.redirect(new URL("/connexion", req.nextUrl));
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|icon.svg|manifest.webmanifest|favicon.ico).*)"],
};
