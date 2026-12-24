// Cardex's service worker: keeps the app itself (this page, its script and
// icons) so it opens instantly and offline. It serves the saved copy and
// fetches a fresh one behind it, so a new version shows the time after.
// The card data is kept by the page (app.js), and pictures by the browser, or
// here for good once they're downloaded (pics.js).
importScripts("pics.js");
const SHELL = "cardex-shell-v25";
const FILES = ["./", "index.html", "app.js", "search.js", "pics.js", "scan.js", "finish.bin", "more.bin", "labels.bin", "twins.bin", "words.bin", "stamped/unstamped.json", "changelog.json", "manifest.webmanifest", "icon-192.png", "icon-512.png", "apple-touch-icon.png", "stamped/ex-team-rocket-returns.webp", "stamped/ex-deoxys.webp", "stamped/ex-emerald.webp", "stamped/ex-unseen-forces.webp", "stamped/ex-delta-species.webp", "stamped/ex-legend-maker.webp", "stamped/ex-holon-phantoms.webp", "stamped/ex-crystal-guardians.webp", "stamped/ex-dragon-frontiers.webp", "stamped/ex-power-keepers.webp"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, {cache: "reload"})))).then(() => self.skipWaiting()));
});
// The files that aren't in FILES, because not everybody needs them: a new version
// keeps the ones the last one had
const EXTRA = /\/(signed\.bin|stamped\/un-[^/]+)$/;
async function keepExtra() {
  const shell = await caches.open(SHELL);
  for (const k of await caches.keys()) if (k.startsWith("cardex-shell") && k !== SHELL) {
    const old = await caches.open(k);
    for (const r of await old.keys()) if (EXTRA.test(new URL(r.url).pathname) && !await shell.match(r)) await shell.put(r, await old.match(r));
  }
}
const PICTURE = /^https:\/\/tcgplayer-cdn\.tcgplayer\.com\/product\/(\d+)_200w\.jpg$/;
async function picture(request, id) {
  const saved = await Pics.get(id).catch(() => null);
  return saved ? new Response(saved, {headers: {"content-type": "image/jpeg"}}) : fetch(request);
}
self.addEventListener("activate", e => {
  e.waitUntil(keepExtra().catch(() => {}).then(() => caches.keys())
    .then(keys => Promise.all(keys.filter(k => k.startsWith("cardex-shell") && k !== SHELL).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url), pic = e.request.destination === "image" && PICTURE.exec(e.request.url);
  if (pic) return e.respondWith(picture(e.request, +pic[1]));
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.includes("/data/")) return;
  e.respondWith(caches.open(SHELL).then(async cache => {
    const saved = await cache.match(e.request, {ignoreSearch: true});
    const fresh = fetch(e.request).then(r => { if (r.ok) cache.put(e.request, r.clone()); return r; });
    if (saved) { e.waitUntil(fresh.catch(() => {})); return saved; }
    return fresh;
  }));
});
