import { MODELE_CSV } from "@/lib/csv-caisse";
import { getCurrentUser } from "@/lib/session";

/** Modèle de fichier CSV attendu pour l'import des ventes de caisse. */
export async function GET() {
  if (!(await getCurrentUser())) return new Response("Non connecté", { status: 401 });
  return new Response("﻿" + MODELE_CSV + "\n", {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="modele-ventes-caisse.csv"' },
  });
}
