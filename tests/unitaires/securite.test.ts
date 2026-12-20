import { test } from "node:test";
import assert from "node:assert/strict";
import { motDePasseProvisoire, motDePasseTropSimple } from "../../src/lib/mots-de-passe";
import { accesLieu, can, voitTousLesLieux } from "../../src/lib/permissions";

test("mots de passe évidents refusés", () => {
  for (const m of ["aaaaaaaaaaaa", "Gamalion2026!", "direction-2026", "0123456789ab", "motdepasse12"]) assert.ok(motDePasseTropSimple(m, "direction@gamalion.fr"), m);
  assert.equal(motDePasseTropSimple("Parfum-du-soir-42", "direction@gamalion.fr"), false);
});

test("mot de passe provisoire : aléatoire, lisible, assez long", () => {
  const a = motDePasseProvisoire();
  assert.match(a, /^[a-zA-Z2-9]{4}-[a-zA-Z2-9]{5}-[a-zA-Z2-9]{5}$/);
  assert.notEqual(a, motDePasseProvisoire());
  assert.doesNotMatch(a, /[01lIoO]/);
});

test("droits : conseiller sans marges ni annulation, comptable en lecture", () => {
  assert.equal(can("conseiller", "voir_marges"), false);
  assert.equal(can("conseiller", "ventes_annuler"), false);
  assert.equal(can("comptable", "ventes_creer"), false);
  assert.equal(can("comptable", "finance"), true);
  assert.equal(can("logistique", "clients"), false);
  assert.equal(can("dirigeant", "parametres"), true);
  assert.equal(can("responsable", "parametres"), false);
});

test("lieux : responsable et conseiller limités à leurs lieux", () => {
  assert.equal(voitTousLesLieux("responsable"), false);
  assert.equal(accesLieu({ role: "responsable", lieuIds: [1] }, 1), true);
  assert.equal(accesLieu({ role: "responsable", lieuIds: [1] }, 2), false);
  assert.equal(accesLieu({ role: "conseiller", lieuIds: [] }, 1), false);
  assert.equal(accesLieu({ role: "dirigeant", lieuIds: [] }, 7), true);
});
