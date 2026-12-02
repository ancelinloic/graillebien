// Faux Firebase (auth anonyme + Firestore REST) en mémoire, pour les tests.
function creerFaux() {
  const docs = new Map(); // chemin -> {fields}
  const jetons = new Map();
  const stats = { signUp: 0, refresh: 0, list: 0, commit: 0, query: 0, lus: 0, refuser: false, quota: false };
  let horloge = 0;
  let n = 0;
  const rep = (statut, corps) => ({ ok: statut < 400, status: statut, json: async () => corps });
  async function fetch(url, opts = {}) {
    const u = new URL(url);
    const auth = (opts.headers && opts.headers.Authorization || "").replace("Bearer ", "");
    if (u.pathname === "/v1/accounts:signUp") {
      stats.signUp++;
      const id = "tok" + ++n; jetons.set(id, true);
      return rep(200, { idToken: id, refreshToken: "ref" + n, expiresIn: "3600" });
    }
    if (u.pathname === "/v1/token") {
      stats.refresh++;
      const id = "tok" + ++n; jetons.set(id, true);
      return rep(200, { id_token: id, refresh_token: "ref" + n, expires_in: "3600" });
    }
    if (stats.refuser || !jetons.has(auth)) return rep(403, {});
    if (stats.quota && (u.pathname.includes(":runQuery") || (opts.method !== "POST" && u.pathname.endsWith("/items")))) return rep(429, {});
    const m = u.pathname.match(/\/documents\/familles\/([^/]+)\/items$/);
    if (opts.method !== "POST" && m) {
      stats.list++;
      const code = m[1];
      const tous = [...docs].filter(([p]) => p.startsWith(`familles/${code}/items/`)).map(([p, d]) => ({ name: "x/" + p, fields: d.fields }));
      const taille = Number(u.searchParams.get("pageSize"));
      const debut = Number(u.searchParams.get("pageToken") || 0);
      const page = tous.slice(debut, debut + Math.min(taille, 2)); // petites pages pour tester la pagination
      stats.lus += page.length;
      return rep(200, { documents: page, nextPageToken: debut + page.length < tous.length ? String(debut + page.length) : undefined });
    }
    const q = u.pathname.match(/\/documents\/familles\/([^/]+):runQuery$/);
    if (q) {
      stats.query++;
      const depuis = JSON.parse(opts.body).structuredQuery.where.fieldFilter.value.timestampValue;
      const res = [...docs].filter(([p, d]) => p.startsWith(`familles/${q[1]}/items/`) && d.fields.srv && Date.parse(d.fields.srv.timestampValue) > Date.parse(depuis))
        .map(([p, d]) => ({ document: { name: "x/" + p, fields: d.fields } }));
      stats.lus += res.length;
      return rep(200, res.length ? res : [{ readTime: "x" }]);
    }
    if (u.pathname.endsWith("documents:commit")) {
      stats.commit++;
      const srv = new Date(1700000000000 + ++horloge * 1000).toISOString();
      for (const w of JSON.parse(opts.body).writes) {
        const fields = { ...w.update.fields };
        if ((w.updateTransforms || []).some((t) => t.fieldPath === "srv")) fields.srv = { timestampValue: srv };
        docs.set(w.update.name.split("/documents/")[1], { fields });
      }
      return rep(200, {});
    }
    return rep(404, {});
  }
  return { fetch, docs, stats };
}
module.exports = { creerFaux };
