/* Graillebien : interface. Données en local (localStorage), aucune requête réseau. */
(function () {
  const L = window.Logique;
  const CLE = "graillebien.v1";

  // ---------- stockage ----------
  const CLE_BATCH = "graillebien.batch.v1"; // ancien stockage local de la session de batch (migré vers les données synchronisées)
  const etatListe = () => ({ genre: "tout", collection: "tout", recherche: "", filtres: { categorie: "", difficulteMax: 0, budgetMax: 0, tempsMax: 0, tags: [] }, ouvert: false });
  const CLE_RECENTS = "graillebien.recents.v1"; // recettes récemment choisies : enregistrées sur ce téléphone seulement
  let donnees = charger();
  function charger() {
    try {
      const brut = localStorage.getItem(CLE);
      if (brut) return L.validerImport(JSON.parse(brut));
    } catch (e) {
      try { localStorage.setItem(CLE + ".illisible", localStorage.getItem(CLE) || ""); } catch (_) {}
    }
    return L.donneesVides();
  }
  function ecrireLocal() {
    try { localStorage.setItem(CLE, JSON.stringify(donnees)); }
    catch (e) { toast("Impossible d'enregistrer : stockage plein ou bloqué."); }
  }
  function sauver() {
    ecrireLocal();
    sync.noter();
    planifierSync();
  }

  // ---------- synchronisation (Firebase) ----------
  const CLE_SYNC = CLE + ".sync";
  try { // migration : l'ancienne session de batch (locale) rejoint les données synchronisées
    const ancien = JSON.parse(localStorage.getItem(CLE_BATCH) || "null");
    if (ancien && !donnees.batch.items.length) { donnees.batch = L.nettoyerBatch(ancien); ecrireLocal(); }
    localStorage.removeItem(CLE_BATCH);
  } catch (e) {}
  (async () => { // une seule fois par version : met le pack de départ à jour (apéritifs, recettes de fêtes…)
    try {
      if (localStorage.getItem("graillebien.pack.maj7")) return;
      if (Object.keys(donnees.recettes).some((id) => id.startsWith("d-"))) {
        const r = await fetch("recettes-depart.json"); if (!r.ok) return;
        if (L.majPack(donnees, await r.json())) { sauver(); rendre(); }
      }
      localStorage.setItem("graillebien.pack.maj7", "1");
    } catch (e) {}
  })();
  const sync = Sync.creer({
    config: window.GRAILLEBIEN_FIREBASE,
    stockage: {
      lire() { try { return JSON.parse(localStorage.getItem(CLE_SYNC)) || {}; } catch (_) { return {}; } },
      ecrire(e) { try { localStorage.setItem(CLE_SYNC, JSON.stringify(e)); } catch (_) {} },
    },
    lireDonnees: () => donnees,
    ecrireDonnees: (d, change) => {
      donnees = d;
      if (change) { ecrireLocal(); rafraichirApresSync(); }
    },
  });
  function rafraichirApresSync() {
    const a = document.activeElement;
    const saisie = a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName);
    if (saisie || document.querySelector("dialog[open]") || (etat.vue === "recettes" && etat.edition)) return;
    rendre();
  }
  let minuteur = null;
  function planifierSync() {
    clearTimeout(minuteur);
    minuteur = setTimeout(lancerSync, 1500);
  }
  async function lancerSync(manuel) {
    const r = await sync.synchroniser(manuel === true);
    if (manuel === true) {
      if (r.ok) toast(r.change ? "Synchronisé : des modifications sont arrivées." : "Synchronisé.");
      else toast(r.erreur || "Synchronisation impossible.");
    }
    if (etat.vue === "reglages") rafraichirApresSync();
    return r;
  }

  // ---------- état ----------
  const etat = { vue: "batch", edition: null, liste: etatListe(), selecteur: null, aCreer: false, batchOnglet: "choix" };

  // ---------- utilitaires DOM ----------
  function h(tag, attrs, ...enfants) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === "class") el.className = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "value") el.value = v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const e of enfants.flat()) if (e !== null && e !== undefined && e !== false) el.append(e.nodeType ? e : document.createTextNode(e));
    return el;
  }
  function toast(msg) {
    const t = document.getElementById("toast");
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast.t);
    toast.t = setTimeout(() => (t.hidden = true), 2600);
  }
  const recettesTriees = () =>
    Object.entries(donnees.recettes).sort((a, b) => a[1].nom.localeCompare(b[1].nom, "fr"));

  // ---------- rendu ----------
  const main = document.getElementById("vue");
  function rendre() {
    document.querySelectorAll("nav button").forEach((b) => b.setAttribute("aria-current", b.dataset.vue === etat.vue ? "page" : "false"));
    main.replaceChildren(etat.selecteur ? vueSelecteur() : ({ recettes: vueRecettes, courses: vueCourses, batch: vueBatch, reglages: vueReglages })[etat.vue]());
    main.scrollTop = etat.selecteur ? 0 : (rendre.defiler || 0);
    rendre.defiler = 0;
  }

  // ----- batch cooking -----
  const heureTexte = (depart, plus) => {
    const [h0, m0] = String(depart || "09:00").split(":").map((x) => parseInt(x, 10) || 0);
    const t = (h0 * 60 + m0 + plus) % 1440;
    return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
  };
  function vueBatch() {
    const b = donnees.batch;
    b.items = b.items.filter((it) => donnees.recettes[it.recette]);
    const plan = L.planBatch(donnees, b.items, { exclus: b.exclus || {} });
    const majBatch = () => { sauver(); rendre(); };
    const onglets = h("div", { class: "onglets" }, ...[["choix", "Choisir les recettes"], ["cuisine", "Cuisiner"]].map(([k, t]) =>
      h("button", { class: "puce" + (etat.batchOnglet === k ? " actif" : ""), "aria-pressed": String(etat.batchOnglet === k), onclick: () => { etat.batchOnglet = k; majBatch(); } }, t)));
    const entete = h("div", { class: "entete" },
      h("button", { class: "lien", onclick: () => { if (confirm("Recommencer une session vide ? Les articles ajoutés à la main dans Courses sont conservés.")) { donnees.batch = L.batchVide(); majBatch(); } } }, "Recommencer"));
    const racine = h("div", { class: "vue" }, entete, h("h3", {}, "🍳 Session de batch cooking"), onglets);
    if (etat.batchOnglet === "choix") {
      racine.append(h("p", { class: "aide" }, "Choisissez les recettes à cuisiner d'un coup. Le nombre indique pour combien de personnes vous cuisinez : mettez-en plus pour congeler le surplus (bouton ×2)."));
      if (!Object.keys(donnees.recettes).length) {
        racine.append(h("div", { class: "vide" }, h("p", {}, "Votre bibliothèque est vide."),
          h("button", { class: "bouton", onclick: ajouterPack }, "Ajouter les recettes de départ"),
          h("button", { class: "bouton secondaire", onclick: () => { etat.vue = "recettes"; etat.edition = nouvelleRecette(); rendre(); } }, "Créer une recette")));
        return racine;
      }
      if (!b.items.length) racine.append(h("p", { class: "vide" }, "Aucune recette pour l'instant."));
      b.items.forEach((it, i) => {
        const r = donnees.recettes[it.recette];
        racine.append(h("div", { class: "lot" },
          h("span", { class: "texte" }, h("strong", {}, `${r.emoji ? r.emoji + " " : ""}${r.nom}`), h("small", {}, infosRecette(r))),
          h("span", { class: "pas" },
            h("button", { class: "ico petit", "aria-label": "Moins", onclick: () => { it.portions = Math.max(1, it.portions - 1); majBatch(); } }, "−"),
            h("span", {}, `${it.portions} pers.`),
            h("button", { class: "ico petit", "aria-label": "Plus", onclick: () => { it.portions = Math.min(100, it.portions + 1); majBatch(); } }, "+"),
            h("button", { class: "ico petit", "aria-label": "Doubler", onclick: () => { it.portions = Math.min(100, it.portions * 2); majBatch(); } }, "×2"),
            h("button", { class: "ico petit", "aria-label": `Retirer ${r.nom}`, onclick: () => { b.items.splice(i, 1); majBatch(); } }, "✕"))));
      });
      racine.append(h("button", { class: "bouton", onclick: () => ouvrirSelecteur({
        titre: "Ajouter à la session",
        choisir: (id) => { b.items.push({ recette: id, portions: donnees.convives_defaut }); sauver(); fermerSelecteur(); },
      }) }, "+ Ajouter une recette"));
      if (plan.taches.length) racine.append(resumeBatch(plan),
        h("button", { class: "bouton secondaire", onclick: () => { etat.vue = "courses"; rendre(); } }, "🛒 Voir la liste de courses"));
      return racine;
    }
    if (!plan.taches.length) { racine.append(h("p", { class: "vide" }, "Choisissez d'abord des recettes.")); return racine; }
    // onglet « Cuisiner »
    racine.append(resumeBatch(plan),
      h("label", {}, "Heure de début", h("input", { type: "time", value: b.depart, onchange: (e) => { b.depart = e.target.value || "09:00"; majBatch(); } })));
    const actives = plan.communes.filter((c) => !c.exclu);
    if (plan.communes.length) {
      const bloc = h("section", { class: "tache commun" }, h("h3", {}, "Étapes communes"),
        h("small", {}, "Faites-les une seule fois pour plusieurs recettes, puis répartissez."));
      for (const c of plan.communes) {
        const fait = !!b.faits[c.cle];
        const detail = c.parts.map((p) => `${p.nom}${p.texte ? " : " + p.texte : ""}`).join(" · ");
        bloc.append(h("div", { class: c.exclu ? "exclu" : "" },
          c.exclu ? h("span", { class: "nom" }, `${c.ingredient} (non regroupé)`) :
          h("label", { class: "article" },
            h("input", { type: "checkbox", checked: fait, onchange: (ev) => { if (ev.target.checked) b.faits[c.cle] = true; else delete b.faits[c.cle]; majBatch(); } }),
            h("span", { class: "nom" }, `${c.revenir ? c.geste + " puis faire " + c.action : c.geste} : ${c.ingredient}`), h("span", { class: "qte" }, c.total)),
          c.exclu ? null : h("small", {}, `${c.revenir ? "Réservez, puis répartissez" : "À répartir"} : ${detail}`),
          h("button", { class: "lien", onclick: () => { b.exclus = b.exclus || {}; if (c.exclu) delete b.exclus[c.ingredient]; else b.exclus[c.ingredient] = true; majBatch(); } },
            c.exclu ? "Regrouper de nouveau" : "Ne pas regrouper")));
      }
      racine.append(bloc);
    }
    const clesFaites = new Set(actives.filter((c) => b.faits[c.cle]).map((c) => c.ingredient));
    plan.taches.forEach((x, i) => {
      const fait = !!b.faits[x.id];
      racine.append(h("section", { class: "tache" + (fait ? " fait" : "") },
        h("label", { class: "article" },
          h("input", { type: "checkbox", checked: fait, onchange: (ev) => { if (ev.target.checked) b.faits[x.id] = true; else delete b.faits[x.id]; majBatch(); } }),
          h("span", { class: "nom" }, `${i + 1}. ${x.emoji ? x.emoji + " " : ""}${x.nom}`), h("span", { class: "qte" }, `${x.portions} pers.`)),
        h("p", { class: "horaire" }, x.sansTemps ? `À faire à partir de ${heureTexte(b.depart, x.debut)}` :
          `${heureTexte(b.depart, x.debut)} : préparer${x.actif ? ` (${dureeTexte(x.actif)})` : ""}` +
          (x.passif ? ` → laisser cuire ${dureeTexte(x.passif)} → prêt vers ${heureTexte(b.depart, x.pret)}` : ` → prêt vers ${heureTexte(b.depart, x.pret)}`) +
          (x.repos ? `, puis ${dureeTexte(x.repos)} de repos au frais` : "")),
        x.congele ? h("small", { class: "etiquettes" }, "Se congèle : pensez aux boîtes ou sachets") : null,
        h("details", {}, h("summary", {}, "Étapes"), h("ol", {}, ...x.etapesInfo.map((e) => {
          // Chaque proposition est barrée seulement si ses propres ingrédients ont été traités en commun.
          const faite = (c) => c.revenir.length && c.revenir.every((k) => clesFaites.has(k) && actives.some((g) => g.ingredient === k && g.revenir));
          const morceaux = [];
          e.clauses.forEach((c, k) => {
            if (k) morceaux.push(" ");
            morceaux.push(faite(c) ? h("span", { class: "deja" }, "✓ " + c.texte) : c.texte);
          });
          return h("li", {}, ...morceaux);
        })))));
    });
    return racine;
  }
  function resumeBatch(plan) {
    return h("div", { class: "resume" },
      h("strong", {}, `Durée estimée : ${dureeTexte(plan.duree)}`),
      h("small", {}, `dont ${dureeTexte(plan.tempsActif)} de travail actif, le reste cuit pendant que vous continuez. Les temps de repos au frais ne sont pas comptés.`),
      plan.nbFour > 1 ? h("small", {}, `⚠ ${plan.nbFour} recettes utilisent le four : vérifiez qu'elles tiennent ensemble ou enchaînez-les.`) : null);
  }

  // ----- recettes -----
  function nouvelleRecette() {
    return { id: null, nom: "", emoji: "", image: "", categorie: "", cuisine: "", difficulte: 0, budget: 0, prep: 0, cuisson: 0, attente: 0, tags: [], portions: donnees.convives_defaut, ingredients: [], notes: "" };
  }
  function vueRecettes() {
    return etat.edition ? vueEditeur() : etat.aCreer ? vueACreer() : vueListeRecettes();
  }
  const NIV_DIFF = ["", "Facile", "Moyen", "Difficile"];
  const NIV_BUDGET = ["", "€", "€€", "€€€"];
  const dureeTexte = (m) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? String(m % 60).padStart(2, "0") : ""}` : `${m} min`);
  const EMOJI_CAT = { Plat: "🍽️", Entrée: "🥗", Apéritif: "🥂", Accompagnement: "🥔", Dessert: "🍰", Goûter: "🍪" };
  const TEINTES = { Plat: "#f4d9b8", Entrée: "#cfe6c4", Apéritif: "#f6e3b0", Accompagnement: "#e8e2b5", Dessert: "#f3c9d2", Goûter: "#e5d3f0", "": "#e3e0d6" };
  function vignette(r, grande) {
    const cl = "vignette" + (grande ? " grande" : "");
    if (r.image) return h("img", { class: cl, src: r.image, alt: "" });
    return h("span", { class: cl, "aria-hidden": "true", style: `background:${TEINTES[r.categorie] || TEINTES[""]}` }, r.emoji || EMOJI_CAT[r.categorie] || "🍴");
  }
  /** Réduit une photo (JPEG 560 px max) pour rester léger : stockage du téléphone et synchro. */
  function reduirePhoto(fichier) {
    return new Promise((ok, ko) => {
      const url = URL.createObjectURL(fichier), img = new Image();
      img.onload = () => {
        const k = Math.min(1, 560 / Math.max(img.width, img.height));
        const c = h("canvas", { width: Math.round(img.width * k), height: Math.round(img.height * k) });
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url); ok(c.toDataURL("image/jpeg", 0.65));
      };
      img.onerror = () => { URL.revokeObjectURL(url); ko(new Error("image")); };
      img.src = url;
    });
  }
  function infosRecette(r) {
    const t = L.tempsTotal(r);
    return [r.categorie, NIV_DIFF[r.difficulte], NIV_BUDGET[r.budget], t ? dureeTexte(t) : "", `pour ${r.portions}`].filter(Boolean).join(" · ");
  }
  /** Recherche + filtres + liste de cartes, partagés par l'onglet Recettes et le sélecteur du batch.
   *  st = { recherche, filtres, ouvert } ; opts = { clic(id, r), vide(saisie) -> nœuds, apres(actif) }. */
  /** Carte de sélecteur : un clic sur la recette la déplie, le bouton de droite la choisit. */
  function carteChoix(id, r, choisir) {
    const detail = h("div", { class: "detail", hidden: true },
      h("p", { class: "aide" }, "Pour " + (r.portions || "?") + " personnes"),
      h("ul", { class: "ing-liste" }, ...(r.ingredients || []).map((i) => h("li", {}, (i.qte ? L.afficherQte(i.qte, i.unite) + " " : "") + i.nom))),
      r.notes ? h("ol", {}, ...String(r.notes).split("\n").map((x) => x.trim()).filter(Boolean).map((x) => h("li", {}, x))) : null);
    const entete = h("button", { class: "carte", "aria-expanded": "false", onclick: () => {
      detail.hidden = !detail.hidden; entete.setAttribute("aria-expanded", String(!detail.hidden)); item.classList.toggle("ouvert", !detail.hidden);
    } }, vignette(r), h("span", { class: "texte" }, h("strong", {}, r.nom), h("small", {}, infosRecette(r)),
      (r.tags || []).length ? h("small", { class: "etiquettes" }, r.tags.join(" · ")) : null));
    const item = h("div", { class: "item-choix" },
      h("div", { class: "rangee" }, entete,
        h("button", { class: "bouton petit choisir", "aria-label": `Choisir ${r.nom}`, onclick: () => choisir(id, r) }, "Choisir")),
      detail);
    return item;
  }

  /** Colonne de lettres à droite : un appui ou un glissement du doigt amène à la lettre. */
  function indexAlphabetique() {
    const bulle = h("span", { class: "bulle", hidden: true, "aria-hidden": "true" });
    const index = h("div", { class: "index-lettres", role: "navigation", "aria-label": "Aller à une lettre", hidden: true });
    let titres = new Map(), derniere = "";
    const aller = (l) => {
      const t = titres.get(l);
      if (!t || l === derniere) return;
      derniere = l; bulle.textContent = l; bulle.hidden = false;
      t.scrollIntoView({ block: "start" });
    };
    const sous = (ev) => { const b = document.elementFromPoint(index.getBoundingClientRect().left + 10, ev.clientY); if (b && b.dataset && b.dataset.lettre) aller(b.dataset.lettre); };
    index.addEventListener("pointerdown", (ev) => { derniere = ""; try { index.setPointerCapture(ev.pointerId); } catch (_) {} sous(ev); });
    index.addEventListener("pointermove", (ev) => { if (ev.buttons || ev.pointerType === "touch") sous(ev); });
    for (const t of ["pointerup", "pointercancel"]) index.addEventListener(t, () => { derniere = ""; bulle.hidden = true; });
    const majIndex = (presentes, n) => {
      titres = presentes; index.hidden = n < 15 || presentes.size < 3;
      index.replaceChildren(...[...titres.keys()].map((l) => h("button", { "data-lettre": l, "aria-label": `Recettes en ${l}`,
        onclick: (ev) => { if (!ev.detail) { derniere = ""; aller(l); bulle.hidden = true; } } }, l)), bulle);
    };
    return { index, majIndex };
  }

  function blocListe(st, opts) {
    const liste = h("div", { class: "liste" });
    const compte = h("p", { class: "aide compte" });
    const { index, majIndex } = indexAlphabetique();
    const f = st.filtres;
    const nbFiltres = () => [f.categorie, f.difficulteMax, f.budgetMax, f.tempsMax].filter(Boolean).length + f.tags.length;
    const collectionsDuGenre = () => L.compterCollections(recettesTriees().filter(([, r]) => st.genre === "tout" || L.genreDe(r) === st.genre));
    const remplir = () => {
      liste.replaceChildren();
      const toutes = recettesTriees();
      const items = L.filtrerRecettes(toutes, { ...f, q: st.recherche, collection: st.collection, genre: st.genre });
      compte.textContent = toutes.length ? `${items.length} recette${items.length > 1 ? "s" : ""} sur ${toutes.length}` : "";
      const saisie = st.recherche.trim();
      if (!items.length) {
        liste.append(h("p", { class: "vide" }, toutes.length ? "Aucune recette ne correspond." : "Aucune recette pour l'instant. Ajoutez les recettes de départ dans Réglages, ou créez la vôtre.",
          ...(opts.vide ? opts.vide(saisie) : [])));
      }
      let lettre = "";
      const presentes = new Map();
      for (const [id, r] of items) {
        const l = L.lettreDe(r.nom);
        if (l !== lettre && !presentes.has(l)) { lettre = l; const t = h("h4", { class: "lettre" }, l); presentes.set(l, t); liste.append(t); }
        if (opts.choisir) { liste.append(carteChoix(id, r, opts.choisir)); continue; }
        liste.append(h("button", { class: "carte", onclick: () => opts.clic(id, r) },
          vignette(r), h("span", { class: "texte" }, h("strong", {}, r.nom), h("small", {}, infosRecette(r)),
            (r.tags || []).length ? h("small", { class: "etiquettes" }, r.tags.join(" · ")) : null)));
      }
      majIndex(presentes, items.length);
      if (opts.apres) opts.apres(!!saisie || nbFiltres() > 0);
    };
    const choix = (cle, titre, options) => h("label", {}, titre,
      h("select", { onchange: (e) => { f[cle] = parseInt(e.target.value, 10) || 0; remplir(); majBouton(); } },
        ...options.map(([v, t]) => h("option", { value: v, selected: f[cle] === v }, t))));
    const panneau = h("div", { class: "filtres", hidden: !st.ouvert },
      h("label", {}, "Type", h("select", { onchange: (e) => { f.categorie = e.target.value; remplir(); majBouton(); } },
        ...[["", "Tous"], ...L.CATEGORIES.map((c) => [c, c])].map(([v, t]) => h("option", { value: v, selected: f.categorie === v }, t)))),
      choix("difficulteMax", "Difficulté", [[0, "Toutes"], [1, "Facile"], [2, "Moyen ou moins"]]),
      choix("budgetMax", "Budget", [[0, "Tous"], [1, "€ : économique"], [2, "€€ ou moins"]]),
      choix("tempsMax", "Temps (prép. + cuisson)", [[0, "Peu importe"], [20, "20 min max"], [30, "30 min max"], [45, "45 min max"], [60, "1 h max"]]),
      h("div", { class: "puces" }, ...L.ETIQUETTES.map((t) => {
        const b = h("button", { class: "puce" + (f.tags.includes(t) ? " actif" : ""), "aria-pressed": String(f.tags.includes(t)),
          onclick: () => { f.tags = f.tags.includes(t) ? f.tags.filter((x) => x !== t) : [...f.tags, t]; b.classList.toggle("actif"); b.setAttribute("aria-pressed", String(f.tags.includes(t))); remplir(); majBouton(); } }, t);
        return b;
      })),
      h("button", { class: "bouton secondaire petit", onclick: () => { Object.assign(f, { categorie: "", difficulteMax: 0, budgetMax: 0, tempsMax: 0, tags: [] }); st.collection = "tout"; st.genre = "tout"; rendre(); } }, "Tout réinitialiser"));
    const bouton = h("button", { class: "bouton secondaire petit", onclick: () => { st.ouvert = !st.ouvert; panneau.hidden = !st.ouvert; } });
    const majBouton = () => { bouton.textContent = nbFiltres() ? `Filtres (${nbFiltres()})` : "Filtres"; };
    majBouton();
    const champ = h("input", { type: "search", placeholder: "Rechercher (nom ou ingrédient)", value: st.recherche, "aria-label": "Rechercher une recette",
      oninput: (e) => { st.recherche = e.target.value; remplir(); } });
    // onglets de collections (défilement horizontal) + bouton « Surprends-moi »
    const genres = h("div", { class: "genres", role: "tablist" });
    const onglets = h("div", { class: "collections", role: "tablist" });
    const dessinerOnglets = () => {
      const toutes = recettesTriees();
      if (!collectionsDuGenre().some((c) => c.id === st.collection)) st.collection = "tout";
      genres.replaceChildren(...[{ id: "tout", nom: "Tout", emoji: "" }, ...L.GENRES].map((g) => {
        const n = g.id === "tout" ? toutes.length : toutes.filter(([, r]) => L.genreDe(r) === g.id).length;
        return h("button", { class: "genre" + (st.genre === g.id ? " actif" : ""), role: "tab", "aria-selected": String(st.genre === g.id),
          onclick: () => { st.genre = g.id; dessinerOnglets(); remplir(); } },
          g.emoji ? h("span", { class: "g-emoji", "aria-hidden": "true" }, g.emoji) : null, h("strong", {}, g.nom), h("small", {}, String(n)));
      }));
      onglets.replaceChildren(...collectionsDuGenre().map((c) => h("button", { class: "coll" + (st.collection === c.id ? " actif" : ""), role: "tab", "aria-selected": String(st.collection === c.id),
        onclick: () => { st.collection = c.id; dessinerOnglets(); remplir(); onglets.querySelector(".actif").scrollIntoView({ inline: "center", block: "nearest" }); } },
        h("span", { "aria-hidden": "true" }, c.emoji), " " + c.nom, h("small", {}, String(c.n)))));
    };
    dessinerOnglets();
    const surprise = h("button", { class: "bouton secondaire petit surprise-btn", onclick: () => {
      const cartes = [...liste.querySelectorAll(".carte")];
      if (!cartes.length) { toast("Rien à tirer au sort ici."); return; }
      const c = cartes[Math.floor(Math.random() * cartes.length)];
      liste.querySelectorAll(".surprise").forEach((x) => x.classList.remove("surprise"));
      const item = c.closest(".item-choix") || c;
      item.classList.add("surprise");
      item.scrollIntoView({ block: "center", behavior: "smooth" });
      toast("🎲 Et si on tentait : " + (c.querySelector("strong") || {}).textContent + " ?");
      if (c.closest(".item-choix") && c.getAttribute("aria-expanded") === "false") c.click();
    } }, "🎲 Surprends-moi");
    remplir();
    return { haut: h("div", {}, genres, onglets, h("div", { class: "barre-recherche" }, champ, bouton), panneau), compte: h("div", { class: "ligne-compte" }, compte, surprise), liste, index };
  }

  function vueListeRecettes() {
    const st = etat.liste;
    const { haut, compte, liste, index } = blocListe(st, {
      clic: (id, r) => { etat.edition = { id, nom: r.nom, emoji: r.emoji || "", image: r.image || "", categorie: r.categorie || "", cuisine: r.cuisine || "", difficulte: r.difficulte || 0, budget: r.budget || 0, prep: r.prep || 0, cuisson: r.cuisson || 0, attente: r.attente || 0, tags: [...(r.tags || [])], portions: r.portions, notes: r.notes, ingredients: r.ingredients.map((i) => ({ ...i })) }; rendre(); },
      vide: (saisie) => saisie ? [
        h("button", { class: "bouton", onclick: () => {
          const neuf = L.ajouterACreer(donnees, saisie);
          if (neuf) sauver();
          st.recherche = ""; toast(neuf ? "Ajoutée à la liste « À créer »." : "Déjà dans la liste « À créer »."); rendre();
        } }, `Ajouter « ${saisie} » aux recettes à créer`),
        h("button", { class: "bouton secondaire", onclick: () => {
          etat.edition = { ...nouvelleRecette(), nom: saisie[0].toUpperCase() + saisie.slice(1) };
          st.recherche = ""; rendre();
        } }, "La créer moi-même")] : [],
    });
    const nbACreer = Object.keys(donnees.a_creer).length;
    return h("div", { class: "vue avec-index" }, index, haut,
      h("button", { class: "bouton secondaire petit", onclick: () => { etat.aCreer = true; rendre(); } }, `Recettes à créer${nbACreer ? ` (${nbACreer})` : ""}`),
      compte, liste,
      h("button", { class: "bouton flottant", onclick: () => { etat.edition = nouvelleRecette(); rendre(); } }, "+ Nouvelle recette"));
  }

  // ----- sélecteur de recette (batch) : même liste que l'onglet Recettes, en plein écran -----
  function lireRecents() {
    try { return (JSON.parse(localStorage.getItem(CLE_RECENTS) || "[]") || []).filter((id) => donnees.recettes[id]).slice(0, 8); } catch (e) { return []; }
  }
  function noterRecent(id) {
    try { localStorage.setItem(CLE_RECENTS, JSON.stringify([id, ...lireRecents().filter((x) => x !== id)].slice(0, 12))); } catch (e) {}
  }
  /** opts = { titre, courant (id ou undefined), choisir(id), retirer() ou absent } */
  function ouvrirSelecteur(opts) {
    etat.selecteur = { ...opts, st: etatListe(), defiler: main.scrollTop };
    rendre();
  }
  function fermerSelecteur() {
    const defiler = etat.selecteur ? etat.selecteur.defiler : 0;
    etat.selecteur = null;
    rendre.defiler = defiler;
    rendre();
  }
  function vueSelecteur() {
    const sel = etat.selecteur;
    const recents = lireRecents().filter((id) => id !== sel.courant);
    const zoneRecents = h("section", { class: "recents" }, h("h3", {}, "Récemment choisies"),
      ...recents.map((id) => carteChoix(id, donnees.recettes[id], () => { noterRecent(id); sel.choisir(id); })));
    zoneRecents.hidden = !recents.length;
    const { haut, compte, liste, index } = blocListe(sel.st, {
      choisir: (id) => { noterRecent(id); sel.choisir(id); },
      apres: (actif) => { zoneRecents.hidden = actif || !recents.length; },
    });
    return h("div", { class: "vue avec-index" }, index,
      h("div", { class: "entete" }, h("button", { class: "lien retour", onclick: fermerSelecteur }, "‹ Annuler"),
        sel.retirer ? h("button", { class: "lien", onclick: sel.retirer }, "Retirer cette recette") : null),
      h("h3", {}, sel.titre),
      sel.courant && donnees.recettes[sel.courant] ? h("p", { class: "aide" }, `Actuellement : ${donnees.recettes[sel.courant].nom}`) : null,
      haut, zoneRecents, compte, liste);
  }

  function vueACreer() {
    const ul = h("ul", { class: "ingredients" });
    const remplir = () => {
      ul.replaceChildren();
      const entrees = Object.entries(donnees.a_creer);
      if (!entrees.length) ul.append(h("li", { class: "vide" }, "Rien pour l'instant. Tapez un nom ci-dessous, ou cherchez une recette qui n'existe pas encore."));
      for (const [id, x] of entrees) ul.append(h("li", {},
        h("span", { class: "ing" }, h("span", {}, x.nom), x.note ? h("small", {}, x.note) : null),
        h("button", { class: "ico petit", "aria-label": `Retirer ${x.nom}`, onclick: () => { delete donnees.a_creer[id]; sauver(); remplir(); majCompte(); } }, "✕")));
    };
    const compte = h("h3", {});
    const majCompte = () => { const n = Object.keys(donnees.a_creer).length; compte.textContent = `Recettes à créer (${n})`; };
    const champ = h("input", { type: "text", placeholder: "Ex. Paella royale", "aria-label": "Nom de la recette à créer" });
    const note = h("input", { type: "text", placeholder: "Précision facultative (ex. sans fruits de mer)", "aria-label": "Précision" });
    const ajouter = () => {
      const v = champ.value.trim();
      if (!v) return;
      if (L.ajouterACreer(donnees, v)) {
        if (note.value.trim()) { const id = Object.keys(donnees.a_creer).pop(); donnees.a_creer[id].note = note.value.trim(); }
        sauver(); champ.value = ""; note.value = ""; remplir(); majCompte();
      } else toast("Déjà dans la liste ou déjà une recette.");
    };
    champ.addEventListener("keydown", (e) => { if (e.key === "Enter") ajouter(); });
    remplir(); majCompte();
    return h("div", { class: "vue" },
      h("button", { class: "lien retour", onclick: () => { etat.aCreer = false; rendre(); } }, "‹ Recettes"),
      compte,
      h("p", { class: "aide" }, "Notez ici les recettes que vous voulez voir apparaître. Quand la liste est prête, copiez-la et collez-la à Claude : il rédige les recettes et les ajoute à l'appli."),
      ul, champ, note,
      h("div", { class: "actions" },
        h("button", { class: "bouton secondaire", onclick: ajouter }, "Ajouter à la liste"),
        h("button", { class: "bouton", onclick: copierACreer }, "Copier la liste")));
  }
  async function copierACreer() {
    const t = L.aCreerEnTexte(donnees);
    if (!t) { toast("La liste est vide."); return; }
    try { await navigator.clipboard.writeText(t); toast("Liste copiée : collez-la à Claude."); }
    catch (e) {
      const z = h("textarea", { readonly: true, rows: 6 }, t);
      document.querySelector(".vue").append(z); z.select(); toast("Sélectionnez et copiez le texte.");
    }
  }

  function vueEditeur() {
    const e = etat.edition;
    const ul = h("ul", { class: "ingredients" });
    const remplirIng = () => {
      ul.replaceChildren();
      if (!e.ingredients.length) ul.append(h("li", { class: "vide" }, "Aucun ingrédient."));
      e.ingredients.forEach((ing, i) => ul.append(h("li", {},
        h("button", { class: "ing", onclick: () => dialogIngredient(ing, (res) => { e.ingredients[i] = res; remplirIng(); }) },
          h("span", {}, ing.nom), h("small", {}, [ing.qte ? L.afficherQte(ing.qte, ing.unite) : "", ing.rayon].filter(Boolean).join(" · "))),
        h("button", { class: "ico petit", "aria-label": `Supprimer ${ing.nom}`, onclick: () => { e.ingredients.splice(i, 1); remplirIng(); } }, "✕"))));
    };
    remplirIng();
    const nom = h("input", { type: "text", value: e.nom, placeholder: "Ex. Gratin dauphinois", oninput: (ev) => (e.nom = ev.target.value) });
    const portions = h("input", { type: "number", min: 1, max: 50, inputmode: "numeric", value: e.portions, oninput: (ev) => (e.portions = ev.target.value) });
    const sel = (cle, options) => h("select", { onchange: (ev) => (e[cle] = parseInt(ev.target.value, 10) || 0) },
      ...options.map((t, i) => h("option", { value: i, selected: (e[cle] || 0) === i }, t || "—")));
    const minutes = (cle) => h("input", { type: "number", min: 0, max: 1440, inputmode: "numeric", value: e[cle] || "", placeholder: "0", oninput: (ev) => (e[cle] = ev.target.value) });
    const cuisine = h("select", { onchange: (ev) => (e.cuisine = ev.target.value) },
      ...[["", "Automatique"], ...L.ORIGINES.map(([id, nom]) => [id, nom])].map(([v, t]) => h("option", { value: v, selected: (e.cuisine || "") === v }, t)));
    const categorie = h("select", { onchange: (ev) => (e.categorie = ev.target.value) },
      ...[["", "—"], ...L.CATEGORIES.map((c) => [c, c])].map(([v, t]) => h("option", { value: v, selected: e.categorie === v }, t)));
    const puces = h("div", { class: "puces" }, ...L.ETIQUETTES.map((t) => {
      const b = h("button", { type: "button", class: "puce" + (e.tags.includes(t) ? " actif" : ""), onclick: () => {
        e.tags = e.tags.includes(t) ? e.tags.filter((x) => x !== t) : [...e.tags, t]; b.classList.toggle("actif"); } }, t);
      return b;
    }));
    const zonePhoto = h("div", { class: "photo" });
    const majPhoto = () => {
      zonePhoto.replaceChildren(vignette(e, true),
        h("div", { class: "actions" },
          h("label", { class: "bouton secondaire petit fichier" }, e.image ? "Changer la photo" : "Ajouter une photo",
            h("input", { type: "file", accept: "image/*", onchange: async (ev) => {
              const f = ev.target.files[0]; ev.target.value = "";
              if (!f) return;
              try { e.image = await reduirePhoto(f); majPhoto(); } catch (x) { toast("Photo illisible."); }
            } })),
          e.image ? h("button", { class: "bouton secondaire petit", onclick: () => { e.image = ""; majPhoto(); } }, "Retirer") : null));
    };
    majPhoto();
    const reconnu = h("small", { class: "reconnu" });
    const majReconnu = () => {
      const cles = [...new Set(L.analyserEtapes({ ingredients: e.ingredients, notes: e.notes }).flatMap((x) => x.revenir))];
      reconnu.textContent = cles.length ? "Reconnu pour le batch cooking : faire revenir " + cles.join(", ") : "Aucune cuisson d'oignon, ail, etc. reconnue (écrivez par ex. « Faire revenir l'oignon et l'ail »).";
    };
    const notes = h("textarea", { rows: 4, placeholder: "Préparation, astuces…", oninput: (ev) => { e.notes = ev.target.value; majReconnu(); } }, e.notes);
    majReconnu();
    return h("div", { class: "vue editeur" },
      h("button", { class: "lien retour", onclick: () => { etat.edition = null; rendre(); } }, "‹ Recettes"),
      zonePhoto,
      h("label", {}, "Nom", nom),
      h("label", {}, "Quantités données pour (personnes)", portions),
      h("div", { class: "grille2" },
        h("label", {}, "Type", categorie),
        h("label", {}, "Cuisine", cuisine),
        h("label", {}, "Difficulté", sel("difficulte", NIV_DIFF)),
        h("label", {}, "Budget", sel("budget", ["", "€ économique", "€€ moyen", "€€€ élevé"])),
        h("label", {}, "Préparation (min)", minutes("prep")),
        h("label", {}, "Cuisson (min)", minutes("cuisson")),
        h("label", {}, "Repos / attente (min)", minutes("attente"))),
      puces,
      h("div", { class: "entete" }, h("h3", {}, "Ingrédients"),
        h("button", { class: "bouton petit", onclick: () => dialogIngredient(null, (res) => { e.ingredients.push(res); remplirIng(); }) }, "+ Ajouter")),
      ul,
      h("label", {}, "Notes", notes), reconnu,
      h("div", { class: "actions" },
        h("button", { class: "bouton", onclick: enregistrerRecette }, "Enregistrer"),
        e.id ? h("button", { class: "bouton danger", onclick: supprimerRecette }, "Supprimer") : null));
  }
  function enregistrerRecette() {
    const e = etat.edition;
    if (!e.nom.trim()) { toast("Donnez un nom à la recette."); return; }
    const id = e.id || L.nouvelId();
    donnees.recettes[id] = L.nettoyerRecette({ nom: e.nom.trim(), emoji: e.emoji, image: e.image, categorie: e.categorie, cuisine: e.cuisine, difficulte: e.difficulte, budget: e.budget, prep: e.prep, cuisson: e.cuisson, attente: e.attente, tags: e.tags, portions: Math.max(1, parseInt(e.portions, 10) || 4), notes: e.notes.trim(), ingredients: e.ingredients });
    sauver(); etat.edition = null; toast("Recette enregistrée."); rendre();
  }
  function supprimerRecette() {
    const e = etat.edition;
    if (!confirm(`Supprimer « ${e.nom} » ? Elle sera aussi retirée du batch.`)) return;
    delete donnees.recettes[e.id];
    donnees.batch.items = donnees.batch.items.filter((it) => it.recette !== e.id);
    for (const k of Object.keys(donnees.planning)) if (donnees.planning[k].recette === e.id) delete donnees.planning[k];
    sauver(); etat.edition = null; rendre();
  }

  function dialogIngredient(ing, ok) {
    const dlg = document.getElementById("dlg-ing");
    const f = dlg.querySelector("form");
    f.reset();
    const connus = new Map();
    for (const r of Object.values(donnees.recettes)) for (const i of r.ingredients) connus.set(i.nom.toLowerCase(), i);
    document.getElementById("ing-connus").replaceChildren(...[...connus.values()].map((i) => h("option", { value: i.nom })));
    const sel = (n, vals) => { const s = f.elements[n]; s.replaceChildren(...vals.map((v) => h("option", { value: v }, v || "(sans unité)"))); return s; };
    sel("unite", L.UNITES); sel("rayon", L.RAYONS);
    f.elements.nom.value = ing ? ing.nom : "";
    f.elements.qte.value = ing && ing.qte ? String(ing.qte).replace(".", ",") : "";
    f.elements.unite.value = ing ? ing.unite : "";
    f.elements.rayon.value = ing ? ing.rayon : "Épicerie";
    f.elements.nom.oninput = () => {
      const c = connus.get(f.elements.nom.value.trim().toLowerCase());
      if (c && !ing) { f.elements.rayon.value = c.rayon; f.elements.unite.value = c.unite; }
    };
    f.onsubmit = (ev) => {
      const q = f.elements.qte.value.trim().replace(",", ".");
      if (q && isNaN(Number(q))) { ev.preventDefault(); toast("La quantité doit être un nombre."); return; }
      if (ev.submitter && ev.submitter.value === "annuler") return;
      ok({ nom: f.elements.nom.value.trim(), qte: q ? Number(q) : 0, unite: f.elements.unite.value, rayon: f.elements.rayon.value });
    };
    dlg.showModal();
    f.elements.nom.focus();
  }

  // ----- courses : ingrédients du batch + articles ajoutés à la main -----
  function vueCourses() {
    const courses = L.listeComplete(donnees);
    const maj = () => { rendre.defiler = main.scrollTop; sauver(); rendre(); };
    const nbRec = new Set(donnees.batch.items.filter((it) => donnees.recettes[it.recette]).map((it) => it.recette)).size;
    const tous = courses.flatMap((c) => c.items);
    const racine = h("div", { class: "vue" },
      h("div", { class: "entete" }, h("h3", {}, "🛒 Liste de courses"),
        tous.length ? h("small", { class: "aide" }, `${tous.filter((x) => x.fait).length} / ${tous.length} pris`) : null),
      h("button", { class: "bouton", onclick: () => dialogArticle(null) }, "+ Ajouter un article"),
      h("p", { class: "aide" }, nbRec ? `Comprend les ingrédients de ${nbRec} recette${nbRec > 1 ? "s" : ""} choisie${nbRec > 1 ? "s" : ""} dans Batch.` : "Aucune recette choisie dans Batch pour l'instant."));
    if (!tous.length) {
      racine.append(h("p", { class: "vide" }, "La liste est vide. Choisissez des recettes dans Batch, ou ajoutez ce qu'il vous faut."));
      return racine;
    }
    for (const { rayon, items } of courses) {
      racine.append(h("section", { class: "rayon" }, h("h3", {}, rayon),
        items.map((it) => h("div", { class: "article" + (it.fait ? " fait" : "") },
          h("label", {},
            h("input", { type: "checkbox", checked: it.fait, onchange: (ev) => {
              if (it.manuel) { const a = donnees.articles[it.id]; if (!a) return; if (ev.target.checked) a.fait = true; else delete a.fait; }
              else if (ev.target.checked) donnees.batch.coches[it.cle] = true; else delete donnees.batch.coches[it.cle];
              maj();
            } }),
            h("span", { class: "nom" }, it.nom), h("span", { class: "qte" }, it.texte)),
          it.manuel ? h("button", { class: "ico petit", "aria-label": `Modifier ${it.nom}`, onclick: () => dialogArticle(it.id) }, "✎") : null,
          it.manuel ? h("button", { class: "ico petit", "aria-label": `Retirer ${it.nom}`, onclick: () => { delete donnees.articles[it.id]; maj(); } }, "✕") : null))));
    }
    const faits = Object.keys(donnees.articles).filter((id) => donnees.articles[id].fait);
    racine.append(h("div", { class: "actions" },
      h("button", { class: "bouton", onclick: partagerListe }, "Partager / copier la liste"),
      h("button", { class: "bouton secondaire", disabled: !faits.length, onclick: () => { for (const id of faits) delete donnees.articles[id]; maj(); toast("Articles achetés retirés."); } }, `Vider mes ajouts cochés${faits.length ? ` (${faits.length})` : ""}`),
      h("button", { class: "bouton secondaire", onclick: () => { donnees.batch.coches = {}; for (const a of Object.values(donnees.articles)) delete a.fait; maj(); } }, "Tout décocher")));
    return racine;
  }
  /** Ajout (id absent) ou modification d'un article libre de la liste de courses. */
  function dialogArticle(id) {
    const dlg = document.getElementById("dlg-article"), f = dlg.querySelector("form"), ex = id ? donnees.articles[id] : null;
    const connus = new Map();
    for (const r of Object.values(donnees.recettes)) for (const i of r.ingredients) connus.set(i.nom.toLowerCase(), [i.nom, i.rayon]);
    for (const [rayon, noms] of Object.entries(L.PRODUITS)) for (const n of noms) connus.set(n.toLowerCase(), [n, rayon]);
    document.getElementById("articles-connus").replaceChildren(...[...connus.values()].map(([n]) => h("option", { value: n })));
    f.elements.rayon.replaceChildren(...L.RAYONS.map((v) => h("option", { value: v }, v)));
    dlg.querySelector("h3").textContent = ex ? "Modifier l'article" : "Ajouter aux courses";
    f.querySelector("[value=suite]").hidden = !!ex;
    let choisi = !!ex; // rayon choisi à la main : on n'y touche plus
    const vider = () => { f.elements.nom.value = ""; f.elements.qte.value = ""; f.elements.rayon.value = "Divers"; choisi = false; };
    vider();
    if (ex) { f.elements.nom.value = ex.nom; f.elements.qte.value = ex.qte; f.elements.rayon.value = ex.rayon; choisi = true; }
    f.elements.rayon.onchange = () => { choisi = true; };
    f.elements.nom.oninput = () => { const c = connus.get(f.elements.nom.value.trim().toLowerCase()); if (c && !choisi) f.elements.rayon.value = c[1]; };
    f.onsubmit = (ev) => {
      const action = ev.submitter ? ev.submitter.value : "ok";
      if (action === "annuler") return;
      const a = L.nettoyerArticle({ nom: f.elements.nom.value, qte: f.elements.qte.value, rayon: f.elements.rayon.value, fait: ex && ex.fait });
      if (!a) { ev.preventDefault(); toast("Donnez un nom à l'article."); return; }
      a.nom = a.nom[0].toUpperCase() + a.nom.slice(1);
      donnees.articles[id || L.nouvelId()] = a;
      rendre.defiler = main.scrollTop; sauver(); rendre();
      if (action === "suite") { ev.preventDefault(); vider(); f.elements.nom.focus(); }
      toast(ex ? "Article modifié." : `${a.nom} : ajouté.`);
    };
    dlg.showModal();
    f.elements.nom.focus();
  }
  async function partagerListe() {
    const texte = L.coursesEnTexte(L.listeComplete(donnees));
    if (!texte) { toast("Tout est coché !"); return; }
    try {
      if (navigator.share) { await navigator.share({ title: "Liste de courses", text: texte }); return; }
    } catch (e) { if (e.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(texte); toast("Liste copiée."); }
    catch (e) { toast("Copie impossible sur ce navigateur."); }
  }

  // ----- réglages -----
  function vueReglages() {
    const nbRec = Object.keys(donnees.recettes).length;
    return h("div", { class: "vue" },
      h("section", { class: "bloc" }, h("h3", {}, "Convives par défaut"),
        h("p", { class: "aide" }, "Nombre de personnes proposé pour chaque recette ajoutée au batch."),
        h("input", { type: "number", min: 1, max: 50, inputmode: "numeric", value: donnees.convives_defaut, onchange: (ev) => {
          donnees.convives_defaut = Math.max(1, Math.min(50, parseInt(ev.target.value, 10) || 4)); sauver(); toast("Enregistré."); } })),
      h("section", { class: "bloc" }, h("h3", {}, "Recettes de départ"),
        h("p", { class: "aide" }, "Plus de 1 000 recettes de famille (plats, entrées, accompagnements, desserts, goûters) avec difficulté, budget et temps, pour 4 personnes. Elles s'ajoutent à vos recettes sans rien remplacer, les doublons sont ignorés, et vous pouvez ensuite les modifier. Vous pouvez relancer ce bouton : seules les nouvelles recettes sont ajoutées."),
        h("button", { class: "bouton", onclick: ajouterPack }, "Ajouter les recettes de départ")),
      blocSync(),
      h("section", { class: "bloc" }, h("h3", {}, "Sauvegarde"),
        h("p", { class: "aide" }, `Les données (${nbRec} recette${nbRec > 1 ? "s" : ""}) sont enregistrées dans ce téléphone. Exportez de temps en temps un fichier de sauvegarde : il sert aussi à les passer sur un autre appareil.`),
        h("div", { class: "actions" },
          h("button", { class: "bouton", onclick: exporter }, "Exporter"),
          h("label", { class: "bouton secondaire fichier" }, "Importer et ajouter",
            h("input", { type: "file", accept: "application/json,.json", onchange: (ev) => importer(ev, false) })),
          h("label", { class: "bouton secondaire fichier" }, "Importer et remplacer",
            h("input", { type: "file", accept: "application/json,.json", onchange: (ev) => importer(ev, true) })))),
      h("section", { class: "bloc" }, h("h3", {}, "À propos"),
        h("p", { class: "aide" }, "Graillebien fonctionne hors ligne. Sans synchronisation activée, aucune donnée ne quitte ce téléphone.")));
  }
  function blocSync() {
    const e = sync.etat();
    const bloc = h("section", { class: "bloc", id: "bloc-sync" }, h("h3", {}, "Synchronisation famille"));
    if (!e.configure) {
      bloc.append(h("p", { class: "aide" }, "Partagez recettes, batch et courses entre plusieurs téléphones. Cette fonction sera disponible dès que le projet Firebase sera renseigné dans l'appli."),
        h("p", { class: "etat" }, "○ Non activée"));
      return bloc;
    }
    const actif = Sync.codeValide(e.code);
    if (!actif) {
      const champ = h("input", { type: "text", placeholder: "Code famille", autocomplete: "off", autocapitalize: "none", "aria-label": "Code famille" });
      bloc.append(h("p", { class: "aide" }, "Sur le premier téléphone, créez un code. Sur les autres, saisissez ce même code."),
        h("div", { class: "actions" }, h("button", { class: "bouton", onclick: () => { sync.definirCode(Sync.genererCode()); lancerSync(true); rendre(); } }, "Créer un code")),
        champ,
        h("button", { class: "bouton secondaire", onclick: () => {
          if (!Sync.codeValide(champ.value)) { toast("Ce code est trop court (12 caractères minimum)."); return; }
          sync.definirCode(champ.value); lancerSync(true); rendre();
        } }, "Rejoindre avec ce code"));
      return bloc;
    }
    const code = Sync.normaliserCode(e.code).match(/.{1,4}/g).join("-");
    bloc.append(h("p", { class: "aide" }, "Code famille à saisir sur l'autre téléphone (gardez-le privé) :"),
      h("p", { class: "code" }, code),
      h("p", { class: "etat" + (e.erreur ? " erreur" : "") }, e.erreur ? "⚠ " + e.erreur : e.derniere ? `● Synchronisé à ${new Date(e.derniere).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}` : "● En attente de la première synchronisation"),
      h("div", { class: "actions" },
        h("button", { class: "bouton", onclick: () => lancerSync(true) }, "Synchroniser maintenant"),
        h("button", { class: "bouton secondaire", onclick: () => { if (confirm("Arrêter la synchronisation sur ce téléphone ? Vos données restent ici.")) { sync.desactiver(); rendre(); } } }, "Désactiver")));
    return bloc;
  }

  function exporter() {
    const blob = new Blob([JSON.stringify(donnees, null, 2)], { type: "application/json" });
    const a = h("a", { href: URL.createObjectURL(blob), download: `graillebien-${L.iso(new Date())}.json` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast("Sauvegarde exportée.");
  }
  async function ajouterPack() {
    try {
      const rep = await fetch("recettes-depart.json");
      if (!rep.ok) throw new Error();
      const n = L.ajouterRecettes(donnees, await rep.json());
      sauver();
      toast(n ? `${n} recette${n > 1 ? "s ajoutées" : " ajoutée"}.` : "Ces recettes sont déjà toutes là.");
      rendre();
    } catch (e) { toast("Impossible de charger les recettes (connexion nécessaire la première fois)."); }
  }
  function importer(ev, remplacer) {
    const f = ev.target.files[0];
    if (!f) return;
    const lecteur = new FileReader();
    lecteur.onload = () => {
      try {
        const nouv = L.validerImport(JSON.parse(lecteur.result));
        const n = Object.keys(nouv.recettes).length;
        if (remplacer) {
          if (!confirm(`Remplacer les données actuelles par cette sauvegarde (${n} recette${n > 1 ? "s" : ""}) ?`)) return;
          donnees = nouv; sauver(); toast("Sauvegarde importée.");
        } else {
          const ajoutees = L.ajouterRecettes(donnees, Object.entries(nouv.recettes).map(([id, r]) => ({ ...r, id })));
          if (ajoutees) sauver();
          toast(ajoutees ? `${ajoutees} recette${ajoutees > 1 ? "s ajoutées" : " ajoutée"}.` : "Rien de nouveau à ajouter.");
        }
        rendre();
      } catch (e) { toast(e.message.startsWith("Ce fichier") ? e.message : "Fichier illisible."); }
    };
    lecteur.readAsText(f);
    ev.target.value = "";
  }

  // ---------- démarrage ----------
  document.querySelectorAll("nav button").forEach((b) => b.addEventListener("click", () => {
    etat.selecteur = null;
    if (etat.vue === b.dataset.vue && b.dataset.vue === "recettes") { etat.edition = null; etat.aCreer = false; }
    etat.vue = b.dataset.vue; rendre();
  }));
  rendre();
  // déclencheurs : démarrage, retour en ligne, retour au premier plan, puis toutes les 30 s si l'appli est visible
  lancerSync();
  window.addEventListener("online", () => lancerSync());
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") lancerSync(); });
  setInterval(() => { if (document.visibilityState === "visible") lancerSync(); }, 30000);
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
