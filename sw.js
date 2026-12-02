// Service worker : met l'appli en cache pour qu'elle marche hors ligne.
// Changer VERSION à chaque mise à jour des fichiers pour forcer le rafraîchissement.
const VERSION = "graillebien-v22";
const FICHIERS = ["./", "index.html", "style.css", "firebase-config.js", "logique.js", "sync.js", "app.js", "recettes-depart.json", "manifest.webmanifest",
  "icon-192.png", "icon-512.png", "icon-maskable-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FICHIERS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return; // Firebase & co : jamais via le cache
  // réseau d'abord (toujours la dernière version si connecté), cache en secours
  e.respondWith(
    fetch(e.request, { cache: "no-cache" }).then((r) => { // no-cache : on revalide toujours (sinon le cache HTTP de GitHub Pages peut mélanger anciens et nouveaux fichiers)
      if (r.ok && new URL(e.request.url).origin === location.origin) {
        const copie = r.clone();
        caches.open(VERSION).then((c) => c.put(e.request, copie));
      }
      return r;
    }).catch(() => caches.match(e.request).then((r) => r || caches.match("index.html")))
  );
});
