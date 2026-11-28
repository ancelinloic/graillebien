/* Graillebien : interface. Données en local (localStorage), aucune requête réseau. */
(function () {
  const L = window.Logique;
  const CLE = "graillebien.v1";
  const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

  // ---------- stockage ----------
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
    const r = await sync.synchroniser();
    if (manuel === true) {
      if (r.ok) toast(r.change ? "Synchronisé : des modifications sont arrivées." : "Synchronisé.");
      else toast(r.erreur || "Synchronisation impossible.");
    }
    if (etat.vue === "reglages") rafraichirApresSync();
    return r;
  }

  // ---------- état ----------
  const etat = { vue: "planning", lundi: L.lundiDe(new Date()), recherche: "", edition: null };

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
  const fmtDate = (d) => `${d.getDate()} ${MOIS[d.getMonth()]}`;
  const recettesTriees = () =>
    Object.entries(donnees.recettes).sort((a, b) => a[1].nom.localeCompare(b[1].nom, "fr"));

  // ---------- rendu ----------
  const main = document.getElementById("vue");
  function rendre() {
    document.querySelectorAll("nav button").forEach((b) => b.setAttribute("aria-current", b.dataset.vue === etat.vue ? "page" : "false"));
    main.replaceChildren(({ planning: vuePlanning, recettes: vueRecettes, courses: vueCourses, reglages: vueReglages })[etat.vue]());
    main.scrollTop = 0;
  }

  // ----- planning -----
  function vuePlanning() {
    const fin = L.ajouterJours(etat.lundi, 6);
    const racine = h("div", { class: "vue" });
    racine.append(
      h("div", { class: "semaine" },
        h("button", { class: "ico", "aria-label": "Semaine précédente", onclick: () => { etat.lundi = L.ajouterJours(etat.lundi, -7); rendre(); } }, "‹"),
        h("div", { class: "semaine-titre" }, h("strong", {}, `${fmtDate(etat.lundi)} – ${fmtDate(fin)}`),
          L.iso(etat.lundi) !== L.iso(L.lundiDe(new Date())) ? h("button", { class: "lien", onclick: () => { etat.lundi = L.lundiDe(new Date()); rendre(); } }, "Revenir à cette semaine") : null),
        h("button", { class: "ico", "aria-label": "Semaine suivante", onclick: () => { etat.lundi = L.ajouterJours(etat.lundi, 7); rendre(); } }, "›"))
    );
    if (!Object.keys(donnees.recettes).length) {
      racine.append(h("div", { class: "vide" }, h("p", {}, "Commencez par créer quelques recettes."),
        h("button", { class: "bouton", onclick: () => { etat.vue = "recettes"; etat.edition = nouvelleRecette(); rendre(); } }, "Créer une recette")));
    }
    const aujourdhui = L.iso(new Date());
    for (let j = 0; j < 7; j++) {
      const d = L.ajouterJours(etat.lundi, j);
      racine.append(h("section", { class: "jour" + (L.iso(d) === aujourdhui ? " aujourdhui" : "") },
        h("h3", {}, `${L.JOURS[j]} ${d.getDate()}`),
        L.REPAS.map((nomRepas, r) => ligneRepas(j, r, nomRepas))));
    }
    return racine;
  }
  function ligneRepas(j, r, nomRepas) {
    const cle = L.cleRepas(etat.lundi, j, r);
    const slot = donnees.planning[cle];
    const valide = slot && donnees.recettes[slot.recette];
    const sel = h("select", { "aria-label": `${nomRepas}, repas`, onchange: (e) => {
      if (!e.target.value) delete donnees.planning[cle];
      else donnees.planning[cle] = { recette: e.target.value, convives: (slot && slot.convives) || donnees.convives_defaut };
      sauver(); rendre();
    } },
      h("option", { value: "" }, "—"),
      recettesTriees().map(([id, r]) => h("option", { value: id, selected: valide && slot.recette === id }, r.nom)));
    const nb = valide ? (slot.convives || donnees.convives_defaut) : donnees.convives_defaut;
    const pas = (delta) => () => {
      if (!valide) return;
      slot.convives = Math.max(1, Math.min(50, (slot.convives || donnees.convives_defaut) + delta));
      sauver(); rendre();
    };
    return h("div", { class: "repas" },
      h("span", { class: "repas-nom" }, nomRepas),
      sel,
      h("div", { class: "pas" + (valide ? "" : " inactif") },
        h("button", { "aria-label": "Moins de convives", onclick: pas(-1), disabled: !valide }, "−"),
        h("span", { "aria-label": `${nb} convives` }, `${nb} 👤`),
        h("button", { "aria-label": "Plus de convives", onclick: pas(1), disabled: !valide }, "+")));
  }

  // ----- recettes -----
  function nouvelleRecette() {
    return { id: null, nom: "", portions: donnees.convives_defaut, ingredients: [], notes: "" };
  }
  function vueRecettes() {
    return etat.edition ? vueEditeur() : vueListeRecettes();
  }
  function vueListeRecettes() {
    const liste = h("div", { class: "liste" });
    const remplir = () => {
      const q = etat.recherche.trim().toLowerCase();
      liste.replaceChildren();
      const items = recettesTriees().filter(([, r]) => r.nom.toLowerCase().includes(q));
      if (!items.length) liste.append(h("p", { class: "vide" }, Object.keys(donnees.recettes).length ? "Aucune recette ne correspond." : "Aucune recette pour l'instant."));
      for (const [id, r] of items) {
        liste.append(h("button", { class: "carte", onclick: () => { etat.edition = { id, nom: r.nom, portions: r.portions, notes: r.notes, ingredients: r.ingredients.map((i) => ({ ...i })) }; rendre(); } },
          h("strong", {}, r.nom), h("small", {}, `${r.ingredients.length} ingrédient${r.ingredients.length > 1 ? "s" : ""} · pour ${r.portions}`)));
      }
    };
    const champ = h("input", { type: "search", placeholder: "Rechercher une recette", value: etat.recherche, "aria-label": "Rechercher une recette",
      oninput: (e) => { etat.recherche = e.target.value; remplir(); } });
    remplir();
    return h("div", { class: "vue" }, champ, liste,
      h("button", { class: "bouton flottant", onclick: () => { etat.edition = nouvelleRecette(); rendre(); } }, "+ Nouvelle recette"));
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
    const notes = h("textarea", { rows: 4, placeholder: "Préparation, astuces…", oninput: (ev) => (e.notes = ev.target.value) }, e.notes);
    return h("div", { class: "vue editeur" },
      h("button", { class: "lien retour", onclick: () => { etat.edition = null; rendre(); } }, "‹ Recettes"),
      h("label", {}, "Nom", nom),
      h("label", {}, "Quantités données pour (personnes)", portions),
      h("div", { class: "entete" }, h("h3", {}, "Ingrédients"),
        h("button", { class: "bouton petit", onclick: () => dialogIngredient(null, (res) => { e.ingredients.push(res); remplirIng(); }) }, "+ Ajouter")),
      ul,
      h("label", {}, "Notes", notes),
      h("div", { class: "actions" },
        h("button", { class: "bouton", onclick: enregistrerRecette }, "Enregistrer"),
        e.id ? h("button", { class: "bouton danger", onclick: supprimerRecette }, "Supprimer") : null));
  }
  function enregistrerRecette() {
    const e = etat.edition;
    if (!e.nom.trim()) { toast("Donnez un nom à la recette."); return; }
    const id = e.id || L.nouvelId();
    donnees.recettes[id] = { nom: e.nom.trim(), portions: Math.max(1, parseInt(e.portions, 10) || 4), notes: e.notes.trim(), ingredients: e.ingredients };
    sauver(); etat.edition = null; toast("Recette enregistrée."); rendre();
  }
  function supprimerRecette() {
    const e = etat.edition;
    if (!confirm(`Supprimer « ${e.nom} » ? Elle sera retirée du planning.`)) return;
    delete donnees.recettes[e.id];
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

  // ----- courses -----
  function vueCourses() {
    const courses = L.listeCourses(donnees, etat.lundi);
    const fin = L.ajouterJours(etat.lundi, 6);
    const racine = h("div", { class: "vue" },
      h("div", { class: "semaine" },
        h("button", { class: "ico", "aria-label": "Semaine précédente", onclick: () => { etat.lundi = L.ajouterJours(etat.lundi, -7); rendre(); } }, "‹"),
        h("div", { class: "semaine-titre" }, h("strong", {}, `Courses du ${fmtDate(etat.lundi)} au ${fmtDate(fin)}`)),
        h("button", { class: "ico", "aria-label": "Semaine suivante", onclick: () => { etat.lundi = L.ajouterJours(etat.lundi, 7); rendre(); } }, "›")));
    if (!courses.length) {
      racine.append(h("p", { class: "vide" }, "Rien à acheter : ajoutez des repas dans le planning."));
      return racine;
    }
    for (const { rayon, items } of courses) {
      racine.append(h("section", { class: "rayon" }, h("h3", {}, rayon),
        items.map((it) => h("label", { class: "article" + (donnees.courses_cochees[it.cle] ? " fait" : "") },
          h("input", { type: "checkbox", checked: !!donnees.courses_cochees[it.cle], onchange: (ev) => {
            if (ev.target.checked) donnees.courses_cochees[it.cle] = true; else delete donnees.courses_cochees[it.cle];
            sauver(); rendre();
          } }),
          h("span", { class: "nom" }, it.nom), h("span", { class: "qte" }, it.texte)))));
    }
    racine.append(h("div", { class: "actions" },
      h("button", { class: "bouton", onclick: partagerListe }, "Partager / copier la liste"),
      h("button", { class: "bouton secondaire", onclick: () => {
        const p = L.iso(etat.lundi) + "|";
        for (const k of Object.keys(donnees.courses_cochees)) if (k.startsWith(p)) delete donnees.courses_cochees[k];
        sauver(); rendre();
      } }, "Tout décocher")));
    return racine;
  }
  async function partagerListe() {
    const texte = L.coursesEnTexte(L.listeCourses(donnees, etat.lundi), donnees.courses_cochees);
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
        h("p", { class: "aide" }, "Nombre de personnes proposé pour chaque nouveau repas."),
        h("input", { type: "number", min: 1, max: 50, inputmode: "numeric", value: donnees.convives_defaut, onchange: (ev) => {
          donnees.convives_defaut = Math.max(1, Math.min(50, parseInt(ev.target.value, 10) || 4)); sauver(); toast("Enregistré."); } })),
      blocSync(),
      h("section", { class: "bloc" }, h("h3", {}, "Sauvegarde"),
        h("p", { class: "aide" }, `Les données (${nbRec} recette${nbRec > 1 ? "s" : ""}) sont enregistrées dans ce téléphone. Exportez de temps en temps un fichier de sauvegarde : il sert aussi à les passer sur un autre appareil.`),
        h("div", { class: "actions" },
          h("button", { class: "bouton", onclick: exporter }, "Exporter"),
          h("label", { class: "bouton secondaire fichier" }, "Importer",
            h("input", { type: "file", accept: "application/json,.json", onchange: importer })))),
      h("section", { class: "bloc" }, h("h3", {}, "À propos"),
        h("p", { class: "aide" }, "Graillebien fonctionne hors ligne. Sans synchronisation activée, aucune donnée ne quitte ce téléphone.")));
  }
  function blocSync() {
    const e = sync.etat();
    const bloc = h("section", { class: "bloc", id: "bloc-sync" }, h("h3", {}, "Synchronisation famille"));
    if (!e.configure) {
      bloc.append(h("p", { class: "aide" }, "Partagez recettes, planning et courses entre plusieurs téléphones. Cette fonction sera disponible dès que le projet Firebase sera renseigné dans l'appli."),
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
  function importer(ev) {
    const f = ev.target.files[0];
    if (!f) return;
    const lecteur = new FileReader();
    lecteur.onload = () => {
      try {
        const nouv = L.validerImport(JSON.parse(lecteur.result));
        const n = Object.keys(nouv.recettes).length;
        if (!confirm(`Remplacer les données actuelles par cette sauvegarde (${n} recette${n > 1 ? "s" : ""}) ?`)) return;
        donnees = nouv; sauver(); toast("Sauvegarde importée."); rendre();
      } catch (e) { toast(e.message.startsWith("Ce fichier") ? e.message : "Fichier illisible."); }
    };
    lecteur.readAsText(f);
    ev.target.value = "";
  }

  // ---------- démarrage ----------
  document.querySelectorAll("nav button").forEach((b) => b.addEventListener("click", () => {
    if (etat.vue === b.dataset.vue && b.dataset.vue === "recettes") etat.edition = null;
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
