// ATTENTION : en production réelle, ne PAS définir DEMO=1.
// Au démarrage en ligne : prépare une base vide prête à l'emploi (comptes d'accès, lieux, catalogue du site,
// sans aucune donnée chiffrée). Si la démo contient encore les anciennes données d'exemple (DEMO=1),
// elle est remise à zéro une seule fois ; ensuite, les données saisies sont toujours conservées.
// Pour recharger la démonstration complète, lancer « npm run db:seed » à la main.
import postgres from "postgres";
import { execSync } from "node:child_process";

const sql = postgres(process.env.DATABASE_URL, { max: 1 });
const [{ n }] = await sql`select count(*)::int as n from users`;
const [mode] = await sql`select valeur #>> '{}' as v from reglages where cle = 'donnees.mode'`;
await sql.end();
if (n === 0 && process.env.DEMO !== "1") {
  // Installation réelle : un seul compte dirigeant, mot de passe provisoire affiché une fois dans les journaux
  console.log("Première installation : préparation d'une base vierge…");
  execSync("npx tsx scripts/seed.ts --vierge --production", { stdio: "inherit" });
} else if (n === 0 || (process.env.DEMO === "1" && mode?.v !== "vierge")) {
  // Démonstration (DEMO=1) uniquement : comptes de démonstration au mot de passe connu
  console.log("Préparation d'une base de démonstration à zéro…");
  execSync("npx tsx scripts/seed.ts --vierge", { stdio: "inherit" });
} else {
  console.log("Données déjà présentes : conservées.");
}
