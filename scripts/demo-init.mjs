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
if (n === 0 || (process.env.DEMO === "1" && mode?.v !== "vierge")) {
  console.log("Préparation d'une base à zéro…");
  execSync("npx tsx scripts/seed.ts --vierge", { stdio: "inherit" });
} else {
  console.log("Données déjà présentes : conservées.");
}
