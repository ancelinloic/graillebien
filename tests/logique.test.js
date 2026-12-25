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

// ----- recettes de départ, filtres, ajout sans remplacement -----
const test2 = require("node:test");
const assert2 = require("node:assert");
const L2 = require("../logique.js");
const pack = require("../recettes-depart.json");

test2("pack : 50 recettes cohérentes (unités et rayons identiques d'une recette à l'autre)", () => {
  assert2.ok(pack.length >= 500);
  const vus = new Map();
  for (const r of pack) {
    assert2.ok(L2.CATEGORIES.includes(r.categorie), r.nom);
    assert2.ok(r.notes && r.ingredients.length, r.nom);
    assert2.deepStrictEqual(L2.nettoyerRecette(r).tags, r.tags);
    for (const i of r.ingredients) {
      assert2.ok(L2.UNITES.includes(i.unite) && L2.RAYONS.includes(i.rayon) && i.qte > 0, `${r.nom}/${i.nom}`);
      const ref = vus.get(i.nom);
      if (ref) assert2.deepStrictEqual([ref.unite, ref.rayon], [i.unite, i.rayon], `incohérent : ${i.nom}`);
      else vus.set(i.nom, i);
    }
  }
});

test2("ajouterRecettes n'écrase rien et ne crée pas de doublon", () => {
  const d = L2.donneesVides();
  d.recettes.x = { nom: "Gratin dauphinois", portions: 2, notes: "à moi", ingredients: [] };
  const n = L2.ajouterRecettes(d, pack);
  assert2.strictEqual(n, pack.length - 1);
  assert2.strictEqual(d.recettes.x.notes, "à moi");
  assert2.strictEqual(L2.ajouterRecettes(d, pack), 0);
});

test2("filtrerRecettes : combinaison de critères", () => {
  const d = L2.donneesVides(); L2.ajouterRecettes(d, pack);
  const tout = Object.entries(d.recettes);
  const f = (c) => L2.filtrerRecettes(tout, c).map(([, r]) => r);
  assert2.ok(f({ categorie: "Dessert" }).every((r) => r.categorie === "Dessert"));
  assert2.ok(f({ tempsMax: 30 }).every((r) => L2.tempsTotal(r) <= 30));
  assert2.ok(f({ difficulteMax: 1, budgetMax: 1, tags: ["végétarien"] }).every((r) => r.difficulte === 1 && r.budget === 1 && r.tags.includes("végétarien")));
  assert2.ok(f({ q: "lardons" }).length > 3);
  assert2.strictEqual(f({}).length, tout.length);
});

test2("nettoyerRecette n'accepte que des images JPEG raisonnables", () => {
  const base = { nom: "x", ingredients: [] };
  assert2.strictEqual(L2.nettoyerRecette({ ...base, image: "http://exemple.com/a.jpg" }).image, "");
  assert2.strictEqual(L2.nettoyerRecette({ ...base, image: "data:image/jpeg;base64," + "A".repeat(400000) }).image, "");
  assert2.ok(L2.nettoyerRecette({ ...base, image: "data:image/jpeg;base64,AAAA" }).image);
});

test2("liste « à créer » : doublons refusés, texte à coller, import conservé", () => {
  const d = L2.donneesVides();
  d.recettes.x = { nom: "Crêpes", portions: 4, notes: "", ingredients: [] };
  assert2.strictEqual(L2.ajouterACreer(d, "  paella royale "), true);
  assert2.strictEqual(L2.ajouterACreer(d, "Paella Royale"), false);
  assert2.strictEqual(L2.ajouterACreer(d, "crêpes"), false);
  assert2.strictEqual(L2.ajouterACreer(d, "   "), false);
  Object.values(d.a_creer)[0].note = "sans fruits de mer";
  assert2.strictEqual(L2.aCreerEnTexte(d), "Recettes à créer pour Graillebien :\n- Paella royale (sans fruits de mer)");
  assert2.deepStrictEqual(L2.validerImport(JSON.parse(JSON.stringify(d))).a_creer, d.a_creer);
  assert2.deepStrictEqual(L2.validerImport({ recettes: {} }).a_creer, {});
});

test2("pack : pas de nom en double (accents et casse ignorés), temps et niveaux plausibles", () => {
  const norm = (t) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const noms = pack.map((r) => norm(r.nom));
  assert2.strictEqual(new Set(noms).size, noms.length);
  assert2.strictEqual(new Set(pack.map((r) => r.id)).size, pack.length);
  for (const r of pack) {
    assert2.ok([1, 2, 3].includes(r.difficulte) && [1, 2, 3].includes(r.budget), r.nom);
    assert2.ok(r.prep > 0 && r.prep <= 60 && r.cuisson >= 0 && r.cuisson <= 480, r.nom);
    assert2.ok(r.emoji && r.ingredients.length >= 2, r.nom);
  }
});

