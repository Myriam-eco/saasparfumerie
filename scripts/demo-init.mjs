// Démo en ligne : remplit la base avec les données de démonstration si elle est vide.
import postgres from "postgres";
import { execSync } from "node:child_process";

const sql = postgres(process.env.DATABASE_URL, { max: 1 });
const [{ n }] = await sql`select count(*)::int as n from users`;
await sql.end();
if (n === 0) {
  console.log("Base vide : chargement des données de démonstration…");
  execSync("npx tsx scripts/seed.ts", { stdio: "inherit" });
} else {
  console.log("Données déjà présentes.");
}
