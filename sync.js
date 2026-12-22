/* Synchronisation entre appareils via Firebase (REST : authentification anonyme + Firestore).
 * Chaque recette, chaque repas planifié et chaque article coché est un « élément » avec sa date de
 * modification ; en cas de conflit, la modification la plus récente gagne (élément par élément).
 * Les suppressions sont propagées par des marqueurs. Aucun SDK : seulement fetch. */
(function (root) {
  const L = root.Logique || (typeof require !== "undefined" ? require("./logique.js") : null);
  const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

  // ---------- éléments ----------
  /** Aplatit les données en éléments { clé -> valeur }. */
  function aplatir(d, meta) {
    const m = new Map();
    for (const [id, r] of Object.entries(d.recettes)) m.set("r:" + id, r);
    for (const [k, s] of Object.entries(d.planning)) m.set("p:" + k, s);
    for (const k of Object.keys(d.courses_cochees)) m.set("c:" + k, true);
    for (const [id, x] of Object.entries(d.a_creer || {})) m.set("a:" + id, x);
    for (const [id, x] of Object.entries(d.articles || {})) m.set("m:" + id, x);
    const b = d.batch;
    if (b) {
      if (b.items.length) m.set("b:liste", { items: b.items, depart: b.depart });
      for (const [t, o] of [["c", b.coches], ["f", b.faits], ["x", b.exclus]]) for (const k of Object.keys(o)) m.set("g:" + t + "|" + k, true);
    }
    if (d.convives_defaut !== 4 || (meta && meta.cfg)) m.set("cfg", { convives_defaut: d.convives_defaut });
    return m;
  }
  const TYPES = ["r:", "p:", "c:", "a:", "m:", "b:", "g:"];
  const empreinte = (v) => JSON.stringify(v);

  /** Repère les changements locaux depuis la dernière synchro. */
  function scanner(d, meta, maintenant) {
    const actuels = aplatir(d, meta);
    for (const [cle, v] of actuels) {
      const h = empreinte(v), m = meta[cle];
      if (!m || m.supprime || m.h !== h) meta[cle] = { h, maj: maintenant, supprime: false, dirty: true };
    }
    for (const [cle, m] of Object.entries(meta)) {
      if (cle !== "cfg" && !TYPES.includes(cle.slice(0, 2))) continue; // élément d'une version plus récente : ne pas le croire supprimé
      if (!actuels.has(cle) && !m.supprime) meta[cle] = { h: null, maj: maintenant, supprime: true, dirty: true };
    }
  }

  /** Applique un élément distant (ou sa suppression) aux données locales. */
  function appliquer(d, cle, valeur, supprime) {
    const type = cle.slice(0, 2), id = cle.slice(2);
    if (cle === "cfg") {
      if (!supprime && valeur) d.convives_defaut = Math.max(1, Math.min(50, parseInt(valeur.convives_defaut, 10) || 4));
      return;
    }
    if (type === "r:") {
      if (supprime) { delete d.recettes[id]; return; }
      const n = L.nettoyerRecette(valeur);
      if (n) d.recettes[id] = n;
    } else if (type === "p:") {
      if (supprime) delete d.planning[id];
      else if (valeur && typeof valeur.recette === "string") d.planning[id] = { recette: valeur.recette, convives: Math.max(1, parseInt(valeur.convives, 10) || d.convives_defaut) };
    } else if (type === "a:") {
      d.a_creer = d.a_creer || {};
      if (supprime) delete d.a_creer[id];
      else if (valeur && typeof valeur.nom === "string" && valeur.nom.trim()) d.a_creer[id] = { nom: valeur.nom.trim().slice(0, 120), ...(typeof valeur.note === "string" && valeur.note.trim() ? { note: valeur.note.trim().slice(0, 200) } : {}) };
    } else if (type === "m:") {
      d.articles = d.articles || {};
      const a = supprime ? null : L.nettoyerArticle(valeur);
      if (a) d.articles[id] = a; else if (supprime) delete d.articles[id];
    } else if (type === "b:") {
      d.batch = d.batch || L.batchVide();
      if (supprime) { d.batch.items = []; d.batch.depart = "09:00"; }
      else { const n = L.nettoyerBatch(valeur); d.batch.items = n.items; d.batch.depart = n.depart; }
    } else if (type === "g:") {
      d.batch = d.batch || L.batchVide();
      const champ = { c: "coches", f: "faits", x: "exclus" }[id[0]];
      if (champ && id[1] === "|") { if (supprime) delete d.batch[champ][id.slice(2)]; else d.batch[champ][id.slice(2)] = true; }
    } else if (type === "c:") {
      if (supprime) delete d.courses_cochees[id]; else d.courses_cochees[id] = true;
    }
  }

  // ---------- codes famille ----------
  function normaliserCode(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, ""); }
  function codeValide(s) { return /^[a-z0-9]{12,40}$/.test(normaliserCode(s)); }
  function genererCode() {
    const octets = new Uint8Array(20);
    (root.crypto || require("node:crypto").webcrypto).getRandomValues(octets);
    const brut = [...octets].map((o) => ALPHABET[o % ALPHABET.length]).join("");
    return brut.match(/.{4}/g).join("-");
  }

  // ---------- codage des identifiants de documents ----------
  function idDoc(cle) {
    const octets = new TextEncoder().encode(cle);
    let bin = "";
    octets.forEach((o) => (bin += String.fromCharCode(o)));
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  // ---------- client ----------
  function creer(o) {
    const cfg = o.config || {};
    const configure = !!(cfg.apiKey && cfg.projectId);
    const maintenant = o.maintenant || (() => Date.now());
    const f = o.fetch || ((...a) => root.fetch(...a));
    const hotes = cfg.hotes || {};
    const URL_AUTH = hotes.auth || "https://identitytoolkit.googleapis.com";
    const URL_TOKEN = hotes.token || "https://securetoken.googleapis.com";
    const URL_FS = hotes.firestore || "https://firestore.googleapis.com";
    const RACINE = `projects/${cfg.projectId}/databases/(default)/documents`;
    let enCours = null;

    const etat = () => o.stockage.lire();
    const maj = (fn) => { const e = etat(); fn(e); o.stockage.ecrire(e); };

    async function http(url, opts) {
      const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
      const t = ctl && setTimeout(() => ctl.abort(), 15000);
      try {
        const r = await f(url, { ...opts, signal: ctl && ctl.signal });
        if (!r.ok) {
          const e = new Error("HTTP " + r.status);
          e.statut = r.status;
          throw e;
        }
        return await r.json();
      } finally { if (t) clearTimeout(t); }
    }

    async function jeton() {
      const a = etat().auth;
      if (a && a.exp > maintenant() + 60000) return a.idToken;
      const stocker = (idToken, refreshToken, expiresIn) =>
        maj((e) => { e.auth = { idToken, refreshToken, exp: maintenant() + Number(expiresIn) * 1000 }; });
      if (a && a.refreshToken) {
        try {
          const r = await http(`${URL_TOKEN}/v1/token?key=${encodeURIComponent(cfg.apiKey)}`, {
            method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(a.refreshToken)}` });
          stocker(r.id_token, r.refresh_token, r.expires_in);
          return r.id_token;
        } catch (e) { if (e.statut === undefined) throw e; /* jeton refusé : on recrée une session */ }
      }
      const r = await http(`${URL_AUTH}/v1/accounts:signUp?key=${encodeURIComponent(cfg.apiKey)}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ returnSecureToken: true }) });
      stocker(r.idToken, r.refreshToken, r.expiresIn);
      return r.idToken;
    }

    const lire = (doc, res) => {
      const fl = doc.fields || {};
      const cle = fl.cle && fl.cle.stringValue;
      if (!cle) return;
      let valeur = null;
      try { valeur = fl.json && fl.json.stringValue ? JSON.parse(fl.json.stringValue) : null; } catch (_) {}
      res.map.set(cle, { maj: Number((fl.maj && fl.maj.integerValue) || 0), supprime: !!(fl.supprime && fl.supprime.booleanValue), valeur });
      const srv = fl.srv && fl.srv.timestampValue;
      if (srv && (!res.curseur || Date.parse(srv) > Date.parse(res.curseur))) res.curseur = srv;
    };

    /** Lecture complète (toute la collection) ou, si `depuis` est donné, seulement les éléments écrits depuis
     *  (date serveur « srv ») : coûte une lecture par élément renvoyé au lieu de toute la collection. */
    async function lister(code, tk, depuis) {
      const res = { map: new Map(), curseur: "" };
      if (depuis) {
        const r = await http(`${URL_FS}/v1/${RACINE}/familles/${code}:runQuery`, { method: "POST",
          headers: { Authorization: "Bearer " + tk, "Content-Type": "application/json" },
          body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "items" }],
            where: { fieldFilter: { field: { fieldPath: "srv" }, op: "GREATER_THAN", value: { timestampValue: depuis } } },
            orderBy: [{ field: { fieldPath: "srv" }, direction: "ASCENDING" }] } }) });
        for (const x of r || []) if (x.document) lire(x.document, res);
        return res;
      }
      let page = "";
      do {
        const r = await http(`${URL_FS}/v1/${RACINE}/familles/${code}/items?pageSize=300${page ? "&pageToken=" + encodeURIComponent(page) : ""}`,
          { headers: { Authorization: "Bearer " + tk } });
        for (const doc of r.documents || []) lire(doc, res);
        page = r.nextPageToken || "";
      } while (page);
      return res;
    }

    async function envoyer(code, tk, lots) {
      for (let i = 0; i < lots.length; i += 400) {
        const writes = lots.slice(i, i + 400).map(([cle, m, valeur]) => ({
          update: { name: `${RACINE}/familles/${code}/items/${idDoc(cle)}`, fields: {
            cle: { stringValue: cle }, maj: { integerValue: String(m.maj) }, supprime: { booleanValue: !!m.supprime },
            json: { stringValue: m.supprime ? "" : JSON.stringify(valeur) } } },
          updateTransforms: [{ fieldPath: "srv", setToServerValue: "REQUEST_TIME" }] }));
        await http(`${URL_FS}/v1/${RACINE}:commit`, { method: "POST", headers: { Authorization: "Bearer " + tk, "Content-Type": "application/json" }, body: JSON.stringify({ writes }) });
      }
    }

    const DOUZE_HEURES = 12 * 3600 * 1000;
    async function cycle(complet) {
      const code = normaliserCode(etat().code);
      const tk = await jeton();
      const d = o.lireDonnees();
      const meta = etat().meta || {};
      scanner(d, meta, maintenant());
      const e0 = etat();
      // Lecture légère (éléments modifiés depuis la dernière fois) ; lecture complète au premier passage,
      // sur demande, et au moins toutes les 12 h pour rattraper d'éventuels oublis (anciennes versions, horloges).
      const lecteComplete = complet || !e0.curseur || !e0.completLe || maintenant() - e0.completLe > DOUZE_HEURES;
      const lu = await lister(code, tk, lecteComplete ? "" : e0.curseur);
      const distant = lu.map;
      let change = false;
      for (const [cle, r] of distant) {
        const m = meta[cle];
        if (!m || r.maj > m.maj) {
          appliquer(d, cle, r.valeur, r.supprime);
          const v = aplatir(d, meta).get(cle);
          meta[cle] = { h: r.supprime ? null : empreinte(v), maj: r.maj, supprime: r.supprime, dirty: false };
          change = true;
        }
      }
      const actuels = aplatir(d, meta);
      const lots = [];
      for (const [cle, m] of Object.entries(meta)) {
        if (!m.dirty) continue;
        const r = distant.get(cle);
        if (!r || m.maj > r.maj) lots.push([cle, m, actuels.get(cle)]);
        else m.dirty = false;
      }
      await envoyer(code, tk, lots);
      for (const [cle] of lots) meta[cle].dirty = false;
      maj((e) => {
        e.meta = meta; e.derniere = maintenant(); e.erreur = null;
        e.curseur = lu.curseur || (lecteComplete ? new Date(maintenant() - 120000).toISOString() : e.curseur);
        if (lecteComplete) e.completLe = maintenant();
      });
      o.ecrireDonnees(d, change);
      return { ok: true, change, envoyes: lots.length };
    }

    function message(e) {
      if (e.statut === 429) return "Quota gratuit Firebase dépassé pour aujourd'hui : la synchro reprendra d'elle-même (remise à zéro vers 9 h).";
      if (e.statut === 401 || e.statut === 403) return "Accès refusé : vérifiez les règles Firestore et l'authentification anonyme.";
      if (e.statut === 400 || e.statut === 404) return "Configuration Firebase invalide (clé ou projet).";
      return "Pas de connexion : synchronisation reportée.";
    }

    /** Une synchronisation à la fois ; les appels simultanés partagent le même cycle. */
    function synchroniser(complet) {
      if (!configure) return Promise.resolve({ ok: false, raison: "non-configuree" });
      if (!codeValide(etat().code)) return Promise.resolve({ ok: false, raison: "pas-de-code" });
      if (!enCours) {
        enCours = cycle(complet === true).catch((e) => {
          maj((s) => { s.erreur = message(e); });
          return { ok: false, raison: "erreur", erreur: message(e) };
        }).finally(() => { enCours = null; });
      }
      return enCours;
    }

    /** À appeler à chaque modification locale : date le changement au moment où il a lieu. */
    function noter() {
      if (!configure || !codeValide(etat().code)) return;
      maj((e) => { e.meta = e.meta || {}; scanner(o.lireDonnees(), e.meta, maintenant()); });
    }

    return {
      configure, synchroniser, noter,
      etat: () => ({ ...etat(), configure }),
      definirCode(code) { maj((e) => { e.code = normaliserCode(code); e.meta = {}; e.erreur = null; e.derniere = null; e.curseur = null; e.completLe = null; }); },
      desactiver() { maj((e) => { e.code = ""; e.meta = {}; e.erreur = null; e.derniere = null; e.curseur = null; e.completLe = null; }); },
    };
  }

  const API = { creer, aplatir, scanner, appliquer, normaliserCode, codeValide, genererCode, idDoc };
  if (typeof module !== "undefined" && module.exports) module.exports = API; else root.Sync = API;
})(typeof self !== "undefined" ? self : this);
