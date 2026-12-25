/* Logique pure de Graillebien (sans interface) : utilisable dans le navigateur et sous Node pour les tests. */
(function (root) {
  const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
  const REPAS = ["Midi", "Soir"];
  const RAYONS = ["Fruits et légumes", "Boucherie / poisson", "Crèmerie", "Épicerie", "Boulangerie",
    "Surgelés", "Boissons", "Entretien", "Hygiène", "Bébé", "Divers"];
  const rayonActuel = (r) => (!r || r === "Autre" ? "Divers" : r === "Hygiène / maison" ? "Hygiène" : r);
  /** Produits courants hors recettes : le rayon se remplit tout seul quand on les ajoute aux courses. */
  const PRODUITS = {
    "Entretien": ["Lessive", "Adoucissant", "Liquide vaisselle", "Pastilles lave-vaisselle", "Éponges", "Sacs-poubelle", "Essuie-tout", "Papier aluminium", "Film alimentaire", "Papier cuisson", "Nettoyant multi-usage", "Nettoyant WC", "Vinaigre blanc", "Javel", "Ampoules", "Piles", "Allumettes", "Sacs congélation"],
    "Hygiène": ["Papier toilette", "Mouchoirs", "Savon", "Gel douche", "Shampoing", "Dentifrice", "Brosses à dents", "Déodorant", "Coton", "Rasoirs", "Mousse à raser", "Protections hygiéniques", "Crème hydratante", "Pansements"],
    "Bébé": ["Couches", "Lingettes", "Lait infantile", "Petits pots", "Liniment", "Sérum physiologique"],
    "Divers": ["Croquettes chat", "Croquettes chien", "Litière", "Serviettes en papier", "Bougies"],
    "Boissons": ["Eau", "Eau gazeuse", "Jus de fruits", "Sirop"],
    "Boulangerie": ["Pain"], "Épicerie": ["Céréales", "Thé", "Sel", "Poivre", "Biscuits"],
  };
  const chaine = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");
  /** Article ajouté à la main dans les courses ; null si inutilisable. */
  function nettoyerArticle(a) {
    if (!a || !chaine(a.nom, 80)) return null;
    const rayon = rayonActuel(chaine(a.rayon, 40));
    return { nom: chaine(a.nom, 80), qte: chaine(a.qte, 40), rayon: RAYONS.includes(rayon) ? rayon : "Divers", ...(a.fait ? { fait: true } : {}) };
  }
  const UNITES = ["", "g", "kg", "ml", "cl", "L", "c. à s.", "c. à c.", "pincée", "boîte", "sachet", "bouquet", "tranche"];
  const CATEGORIES = ["Plat", "Entrée", "Apéritif", "Accompagnement", "Dessert", "Goûter"];
  const ETIQUETTES = ["végétarien", "léger", "enfants", "pour recevoir", "au four", "une seule casserole", "se congèle", "airfryer"];

  /** Session de batch cooking (partagée entre les appareils) : recettes choisies et cases cochées. */
  const batchVide = () => ({ items: [], depart: "09:00", coches: {}, faits: {}, exclus: {} });
  function nettoyerBatch(b) {
    const n = batchVide();
    if (!b || typeof b !== "object") return n;
    if (Array.isArray(b.items)) n.items = b.items.filter((it) => it && typeof it.recette === "string")
      .map((it) => ({ recette: it.recette, portions: Math.max(1, Math.min(100, parseInt(it.portions, 10) || 4)) })).slice(0, 100);
    if (/^\d{2}:\d{2}$/.test(b.depart)) n.depart = b.depart;
    for (const k of ["coches", "faits", "exclus"]) {
      if (b[k] && typeof b[k] === "object") for (const [cle, v] of Object.entries(b[k])) if (v) n[k][cle] = true;
    }
    return n;
  }
  function donneesVides() {
    return { convives_defaut: 4, recettes: {}, planning: {}, courses_cochees: {}, a_creer: {}, articles: {}, batch: batchVide() };
  }

  function nouvelId() {
    return Math.random().toString(36).slice(2, 10);
  }

  // ---- dates (heure locale, jamais toISOString qui décale en UTC) ----
  function iso(d) {
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  function lundiDe(d) {
    const r = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    r.setDate(r.getDate() - ((r.getDay() + 6) % 7));
    return r;
  }
  function ajouterJours(d, n) {
    const r = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    r.setDate(r.getDate() + n);
    return r;
  }
  function cleRepas(lundi, jour, repas) {
    return `${iso(lundi)}|${jour}|${repas}`;
  }

  // ---- courses ----
  function normaliser(nom) {
    return nom.trim().toLowerCase().split(/\s+/).join(" ");
  }
  function convertirBase(qte, unite) {
    if (unite === "kg") return [qte * 1000, "g"];
    if (unite === "L") return [qte * 1000, "ml"];
    if (unite === "cl") return [qte * 10, "ml"];
    return [qte, unite];
  }
  function nombre(q) {
    return String(Math.round(q * 100) / 100).replace(".", ",");
  }
  function afficherQte(qte, unite) {
    if (unite === "g" && qte >= 1000) { qte /= 1000; unite = "kg"; }
    else if (unite === "ml" && qte >= 1000) { qte /= 1000; unite = "L"; }
    return `${nombre(qte)} ${unite}`.trim();
  }

  /** Cumule les ingrédients d'une liste d'entrées { recette (objet), convives } en rayons triés.
   *  `prefixe` sert de début aux clés (la semaine pour les courses, « lot » pour une session de batch). */
  function cumulerCourses(entrees, prefixe, convivesDefaut) {
    const cumul = new Map();
    for (const { recette: rec, convives } of entrees) {
      const base = Math.max(1, parseInt(rec.portions, 10) || 1);
      const coef = (parseInt(convives, 10) || convivesDefaut) / base;
      for (const ing of rec.ingredients || []) {
        const nom = (ing.nom || "").trim();
        if (!nom) continue;
        const [qte, unite] = convertirBase((Number(ing.qte) || 0) * coef, ing.unite || "");
        const rayon = rayonActuel(ing.rayon);
        const cle = `${prefixe}|${rayon}|${normaliser(nom)}|${unite}`;
        const ex = cumul.get(cle);
        if (ex) ex.qte += qte;
        else cumul.set(cle, { cle, nom, qte, unite, rayon });
      }
    }
    const parRayon = new Map();
    for (const v of cumul.values()) {
      v.texte = v.qte ? afficherQte(v.qte, v.unite) : "";
      if (!parRayon.has(v.rayon)) parRayon.set(v.rayon, []);
      parRayon.get(v.rayon).push(v);
    }
    const ordre = (r) => { const i = RAYONS.indexOf(r); return i < 0 ? 99 : i; };
    return [...parRayon.entries()]
      .sort((a, b) => ordre(a[0]) - ordre(b[0]) || a[0].localeCompare(b[0], "fr"))
      .map(([rayon, items]) => ({
        rayon,
        items: items.sort((a, b) => normaliser(a.nom).localeCompare(normaliser(b.nom), "fr")),
      }));
  }

  /** Retourne [{rayon, items:[{cle, nom, qte, unite, texte}]}] trié par rayon puis nom. */
  function listeCourses(donnees, lundi) {
    const entrees = [];
    for (let j = 0; j < 7; j++) {
      for (let r = 0; r < 2; r++) {
        const slot = donnees.planning[cleRepas(lundi, j, r)];
        const rec = slot && donnees.recettes[slot.recette];
        if (rec) entrees.push({ recette: rec, convives: slot.convives });
      }
    }
    return cumulerCourses(entrees, iso(lundi), donnees.convives_defaut);
  }

  /** La liste de courses : ingrédients de la session de batch + articles ajoutés à la main (manuel: true, id). */
  function listeComplete(donnees) {
    const parRayon = new Map(planBatch(donnees, donnees.batch.items).courses.map((x) => [x.rayon, [...x.items]]));
    for (const [id, a] of Object.entries(donnees.articles || {})) {
      if (!parRayon.has(a.rayon)) parRayon.set(a.rayon, []);
      parRayon.get(a.rayon).push({ cle: "m|" + id, id, manuel: true, nom: a.nom, texte: a.qte || "", fait: !!a.fait });
    }
    const ordre = (r) => { const i = RAYONS.indexOf(r); return i < 0 ? 99 : i; };
    return [...parRayon.entries()].sort((a, b) => ordre(a[0]) - ordre(b[0]))
      .map(([rayon, items]) => ({ rayon, items: items.map((it) => (it.manuel ? it : { ...it, fait: !!donnees.batch.coches[it.cle] }))
        .sort((a, b) => normaliser(a.nom).localeCompare(normaliser(b.nom), "fr")) }));
  }
  /** Lettre de classement d'une recette (« Œufs » → O, « Épaule » → E, chiffre → #). */
  function lettreDe(nom) {
    const c = sansAccent(nom).trim()[0] || "";
    return /[a-z]/.test(c) ? c.toUpperCase() : "#";
  }

  /** Session de batch cooking. items = [{recette: id, portions: nombre de personnes à servir}].
   *  Une même recette demandée plusieurs fois est fusionnée (portions additionnées).
   *  Ordonnancement pour un seul cuisinier : le temps « actif » (préparation + cuissons courtes sur le feu)
   *  s'enchaîne, le temps « passif » (cuissons ≥ 20 min) se déroule en parallèle ; le repos au frais
   *  (mousse, pâte…) n'entre pas dans la durée de la session : il se fait pendant ou après ;
   *  on démarre d'abord ce qui a le plus long passif, ce qui minimise la durée totale. */

  // ---- Mutualisation des tâches (batch cooking) ----
  const sansAccent = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/œ/g, "oe");
  /** Ingrédients que l'on peut préparer en commun : clé, motif (sans accent), geste, début de nom exigé ou non. */
  const W = (x) => new RegExp("(^|[^a-z])(" + x + ")(s|x)?([^a-z]|$)");
  const TABLE = [
    ["oignon", "oignon", "Émincer"], ["echalote", "echalote", "Émincer"], ["ail", "ail", "Hacher"],
    ["poireau", "poireau", "Émincer"], ["carotte", "carotte", "Couper en dés"], ["courgette", "courgette", "Couper en dés"],
    ["poivron", "poivron", "Couper en dés"], ["champignon", "champignon", "Émincer"], ["aubergine", "aubergine", "Couper en dés"],
    ["fenouil", "fenouil", "Émincer"], ["celeri", "celeri", "Couper en dés"], ["lardon", "lardon", "Préparer"],
    ["pomme de terre", "pommes? de terre", "Éplucher et couper"], ["patate douce", "patates? douce", "Éplucher et couper"],
    ["courge", "courge|potimarron|butternut|potiron", "Éplucher et couper"],
    ["tomate", "tomate", "Couper en dés", true], ["chou-fleur", "chou[ -]?fleur", "Détailler en bouquets"],
    ["brocoli", "brocoli", "Détailler en bouquets"], ["chou", "chou", "Émincer", true], ["haricot vert", "haricots? verts?", "Équeuter"],
    ["persil", "persil", "Ciseler"], ["ciboulette", "ciboulette", "Ciseler"], ["basilic", "basilic", "Ciseler"], ["coriandre", "coriandre", "Ciseler"],
    ["fromage râpé", "(gruyere|emmental|comte|parmesan|cheddar)", "Râper"],
    ["poulet", "poulet|volaille", "Couper en morceaux", false, "dorer"], ["boeuf", "boeuf", "Couper en morceaux", false, "dorer"],
    ["porc", "porc", "Couper en morceaux", false, "dorer"], ["veau", "veau", "Couper en morceaux", false, "dorer"],
    ["agneau", "agneau", "Couper en morceaux", false, "dorer"], ["dinde", "dinde", "Couper en morceaux", false, "dorer"],
  ].map(([cle, motif, geste, debut, action]) => ({ cle, re: W(motif), debut: !!debut, geste, action: action || "revenir" }));
  const ENTREE = new Map(TABLE.map((e) => [e.cle, e]));
  const GESTES = Object.fromEntries(TABLE.map((e) => [e.cle, e.geste]));
  const NON_MUTUALISABLE = /bouillon|fond de|cube|sauce|concentre|coulis|jus de|poudre|puree|creme|lait|pate de|sirop/;
  const CUISSON_VERBES = /(?:faire\s+)?(?:revenir|suer|blondir|dorer|saisir|rissoler)\b/;

  /** Clé commune d'un nom d'ingrédient (« Oignons jaunes » → « oignon »), ou "" s'il n'est pas mutualisable. */
  function cleIngredient(nom) {
    const n = sansAccent(nom);
    if (NON_MUTUALISABLE.test(n)) return "";
    for (const e of TABLE) {
      const m = e.re.exec(n);
      if (m && (!e.debut || m.index === 0)) return e.cle;
    }
    return "";
  }

  /** Lit les étapes d'une recette : pour chacune, les ingrédients (clés) qu'on fait revenir.
   *  S'appuie sur la liste d'ingrédients de la recette, donc fonctionne aussi sur les recettes écrites à la main. */
  const VIANDES = ["poulet", "boeuf", "porc", "veau", "agneau", "dinde"];
  // Une étape est découpée en propositions : fin de phrase, ou virgule suivie d'un nouveau verbe d'action.
  const COUPURE = /(?<=[.;])\s+|(?<=,)\s+(?=(?:puis|ajouter|ajoutez|deglacer|déglacer|saupoudrer|mouiller|verser|couvrir|mijoter|laisser|reserver|réserver|saler|assaisonner|incorporer|melanger|mélanger|cuire|enfin)\b)/i;

  /** Ingrédients (clés) qu'on fait revenir/dorer dans UNE proposition. */
  function revenirDans(texte, cles) {
    const t = sansAccent(texte);
    const m = CUISSON_VERBES.exec(t);
    if (!m) return [];
    const reste = t.slice(m.index + m[0].length).split(/,?\s*(?:puis|ajouter|ajoutez|dans|a feu|jusqu|pendant|et laisser|reserver|;|\.|:)/)[0];
    const trouve = (txt) => cles.filter((c) => c !== "fromage râpé" && (ENTREE.get(c).re.test(txt) || (VIANDES.includes(c) && /\bviandes?\b/.test(txt))));
    const r = trouve(reste);
    return r.length ? r : trouve(t.slice(0, m.index).split(/[.;:]/).pop()); // « Ajouter oignon et poivrons, faire revenir »
  }

  /** Lit les étapes d'une recette : pour chacune, ses propositions et, dans chacune, les ingrédients (clés) qu'on fait revenir.
   *  S'appuie sur la liste d'ingrédients de la recette, donc fonctionne aussi sur les recettes écrites à la main. */
  function analyserEtapes(rec) {
    const cles = [...new Set((rec.ingredients || []).map((i) => cleIngredient(i.nom)).filter(Boolean))];
    return String(rec.notes || "").split("\n").map((x) => x.trim()).filter(Boolean).map((texte) => {
      const clauses = texte.split(COUPURE).filter(Boolean).map((c) => ({ texte: c, revenir: revenirDans(c, cles) }));
      return { texte, clauses, revenir: [...new Set(clauses.flatMap((c) => c.revenir))] };
    });
  }

  /** Regroupe les préparations communes à plusieurs recettes d'une session. `exclus` : clés à ne pas regrouper. */
  function grouperCommun(taches, recettes, exclus) {
    exclus = exclus || {};
    const parCle = new Map();
    for (const x of taches) {
      const rec = recettes[x.id];
      const base = Math.max(1, parseInt(rec.portions, 10) || 1);
      const coef = x.portions / base;
      const revenirCles = new Set(x.etapesInfo.flatMap((e) => e.revenir));
      const vus = new Set();
      for (const ing of rec.ingredients || []) {
        const cle = cleIngredient(ing.nom);
        if (!cle || vus.has(cle)) continue;
        vus.add(cle);
        const g = parCle.get(cle) || { cle, parts: [], revenir: 0 };
        const qte = (Number(ing.qte) || 0) * coef;
        g.parts.push({ id: x.id, nom: x.nom, qte, unite: ing.unite || "" });
        if (revenirCles.has(cle)) g.revenir++;
        parCle.set(cle, g);
      }
    }
    const communes = [];
    for (const g of parCle.values()) {
      if (g.parts.length < 2) continue;
      const somme = new Map();
      for (const p of g.parts) somme.set(p.unite, (somme.get(p.unite) || 0) + p.qte);
      const total = [...somme].filter(([, q]) => q > 0).map(([u, q]) => afficherQte(Math.round(q * 10) / 10, u)).join(" + ");
      communes.push({
        cle: "c:" + g.cle, ingredient: g.cle, geste: GESTES[g.cle], action: ENTREE.get(g.cle).action, total,
        revenir: g.revenir >= 2, exclu: !!exclus[g.cle],
        parts: g.parts.map((p) => ({ id: p.id, nom: p.nom, texte: p.qte > 0 ? afficherQte(Math.round(p.qte * 10) / 10, p.unite) : "" })),
      });
    }
    return communes.sort((a, b) => b.revenir - a.revenir || a.ingredient.localeCompare(b.ingredient));
  }

  function planBatch(donnees, items, opts) {
    const fusion = new Map();
    for (const it of items || []) {
      const rec = donnees.recettes[it.recette];
      if (!rec) continue;
      const p = Math.max(1, parseInt(it.portions, 10) || donnees.convives_defaut);
      fusion.set(it.recette, (fusion.get(it.recette) || 0) + p);
    }
    const taches = [];
    for (const [id, portions] of fusion) {
      const r = donnees.recettes[id];
      const cuisson = r.cuisson || 0;
      const actif = (r.prep || 0) + (cuisson < 20 ? cuisson : 0);
      const passif = cuisson >= 20 ? cuisson : 0;
      taches.push({
        id, nom: r.nom, emoji: r.emoji || "", portions, actif, passif, repos: r.attente || 0,
        etapes: String(r.notes || "").split("\n").map((x) => x.trim()).filter(Boolean),
        etapesInfo: analyserEtapes(r),
        congele: (r.tags || []).includes("se congèle"), four: (r.tags || []).includes("au four"),
        sansTemps: !(r.prep || r.cuisson || r.attente),
      });
    }
    taches.sort((a, b) => b.passif - a.passif || b.actif - a.actif || a.nom.localeCompare(b.nom, "fr"));
    let t = 0, duree = 0;
    for (const x of taches) {
      x.debut = t; x.finActif = t + x.actif; x.pret = x.finActif + x.passif;
      t = x.finActif; duree = Math.max(duree, x.pret);
    }
    const entrees = taches.map((x) => ({ recette: donnees.recettes[x.id], convives: x.portions }));
    return {
      taches, duree, tempsActif: t,
      nbFour: taches.filter((x) => x.four).length,
      communes: grouperCommun(taches, donnees.recettes, (opts || {}).exclus),
      courses: cumulerCourses(entrees, "lot", donnees.convives_defaut),
    };
  }

  function coursesEnTexte(courses, cochees) {
    cochees = cochees || {};
    const lignes = [];
    for (const { rayon, items } of courses) {
      const restants = items.filter((it) => !it.fait && !cochees[it.cle]);
      if (!restants.length) continue;
      lignes.push(rayon.toUpperCase());
      for (const it of restants) lignes.push(`  [ ] ${it.nom}` + (it.texte ? ` : ${it.texte}` : ""));
      lignes.push("");
    }
    return lignes.join("\n").trim();
  }

  /** Nettoie une recette venue de l'extérieur (import, synchro) ; null si inutilisable. */
  function nettoyerRecette(r) {
    if (!r || typeof r.nom !== "string") return null;
    const niv = (v) => { v = parseInt(v, 10); return v >= 1 && v <= 3 ? v : 0; };
    const min = (v) => Math.max(0, Math.min(1440, parseInt(v, 10) || 0));
    return {
      nom: r.nom,
      emoji: typeof r.emoji === "string" ? r.emoji.slice(0, 8) : "",
      image: typeof r.image === "string" && /^data:image\/jpeg;base64,/.test(r.image) && r.image.length < 300000 ? r.image : "",
      categorie: CATEGORIES.includes(r.categorie) ? r.categorie : "",
      ...(ORIGINES.some(([id]) => id === r.cuisine) ? { cuisine: r.cuisine } : {}),
      difficulte: niv(r.difficulte),
      budget: niv(r.budget),
      prep: min(r.prep), cuisson: min(r.cuisson), attente: min(r.attente),
      tags: Array.isArray(r.tags) ? r.tags.filter((t) => typeof t === "string").slice(0, 12) : [],
      portions: Math.max(1, parseInt(r.portions, 10) || 4),
      notes: typeof r.notes === "string" ? r.notes : "",
      ingredients: (Array.isArray(r.ingredients) ? r.ingredients : [])
        .filter((i) => i && typeof i.nom === "string")
        .map((i) => ({ nom: i.nom, qte: Number(i.qte) || 0, unite: i.unite || "", rayon: rayonActuel(i.rayon) })),
    };
  }

  /** Ajoute un nom à la liste « recettes à créer » ; false si déjà présent (ou déjà une recette). */
  function ajouterACreer(d, nom, id) {
    nom = String(nom || "").trim();
    if (!nom) return false;
    const n = nom.toLowerCase();
    if (Object.values(d.a_creer).some((x) => x.nom.toLowerCase() === n)) return false;
    if (Object.values(d.recettes).some((r) => r.nom.trim().toLowerCase() === n)) return false;
    d.a_creer[id || nouvelId()] = { nom: nom[0].toUpperCase() + nom.slice(1) };
    return true;
  }
  /** Texte à coller à Claude : une recette à créer par ligne (avec précision éventuelle). */
  function aCreerEnTexte(d) {
    const l = Object.values(d.a_creer).map((x) => "- " + x.nom + (x.note ? " (" + x.note + ")" : ""));
    return l.length ? "Recettes à créer pour Graillebien :\n" + l.join("\n") : "";
  }

  /** Temps actif (préparation + cuisson), en minutes. */
  function tempsTotal(r) { return (r.prep || 0) + (r.cuisson || 0); }

  /** Filtre : f = {q, categorie, difficulteMax, budgetMax, tempsMax, tags[]} ; critères vides = ignorés. */

  // ---- Collections (rangement des recettes par « genre ») ----
  const ORIGINES = [
    ["fr", "France"], ["it", "Italie"], ["asie", "Asie"], ["orient", "Orient & Méditerranée"], ["ameriques", "Amériques"], ["europe", "Europe & Royaume-Uni"],
  ];
  // Origine devinée d'après le nom (sans accent) ; ce qui n'est pas reconnu est classé « France ».
  const REGLES_ORIGINE = [
    ["it", /pates (alla|all |al )|carbonara|bolognaise|lasagne|cannelloni|spaghetti|risotto|gnocchi|pizza|calzone|tiramisu|panna cotta|osso|saltimbocca|milanaise|minestrone|bruschetta|polenta|parmigiana|puttanesca|arrabbiata|cacio|pesto|quatre fromages|pissaladiere|pates (au|aux) (chevre|jambon|brocoli|champignons|poulet|saumon|thon|crevettes|courgettes|bœuf|boeuf)/],
    ["asie", /thai|nems|rouleaux de printemps|bo bun|ramen|gyoza|bibimbap|teriyaki|cantonais|nasi goreng|wok|miso|asiatique|loc lac|general tao|aigre|poke|nouilles|cacahuete|gingembre|curry|tandoori|tikka|masala|korma|biryani|dahl|samoussa|palak|butter chicken|chana/],
    ["orient", /couscous|tajine|harira|brick|kefta|keftedes|merguez|houmous|falafel|shakshuka|kebab|shawarma|taboule|moussaka|souvlaki|grecque|tzatziki|paella|paëlla|tortilla|gaspacho|chorizo|churros|halloumi|harissa/],
    ["ameriques", /chili|tacos|burrito|fajita|nachos|quesadilla|enchilada|burger|hamburger|hot-dog|sloppy|pancake|brownie|cookie|cheesecake|banana bread|coleslaw|cesar|effiloche|haricots noirs|a l'americaine/],
    ["europe", /goulash|stroganoff|carbonnade|waterzooi|welsh|fish and chips|cottage|gaufre|flammekueche|tarte flambee/],
  ];
  const FETES = /raclette|fondue|tartiflette|croziflette|cassoulet|magret|gigot|saint-jacques|coq au vin|choucroute|confit|osso|galette des rois|suzette|tatin|profiteroles|paella|paëlla|couscous|papillote|bourguignon|blanquette|poule au pot|pot-au-feu|charlotte|brulee|brûlée|tiramisu|cheesecake|navarin|epaule|filet mignon|roti de bœuf|roti de boeuf|moules|gambas|truite|dorade|lapin|escargot|canard|marrons|pates aux quatre|saumon/;

  /** Les 4 catégories maîtresses ; accompagnements → plats, goûters → desserts. */
  const GENRES = [
    { id: "entree", nom: "Entrées", emoji: "🥗" }, { id: "aperitif", nom: "Apéritifs", emoji: "🥂" },
    { id: "plat", nom: "Plats", emoji: "🍽️" }, { id: "dessert", nom: "Desserts", emoji: "🍰" },
  ];
  function genreDe(r) {
    return { "Entrée": "entree", "Apéritif": "aperitif", Dessert: "dessert", "Goûter": "dessert" }[r.categorie] || "plat";
  }

  /** Origine d'une recette : celle choisie par l'utilisateur, sinon devinée d'après le nom. */
  function origineDe(r) {
    if (r.cuisine && ORIGINES.some(([id]) => id === r.cuisine)) return r.cuisine;
    const n = sansAccent(r.nom);
    for (const [id, re] of REGLES_ORIGINE) if (re.test(n)) return id;
    return "fr";
  }
    /** Collections : id, nom, emoji, critère. Une recette peut appartenir à plusieurs collections. */
  const COLLECTIONS = [
    { id: "tout", nom: "Tout", emoji: "🍽️", test: () => true },
    { id: "express", nom: "Express", emoji: "⚡", test: (r) => tempsTotal(r) > 0 && tempsTotal(r) <= 30 },
    { id: "airfryer", nom: "Airfryer", emoji: "🌀", test: (r) => (r.tags || []).includes("airfryer") || /\bair ?fryer\b/.test(sansAccent(r.nom)) },
    { id: "fetes", nom: "Fêtes & invités", emoji: "🎉", test: (r) => (r.tags || []).includes("pour recevoir") || FETES.test(sansAccent(r.nom)) },
    { id: "fr", nom: "Terroir français", emoji: "🇫🇷", test: (r) => origineDe(r) === "fr" },
    { id: "monde", nom: "Cuisine du monde", emoji: "🌍", test: (r) => origineDe(r) !== "fr" },
    { id: "it", nom: "Italie", emoji: "🇮🇹", test: (r) => origineDe(r) === "it" },
    { id: "asie", nom: "Asie", emoji: "🥢", test: (r) => origineDe(r) === "asie" },
    { id: "orient", nom: "Orient & Méditerranée", emoji: "🥙", test: (r) => origineDe(r) === "orient" },
    { id: "ameriques", nom: "Amériques", emoji: "🌮", test: (r) => origineDe(r) === "ameriques" },
    { id: "europe", nom: "Europe & Royaume-Uni", emoji: "🍺", test: (r) => origineDe(r) === "europe" },
    { id: "accomp", nom: "Accompagnements", emoji: "🥔", test: (r) => r.categorie === "Accompagnement" },
    { id: "gouter", nom: "Goûters", emoji: "🍪", test: (r) => r.categorie === "Goûter" },
    { id: "prix", nom: "Petits prix", emoji: "💶", test: (r) => r.budget === 1 },
    { id: "veggie", nom: "Végétarien", emoji: "🥦", test: (r) => (r.tags || []).includes("végétarien") },
    { id: "leger", nom: "Léger", emoji: "🥗", test: (r) => (r.tags || []).includes("léger") },
    { id: "enfants", nom: "Pour les enfants", emoji: "👶", test: (r) => (r.tags || []).includes("enfants") },
    { id: "congel", nom: "À congeler", emoji: "🧊", test: (r) => (r.tags || []).includes("se congèle") },
  ];
  /** Nombre de recettes par collection (les collections vides ne sont pas proposées). */
  function compterCollections(entrees) {
    return COLLECTIONS.map((c) => ({ ...c, n: entrees.filter(([, r]) => c.test(r)).length })).filter((c) => c.id === "tout" || c.n > 0);
  }

  function filtrerRecettes(recettes, f) {
    const q = (f.q || "").trim().toLowerCase();
    const coll = f.collection && f.collection !== "tout" ? COLLECTIONS.find((c) => c.id === f.collection) : null;
    return recettes.filter(([, r]) => {
      if (f.genre && f.genre !== "tout" && genreDe(r) !== f.genre) return false;
      if (coll && !coll.test(r)) return false;
      if (q && !r.nom.toLowerCase().includes(q) && !r.ingredients.some((i) => i.nom.toLowerCase().includes(q))) return false;
      if (f.categorie && r.categorie !== f.categorie) return false;
      if (f.difficulteMax && !(r.difficulte && r.difficulte <= f.difficulteMax)) return false;
      if (f.budgetMax && !(r.budget && r.budget <= f.budgetMax)) return false;
      if (f.tempsMax && !(tempsTotal(r) > 0 && tempsTotal(r) <= f.tempsMax)) return false;
      if (f.tags && f.tags.some((t) => !(r.tags || []).includes(t))) return false;
      return true;
    });
  }

  /** Ajoute au jeu de données les recettes d'un pack sans écraser l'existant ; renvoie le nombre ajouté.
   *  Une recette est ignorée si son id existe déjà ou si une recette porte le même nom. */
  function ajouterRecettes(donnees, liste) {
    const noms = new Set(Object.values(donnees.recettes).map((r) => r.nom.trim().toLowerCase()));
    let n = 0;
    for (const brut of liste) {
      const r = nettoyerRecette(brut);
      const id = brut && typeof brut.id === "string" ? brut.id : nouvelId();
      const ex = donnees.recettes[id];
      if (r && ex && !ex.emoji && r.emoji) ex.emoji = r.emoji; // les recettes de départ déjà ajoutées gagnent leur emoji
      if (!r || donnees.recettes[id] || noms.has(r.nom.trim().toLowerCase())) continue;
      donnees.recettes[id] = r; noms.add(r.nom.trim().toLowerCase()); n++;
    }
    return n;
  }

  /** Mise à jour du pack pour les téléphones qui l'ont déjà : les recettes reclassées en « Apéritif »
   *  changent de catégorie (si elles étaient encore en Entrée/Plat) et les nouveautés (ids « d-ap-… », « d-fe-… ») s'ajoutent.
   *  Les anciennes recettes supprimées par l'utilisateur ne reviennent pas. */
  function empreinteRecette(r) {
    const n = nettoyerRecette(r);
    const t = JSON.stringify(["nom", "difficulte", "budget", "prep", "cuisson", "attente", "tags", "portions", "notes", "ingredients"].map((k) => n[k]));
    let h = 5381;
    for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0;
    return h.toString(36) + t.length.toString(36);
  }
  function majPack(donnees, pack) {
    const noms = new Set(Object.values(donnees.recettes).map((r) => r.nom.trim().toLowerCase()));
    let n = 0;
    for (const brut of pack) {
      if (!brut || typeof brut.id !== "string") continue;
      const ex = donnees.recettes[brut.id];
      if (ex) {
        // recette corrigée depuis : remplacée seulement si elle n'a pas été modifiée sur ce téléphone (photo gardée)
        if (brut.ancienne && empreinteRecette(ex) === brut.ancienne) {
          donnees.recettes[brut.id] = { ...nettoyerRecette(brut), image: ex.image || "", ...(ex.cuisine ? { cuisine: ex.cuisine } : {}) };
          n++; continue;
        }
        if (brut.categorie === "Apéritif" && (ex.categorie === "Entrée" || ex.categorie === "Plat")) { ex.categorie = "Apéritif"; n++; }
        continue;
      }
      if (!/^d-(ap|fe|x)-/.test(brut.id)) continue;
      const r = nettoyerRecette(brut);
      if (r && !noms.has(r.nom.trim().toLowerCase())) { donnees.recettes[brut.id] = r; noms.add(r.nom.trim().toLowerCase()); n++; }
    }
    return n;
  }

  /** Valide et nettoie des données importées ; lève une Error si inutilisables. */
  function validerImport(obj) {
    if (!obj || typeof obj !== "object" || typeof obj.recettes !== "object" || obj.recettes === null) {
      throw new Error("Ce fichier n'est pas une sauvegarde Graillebien.");
    }
    const d = donneesVides();
    d.convives_defaut = Math.max(1, parseInt(obj.convives_defaut, 10) || 4);
    for (const [id, r] of Object.entries(obj.recettes)) {
      const n = nettoyerRecette(r);
      if (n) d.recettes[id] = n;
    }
    if (obj.planning && typeof obj.planning === "object") {
      for (const [k, s] of Object.entries(obj.planning)) {
        if (s && d.recettes[s.recette]) d.planning[k] = { recette: s.recette, convives: parseInt(s.convives, 10) || d.convives_defaut };
      }
    }
    if (obj.a_creer && typeof obj.a_creer === "object") {
      for (const [id, x] of Object.entries(obj.a_creer)) {
        if (x && typeof x.nom === "string" && x.nom.trim()) d.a_creer[id] = { nom: x.nom.trim().slice(0, 120), ...(typeof x.note === "string" && x.note.trim() ? { note: x.note.trim().slice(0, 200) } : {}) };
      }
    }
    if (obj.articles && typeof obj.articles === "object") {
      for (const [id, x] of Object.entries(obj.articles)) { const a = nettoyerArticle(x); if (a) d.articles[id] = a; }
    }
    if (obj.courses_cochees && typeof obj.courses_cochees === "object") d.courses_cochees = obj.courses_cochees;
    d.batch = nettoyerBatch(obj.batch);
    return d;
  }

  const API = { PRODUITS, nettoyerArticle, listeComplete, lettreDe, empreinteRecette, GENRES, genreDe, majPack, COLLECTIONS, ORIGINES, origineDe, compterCollections, batchVide, nettoyerBatch, JOURS, REPAS, RAYONS, UNITES, donneesVides, nouvelId, iso, lundiDe, ajouterJours, cleRepas,
    convertirBase, afficherQte, listeCourses, planBatch, analyserEtapes, coursesEnTexte, validerImport, nettoyerRecette, tempsTotal, ajouterACreer, aCreerEnTexte, filtrerRecettes, ajouterRecettes, CATEGORIES, ETIQUETTES };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  else root.Logique = API;
})(typeof self !== "undefined" ? self : this);
