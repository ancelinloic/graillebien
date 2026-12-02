const test = require("node:test");
const assert = require("node:assert");
const L = require("../logique.js");
global.self = global;
const S = require("../sync.js");
const { creerFaux } = require("./faux_firebase.js");

const CODE = "abcd-efgh-jkmn-pqrs";
function telephone(faux, horloge) {
  const tel = { donnees: L.donneesVides(), etat: {} };
  tel.sync = S.creer({
    config: { apiKey: "K", projectId: "P" },
    fetch: faux.fetch, maintenant: () => horloge.t,
    stockage: { lire: () => JSON.parse(JSON.stringify(tel.etat)), ecrire: (e) => (tel.etat = JSON.parse(JSON.stringify(e))) },
    lireDonnees: () => tel.donnees,
    ecrireDonnees: (d) => (tel.donnees = d),
  });
  tel.sync.definirCode(CODE);
  tel.modifier = (fn) => { fn(tel.donnees); tel.sync.noter(); };
  return tel;
}
const gratin = () => ({ nom: "Gratin", portions: 4, notes: "", ingredients: [{ nom: "Pommes de terre", qte: 800, unite: "g", rayon: "Fruits et légumes" }] });

test("non configuré : aucune requête, aucun plantage", async () => {
  const faux = creerFaux();
  const s = S.creer({ config: { apiKey: "", projectId: "" }, fetch: faux.fetch, stockage: { lire: () => ({}), ecrire() {} }, lireDonnees: () => L.donneesVides(), ecrireDonnees() {} });
  assert.strictEqual(s.configure, false);
  assert.deepStrictEqual(await s.synchroniser(), { ok: false, raison: "non-configuree" });
  assert.strictEqual(faux.stats.signUp, 0);
});

test("pas de code : pas de synchro", async () => {
  const faux = creerFaux(), h = { t: 1000 };
  const t = telephone(faux, h);
  t.sync.desactiver();
  assert.strictEqual((await t.sync.synchroniser()).raison, "pas-de-code");
});

test("un téléphone envoie, l'autre reçoit (recette, repas, article coché, convives)", async () => {
  const faux = creerFaux(), h = { t: 1000 };
  const a = telephone(faux, h), b = telephone(faux, h);
  a.modifier((d) => {
    d.recettes.g1 = L.nettoyerRecette(gratin());
    d.planning[L.cleRepas(new Date(2026, 10, 23), 0, 0)] = { recette: "g1", convives: 6 };
    d.courses_cochees["2026-11-23|Boucherie / poisson|crème fraîche|ml"] = true; // « / » et accents dans la clé
    d.convives_defaut = 5;
  });
  assert.strictEqual((await a.sync.synchroniser()).ok, true);
  h.t += 5000;
  const r = await b.sync.synchroniser();
  assert.strictEqual(r.change, true);
  assert.deepStrictEqual(b.donnees, a.donnees);
});

test("même code mais autre famille : rien n'est partagé", async () => {
  const faux = creerFaux(), h = { t: 1000 };
  const a = telephone(faux, h), c = telephone(faux, h);
  c.sync.definirCode("zzzz-zzzz-zzzz-zzzz");
  a.modifier((d) => (d.recettes.g1 = gratin()));
  await a.sync.synchroniser(); await c.sync.synchroniser();
  assert.deepStrictEqual(c.donnees.recettes, {});
});

