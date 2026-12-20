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
const annulee = (await sql`select numero_facture, numero_avoir, annulee_le from ventes where id = ${Number(venteUrl.split("/").pop().split("?")[0])}`)[0];
ok(annulee.numero_facture && annulee.numero_avoir?.match(/^F\d+AV-\d{4}-\d{5}$/) && annulee.annulee_le, "annulation d'une vente facturée : la facture reste, un avoir est émis");
const avoirPdf = await p.request.get(venteUrl.split("?")[0].replace("/ventes/", "/api/ventes/") + "/facture?avoir=1");
ok(avoirPdf.status() === 200 && avoirPdf.headers()["content-type"] === "application/pdf", "avoir téléchargeable en PDF");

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
ok(fac.numero_facture?.match(/^F\d+-\d{4}-\d{5}$/) && fac.statut === "a_payer" && fac.canal === "revendeur", "relevé de dépôt facturé au revendeur");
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

// 8 septies. Hôtels : devis, acceptation en commande, réassort
const marais = (await sql`select id from clients where nom like 'Hôtel particulier Le Marais%'`)[0].id;
const recAv = await stock("GAM-REC-1-120", 2);
await p.goto(`${B}/hotels/devis/nouveau?client=${marais}`);
const rec = (await sql`select id from variantes where sku='GAM-REC-1-120'`)[0].id;
await p.selectOption("select[aria-label=Article]", String(rec));
await p.fill("input[aria-label=Quantité]", "2");
await p.fill("#objet", "Recharges test");
await p.click("button:has-text('Créer le devis')");
await p.waitForURL(/\/hotels\/devis\/\d+$/);
const idDevis = p.url().match(/devis\/(\d+)/)[1];
ok((await sql`select total_ht from devis where id = ${idDevis}`)[0].total_ht === 2 * Math.round(3990 / 2.4), "devis créé au tarif professionnel HT");
await p.click("button:has-text('Envoyer le devis')");
await p.waitForSelector("form [role=status]");
ok((await sql`select statut from devis where id = ${idDevis}`)[0].statut === "envoye", "devis envoyé (e-mail simulé sans messagerie)");
const devisPdf = await ctx.request.get(`${B}/api/devis/${idDevis}/pdf`);
ok(devisPdf.ok() && devisPdf.headers()["content-type"] === "application/pdf", "devis PDF généré");
await p.click("button:has-text('Transformer en commande')");
await p.waitForURL(/\/ventes\/\d+\?ok=1/);
const cmd = (await sql`select v.canal, v.statut, v.numero_facture, v.total_ht from ventes v join devis d on d.vente_id = v.id where d.id = ${idDevis}`)[0];
ok(cmd?.canal === "hotel" && cmd.statut === "a_payer" && cmd.numero_facture?.match(/^F\d+-\d{4}-\d{5}$/), "devis accepté : commande hôtel facturée");
ok((await stock("GAM-REC-1-120", 2)) === recAv - 2, "stock de l'atelier sorti pour la commande hôtel");
const reas = (await sql`select id, prochaine_date::text d from reassorts where actif order by prochaine_date limit 1`)[0];
await p.goto(B + "/hotels?onglet=reassorts");
await p.locator("button:has-text('Générer la commande')").first().click();
await p.waitForSelector("form [role=status], form [role=alert]");
ok((await sql`select prochaine_date::text d from reassorts where id = ${reas.id}`)[0].d > reas.d, "réassort généré et prochain envoi reprogrammé");

