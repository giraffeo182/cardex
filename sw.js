// Cardex's service worker: keeps the app itself (this page, its script and
// icons) so it opens instantly and offline. A new version is a new SHELL below:
// change that with every release, or phones never get it. It shows the time after.
// Nothing's saved while Cardex is opening: the first thing an iPhone saves makes it
// read through every cache there is, the offline download and all its photos, and
// everything else waits for that.
// The card data is kept by the page (app.js), and pictures by the browser, or
// here for good once they're downloaded (pics.js).
importScripts("pics.js");
const SHELL = "cardex-shell-v76";
const FILES = ["./", "index.html", "app.js", "search.js", "pics.js", "holo.js", "scan.js", "finish.bin", "more.bin", "labels.bin", "twins.bin", "words.bin", "stamped/unstamped.json", "changelog.json", "manifest.webmanifest", "icon-192.png", "icon-512.png", "apple-touch-icon.png", "stamped/ex-team-rocket-returns.webp", "stamped/ex-deoxys.webp", "stamped/ex-emerald.webp", "stamped/ex-unseen-forces.webp", "stamped/ex-delta-species.webp", "stamped/ex-legend-maker.webp", "stamped/ex-holon-phantoms.webp", "stamped/ex-crystal-guardians.webp", "stamped/ex-dragon-frontiers.webp", "stamped/ex-power-keepers.webp"];

self.addEventListener("install", e => {
  e.waitUntil(new Promise(ok => setTimeout(ok, 4000)).then(() => caches.open(SHELL)).then(c => c.addAll(FILES.map(f => new Request(f, {cache: "reload"})))).then(() => self.skipWaiting()));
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
async function picture(request) {
  if (request.url.startsWith("https://static.tcgplayer.com/")) return await Sold.match(request.url).catch(() => null) || fetch(request);
  const saved = await Pics.get(Pics.key(request.url)).catch(() => null);
  // (2.22.0 kept only the small ones, without their type)
  return saved ? new Response(saved.b || saved, {headers: {"content-type": saved.t || "image/jpeg"}}) : fetch(request);
}
self.addEventListener("activate", e => {
  e.waitUntil(keepExtra().catch(() => {}).then(() => caches.keys())
    .then(keys => Promise.all(keys.filter(k => k.startsWith("cardex-shell") && k !== SHELL).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.destination === "image" && url.protocol === "https:" && url.origin !== location.origin) return e.respondWith(picture(e.request));
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.includes("/data/")) return;
  e.respondWith(caches.open(SHELL).then(async cache => {
    const saved = await cache.match(e.request, {ignoreSearch: true});
    if (saved) return saved;
    const r = await fetch(e.request);
    if (r.ok) e.waitUntil(cache.put(e.request, r.clone()).catch(() => {}));
    return r;
  }));
});
