// Démo en ligne : remplit la base avec les données de démonstration si elle est vide,
// ou si elle date d'avant le module hôtels, partenaires et salons (démo uniquement : DEMO=1).
import postgres from "postgres";
import { execSync } from "node:child_process";

const sql = postgres(process.env.DATABASE_URL, { max: 1 });
const [{ n }] = await sql`select count(*)::int as n from users`;
const [{ e }] = await sql`select count(*)::int as e from evenements`;
await sql.end();
if (n === 0 || (process.env.DEMO === "1" && e === 0)) {
  console.log("Chargement des données de démonstration…");
  execSync("npx tsx scripts/seed.ts", { stdio: "inherit" });
} else {
  console.log("Données déjà présentes.");
}
