/**
 * Parcours de bout en bout sur une base fraîchement remplie (npm run db:seed) et une application lancée.
 * Usage : BASE_URL=http://localhost:3000 npm run test:e2e
 */
import { chromium } from "playwright-core";
import postgres from "postgres";
const sql = postgres(process.env.DATABASE_URL);
const B = process.env.BASE_URL ?? "http://localhost:3000";
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } });
const p = await ctx.newPage();
const errs = [];
p.on("pageerror", (e) => errs.push(e.message));
const login = async (email) => {
  await ctx.clearCookies();
  await p.goto(B + "/connexion");
  await p.fill("#email", email); await p.fill("#password", "Gamalion2026!");
  await p.click("button[type=submit]"); await p.waitForLoadState("networkidle");
};
const stock = async (sku, lieu) => (await sql`select coalesce(s.quantite,0) q from variantes v left join stocks s on s.variante_id=v.id and s.lieu_id=${lieu} where v.sku=${sku}`)[0].q;
let echecs = 0;
const ok = (c, m) => { if (!c) echecs++; console.log(c ? "OK  " : "ÉCHEC", m); };

await login("direction@gamalion.fr");
ok(p.url() === B + "/", "dirigeant arrive sur le tableau de bord");

// 1. Vente revendeur depuis l'atelier (lieu 2)
const avant = await stock("GAM-TOM-100", 2);
await p.goto(B + "/ventes/nouvelle");
const vid = (await sql`select id from variantes where sku='GAM-TOM-100'`)[0].id;
await p.selectOption("select >> nth=0", String(vid));
await p.fill("input[type=number] >> nth=0", "2");
await p.selectOption("#client", { index: 1 });
await p.click("text=Enregistrer la vente");
await p.waitForURL(/\/ventes\/\d+\?ok=1/);
ok(await p.isVisible("text=Vente enregistrée"), "vente revendeur enregistrée");
ok((await stock("GAM-TOM-100", 2)) === avant - 2, `stock atelier décrémenté (${avant} → ${await stock("GAM-TOM-100", 2)})`);
const venteUrl = p.url().split("?")[0];

// 2. Vente boutique d'un parfum : échantillons
const e2 = await stock("GAM-HDO-2", 1), f100 = await stock("GAM-HDO-100", 1);
await p.goto(B + "/ventes/nouvelle");
await p.click("button:has-text('Boutique')");
await p.selectOption("#lieu", "1");
const hdo = (await sql`select id from variantes where sku='GAM-HDO-100'`)[0].id;
await p.selectOption("select >> nth=0", String(hdo));
await p.click("text=Enregistrer la vente");
await p.waitForURL(/\/ventes\/\d+\?ok=1/);
ok((await stock("GAM-HDO-100", 1)) === f100 - 1 && (await stock("GAM-HDO-2", 1)) === e2 - 2, "vente boutique : flacon -1 et 2 échantillons sortis");

// 3. Stock insuffisant
await p.goto(B + "/ventes/nouvelle");
await p.selectOption("select >> nth=0", String(vid));
await p.fill("input[type=number] >> nth=0", "500");
await p.selectOption("#client", { index: 1 });
await p.click("text=Enregistrer la vente");
await p.waitForSelector("form [role=alert]");
ok((await p.textContent("form [role=alert]")).includes("Stock insuffisant"), "refus si stock insuffisant");

// 4. Annulation : retour en stock
const apresVente = await stock("GAM-TOM-100", 2);
await p.goto(venteUrl);
await p.fill("input[name=motif]", "Erreur de test");
await p.click("button:has-text('Annuler la vente')");
await p.waitForLoadState("networkidle");
ok((await stock("GAM-TOM-100", 2)) === apresVente + 2, "annulation : stock rendu");

// 5. Transfert reçu
const tb = await stock("GAM-TOM-100", 1);
await p.goto(B + "/transferts/1");
await p.click("text=Confirmer la réception");
await p.waitForLoadState("networkidle");
ok((await stock("GAM-TOM-100", 1)) === tb + 3, "réception du transfert : +3 en boutique");

