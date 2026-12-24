// Cardex's service worker: keeps the app itself (this page, its script and
// icons) so it opens instantly and offline. It serves the saved copy and
// fetches a fresh one behind it, so a new version shows the time after.
// The card data is kept by the page (app.js), and pictures by the browser.
const SHELL = "cardex-shell-v22";
const FILES = ["./", "index.html", "app.js", "search.js", "scan.js", "finish.bin", "more.bin", "labels.bin", "twins.bin", "words.bin", "stamped/unstamped.json", "changelog.json", "manifest.webmanifest", "icon-192.png", "icon-512.png", "apple-touch-icon.png", "stamped/ex-team-rocket-returns.webp", "stamped/ex-deoxys.webp", "stamped/ex-emerald.webp", "stamped/ex-unseen-forces.webp", "stamped/ex-delta-species.webp", "stamped/ex-legend-maker.webp", "stamped/ex-holon-phantoms.webp", "stamped/ex-crystal-guardians.webp", "stamped/ex-dragon-frontiers.webp", "stamped/ex-power-keepers.webp"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, {cache: "reload"})))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith("cardex-shell") && k !== SHELL).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.includes("/data/")) return;
  e.respondWith(caches.open(SHELL).then(async cache => {
    const saved = await cache.match(e.request, {ignoreSearch: true});
    const fresh = fetch(e.request).then(r => { if (r.ok) cache.put(e.request, r.clone()); return r; });
    if (saved) { e.waitUntil(fresh.catch(() => {})); return saved; }
    return fresh;
  }));
});
