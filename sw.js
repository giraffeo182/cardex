// Cardex's service worker: keeps the app itself (this page, its script and
// icons) so it opens instantly and offline. A new version is a new V below, the
// same as the ?v= of the scripts in index.html: change both with every release, or
// phones never get it.
// A phone only has a new version once all of FILES is in, and starts over if it's
// closed before that, so those are the small ones. The rest is PARTS: what the scanner
// needs and the pictures, kept from one version to the next. When one of those
// changes, raise its number.
// The card data is kept by the page (app.js), and pictures by the browser, or
// here for good once they're downloaded (pics.js).
importScripts("pics.js");
const V = 78, SHELL = "cardex-shell-v" + V, KEPT = "cardex-parts";
const T = {shell: V, born: performance.timeOrigin || Date.now()};        // when it did what, for Settings (startLine in app.js)
const FILES = ["./", "index.html", `app.js?v=${V}`, `search.js?v=${V}`, `pics.js?v=${V}`, `holo.js?v=${V}`, "scan.js", "stamped/unstamped.json", "changelog.json", "manifest.webmanifest"];
const PARTS = {"finish.bin": 1, "more.bin": 1, "labels.bin": 1, "twins.bin": 1, "words.bin": 1, "icon-192.png": 1, "icon-512.png": 1, "apple-touch-icon.png": 1,
  "stamped/ex-team-rocket-returns.webp": 1, "stamped/ex-deoxys.webp": 1, "stamped/ex-emerald.webp": 1, "stamped/ex-unseen-forces.webp": 1, "stamped/ex-delta-species.webp": 1, "stamped/ex-legend-maker.webp": 1, "stamped/ex-holon-phantoms.webp": 1, "stamped/ex-crystal-guardians.webp": 1, "stamped/ex-dragon-frontiers.webp": 1, "stamped/ex-power-keepers.webp": 1};
// and the ones that are only kept once somebody needs them
const EXTRA = /\/(signed\.bin|stamped\/un-[^/]+)$/;
const nameOf = url => new URL(url).pathname.slice(new URL(self.registration.scope).pathname.length);
const isPart = url => nameOf(url) in PARTS || EXTRA.test(new URL(url).pathname);
const keep = async (cache, request, r) => cache.put(request, new Response(await r.blob(), {headers: {"content-type": r.headers.get("content-type") || "", "x-part": String(PARTS[nameOf(new URL(request.url || request, self.registration.scope).href)] || 1)}}));
const note = async (cache, key, value) => value === undefined ? (await cache.match(key))?.text() : cache.put(key, new Response(value));

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    await routes(e).catch(() => {});
    await (await caches.open(SHELL)).addAll(FILES.map(f => new Request(f, {cache: "reload"})));
    await self.skipWaiting();
  })());
});
// Starting this can take an iPhone seconds, so where it can (Safari 27) it asks the
// network for the page and its scripts at the same time, and takes what's first. Without
// a signal that's what's saved. (Not source "cache": right after it's opened an
// iPhone finds nothing there, so there'd be no page at all without a signal.)
// If a version didn't get in twice with this, it's tried without
async function routes(e) {
  if (!e.addRoutes) return;
  const kept = await caches.open(KEPT), key = "routes-" + V, tried = +(await note(kept, key)) || 0;
  if (tried > 1) return;
  await note(kept, key, String(tried + 1));
  const on = e.addRoutes(["navigate", "script"].map(x => ({condition: x === "script" ? {requestDestination: x} : {requestMode: x}, source: "race-network-and-fetch-handler"})));
  await Promise.race([on, new Promise((_, no) => setTimeout(no, 2000))]);
  await note(kept, key, "on");
}
async function picture(request) {
  if (request.url.startsWith("https://static.tcgplayer.com/")) return await Sold.match(request.url).catch(() => null) || fetch(request);
  const saved = await Pics.get(Pics.key(request.url)).catch(() => null);
  // (2.22.0 kept only the small ones, without their type)
  return saved ? new Response(saved.b || saved, {headers: {"content-type": saved.t || "image/jpeg"}}) : fetch(request);
}
self.addEventListener("activate", e => { e.waitUntil(self.clients.claim()); });
// What a new version leaves for later: moving the parts over from an old one, clearing
// that away, and getting the ones that are missing. The page asks once it's been up a
// while; it can stop halfway and carries on the next time
let busy = null;
const tidy = () => busy ||= (async () => {
  const kept = await caches.open(KEPT);
  if (await note(kept, "tidy") === String(V)) return;
  const has = async f => +((await kept.match(f))?.headers.get("x-part") || 0) >= (PARTS[f] || 1);
  for (const k of (await caches.keys()).filter(k => k.startsWith("cardex-shell") && k !== SHELL)) {
    const old = await caches.open(k);
    // (up to v77 they were in there, all of them number 1)
    for (const r of await old.keys()) { const f = nameOf(r.url); if (isPart(r.url) && (PARTS[f] || 1) === 1 && !await has(f)) await keep(kept, r, await old.match(r)); }
    await caches.delete(k);
  }
  for (const f in PARTS) if (!await has(f)) { const r = await fetch(f, {cache: "no-cache"}); if (!r.ok) throw new Error(f); await keep(kept, new Request(f), r); }
  await note(kept, "tidy", String(V));
})().finally(() => { busy = null; });
self.addEventListener("message", e => {
  if (e.data === "tidy") e.waitUntil(tidy().catch(() => {}));
  if (e.data === "times") e.waitUntil(caches.open(KEPT).then(c => note(c, "routes-" + V)).catch(() => {}).then(race => e.ports[0]?.postMessage({...T, race: race === "on"})));
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.destination === "image" && url.protocol === "https:" && url.origin !== location.origin) return e.respondWith(picture(e.request));
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.includes("/data/")) return;
  const page = e.request.mode === "navigate", part = isPart(url);
  if (page) { T.asked = Date.now(); T.opened = T.got = 0; }
  e.respondWith(caches.open(part ? KEPT : SHELL).then(async cache => {
    if (page) T.opened = Date.now();
    // (a script of another version isn't the one the page wants; a part that isn't
    // here yet can still be in the last version's)
    const saved = await cache.match(e.request, {ignoreSearch: !url.searchParams.has("v")}) || (part && await caches.match(e.request, {ignoreSearch: true}));
    if (page) T.got = Date.now();
    if (saved) return saved;
    const r = await fetch(e.request);
    if (r.ok) { const copy = r.clone(); e.waitUntil((part ? keep(cache, e.request, copy) : cache.put(e.request, copy)).catch(() => {})); }
    return r;
  }));
});