test2("ajouterRecettes complète l'emoji des recettes de départ déjà présentes", () => {
  const d = L2.donneesVides();
  const [r0] = pack;
  d.recettes[r0.id] = { nom: r0.nom, portions: 4, notes: "", ingredients: [] };
  L2.ajouterRecettes(d, pack);
  assert2.strictEqual(d.recettes[r0.id].emoji, r0.emoji);
  assert2.strictEqual(Object.keys(d.recettes).length, pack.length);
});

// ----- batch cooking -----
test2("planBatch : fusion, courses additionnées, ordre par temps passif décroissant", () => {
  const d = L2.donneesVides();
  d.recettes.a = { nom: "Daube", portions: 4, notes: "1\n2", tags: ["se congèle"], prep: 20, cuisson: 200, attente: 0, ingredients: [{ nom: "Oignon", qte: 2, unite: "", rayon: "Fruits et légumes" }, { nom: "Vin", qte: 500, unite: "ml", rayon: "Boissons" }] };
  d.recettes.b = { nom: "Salade", portions: 4, notes: "x", tags: [], prep: 15, cuisson: 0, attente: 0, ingredients: [{ nom: "Oignon", qte: 1, unite: "", rayon: "Fruits et légumes" }] };
  d.recettes.c = { nom: "Mousse", portions: 4, notes: "x", tags: [], prep: 25, cuisson: 0, attente: 180, ingredients: [] };
  const p = L2.planBatch(d, [{ recette: "b", portions: 4 }, { recette: "a", portions: 4 }, { recette: "a", portions: 4 }, { recette: "c", portions: 4 }, { recette: "zzz", portions: 4 }]);
  assert2.deepStrictEqual(p.taches.map((x) => x.nom), ["Daube", "Mousse", "Salade"]);
  assert2.strictEqual(p.taches[0].portions, 8);               // deux fois la daube
  assert2.strictEqual(p.taches[0].passif, 200);
  assert2.strictEqual(p.taches[1].debut, 20);                 // la mousse démarre quand la daube est lancée
  assert2.strictEqual(p.taches[1].repos, 180);                // son repos au frais n'allonge pas la session
  assert2.strictEqual(p.tempsActif, 20 + 25 + 15);
  assert2.strictEqual(p.duree, 220);
  const oignon = p.courses.flatMap((r) => r.items).find((i) => i.nom === "Oignon");
  assert2.strictEqual(oignon.qte, 2 * 2 + 1);                 // daube ×2 (8 pers.) + salade
  assert2.strictEqual(L2.planBatch(d, []).duree, 0);
});

test2("listeCourses inchangée après refactorisation (portions proportionnelles)", () => {
  const d = L2.donneesVides();
  d.recettes.a = { nom: "A", portions: 2, notes: "", ingredients: [{ nom: "Farine", qte: 200, unite: "g", rayon: "Épicerie" }] };
  const lundi = L2.lundiDe(new Date(2026, 10, 23));
  d.planning[L2.cleRepas(lundi, 0, 0)] = { recette: "a", convives: 6 };
  const c = L2.listeCourses(d, lundi);
  assert2.strictEqual(c[0].items[0].qte, 600);
});

test("analyserEtapes et regroupement des tâches communes", () => {
  const mk = (nom, notes, ings) => ({ nom, portions: 4, prep: 10, cuisson: 30, notes, ingredients: ings.map(([n, q]) => ({ nom: n, qte: q, unite: "g", rayon: "Fruits et légumes" })) });
  const d = L.donneesVides();
  d.recettes.a = mk("Chili", "Faire revenir oignons, ail et poivron, ajouter la viande.", [["Oignon", 200], ["Ail", 10], ["Poivron", 150]]);
  d.recettes.b = mk("Hachis", "Faire revenir l'oignon dans l'huile, puis ajouter la viande.", [["Oignons jaunes", 100]]);
  const e = L.analyserEtapes(d.recettes.a);
  assert.deepEqual(e[0].revenir.sort(), ["ail", "oignon", "poivron"]);
  const p = L.planBatch(d, [{ recette: "a", portions: 4 }, { recette: "b", portions: 8 }]);
  const oi = p.communes.find((c) => c.ingredient === "oignon");
  assert.ok(oi.revenir);
  assert.equal(oi.total, "400 g");
  assert.equal(p.communes.find((c) => c.ingredient === "ail"), undefined);
  assert.ok(L.planBatch(d, [{ recette: "a", portions: 4 }, { recette: "b", portions: 8 }], { exclus: { oignon: true } }).communes.find((c) => c.ingredient === "oignon").exclu);
});