test("modification la plus récente gagne, élément par élément", async () => {
  const faux = creerFaux(), h = { t: 1000 };
  const a = telephone(faux, h), b = telephone(faux, h);
  a.modifier((d) => (d.recettes.g1 = gratin()));
  await a.sync.synchroniser(); h.t += 1000; await b.sync.synchroniser();
  // hors ligne : B modifie à 10 000, A modifie à 20 000 (A plus récent) ; et chacun une recette différente
  h.t = 10000; b.modifier((d) => { d.recettes.g1.nom = "Gratin de B"; d.recettes.b1 = { ...gratin(), nom: "Soupe B" }; });
  h.t = 20000; a.modifier((d) => { d.recettes.g1.nom = "Gratin de A"; d.recettes.a1 = { ...gratin(), nom: "Tarte A" }; });
  h.t = 30000; await b.sync.synchroniser(); await a.sync.synchroniser(); await b.sync.synchroniser();
  for (const t of [a, b]) {
    assert.strictEqual(t.donnees.recettes.g1.nom, "Gratin de A");
    assert.strictEqual(t.donnees.recettes.b1.nom, "Soupe B");
    assert.strictEqual(t.donnees.recettes.a1.nom, "Tarte A");
  }
});

test("la date retenue est celle de la modification, pas celle de la synchro", async () => {
  const faux = creerFaux(), h = { t: 1000 };
  const a = telephone(faux, h), b = telephone(faux, h);
  a.modifier((d) => (d.recettes.g1 = gratin()));
  await a.sync.synchroniser(); await b.sync.synchroniser();
  h.t = 2000; a.modifier((d) => (d.recettes.g1.nom = "ancien (A, hors ligne)"));
  h.t = 3000; b.modifier((d) => (d.recettes.g1.nom = "récent (B)"));
  h.t = 9000; await b.sync.synchroniser(); await a.sync.synchroniser(); // A synchronise en dernier mais sa modif est plus ancienne
  assert.strictEqual(a.donnees.recettes.g1.nom, "récent (B)");
});

test("suppression propagée, et recréation possible", async () => {
  const faux = creerFaux(), h = { t: 1000 };
  const a = telephone(faux, h), b = telephone(faux, h);
  a.modifier((d) => { d.recettes.g1 = gratin(); d.planning["k|0|0"] = { recette: "g1", convives: 4 }; });
  await a.sync.synchroniser(); await b.sync.synchroniser();
  h.t = 2000; b.modifier((d) => { delete d.recettes.g1; delete d.planning["k|0|0"]; });
  await b.sync.synchroniser(); h.t = 3000; await a.sync.synchroniser();
  assert.deepStrictEqual(a.donnees.recettes, {});
  assert.deepStrictEqual(a.donnees.planning, {});
  h.t = 4000; a.modifier((d) => (d.recettes.g1 = { ...gratin(), nom: "Revenu" }));
  await a.sync.synchroniser(); h.t = 5000; await b.sync.synchroniser();
  assert.strictEqual(b.donnees.recettes.g1.nom, "Revenu");
});

test("rien de neuf : aucun envoi ; beaucoup d'éléments : pagination et lots", async () => {
  const faux = creerFaux(), h = { t: 1000 };
  const a = telephone(faux, h), b = telephone(faux, h);
  a.modifier((d) => { for (let i = 0; i < 25; i++) d.recettes["r" + i] = { ...gratin(), nom: "R" + i }; });
  await a.sync.synchroniser();
  const c1 = faux.stats.commit;
  const r = await a.sync.synchroniser();
  assert.strictEqual(r.envoyes, 0);
  assert.strictEqual(faux.stats.commit, c1);
  await b.sync.synchroniser();
  assert.strictEqual(Object.keys(b.donnees.recettes).length, 25);
});

test("accès refusé : message clair, données locales intactes ; reprise ensuite", async () => {
  const faux = creerFaux(), h = { t: 1000 };
  const a = telephone(faux, h);
  a.modifier((d) => (d.recettes.g1 = gratin()));
  faux.stats.refuser = true;
  const r = await a.sync.synchroniser();
  assert.strictEqual(r.ok, false);
  assert.match(r.erreur, /Accès refusé/);
  assert.ok(a.donnees.recettes.g1);
  faux.stats.refuser = false; h.t += 1000;
  assert.strictEqual((await a.sync.synchroniser()).ok, true);
  assert.strictEqual(faux.docs.size, 1);
});