// 8 octies. Relevés des revendeurs sans connexion : Excel et CSV avec facturation du dépôt
const { deflateRawSync, crc32 } = await import("node:zlib");
const zip = (fichiers) => {
  const locaux = [], centraux = []; let pos = 0;
  for (const [nom, texte] of Object.entries(fichiers)) {
    const brut = Buffer.from(texte), comp = deflateRawSync(brut), n = Buffer.from(nom), crc = crc32(brut);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt32LE(crc, 14); h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(brut.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(8, 10); c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(brut.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(pos, 42);
    locaux.push(h, n, comp); centraux.push(c, n); pos += 30 + n.length + comp.length;
  }
  const cd = Buffer.concat(centraux), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(centraux.length / 2, 8); e.writeUInt16LE(centraux.length / 2, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(pos, 16);
  return Buffer.concat([...locaux, cd, e]);
};
const xlsx = zip({
  "xl/workbook.xml": '<workbook xmlns:r="r"><sheets><sheet name="Relevé" sheetId="1" r:id="rId1"/></sheets></workbook>',
  "xl/_rels/workbook.xml.rels": '<Relationships><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
  "xl/sharedStrings.xml": "<sst><si><t>Référence</t></si><si><t>Vendus</t></si><si><t>Stock restant</t></si><si><t>GAM-PAL-100</t></si><si><t>INCONNU-1</t></si></sst>",
  "xl/worksheets/sheet1.xml": '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row><row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2"><v>4</v></c><c r="C2"><v>2</v></c></row><row r="3"><c r="A3" t="s"><v>4</v></c><c r="B3"><v>1</v></c></row></sheetData></worksheet>',
});
const niche = (await sql`select id from clients where nom like 'Parfumerie de niche%'`)[0].id;
await p.goto(B + "/connexions");
await p.selectOption("#clientIdReleve", String(niche));
await p.setInputFiles("#fichierReleve", { name: "releve.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: xlsx });
await p.click("button:has-text('Importer le relevé')");
await p.waitForSelector("form [role=status], form [role=alert]");
ok((await sql`select s.quantite_vendue q, s.stock_restant r from sellout_revendeurs s join variantes v on v.id = s.variante_id where s.client_id = ${niche} and v.sku = 'GAM-PAL-100'`)[0]?.q === 4, "relevé Excel du revendeur importé (référence inconnue signalée)");
ok(await p.isVisible("text=INCONNU-1"), "référence inconnue du relevé signalée");
const concept = (await sql`select id from clients where nom like 'Concept-store partenaire%'`)[0].id;
const enDepot = (await sql`select v.sku, s.quantite from stocks s join variantes v on v.id = s.variante_id where s.lieu_id = 4 and s.quantite > 0 and v.prix_revendeur_ht is not null order by v.sku limit 1`)[0];
const nbDepot = (await sql`select count(*)::int n from ventes where source = 'depot'`)[0].n;
await p.goto(B + "/connexions");
await p.selectOption("#clientIdReleve", String(concept));
await p.setInputFiles("#fichierReleve", { name: "releve.csv", mimeType: "text/csv", buffer: Buffer.from(`sku;vendus;stock_restant\n${enDepot.sku};1;${enDepot.quantite - 1}\n`) });
await p.click("button:has-text('Importer le relevé')");
await p.waitForSelector("form [role=status], form [role=alert]");
ok((await sql`select count(*)::int n from ventes where source = 'depot'`)[0].n === nbDepot + 1 && (await stock(enDepot.sku, 4)) === enDepot.quantite - 1, "relevé CSV d'un dépôt-vente : facturé et sorti du stock du dépôt");

// 8 nonies. Salons, partenaires et pilotage
await p.goto(B + "/evenements/1");
await p.fill("#nomC", "Hôtel test salon");
await p.selectOption("#typeC", "hotel");
await p.fill("#emailC", "test@hotel-salon.fr");
await p.click("button:has-text('Ajouter')");
await p.waitForSelector("form [role=status], form [role=alert]");
const contact = (await sql`select id, evenement_id, pipeline_statut from clients where nom = 'Hôtel test salon'`)[0];
ok(contact?.evenement_id === 1 && contact.pipeline_statut === "contacte", "contact pris sur un salon ajouté au suivi des partenaires");
await p.goto(`${B}/partenaires/${contact.id}`);
await p.fill("#note", "Rendez-vous de présentation");
await p.fill("#prochaineAction", "Envoyer des échantillons");
await p.fill("#dateProchaineAction", "2030-01-15");
await p.click("button:has-text(\"Enregistrer l'échange\")");
await p.waitForSelector("form [role=status], form [role=alert]");
ok((await sql`select count(*)::int n from activites_partenaires where client_id = ${contact.id} and date_prochaine_action = '2030-01-15'`)[0].n === 1, "échange et prochaine action enregistrés");
await p.goto(B + "/pilotage?pilote=1");
ok(await p.isVisible("text=Rotation du stock") && (await p.locator("tbody tr:has-text('suivi')").count()) === 10, "pilotage : 10 références en suivi rapproché");
const exp = await ctx.request.get(`${B}/api/exports/pilotage?jours=30`);
ok(exp.ok() && (await exp.text()).includes("Stock propre"), "export CSV du pilotage");
await p.goto(B + "/pilotage/fiabilite");
ok(await p.isVisible("text=Score de fiabilité") && await p.isVisible("text=Règles de mise à jour"), "écran de fiabilité des données");
await p.goto(B + "/pilotage/synthese");
ok(await p.isVisible("text=Par canal"), "synthèse du mois");
await p.goto(B + "/");
ok(await p.isVisible("text=À traiter"), "alertes automatiques sur le tableau de bord");
const cron = await ctx.request.get(`${B}/api/cron/synthese`);
ok(cron.status() === 401, "synthèse automatique protégée par CRON_SECRET");

// 8 decies. Accueil, recherche et saisie rapide
await p.goto(B + "/");
ok(await p.isVisible("nav[aria-label='Actions rapides']") && await p.isVisible("text=À lancer") && await p.isVisible("text=En attente") && await p.isVisible("text=Derniers mouvements de stock"), "accueil : raccourcis, à lancer, en attente, derniers mouvements");
await p.keyboard.press("Control+k");
await p.fill("dialog input[aria-label=Rechercher]", "Tombouctou");
await p.waitForSelector("dialog [role=option]:has-text('Tombouctou')", { timeout: 15000 }).catch(() => null);
ok(await p.isVisible("dialog [role=option]:has-text('Tombouctou')"), "recherche globale (Ctrl+K) trouve un article");
await p.keyboard.press("Escape");

const avantScan = await stock("GAM-TOM-100", 2);
await p.goto(B + "/ventes/nouvelle");
const scan = p.locator("input[aria-label='Scanner un code-barres ou un SKU']");
await scan.fill("GAM-TOM-100"); await scan.press("Enter");
await scan.fill("gam-tom-100"); await scan.press("Enter");
ok((await p.locator("input[type=number] >> nth=0").inputValue()) === "2", "vente : deux scans du même article = une ligne de 2");
await p.selectOption("#client", { index: 1 });
await p.click("text=Enregistrer la vente");
await p.waitForURL(/\/ventes\/\d+\?ok=1/);
ok((await stock("GAM-TOM-100", 2)) === avantScan - 2, "vente scannée : stock décrémenté");

// Inventaire en lot : seuls les articles comptés bougent, en une fois
const tomB = await stock("GAM-TOM-100", 1);
const nobB = await stock("GAM-NOB-100", 1);
await p.goto(B + "/stocks/inventaire?lieu=1");
await p.fill("input[aria-label='Compté GAM-SUB-50']", "7");
const scanInv = p.locator("input[aria-label='Scanner un article']");
for (let i = 0; i < 3; i++) { await scanInv.fill("GAM-NOB-100"); await scanInv.press("Enter"); }
await p.click("button:has-text(\"Valider l'inventaire\")");
await p.waitForSelector("form [role=status], form [role=alert]");
ok((await stock("GAM-SUB-50", 1)) === 7 && (await stock("GAM-NOB-100", 1)) === 3 && (await stock("GAM-TOM-100", 1)) === tomB, `inventaire en lot : comptés appliqués, le reste inchangé (NOB ${nobB} → 3)`);

// 8 undecies. Approvisionnement : bons préparés automatiquement, sans doublon
await p.goto(B + "/approvisionnement");
ok(await p.isVisible("text=À fabriquer"), "propositions de fabrication");
const brouillons0 = (await sql`select count(*)::int n from commandes_achat where statut = 'brouillon'`)[0].n;
await p.click("button:has-text('Préparer ce bon') >> nth=0");
await p.waitForURL(/\/achats\/\d+$/);
const idBon = Number(p.url().match(/achats\/(\d+)/)[1]);
ok((await sql`select count(*)::int n from commandes_achat where statut = 'brouillon'`)[0].n === brouillons0 + 1, "bon de commande préparé en brouillon");
await p.goto(B + "/approvisionnement");
if (await p.isVisible("button:has-text('Préparer les')")) { await p.click("button:has-text('Préparer les')"); await p.waitForLoadState("networkidle"); }
const doublons = await sql`select coalesce(l.variante_id, -l.composant_id) k from commande_achat_lignes l join commandes_achat c on c.id = l.commande_id where c.statut = 'brouillon' group by 1 having count(*) > 1`;
ok(doublons.length === 0, "aucun article proposé deux fois (les brouillons comptent comme « en commande »)");

// Réception d'un produit revendu : coût moyen pondéré, puis stock
const ligneBon = (await sql`select l.id, l.variante_id, l.quantite, l.prix_unitaire_ht, v.cout_revient, v.provenance from commande_achat_lignes l join variantes v on v.id = l.variante_id where l.commande_id = ${idBon} and v.provenance = 'negoce' limit 1`)[0];
if (ligneBon) {
  const totAvant = Math.max(0, (await sql`select coalesce(sum(quantite),0)::int t from stocks where variante_id = ${ligneBon.variante_id}`)[0].t);
  const atelierAvant = (await sql`select coalesce(sum(quantite),0)::int t from stocks where variante_id = ${ligneBon.variante_id} and lieu_id = 2`)[0].t;
  await sql`update commande_achat_lignes set prix_unitaire_ht = ${ligneBon.prix_unitaire_ht + 300} where id = ${ligneBon.id}`;
  await p.goto(`${B}/achats/${idBon}`);
  await p.click("text=marquer comme envoyée");
  await p.waitForLoadState("networkidle");
  await p.fill(`input[name=recu_${ligneBon.id}]`, String(ligneBon.quantite));
  await p.click("text=Enregistrer la réception");
  await p.waitForSelector("form [role=status]");
  const attendu = Math.round((totAvant * ligneBon.cout_revient + ligneBon.quantite * (ligneBon.prix_unitaire_ht + 300)) / (totAvant + ligneBon.quantite));
  const apres = (await sql`select cout_revient from variantes where id = ${ligneBon.variante_id}`)[0].cout_revient;
  ok(apres === attendu, `réception : coût de revient recalculé au coût moyen pondéré (${ligneBon.cout_revient} → ${apres})`);
  ok((await sql`select coalesce(sum(quantite),0)::int t from stocks where variante_id = ${ligneBon.variante_id} and lieu_id = 2`)[0].t === atelierAvant + ligneBon.quantite, "réception : stock de l'atelier augmenté");
} else ok(false, "le bon préparé contient un produit revendu");

// 8 duodecies. Tâches automatiques (même code que le cron quotidien)
const auto = (await sql`update reassorts set prochaine_date = current_date where automatique and actif returning id, client_id, frequence_jours`)[0];
const ventesAuto0 = (await sql`select count(*)::int n from ventes where client_id = ${auto.client_id}`)[0].n;
await sql`update devis set statut = 'envoye', date = now() - interval '90 days', validite_jours = 30 where id = (select min(id) from devis where statut <> 'accepte')`;
await p.goto(B + "/parametres?onglet=automatismes");
await p.click("button:has-text('Lancer maintenant')");
await p.waitForSelector("form [role=status], form [role=alert]");
ok((await sql`select count(*)::int n from ventes where client_id = ${auto.client_id}`)[0].n === ventesAuto0 + 1 && (await sql`select (prochaine_date = current_date + frequence_jours) ok from reassorts where id = ${auto.id}`)[0].ok, "réassort automatique commandé et reprogrammé");
ok((await sql`select count(*)::int n from devis where statut = 'envoye' and date + make_interval(days => validite_jours) < now()`)[0].n === 0, "devis échus passés en « expiré »");
await p.click("button:has-text('Lancer maintenant')");
await p.waitForTimeout(1500);
ok((await sql`select count(*)::int n from ventes where client_id = ${auto.client_id}`)[0].n === ventesAuto0 + 1, "relancer les tâches ne crée pas de doublon");
const quotidien = await ctx.request.get(`${B}/api/cron/quotidien`);
ok(quotidien.status() === 401, "tâches quotidiennes protégées par CRON_SECRET");

// Relevé revendeur avec colonnes non standard : aperçu puis correspondance
const enDepot2 = (await sql`select v.sku, s.quantite from stocks s join variantes v on v.id = s.variante_id where s.lieu_id = 4 and s.quantite > 1 limit 1`)[0];
const nbDepot2 = (await sql`select count(*)::int n from ventes where source = 'depot'`)[0].n;
await p.goto(B + "/connexions");
await p.selectOption("#clientIdReleve", String(concept));
await p.setInputFiles("#fichierReleve", { name: "export-revendeur.csv", mimeType: "text/csv", buffer: Buffer.from(`Article;Libellé;Qté sortie;Reste\n${enDepot2.sku};Parfum;1;${enDepot2.quantite - 1}\n`) });
await p.click("button:has-text('Aperçu')");
await p.waitForSelector("text=reconnu", { timeout: 20000 }).catch(() => null);
ok(await p.isVisible("text=reconnu"), "aperçu du relevé avant import");
await p.selectOption("#col-sku", "0");
await p.selectOption("#col-vendus", "2");
await p.click("button:has-text('Importer le relevé')");
await p.waitForSelector("form [role=status], form [role=alert]");
ok((await sql`select count(*)::int n from ventes where source = 'depot'`)[0].n === nbDepot2 + 1 && (await stock(enDepot2.sku, 4)) === enDepot2.quantite - 1, "relevé aux colonnes libres importé : facturé et sorti du dépôt");

// Invariant : chaque stock est égal à la somme de ses mouvements, après tout le parcours
const ecarts = await sql`select s.variante_id from stocks s where s.quantite <> coalesce((select sum(m.quantite) from mouvements m where m.variante_id = s.variante_id and m.lieu_id = s.lieu_id), 0)`;
ok(ecarts.length === 0, `stocks = somme des mouvements partout (${ecarts.length} écart)`);
await p.goto(B + "/pilotage/fiabilite");
ok(!(await p.isVisible("text=Stock différent de l'historique")), "fiabilité : aucun écart stock / mouvements");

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
await p.goto(B + "/pilotage");
ok(p.url().endsWith("/pilotage"), "comptable accède au pilotage");
await p.goto(B + "/hotels");
ok(p.url().includes("refus=1"), "comptable sans accès aux devis hôtels");

// 10 bis. Sécurité, droits par point de vente, RGPD, imports robustes
{
  const r = await p.request.get(B + "/connexion");
  const h = r.headers();
  ok(h["x-frame-options"] === "DENY" && h["x-content-type-options"] === "nosniff" && /frame-ancestors 'none'/.test(h["content-security-policy"] ?? "") && !h["x-powered-by"], "en-têtes de sécurité présents");
  ok((await p.request.get(B + "/api/sante")).status() === 200, "sonde /api/sante : application et base disponibles");
  ok((await p.request.get(B + "/api/cron/quotidien")).status() === 401, "tâches automatiques refusées sans secret");
  ok((await p.request.post(B + "/api/webhooks/shopify", { data: "{}", headers: { "x-shopify-hmac-sha256": "faux", "x-shopify-topic": "orders/create" } })).status() === 401, "webhook Shopify refusé sans signature valide");
  ok((await p.request.get(B + "/fournisseur/" + "x".repeat(32))).status() === 404, "lien fournisseur inventé : introuvable");

  // Responsable de Montreuil : pas accès aux factures d'un autre lieu (vente de l'atelier)
  await login("montreuil@gamalion.fr");
  const venteAtelier = (await sql`select id from ventes where lieu_id = 2 and numero_facture is not null limit 1`)[0];
  ok((await p.request.get(`${B}/api/ventes/${venteAtelier.id}/facture`)).status() === 404, "responsable : facture d'un autre lieu inaccessible");
  await p.goto(`${B}/ventes/${venteAtelier.id}`);
  ok(await p.isVisible("text=Page introuvable"), "responsable : vente d'un autre lieu introuvable");

  // Conseiller : un prix baissé à la main de plus de 10 % est refusé, comme une remise
  await login("conseil@gamalion.fr");
  const art = (await sql`select v.id, v.prix_ttc, v.sku from variantes v join stocks s on s.variante_id = v.id and s.lieu_id = 1 where s.quantite > 3 and v.prix_ttc > 1000 limit 1`)[0];
  const scanner = async (q, sku) => { await q.goto(B + "/ventes/nouvelle"); await q.click("button:text-is('Boutique')"); await q.selectOption("#lieu", "1").catch(() => {}); await q.fill("[aria-label='Scanner un code-barres ou un SKU']", sku); await q.press("[aria-label='Scanner un code-barres ou un SKU']", "Enter"); };
  const avantPrix = (await sql`select count(*)::int n from ventes`)[0].n;
  await scanner(p, art.sku);
  await p.locator("[aria-label='Prix TTC']").last().fill(String((art.prix_ttc / 200).toFixed(2)));
  await p.click("text=Enregistrer la vente");
  await p.waitForSelector("form [role=alert]:has-text('10 %')");
  ok((await sql`select count(*)::int n from ventes`)[0].n === avantPrix, "conseiller : prix baissé de 50 % refusé sans validation");

  // Connexion : blocage après 5 échecs, même avec le bon mot de passe ensuite
  await ctx.clearCookies();
  for (let i = 0; i < 5; i++) {
    await p.goto(B + "/connexion");
    await p.fill("#email", "logistique@gamalion.fr"); await p.fill("#password", "mauvais-" + i);
    await p.click("button[type=submit]"); await p.waitForSelector("form [role=alert]:has-text('Identifiants incorrects')");
  }
  await p.goto(B + "/connexion");
  await p.fill("#email", "logistique@gamalion.fr"); await p.fill("#password", "Gamalion2026!");
  await p.click("button[type=submit]"); await p.waitForSelector("form [role=alert]");
  ok((await p.textContent("form [role=alert]")).includes("Trop de tentatives"), "connexion bloquée après 5 échecs");
  ok((await sql`select count(*)::int n from journal where action = 'connexion_echec'`)[0].n >= 5, "échecs de connexion tracés dans le journal");

  // Mot de passe provisoire : changement obligatoire, puis sessions des autres appareils fermées
  await sql`update users set doit_changer_mdp = true where email = 'compta@gamalion.fr'`;
  await login("compta@gamalion.fr");
  ok(p.url().includes("/mon-compte"), "mot de passe provisoire : redirigé vers Mon compte");
  await p.goto(B + "/finance");
  ok(p.url().includes("/mon-compte"), "mot de passe provisoire : aucun écran avant le changement");
  await p.fill("#actuel", "Gamalion2026!"); await p.fill("#nouveau", "Parfum-du-soir-42"); await p.fill("#confirmation", "Parfum-du-soir-42");
  await p.click("button:has-text('Changer le mot de passe')"); await p.waitForURL(B + "/");
  ok(p.url() === B + "/", "mot de passe changé : accès rétabli");
  await sql`update users set version_session = version_session + 1 where email = 'compta@gamalion.fr'`;
  await p.goto(B + "/finance");
  ok(p.url().includes("/connexion"), "session révoquée : reconnexion exigée");

  // RGPD : export des données et anonymisation d'un client
  await login("direction@gamalion.fr");
  const cli = (await sql`select c.id, c.email from clients c join ventes v on v.client_id = c.id where c.type = 'particulier' and c.email is not null limit 1`)[0];
  const donnees = await p.request.get(`${B}/api/clients/${cli.id}/donnees`);
  const json = await donnees.json();
  ok(donnees.status() === 200 && json.client.email === cli.email && json.achats.length > 0, "RGPD : données du client téléchargeables");
  const nbVentesCli = (await sql`select count(*)::int n from ventes where client_id = ${cli.id}`)[0].n;
  await p.goto(`${B}/clients/${cli.id}`);
  await p.fill("#confirmation", "EFFACER");
  await p.click("button:has-text('Anonymiser définitivement')");
  await p.waitForURL(/anonymise=1/);
  const anon = (await sql`select nom, email, telephone, anonymise_le from clients where id = ${cli.id}`)[0];
  ok(anon.email === null && anon.telephone === null && anon.anonymise_le && anon.nom.startsWith("Client anonymisé") && (await sql`select count(*)::int n from ventes where client_id = ${cli.id}`)[0].n === nbVentesCli, "RGPD : client anonymisé, ventes conservées");

  // Journal filtrable
  await p.goto(B + "/parametres?onglet=journal&action=client_anonymise");
  ok(await p.isVisible("td:has-text('Client anonymisé')"), "journal : filtre par action");

  // Caisse : un ticket avec un article inconnu est mis de côté entier, puis importé une fois le SKU corrigé
  const j2 = new Date().toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" });
  const csv2 = (sku) => `date;ticket;sku;quantite;prix_ttc;paiement\n${j2} 16:00;E2E-STRICT;GAM-SPR-01;1;9,90;Espèces\n${j2} 16:00;E2E-STRICT;${sku};1;9,90;Espèces\n`;
  await p.goto(B + "/connexions");
  await p.setInputFiles("#fichier", { name: "caisse2.csv", mimeType: "text/csv", buffer: Buffer.from(csv2("SKU-INCONNU")) });
  await p.click("button:has-text('Importer les ventes')");
  await p.waitForSelector("text=mis de côté");
  ok((await sql`select count(*)::int n from ventes where ref_externe like '%E2E-STRICT'`)[0].n === 0, "caisse : ticket avec article inconnu mis de côté en entier");
  await p.goto(B + "/connexions");
  await p.setInputFiles("#fichier", { name: "caisse2.csv", mimeType: "text/csv", buffer: Buffer.from(csv2("GAM-SPR-02")) });
  await p.click("button:has-text('Importer les ventes')");
  await p.waitForSelector("form [role=status]");
  const strict = (await sql`select v.id, (select count(*)::int from vente_lignes l where l.vente_id = v.id) n from ventes v where ref_externe like '%E2E-STRICT'`);
  ok(strict.length === 1 && strict[0].n === 2, "caisse : ticket réimporté complet après correction");

  // Ventes simultanées sur la même dernière pièce : une seule passe
  await sql`update stocks set quantite = 1 where lieu_id = 1 and variante_id = ${art.id}`;
  await sql`insert into mouvements (variante_id, lieu_id, quantite, type, motif) select ${art.id}, 1, 1 - coalesce(sum(quantite),0), 'ajustement', 'e2e' from mouvements where variante_id = ${art.id} and lieu_id = 1`;
  const avantConc = (await sql`select count(*)::int n from ventes`)[0].n;
  const pages = await Promise.all([ctx.newPage(), ctx.newPage()]);
  for (const q of pages) await scanner(q, art.sku);
  await Promise.all(pages.map((q) => q.click("text=Enregistrer la vente")));
  await Promise.all(pages.map((q) => q.waitForURL(/ventes\/\d+/, { timeout: 8000 }).catch(() => q.waitForSelector("form [role=alert]", { timeout: 8000 }).catch(() => {}))));
  const apresConc = (await sql`select count(*)::int n from ventes`)[0].n;
  const stockConc = (await sql`select quantite from stocks where lieu_id = 1 and variante_id = ${art.id}`)[0].quantite;
  ok(apresConc === avantConc + 1 && stockConc === 0, `deux ventes simultanées de la dernière pièce : une seule acceptée, stock jamais négatif (${apresConc - avantConc} vente, stock ${stockConc})`);
  for (const q of pages) await q.close();
}

// 11. Démarrage à zéro (base vierge, comme la démo en ligne)
const { execSync } = await import("node:child_process");
execSync("npx tsx scripts/seed.ts --vierge", { stdio: "ignore" });
const [vide] = await sql`select (select count(*) from ventes)::int ventes, (select count(*) from stocks where quantite <> 0)::int stocks, (select count(*) from clients)::int clients, (select count(*) from fournisseurs)::int fournisseurs, (select count(*) from variantes where cout_revient <> 0 or seuil_alerte <> 0)::int chiffres, (select count(*) from variantes)::int catalogue`;
ok(vide.ventes + vide.stocks + vide.clients + vide.fournisseurs + vide.chiffres === 0 && vide.catalogue > 0, "base vierge : catalogue du site, aucun chiffre");
await login("direction@gamalion.fr");
ok(await p.isVisible("text=Pour bien démarrer") && await p.isVisible("text=Rien à lancer cette semaine") && !(await p.locator("main").innerText()).match(/NaN|Infinity/), "accueil vide : guide de démarrage, aucun calcul cassé");
for (const u of ["/pilotage", "/pilotage/synthese", "/pilotage/fiabilite", "/approvisionnement", "/finance", "/stocks", "/hotels", "/partenaires"]) {
  await p.goto(B + u);
  ok(!(await p.locator("main").innerText()).match(/NaN|Infinity/), `page vide sans erreur : ${u}`);
}

if (errs.length) { echecs++; console.log("Erreurs JavaScript :", errs); }
await b.close(); await sql.end();
process.exit(echecs ? 1 : 0);