test("regroupement étendu : pommes de terre, viandes, herbes ; pas de faux amis", () => {
  const mk = (nom, notes, ings) => ({ nom, portions: 4, prep: 10, cuisson: 30, notes, ingredients: ings.map(([n, q]) => ({ nom: n, qte: q, unite: "g", rayon: "x" })) });
  const d = L.donneesVides();
  d.recettes.a = mk("A", "Faire dorer la viande.", [["Bœuf à bourguignon", 500], ["Pommes de terre", 600], ["Persil", 10], ["Bouillon de bœuf", 1], ["Concentré de tomate", 20]]);
  d.recettes.b = mk("B", "Faire dorer le poulet.", [["Poulet", 400], ["Pommes de terre", 400], ["Persil", 5]]);
  const p = L.planBatch(d, [{ recette: "a", portions: 4 }, { recette: "b", portions: 4 }]);
  const cles = p.communes.map((c) => c.ingredient).sort();
  assert.deepEqual(cles, ["persil", "pomme de terre"]);
  assert.equal(p.communes.find((c) => c.ingredient === "pomme de terre").total, "1 kg");
  assert.deepEqual(L.analyserEtapes(d.recettes.a)[0].revenir, ["boeuf"]);
});

test("une étape est découpée en propositions : seule la partie faite en commun est concernée", () => {
  const rec = { notes: "Dorer la viande en cubes dans une cocotte, ajouter oignons et ail.", ingredients: [{ nom: "Bœuf" }, { nom: "Oignon" }, { nom: "Ail" }] };
  const [e] = L.analyserEtapes(rec);
  assert.equal(e.clauses.length, 2);
  assert.deepEqual(e.clauses[0].revenir, ["boeuf"]);
  assert.deepEqual(e.clauses[1].revenir, []);
  assert.equal(e.clauses.map((c) => c.texte).join(" "), e.texte);
});

test("collections : origine devinée, choix manuel prioritaire, filtre et comptes", () => {
  const mk = (nom, extra) => ({ nom, categorie: "Plat", tags: [], ingredients: [], prep: 10, cuisson: 10, ...extra });
  assert.equal(L.origineDe(mk("Spaghetti bolognaise")), "it");
  assert.equal(L.origineDe(mk("Poulet tikka masala")), "asie");
  assert.equal(L.origineDe(mk("Couscous aux sept légumes")), "orient");
  assert.equal(L.origineDe(mk("Blanquette de veau")), "fr");
  assert.equal(L.origineDe(mk("Mon plat secret", { cuisine: "asie" })), "asie");
  assert.equal(L.nettoyerRecette(mk("X", { cuisine: "mars" })).cuisine, undefined);
  const e = [["a", mk("Spaghetti bolognaise")], ["b", mk("Blanquette de veau", { cuisson: 90 })], ["c", mk("Tarte aux pommes", { categorie: "Dessert" })]];
  assert.deepEqual(L.filtrerRecettes(e, { collection: "it" }).map(([i]) => i), ["a"]);
  assert.deepEqual(L.filtrerRecettes(e, { collection: "express" }).map(([i]) => i), ["a", "c"]);
  assert.deepEqual(L.filtrerRecettes(e, { genre: "dessert" }).map(([i]) => i), ["c"]);
  assert.deepEqual(L.filtrerRecettes(e, { genre: "plat", collection: "express" }).map(([i]) => i), ["a"]);
  assert.equal(L.filtrerRecettes(e, { collection: "tout" }).length, 3);
  const n = Object.fromEntries(L.compterCollections(e).map((c) => [c.id, c.n]));
  assert.equal(n.tout, 3); assert.equal(n.monde, 1); assert.equal(n.asie, undefined);
});

