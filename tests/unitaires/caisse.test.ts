import { test } from "node:test";
import assert from "node:assert/strict";
import { analyserCsvCaisse } from "../../src/lib/csv-caisse";

test("regroupe les lignes d'un même ticket et lit les montants à la française", () => {
  const r = analyserCsvCaisse("date;ticket;sku;quantite;prix_ttc;remise\n14/12/2026 15:32;T1;GAM-A;1;190,00;0\n14/12/2026 15:32;T1;GAM-B;2;9,90;1,00\n", 1);
  assert.equal(r.ventes.length, 1);
  assert.equal(r.ventes[0].lignes.length, 2);
  assert.equal(r.ventes[0].lignes[1].prixUnitaireTtc, 990);
  assert.equal(r.ventes[0].lignes[1].remise, 100);
  assert.equal(r.ventes[0].ref, "caisse:1:T1");
  assert.equal(r.ventes[0].strict, true, "un ticket de caisse est importé en entier ou pas du tout");
});

test("heure de Paris : 15h32 en hiver = 14h32 UTC", () => {
  const r = analyserCsvCaisse("date;ticket;sku;quantite;prix\n14/12/2026 15:32;T1;X;1;1\n", 1);
  assert.equal(r.ventes[0].date.toISOString(), "2026-12-14T14:32:00.000Z");
});

test("séparateur virgule et guillemets", () => {
  const r = analyserCsvCaisse('date,ticket,sku,quantite,prix\n2026-12-14 10:00,T2,"GAM-A",1,"12.5"\n', 1);
  assert.equal(r.ventes[0].lignes[0].prixUnitaireTtc, 1250);
});

test("colonnes manquantes et lignes invalides signalées avec leur numéro", () => {
  assert.match(analyserCsvCaisse("date;sku\n1;2\n", 1).erreurs[0], /Colonnes manquantes : ticket, quantite, prix/);
  const r = analyserCsvCaisse("date;ticket;sku;quantite;prix\npas une date;T1;X;1;1\n14/12/2026;T2;X;-1;1\n14/12/2026;T3;X;1;abc\n", 1);
  assert.equal(r.ventes.length, 0);
  assert.deepEqual(r.erreurs.map((e) => e.slice(0, 8)), ["Ligne 2 ", "Ligne 3 ", "Ligne 4 "]);
});

test("ticket annulé reconnu", () => {
  const r = analyserCsvCaisse("date;ticket;sku;quantite;prix;annule\n14/12/2026;T9;X;1;1;oui\n", 1);
  assert.equal(r.ventes[0].annulee, true);
});

test("fichier vide", () => {
  assert.equal(analyserCsvCaisse("", 1).ventes.length, 0);
});
