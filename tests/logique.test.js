const test = require("node:test");
const assert = require("node:assert");
const L = require("../logique.js");

function donnees() {
  const d = L.donneesVides();
  d.recettes.a = { nom: "Pâtes", portions: 2, notes: "", ingredients: [
    { nom: "Pâtes", qte: 200, unite: "g", rayon: "Épicerie" },
    { nom: "Tomates", qte: 2, unite: "", rayon: "Fruits et légumes" }] };
  d.recettes.b = { nom: "Gratin", portions: 4, notes: "", ingredients: [
    { nom: "pâtes ", qte: 0.5, unite: "kg", rayon: "Épicerie" }] };
  return d;
}
const lundi = new Date(2026, 10, 23);

test("agrégation, conversion kg->g et mise à l'échelle", () => {
  const d = donnees();
  d.planning[L.cleRepas(lundi, 0, 0)] = { recette: "a", convives: 4 };
  d.planning[L.cleRepas(lundi, 1, 1)] = { recette: "b", convives: 4 };
  const c = L.listeCourses(d, lundi);
  const ep = c.find((x) => x.rayon === "Épicerie").items;
  assert.strictEqual(ep.length, 1);
  assert.strictEqual(ep[0].texte, "900 g");
  assert.strictEqual(c.find((x) => x.rayon === "Fruits et légumes").items[0].texte, "4");
});

test("ordre des rayons", () => {
  const d = donnees();
  d.planning[L.cleRepas(lundi, 0, 0)] = { recette: "a", convives: 2 };
  assert.deepStrictEqual(L.listeCourses(d, lundi).map((x) => x.rayon), ["Fruits et légumes", "Épicerie"]);
});

test("semaine vide et recette supprimée", () => {
  const d = donnees();
  assert.deepStrictEqual(L.listeCourses(d, lundi), []);
  d.planning[L.cleRepas(lundi, 0, 0)] = { recette: "zzz", convives: 4 };
  assert.deepStrictEqual(L.listeCourses(d, lundi), []);
});

test("lundi de la semaine, sans décalage de fuseau", () => {
  assert.strictEqual(L.iso(L.lundiDe(new Date(2026, 10, 28))), "2026-11-23");
  assert.strictEqual(L.iso(L.lundiDe(new Date(2026, 10, 29))), "2026-11-23"); // dimanche
  assert.strictEqual(L.iso(L.lundiDe(new Date(2026, 10, 23))), "2026-11-23");
  assert.strictEqual(L.iso(L.ajouterJours(new Date(2026, 9, 25), 7)), "2026-11-01"); // changement d'heure
});

test("affichage des quantités", () => {
  assert.strictEqual(L.afficherQte(1500, "g"), "1,5 kg");
  assert.strictEqual(L.afficherQte(250, "ml"), "250 ml");
  assert.strictEqual(L.afficherQte(0.333333, "L"), "0,33 L");
});

test("texte de la liste sans les articles cochés", () => {
  const d = donnees();
  d.planning[L.cleRepas(lundi, 0, 0)] = { recette: "a", convives: 2 };
  const c = L.listeCourses(d, lundi);
  const cochees = { [c[0].items[0].cle]: true };
  const t = L.coursesEnTexte(c, cochees);
  assert.ok(!t.includes("Tomates"));
  assert.ok(t.includes("PÂTES") === false && t.includes("ÉPICERIE"));
});

test("import : refus des fichiers invalides, nettoyage des autres", () => {
  assert.throws(() => L.validerImport(null));
  assert.throws(() => L.validerImport({ foo: 1 }));
  const v = L.validerImport({ convives_defaut: "5", recettes: { x: { nom: "T", portions: "0", ingredients: [{ nom: "a", qte: "3" }, null] }, y: 7 },
    planning: { k: { recette: "x" }, k2: { recette: "inconnue" } } });
  assert.strictEqual(v.convives_defaut, 5);
  assert.strictEqual(Object.keys(v.recettes).length, 1);
  assert.strictEqual(v.recettes.x.portions, 4); // 0 invalide -> 4 par défaut
  assert.strictEqual(v.recettes.x.ingredients.length, 1);
  assert.deepStrictEqual(Object.keys(v.planning), ["k"]);
});