test("réseau coupé : erreur douce ; jeton réutilisé puis rafraîchi à l'expiration", async () => {
  const faux = creerFaux(), h = { t: 1000 };
  const a = telephone(faux, h);
  await a.sync.synchroniser(); await a.sync.synchroniser();
  assert.strictEqual(faux.stats.signUp, 1);
  h.t += 3600 * 1000;
  await a.sync.synchroniser();
  assert.strictEqual(faux.stats.refresh, 1);
  const coupe = S.creer({ config: { apiKey: "K", projectId: "P" }, fetch: async () => { throw new TypeError("Failed to fetch"); },
    stockage: { lire: () => ({ code: CODE }), ecrire() {} }, lireDonnees: () => L.donneesVides(), ecrireDonnees() {} });
  const r = await coupe.synchroniser();
  assert.strictEqual(r.ok, false);
  assert.match(r.erreur, /Pas de connexion/);
});

test("codes famille", () => {
  const c = S.genererCode();
  assert.match(c, /^([a-z0-9]{4}-){4}[a-z0-9]{4}$/);
  assert.ok(S.codeValide(c));
  assert.ok(!S.codeValide("court"));
  assert.strictEqual(S.normaliserCode(" ABCD-efgh "), "abcdefgh");
});

test("données distantes douteuses : nettoyées, pas de plantage", async () => {
  const faux = creerFaux(), h = { t: 1000 };
  const a = telephone(faux, h);
  faux.docs.set(`familles/${CODE.replace(/-/g, "")}/items/x`, { fields: { cle: { stringValue: "r:zz" }, maj: { integerValue: "5000" }, supprime: { booleanValue: false }, json: { stringValue: '{"nom": 42}' } } });
  faux.docs.set(`familles/${CODE.replace(/-/g, "")}/items/y`, { fields: { cle: { stringValue: "r:yy" }, maj: { integerValue: "5000" }, supprime: { booleanValue: false }, json: { stringValue: "pas du json" } } });
  assert.strictEqual((await a.sync.synchroniser()).ok, true);
  assert.deepStrictEqual(a.donnees.recettes, {});
});

test("la liste « à créer » se synchronise (ajout puis retrait)", async () => {
  const faux = creerFaux(), h = { t: 1000 };
  const a = telephone(faux, h), b = telephone(faux, h);
  a.modifier((d) => { d.a_creer.k1 = { nom: "Paella royale", note: "sans fruits de mer" }; });
  await a.sync.synchroniser(); h.t += 5000; await b.sync.synchroniser();
  assert.deepStrictEqual(b.donnees.a_creer, { k1: { nom: "Paella royale", note: "sans fruits de mer" } });
  h.t += 5000; b.modifier((d) => { delete d.a_creer.k1; });
  await b.sync.synchroniser(); h.t += 5000; await a.sync.synchroniser();
  assert.deepStrictEqual(a.donnees.a_creer, {});
});

test("la session de batch cooking se synchronise (recettes, cases cochées, étapes communes)", async () => {
  const faux = creerFaux(), h = { t: 1000 };
  const a = telephone(faux, h), b = telephone(faux, h);
  a.modifier((d) => {
    d.recettes.g1 = L.nettoyerRecette(gratin());
    d.batch.items = [{ recette: "g1", portions: 8 }];
    d.batch.depart = "10:30";
    d.batch.coches["lot|Fruits et légumes|pommes de terre|g"] = true;
    d.batch.faits["g1"] = true;
    d.batch.faits["c:oignon"] = true;
    d.batch.exclus["ail"] = true;
  });
  await a.sync.synchroniser(); h.t += 5000;
  await b.sync.synchroniser();
  assert.deepStrictEqual(b.donnees.batch, a.donnees.batch);
  assert.equal(b.donnees.batch.items[0].portions, 8);
  // B décoche une case et ajuste les portions : A le reçoit
  h.t += 5000;
  b.modifier((d) => { delete d.batch.faits["c:oignon"]; d.batch.items[0].portions = 12; });
  await b.sync.synchroniser(); h.t += 5000;
  await a.sync.synchroniser();
  assert.equal(a.donnees.batch.items[0].portions, 12);
  assert.equal(a.donnees.batch.faits["c:oignon"], undefined);
  assert.equal(a.donnees.batch.faits.g1, true);
  // « Recommencer » vide la session partout
  h.t += 5000;
  a.modifier((d) => { d.batch = L.batchVide(); });
  await a.sync.synchroniser(); h.t += 5000;
  await b.sync.synchroniser();
  assert.deepStrictEqual(b.donnees.batch, L.batchVide());
});