// 6. Nouveau transfert
const sa = await stock("GAM-SUB-50", 2), sb = await stock("GAM-SUB-50", 1);
await p.goto(B + "/transferts/nouveau");
const sub = (await sql`select id from variantes where sku='GAM-SUB-50'`)[0].id;
await p.selectOption("select >> nth=0", String(sub));
await p.fill("input[type=number]", "2");
await p.click("text=Envoyer le transfert");
await p.waitForURL(/\/transferts\/\d+$/);
ok((await stock("GAM-SUB-50", 2)) === sa - 2 && (await stock("GAM-SUB-50", 1)) === sb, "transfert envoyé : sorti de l'atelier, pas encore en boutique");

// 7. Ajustement d'inventaire
await p.goto(B + "/stocks");
await p.selectOption("#varianteId", String(sub));
await p.selectOption("#lieuId", "1");
await p.fill("#valeur", "12");
await p.click("button:has-text('Enregistrer')");
await p.waitForSelector("[role=status]");
ok((await stock("GAM-SUB-50", 1)) === 12, "inventaire : quantité comptée appliquée");

// 8. Achat : création, envoi, réception partielle
await p.goto(B + "/achats/nouvelle");
await p.selectOption("#f", { index: 1 });
const nob = (await sql`select id from variantes where sku='GAM-NOB-100'`)[0].id;
await p.selectOption("select >> nth=0", `v${nob}`);
await p.fill("input[type=number] >> nth=0", "10");
await p.check("text=Déjà envoyée au fournisseur");
await p.click("text=Créer la commande");
await p.waitForURL(/\/achats\/\d+$/);
const n0 = await stock("GAM-NOB-100", 2);
const champ = p.locator("input[name^=recu_]");
await champ.fill("4");
await p.click("text=Enregistrer la réception");
await p.waitForSelector("form [role=status]");
ok((await stock("GAM-NOB-100", 2)) === n0 + 4, "réception partielle : +4 en stock");
ok(await p.isVisible("text=Reçue en partie"), "commande passée en « reçue en partie »");

// 8 bis. Fournisseurs sans papier : envoi du bon de commande, confirmation par le fournisseur, note d'appel
const brouillon = (await sql`select id from commandes_achat where statut = 'brouillon' order by id limit 1`)[0];
await p.goto(`${B}/achats/${brouillon.id}`);
const pdfBc = await ctx.request.get(`${B}/api/achats/${brouillon.id}/pdf`);
ok(pdfBc.ok() && pdfBc.headers()["content-type"] === "application/pdf", "bon de commande PDF généré");
await p.click("button:has-text('Envoyer le bon de commande')");
await p.waitForSelector("text=Relancer le fournisseur");
const bc = (await sql`select statut, jeton_fournisseur, envoyee_le from commandes_achat where id = ${brouillon.id}`)[0];
ok(bc.statut === "envoyee" && bc.jeton_fournisseur && bc.envoyee_le, "commande envoyée avec un lien fournisseur");
const fp = await (await b.newContext()).newPage();
await fp.goto(`${B}/fournisseur/${bc.jeton_fournisseur}`);
await fp.fill("#message", "Livraison confirmée");
await fp.click("text=Envoyer ma réponse");
await fp.waitForSelector("[role=status]");
ok((await sql`select confirmee_le from commandes_achat where id = ${brouillon.id}`)[0].confirmee_le !== null, "le fournisseur confirme sans compte via son lien");
const anonyme = await fp.request.get(`${B}/api/documents/1`, { maxRedirects: 0 });
ok(anonyme.status() !== 200, "documents fournisseurs inaccessibles sans connexion");
await p.reload();
await p.selectOption("select[name=canal]", "appel");
await p.fill("input[name=objet]", "Appel test e2e");
await p.click("form:has(select[name=canal]) button[type=submit]");
await p.waitForSelector("form:has(select[name=canal]) [role=status]");
ok((await sql`select count(*)::int n from echanges_fournisseurs where objet = 'Appel test e2e'`)[0].n === 1, "note d'appel ajoutée à l'historique fournisseur");

