import { MODELE_RELEVE } from "@/lib/sellout";
import { getCurrentUser } from "@/lib/session";

/** Modèle de relevé (ventes et stock restant) à envoyer aux revendeurs. */
export async function GET() {
  if (!(await getCurrentUser())) return new Response("Non connecté", { status: 401 });
  return new Response("\uFEFF" + MODELE_RELEVE + "\n", {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="modele-releve-revendeur.csv"' },
  });
}