test("lecture légère : une fois à jour, la synchro ne relit plus toute la collection", async () => {
  const faux = creerFaux(), h = { t: 1000 };
  const a = telephone(faux, h), b = telephone(faux, h);
  a.modifier((d) => { for (let i = 0; i < 300; i++) d.recettes["r" + i] = L.nettoyerRecette({ ...gratin(), nom: "Recette " + i }); });
  await a.sync.synchroniser(); h.t += 5000;
  await b.sync.synchroniser(); // premier passage : lecture complète
  assert.equal(Object.keys(b.donnees.recettes).length, 300);
  faux.stats.lus = 0; faux.stats.list = 0;
  for (let i = 0; i < 10; i++) { h.t += 30000; await a.sync.synchroniser(); await b.sync.synchroniser(); }
  assert.equal(faux.stats.list, 0, "plus aucune lecture complète");
  assert.ok(faux.stats.lus <= 300, `lectures après stabilisation : ${faux.stats.lus}`); // seulement les éléments écrits par A au tout début, relus une fois
  // une modification de B arrive chez A en ne lisant que cet élément
  faux.stats.lus = 0; h.t += 5000;
  b.modifier((d) => { d.recettes.r7.nom = "Renommée"; });
  await b.sync.synchroniser(); h.t += 5000; faux.stats.lus = 0;
  await a.sync.synchroniser();
  assert.equal(a.donnees.recettes.r7.nom, "Renommée");
  assert.ok(faux.stats.lus <= 2, `lectures : ${faux.stats.lus}`);
});

test("modification faite hors ligne puis envoyée tard : l'autre téléphone la reçoit quand même", async () => {
  const faux = creerFaux(), h = { t: 1000 };
  const a = telephone(faux, h), b = telephone(faux, h);
  a.modifier((d) => { d.recettes.g1 = L.nettoyerRecette(gratin()); });
  await a.sync.synchroniser(); h.t += 5000; await b.sync.synchroniser();
  b.modifier((d) => { d.recettes.g1.nom = "Gratin du dimanche"; }); // B hors ligne : date de modification ancienne
  h.t += 3 * 3600 * 1000;
  a.modifier((d) => { d.recettes.g2 = L.nettoyerRecette({ ...gratin(), nom: "Autre" }); });
  await a.sync.synchroniser(); h.t += 5000; await a.sync.synchroniser();
  await b.sync.synchroniser(); // B revient en ligne et envoie sa modification ancienne
  await a.sync.synchroniser();
  assert.equal(a.donnees.recettes.g1.nom, "Gratin du dimanche");
});

test("synchro manuelle = lecture complète ; quota dépassé : message clair et données intactes", async () => {
  const faux = creerFaux(), h = { t: 1000 };
  const a = telephone(faux, h);
  a.modifier((d) => { d.recettes.g1 = L.nettoyerRecette(gratin()); });
  await a.sync.synchroniser();
  faux.stats.list = 0;
  await a.sync.synchroniser(true);
  assert.ok(faux.stats.list > 0);
  faux.stats.quota = true; h.t += 5000;
  a.modifier((d) => { d.recettes.g1.nom = "X"; });
  const r = await a.sync.synchroniser();
  assert.equal(r.ok, false);
  assert.match(r.erreur, /Quota gratuit Firebase/);
  assert.equal(a.donnees.recettes.g1.nom, "X");
  faux.stats.quota = false; h.t += 5000;
  assert.equal((await a.sync.synchroniser()).ok, true);
});