// 8 ter. Fabrication : ordre de fabrication, consommation des composants, lot
const jusAvant = (await sql`select s.quantite from stocks_composants s join composants c on c.id = s.composant_id where c.nom like 'Jus L''Heure Dorée%' and s.lieu_id = 2`)[0].quantite;
const hdoAtelier = await stock("GAM-HDO-100", 2);
await p.goto(B + "/production");
await p.selectOption("#varianteId", { label: "L'Heure Dorée · 100 ml" });
await p.fill("#quantite", "10");
await p.click("text=Fabriquer et créer le lot");
await p.waitForURL(/\/production\/lots\/\d+/);
const jusApres = (await sql`select s.quantite from stocks_composants s join composants c on c.id = s.composant_id where c.nom like 'Jus L''Heure Dorée%' and s.lieu_id = 2`)[0].quantite;
ok(jusApres === jusAvant - 1020 && (await stock("GAM-HDO-100", 2)) === hdoAtelier + 10, "fabrication : 1 020 ml de jus consommés, 10 flacons entrés en stock");
await p.goto(B + "/production");
await p.selectOption("#varianteId", { label: "L'Heure Dorée · 100 ml" });
await p.fill("#quantite", "99999");
ok(await p.isVisible("text=Stock insuffisant"), "fabrication bloquée si les composants manquent");

// 8 quater. Dépôt-vente et facture revendeur
await p.goto(B + "/depots/releve");
await p.locator("input[type=number]").first().fill("1");
await p.click("text=Créer la facture du relevé");
await p.waitForURL(/\/ventes\/\d+\?ok=1/);
const idReleve = p.url().match(/ventes\/(\d+)/)[1];
const fac = (await sql`select numero_facture, statut, canal from ventes where id = ${idReleve}`)[0];
ok(fac.numero_facture?.startsWith("F-") && fac.statut === "a_payer" && fac.canal === "revendeur", "relevé de dépôt facturé au revendeur");
const facPdf = await ctx.request.get(`${B}/api/ventes/${idReleve}/facture`);
ok(facPdf.ok() && facPdf.headers()["content-type"] === "application/pdf", "facture PDF générée");

// 8 quinquies. Import CSV de la caisse (idempotent) et clôture
const j = new Date().toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" });
const csv = `date;ticket;sku;quantite;prix_ttc;paiement\n${j} 15:00;E2E-1;GAM-SPR-01;1;9,90;Espèces\n${j} 15:05;E2E-2;GAM-SPR-02;1;9,90;Carte bancaire\n`;
for (let i = 0; i < 2; i++) {
  await p.goto(B + "/connexions");
  await p.setInputFiles("#fichier", { name: "caisse.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await p.click("button:has-text('Importer les ventes')");
  await p.waitForSelector("form [role=status], form [role=alert]");
}
ok((await sql`select count(*)::int n from ventes where ref_externe like 'caisse:%:E2E-%'`)[0].n === 2, "import caisse : 2 tickets, aucun doublon au second import");
await p.goto(B + "/caisse");
if (await p.isVisible("#especesComptees")) {
  await p.fill("#especesComptees", "200");
  await p.click("button:has-text('Clôturer la caisse')");
  await p.waitForSelector("text=Journée clôturée");
}
ok((await sql`select count(*)::int n from clotures`)[0].n >= 1, "clôture de caisse enregistrée");

// 8 sexies. Exports comptables
const fec = await ctx.request.get(`${B}/api/exports/fec?societe=1`);
ok(fec.ok() && (await fec.text()).startsWith("JournalCode\tJournalLib"), "export FEC");

// 9. Rôle conseiller
await login("conseil@gamalion.fr");
ok(p.url().endsWith("/ventes"), "conseiller redirigé vers les ventes");
await p.goto(B + "/catalogue");
ok(!(await p.isVisible("th:has-text('Marge')")), "conseiller ne voit pas les marges");
await p.goto(B + "/achats");
ok(p.url().includes("refus=1") || p.url().endsWith("/ventes"), "conseiller sans accès aux achats");
const lieuxVus = await p.goto(B + "/ventes").then(() => p.locator("td.hidden.md\\:table-cell").allTextContents());
ok(lieuxVus.every((t) => t === "Boutique Montreuil"), "conseiller ne voit que les ventes de sa boutique");

// 10. Comptable
await login("compta@gamalion.fr");
await p.goto(B + "/stocks");
ok(p.url().includes("refus=1"), "comptable sans accès aux stocks");
await p.goto(B + "/finance");
ok(p.url().endsWith("/finance"), "comptable accède à la finance");

if (errs.length) { echecs++; console.log("Erreurs JavaScript :", errs); }
await b.close(); await sql.end();
process.exit(echecs ? 1 : 0);