test("catégories maîtresses et migration du pack vers « Apéritif »", () => {
  const g = (categorie) => L.genreDe({ categorie });
  assert.deepEqual(["Entrée", "Apéritif", "Plat", "Accompagnement", "Dessert", "Goûter", ""].map(g), ["entree", "aperitif", "plat", "plat", "dessert", "dessert", "plat"]);
  const d = L.donneesVides();
  const base = { portions: 4, notes: "x", ingredients: [{ nom: "Olives", qte: 1, unite: "g", rayon: "x" }] };
  d.recettes["d-gougeres"] = L.nettoyerRecette({ ...base, nom: "Gougères", categorie: "Entrée" });
  d.recettes["d-tarte"] = L.nettoyerRecette({ ...base, nom: "Tarte", categorie: "Plat" });
  d.recettes["perso"] = L.nettoyerRecette({ ...base, nom: "Mon apéro", categorie: "Dessert" });
  const pack = [
    { ...base, id: "d-gougeres", nom: "Gougères", categorie: "Apéritif" },
    { ...base, id: "d-ap-guacamole", nom: "Guacamole", categorie: "Apéritif" },
    { ...base, id: "d-ancienne-recette-supprimee", nom: "Supprimée", categorie: "Apéritif" },
    { ...base, id: "d-tarte", nom: "Tarte", categorie: "Plat" },
    { ...base, id: "d-fe-buche", nom: "Bûche", categorie: "Dessert" },
    { ...base, id: "d-x-baeckeoffe", nom: "Baeckeoffe", categorie: "Plat" },
  ];
  assert.equal(L.majPack(d, pack), 4);
  assert.equal(d.recettes["d-x-baeckeoffe"].nom, "Baeckeoffe");
  assert.equal(d.recettes["d-fe-buche"].categorie, "Dessert");
  assert.equal(d.recettes["d-gougeres"].categorie, "Apéritif");
  assert.equal(d.recettes["d-ap-guacamole"].categorie, "Apéritif");
  assert.equal(d.recettes["d-ancienne-recette-supprimee"], undefined); // une recette supprimée par l'utilisateur ne revient pas
  assert.equal(d.recettes["d-tarte"].categorie, "Plat");
  assert.equal(L.majPack(d, pack), 0);
});

test("liste de courses : batch + articles manuels, et rayons", () => {
  const d = L.donneesVides();
  d.recettes.a = L.nettoyerRecette({ nom: "Soupe", portions: 2, ingredients: [{ nom: "Potiron", qte: 400, unite: "g", rayon: "Fruits et légumes" }, { nom: "Savon noir", qte: 1, rayon: "Hygiène / maison" }] });
  d.batch.items = [{ recette: "a", portions: 4 }];
  d.articles.x = L.nettoyerArticle({ nom: " Lessive ", qte: "1 bidon", rayon: "Entretien" });
  d.articles.y = L.nettoyerArticle({ nom: "Pommes", rayon: "Fruits et légumes", fait: true });
  assert.equal(L.nettoyerArticle({ nom: "  " }), null);
  const l = L.listeComplete(d);
  assert.deepEqual(l.map((r) => r.rayon), ["Fruits et légumes", "Entretien", "Hygiène"]);
  assert.deepEqual(l[0].items.map((i) => [i.nom, i.texte, i.fait]), [["Pommes", "", true], ["Potiron", "800 g", false]]);
  const t = L.coursesEnTexte(l);
  assert.ok(t.includes("Lessive : 1 bidon") && !t.includes("Pommes"));
  assert.deepEqual(L.validerImport(JSON.parse(JSON.stringify(d))).articles, d.articles);
  assert.deepEqual(["Œufs", "Épaule", "4 quarts", "Pad thaï"].map(L.lettreDe), ["O", "E", "#", "P"]);
});

test("majPack : corrige une recette intacte, respecte une recette modifiée, garde la photo", () => {
  const avant = { nom: "Rôti", portions: 4, notes: "Cuire.", ingredients: [{ nom: "Rôti de porc", qte: 800, unite: "g", rayon: "Boucherie / poisson" }] };
  const apres = { ...avant, id: "d-x-roti", ancienne: L.empreinteRecette(avant), ingredients: [{ nom: "Rôti de dinde", qte: 800, unite: "g", rayon: "Boucherie / poisson" }] };
  const image = "data:image/jpeg;base64,AAAA";
  const d = L.donneesVides(); d.recettes["d-x-roti"] = L.nettoyerRecette({ ...avant, image });
  assert.equal(L.majPack(d, [apres]), 1);
  assert.equal(d.recettes["d-x-roti"].ingredients[0].nom, "Rôti de dinde");
  assert.equal(d.recettes["d-x-roti"].image, image);
  assert.equal(L.majPack(d, [apres]), 0);
  const e = L.donneesVides(); e.recettes["d-x-roti"] = L.nettoyerRecette({ ...avant, notes: "Ma version." });
  assert.equal(L.majPack(e, [apres]), 0);
  assert.equal(e.recettes["d-x-roti"].notes, "Ma version.");
});

test("collection Airfryer : par étiquette ou par le nom", () => {
  const c = L.COLLECTIONS.find((x) => x.id === "airfryer");
  assert.ok(L.ETIQUETTES.includes("airfryer"));
  assert.ok(c.test({ nom: "Frites", tags: ["airfryer"] }));
  assert.ok(c.test({ nom: "Nuggets au Air Fryer", tags: [] }));
  assert.ok(!c.test({ nom: "Frites au four", tags: ["au four"] }));
});
