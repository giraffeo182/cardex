/*
 * Cardex: every Pokémon card, every set, with prices. Built to be quick on a
 * phone: one data file (dex.json, built by build_dex.py in PokeSniper) holds
 * every card, so after the first load nothing but pictures comes off the
 * network. It's kept in the browser's cache and checked for new prices in the
 * background.
 *
 * Pages live in the address's #: #/sets, #/set/<slug>, #/dex, #/mon/<number>
 * (and /cameos, /prints, /japan), #/movers, #/scan, #/search, #/col,
 * #/wish/<id>, and ?c=<TCGplayer id> for a
 * card's close-up, so the phone's back button does what you'd expect.
 *
 * The collection is kept on the phone and nowhere else: see "collection". The
 * dashboard's Card Counter can be linked, to put its cards in there too.
 */
"use strict";

const REPO = "giraffeo182/cardex";
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
const DATA = LOCAL ? "data/" : `https://raw.githubusercontent.com/${REPO}/data/`;
const DATA_CACHE = "cardex-data", DEX_CACHE = "cardex-dex";      // (dex.json has its own: see index.html)

const $ = (s, el = document) => el.querySelector(s);
const main = $("#main");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const fold = s => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[\u2019`]/g, "'").toLowerCase();
// (one of each, made once: making them is the slow part)
const CENTS = new Intl.NumberFormat("en-US", {minimumFractionDigits: 2, maximumFractionDigits: 2}), DAY = new Intl.DateTimeFormat("en-US", {month: "short", day: "numeric", year: "numeric"});
const money = v => v == null ? "—" : "$" + CENTS.format(v);
const signed = v => v == null ? "—" : `${v > 0.004 ? "+" : v < -0.004 ? "−" : ""}${money(Math.abs(v))}`;
const plural = (n, w) => `${n.toLocaleString()} ${w}${n === 1 ? "" : "s"}`;
const store = {
  get(k, d) { try { const v = localStorage.getItem("cardex." + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("cardex." + k, JSON.stringify(v)); } catch {} },
};
const cardImg = (id, size = "200w") => `https://tcgplayer-cdn.tcgplayer.com/product/${id}_${size}.jpg`;
// a card's picture: TCGplayer's, or for one it doesn't sell (c.x, see setData)
// PokéTruc's; its name on a blank when there isn't one
const blank = c => "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 279"><rect width="200" height="279" fill="#8886"/><g fill="#888" font-family="sans-serif" text-anchor="middle"><text x="100" y="132" font-size="16" font-weight="bold">${esc(c.name)}</text><text x="100" y="156" font-size="13">No picture</text></g></svg>`);
// (c.pic: the card whose picture's shown for one TCGplayer has none of, null for a blank)
// (c.own: where its picture is when that's not TCGplayer: pictures.py has the same two)
const ownPic = (where, big) => { const n = where.indexOf("/"), at = where.slice(n + 1);
  return where.startsWith("s/") ? `https://images.scrydex.com/pokemon/${at}/${big ? "large" : "small"}` : `https://assets.tcgdex.net/en/${at}/${big ? "high" : "low"}.webp`; };
const pic = (c, big) => c.own ? ownPic(c.own, big) : c.pic !== undefined ? (c.pic ? pic(c.pic, big) : blank(c)) : !c.x ? cardImg(c.id, big ? "in_1000x1000" : "200w")
  : c.x.pic ? `https://poketruc.com/cards/${big ? "" : "thumbs/"}${encodeURIComponent(c.x.pic)}.avif` : blank(c);
const SPRITES = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon";
const sprite = n => `${SPRITES}/${n}.png`;
const artwork = n => `${SPRITES}/other/official-artwork/${n}.png`;
const dexNo = n => "#" + String(n).padStart(4, "0");
const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
const day = iso => { if (!iso || iso.length === 4) return iso || ""; const d = new Date(iso.length === 10 ? iso + "T12:00:00" : iso); return isNaN(d) ? "Invalid Date" : DAY.format(d); };
const ICON = {
  search: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>`,
  x: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>`,
  prev: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>`,
  next: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>`,
  plus: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>`,
  eye: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>`,
  check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`,
};

// Rarities in the order a collector climbs them, for the filter; the
// long ones get their usual short names
const RANK = ["Common", "Uncommon", "Rare", "Holo Rare", "Rare BREAK", "Rare Ace", "Prism Rare", "Double Rare", "Ultra Rare",
  "ACE SPEC Rare", "Radiant Rare", "Amazing Rare", "Shiny Rare", "Shiny Holo Rare", "Shiny Ultra Rare", "Illustration Rare",
  "Special Illustration Rare", "Secret Rare", "Rainbow Rare", "Hyper Rare", "Mega Hyper Rare", "Mega Attack Rare",
  "Black White Rare", "Pikachu Rare", "RGB Rare", "Futuristic Rare", "Classic Collection", "Promo", "Unconfirmed", "None", ""];
const SHORT = {"Illustration Rare": "IR", "Special Illustration Rare": "SIR", "Shiny Holo Rare": "Shiny Holo", "Shiny Ultra Rare": "Shiny Ultra",
  "Classic Collection": "Classic", "Mega Hyper Rare": "Mega Hyper", "Mega Attack Rare": "Mega Attack", "None": "No rarity", "": "No rarity"};
const short = r => SHORT[r] ?? r;
const rank = r => { const i = RANK.indexOf(r); return i < 0 ? 50 : i; };

const SORTS = {
  set: [["num", "Number"], ["dex", "Pokédex"], ["pd", "Price: high to low"], ["pa", "Price: low to high"], ["name", "Name"]],
  mon: [["new", "Newest first"], ["num", "Oldest first"], ["pd", "Price: high to low"], ["pa", "Price: low to high"]],
  only: [["pd", "Price: high to low"], ["pa", "Price: low to high"], ["num", "Newest sets first"], ["new", "Oldest sets first"], ["dex", "Pokédex"], ["name", "Name"]],
  search: [["pd", "Price: high to low"], ["pa", "Price: low to high"], ["num", "Newest sets first"], ["new", "Oldest sets first"], ["dex", "Pokédex"], ["name", "Name"]],
  wish: [["add", "Recently added"], ["dex", "Pokédex"], ["pd", "Price: high to low"], ["pa", "Price: low to high"], ["set", "Set"], ["name", "Name"]],
  movers: [],
  col: [["vd", "Value: high to low"], ["add", "Recently added"], ["pd", "Price: high to low"], ["dex", "Pokédex"], ["set", "Set"], ["name", "Name"]],
};
// by the first Pokémon on it, in the National Pokédex (Unova's own goes the same
// way: Victini, Snivy... Genesect); Trainers and Energies come last
const dexOf = c => c.dex[0] ?? 1e9;
// and by how much the price has changed, on every list: see "gains and drops"
const MOVES = [["gp", "Gainers, %"], ["gd", "Gainers, $"], ["fp", "Fallers, %"], ["fd", "Fallers, $"]];
// Variants (Poké Ball patterns, staff stamps...), reprints from Prize Packs
// and the like, and not-tournament-legal cards (World Championship decks):
// hidden unless switched on, remembered between visits
// hidden too in Search: the cards that aren't in English ("japan" from when
// they were all Japanese; so is the /japan in a Pokémon's address)
// (balls: the Poké Ball and Master Ball ones, and Ascended Heroes' like them)
const OPT = Object.assign({variants: false, balls: true, reprints: false, ntl: false, japan: false, rare: false}, store.get("opts", {}));

/* ================================================================ data */
let D = null;
let lastCheck = 0;

class Card {
  #own; #key;
  constructor(r, i, doc, set) {
    this.i = i; this.name = r[0]; this.num = r[1]; this.r = doc.rar[r[2]] ?? ""; this.id = r[3]; this.set = set; this.p = r[5] ?? null; this.dex = r[6] || [];
    this.v = r[7] >= 0 ? doc.var[r[7]] : ""; this.of = r[8] ?? -1; this.ntl = !!r[9]; this.date = r[10] || set.date;
    this.k = r[12] || 0;                     // what kind of price: see KIND
    this.x = doc.ext?.[r[3]] || null;        // one in neither English nor Japanese: its languages, picture, where its price is from
    this.#own = r[11];
    this.fin = this.only = undefined;        // (setData puts these in: quicker when they're here from the start)
  }
  // worked out when it's asked for: all of them at once is slow
  get key() { return this.#key ??= cardKey(this.name, this.num, this.set.slug, this.#own); }
}
function setData(doc) {
  const sets = doc.sets.map((s, i) => ({...s, i}));
  const bySlug = new Map(sets.map(s => [s.slug, s]));
  const cards = doc.cards.map((r, i) => new Card(r, i, doc, sets[r[4]]));
  // the ones that come as more than one version, reverse holo or 1st Edition
  // say: [[letter, price]...], the one the card's own price is for first
  for (let f = doc.fin?.c || [], k = 0, i = 0; k < f.length;) {
    const letters = doc.fin.k[f[k + 1]], c = cards[i += f[k]];
    c.fin = [...letters].map((l, n) => [l, n ? f[k + 1 + n] || null : c.p]);
    k += 1 + letters.length;
  }
  // the ones that aren't in English in any form, and the Japanese cards each English
  // one could be (japanese.py): see japaneseOf()
  const same = new Map();
  for (const c of cards) if (c.set.jp && (c.set.ww || !doc.jpn)) c.only = true;
  for (let i = 0, n = 0; n < (doc.jpn?.only.length || 0); n++) cards[i += doc.jpn.only[n]].only = true;
  for (let n = 0, all = doc.jpn?.bare || []; n < all.length; n += 2) cards[all[n]].pic = cards[all[n + 1]] || null;
  for (let n = 0, all = doc.pics?.own || []; n < all.length; n += 2) cards[all[n]].own = all[n + 1];
  for (const i of doc.pics?.like || []) cards[i].like = true;
  for (let n = 0, all = doc.jpn?.same || []; n < all.length; n += 2) for (const i of all[n]) same.set(i, same.has(i) ? [...same.get(i), ...all[n + 1]] : all[n + 1]);
  const bySet = sets.map(() => []), byDex = new Map(), repsOf = new Map(), byId = new Map();
  for (const c of cards) {
    bySet[c.set.i].push(c);
    byId.set(c.id, c);
    for (const n of c.dex) { if (!byDex.has(n)) byDex.set(n, []); byDex.get(n).push(c); }
    if (c.of >= 0) { if (!repsOf.has(c.of)) repsOf.set(c.of, []); repsOf.get(c.of).push(c); }
  }
  // a Pokémon's cards oldest first; sort is stable so a set keeps its order
  const byAge = list => list.reverse().sort((a, b) => a.date.localeCompare(b.date));
  // the ones not in English apart, and the cards each Pokémon is only in the
  // picture of (its cameos), with how ("silhouette", or "")
  const japan = new Map(), prints = new Map(), cameos = new Map(), pictured = new Map();
  for (const [n, list] of byDex) {
    byAge(list);
    const jp = list.filter(c => c.set.jp), only = jp.filter(c => c.only);
    if (only.length) japan.set(n, only);
    if (jp.length) { prints.set(n, jp.filter(c => !c.set.ww)); byDex.set(n, list.filter(c => !c.set.jp)); }
  }
  for (const [n, flat] of Object.entries(doc.cam || {})) {
    const list = [];
    for (let i = 0; i < flat.length; i += 2) {
      const c = cards[flat[i]], note = doc.notes[flat[i + 1]] || "";
      list.push(c);
      if (!pictured.has(c.i)) pictured.set(c.i, []);
      pictured.get(c.i).push({n: +n, note});
    }
    cameos.set(+n, byAge(list.sort((a, b) => a.i - b.i)));
  }
  const mons = new Map();
  for (const g of doc.gens) for (const [n, name, count] of g.mons) mons.set(n, {n, name, count, gen: g.gen, region: g.region});
  D = {raw: doc, sets, bySlug, cards, bySet, byDex, repsOf, byId, mons, same, japan, prints, cameos, pictured, gens: doc.gens, eras: doc.eras,
    get byKey() { const m = new Map(cards.map(c => [c.key, c])); Object.defineProperty(this, "byKey", {value: m}); return m; }};
  applyMyPrices();
  ownersLists();
  Search.use(D);
}
// Where a card's price comes from (build_dex.py): 0 TCGplayer's market price,
// and for a card without one the next best thing. 4: eBay's or Cardmarket's,
// for a card TCGplayer doesn't sell. 5: you typed it in
const KIND = {1: "from its last sale", 2: "estimated from other conditions", 3: "cheapest one listed", 5: "your price"};
function applyMyPrices() {
  for (const c of D.cards) {
    if (c.k === 5) { c.p = null; c.k = 0; }
    if (c.p == null && COL.data.prices[c.key]) { c.p = COL.data.prices[c.key]; c.k = 5; }
  }
}
// The versions of a card TCGplayer sells as one (catalog.PRINTINGS): its name
// for each, and what they're called here
const FIN = {N: ["Normal", "Regular"], H: ["Holofoil", "Holo"], R: ["Reverse Holofoil", "Reverse holo"], U: ["Unlimited", "Unlimited"],
  V: ["Unlimited Holofoil", "Unlimited"], 1: ["1st Edition", "1st Edition"], F: ["1st Edition Holofoil", "1st Edition"]};
// the version if it's not the usual one of this card, else ""
const finOf = (c, f) => f && c.fin && f !== c.fin[0][0] && c.fin.some(([k]) => k === f) ? f : "";
// A card's catalog key, the one the collection saves: catalog.py's
// name-number-set, worked out the same way (slugify, search_name, number_key);
// dex.json carries the ones made differently (row[11], without the set)
const NOTES_RX = /\(([^)]*)\)|\[([^\]]*)\]/g;
const slugify = t => t.normalize("NFKD").replace(/[^\x00-\x7f]/g, "").toLowerCase().replace(/['\u2019`.]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const numberKey = n => { const h = String(n).split("/")[0].trim(); return /^\d+$/.test(h) ? (h.replace(/^0+/, "") || "0") : slugify(h); };
function cardKey(name, num, slug, own) {
  if (own) return own.endsWith("|") ? own.slice(0, -1) : `${own}-${slug}`;
  const base = slugify(name.replace(NOTES_RX, "").replace(/\s+/g, " ").trim().toLowerCase());
  return `${num ? `${base}-${numberKey(num)}` : base}-${slug}`;
}

async function openCache() { try { return await caches.open(DATA_CACHE); } catch { return null; } }

const keepDex = text => caches.open(DEX_CACHE).then(c => c.put(DATA + "dex.json", new Response(text, {headers: {"content-type": "application/json"}}))).catch(() => {});
let opened = 0;                              // how long it took, in ms: Settings says
if (window.Dex?.at) Dex.at.app = performance.now();
// and what it spent that on, to find out what's slow on a phone
// (first the service worker's part of it: see sw.js)
let swTimes = null, upState = "";
function askTimes() {
  const sw = navigator.serviceWorker?.controller;
  if (!sw) return;
  const c = new MessageChannel();
  c.port1.onmessage = e => { swTimes = e.data; };
  sw.postMessage("times", [c.port2]);
  setTimeout(() => navigator.serviceWorker.controller?.postMessage("tidy"), 6000);      // (what the last update left for later)
}
const startLine = () => { const at = window.Dex?.at, nav = performance.getEntriesByType("navigation")[0], w = swTimes, on = t => t ? Math.max(1, t - performance.timeOrigin) : 0;
  return at && opened ? `<div class="note">Opening${w ? ` (v${w.shell}${w.race ? ", race" : ""})` : ""}: ${[["asked", nav?.workerStart], ["worker up", on(w?.born)], ["got it", on(w?.asked)], ["storage", on(w?.opened)], ["found", on(w?.got)], ["answer", nav?.responseStart], ["page", at.page], ["last time's sets", at.shown], ["app", at.app], ["cards read", at.cards], ["ready", opened], ["logos", at.logos]]
  .filter(([, t]) => t).map(([k, t]) => `${k} ${(t / 1000).toFixed(2)}`).join(" · ")}${upState ? ` · update ${upState}` : ""}</div>` : ""; };
async function boot() {
  lastCheck = Date.now();
  let text = await window.Dex?.text, moved = false;
  if (!text) {
    // up to 2.57 it was in with everything else
    const old = await (await openCache())?.match(DATA + "dex.json").catch(() => null);
    text = await old?.text().catch(() => null); moved = !!text;
  }
  if (text) {
    // last time's Sets page gets on the screen before the work starts
    if (window.First) await new Promise(ok => { requestAnimationFrame(() => setTimeout(ok)); setTimeout(ok, 80); });
    try { setData(JSON.parse(text)); route(); opened = performance.now(); } catch { D = null; }
    if (moved && D) keepDex(text);
  }
  // the pictures that need a stamp taken off, if it wasn't known yet when they were drawn
  if (D && !UNSTAMP.size) unstamps.then(() => { if (CUR.shown.some(c => UNSTAMP.has(c.id)) || UNSTAMP.has(sheetCard?.id)) rerender(); });
  if (D) await pause(1200);                  // what you opened it for first
  askTimes();
  checkForUpdate(!D).then(weekly);
  ccSync();
  warmKeys();
}
// every card's key, a few at a time, so the first look at the collection doesn't wait for them
async function warmKeys() {
  const of = D;
  for (let i = 0; of && of === D && i < of.cards.length; i += 2000) { for (const c of of.cards.slice(i, i + 2000)) c.key; await pause(30); }
}
// dex.json says at its start and its end which one it is, so the one that's
// here already isn't read all over again
function sameDex(text) {
  const [, catalog, prices] = /"catalog":"([^"]*)","prices":"([^"]*)"/.exec(text.slice(0, 300)) || [], rev = /"rev":"([^"]*)"/.exec(text.slice(-200))?.[1];
  return !!D && !!rev && catalog === D.raw.catalog && prices === D.raw.prices && rev === D.raw.rev;
}
// bust: skip GitHub's few-minute cache too, for right after a refresh.
// Says whether new data came in.
async function checkForUpdate(first, bust) {
  lastCheck = Date.now();
  try {
    const r = await fetch(DATA + "dex.json" + (bust ? `?t=${Date.now()}` : ""), {cache: "no-cache"});
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const text = await r.text();
    if (sameDex(text)) { if (bust) forgetConds(); return false; }
    const doc = JSON.parse(text);
    if (D && doc.prices === D.raw.prices && doc.catalog === D.raw.catalog && doc.rev === D.raw.rev) { if (bust) forgetConds(); return false; }
    const newPrices = D && doc.prices !== D.raw.prices;
    keepDex(text);
    const had = !!D;
    setData(doc);
    forgetConds();
    if (had) { rerender(); if (newPrices || bust) toast(`Prices updated: ${priceAt(doc.prices)}`); } else route();
    return true;
  } catch (e) {
    if (first && !D) main.innerHTML = `<div class="empty">Couldn't load the cards: ${esc(e.message)}.<br>Check your connection and pull to reload.</div>`;
  }
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && D && Date.now() - lastCheck > 30 * 60e3) checkForUpdate(false).then(weekly);
  if (document.visibilityState === "visible" && D) ccSync();
});

// prices by condition, one small file per set, fetched when a card is opened
const COND = new Map();
COND.of = new Map();                         // card id -> what its set's file says of it, once loaded
// A file of the card data: a fresh one, or the saved one when there's no signal,
// or one so weak that the fresh one takes longer than this (it's still saved if
// it comes). null when there isn't one.
const PATIENCE = 4e3, NO_PATIENCE = 20e3, SCANNING = 1e3;       // (somebody at a card show is waiting for a scan)
async function dataFile(url, wait = PATIENCE, onSaved) {
  // (neither what's saved nor saving holds up a fresh one: that cache is slow on an iPhone)
  const kept = openCache().then(async cache => ({cache, saved: await cache?.match(url).catch(() => null)}));
  const timers = [], after = ms => new Promise(ok => timers.push(setTimeout(ok, ms)));
  const fresh = (async () => {
    const r = await fetch(url, {cache: "no-cache"});
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const buf = await r.arrayBuffer();
    const copy = new Response(buf.slice(0));
    kept.then(async ({cache}) => { if (cache) { await cache.put(url, copy); onSaved?.(); } }).catch(() => {});
    return buf;
  })();
  const late = (async () => {
    await after(wait);
    if (!(await kept).saved) await after(NO_PATIENCE - wait);
    throw new Error("the connection is too slow");
  })();
  late.catch(() => {});
  try { return await Promise.race([fresh, late]); }
  catch (e) { const {saved} = await kept; if (!saved) throw e; return saved.arrayBuffer(); }
  finally { timers.forEach(clearTimeout); }
}
function forgetConds() {
  COND.clear(); COND.of.clear(); LIVE.clear(); LIVES.clear(); CV.clear(); HIST.clear(); MV.rows = null;
  const c = sheetCard;
  if (c) { condFor(c).then(p => { if (sheetCard === c) showConds(c, p); }); loadPhotos(c); }
}
function setFile(kept, folder, slug, wait) {
  if (!kept.has(slug)) kept.set(slug, (async () => {
    try {
      const buf = await dataFile(DATA + `${folder}/${slug}.json`, wait);
      return buf ? JSON.parse(new TextDecoder().decode(buf)) : {};
    } catch {
      kept.delete(slug);
      return null;
    }
  })());
  return kept.get(slug);
}
function condFor(c, wait) {
  if (c.x) return Promise.resolve({});       // not on TCGplayer
  return setFile(COND, "cond", c.set.slug, wait).then(m => { if (m) { CV.set(c.id, m[c.id]?.v || {}); COND.of.set(c.id, m[c.id] || {}); } return m && (m[c.id] || {}); });
}

/* ================================================================ gains and drops */
// moves.json has what every card was worth a week, a month... ago
// (build_dex.py), fetched the first time a list is sorted by it.
// rows: card id -> [where its prices start, the letters of its versions]
const MV = {rows: null, doc: null, busy: null};
const MOVE_SPANS = [["1W", "1 week"], ["1M", "1 month"], ["3M", "3 months"], ["6M", "6 months"], ["1Y", "1 year"], ["All", "Since 2024"]];
const MOVE_MIN = [0, 1, 5, 20, 100];
const moveSpan = () => { const k = store.get("moveSpan", "1M"); return MOVE_SPANS.some(([x]) => x === k) ? k : "1M"; };
const moveMin = kind => { const v = store.get("moveMin." + kind, /movers|search/.test(kind) ? 5 : 0); return MOVE_MIN.includes(v) ? v : 0; };
const loadMoves = () => MV.busy ||= (async () => {
  try {
    const buf = await dataFile(DATA + "moves.json"), doc = buf ? JSON.parse(new TextDecoder().decode(buf)) : {}, rows = new Map();
    for (let i = 0, id = 0, n = 0; i < (doc.c?.length || 0); i += 2) {
      const letters = doc.k[doc.c[i + 1]];
      rows.set(id += doc.c[i], [n, letters]);
      n += letters.length || 1;
    }
    if (rows.size) { MV.doc = doc; MV.rows = rows; }
  } catch {}
  MV.busy = null;
})();
// what a version of a card was worth then and is now, Near Mint: {was, now, late:
// it had no price that day, so was is its first one after, rare: too few sell to go by}.
// null when that can't be said
function moved(c, fin, key) {
  const at = MV.rows?.get(c.id);
  if (!at || c.k > 0) return null;
  const k = finOf(c, fin) || c.fin?.[0][0] || "", j = at[1] ? at[1].indexOf(k) : 0, was = j < 0 || (!at[1] && finOf(c, fin)) ? 0 : MV.doc.p[key][at[0] + j];
  const now = finOf(c, fin) ? c.fin.find(([x]) => x === k)[1] : c.p;
  return was && now ? {was: Math.abs(was), now, late: was < 0, rare: MV.doc.s[at[0] + j] !== "1"} : null;
}
// the same for the copies of a card you have, all together, each in its condition.
// Slabs have no past prices
function movedCopies(c, copies, key) {
  let was = 0, now = 0, late = false, rare = true;
  for (const x of copies) {
    const m = !x.gr && moved(c, x.fin, key), p = m && copyPrice(c, x).p;
    if (!p) continue;
    now += p; was += p * m.was / m.now; late ||= m.late; rare &&= m.rare;
  }
  return was ? {was, now, late, rare} : null;
}
const pctOf = m => { const v = (m.now / m.was - 1) * 100, a = Math.abs(v); return `${v > 0 ? "+" : "−"}${a < 10 || (v < 0 && a > 99) ? a.toFixed(1) : Math.round(a).toLocaleString()}%`; };

/* ================================================================ routing */
// MEM: what each page looked like (scroll, how many cards drawn, filters) so
// coming back to it puts it back; following a link into a page starts it fresh
const MEM = new Map();
const CUR = {path: null, kind: null, shown: [], drawn: 0, f: null, from: null};
let forward = false, sheetPushed = false;

function parseHash() {
  const [path, qs] = (location.hash.slice(1) || "/sets").split("?");
  const parts = path.split("/").filter(Boolean);
  const kind = ["sets", "set", "dex", "mon", "scan", "search", "col", "about", "log", "only", "movers", "wish"].includes(parts[0]) ? parts[0] : "sets";
  return {path: "/" + (parts.length ? parts.join("/") : "sets"), kind, arg: parts[1] ? decodeURIComponent(parts[1]) : null, sub: parts[2] || "",
          card: new URLSearchParams(qs || "").get("c")};
}
function remember() {
  if (CUR.path && CUR.kind !== "scan") MEM.set(CUR.path, {y: window.scrollY, drawn: CUR.drawn, f: CUR.f});
}
function route() {
  if (!D) return;
  const r = parseHash();
  if (r.path !== CUR.path) {
    const was = CUR.path;
    remember();
    sheetPushed = false;
    if (forward) { MEM.delete(r.path); CUR.from = was; } else if (CUR.from === r.path) CUR.from = null;
    forward = false;
    endSelect();
    draw(r);
  }
  syncSheet(r.card);
}
function rerender() {
  remember();
  const path = CUR.path, then = CUR.then, open = filterOpen();
  CUR.path = null;
  draw(parseHash());
  if (path === CUR.path) CUR.then = then;        // (its graph, drawn in a moment, puts the cards back on it)
  if (path !== CUR.path) return;
  if (open) openFilter(true);
  syncSheet(parseHash().card);
}
function draw(r) {
  endArrange();
  main.style.minHeight = "";
  CUR.path = r.path; CUR.kind = r.kind; CUR.shown = []; CUR.drawn = 0; CUR.f = null;
  CUR.progress = null; CUR.tile = null; CUR.ver = null; CUR.arrange = null; CUR.then = ""; CUR.past = null; main.onclick = null;
  clearTimeout(TAP.t); TAP.t = 0; TAP.i = -1;
  if (CUR.io) CUR.io.disconnect();
  const tab = {set: "sets", only: "search", movers: "search", mon: "dex", wish: "col"}[r.kind] || r.kind;
  for (const a of document.querySelectorAll(".tabs a")) a.classList.toggle("on", a.dataset.tab === tab);
  $("#back").classList.toggle("hidden", !["set", "mon", "about", "log", "only", "movers", "wish"].includes(r.kind));
  $("#info").classList.toggle("hidden", r.kind === "about");
  $("#news").classList.toggle("hidden", r.kind === "log");
  if (r.kind !== "scan") stopCamera();
  $("#bar").classList.toggle("over", r.kind === "scan");
  if (r.kind === "set") viewSet(r.arg);
  else if (r.kind === "about") viewAbout();
  else if (r.kind === "log") viewLog();
  else if (r.kind === "mon") viewMon(+r.arg, r.sub);
  else if (r.kind === "only") viewOnly();
  else if (r.kind === "movers") viewMovers();
  else if (r.kind === "wish") viewWish(r.arg);
  else if (r.kind === "scan") viewScan();
  else if (r.kind === "dex") viewDex();
  else if (r.kind === "search") viewSearch();
  else if (r.kind === "col") viewCol();
  else viewSets();
  renderPriceBar(); markNew();
  const m = MEM.get(r.path);
  if (m) {
    while (CUR.drawn < Math.min(m.drawn, CUR.shown.length)) drawMore();
    requestAnimationFrame(() => window.scrollTo(0, m.y));
  } else if (!CUR.kept) window.scrollTo(0, 0);
  CUR.kept = false; window.First = null;
}
function setTitle(t, sub = "") { $("#title").textContent = t; $("#subtitle").textContent = sub; document.title = t === "Cardex" ? t : `${t} · Cardex`; }

window.addEventListener("hashchange", route);
document.addEventListener("click", e => {
  const a = e.target.closest("a[href^='#/']");
  if (!a) return;
  if (a.dataset.tab) {
    // a tab puts you back where you were in it; tapped again, the top
    if (CUR.path === "/" + a.dataset.tab) { e.preventDefault(); window.scrollTo({top: 0, behavior: "smooth"}); }
    return;
  }
  forward = true;
});
$("#back").onclick = () => {
  if (CUR.from) history.back();
  else location.replace(CUR.kind === "mon" ? "#/dex" : CUR.kind === "wish" ? "#/col" : ["only", "movers"].includes(CUR.kind) ? "#/search" : "#/sets");
};

/* ================================================================ sets */
// a main set: has a logo, or is a big new expansion whose logo isn't out yet
const isMain = s => !!s.logo || (s.count >= 100 && s.era !== "Other Promos & Reprints" && !/battle academy|trainer kit/i.test(s.name));
// which sets the Sets page shows. The ones in neither language (s.ww) are a card
// or two each, so they're only on Search, under Language exclusives
const SETLANGS = [["en", "EN", "English"], ["jp", "JP", "Japanese"]];
const langOf = s => s.ww ? "" : s.jp ? "jp" : "en";
// what the Sets page looks like, for index.html to show at once next time
let firstT = 0;
function keepFirst(page) {
  clearTimeout(firstT);
  firstT = setTimeout(() => { const s = JSON.stringify(page); try { if (localStorage.getItem("cardex.first") !== s) localStorage.setItem("cardex.first", s); } catch {} }, 1000);
}
function viewSets() {
  const n = D.cards.length, at = D.raw.prices || D.raw.catalog;
  setTitle("Cardex", `${n.toLocaleString()} cards · ${D.sets.length} sets${at ? " · prices " + day(at) : ""}`);
  const f = CUR.f = MEM.get(CUR.path)?.f || {q: "", lang: SETLANGS.find(([k]) => k === store.get("setLang", "en"))?.[0] || "en"};
  const tools = `<div class="tools"><div class="row">${searchBox("Find a set", f.q)}<div class="slang" id="setlang" role="group" aria-label="Language">${SETLANGS.map(([k, t, name]) => `<button data-lang="${k}" aria-label="${name}">${t}</button>`).join("")}</div></div></div>`;
  // last time's is on the screen already (index.html): what's the same in it stays,
  // with how far down you are and what you've typed
  const last = window.First?.tools === tools && $("#sets") ? window.First : null;
  if (last) { CUR.kept = true; f.q = $(".tools input").value; $(".tools .clear").classList.toggle("hidden", !f.q); }
  else main.innerHTML = tools + `<div id="sets"></div>`;
  const list = $("#sets"), sub = $("#subtitle").textContent;
  let shown = last?.list;
  const show = html => { if (html !== shown) list.innerHTML = shown = html; };
  const tile = s => `<a class="stile" href="#/set/${esc(s.slug)}">
      <div class="slogo">${s.logo ? `<img src="${esc(s.logo)}" alt="" loading="lazy">` : `<span>${esc(s.code || "")}</span>`}</div>
      <div class="sname">${esc(s.name)}</div>
      <div class="sfoot"><span>${esc(day(s.date))}</span><span>${s.count.toLocaleString()}${s.code ? " · " + esc(s.code) : ""}</span></div></a>`;
  const fill = () => {
    const words = fold(f.q).split(/\s+/).filter(Boolean);
    const ok = s => words.every(w => fold(`${s.name} ${s.code || ""} ${s.era}`).includes(w));
    for (const b of $("#setlang").children) { b.classList.toggle("on", b.dataset.lang === f.lang); b.setAttribute("aria-pressed", b.dataset.lang === f.lang); }
    const found = D.sets.filter(ok), here = found.filter(s => langOf(s) === f.lang);
    const by = key => here.reduce((m, s) => m.set(key(s), [...(m.get(key(s)) || []), s]), new Map());
    const era = (title, inside) => `<section class="era"><h2>${esc(title)}</h2>${inside}</section>`, tall = s => `<div class="sgrid bare tall">${s.map(tile).join("")}</div>`;
    if (!here.length) {
      const [, , name] = SETLANGS.find(([k]) => k === f.lang);
      show(`<div class="empty">No ${name} sets match.</div><div class="try">${SETLANGS.map(([k, , t]) => [k, t, found.filter(s => langOf(s) === k).length]).filter(([, , n]) => n)
        .map(([k, t, n]) => `<button class="chip" data-lang="${k}">${t}<span class="n">${n}</span></button>`).join("")}</div>`);
    } else if (f.lang === "jp") show([...by(s => s.date.slice(0, 4) || "No date")].map(([y, s]) => era(y, tall(s))).join(""));
    else {
      // sets with a logo by era, then the rest (promos, kits, reprint groups)
      const eras = D.eras.filter(e => !e.jp).map(e => ({name: e.name, sets: e.sets.map(i => D.sets[i]).filter(ok)}));
      const main_ = eras.map(e => [e, e.sets.filter(isMain)]).filter(([, s]) => s.length);
      const more = eras.map(e => [e, e.sets.filter(s => !isMain(s))]).filter(([, s]) => s.length);
      show(main_.map(([e, s]) => era(e.name, `<div class="sgrid">${s.map(tile).join("")}</div>`)).join("") +
        (more.length ? era("Promos, kits & reprints", more.map(([e, s]) => `<h3>${esc(e.name)}</h3><div class="sgrid bare">${s.map(tile).join("")}</div>`).join("")) : ""));
    }
    if (!f.q) keepFirst({tools, list: shown, lang: f.lang, sub});
  };
  main.onclick = e => {
    const b = e.target.closest("[data-lang]");
    if (!b || b.dataset.lang === f.lang) return;
    f.lang = b.dataset.lang; store.set("setLang", f.lang); fill(); window.scrollTo(0, 0);
  };
  wireSearch(v => { f.q = v; fill(); });
  fill();
  stickyShadow();
}

/* ================================================================ settings, and the changelog */
// changelog.json, next to this script: Cardex's versions, newest first. The
// button for it in the bar gets a dot until the newest one's been seen.
const LOG = {list: null};
async function loadChangelog() {
  try { LOG.list = (await (await fetch("changelog.json", {cache: "no-cache"})).json()).versions; } catch {}
  if (["about", "log"].includes(CUR.kind)) rerender(); else markNew();
}
function markNew() {
  const v = LOG.list?.[0]?.version;
  $("#news").classList.toggle("new", !!v && v !== store.get("seenVersion", null));
}
function viewAbout() {
  const top = LOG.list?.[0];
  setTitle("Settings", `Cardex${top ? " " + top.version : ""}${opened ? ` · opened in ${(opened / 1000).toFixed(1)} s` : ""}`);
  main.innerHTML = `${priceBar()}${themePanel()}${holoPanel()}${ccPanel()}<div class="panel" id="slabpanel">${slabPanelIn()}</div>${backupPanel()}<h2 class="sec">Offline</h2><div id="offline"></div>${startLine()}`;
  drawOffline(); countOffline();
}
// light, dark or the device's own (Theme is in index.html)
const themePanel = () => window.Theme ? `<div class="panel"><b>Appearance</b><div class="chips">${[["auto", "Match device"], ["light", "Light"], ["dark", "Dark"]].map(([k, t]) => `<button class="chip ${Theme.get() === k ? "on" : ""}" data-theme-pick="${k}" aria-pressed="${Theme.get() === k}">${t}</button>`).join("")}</div></div>` : "";
document.addEventListener("click", e => {
  const b = e.target.closest("[data-theme-pick]");
  if (!b) return;
  store.set("theme", b.dataset.themePick);
  Theme.apply(b.dataset.themePick);
  for (const x of b.parentNode.children) { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b); }
});
// whether a tap on a card's picture opens it full screen, to tilt it (holo.js)
const holoOn = () => !!window.WebGLRenderingContext && store.get("holo", true);
// an iPhone asks whether Cardex may use motion. If that's a no, it's dragging
// from then on, and it isn't asked again
const tiltAsk = () => Holo.askMotion().then(ok => { if (ok) return; store.set("holo", "drag"); toast("Drag only from now on. You can change it in Settings."); for (const x of document.querySelectorAll("[data-holo]")) x.classList.toggle("on", x.dataset.holo === "drag"); });
const holoPanel = () => `<div class="panel"><b>Holo cards</b><div class="muted">Tap a card's picture, then tilt your phone or drag the card to see its foil. The foil is drawn, so it's not exactly like your copy's.</div><div class="chips">${[[true, "Tilt or drag"], ["drag", "Drag only"], [false, "Off"]].map(([k, t]) => `<button class="chip ${store.get("holo", true) === k ? "on" : ""}" data-holo="${k}" aria-pressed="${store.get("holo", true) === k}">${t}</button>`).join("")}</div></div>`;
document.addEventListener("click", e => {
  const b = e.target.closest("[data-holo]");
  if (!b) return;
  store.set("holo", {true: true, false: false}[b.dataset.holo] ?? "drag");
  if (b.dataset.holo === "true") tiltAsk();
  for (const x of b.parentNode.children) { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b); }
});
function viewLog() {
  const top = LOG.list?.[0];
  setTitle("Changelog", top ? `Cardex ${top.version}` : "Cardex");
  if (top) store.set("seenVersion", top.version);
  main.innerHTML = !LOG.list ? `<div class="empty">Couldn't load the version history. Check your connection.</div>`
    : `<div class="vers">${LOG.list.map((v, i) => `<div class="ver">
        <div class="hline"><b>v${esc(v.version)}${i ? "" : `<em class="tag">You're on this</em>`}</b><span>${esc(day(v.date))}</span></div>
        <h3>${esc(v.title)}</h3><ul>${v.notes.map(n => `<li>${esc(n)}</li>`).join("")}</ul></div>`).join("")}</div>`;
}

/* ================================================================ offline */
// Cards, main prices and the app are always on the phone. The rest is fetched
// when it's needed and kept from then on; these two get all of it at once, to
// have at a card show with no signal: the data (prices by condition, sales,
// graphs, what the scanner needs) and the pictures (pics.js).
const OFF = {job: null, next: false, note: {}, have: null, used: null, room: null, lang: store.get("picLang", "all"), big: store.get("picBig", true)};
const DATA_MB = 60;      // what it comes to
const PIC_KB = {en: [21.3, 114], jp: [15.7, 129], x: [46, 132], own: [40, 313], logo: 26, sprite: 1, art: 144};      // and a picture, on average: a card's small and big one
const size = b => b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${b >= 1e7 || !b ? Math.round(b / 1e6) : (b / 1e6).toFixed(1)} MB`;
// the pictures to have: Map of its key (pics.js): how big one like it is. Set
// logos and Pokémon first, there are few of them, then the cards: your own and
// then the newest sets', and all the small ones before any big one
function picList() {
  const list = new Map(), big = new Map(), add = c => {
    if (OFF.lang !== "all" && c.set.jp && !owned(c)) return;
    let at = c;                                          // the card whose picture it shows
    while (at && !at.own && at.pic !== undefined) at = at.pic;
    if (!at || (at.x && !at.x.pic)) return;
    const other = at.own || at.x, [s, b] = PIC_KB[at.own ? "own" : at.x ? "x" : at.set.jp ? "jp" : "en"];
    list.set(other ? Pics.key(pic(at)) : at.id, s * 1e3);
    if (OFF.big) big.set(other ? Pics.key(pic(at, true)) : -at.id, b * 1e3);
  };
  for (const s of D.sets) if (s.logo && (OFF.lang === "all" || !s.jp)) list.set(Pics.key(s.logo), PIC_KB.logo * 1e3);
  for (const n of D.mons.keys()) { list.set(sprite(n), PIC_KB.sprite * 1e3); if (OFF.big) big.set(artwork(n), PIC_KB.art * 1e3); }
  for (const e of COL.data.cards) { const c = D.byKey.get(e.key); if (c) add(c); }
  for (const s of [...D.sets].sort((a, b) => !!a.jp - !!b.jp || b.date.localeCompare(a.date))) D.bySet[s.i].forEach(add);
  for (const [k, v] of big) list.set(k, v);
  return list;
}
const picURL = k => typeof k === "string" ? k : cardImg(Math.abs(k), k < 0 ? "in_1000x1000" : "200w");
// the ones there's no picture of: looked for again after half a year, or a few
// days for a new set's, which get theirs around when it comes out
function noPicture(none) {
  const now = Date.now(), young = new Set();
  for (const s of D.sets) if (now - new Date(s.date) < 90 * 864e5) for (const c of D.bySet[s.i]) young.add(c.id);
  return new Set(none.filter(([k, at]) => now - at < (young.has(Math.abs(k)) ? 3 : 180) * 864e5).map(([k]) => k));
}
async function countOffline() {
  countSold();
  try {
    const [ids, none, bytes, est, cache] = await Promise.all([Pics.ids(), Pics.none(), Pics.bytes(), navigator.storage?.estimate?.().catch(() => null), openCache()]);
    OFF.have = {ids: new Set(ids), none: noPicture(none), bytes};
    OFF.used = est?.usage ?? null; OFF.room = est?.quota ? est.quota - est.usage : null;
    // (the browser can clear what it kept)
    if (store.get("offData", null) && !await cache?.match(DATA + "stamps/0.bin")) store.set("offData", null);
  } catch { OFF.have ||= {ids: new Set(), none: new Set(), bytes: 0}; }
  drawOffline();
}
// once it's been going for a bit
function timeLeft(job) {
  const s = (Date.now() - job.at) / 1000, left = s * (job.total - job.done) / job.done / 60;
  return s < 20 || !job.done ? "" : left < 1.5 ? ", about a minute left" : left < 90 ? `, about ${Math.round(left)} minutes left` : `, about ${(left / 60).toFixed(1).replace(".0", "")} hours left`;
}
// (not while a finger's on one of its buttons: the tap would be lost with it)
let offHeld = 0, offLate = false;
document.addEventListener("pointerdown", e => { offHeld = e.target.closest?.("#offline button, #offline .chip") ? Date.now() : 0; });
for (const k of ["pointerup", "pointercancel"]) document.addEventListener(k, () => { if (offHeld) setTimeout(() => { offHeld = 0; if (offLate) drawOffline(); }, 400); });
function drawOffline() {
  const el = $("#offline");
  if (!el || !D) return;
  if (Date.now() - offHeld < 3000) { offLate = true; return; }
  offLate = false;
  const job = OFF.job, saved = store.get("offData", null), have = OFF.have, sold = OFF.sold;
  const running = kind => job.ask ? `<div>${esc(job.ask.text)}</div><div class="links"><button class="btn primary" data-off-yes>Download</button><button class="btn" data-off-stop>Not now</button></div>`
    : job.stage ? `<progress ${job.total ? `max="${job.total}" value="${job.done}"` : ""}></progress>
    <div class="muted">${esc(job.stage)}${job.total ? ` ${Math.floor(100 * job.done / job.total)}%.` : ""} Keep Cardex open.</div>
    ${job.fixed ? "" : `<div class="links"><button class="btn" data-off-stop>${job.stop ? "Stopping…" : "Stop"}</button></div>`}`
    : `<progress max="${job.total}" value="${job.done}"></progress>
    <div class="muted">${kind !== "data" ? `${job.n.toLocaleString()} of ${plural(job.of, kind === "sold" ? "photo" : "picture")}` : `${Math.floor(100 * job.done / job.total)}%`}, ${size(job.bytes)} downloaded${timeLeft(job)}. Keep Cardex open.</div>
    <div class="links"><button class="btn" data-off-stop>${job.stop ? "Stopping…" : "Stop"}</button></div>`;
  const note = k => OFF.note[k] ? `<div class="err">${esc(OFF.note[k])}</div>` : "";
  const stale = saved && saved.prices !== D.raw.prices, off = job ? "disabled" : "";
  const list = have && !job && picList(), left = list && [...list].filter(([id]) => !have.ids.has(id) && !have.none.has(id));
  if (list) OFF.all = [...list.values()].reduce((n, b) => n + b, 0);
  const more = left && left.reduce((n, [, b]) => n + b, 0);
  el.innerHTML = `<div class="panel"><div class="hline"><b>Card data</b><span class="muted">about ${DATA_MB} MB</span></div>
      <div class="muted">Every card's prices by condition, recent sales, price graphs, and everything the scanner uses. The cards and their main prices are always saved.${saved ? " This updates itself about once a week, when you open Cardex." : ""}</div>
      ${job?.kind === "data" ? running("data") : `${saved ? `<div>Saved, with prices from ${esc(priceAt(saved.prices))}.${stale ? " There are newer ones." : ""}</div>` : ""}${note("data")}
      <div class="links"><button class="btn ${saved && !stale ? "" : "primary"}" data-off-data ${off}>${saved ? "Update" : "Download card data"}</button></div>`}</div>
    <div class="panel"><div class="hline"><b>Pictures</b><span class="muted">${OFF.all ? `about ${size(OFF.all)}` : ""}</span></div>
      <div class="muted">Every card there's a picture of, set logos and Pokémon. Full size is the sharp picture you see when you open a card. Use Wi-Fi: you can stop and carry on later.</div>
      ${job?.kind === "pics" ? running("pics") : !left ? (have ? "" : `<div class="muted">Checking what's saved…</div>`) : `<div class="chips">${[["en", "English"], ["all", "Every language"]].map(([k, t]) => `<button class="chip ${OFF.lang === k ? "on" : ""}" data-off-lang="${k}" ${off}>${t}</button>`).join("")}</div>
      <div class="chips">${[["", "Small only"], ["1", "Full size too"]].map(([k, t]) => `<button class="chip ${OFF.big === !!k ? "on" : ""}" data-off-big="${k}" ${off}>${t}</button>`).join("")}</div>
      ${have.ids.size ? `<div>${plural(have.ids.size, "picture")} saved, ${size(have.bytes)}.${left.length ? "" : " That's all of them."}</div>` : ""}${note("pics")}
      <div class="links">${left.length ? `<button class="btn primary" data-off-pics ${off}>Download ${have.ids.size ? `${left.length.toLocaleString()} more` : "pictures"}, about ${size(more)}</button>` : ""}${have.ids.size ? `<button class="btn" data-off-clear ${off}>Delete pictures</button>` : ""}</div>`}</div>
    <div class="panel"><div class="hline"><b>Photos of sold cards</b><span class="muted">${D.raw.sold ? `about ${size(D.raw.sold * SOLD_KB * 1e3)}` : ""}</span></div>
      <div class="muted">Sellers' photos of the last few copies that sold, for cards over $20. With a signal you see them without downloading, so this is for card shows. It only happens when you tap it: newer photos come in, older ones are deleted, and the card data is updated too.</div>
      ${job?.kind === "sold" ? running("sold") : `${sold ? `<div>${plural(sold.n, "photo")} saved, about ${size(sold.n * SOLD_KB * 1e3)}.${sold.at ? ` Up to date as of ${esc(day(sold.at))}.` : " Not finished: tap Update to carry on."}</div>` : ""}${note("sold")}
      ${OFF.next ? `<div class="muted">This starts once the card data is done.</div>` : job ? `<div class="muted">${job.kind === "data" ? "The card data is updating now. Tap to do this right after." : "One download at a time: this has to wait for the pictures, or stop them."}</div>` : ""}
      <div class="links"><button class="btn ${sold?.at ? "" : "primary"}" data-off-sold ${job?.kind === "pics" || OFF.next ? "disabled" : ""}>${sold ? "Update" : "Download photos"}</button>${sold ? `<button class="btn" data-off-unsold ${off}>Delete photos</button>` : ""}</div>`}</div>
    ${OFF.used ? `<div class="note pad">Cardex is using about ${size(OFF.used)} on this phone, by the browser's count.</div>` : ""}`;
}
let offDrawn = 0;
function offTick() { if (Date.now() - offDrawn > 300) { offDrawn = Date.now(); drawOffline(); } }
const pause = ms => new Promise(ok => setTimeout(ok, ms));
// one download at a time, with the screen kept on: a phone stops them when it's off
let awake = null;
const stayAwake = async () => { try { awake = await navigator.wakeLock?.request("screen"); } catch {} };
document.addEventListener("visibilitychange", () => { if (OFF.job && !OFF.job.quiet && document.visibilityState === "visible") stayAwake(); });
async function offJob(kind, total, of, work, quiet) {
  if (OFF.job) return;
  const job = OFF.job = {kind, total, of, done: 0, n: 0, bytes: 0, at: Date.now(), stop: false, quiet};
  OFF.note[kind] = ""; drawOffline(); if (!quiet) stayAwake();
  navigator.storage?.persist?.().catch(() => {});
  try { await work(job); }
  catch (e) {
    job.stop = true;
    OFF.note[kind] = e.only ? e.say : e.name === "QuotaExceededError" ? "This phone has no more room for Cardex. What's downloaded so far is saved."
      : `${e.say || "The connection dropped."} What's downloaded so far is saved: tap to carry on.`;
  }
  OFF.job = null;
  awake?.release?.().catch(() => {}); awake = null;
  if (kind === "pics") OFF.have = null;           // counted again below, which takes a while
  const next = OFF.next && !job.quit;
  OFF.next = false; countSold(); drawOffline();
  if (next) return saveSold();
  await countOffline();
}
// a few at a time, till they're done, it's stopped or one fails
async function several(n, list, job, one) {
  let i = 0;
  const ends = await Promise.allSettled(Array.from({length: n}, async () => {
    while (i < list.length && !job.stop) {
      try { await one(list[i++]); } catch (e) { job.stop = true; throw e; }
      offTick();
    }
  }));
  const bad = ends.find(x => x.reason);
  if (bad) throw bad.reason;
}
async function tryFetch(url, opts) {
  for (let n = 0; ; n++) try {
    const r = await fetch(url, {...opts, signal: AbortSignal.timeout?.(60e3)});
    return {status: r.status, buf: r.ok ? await r.arrayBuffer() : null, type: r.headers.get("content-type")};
  } catch (e) { if (n === 3) throw e; await pause(1500 * (n + 1)); }
}
const saveData = quiet => offJob("data", 0, 0, dataWork, quiet);
async function dataWork(job) {
  job.total = D.sets.length + 64 + 3 + Object.keys(STAMPED).length; job.done = 0;
  const cache = await openCache(), prices = D.raw.prices, scans = scanRev();
  if (!cache) throw {say: "This browser won't let Cardex save files."};
  const get = async url => {
    const {status, buf} = await tryFetch(url, {cache: "no-cache"});
    if (!buf && status !== 404) throw {refused: true, say: `The download was refused (${status}). Try again in a while.`};
    if (buf) job.bytes += buf.byteLength;
    return buf;
  };
  const keep = async path => {
    const buf = await get(DATA + path);
    if (buf || path.endsWith(".json")) await cache.put(DATA + path, new Response(buf || "{}"));   // {}: it has none, known without a signal too
    return !!buf;
  };
  const sets = [...D.sets].sort((a, b) => !!a.jp - !!b.jp).map(s => s.slug);
  const work = [async () => { if (await keep("scan2.bin")) store.set("scanCards", scans); },
    () => keep("moves.json"),
    async () => { for (const f of ["signed.bin", ...new Set([...UNSTAMP.values()].map(([slug]) => `stamped/un-${slug}.webp`))]) await get(f); },   // sw.js keeps these
    ...Array.from({length: 64}, (_, n) => () => keep(`stamps/${n}.bin`)),
    ...Object.keys(STAMPED).map(g => () => keep(`ebay/${g}.json`)),
    ...sets.map(g => async () => {
      if (await keep(`cond/${g}.json`)) await keep(`hist/${g}.json`);
      else await cache.put(DATA + `hist/${g}.json`, new Response("{}"));         // no prices, so no past ones
    })];
  await several(6, work, job, async f => { await f(); job.done++; });
  if (!job.stop) { store.set("offData", {prices, at: Date.now()}); forgetConds(); }
}
// Once it's been downloaded, the card data is kept no more than a week old: a
// phone only lets Cardex do that while it's open, so it's when you open it. Not
// while you're scanning, nor on mobile data where the phone says so (iPhones don't)
async function weekly() {
  const saved = store.get("offData", null), net = navigator.connection, now = Date.now();
  if (!D || !saved || OFF.job || CUR.kind === "scan" || !navigator.onLine || net?.type === "cellular" || net?.saveData) return;
  if (saved.prices === D.raw.prices || now - (saved.at || Date.parse(saved.prices)) < 7 * 864e5) return;
  if (now - store.get("offTried", 0) < 6 * 3600e3) return;        // it didn't work a while ago
  store.set("offTried", now);
  await pause(4000);                                              // what you opened it for first
  if (OFF.job || CUR.kind === "scan") return;
  await saveData(true);
}

/* ---- the photos of sold ones */
const SOLD_KB = 165;             // one, on average
// {n: how many are saved, at: when all there were had been, null if it stopped
// partway, prices: the card data's it goes with}
const countSold = () => { OFF.sold = store.get("soldHave", null); };
// the ones the saved card data has: your own cards' first, then the dearest's
async function soldList() {
  const cache = await openCache(), found = [], sets = [...D.sets];
  await Promise.all(Array.from({length: 8}, async () => { for (let s; s = sets.pop();) {
    const r = await cache.match(DATA + `cond/${s.slug}.json`);
    if (!r) continue;
    for (const [id, e] of Object.entries(await r.json())) if (e.ph?.length) {
      const c = D.byId.get(+id);
      found.push([c && owned(c) ? 1e9 : c?.p || 0, e.ph.flatMap(x => x[9])]);
    }
  } }));
  return [...new Set(found.sort((a, b) => b[0] - a[0]).flatMap(x => x[1]))];
}
// whether a saved one is a picture: only showing it tells
const opens = id => new Promise(ok => {
  const img = new Image(), t = setTimeout(() => done(false), 30e3), done = is => { clearTimeout(t); img.onload = img.onerror = null; img.src = ""; ok(is); };
  img.onload = () => done(img.naturalWidth > 0); img.onerror = () => done(false);
  img.src = Sold.url(id, 999);                    // (a size nothing else asks for, so it's the saved one that's shown)
});
// The card data first, if there's newer. Then the ones that aren't in it anymore
// go, and the ones that aren't here yet come. Only when it's asked for: it can be
// gigabytes, and with a signal they show without being saved
// One job from the tap on, so it says what it's doing all along
const saveSold = () => offJob("sold", 0, 0, async job => {
  const stage = (what, total = 0) => { job.stage = what; job.total = total; job.done = 0; drawOffline(); };
  stage("Getting ready…");
  // it's the service worker that shows them
  const sw = navigator.serviceWorker;
  if (sw && !sw.controller) await Promise.race([new Promise(ok => sw.addEventListener("controllerchange", ok, {once: true})), pause(5000)]);
  if (!sw?.controller) throw {only: true, say: "Close Cardex, open it again and try once more: it isn't ready to save photos yet."};
  const saved = store.get("offData", null);
  if (!saved || saved.prices !== D.raw.prices) {
    stage("Step 1 of 2: updating the card data.");
    // (when it's refused, the one that's here still says which photos to get)
    try { await dataWork(job); } catch (e) { if (!saved || !e.refused || job.quit) throw e; job.stop = false; }
    if (job.stop) return;
  }
  const prices = store.get("offData", null)?.prices;
  stage("Checking which photos are new…");
  const want = await soldList(), had = new Set(await Sold.ids()), wanted = new Set(want);
  if (job.stop) return;
  const old = [...had].filter(id => !wanted.has(id));
  if (!want.length) throw {only: true, say: "There are no photos to save yet."};
  const none = new Set((await Pics.none().catch(() => [])).filter(([, at]) => Date.now() - at < 30 * 864e5).map(([k]) => k)), todo = want.filter(id => !had.has(id) && !none.has("sold:" + id));
  const need = todo.length * SOLD_KB * 1e3;
  const keep = at => { store.set("soldHave", {n: had.size, at, prices}); countSold(); };
  const room = (await navigator.storage?.estimate?.().catch(() => null)) || {}, left = room.quota ? room.quota - room.usage : null;
  const full = todo.length && left != null && need * 1.4 > left;
  if (full || need > 5e8) {
    const yes = await new Promise(ok => {
      job.ask = {ok, text: full ? `This needs about ${size(need)}, and this phone only has about ${size(left)} for Cardex. Download what fits?` : `There are ${plural(todo.length, "new photo")}, about ${size(need)}. Download them now?`};
      drawOffline();
    });
    job.ask = null;
    if (!yes) return;
  }
  if (old.length) {
    stage("Deleting the old ones.", old.length);
    await several(6, old, job, async id => { await Sold.drop(id); had.delete(id); job.done++; });
    keep(null);
    if (job.stop) return;
  }
  if (todo.length) {
    keep(null);
    Object.assign(job, {stage: "", total: todo.length, of: todo.length, done: 0, n: 0, bytes: 0, at: Date.now()}); drawOffline();
    let bad = [], last = [];                      // whether each of the last 40 was one
    try {
      await several(6, todo, job, async id => {
        for (let n = 0; ; n++) try {
          await Sold.put(id, await fetch(Sold.url(id), {mode: "no-cors", cache: "no-store", signal: AbortSignal.timeout?.(60e3)}));
          break;
        } catch (e) { if (n === 3 || e.name === "QuotaExceededError") throw e; await pause(1500 * (n + 1)); }
        if (await opens(id)) {
          had.add(id); last.push(true);
          job.bytes += SOLD_KB * 1e3;
          if (had.size % 50 === 0) keep(null);
        } else {
          await Sold.drop(id); bad.push("sold:" + id); last.push(false);
        }
        // a seller can take one down, but not this many in a row
        last = last.slice(-40);
        if (last.filter(x => !x).length >= 25) { bad = []; throw {say: "TCGplayer stopped handing out photos. Try again in a few hours."}; }
        job.done++; job.n++;
      });
    } finally { keep(null); if (bad.length) await Pics.put([], bad).catch(() => {}); }
    if (job.stop) return;
  }
  keep(new Date().toISOString());
  toast("Photos of sold cards are up to date");
});
// TCGplayer answers 403 both for a picture it doesn't have and when it's had
// enough of being asked. After a run of them, one it did have says which it is,
// and if that's refused too this stops there.
async function savePics() {
  const have = OFF.have, todo = [...picList()].filter(([id]) => !have.ids.has(id) && !have.none.has(id));
  const need = todo.reduce((n, [, b]) => n + b, 0);
  if (OFF.room != null && need > OFF.room && !confirm(`This needs about ${size(need)}, and this phone only has about ${size(OFF.room)} for Cardex. Download what fits?`)) return;
  await offJob("pics", need, todo.length, async job => {
    // missing: [when it was asked for, id]. Only sure once one asked for later came
    let got = [], gone = [], missing = [], asked = 0, lastGood = 0, good = [...have.ids].find(k => k > 0) ?? null, checking = null;
    const unsure = () => missing.filter(([n]) => n > lastGood);
    const save = async () => {
      const g = got, m = [...gone, ...missing.filter(([n]) => n < lastGood).map(([, id]) => id)];
      got = []; gone = []; missing = unsure();
      if (g.length || m.length) await Pics.put(g, m);
    };
    const refused = {say: "TCGplayer stopped handing out pictures. Try again in a few hours."};
    const check = async () => {
      const n = ++asked;
      if (good == null || !(await tryFetch(cardImg(good), {cache: "no-store"})).buf) throw refused;
      lastGood = Math.max(lastGood, n); await save();
    };
    // from the other places a 404 says there's none. One that fails otherwise a
    // few times is left alone, and what it has stays on the list
    const tired = new Map();
    const other = async url => {
      const at = new URL(url).host;
      if (tired.get(at) >= 5) return;
      const {status, buf, type} = await tryFetch(url, {cache: "no-store"});
      if (buf) { got.push([url, {b: buf, t: type}]); job.bytes += buf.byteLength; }
      else if (status === 404) gone.push(url);
      else tired.set(at, (tired.get(at) || 0) + 1);
      if (got.length >= 40) await save();
    };
    try {
      await several(12, todo, job, async ([id, about]) => {
        if (typeof id === "string") { await other(id); job.done += about; job.n++; return; }
        if (checking) await checking;
        const n = ++asked, {status, buf, type} = await tryFetch(picURL(id), {cache: "no-store"});
        if (buf) { got.push([id, {b: buf, t: type}]); job.bytes += buf.byteLength; if (n > lastGood) { lastGood = n; good = Math.abs(id); } }
        else if (status === 403 || status === 404) missing.push([n, id]);
        else throw refused;
        job.done += about; job.n++;
        if (unsure().length >= 25) await (checking ||= check().finally(() => { checking = null; }));
        else if (got.length >= 40) await save();
      });
      if (!job.stop && unsure().length) await check();
    } finally { await save(); }
  });
}
document.addEventListener("click", async e => {
  const hit = s => e.target.closest(s);
  if (hit("#offline")) offHeld = 0;
  if (hit("[data-off-stop]")) { const job = OFF.job; if (job) { job.stop = job.quit = true; job.ask?.ok(false); drawOffline(); } return; }
  if (hit("[data-off-yes]")) return OFF.job?.ask?.ok(true);
  if (hit("[data-off-sold]") && OFF.job?.kind === "data") { OFF.next = true; return drawOffline(); }
  if (OFF.job) return;
  const lang = hit("[data-off-lang]"), big = hit("[data-off-big]");
  if (lang) { OFF.lang = lang.dataset.offLang; store.set("picLang", OFF.lang); return drawOffline(); }
  if (big) { OFF.big = !!big.dataset.offBig; store.set("picBig", OFF.big); return drawOffline(); }
  if (hit("[data-off-data]")) return saveData(false);
  if (hit("[data-off-pics]")) return savePics();
  if (hit("[data-off-sold]")) return saveSold();
  if (hit("[data-off-unsold]") && confirm(`Delete the ${plural(OFF.sold.n, "photo")} of sold cards saved on this phone? You can download them again.`)) return offJob("sold", 0, 0, async job => { job.stage = "Deleting the photos…"; job.fixed = true; drawOffline(); await Sold.clear().catch(() => {}); store.set("soldHave", null); });
  if (hit("[data-off-clear]") && confirm(`Delete the ${plural(OFF.have.ids.size, "picture")} saved on this phone? You can download them again.`)) { await Pics.clear().catch(() => {}); OFF.note.pics = ""; countOffline(); }
});

/* ================================================================ pokédex */
function viewDex() {
  setTitle("Pokédex", `${D.mons.size.toLocaleString()} Pokémon`);
  const f = CUR.f = MEM.get(CUR.path)?.f || {q: "", gen: store.get("gen", 0)};
  main.innerHTML = `<div class="tools"><div class="row">${searchBox("Name or number", f.q)}</div><div class="chips" id="gens"></div></div><div id="mons"></div>`;
  const gens = $("#gens"), list = $("#mons");
  const fill = () => {
    gens.innerHTML = [[0, "All"], ...D.gens.map(g => [g.gen, `Gen ${ROMAN[g.gen] || g.gen}`])].map(([v, t]) =>
      `<button class="chip ${f.gen === v ? "on" : ""}" data-gen="${v}">${t}</button>`).join("");
    const q = fold(f.q.trim().replace(/^#/, "")), num = /^\d+$/.test(q);
    const ok = m => !q || (num ? String(m.n).startsWith(String(+q)) : fold(m.name).includes(q));
    list.innerHTML = D.gens.filter(g => !f.gen || g.gen === f.gen).map(g => {
      const mons = g.mons.map(([n]) => D.mons.get(n)).filter(ok);
      return mons.length ? `<section class="era"><h2>Gen ${ROMAN[g.gen] || g.gen}${g.region ? " · " + esc(g.region) : ""}</h2><div class="pgrid">${mons.map(m =>
        `<a class="ptile ${m.count ? "" : "none"}" href="#/mon/${m.n}"><img src="${sprite(m.n)}" alt="" loading="lazy">
          <div class="no">${dexNo(m.n)}</div><div class="nm">${esc(m.name)}</div><div class="n">${plural(m.count, "card")}</div></a>`).join("")}</div></section>` : "";
    }).join("") || `<div class="empty">No Pokémon match.</div>`;
  };
  gens.onclick = e => {
    const b = e.target.closest("[data-gen]");
    if (!b) return;
    f.gen = +b.dataset.gen; store.set("gen", f.gen); fill(); window.scrollTo(0, 0);
  };
  wireSearch(v => { f.q = v; fill(); });
  fill();
  stickyShadow();
}

/* ================================================================ card lists */
function viewSet(slug) {
  const s = D.bySlug.get(slug);
  if (!s) return location.replace("#/sets");
  setTitle(s.name, s.era);
  // its cards, with the reprints of them from Prize Packs, League stamps and
  // so on slotted in after the card they reprint (shown when Reprints is on)
  const own = D.bySet[s.i], reps = new Set(), list = [];
  for (let k = 0; k < own.length; k++) {
    list.push(own[k]);
    if (own[k + 1] && own[k + 1].num === own[k].num) continue;      // after its pattern variants
    for (let j = k; j >= 0 && own[j].num === own[k].num; j--) for (const r of D.repsOf.get(own[j].i) || []) { list.push(r); reps.add(r); }
  }
  const hide = new Set(setOf(slug).hide), gone = list.filter(c => hide.has(c.id));
  cardList({
    arrange: {id: slug, from: `out of ${s.name}`, order: () => setOf(slug).order || null, save: order => saveSet(slug, {order}),
      remove(c) { const {hide = []} = setOf(slug); saveSet(slug, {hide: [...hide, c.id]}); return () => saveSet(slug, {hide}); }},
    hero: `<div class="hero">${s.logo ? `<div class="logo"><img src="${esc(s.logo)}" alt=""></div>` : ""}
      <div><h1>${esc(s.name)}</h1><div class="sub">${esc(s.era)} · ${esc(day(s.date))}${s.code ? " · " + esc(s.code) : ""} · ${plural(s.count, "card")}</div></div></div><div class="graph" id="setgraph"></div>${gone.length ? `<div class="note pad">You took ${plural(gone.length, "card")} out of this set. <button class="link" data-put-back="${esc(slug)}">Put ${gone.length === 1 ? "it" : "them"} back</button></div>` : ""}`,
    base: list.filter(c => !hide.has(c.id)), isRep: c => reps.has(c), kind: "set", placeholder: `Search ${s.name}`, showSet: c => reps.has(c), progress: true,
  });
}
// how you've arranged a set: {order: [card ids], hide: [the ones you took out]}
const setOf = slug => COL.data.sets[slug] || {};
function saveSet(slug, now) {
  const {order, hide} = {...setOf(slug), ...now};
  if (order || hide?.length) COL.data.sets[slug] = {...(order && {order}), ...(hide?.length && {hide})}; else delete COL.data.sets[slug];
  colPersist();
}
document.addEventListener("click", e => {
  const b = e.target.closest("[data-put-back]");
  if (b) { saveSet(b.dataset.putBack, {hide: []}); rerender(); }
});
// every card that was never printed in English, whatever the language
function viewOnly() {
  setTitle("Language exclusives", "Never printed in English");
  cardList({base: D.cards.filter(c => c.only), kind: "only", placeholder: "Search language exclusives", showSet: () => true, langs: true, progress: true});
}
// every card there is, by how much its price has changed; or one era's
function viewMovers() {
  setTitle("Gainers and fallers", "The biggest price changes");
  cardList({base: D.cards.filter(c => !c.x), kind: "movers", placeholder: "Name, set, artist…", showSet: () => true, eras: true, empty: ""});
}
// one of every card in the set: the ones the Variants, Reprints and Not legal
// buttons let in
let setLine = null;
async function drawSetGraph(cards) {
  const el = $("#setgraph"), key = cards.map(c => c.i).join();
  if (!el || (el.dataset.key === key)) return;
  el.dataset.key = key;
  const mark = setLine = {}, set = cards[0]?.set, past = await pastValue(cards.map(c => ({c})), cards.reduce((a, c) => c.set.date > a ? a : c.set.date, "9999"));
  if (setLine !== mark || !el.isConnected) return;
  if (!past) { delete el.dataset.key; el.innerHTML = ""; return; }
  drawListGraph(el, "Set value, Near Mint", past);
}
// a Pokémon's page: its cards, its cameos on other cards, and the ones that
// were never in English
function viewMon(n, sub) {
  const m = D.mons.get(n);
  if (!m) return location.replace("#/dex");
  const cameos = D.cameos.get(n) || [], japan = D.japan.get(n) || [], prints = D.prints.get(n) || [];
  const parts = [["", "Cards", m.count], ["cameos", "Cameos", cameos.length], ["prints", "Japanese", prints.length], ["japan", "Not in English", japan.length]];
  const note = c => D.pictured.get(c.i)?.find(x => x.n === n)?.note;
  setTitle(m.name, dexNo(n));
  cardList({
    hero: `<div class="hero"><div class="art"><img src="${artwork(n)}" alt=""></div>
      <div><h1>${esc(m.name)}</h1><div class="sub">${dexNo(n)} · Gen ${ROMAN[m.gen] || m.gen}${m.region ? " · " + esc(m.region) : ""} · ${plural(m.count, "card")}</div></div></div>
      <div class="seg">${parts.map(([k, t, c]) => `<button class="${k === sub ? "on" : ""}" data-seg="${k}" ${c || k === sub || !k ? "" : "disabled"}>${t}<span>${c.toLocaleString()}</span></button>`).join("")}</div>
      ${sub === "cameos" ? `<div class="note pad">Cards with ${esc(m.name)} in the picture that aren't ${esc(m.name)} cards. From RotomAmiti's Cameo Pokémon Card Database.</div>`
        : sub === "japan" ? `<div class="note pad">${esc(m.name)} cards that were never printed in English.</div>` : ""}`,
    base: sub === "cameos" ? cameos : sub === "prints" ? prints : sub === "japan" ? japan : D.byDex.get(n) || [],
    kind: "mon", placeholder: `Search ${sub === "cameos" ? `${m.name} cameos` : `${m.name} cards`}`, showSet: () => true,
    subOf: sub === "cameos" ? c => note(c) ? `${note(c)} · ${c.set.name}` : c.set.name : null, langs: sub === "japan",
    empty: sub === "cameos" ? `No ${esc(m.name)} cameos found.` : `No ${esc(m.name)} cards ${sub === "prints" ? "in Japanese" : sub ? "that aren't in English" : "yet"}.`, progress: true,
  });
  $(".seg").onclick = e => {
    const b = e.target.closest("[data-seg]");
    if (b && b.dataset.seg !== sub) location.replace(`#/mon/${n}${b.dataset.seg ? "/" + b.dataset.seg : ""}`);
  };
}
let searchText = "";
// everything there is to pick from, in sections that open: each types itself in.
// How many cards each has is counted once its section's open, a few at a time, so
// typing isn't held up. open: the ones opened since the app was
const COUNTS = {of: null, n: new Map(), open: new Set()};
function drawSubsets(el) {
  if (COUNTS.of !== D) { COUNTS.of = D; COUNTS.n = new Map(); }
  const all = Search.subsets(), left = [];
  el.innerHTML = `<a class="go" href="#/movers">Gainers and fallers</a>` + all.map(([title, items]) => `<details data-section="${esc(title)}" ${COUNTS.open.has(title) ? "open" : ""}><summary>${esc(title)}<span class="n">${items.length}</span></summary><div class="try">${items.map(x => {
    const n = x.n ?? COUNTS.n.get(x.label);
    const inside = `data-count="${esc(x.label)}">${esc(x.label)}<span class="n">${n === undefined ? "" : n.toLocaleString()}</span>`;
    // (all the exclusives have a page of their own, with their languages to filter by)
    return x.label === "Language exclusives" ? `<a class="chip" href="#/only" ${inside}</a>` : `<button class="chip" data-try="${esc(x.say)}" ${inside}</button>`;
  }).join("")}</div></details>`).join("");
  let busy = false;
  const more = () => {
    busy = false;
    if (!el.isConnected || COUNTS.of !== D) return;
    for (const label of left.splice(0, 3)) {
      const n = Search.count(label);
      COUNTS.n.set(label, n);
      const b = el.querySelector(`[data-count="${CSS.escape(label)}"] .n`);
      if (b) b.textContent = n.toLocaleString();
    }
    if (left.length) { busy = true; setTimeout(more, 25); }
  };
  for (const box of el.querySelectorAll("details")) box.addEventListener("toggle", () => {
    const title = box.dataset.section;
    if (!box.open) return COUNTS.open.delete(title);
    COUNTS.open.add(title);
    for (const x of all.find(([t]) => t === title)[1]) if (x.n === undefined && !COUNTS.n.has(x.label) && !left.includes(x.label)) left.push(x.label);
    if (left.length && !busy) { busy = true; setTimeout(more, 60); }
  });
}
// look something up from anywhere, like a card's artist
function searchFor(text) {
  searchText = text;
  if (CUR.kind !== "search") { forward = true; location.hash = "#/search"; return; }
  sheetPushed = false;
  location.replace("#/search");
  const input = $(".tools input");
  input.value = text; input.dispatchEvent(new Event("input")); window.scrollTo(0, 0);
}

function viewSearch() {
  setTitle("Search", "Every card in every set");
  cardList({base: D.cards, kind: "search", placeholder: "Name, type, artist…", showSet: () => true, search: true});
  setTimeout(Search.warm, 60);
  const input = $(".tools input");
  if (!input.value && !matchMedia("(pointer: coarse)").matches) input.focus();
}

function cardList({hero = "", base, kind, placeholder, showSet, isRep, search = false, empty = "No cards match.", filters = true, progress = false, subOf = null, langs = false, eras = false, wish = null, arrange = null, act = "", tail = ""}) {
  const every = base, world = search || eras;
  // a watchlist keeps its own sort, and so does a set you've put in an order of your own
  const sorts = () => [...(arrange?.order() ? [["own", "My order"]] : []), ...SORTS[kind]], known = v => [...sorts(), ...MOVES].some(([k]) => k === v);
  const sortKey = () => arrange && (wish || arrange.order()) ? `sort.${kind}.${arrange.id}` : "sort." + kind;
  let sorted = l => [...l];
  const f = CUR.f = MEM.get(CUR.path)?.f || {q: search ? searchText : "", off: [], rar: [], langs: [], eras: [], own: "",
    sort: [store.get(sortKey()), arrange?.sort, store.get("sort." + kind), [...sorts(), ...MOVES].find(([k]) => k !== "own")[0]].find(known)};
  if (!known(f.sort)) f.sort = [...SORTS[kind], ...MOVES][0][0];
  const option = ([v, t]) => `<option value="${v}" ${f.sort === v ? "selected" : ""}>${t}</option>`;
  const options = () => `${sorts().map(option).join("")}<optgroup label="Price change">${MOVES.map(option).join("")}</optgroup>`;
  // one line: the search, the sort and the filter, which opens under it
  main.innerHTML = `${hero}<div id="toolsat"></div><div class="tools">
      <div class="row">${searchBox(placeholder, f.q)}<select class="sort" aria-label="Sort">${options()}</select><button class="fbtn" id="fbtn" aria-expanded="false" aria-controls="fpanel">Filter<b id="fn"></b></button></div>
      <div class="fpanel hidden" id="fpanel" role="group" aria-label="Filter">${["eras", "rar", "ownf", "langs", "opts"].map(id => `<div class="fsec" id="${id}"></div>`).join("")}
        <div class="fend"><button class="btn" data-fclear>Clear</button><button class="btn primary" data-fdone>Done</button></div></div>
      <div class="then hidden" id="then"></div><div class="chips small hidden" id="moves"></div><div class="chips small hidden" id="read"></div></div>
    <div class="mons hidden" id="monhits"></div><div class="have hidden" id="have"></div><div class="cbar"><div class="count" id="count"></div>${act}</div><div class="grid" id="grid"></div><div class="more" id="more"></div>${tail}`;
  // a part of the filter: [value, name, picked, how many] each, as many picked as you like
  const picks = (id, title, attr, rows) => {
    $("#" + id).innerHTML = rows.length ? `<div class="fh">${title}</div>${rows.map(([v, t, on, n]) =>
      `<button class="fopt ${on ? "on" : ""}" role="checkbox" aria-checked="${!!on}" ${attr}="${esc(v)}"><i>${ICON.check}</i><span>${esc(t)}</span><span class="n">${n == null ? "" : n.toLocaleString()}</span></button>`).join("")}` : "";
  };
  let eraN = null;
  const rep = isRep || (c => c.of >= 0);
  let tog = [];
  // how much of this set or Pokémon you have, and the Have / Need chips' counts
  const progressLine = () => {
    if (!progress) return;
    const have = tog.filter(owned), pct = tog.length ? have.length / tog.length : 0;
    const total = have.reduce((t, c) => t + worth(c, owned(c).copies), 0);
    $("#have").innerHTML = `<div class="hline"><span>You have <b>${have.length.toLocaleString()}</b> of ${tog.length.toLocaleString()}${have.length ? ` · ${Math.floor(pct * 100)}%` : ""}</span>${have.length ? `<span>${money(total)}</span>` : ""}</div>
      <div class="meter"><i style="width:${(pct * 100).toFixed(1)}%"></i></div>`;
    $("#have").classList.toggle("hidden", !tog.length);
    for (const [k, n] of [["have", have.length], ["need", tog.length - have.length]]) {
      const b = $(`[data-ownf="${k}"] .n`);
      if (b) b.textContent = n.toLocaleString();
    }
  };
  CUR.progress = progressLine;
  const update = () => {
    // by how much the price has changed: the file with the past ones comes first
    const move = MOVES.some(([k]) => k === f.sort) && f.sort, key = moveSpan(), least = moveMin(kind);
    if (move && !MV.rows) loadMoves().then(() => { if (CUR.update === update && MV.rows) update(); else if (CUR.update === update) $("#grid").innerHTML = `<div class="empty" style="grid-column: 1 / -1">Couldn't load past prices. Check your connection.<br><br><button class="btn" data-moves-again>Try again</button></div>`; });
    const past = move && MV.rows ? MV.doc.d?.[key] : null;
    $("#moves").innerHTML = move ? MOVE_SPANS.map(([k, t]) => `<button class="chip ${k === key ? "on" : ""}" data-move="${k}" aria-label="${t}">${k}</button>`).join("")
      + `<select class="chip" data-move-min aria-label="Least a card is worth">${MOVE_MIN.map(v => `<option value="${v}" ${v === least ? "selected" : ""}>${v ? `$${v} and up` : "Any price"}</option>`).join("")}</select>` : "";
    $("#moves").classList.toggle("hidden", !move);
    if (eras) {
      const all = D.eras.filter(e => e.sets.some(i => !D.sets[i].ww)).map(e => e.name);
      if (!eraN) { eraN = new Map(); for (const c of every) eraN.set(c.set.era, (eraN.get(c.set.era) || 0) + 1); }
      f.eras = f.eras.filter(e => all.includes(e));
      base = f.eras.length ? every.filter(c => f.eras.includes(c.set.era)) : every;
      picks("eras", "Era", "data-era", all.map(e => [e, e, f.eras.includes(e), eraN.get(e) || 0]));
    }
    // what was typed means (search.js), and how each part of it was read:
    // tap one to have it be just a word
    const found = f.q.trim() ? Search.find(f.q, base, new Set(f.off)) : null;
    f.off = found ? found.phrases.filter(p => !p.on).map(p => p.label) : [];
    $("#read").innerHTML = (found?.phrases || []).map(p => `<button class="chip read ${p.on ? "on" : ""}" data-read="${esc(p.label)}" aria-pressed="${p.on}" aria-label="${p.on ? `Don't read it as ${esc(p.label)}` : `Read it as ${esc(p.label)}`}">${esc(p.label)}${p.on ? ICON.x : ICON.plus}</button>`).join("");
    $("#read").classList.toggle("hidden", !found?.phrases.length);
    // (asked for by name, like "staff", the ones that are switched off are let in)
    const lets = k => world && !!found?.lets.includes(k);
    const okV = c => !filters || !c.v || (isBall(c) ? OPT.balls : OPT.variants) || lets("V"), okN = c => !filters || OPT.ntl || !c.ntl || lets("N"), okR = c => !filters || OPT.reprints || !rep(c) || lets("R");
    const okJ = c => !world || OPT.japan || !!f.eras.length || !c.set.jp || lets("J");
    const idle = search && !found && !f.rar.length;
    // the toggles and their counts, for what's here (of what's found, in Search)
    const pool = search && found ? found.list : base;
    const opts = [["balls", "Ball patterns", pool.filter(c => c.v && isBall(c) && okN(c) && okR(c) && okJ(c)).length],
                  ["variants", "Variants", pool.filter(c => c.v && !isBall(c) && okN(c) && okR(c) && okJ(c)).length],
                  ["reprints", "Reprints", pool.filter(c => rep(c) && okV(c) && okN(c) && okJ(c)).length],
                  ["ntl", "Not legal", pool.filter(c => c.ntl && okV(c) && okR(c) && okJ(c)).length],
                  ["japan", eras ? "Japanese" : "Other languages", world && !f.eras.length ? pool.filter(c => c.set.jp && okV(c) && okN(c) && okR(c)).length : 0]].filter(o => filters && (o[2] || (world && OPT[o[0]] && !f.eras.length)));
    let list = tog = base.filter(c => okV(c) && okN(c) && okR(c) && okJ(c));
    if (kind === "set") drawSetGraph(tog);
    // which language, among the ones that aren't in English
    const spoken = new Map();
    if (langs) for (const c of list) for (const l of langsOf(c)) spoken.set(l, (spoken.get(l) || 0) + 1);
    f.langs = f.langs.filter(l => spoken.has(l));
    picks("langs", "Language", "data-lang", spoken.size > 1 ? [...spoken].sort((a, b) => b[1] - a[1]).map(([l, n]) => [l, l, f.langs.includes(l), n]) : []);
    if (f.langs.length) list = tog = list.filter(c => langsOf(c).some(l => f.langs.includes(l)));
    picks("ownf", "Your collection", "data-ownf", progress && tog.length ? [["have", "Have", f.own === "have"], ["need", "Need", f.own === "need"]] : []);
    picks("opts", "Also show", "data-opt", opts.map(([k, t, n]) => [k, t, OPT[k], n]));
    let hid = "";
    if (found) {
      const its = new Set(found.list), all = list;
      list = list.filter(c => its.has(c));
      // all of them are ones that are switched off: show them anyway
      if (!list.length && its.size && !f.langs.length) {
        list = all.length === base.length ? [] : found.list;
        const why = [[c => !okV(c), "variants"], [c => !okR(c), "reprints"], [c => !okN(c), "not tournament legal"], [c => !okJ(c), "in other languages"]].filter(([no]) => list.some(no)).map(([, t]) => t);
        if (list.length) hid = `Only found among the cards that are ${why.join(" or ")}.`;
      }
    }
    // a version was asked for, like reverse holo: it's the one shown and priced
    const ver = c => wish ? finOf(c, wish.get(c).fin) : found?.fin && kind !== "col" && c.fin ? finOf(c, c.fin.map(([k]) => k).find(k => found.fin.includes(k))) : "";
    const cost = c => ver(c) ? c.fin.find(([k]) => k === ver(c))[1] : c.p;
    CUR.ver = ver;
    const counts = new Map();
    for (const c of list) counts.set(c.r, (counts.get(c.r) || 0) + 1);
    const rars = [...counts.keys()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
    f.rar = f.rar.filter(r => counts.has(r));
    picks("rar", "Rarity", "data-rar", rars.length > 1 || f.rar.length ? rars.map(r => [r, SHORT[r] === "No rarity" ? "No rarity" : r, f.rar.includes(r), counts.get(r)]) : []);
    const picked = f.rar.length + f.langs.length + f.eras.length + (f.own ? 1 : 0);
    $("#fn").textContent = picked || "";
    $("#fbtn").classList.toggle("on", !!picked);
    $("#fbtn").disabled = ![...document.querySelectorAll(".fsec")].some(x => x.innerHTML);
    $("[data-fclear]").disabled = !picked;
    if (f.rar.length) list = list.filter(c => f.rar.includes(c.r));
    if (f.own) list = list.filter(c => !!owned(c) === (f.own === "have"));
    // the ones that went that way, by how much. Ones that hardly sell are left out
    // till they're asked for, as one odd sale is a big change: not of yours, nor the ones you want
    const change = new Map(), all_ = list.length;
    let quiet = 0, unknown = 0;
    if (move && past) {
      const mineToo = kind === "col" || kind === "wish", up = move[0] === "g";
      for (const c of list) {
        const m = kind === "col" ? movedCopies(c, copiesHere(c), key) : moved(c, ver(c), key);
        // (new since then: only where the whole list may be, like a new set's)
        if (!m || (m.late && world)) { unknown++; continue; }
        const d = m.now - m.was;
        if (Math.max(m.was, m.now) < least || Math.abs(d) < .005 || d > 0 !== up) continue;
        if (m.rare && !mineToo) { quiet++; if (!OPT.rare) continue; }
        change.set(c, m);
      }
      const by = move[1] === "p" ? m => m.now / m.was : m => m.now - m.was;
      list = [...change.keys()].sort((a, b) => (by(change.get(b)) - by(change.get(a))) * (up ? 1 : -1));
      if (quiet) $("#moves").insertAdjacentHTML("beforeend", `<button class="chip opt ${OPT.rare ? "on" : ""}" data-opt="rare">Rarely sold<span class="n">${quiet.toLocaleString()}</span></button>`);
    } else if (move) list = [];
    // your own order; ones that came since: first on a watchlist, last in a set
    const places = f.sort === "own" ? new Map(arrange.order().map((id, i) => [id, i])) : null, place = c => places.get(c.id) ?? (wish ? -1 : 1e9);
    const value = new Map(kind === "col" ? list.map(c => [c, worth(c, copiesHere(c))]) : []);
    const by = {
      pd: (a, b) => (cost(b) ?? -1) - (cost(a) ?? -1),
      pa: (a, b) => (cost(a) ?? 1e9) - (cost(b) ?? 1e9),
      name: (a, b) => a.name.localeCompare(b.name) || a.i - b.i,
      vd: (a, b) => value.get(b) - value.get(a),
      add: (a, b) => wish ? wish.get(a).i - wish.get(b).i : COL.order.get(a.key) - COL.order.get(b.key),
      set: (a, b) => a.set.i - b.set.i || a.i - b.i,
      dex: (a, b) => dexOf(a) - dexOf(b),
      own: (a, b) => place(a) - place(b),
    }[f.sort];
    sorted = l => by ? [...l].sort(by) : f.sort === "new" ? [...l].reverse() : [...l];
    if (!move) list = sorted(list);
    // search: the Pokémon whose name it is, to jump to their page
    if (search) {
      const hits = (found?.mons || []).filter(m => m.count).slice(0, 12);
      $("#monhits").innerHTML = hits.map(m => `<a class="mon" href="#/mon/${m.n}"><img src="${sprite(m.n)}" alt="" loading="lazy">${esc(m.name)}<span>${m.count}</span></a>`).join("");
      $("#monhits").classList.toggle("hidden", !hits.length);
    }
    if (idle) list = [];
    CUR.shown = list;
    // on the Collection page, every copy you have. (There and on a watchlist the total is at the top)
    const mineOnly = kind === "col" || kind === "wish";
    const n = kind === "col" ? list.reduce((t, c) => t + copiesHere(c).length, 0) : list.length;
    const total = list.reduce((t, c) => t + (kind === "col" ? value.get(c) : cost(c) || 0), 0);
    const read = found && list.length ? [...found.fixed.map(([typed, w]) => `Showing <b>${esc(w)}</b> for “${esc(typed)}”.`),
      ...(found.without ? [`None are “${esc(found.without)}” too, so these are without it.`] : []), ...(hid ? [hid] : [])] : [];
    if (move && !idle) $("#count").innerHTML = !past ? "" : `<b>${plural(n, "card")}</b> ${move[0] === "g" ? "up" : "down"} since ${esc(day(past))}${unknown ? `<div class="read">${unknown.toLocaleString()} without a price to compare ${unknown === 1 ? "isn't" : "aren't"} counted.</div>` : ""}${quiet && !OPT.rare ? `<div class="read">${quiet.toLocaleString()} that hardly ${quiet === 1 ? "sells is" : "sell are"} hidden, as one odd sale moves the price a lot. <button class="link" data-rare>Show ${quiet === 1 ? "it" : "them"}</button></div>` : ""}${read.map(t => `<div class="read">${t}</div>`).join("")}`;
    else $("#count").innerHTML = idle ? "" : list.length ? `<b>${plural(n, "card")}</b>${mineOnly ? n !== list.length ? ` · ${list.length.toLocaleString()} different` : "" : ` · <span id="ctotal" data-v="${money(total)}">${money(total)} total</span>`}${read.map(t => `<div class="read">${t}</div>`).join("")}` : "";
    $("[data-fdone]").textContent = idle ? "Done" : `Show ${plural(n, "card")}`;
    progressLine();
    $("#grid").innerHTML = "";
    CUR.drawn = 0;
    CUR.tile = c => tile(c, `${ver(c) ? `${FIN[ver(c)][1]} · ` : ""}${subOf ? subOf(c) : showSet(c) ? c.set.name : short(c.r)}`, ver(c), null, "NM", change.get(c));
    if (idle) $("#grid").innerHTML = `<div class="subsets" id="subsets"></div>`;
    else if (move && !past) $("#grid").innerHTML = `<div class="empty" style="grid-column: 1 / -1">Loading past prices…</div>`;
    else if (move && !list.length && all_) $("#grid").innerHTML = `<div class="empty" style="grid-column: 1 / -1">No cards here ${move[0] === "g" ? "went up" : "went down"} since then${least ? `, among those worth $${least} or more` : ""}.</div>`;
    else if (!list.length) $("#grid").innerHTML = `<div class="empty" style="grid-column: 1 / -1">${!base.length ? empty : f.own === "need" && tog.length && tog.every(owned) ? "You have every one. Nice." : "No cards match."}</div>`;
    else drawMore();
    if (idle) drawSubsets($("#subsets"));
    if (CUR.then) showThen([]);
  };
  CUR.update = update;
  let t = 0;
  wireSearch(v => { f.q = v; if (search) searchText = v; clearTimeout(t); t = setTimeout(update, search ? 120 : 40); });
  $(".tools select").onchange = e => { f.sort = e.target.value; store.set(sortKey(), f.sort); update(); toList(); };
  $("#moves").onclick = e => {
    const b = e.target.closest("[data-move]"), o = e.target.closest("[data-opt]");
    if (b) store.set("moveSpan", b.dataset.move);
    else if (o) { OPT.rare = !OPT.rare; store.set("opts", OPT); }
    else return;
    update(); toList();
  };
  $("#count").onclick = e => { if (e.target.closest("[data-rare]")) { OPT.rare = true; store.set("opts", OPT); update(); } };
  $("#moves").onchange = e => { store.set("moveMin." + kind, +e.target.value); update(); toList(); };
  $("#read").onclick = e => {
    const b = e.target.closest("[data-read]"), l = b?.dataset.read;
    if (!b) return;
    f.off = f.off.includes(l) ? f.off.filter(x => x !== l) : [...f.off, l];
    update();
  };
  $("#fbtn").onclick = () => openFilter(!filterOpen());
  $("#fpanel").onclick = e => {
    const b = e.target.closest("button"), d = b?.dataset, flip = (l, v) => l.includes(v) ? l.filter(x => x !== v) : [...l, v];
    if (!b) return;
    if ("fdone" in d) return openFilter(false);
    if ("fclear" in d) { f.rar = []; f.langs = []; f.eras = []; f.own = ""; }
    else if ("rar" in d) f.rar = flip(f.rar, d.rar);
    else if ("lang" in d) f.langs = flip(f.langs, d.lang);
    else if ("era" in d) f.eras = flip(f.eras, d.era);
    else if ("ownf" in d) f.own = f.own === d.ownf ? "" : d.ownf;
    else { OPT[d.opt] = !OPT[d.opt]; store.set("opts", OPT); }
    update(); toList();
  };
  $("#grid").onclick = e => {
    if (ARR.on) {
      const off = e.target.closest(".rm")?.closest("[data-i]");
      return off ? CUR.arrange.remove(D.cards[+off.dataset.i]) : undefined;
    }
    const say = e.target.closest("[data-try]");
    if (say) { const input = $(".tools input"); input.value = say.dataset.try; input.dispatchEvent(new Event("input")); window.scrollTo(0, 0); return; }
    if (e.target.closest("[data-moves-again]")) return update();
    const b = e.target.closest("[data-i]");
    if (!b) return;
    const c = D.cards[+b.dataset.i];
    // the corner +: add it without opening it (a card you have opens, to change)
    if (SEL.on) {
      if (Date.now() - SWEEP.ended < 60) return;                    // the mouse let go after a slide over them
      if (SEL.ids.has(c.i)) SEL.ids.delete(c.i); else SEL.ids.add(c.i);
      b.classList.toggle("picked", SEL.ids.has(c.i));
      return drawSelBar();
    }
    if (e.target.closest(".own") && !owned(c)) return addCard(c, undefined, CUR.ver?.(c));
    // a second tap on the same card soon after: mark it owned instead of
    // opening it, so a single tap waits a moment to see if another comes
    if (TAP.i === c.i && TAP.t) { clearTimeout(TAP.t); TAP.t = 0; TAP.i = -1; return markOwned(c); }
    clearTimeout(TAP.t);
    TAP.i = c.i;
    TAP.t = setTimeout(() => { TAP.t = 0; TAP.i = -1; openCard(c, verHere(c)); }, 260);
  };
  // moving and removing cards (see "holding a card")
  const redraw = () => {
    const n = CUR.drawn, y = window.scrollY;
    update();
    while (CUR.drawn < Math.min(n, CUR.shown.length)) drawMore();
    window.scrollTo(0, y);
  };
  const setSort = v => { f.sort = v; store.set(sortKey(), v); $(".tools select").innerHTML = options(); };
  CUR.arrange = arrange && {
    // (by price change it's only the ones that changed, in the order they did)
    moves: () => !MOVES.some(([k]) => k === f.sort),
    remove(c) {
      const was = base, put = arrange.remove(c);
      base = base.filter(x => x !== c); ARR.cut = true;
      redraw();
      toast(`Took ${c.name} ${arrange.from}`, () => { put(); if (CUR.update === update) { base = was; redraw(); } if (!ARR.on && CUR.kind === kind) rerender(); });
    },
    // c now comes right after prev, or before next when it's the first one
    drop(c, prev, next) {
      const put = l => { l = l.filter(x => x !== c); l.splice(prev ? l.indexOf(prev) + 1 : next ? l.indexOf(next) : 0, 0, c); return l; };
      const all = sorted(base), now = put(all), sort = f.sort, order = arrange.order();
      if (put(CUR.shown).every((x, i) => x === CUR.shown[i])) return;
      arrange.save(now.map(x => x.id));
      const at = new Map(now.map((x, i) => [x, i]));
      sorted = l => [...l].sort((a, b) => at.get(a) - at.get(b));
      CUR.shown = put(CUR.shown);
      setSort("own");
      if (sort !== "own") toast("Saved as My order", () => { arrange.save(order); if (CUR.update !== update) return; setSort(sort); redraw(); });
    },
  };
  if (arrange) holds($("#grid"));
  if (act) sweeps($("#grid"));
  CUR.io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) drawMore(); }, {rootMargin: "900px"});
  CUR.io.observe($("#more"));
  update();
  stickyShadow();
}
/* ---- holding a card: moving and removing them, like the iPhone's home screen */
// On a watchlist or in a set, hold a card and they all wiggle: drag one to move it,
// tap its − to take it off, and Done (or going to another page) ends it. A finger
// has to rest on a card a moment to pick it up, so the page still scrolls.
// It's the card itself that moves, among the others in the grid, with the
// others sliding out of its way.
const ARR = {on: false, cut: false, io: null, finger: 0, hold: 0, down: null, drag: null, lock: 0};
const HOLD = 450, HOLD_AGAIN = 160, SLACK = 9;
function startArrange() {
  if (ARR.on) return;
  ARR.on = true; ARR.cut = false;
  clearTimeout(TAP.t); TAP.t = 0; TAP.i = -1;
  document.activeElement?.blur?.();
  navigator.vibrate?.(12);
  $("#grid").classList.add("arrange");
  // only the ones on the screen wiggle
  ARR.io = new IntersectionObserver(es => { for (const e of es) e.target.classList.toggle("wig", e.isIntersecting); });
  arrangeTiles();
  const bar = document.createElement("div");
  bar.id = "arrbar"; bar.className = "selbar arrbar";
  bar.innerHTML = `<b>${CUR.arrange.moves() ? "Drag to move" : "Pick another sort to move cards"}<span>Tap − to remove</span></b><button class="btn primary" data-arr-done>Done</button>`;
  document.body.append(bar);
}
function arrangeTiles() {
  for (const t of document.querySelectorAll("#grid .card:not(:has(.rm))")) {
    t.querySelector(".art").insertAdjacentHTML("beforeend", `<span class="rm" role="button" aria-label="Remove ${esc(D.cards[+t.dataset.i].name)}">−</span>`);
    ARR.io.observe(t);
  }
}
function endArrange() {
  clearTimeout(ARR.hold); ARR.down = null;
  if (!ARR.on) return;
  letGo(false);
  ARR.on = false; ARR.io?.disconnect(); ARR.io = null;
  $("#arrbar")?.remove();
  $("#grid")?.classList.remove("arrange");
  for (const x of document.querySelectorAll("#grid .rm")) x.remove();
  for (const x of document.querySelectorAll("#grid .wig")) x.classList.remove("wig");
}
function press(e, x, y) {
  const el = e.target.closest?.("#grid.holds .card");
  clearTimeout(ARR.hold); ARR.down = null;
  if (!el || !CUR.arrange || SEL.on || e.target.closest(".rm")) return;
  ARR.down = {el, x, y};
  ARR.hold = setTimeout(() => {
    if (!ARR.down || !el.isConnected) return;
    startArrange();
    if (CUR.arrange.moves()) pickUp(el, ARR.down.x, ARR.down.y);
  }, ARR.on ? HOLD_AGAIN : HOLD);
}
function pickUp(el, x, y) {
  ARR.drag = {el, x, y, dx: x + scrollX - el.offsetLeft, dy: y + scrollY - el.offsetTop, raf: 0};
  el.classList.add("dragged");
  follow();
  const roll = () => {
    const d = ARR.drag;
    if (!d) return;
    const top = $("#bar").offsetHeight + 60, low = innerHeight - 190;
    const by = d.y < top ? (d.y - top) / 7 : d.y > low ? (d.y - low) / 7 : 0, was = scrollY;
    if (by) window.scrollBy(0, Math.max(-16, Math.min(16, by)));
    if (scrollY !== was) follow();
    d.raf = requestAnimationFrame(roll);
  };
  roll();
}
// the card to where the finger is, and the others out of its way
function follow() {
  const d = ARR.drag, put = () => { d.el.style.transform = `translate(${d.x + scrollX - d.dx - d.el.offsetLeft}px, ${d.y + scrollY - d.dy - d.el.offsetTop}px) scale(1.07)`; };
  put();
  if (performance.now() < ARR.lock) return;    // (they're still sliding)
  const over = document.elementFromPoint(d.x, d.y)?.closest("#grid .card");
  if (!over || over === d.el) return;
  const tiles = [...document.querySelectorAll("#grid .card")].filter(t => t !== d.el).map(t => [t, t.getBoundingClientRect()]).filter(([, r]) => r.bottom > -300 && r.top < innerHeight + 300);
  if (over.compareDocumentPosition(d.el) & Node.DOCUMENT_POSITION_PRECEDING) over.after(d.el); else over.before(d.el);
  put();
  for (const [t, r] of tiles) {
    const n = t.getBoundingClientRect(), x = r.left - n.left, y = r.top - n.top;
    if (x || y) t.animate([{transform: `translate(${x}px, ${y}px)`}, {transform: "none"}], {duration: 170, easing: "ease-out"});
  }
  ARR.lock = performance.now() + 180;
}
function letGo(save = true) {
  clearTimeout(ARR.hold); ARR.down = null;
  const d = ARR.drag;
  if (!d) return;
  ARR.drag = null;
  cancelAnimationFrame(d.raf);
  const from = d.el.style.transform, card = t => t?.matches(".card") ? D.cards[+t.dataset.i] : null;
  d.el.style.transform = ""; d.el.classList.remove("dragged");
  if (!d.el.isConnected) return;
  d.el.animate([{transform: from}, {transform: "none"}], {duration: 160, easing: "ease-out"});
  if (save) CUR.arrange?.drop(card(d.el), card(d.el.previousElementSibling), card(d.el.nextElementSibling));
}
// Fingers and the mouse apart: iPhones stop sending pointer events for a finger
// once they take it for a scroll, and a touch can be kept from being one
document.addEventListener("touchstart", e => { ARR.finger = Date.now(); if (e.touches.length > 1) return letGo(); press(e, e.touches[0].clientX, e.touches[0].clientY); }, {passive: true});
function holds(grid) {
  grid.classList.add("holds");
  grid.addEventListener("touchmove", e => {
    const t = e.touches[0];
    if (ARR.drag) { if (e.cancelable) e.preventDefault(); ARR.drag.x = t.clientX; ARR.drag.y = t.clientY; return follow(); }
    if (ARR.down && Math.hypot(t.clientX - ARR.down.x, t.clientY - ARR.down.y) > SLACK) { clearTimeout(ARR.hold); ARR.down = null; }
  }, {passive: false});
  // (no tap once it's been held)
  grid.addEventListener("touchend", e => { ARR.finger = Date.now(); if (ARR.drag && e.cancelable) e.preventDefault(); letGo(); }, {passive: false});
  // neither the browser's own dragging of the picture, nor its menu for it
  grid.addEventListener("dragstart", e => e.preventDefault());
  grid.addEventListener("contextmenu", e => { if (!byMouse()) e.preventDefault(); });
}
document.addEventListener("touchcancel", () => letGo());
const byMouse = () => Date.now() - ARR.finger > 1000;       // a tap's followed by made-up mouse events
document.addEventListener("mousedown", e => { if (e.button === 0 && byMouse()) press(e, e.clientX, e.clientY); });
document.addEventListener("mousemove", e => {
  if (ARR.drag) { ARR.drag.x = e.clientX; ARR.drag.y = e.clientY; return follow(); }
  if (ARR.down && Math.hypot(e.clientX - ARR.down.x, e.clientY - ARR.down.y) > SLACK) { clearTimeout(ARR.hold); ARR.down = null; }
});
document.addEventListener("mouseup", () => { if (byMouse()) letGo(); });
document.addEventListener("click", e => {
  if (!e.target.closest("[data-arr-done]")) return;
  endArrange();
  if (ARR.cut) rerender();                     // the value and the rest at the top
});
document.addEventListener("keydown", e => { if (e.key === "Escape" && ARR.on) endArrange(); });

const TAP = {i: -1, t: 0};
function markOwned(c) {
  if (owned(c)) return toast(`You already have ${c.name}`);
  addCard(c, undefined, CUR.ver?.(c));
  $(`#grid [data-i="${c.i}"]`)?.classList.add("pop");
}
// The reverse holos of these sets have the set's logo stamped on the picture,
// but TCGplayer's one picture of a card is the regular one, without it. So the
// logo's drawn on: where and how big, in % of the card, on a Pokémon (measured
// on about 180 sellers' photos of each set). Trainers and Energies have theirs
// a bit further on, as their picture's elsewhere.
const STAMPED = {"ex-team-rocket-returns": [65.8, 38.3, 25, 6.8], "ex-deoxys": [49.6, 39.8, 41.9, 5.8], "ex-emerald": [44.2, 41.1, 47.2, 4.9],
  "ex-unseen-forces": [73.8, 41.3, 18.6, 4.9], "ex-delta-species": [63.8, 41, 27.7, 4.6], "ex-legend-maker": [67.1, 39.5, 24.2, 6.2],
  "ex-holon-phantoms": [70.1, 38.9, 20.6, 7.3], "ex-crystal-guardians": [66.8, 37.5, 25.3, 7.9], "ex-dragon-frontiers": [59.6, 39.9, 32.5, 5.5],
  "ex-power-keepers": [66.2, 37.4, 24.7, 7.8]};
// And TCGplayer's one picture of a card from Shadowless to Neo Destiny is nearly
// always of a 1st Edition, so on any other the stamp's painted over: patches
// from unstamp.py in PokeSniper, a set's one above the other
const UNSTAMP = new Map();                   // card id -> [set, which patch, of how many, left, top]
let unSize = null;
const unstamps = fetch("stamped/unstamped.json").then(r => r.json()).then(d => {
  unSize = d.size;
  for (const [slug, all] of Object.entries(d.sets)) all.forEach(([id, x, y], n) => UNSTAMP.set(id, [slug, n, all.length, x, y]));
}).catch(() => {});
function stampOff(c, fin) {
  const at = c.fin && UNSTAMP.get(c.id);
  if (!at || "1F".includes(finOf(c, fin) || c.fin[0][0])) return "";
  const [slug, n, of, x, y] = at;
  return `<i class="stamp" style="left:${x}%;top:${y}%;width:${unSize[0]}%;height:${unSize[1]}%;background:url(stamped/un-${slug}.webp) 0 ${of > 1 ? 100 * n / (of - 1) : 0}%/100% ${100 * of}%"></i>`;
}
// not before the picture itself is there
document.addEventListener("load", e => { if (e.target.closest?.(".art, .big")) e.target.parentNode.classList.add("up"); }, true);
function stampOn(c, fin) {
  const at = STAMPED[c.set.slug];
  if (!at || !c.fin || (finOf(c, fin) || c.fin[0][0]) !== "R") return stampOff(c, fin);
  const [dx, dy] = c.dex.length ? [0, 0] : /Energy( [A-Z]{2})?$/.test(c.name.replace(/ \(.*/, "")) ? [5.2, 23] : [-2, 2.4];
  return `<img class="stamp" src="stamped/${c.set.slug}.webp" alt="" style="left:${at[0] + dx}%;top:${at[1] + dy}%;width:${at[2]}%;height:${at[3]}%">`;
}
// where the list starts, to scroll back to after changing a filter
// where the search line is when it's just got to the top of the screen, and back
// up to it, when what's under it has changed
const toolsAt = () => { const el = $("#toolsat"); return el ? Math.max(0, el.getBoundingClientRect().top + window.scrollY - $("#bar").offsetHeight) : 0; };
const toList = () => window.scrollTo(0, Math.min(window.scrollY, toolsAt()));
// the filter. The page goes up as far as it needs to for it to fit, and is kept
// long enough for that however few cards are left
const filterOpen = () => !!$("#fpanel") && !$("#fpanel").classList.contains("hidden");
function openFilter(on) {
  const p = $("#fpanel"), b = $("#fbtn");
  if (!p || on === filterOpen()) return;
  p.classList.toggle("hidden", !on);
  b.setAttribute("aria-expanded", on);
  main.style.minHeight = "";
  if (!on) return;
  document.activeElement?.blur?.();
  main.style.minHeight = `${toolsAt() + window.innerHeight - main.offsetTop}px`;
  p.style.maxHeight = "none";
  const floor = $(".tabs").getBoundingClientRect().top - 8, top = b.getBoundingClientRect().bottom + 6;
  const by = Math.min(Math.max(0, top + p.offsetHeight - floor), Math.max(0, toolsAt() - window.scrollY));
  p.style.maxHeight = `${Math.max(160, floor - top + by)}px`;
  if (by) window.scrollBy(0, by);
}
// a tap anywhere else closes it, and does nothing more if it was on a card
document.addEventListener("click", e => {
  if (!filterOpen() || e.target.closest("#fbtn, #fpanel")) return;
  openFilter(false);
  if (main.contains(e.target) && !e.target.closest(".tools")) { e.preventDefault(); e.stopPropagation(); }
}, true);
document.addEventListener("keydown", e => { if (e.key === "Escape" && filterOpen()) openFilter(false); });
// on the Collection page the price is what your copies are worth, each in its
// condition; ~ marks a price that isn't TCGplayer's market one
const langsOf = c => c.x?.l || ["Japanese"];
// cond: the condition picked on the Scan page, what + adds it as
// move: how its price has changed, when that's what the list is sorted by
// in its corner: + to add it, ×2 when you have two, and nothing when you have one
function tile(c, sub, fin, gr, cond = "NM", move = null) {
  const mine = copiesHere(c), q = mine.length, col = CUR.kind === "col" && q;
  const as = cond !== "NM" && !gr ? condPrice(c, cond, undefined, fin) : null;
  const est = as ? as.est : c.k > 0 || (col && mine.some(x => copyPrice(c, x).est));
  const conds = col ? [...new Set(mine.map(x => x.gr ? gradeName(x.gr) : x.cond))].filter(k => k !== "NM") : [];
  const fins = col ? [...new Set(mine.map(x => finOf(c, x.fin)))].filter(Boolean).map(k => FIN[k][1]) : [];
  return `<button class="card ${q ? "mine" : ""} ${SEL.on && SEL.ids.has(c.i) ? "picked" : ""}" data-i="${c.i}"><div class="art"><img src="${esc(pic(c))}" alt="" loading="lazy" decoding="async">${stampOn(c, col ? (mine.every(x => x.fin === mine[0].fin) ? mine[0].fin : "") : fin)}
      ${gr ? `<span class="graded">${esc(gradeName(gr))}</span>${hasSlab(c, gr) ? "" : `<span class="own" aria-label="Add ${esc(gradeName(gr))} to collection">${ICON.plus}</span>`}`
        : `${q > 1 ? `<span class="own on" aria-label="You have ${q}">×${q}</span>` : q ? "" : `<span class="own" aria-label="Add to collection">${ICON.plus}</span>`}${as && (!q || mine.some(x => !x.gr && x.cond === cond)) ? `<span class="graded">${condName(cond)}</span>` : ""}`}</div>
    <div class="nm">${esc(c.name)}</div>
    <div class="meta"><span>${esc([c.num, ...fins, ...conds].filter(Boolean).join(" · "))}</span><span class="pr">${est && (c.p != null || (col && worth(c, mine))) ? "~" : ""}${money(as ? as.p : col ? (c.p == null && !worth(c, mine) ? null : worth(c, mine)) : finOf(c, fin) ? condPrice(c, "NM", undefined, fin).p : c.p)}</span></div>
    <div class="sub">${esc(c.x && CUR.kind !== "set" ? `${c.x.l.length > 1 ? c.set.ww : c.x.l[0]} · ${sub.replace(/ \([^)]*\)$/, "")}` : sub)}</div>${move ? `<div class="chg ${move.now > move.was ? "up" : "down"}">${signed(move.now - move.was)} <span>${pctOf(move)}</span></div>` : ""}</button>`;
}
const PAGE = 60;
function drawMore() {
  if (CUR.drawn >= CUR.shown.length) return;
  const next = CUR.shown.slice(CUR.drawn, CUR.drawn + PAGE);
  const at = $("#grid").children.length;
  $("#grid").insertAdjacentHTML("beforeend", next.map(CUR.tile).join(""));
  if (CUR.then) showThen([...$("#grid").children].slice(at));
  if (ARR.on) arrangeTiles();
  CUR.drawn += next.length;
}

function searchBox(placeholder, value) {
  return `<label class="search">${ICON.search}<input type="search" placeholder="${esc(placeholder)}" value="${esc(value)}"
    autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">
    <button class="clear ${value ? "" : "hidden"}" type="button" aria-label="Clear">${ICON.x}</button></label>`;
}
function wireSearch(onInput) {
  const input = $(".tools input"), clear = $(".tools .clear");
  input.addEventListener("input", () => { clear.classList.toggle("hidden", !input.value); onInput(input.value); });
  input.addEventListener("keydown", e => { if (e.key === "Enter") input.blur(); });
  clear.onclick = () => { input.value = ""; clear.classList.add("hidden"); onInput(""); input.focus(); };
}
function stickyShadow() {
  const tools = $(".tools");
  if (!tools) return;
  const top = tools.offsetTop - $("#bar").offsetHeight, at = () => $("#toolsat") ? toolsAt() : top;      // (a graph above it comes in later)
  const on = () => tools.classList.toggle("stuck", window.scrollY > at() + 1);
  window.onscroll = on; on();
}

/* ================================================================ collection */
// Kept on this phone only: {"v": 2, "cards": [{"key", "copies": [{"paid",
// "cond", "fin", "pf", "gr"}]}], "portfolios": [{"id", "name"}], "prices": {key: price}},
// cards newest first. Each copy of a card is its own: what it cost (null when
// not entered), its condition, its version (a letter of FIN, "" for the card's
// usual one), the portfolios it's in, and its grade if it's a slab. A copy can be in
// any number of portfolios and still counts once in the whole collection.
// "wishes": [{"id", "name", "cards": [{"key", "fin", "at", "p"}]}]: the watchlists
// (called wishlists at first), cards to keep an eye on, yours or not, so they never count in the collection. A card
// is on one once, in one version; at and p: when it went on and its price then.
// "order" on one: the card ids in the order you put them in. "sets": the same for sets,
// see setOf().
// prices: your own price for a card TCGplayer has none for.
const MAX_COPIES = 999;                      // of one card
const CONDS = [["NM", "Near Mint"], ["LP", "Lightly Played"], ["MP", "Moderately Played"], ["HP", "Heavily Played"], ["DMG", "Damaged"]];
const condName = k => CONDS.find(([c]) => c === k)[1];
// the buttons to pick one: attr is what a tap is known by
const condPicks = (attr, on, more = []) => `<div class="condpick" role="group" aria-label="Condition">${[...CONDS, ...more].map(([k, n]) => `<button class="${k === on ? "on" : ""}" ${attr}="${k}" title="${n}" aria-label="${n}" aria-pressed="${k === on}">${k === "GR" ? "Slab" : k}</button>`).join("")}</div>`;
const isCond = k => CONDS.some(([c]) => c === k);
/* ---- graded copies (slabs) */
// A copy with gr: {"co": "PSA", "g": "9", "cert": "", "val": null} is graded:
// the company, the grade ("" until picked), the number on its label, and your
// own value for it. Its condition doesn't count then.
const HALVES = ["9", "8.5", "8", "7.5", "7", "6.5", "6", "5.5", "5", "4.5", "4", "3.5", "3", "2.5", "2", "1.5", "1"];
const GRADES = {PSA: ["10", ...HALVES], CGC: ["Pristine 10", "10", "9.5", ...HALVES], BGS: ["Black Label", "10", "9.5", ...HALVES],
  TAG: ["Pristine 10", "10", "9.5", ...HALVES], SGC: ["Pristine 10", "10", "9.5", ...HALVES], ACE: ["10", ...HALVES.filter(g => !g.includes("."))]};
for (const k in GRADES) GRADES[k].push("Authentic");
function readGrade(o) {
  if (!o || !GRADES[o.co]) return null;
  return {co: o.co, g: GRADES[o.co].includes(String(o.g)) ? String(o.g) : "", cert: String(o.cert || "").replace(/[^0-9A-Za-z-]/g, "").slice(0, 20), val: +o.val > 0 ? +o.val : null};
}
// is this slab in your collection? By its number, or its grade when there's none
const hasSlab = (c, gr) => !!owned(c)?.copies.some(({gr: g}) => g?.co === gr.co && (g.cert && gr.cert ? g.cert === gr.cert : g.g === gr.g));
const gradeName = gr => `${gr.co} ${gr.g || "graded"}`;
// a grade the way PokeInvest writes it -> the way it's written here
function gradeKey(co, g) {
  const s = String(g).toLowerCase(), n = s.match(/\d+(\.\d+)?/);
  if (s.includes("black")) return "Black Label";
  if (s.includes("pristine") && co !== "BGS") return "Pristine 10";    // Beckett's 10 is its Pristine
  return s.includes("auth") ? "Authentic" : n ? String(+n[0]) : String(g);
}
// the condition a card in this grade would be in, for a slab with no price
const gradeCond = g => { const n = parseFloat(g.replace(/[^0-9.]/g, "")); return g === "Authentic" ? "HP" : !(n < 8) ? "NM" : n >= 6 ? "LP" : n >= 4 ? "MP" : n >= 2 ? "HP" : "DMG"; };
const condOf = x => x.gr ? gradeCond(x.gr.g) : x.cond;
const CERT = {PSA: n => `https://www.psacard.com/cert/${n}`, CGC: n => `https://www.cgccards.com/certlookup/${n}/`};

// a saved copy; before 2.0 it was only what it cost, and before 1.4 a card
// had one price for all of them
function readCopy(v) {
  const o = v && typeof v === "object" ? v : {paid: v};
  return {paid: o.paid == null || o.paid === "" || !(+o.paid >= 0) ? null : +o.paid, cond: isCond(o.cond) ? o.cond : "NM", fin: FIN[o.fin] ? String(o.fin) : "",
          pf: Array.isArray(o.pf) ? [...new Set(o.pf.map(String))] : [], ...(readGrade(o.gr) && {gr: readGrade(o.gr)})};
}
function readEntry(e) {
  return {key: String(e.key), copies: Array.isArray(e.copies) && e.copies.length ? e.copies.slice(0, MAX_COPIES).map(readCopy)
    : Array.from({length: Math.min(MAX_COPIES, Math.max(1, Math.floor(+e.qty) || 1))}, () => readCopy(e.paid))};
}
function readCollection(doc) {
  const portfolios = (Array.isArray(doc.portfolios) ? doc.portfolios : []).filter(p => p && p.id && p.name).map(p => ({id: String(p.id), name: String(p.name)}));
  const known = new Set(portfolios.map(p => p.id));
  const cards = (Array.isArray(doc.cards) ? doc.cards : []).filter(e => e && e.key).map(readEntry);
  for (const e of cards) for (const x of e.copies) x.pf = x.pf.filter(id => known.has(id));
  const prices = {};
  for (const [k, v] of Object.entries(doc.prices || {})) if (+v > 0) prices[k] = +v;
  const ids = l => Array.isArray(l) && l.length ? l.map(Number).filter(Number.isFinite) : null, sets = {};
  for (const [slug, x] of Object.entries(doc.sets || {})) if (ids(x?.order) || ids(x?.hide)) sets[slug] = {...(ids(x.order) && {order: ids(x.order)}), ...(ids(x.hide) && {hide: ids(x.hide)})};
  const wishes = (Array.isArray(doc.wishes) ? doc.wishes : []).filter(l => l && l.id && l.name).map(l => ({id: String(l.id), name: String(l.name), ...(ids(l.order) && {order: ids(l.order)}),
    cards: [...new Map((Array.isArray(l.cards) ? l.cards : []).filter(e => e && e.key).map(e => [String(e.key), {key: String(e.key), fin: FIN[e.fin] ? String(e.fin) : "", at: String(e.at || ""), p: +e.p > 0 ? +e.p : null}])).values()]}));
  return {v: 2, cards, portfolios, prices, wishes, sets};
}
const COL = {data: null, map: new Map(), order: new Map(), pf: null};
{
  const saved = store.get("col", null);
  if (saved && saved.v !== 2) store.set("col.before2", saved);        // as it was, just in case
  COL.data = readCollection(saved || {});
  COL.pf = store.get("pf", null);
  if (!COL.data.portfolios.some(p => p.id === COL.pf)) COL.pf = null;
  // signing in to sync is gone (2.0): don't leave its token on the phone
  for (const k of ["sync", "colPending", "refresh"]) try { localStorage.removeItem("cardex." + k); } catch {}
}
const portfolio = id => COL.data.portfolios.find(p => p.id === id) || null;
function colIndex() {
  COL.map = new Map(COL.data.cards.map(e => [e.key, e]));
  COL.order = new Map(COL.data.cards.map((e, i) => [e.key, i]));
}
colIndex();
const owned = c => COL.map.get(c.key);
// the copies of a card that count here: on the Collection page only the open
// portfolio's, everywhere else all of them
const copiesIn = (e, pf) => !e ? [] : pf ? e.copies.filter(x => x.pf.includes(pf)) : e.copies;
const copiesHere = c => copiesIn(owned(c), CUR.kind === "col" ? COL.pf : null);
function colPersist() {
  try { localStorage.setItem("cardex.col", JSON.stringify(COL.data)); }
  catch { toast("Couldn't save: this phone's storage for Cardex is full or turned off."); }
}
// a new copy, in the portfolio you have open
// (Card Counter's gets its cards from there: see ccSync())
const addTo = () => COL.pf && !(COL.pf === CC_PF && ccKey()) ? COL.pf : null;
const newCopy = (cond = "NM", fin = "", gr = null) => ({paid: null, cond, fin, pf: addTo() ? [addTo()] : [], ...(readGrade(gr) && {gr: readGrade(gr)})});

// what was paid, on the copies with a price
function paidFor(c, copies) {
  const known = copies.filter(x => x.paid != null);
  return {n: known.length, sum: known.reduce((t, x) => t + x.paid, 0), worth: worth(c, known)};
}

// copies: the card's copies now; none takes it out. typing: a price box did
// it, so the box it's in isn't redrawn
function setOwned(c, copies, typing) {
  const e = COL.map.get(c.key);
  if (!copies.length) {
    if (!e) return;
    COL.data.cards = COL.data.cards.filter(x => x !== e);
  } else if (!e) COL.data.cards.unshift({key: c.key, copies: copies.slice(0, MAX_COPIES)});
  else e.copies = copies.slice(0, MAX_COPIES);
  colIndex(); colPersist(); colChanged([c], typing);
  loadConds([c]); loadSlabs(slabsOf(c));
}
const slabsOf = c => (owned(c)?.copies || []).filter(x => x.gr).map(x => ({c, x}));
function addCard(c, cond, fin, gr) {
  const was = owned(c)?.copies || [];
  fin = finOf(c, fin);
  setOwned(c, [...was, newCopy(cond, fin, gr)]);
  toast(`Added ${c.name}${gr ? `, ${gradeName(gr)}` : cond && cond !== "NM" ? `, ${condName(cond)}` : ""}${fin ? `, ${FIN[fin][1].replace("Rev", "rev").replace("Reg", "reg").replace("Holo", "holo")}` : ""}${addTo() ? ` to ${portfolio(addTo()).name}` : ""}`, () => setOwned(c, was));
  // ask the browser not to clear it when the phone runs low on space
  navigator.storage?.persist?.().catch(() => {});
}
// redraw what shows the cards that changed: their tiles, the progress line,
// the open close-up, or the whole Collection page
let colRedraw = 0;
function colChanged(cards, typing) {
  if (!D) return;
  const grid = $("#grid");
  for (const c of cards || CUR.shown.slice(0, CUR.drawn)) {
    const t = grid && grid.querySelector(`[data-i="${c.i}"]`);
    if (t && CUR.tile) t.outerHTML = CUR.tile(c);
  }
  if (CUR.then) showThen();
  CUR.progress?.();
  if (CUR.kind === "scan") drawHits();
  if (sheetCard) {
    // nor while a price is being typed
    const boxes = $("#ownbox").querySelectorAll("input[data-copy]"), e = owned(sheetCard);
    if (e && boxes.length === e.copies.length && (typing || document.activeElement?.matches("#ownbox input"))) {
      $("#own-note").innerHTML = ownNote(sheetCard);
      for (const n of $("#ownbox").querySelectorAll("[data-slab-note]")) if (e.copies[n.dataset.slabNote].gr) n.innerHTML = slabNote(sheetCard, e.copies[n.dataset.slabNote]);
    }
    else $("#ownbox").innerHTML = ownBox(sheetCard);
  }
  if (CUR.kind === "col" || CUR.kind === "wish") { clearTimeout(colRedraw); colRedraw = setTimeout(rerender, sheetCard ? 0 : 250); }
}

/* ---- a price for each condition */
// what a worse copy goes for next to Near Mint, for a condition TCGplayer has
// no price for (card_hunter.py and build_dex.py use the same)
const SHARE = {NM: 1, LP: .8, MP: .6, HP: .4, DMG: .25};
const CV = new Map();                        // card id -> its {printing: {NM: [price, sold]}}, once loaded
// the printing a card's own price is for: the regular one, not a reverse holo
function mainPrinting(c, v) {
  if (c.fin && v?.[FIN[c.fin[0][0]][0]]) return FIN[c.fin[0][0]][0];
  const all = Object.keys(v || {}), reg = all.filter(k => !/reverse|ball|pattern/i.test(k)), off = k => Math.abs((v[k].NM?.[0] ?? 1e9) - (c.p ?? 0));
  return (reg.length ? reg : all).sort((a, b) => off(a) - off(b))[0] || null;
}
// {p, est}: the price of a copy in this condition, est when it's worked out
// from the nearest condition that has one
function condPrice(c, code, row, fin) {
  // another version of the card: the same, by its own prices
  if (finOf(c, fin)) return condPrice({p: c.fin.find(([k]) => k === fin)[1], k: 0}, code, CV.get(c.id)?.[FIN[fin][0]] || null);
  if (row === undefined) { const v = CV.get(c.id), k = mainPrinting(c, v); row = k ? v[k] : null; if (code === "NM" && c.p != null) return {p: c.p, est: c.k > 0}; }
  if (code === "NM" && c.p != null && !c.id) return {p: c.p, est: false};
  if (row?.[code]) return {p: row[code][0], est: false};
  const at = CONDS.findIndex(([k]) => k === code);
  const known = CONDS.map(([k], i) => ({k, far: Math.abs(i - at), p: row?.[k]?.[0] ?? (k === "NM" ? c.p : null)})).filter(x => x.p != null).sort((a, b) => a.far - b.far)[0];
  return known ? {p: Math.max(.01, Math.round(known.p * SHARE[code] / SHARE[known.k] * 100) / 100), est: true} : {p: null, est: false};
}
const worth = (c, copies) => copies.reduce((t, x) => t + (copyPrice(c, x).p || 0), 0);
// the condition prices the collection needs: only for copies that aren't Near
// Mint, whose price is the card's own
async function loadConds(cards) {
  const need = cards.filter(c => !CV.has(c.id) && owned(c)?.copies.some(x => condOf(x) !== "NM"));
  if (!need.length) return;
  await Promise.all(need.map(condFor));
  colChanged(cards);
}

// What slabs sell for, from PokeInvest (pokeinvest.io/developers): the middle
// of a grade's latest sales. It's asked from this phone with your own free key,
// 1,000 lookups a month, one for a card in every grade. The key and the prices
// stay on this phone, and aren't in a backup file.
// SL.got: "<card id>|<version>" -> {at, url, pi: its id there, no: why there's no price, g: {"PSA 9": [price, sales, days, lowest, highest, last day, last price, only the last one]}}
const SL = {got: store.get("slabs", {}), busy: false, err: store.get("slabErr", null), queue: new Set()};
const slabKey = (c, fin) => `${c.id}|${finOf(c, fin) || c.fin?.[0][0] || ""}`;
const slabRow = (c, x) => SL.got[slabKey(c, x.fin)]?.g[`${x.gr.co} ${x.gr.g}`] || null;
// {p, est}: what a copy is worth. A slab: your own value, or what they sell
// for, or till there's a price what the card is worth ungraded
function copyPrice(c, x) {
  if (!x.gr) return condPrice(c, x.cond, undefined, x.fin);
  if (x.gr.val) return {p: x.gr.val, est: false, slab: "own"};
  const s = slabRow(c, x);
  return s ? {p: s[0], est: !!s[7], slab: "sold"} : {p: condPrice(c, gradeCond(x.gr.g), undefined, x.fin).p, est: true, slab: null};
}
const allSlabs = () => COL.data.cards.flatMap(e => { const c = D.byKey.get(e.key); return c ? e.copies.filter(x => x.gr).map(x => ({c, x})) : []; });
const slabError = (text, hours) => { SL.err = text ? {text, till: Date.now() + hours * 3600e3} : null; store.set("slabErr", SL.err); };
const slabsOff = () => !store.get("slabKey", "") || (SL.err && Date.now() < SL.err.till);
const askSlab = id => askPI(`prices/${encodeURIComponent(id)}`);
async function askPI(what) {
  const r = await fetch(`https://www.pokeinvest.io/api/${what}`, {headers: {"X-API-Key": store.get("slabKey", "")}, referrerPolicy: "no-referrer"});
  const used = +r.headers.get("X-Calls-Used"), of = +r.headers.get("X-Calls-Limit");
  if (of) store.set("slabUse", {used, of, month: new Date().toISOString().slice(0, 7)});
  if (r.status === 404) return null;
  if (r.status === 401) throw {text: "PokeInvest didn't accept your key. Check it and save it again.", hours: 1e5};
  if (r.status === 429) throw {text: "You've used this month's PokeInvest lookups. Cardex keeps the prices it has and tries again tomorrow.", hours: 24};
  if (!r.ok) throw {text: `PokeInvest isn't answering right now (${r.status}).`, hours: .25};
  return r.json();
}
// is this name, at PokeInvest, the version meant? They file a reverse holo and
// a 1st Edition as cards of their own, under the same TCGplayer number
const isVersion = (name, fin) => /reverse/i.test(name) === (fin === "R") && /1st|first ed/i.test(name) === (fin === "1" || fin === "F");
async function findSlab(c, fin) {
  const was = SL.got[slabKey(c, fin)], at = new Date().toISOString();
  // its id there from last time, or if that's gone, from the start again
  let a = was?.pi ? await askSlab(was.pi) : null;
  if (!a) {
    a = await askSlab(c.id);
    if (!a) return was?.pi ? {...was, at} : {at, no: "card", g: {}};
    if (String(a.tcgplayer_id) !== String(c.id)) return {at, no: "card", g: {}};
    // (a card with one version is that version, whatever it's called there)
    const v = finOf(c, fin) || c.fin?.[0][0];
    if (c.fin?.length > 1 && !isVersion(a.name, v)) {
      const other = (a.other_printings || []).find(o => isVersion(o.name, v));
      a = other && await askSlab(other.pokeinvest_id);
      if (!a) return {at, no: "version", g: {}};
    }
  }
  const g = {};
  for (const s of a.graded || []) {
    const p = s.median_usd ?? s.newest_sale?.usd, k = `${s.grader} ${gradeKey(s.grader, s.grade)}`;
    if (p > 0 && !g[k]) g[k] = [p, s.sales || 1, s.window_days || 0, s.low_usd ?? p, s.high_usd ?? p, s.newest_sale?.date || "", s.newest_sale?.usd || 0, s.basis === "last" ? 1 : 0];
  }
  return {at, pi: a.pokeinvest_id, url: /^https:\/\/www\.pokeinvest\.io\//.test(a.page_url) ? a.page_url : "", g};
}
// looks up the slabs whose price is missing or old: weekly, or less often when
// there are enough of them to use up the month's lookups. now: any over a day old
async function loadSlabs(list, now) {
  if (slabsOff() || !list.length) return;
  const cards = new Set(allSlabs().map(({c, x}) => slabKey(c, x.fin))).size, days = now ? 1 : Math.max(7, cards * 30 / 700);
  const old = ({c, x}) => !c.x && !x.gr.val && !(Date.now() - Date.parse(SL.got[slabKey(c, x.fin)]?.at) < days * 864e5);
  for (const it of list.filter(old)) if (![...SL.queue].some(q => slabKey(q.c, q.x.fin) === slabKey(it.c, it.x.fin))) SL.queue.add(it);
  if (SL.busy || !SL.queue.size) return;
  SL.busy = true;
  const done = [];
  drawSlabPanel();
  try {
    for (const it of SL.queue) {
      if (slabsOff()) break;
      SL.got[slabKey(it.c, it.x.fin)] = await findSlab(it.c, it.x.fin);
      SL.queue.delete(it); done.push(it.c);
      store.set("slabs", SL.got);
      if (SL.queue.size) await new Promise(r => setTimeout(r, 250));
    }
    slabError(null);
  } catch (e) { slabError(e.text || "Couldn't reach PokeInvest for slab prices. Are you online?", e.hours || .1); }
  SL.queue.clear(); SL.busy = false;
  colChanged([...new Set([...done, ...(sheetCard ? [sheetCard] : [])])], true);
  drawSlabPanel();
}

const BY = `<a href="https://www.pokeinvest.io" target="_blank" rel="noopener">Prices by PokeInvest</a>`;
// under a graded copy: where its value comes from, and how far to trust it
function slabNote(c, x) {
  const gr = x.gr, name = esc(gradeName(gr)), s = slabRow(c, x), got = SL.got[slabKey(c, x.fin)], {p, slab} = copyPrice(c, x);
  const cert = gr.cert && CERT[gr.co] ? ` <a href="${esc(CERT[gr.co](gr.cert))}" target="_blank" rel="noopener">Check the cert ↗</a>` : "";
  if (!gr.g) return `Pick the grade on its label.${cert}`;
  const out = [];
  if (s) {
    const [mid, n, span_, lo, hi, last, lastP, only] = s, rows = [];
    rows.push(only ? `${name} last sold for <b>${money(mid)}</b>${last ? ` on ${esc(day(last))}` : ""}.` : `${name} sells for <b>${money(mid)}</b>, the middle of ${plural(n, "sale")} in ${plural(span_, "day")} (${span(lo, hi)}).`);
    if (!only && lastP) rows.push(`The last one went for ${money(lastP)}${last ? ` on ${esc(day(last))}` : ""}.`);
    if (only || n < 5) rows.push("So few have sold that it's a rough guess.");
    else if (lastP && Math.max(lastP / mid, mid / lastP) > 1.5) rows.push("That's far from the middle, so the price may be moving.");
    if (/[UV]/.test(finOf(c, x.fin) || c.fin?.[0][0])) rows.push("It may count 1st Edition copies too.");
    if (/world championship/i.test(c.set.name)) rows.push("PokeInvest can mix these up with the ordinary card, so check it.");
    out.push(rows.join(" "), got.url ? `<a href="${esc(got.url)}" target="_blank" rel="noopener">Prices by PokeInvest</a>` : BY);
  }
  if (slab === "own") out.unshift(`Counted at your own value, ${money(p)}.`);
  else if (!s) {
    const till = p != null ? ` Counted at about ${money(p)}, what it's worth ungraded, unless you put in your own value.` : " Put in your own value to count it.";
    out.push((c.x ? "PokeInvest doesn't have this card." : !store.get("slabKey", "") ? `Slab prices can be turned on in <a href="#/about">Settings</a>.` : SL.busy ? "Looking up what it sells for…" : slabsOff() ? esc(SL.err.text)
      : got?.no === "card" ? "PokeInvest doesn't have this card." : got?.no === "version" ? "PokeInvest doesn't have prices for this version." : got ? `No ${name} sales found.` : "No price yet.") + till);
  }
  return out.join(" ") + cert;
}
const keyForm = () => `<div class="form"><div class="note">Get a <a href="https://www.pokeinvest.io/data-api/free" target="_blank" rel="noopener">free key from PokeInvest ↗</a> with your email, then paste it here. It stays on this phone.</div>
    <div class="copyrow"><input data-slab-key placeholder="PokeInvest key" aria-label="PokeInvest key" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"><button class="btn" data-slab-save>Save</button></div></div>`;
// on the Settings page
function slabPanelIn() {
  const use = store.get("slabUse", null), key = store.get("slabKey", "");
  if (!key) return `<div><b>eBay sold prices</b> <span class="muted">Optional</span></div><div class="muted">Shows on each card what it last sold for on eBay, and what your slabs are worth. Without it, every card still has its eBay sold and PriceCharting buttons.</div>
    <details class="older"><summary>Turn on</summary>${keyForm()}</details>`;
  return `<div><b>eBay sold prices</b> <span class="muted">On</span></div><div class="muted">${SL.busy ? "Looking up slab prices…" : SL.err && Date.now() < SL.err.till ? `<span class="err">${esc(SL.err.text)}</span>` : `${BY}. Cards over $${EBAY_FROM} and yours are looked up as you open them, slabs about once a week.`}${
    use?.month === new Date().toISOString().slice(0, 7) ? ` ${use.used.toLocaleString()} of ${use.of.toLocaleString()} lookups used this month.` : ""}</div>
    <div class="links"><button class="btn" data-slab-change>Change key</button><button class="btn" data-slab-remove>Remove key</button></div>`;
}
function drawSlabPanel() { const el = $("#slabpanel"); if (el && !el.contains(document.activeElement)) el.innerHTML = slabPanelIn(); }
function saveSlabKey(key) {
  store.set("slabKey", key); store.set("slabUse", null); slabError(null);
  if (sheetCard) { $("#ownbox").innerHTML = ownBox(sheetCard); $("#ebaysales").innerHTML = ebayBox(sheetCard); if (key) loadEbay(sheetCard, true); }
  if (CUR.kind === "col") rerender();
  if ($("#slabpanel")) $("#slabpanel").innerHTML = slabPanelIn();
}
document.addEventListener("click", e => {
  const b = e.target.closest("[data-slab-save]");
  if (b) {
    const key = b.parentElement.querySelector("[data-slab-key]").value.trim();
    if (!/^[\x21-\x7e]{8,200}$/.test(key)) return toast("That doesn't look like a key. Copy all of it from PokeInvest.");
    saveSlabKey(key); loadSlabs(allSlabs(), true);
    return toast("Key saved on this phone");
  }
  if (e.target.closest("[data-slab-change]")) { $("#slabpanel").innerHTML = `<div><b>eBay sold prices</b></div>${keyForm()}`; return $("#slabpanel input").focus(); }
  if (e.target.closest("[data-slab-remove]") && confirm("Remove your PokeInvest key from this phone? The prices it found stay, but won't update.")) saveSlabKey("");
});

/* ---- when prices were last updated, and getting newer ones */
// The runs put TCGplayer's new prices on Cardex's data branch within about an
// hour of them coming out (once a day, about 4pm Eastern). The Refresh button
// in Settings gets the newest there are, past every cache.
const PR = {busy: false};
const priceAt = iso => new Date(iso).toLocaleString("en-US", {month: "short", day: "numeric", hour: "numeric", minute: "2-digit"});
function since(iso) {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60e3);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h ago` : plural(Math.round(h / 24), "day") + " ago";
}
const priceBar = () => `<div class="panel pricebar"><div class="prow">
    <div class="ptxt"><b>Prices</b><span class="muted" data-price-age></span></div>
    <button class="btn" data-refresh><span>Refresh</span></button></div></div>`;
function renderPriceBar() {
  const at = D?.raw.prices;
  for (const el of document.querySelectorAll("[data-price-age]")) {
    el.textContent = PR.busy ? "Checking for new prices…" : at ? `Updated ${priceAt(at)} · ${since(at)}` : "Not fetched yet";
    el.classList.toggle("warn", !PR.busy && !!at && Date.now() - Date.parse(at) > 36 * 3600e3);
  }
  for (const b of document.querySelectorAll("[data-refresh]")) { b.disabled = PR.busy; b.classList.toggle("busy", PR.busy); }
}
setInterval(renderPriceBar, 60e3);
async function refreshPrices() {
  if (PR.busy || !D) return;
  PR.busy = true; renderPriceBar();
  try {
    const fresh = await checkForUpdate(false, true);
    if (fresh === undefined) toast("Couldn't check for prices. Are you online?");
    else if (!fresh) toast(`You have the latest prices, from ${priceAt(D.raw.prices)}. New ones come out about 4pm Eastern.`);
    loadSlabs(allSlabs(), true);
  } finally { PR.busy = false; renderPriceBar(); }
}
document.addEventListener("click", e => { if (e.target.closest("[data-refresh]")) refreshPrices(); });

/* ---- the Collection page */
/* ---- graphs of what cards have been worth (a set, a portfolio, one card) */
// hist/<set>.json has the market price of each version of its cards since
// February 2024: weekly lately, further apart before (price_history.py)
const HIST = new Map();
const SPANS = [["1M", 31, "past month"], ["3M", 92, "past 3 months"], ["6M", 183, "past 6 months"], ["1Y", 366, "past year"], ["All", 1e6, ""]];
// [{c, fin, cond}] -> {pts: [[day, value]], flat: how many have no past prices},
// ending on what they're worth today. The same cards all the way: one that
// hadn't a price yet counts at its first one, and the line starts once half
// the value has a real price. Slabs have no past prices, so they're today's all along
// a card's own line in its set's file (as in HIST), or null when there's none to go by
function pastLine(c, fin, nm, files) {
  const h = files.get(c.set.slug)?.c?.[c.id], last = l => l[l.length - 1];
  // the version's own line; a card with one version has one
  const line = h && (h[finOf(c, fin) || c.fin?.[0][0]] || (!finOf(c, fin) && Object.values(h).sort((a, b) => Math.abs(last(a) - nm) - Math.abs(last(b) - nm))[0]));
  // (priced from a listing, as nobody's bought one lately: its old sales
  // would make today look like a jump)
  return !line || (c.k > 0 && Math.max(last(line) / nm, nm / last(line)) > 1.5) ? null : line;
}
async function pastValue(items, from = "") {
  const files = new Map(await Promise.all([...new Set(items.filter(x => !x.c.x).map(x => x.c.set.slug))].map(async g => [g, await setFile(HIST, "hist", g)])));
  if ([...files.values()].includes(null)) return null;             // couldn't be loaded
  const days = [...files.values()].find(f => f?.d)?.d || [], sum = days.map(() => 0), real = days.map(() => 0);
  let now = 0, flat = 0, graded = 0;
  for (const {c, fin, cond = "NM", x} of items) {
    if (x?.gr) {
      graded += copyPrice(c, x).p || 0;
      continue;
    }
    const p = condPrice(c, cond, undefined, fin).p;
    if (p == null) continue;
    now += p;
    const nm = condPrice(c, "NM", undefined, fin).p || p, line = pastLine(c, fin, nm, files);
    if (!line) { flat++; for (let i = 0; i < days.length; i++) sum[i] += p; continue; }
    const first = line.find(v => v > 0);
    for (let i = 0; i < days.length; i++) { sum[i] += (line[i] || first) * p / nm; if (line[i]) real[i] += p; }
  }
  if (graded && !now) return {pts: [], flat};
  const pts = days.map((d, i) => [d, sum[i] + graded, real[i]]).filter(([d, , r]) => r >= now / 2 && d >= from).map(([d, v]) => [d, v]);
  const today = (D.raw.prices || "").slice(0, 10);
  while (pts.length && pts[pts.length - 1][0] >= today) pts.pop();
  if (pts.length) pts.push([today, now + graded]);
  return {pts, flat, days, files};
}
// draws it into el, with buttons for how far back; draw() again on a resize isn't needed
const GRAPH = new WeakMap();
// your collection's, a portfolio's or a watchlist's has no heading of its own: how
// much it's changed goes beside the total over it, and the total stays today's
const besideTotal = el => el.matches("#wishgraph, #colline") ? $("#tchange") : null;
const changeSince = (was, now, d) => { const n = now - was; return `<span class="${n > .004 ? "up" : n < -.004 ? "down" : ""}">${Math.abs(n) < .005 ? "No change" : `${signed(n)}${was >= .01 ? ` (${pctOf({was, now})})` : ""}`}</span><span>since ${esc(day(d))}</span>`; };
function drawGraph(el, title, pts) {
  if (!el) return;
  const beside = !!besideTotal(el);
  if (pts.length < 3) { el.innerHTML = ""; if (beside) besideTotal(el).innerHTML = ""; return; }
  const age = d => (Date.parse(pts[pts.length - 1][0]) - Date.parse(d)) / 864e5, all = age(pts[0][0]);
  const spans = SPANS.filter(([k, n]) => k === "All" || n < all), want = store.get("span", "1Y"), [key, len, words] = spans.find(([k]) => k === want) || spans[spans.length - 1];
  const p = pts.filter(([d]) => age(d) <= len), vs = p.map(x => x[1]), lo = Math.min(...vs), hi = Math.max(...vs), room = (hi - lo) * .06 || 1;
  const X = d => 100 - age(d) / (age(p[0][0]) || 1) * 100, Y = v => (1 - (v - lo + room) / (hi - lo + 2 * room)) * 100;
  const path = p.map(([d, v]) => `${X(d).toFixed(2)},${Y(v).toFixed(2)}`).join(" L"), usd = v => v >= 100 ? "$" + Math.round(v).toLocaleString("en-US") : money(v);
  const was = vs[0], now = vs[vs.length - 1], pct = Math.round((now / was - 1) * 100), way = now - was > .004 ? "up" : was - now > .004 ? "down" : "";
  const own = el.id === "cardgraph";
  el.innerHTML = `${beside ? "" : `<div class="ghead">${own ? "" : `<div class="k">${esc(title)}</div>`}<div class="gv"></div></div>`}
    <div class="gplot" role="img" aria-label="${esc(title)}: ${usd(was)} on ${esc(day(p[0][0]))}, ${usd(now)} now">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="area" d="M0,100 L${path} L100,100 Z"/><path class="line" d="M${path}"/></svg>
      <span class="gy" style="top:${Y(hi)}%">${usd(hi)}</span>${hi > lo ? `<span class="gy low" style="top:${Y(lo)}%">${usd(lo)}</span>` : ""}<i class="gx hidden"></i><b class="gdot hidden"></b></div>
    <div class="gdays"><span>${esc(day(p[0][0]))}</span><span>Now - ${esc(day(pts[pts.length - 1][0]))}</span></div>
    ${spans.length > 1 ? `<div class="gspans" role="group" aria-label="How far back">${spans.map(([k]) => `<button class="${k === key ? "on" : ""}" data-span="${k}">${k}</button>`).join("")}</div>` : ""}`;
  const head = beside ? changeSince(was, now, p[0][0]) : `${own ? "" : `<b>${money(now)}</b> `}<span class="${way}">${signed(now - was)}${was >= .01 ? ` (${pct > 0 ? "+" : pct < 0 ? "−" : ""}${Math.abs(pct).toLocaleString()}%)` : ""}</span> <span>${words || "since " + esc(day(p[0][0]))}${own ? ", Near Mint" : ""}</span>`;
  GRAPH.set(el, {title, pts, p, X, Y, head});
  graphTouch(el);
  graphRest(el);
}
const graphAt = t => { const el = t.closest?.(".graph"); return el && GRAPH.has(el) ? [el, GRAPH.get(el)] : []; };
document.addEventListener("click", e => {
  const b = e.target.closest("[data-span]"), [el, g] = b ? graphAt(b) : [];
  if (!g) return;
  store.set("span", b.dataset.span);
  drawGraph(el, g.title, g.pts);
  // a date that isn't on it any more
  if (listGraph(el) && CUR.then && !GRAPH.get(el).p.some(([d]) => d === CUR.then)) { CUR.then = ""; showThen(); }
});
const sinceThen = (was, now) => { const d = now - was; return Math.abs(d) < .005 ? "<span>same as now</span>" : `<span class="${d > 0 ? "up" : "down"}">${signed(d)} (${pctOf({was, now})})</span> <span>since</span>`; };
// the line at one of its dates
function graphMark(el, g, [d, v]) {
  const line = el.querySelector(".gx"), dot = el.querySelector(".gdot");
  line.style.left = dot.style.left = g.X(d) + "%"; dot.style.top = g.Y(v) + "%";
  line.classList.remove("hidden"); dot.classList.remove("hidden");
  const [today, now] = g.p[g.p.length - 1], top = besideTotal(el);
  if (top) top.innerHTML = d === today ? g.head : changeSince(v, now, d);
  else el.querySelector(".gv").innerHTML = `<b>${money(v)}</b> <span>${esc(day(d))}</span>${d === today ? "" : " " + sinceThen(v, now)}`;
}
// with nobody touching it: at the date it was put on, or no line. Over a list of
// cards that's the date they're all showing
const LISTS = "#setgraph, #wishgraph, #colline", listGraph = el => el.matches(LISTS);
function graphRest(el) {
  const g = GRAPH.get(el), then = listGraph(el) ? CUR.then : el.dataset.at, at = g && then && g.p.find(([d]) => d === then);
  if (at) return graphMark(el, g, at);
  if (!g || !el.querySelector(".gplot")) return;
  for (const x of el.querySelectorAll(".gx, .gdot")) x.classList.add("hidden");
  (besideTotal(el) || el.querySelector(".gv")).innerHTML = g.head;
}
// a finger or the mouse along it: what it was worth then, and it stays there.
// Over a list of cards, they go to that date too
const nearest = (g, plot, clientX) => {
  const box = plot.getBoundingClientRect(), x = (clientX - box.left) / box.width * 100;
  return g.p.reduce((a, b) => Math.abs(g.X(b[0]) - x) < Math.abs(g.X(a[0]) - x) ? b : a);
};
const PRESS = {on: false};                   // a finger or the mouse button is down on one
function graphTo(el, plot, clientX, keep) {
  const g = GRAPH.get(el), at = g && nearest(g, plot, clientX);
  if (!at) return;
  graphMark(el, g, at);
  if (!keep) return;
  const d = at[0] === g.p[g.p.length - 1][0] ? "" : at[0];
  if (listGraph(el)) setThen(d); else el.dataset.at = d;
}
// Fingers by touch events, not pointer events: an iPhone calls those off as soon
// as it takes a slide for a scroll, and only a touch can be kept from being one.
// Going sideways is a slide, and from then on the page doesn't scroll. Up or
// down is a scroll, which leaves the date as it was
function graphTouch(el) {
  const plot = el.querySelector(".gplot");
  let from = null, way = "";
  plot.addEventListener("touchstart", e => {
    if (e.touches.length > 1) { from = null; PRESS.on = false; return graphRest(el); }
    from = {clientX: e.touches[0].clientX, clientY: e.touches[0].clientY}; way = ""; PRESS.on = true;
    graphTo(el, plot, from.clientX, false);
  }, {passive: true});
  plot.addEventListener("touchmove", e => {
    if (!from) return;
    const t = e.touches[0], dx = Math.abs(t.clientX - from.clientX), dy = Math.abs(t.clientY - from.clientY);
    if (!way && Math.max(dx, dy) > 5) way = dx >= dy ? "slide" : "scroll";
    if (way === "scroll") { from = null; PRESS.on = false; return graphRest(el); }
    if (way && e.cancelable) e.preventDefault();
    graphTo(el, plot, t.clientX, !!way);
  }, {passive: false});
  plot.addEventListener("touchend", e => {
    if (!from) return;
    graphTo(el, plot, e.changedTouches[0].clientX, true);
    from = null; PRESS.on = false;
    graphRest(el);
  });
  // (called off: a slide keeps the date it had got to)
  plot.addEventListener("touchcancel", () => { from = null; PRESS.on = false; graphRest(el); });
}
const byFinger = e => e.pointerType === "touch";
function graphMouse(e) {
  const plot = !byFinger(e) && e.target.closest?.(".gplot"), [el] = plot ? graphAt(plot) : [];
  if (!el) return;
  if (e.type === "pointerdown") PRESS.on = true;
  graphTo(el, plot, e.clientX, PRESS.on);
}
document.addEventListener("pointerdown", graphMouse);
document.addEventListener("pointermove", graphMouse);
document.addEventListener("pointerup", e => { if (!byFinger(e)) PRESS.on = false; });
document.addEventListener("pointerout", e => {
  const plot = !byFinger(e) && e.target.closest?.(".gplot"), [el] = plot ? graphAt(plot) : [];
  if (el && !plot.contains(e.relatedTarget)) graphRest(el);
});

/* ---- a set, a watchlist or your collection on an earlier date ----
   CUR.then: the date its graph's line was put on, "" for today
   CUR.past: what pastValue() gave for that graph */
function setThen(d) {
  if (d === (CUR.then || "")) return;
  CUR.then = d;
  if (!setThen.due) setThen.due = requestAnimationFrame(() => { setThen.due = 0; showThen(); });
}
document.addEventListener("click", e => { if (e.target.closest("[data-then-off]")) { CUR.then = ""; showThen(); } });
// what a card was worth then: {was, now}. One that hadn't a price yet has its
// first (late), and one with no past prices today's (flat), as in the graph
function thenOf(c, i) {
  if (CUR.kind === "col") return thenCopies(c, copiesHere(c), i);
  const fin = CUR.ver?.(c), now = condPrice(c, "NM", undefined, fin).p;
  if (now == null) return null;
  const line = pastLine(c, fin, now, CUR.past.files);
  return !line ? {was: now, now, flat: true} : line[i] ? {was: line[i], now} : {was: line.find(v => v > 0) || now, now, late: true};
}
// the copies you have, each by its version and condition. Slabs are at today's
function thenCopies(c, copies, i) {
  let was = 0, now = 0, real = 0, late = 0, n = 0;
  for (const x of copies) {
    const p = copyPrice(c, x).p;
    if (p == null) continue;
    const nm = condPrice(c, "NM", undefined, x.fin).p || p, line = x.gr ? null : pastLine(c, x.fin, nm, CUR.past.files);
    n++; now += p;
    if (!line) { was += p; continue; }
    was += (line[i] || line.find(v => v > 0)) * p / nm;
    if (line[i]) real++; else late++;
  }
  return n ? {was, now, n, late: !real && late > 0, flat: !real && !late} : null;
}
function showThen(tiles = $("#grid")?.querySelectorAll(".card[data-i]") || []) {
  const i = CUR.then && CUR.past ? CUR.past.days.indexOf(CUR.then) : -1, bar = $("#then");
  if (!bar) return;
  for (const t of tiles) {
    for (const x of t.querySelectorAll(".pr.then, .since")) x.remove();
    const m = i < 0 ? null : thenOf(D.cards[+t.dataset.i], i);
    t.classList.toggle("past", !!m);
    if (!m) continue;
    const no = m.flat || m.late, d = m.now - m.was;
    t.querySelector(".pr").insertAdjacentHTML("afterend", `<span class="pr then">${no ? "—" : money(m.was)}</span>`);
    t.insertAdjacentHTML("beforeend", `<div class="since"><div>${money(m.now)} now</div>${no ? `<div>${m.flat ? "No past prices" : "No price yet then"}</div>`
      : Math.abs(d) < .005 ? "<div>No change</div>" : `<div class="${d > 0 ? "up" : "down"}"><b>${signed(d)}</b> ${pctOf(m)}</div>`}</div>`);
  }
  bar.classList.toggle("hidden", i < 0);
  const total = $("#ctotal");
  if (total) total.textContent = total.dataset.v + (i < 0 ? " total" : " now");
  if (i >= 0) {
    const all = CUR.shown.map(c => thenOf(c, i)).filter(Boolean), was = all.reduce((t, m) => t + m.was, 0), now = all.reduce((t, m) => t + m.now, 0);
    const late = all.filter(m => m.late).length, flat = all.filter(m => m.flat).length;
    bar.innerHTML = `<div><div><b>${esc(day(CUR.then))}</b> · ${plural(all.reduce((t, m) => t + (m.n || 1), 0), "card")}</div>${all.length ? `<div><b>${money(was)}</b> ${sinceThen(was, now)}</div>` : ""}${
      late ? `<div class="s">${late.toLocaleString()} had no price yet, counted at ${late === 1 ? "its" : "their"} first.</div>` : ""}${flat ? `<div class="s">${flat.toLocaleString()} with no past prices, counted at today's.</div>` : ""}</div>
      <button class="btn" data-then-off>Back to today</button>`;
  }
  if (!PRESS.on) for (const el of document.querySelectorAll(LISTS)) graphRest(el);
}
// the graph over a list of cards. One too short to draw has no dates to go to
function drawListGraph(el, title, past) {
  CUR.past = past;
  if (CUR.then && !past.pts.some(([d]) => d === CUR.then)) CUR.then = "";
  drawGraph(el, title, past.pts);
  showThen();
}
// picking cards to put in a portfolio or on a watchlist, or to remove: on the
// Collection page and on a watchlist
const SEL = {on: false, ids: new Set()};
const selectButton = () => `<button class="btn" data-select>${SEL.on ? "Cancel" : "Select"}</button>`;
// the line at the top of the Collection page and of each watchlist: everything,
// your portfolios, your watchlists. The one that's open is lit
function colBar(pf, wish) {
  const pick = (attr, name, on, all, add) => `<select class="chip ${on ? "on" : ""}" ${attr} aria-label="${name}"><option value="" disabled hidden ${on ? "" : "selected"}>${name}</option>${
    all.map(([id, t]) => `<option value="${esc(id)}" ${id === on ? "selected" : ""}>${esc(t)}</option>`).join("")}<option value="+">+ New ${add}</option></select>`;
  return `<div class="pfs"><button class="chip ${pf || wish ? "" : "on"}" data-pf="">All cards</button>${pick("data-pf-pick", "Portfolios", pf, COL.data.portfolios.map(p => [p.id, p.name]), "portfolio")}${
    pick("data-wish-pick", "Watchlists", wish, COL.data.wishes.map(l => [l.id, `${l.name} (${l.cards.length.toLocaleString()})`]), "watchlist")}</div>`;
}
function viewCol() {
  const pf = COL.pf, here = portfolio(pf);
  const items = COL.data.cards.map(e => ({e, c: D.byKey.get(e.key), copies: copiesIn(e, pf)})).filter(x => x.copies.length);
  const mine = items.filter(x => x.c);
  loadSlabs(allSlabs());
  loadConds(D.cards.length ? COL.data.cards.map(e => D.byKey.get(e.key)).filter(Boolean) : []);
  let value = 0, copies = 0;
  for (const {c, copies: xs} of mine) { value += worth(c, xs); copies += xs.length; }
  setTitle("Collection", `${plural(copies, "card")} · ${money(value)}`);
  // the sets you've started, most complete first
  const bySet = new Map();
  for (const {c} of mine) bySet.set(c.set, (bySet.get(c.set) || 0) + 1);
  const sets = [...bySet].map(([s, n]) => ({s, n, of: Math.max(s.count, n)})).sort((a, b) => b.n / b.of - a.n / a.of || b.n - a.n);
  const setRow = ({s, n, of}) => `<a class="srow" href="#/set/${esc(s.slug)}">
      <div class="slogo">${s.logo ? `<img src="${esc(s.logo)}" alt="" loading="lazy">` : `<span>${esc(s.code || "")}</span>`}</div>
      <div class="sbody"><div class="hline"><b>${esc(s.name)}</b><span>${n} / ${of}</span></div><div class="meter"><i style="width:${(n / of * 100).toFixed(1)}%"></i></div></div></a>`;
  const linked = pf === CC_PF && ccKey();
  const tools = here ? `<div class="links pftools"><button class="btn" data-pf-rename>Rename</button>${linked ? "" : `<button class="btn" data-pf-delete>Delete portfolio</button>`}</div>` : "";
  const none = linked ? `<div class="empty">Nothing in Card Counter right now.<br>Cards you add there show up here.</div>${tools}` : here ? `<div class="empty">Nothing in ${esc(here.name)} yet.<br>Cards you add anywhere in Cardex go in here while it's the one open.<br>${COL.data.cards.length ? `To put in cards you already have, go to <b>All cards</b> and tap <b>Select</b>.` : ""}</div>${tools}`
    : `<div class="empty">Nothing in your collection yet.<br>Tap the <b>+</b> on any card, or scan one with the camera.</div>${backupPanel()}`;
  const hero = colBar(here?.id) + `<div id="ccwarn"></div>` + (!mine.length ? none : `
    <div class="total"><div class="k">${here ? esc(here.name) : "Collection value"}</div><div class="v">${money(value)}<div class="tchange" id="tchange"></div></div></div>
    <div class="graph" id="colline"></div>`);
  // under the cards, so there's nothing between the graph and them
  const tail = !mine.length ? "" : `<h2 class="sec">Sets</h2><div class="slist">${sets.slice(0, 4).map(setRow).join("")}
      ${sets.length > 4 ? `<details><summary>All ${sets.length} sets</summary>${sets.slice(4).map(setRow).join("")}</details>` : ""}</div>
    ${items.length > mine.length ? `<div class="note pad">${plural(items.length - mine.length, "card")} of yours isn't in the catalog any more, so it isn't counted.</div>` : ""}${tools}`;
  const act = mine.length ? selectButton() : "";
  cardList({hero, act, tail, base: mine.map(x => x.c), kind: "col", placeholder: here ? `Search ${here.name}` : "Search your cards", showSet: () => true, filters: false, empty: ""});
  if (mine.length) drawColGraph(mine);
  drawCC(); ccSync();
  if (!mine.length) for (const id of ["#count", "#grid", ".tools"]) $(id)?.classList.add("hidden");
  drawSelBar();
}
// what the cards here have been worth
async function drawColGraph(mine) {
  const el = $("#colline"), past = await pastValue(mine.flatMap(({c, copies}) => copies.map(x => ({c, fin: x.fin, cond: x.cond, x}))));
  if (!el?.isConnected) return;
  if (past) return drawListGraph(el, "Value over time", past);
  el.innerHTML = `<div class="note">Couldn't load past prices. Check your connection.</div>`;
  CUR.past = null; CUR.then = ""; showThen();      // no dates here for the cards to go to
}
// the bar over the tabs while picking cards
function drawSelBar() {
  $("#selbar")?.remove();
  if (!SEL.on || !["col", "wish"].includes(CUR.kind)) return;
  const n = SEL.ids.size, bar = document.createElement("div"), on = CUR.kind === "wish" ? watchlist(parseHash().arg) : null;
  bar.id = "selbar"; bar.className = "selbar";
  const row = (name, chips) => `<div class="chips"><span>${name}</span>${chips}</div>`;
  const lists = row("Watchlists", `${COL.data.wishes.filter(l => l !== on).map(l => `<button class="chip" data-sel-wish="${esc(l.id)}">${esc(l.name)}</button>`).join("")}<button class="chip" data-sel-wish="+">+ New watchlist</button>`);
  // (while a finger's sliding over them it's only the count, not to be in the way)
  bar.innerHTML = !n ? "<b>Tap cards, or slide across them</b>" : SWEEP.on ? `<b>${plural(n, "card")}</b>` : `<b>Put ${plural(n, "card")} in…</b>${on ? `${lists}
    <div class="selend"><button class="btn" data-sel-own>Add to collection${addTo() ? ` · ${esc(portfolio(addTo()).name)}` : ""}</button><button class="btn remove" data-sel-off>Take off ${esc(on.name)}</button></div>`
    : `${row("Portfolios", `${COL.data.portfolios.filter(p => p.id !== COL.pf && !(p.id === CC_PF && ccKey())).map(p =>
    `<button class="chip" data-sel-pf="${esc(p.id)}">${esc(p.name)}</button>`).join("")}<button class="chip" data-sel-pf="+">+ New portfolio</button>${addTo() ? `<button class="chip" data-sel-out>Take out of ${esc(portfolio(COL.pf).name)}</button>` : ""}`)}${lists}
    <button class="btn remove" data-sel-remove>Remove ${plural(n, "card")} from your collection</button>`}`;
  document.body.append(bar);
}
// Sliding over cards picks them, like photos on a phone: every one from where it
// began to where the finger is, in the order they're in. Beginning on one that's
// picked takes them off instead. Sideways it begins at once, and up or down after
// resting on a card a moment, as otherwise that's a scroll
const SWEEP = {on: false, from: null, hold: 0, x: 0, y: 0, base: null, add: true, at: null, raf: 0, ended: 0};
function sweepFrom(el, x, y) {
  clearTimeout(SWEEP.hold);
  SWEEP.from = el && SEL.on ? {el, x, y} : null;
  if (SWEEP.from) SWEEP.hold = setTimeout(() => { if (SWEEP.from) sweepStart(x, y); }, 300);
}
function sweepStart(x, y) {
  const {el} = SWEEP.from;
  clearTimeout(SWEEP.hold);
  if (!el.isConnected || !SEL.on) { SWEEP.from = null; return; }
  Object.assign(SWEEP, {on: true, x, y, base: new Set(SEL.ids), add: !SEL.ids.has(+el.dataset.i), at: null});
  navigator.vibrate?.(8);
  sweepTo(el);
  const roll = () => {
    if (!SWEEP.on) return;
    const top = $(".tools").getBoundingClientRect().bottom + 30, low = ($("#selbar")?.getBoundingClientRect().top ?? innerHeight) - 40;
    const by = SWEEP.y < top && $(".tools").matches(".stuck") ? (SWEEP.y - top) / 5 : SWEEP.y > low ? (SWEEP.y - low) / 5 : 0, was = scrollY;
    if (by) window.scrollBy(0, Math.max(-18, Math.min(18, by)));
    if (scrollY !== was) sweepTo();
    SWEEP.raf = requestAnimationFrame(roll);
  };
  roll();
}
function sweepTo(el) {
  const top = $(".tools").getBoundingClientRect().bottom + 2, low = ($("#selbar")?.getBoundingClientRect().top ?? innerHeight) - 2;
  el = el || document.elementFromPoint(SWEEP.x, Math.max(top, Math.min(low, SWEEP.y)))?.closest("#grid .card");
  if (!el || el === SWEEP.at) return;          // (between two of them, it stays at the last one)
  SWEEP.at = el;
  const all = [...document.querySelectorAll("#grid .card")], [a, b] = [all.indexOf(SWEEP.from.el), all.indexOf(el)].sort((x, y) => x - y);
  all.forEach((t, k) => {
    const i = +t.dataset.i, on = k >= a && k <= b ? SWEEP.add : SWEEP.base.has(i);
    if (on === SEL.ids.has(i)) return;
    if (on) SEL.ids.add(i); else SEL.ids.delete(i);
    t.classList.toggle("picked", on);
  });
  drawSelBar();
}
function sweepEnd() {
  clearTimeout(SWEEP.hold); SWEEP.from = null;
  if (!SWEEP.on) return false;
  cancelAnimationFrame(SWEEP.raf);
  SWEEP.on = false; SWEEP.at = SWEEP.base = null;
  drawSelBar();
  return true;
}
function sweepMove(e, x, y, mouse) {
  const f = SWEEP.from;
  if (!f) return;
  if (!SWEEP.on) {
    const dx = Math.abs(x - f.x), dy = Math.abs(y - f.y);
    if (Math.max(dx, dy) <= 6) return;
    if (!mouse && dy > dx) return sweepFrom(null);                  // a scroll
    sweepStart(x, y);
  }
  if (e.cancelable) e.preventDefault();
  SWEEP.x = x; SWEEP.y = y;
  sweepTo();
}
function sweeps(grid) {
  grid.classList.toggle("sel", SEL.on);
  grid.addEventListener("touchstart", e => { if (e.touches.length > 1) sweepEnd(); else sweepFrom(e.target.closest(".card"), e.touches[0].clientX, e.touches[0].clientY); }, {passive: true});
  grid.addEventListener("touchmove", e => sweepMove(e, e.touches[0].clientX, e.touches[0].clientY), {passive: false});
  grid.addEventListener("touchend", e => { if (sweepEnd() && e.cancelable) e.preventDefault(); }, {passive: false});
  grid.addEventListener("touchcancel", sweepEnd);
  grid.addEventListener("dragstart", e => { if (SEL.on) e.preventDefault(); });
  grid.addEventListener("contextmenu", e => { if (SEL.on && !byMouse()) e.preventDefault(); });
}
document.addEventListener("mousedown", e => { if (e.button === 0 && byMouse() && SEL.on) sweepFrom(e.target.closest?.("#grid.sel .card"), e.clientX, e.clientY); });
document.addEventListener("mousemove", e => { if (byMouse()) sweepMove(e, e.clientX, e.clientY, true); });
document.addEventListener("mouseup", () => { if (byMouse() && sweepEnd()) SWEEP.ended = Date.now(); });
function endSelect() { if (SWEEP.on || SWEEP.from) sweepEnd(); SEL.on = false; SEL.ids.clear(); $("#selbar")?.remove(); }
function newPortfolio() {
  const name = (prompt("Name the portfolio, like Binder, For trade or PSA 10s") || "").trim().slice(0, 40);
  if (!name) return null;
  const same = COL.data.portfolios.find(p => p.name.toLowerCase() === name.toLowerCase());
  if (same) { toast(`You already have ${same.name}`); return same.id; }
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  COL.data.portfolios.push({id, name});
  colPersist();
  return id;
}
function openPortfolio(id) {
  COL.pf = id || null; store.set("pf", COL.pf); endSelect();
  if (CUR.kind === "wish") {                   // from the line at the top of a watchlist
    MEM.delete("/col");
    return CUR.from === "/col" ? history.back() : location.replace("#/col");
  }
  MEM.delete(CUR.path); CUR.path = null; draw(parseHash());
}
// (from one watchlist to another, Back still goes to where you were before them)
function openWatchlist(id) {
  if (CUR.kind === "wish") return location.replace(`#/wish/${id}`);
  forward = true; location.hash = `#/wish/${id}`;
}
// the two dropdowns in that line. (Naming a new one waits
// for the phone to have put its list away)
document.addEventListener("change", e => {
  const el = e.target, wish = el.matches("[data-wish-pick]"), to = el.value;
  if (!wish && !el.matches("[data-pf-pick]")) return;
  const go = wish ? openWatchlist : openPortfolio;
  el.value = [...el.options].find(o => o.defaultSelected).value;      // what's open, until the other one is
  if (to !== "+") return go(to);
  setTimeout(() => { const id = wish ? newWatchlist() : newPortfolio(); if (id) go(id); }, 50);
});
document.addEventListener("click", e => {
  const hit = s => e.target.closest(s);
  const tab = hit("[data-pf]");
  if (tab) return openPortfolio(tab.dataset.pf);
  if (hit("[data-pf-rename]")) {
    const p = portfolio(COL.pf), name = (prompt("New name", p.name) || "").trim().slice(0, 40);
    if (name) { p.name = name; colPersist(); rerender(); }
    return;
  }
  if (hit("[data-pf-delete]")) {
    const p = portfolio(COL.pf);
    if (!confirm(`Delete the portfolio ${p.name}? Its cards stay in your collection.`)) return;
    COL.data.portfolios = COL.data.portfolios.filter(x => x !== p);
    for (const x of COL.data.cards) for (const y of x.copies) y.pf = y.pf.filter(id => id !== p.id);
    try { localStorage.removeItem("cardex.history." + p.id); } catch {}
    colPersist();
    return openPortfolio(null);
  }
  if (hit("[data-select]")) { if (SEL.on) endSelect(); else SEL.on = true; return rerender(); }
  if (hit("[data-sel-remove]")) {
    // in a portfolio, only the copies that are in it
    const was = COL.data.cards, all = [...SEL.ids].map(i => D.cards[i]).filter(owned);
    // the ones from Card Counter would only come back
    const cards = all.filter(c => copiesHere(c).some(x => !fromCC(x))), gone = new Set(cards.flatMap(copiesHere).filter(x => !fromCC(x)));
    if (all.length && !gone.size) return toast(CC_STAYS);
    if (!gone.size || !confirm(`Remove ${plural(cards.length, "card")}${gone.size > cards.length ? ` (${gone.size} copies)` : ""} from your collection?`)) return;
    const put = list => { COL.data.cards = list; colIndex(); colPersist(); rerender(); };
    endSelect();
    put(was.map(e => ({...e, copies: e.copies.filter(x => !gone.has(x))})).filter(e => e.copies.length));
    return toast(`Removed ${plural(cards.length, "card")}`, () => put(was));
  }
  const list = hit("[data-sel-wish]"), off = hit("[data-sel-off]");
  if (list) {
    const id = list.dataset.selWish === "+" ? newWatchlist() : list.dataset.selWish;
    if (!id) return;
    // the version you have, or that's on the list it's picked from. One that's on this list already stays as it is
    const l = watchlist(id), was = l.cards, cards = [...SEL.ids].map(i => D.cards[i]), more = cards.filter(c => !was.some(e => e.key === c.key)), had = cards.length - more.length;
    const add = more.map(c => wishEntry(c, CUR.kind === "wish" ? CUR.ver?.(c) : copiesHere(c)[0]?.fin));
    endSelect();
    setWishes(l, [...add, ...was]);
    return toast(!add.length ? `${had === 1 ? "It's" : "They're"} already on ${l.name}` : `Put ${plural(add.length, "card")} on ${l.name}${had ? `. ${had.toLocaleString()} already ${had === 1 ? "was" : "were"}` : ""}`, add.length ? () => setWishes(l, was) : null);
  }
  if (off) {
    const l = watchlist(parseHash().arg), was = l.cards, keys = new Set([...SEL.ids].map(i => D.cards[i].key));
    endSelect();
    setWishes(l, was.filter(e => !keys.has(e.key)));
    return toast(`Took ${plural(keys.size, "card")} off ${l.name}`, () => setWishes(l, was));
  }
  if (hit("[data-sel-own]")) {
    const cards = [...SEL.ids].map(i => D.cards[i]), add = cards.filter(c => !owned(c)), had = cards.length - add.length, fins = new Map(add.map(c => [c, finOf(c, CUR.ver?.(c))]));
    endSelect();
    for (const c of add) setOwned(c, [newCopy("NM", fins.get(c))]);
    rerender();
    return toast(!add.length ? `You already have ${had === 1 ? "it" : "them"}` : `Added ${plural(add.length, "card")} to your collection${had ? `. You already had ${had.toLocaleString()}` : ""}`, add.length ? () => { for (const c of add) setOwned(c, []); } : null);
  }
  const to = hit("[data-sel-pf]"), out = hit("[data-sel-out]");
  if (to || out) {
    const id = out ? COL.pf : to.dataset.selPf === "+" ? newPortfolio() : to.dataset.selPf;
    if (!id) return;
    const cards = [...SEL.ids].map(i => D.cards[i]).filter(owned);
    for (const c of cards) for (const x of copiesHere(c)) x.pf = out ? x.pf.filter(p => p !== id) : [...new Set([...x.pf, id])];
    colPersist(); endSelect(); rerender();
    return toast(out ? `Took out ${plural(cards.length, "card")}` : `Put ${plural(cards.length, "card")} in ${portfolio(id).name}`);
  }
  if (hit("[data-backup]")) return saveBackup();
  if (hit("[data-restore]")) return $("#restore").click();
});

/* ---- watchlists: cards to keep an eye on */
const watchlist = id => COL.data.wishes.find(l => l.id === id) || null;
const wishPrice = (c, fin) => condPrice(c, "NM", undefined, fin).p;
function newWatchlist(name) {
  name = (name || prompt("Name the watchlist, like Grails or Card show") || "").trim().slice(0, 40);
  if (!name) return null;
  const same = COL.data.wishes.find(l => l.name.toLowerCase() === name.toLowerCase());
  if (same) { toast(`You already have ${same.name}`); return same.id; }
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  COL.data.wishes.push({id, name, cards: []});
  colPersist();
  navigator.storage?.persist?.().catch(() => {});
  return id;
}
function setWishes(l, cards) {
  l.cards = cards;
  colPersist();
  if (sheetCard) $("#wishbox").innerHTML = wishBox(sheetCard);
  if (CUR.kind === "wish" || CUR.kind === "col") rerender();      // (the dropdown says how many each has)
}
const wishEntry = (c, fin) => ({key: c.key, fin: finOf(c, fin), at: new Date().toISOString().slice(0, 10), p: wishPrice(c, fin)});
// on the list, or off it when it's there already; another version takes its place
function wish(c, id, fin) {
  const l = watchlist(id), was = l.cards, had = was.find(e => e.key === c.key), e = wishEntry(c, fin);
  const off = had && finOf(c, had.fin) === e.fin;
  setWishes(l, off ? was.filter(x => x !== had) : had ? was.map(x => x === had ? e : x) : [e, ...was]);
  toast(off ? `Took ${c.name} off ${l.name}` : had ? `${l.name} has the ${FIN[e.fin || c.fin[0][0]][1]} now` : `Put ${c.name} on ${l.name}`, () => setWishes(l, was));
}
// in a card's close-up: the lists, lit when this version's on them
function wishBox(c) {
  if (!COL.data.wishes.length) return `<button class="btn" data-wish="first">${ICON.eye}<span>Add to watchlist</span></button>`;
  const on = COL.data.wishes.filter(l => l.cards.some(x => x.key === c.key && finOf(c, x.fin) === sheetFin));
  return `<button class="btn" data-wishes aria-expanded="${wishOpen}">${ICON.eye}<span>${on.length ? "On watchlist" : "Add to watchlist"}${on.length ? `<small>${on.length === 1 ? esc(on[0].name) : `${on.length} lists`}</small>` : ""}</span></button>${!wishOpen ? "" : `<div class="chips small">${COL.data.wishes.map(l => {
    const e = l.cards.find(x => x.key === c.key), on = e && finOf(c, e.fin) === sheetFin;
    return `<button class="chip opt ${on ? "on" : ""}" aria-pressed="${!!on}" data-wish="${esc(l.id)}">${esc(l.name)}${e && !on ? `<span class="n">has ${FIN[finOf(c, e.fin) || c.fin[0][0]][1]}</span>` : ""}</button>`;
  }).join("")}<button class="chip" data-wish="+">+ Watchlist</button></div>`}`;
}
// A list the owner asked for, put on their phone once (the one Card Counter's linked
// on): every Illustration Rare and Special Illustration Rare of Black Bolt and White
// Flare, and the promos of the five Unova Pokémon that have neither. "bbwf" says how
// much of it has been put there: 1 (or true) without the promos, 2 all of it
const UNOVA_PROMOS = ["victini-208", "thundurus-209", "tornadus-210", "gothitelle-211", "reuniclus-212"];
function ownersLists() {
  const had = +store.get("bbwf", 0);
  if (!ccKey() || had >= 2) return;
  const cards = ["black-bolt", "white-flare"].flatMap(g => D.bySet[D.bySlug.get(g)?.i] || []).filter(c => /^(Special )?Illustration Rare$/.test(c.r));
  const promos = UNOVA_PROMOS.map(k => D.byKey.get(`${k}-promo`)).filter(Boolean);
  if (!cards.length || promos.length < UNOVA_PROMOS.length) return;
  const at = new Date().toISOString().slice(0, 10), entry = c => ({key: c.key, fin: "", at, p: wishPrice(c, "")});
  if (!had) {
    // (the name the first button gave a list on its first day)
    for (const l of COL.data.wishes) if (l.name === "Wishlist") l.name = "Watchlist";
    COL.data.wishes.push({id: "bbwf", name: "Black Bolt & White Flare IR/SIR", cards: cards.map(entry)});
  }
  const l = watchlist("bbwf");                 // (none if it's been deleted since)
  if (l) l.cards.unshift(...promos.filter(c => !l.cards.some(e => e.key === c.key)).map(entry));
  colPersist();
  store.set("bbwf", 2);
}
function viewWish(id) {
  const l = watchlist(id);
  if (!l) return location.replace("#/col");
  const all = l.cards.map((e, i) => ({...e, i, c: D.byKey.get(e.key)})), here = all.filter(x => x.c), of = new Map(here.map(x => [x.c, x]));
  const cost = here.reduce((t, {c, fin}) => t + (wishPrice(c, fin) || 0), 0), have = here.filter(x => owned(x.c));
  setTitle(l.name, `Watchlist · ${plural(here.length, "card")}`);
  const tools = `<div class="links pftools">${have.length ? `<button class="btn" data-wish-got>Take off the ${have.length === 1 ? "one" : have.length.toLocaleString()} you have</button>` : ""}<button class="btn" data-wish-rename>Rename</button><button class="btn" data-wish-delete>Delete watchlist</button></div>`;
  const hero = colBar(null, id) + (!here.length ? `<div class="empty">Nothing on ${esc(l.name)} yet.<br>Open any card and tap <b>${esc(l.name)}</b> under Watchlists.</div>${tools}` : `
    <div class="total"><div class="k">${esc(l.name)}</div><div class="v">${money(cost)}<div class="tchange" id="tchange"></div></div></div>
    <div class="graph" id="wishgraph"></div>`);
  const tail = !here.length ? "" : `${all.length > here.length ? `<div class="note pad">${plural(all.length - here.length, "card")} on it ${all.length - here.length === 1 ? "isn't" : "aren't"} in the catalog any more.</div>` : ""}${tools}`;
  cardList({hero, act: here.length ? selectButton() : "", tail, base: here.map(x => x.c), kind: "wish", wish: of, arrange: {id, sort: id === "bbwf" ? "dex" : null, from: `off ${l.name}`, order: () => l.order || null,
    save(order) { if (order) l.order = order; else delete l.order; colPersist(); },
    remove(c) { const was = l.cards; l.cards = was.filter(e => e.key !== c.key); colPersist(); return () => { l.cards = was; colPersist(); }; }}, placeholder: `Search ${l.name}`, showSet: () => true, filters: false, progress: true, empty: ""});
  drawSelBar();
  if (!here.length) for (const q of ["#count", "#grid", ".tools", "#have"]) $(q)?.classList.add("hidden");
  else pastValue(here.map(x => ({c: x.c, fin: x.fin}))).then(past => {
    const el = $("#wishgraph");
    if (el && past && CUR.kind === "wish" && CUR.path === "/wish/" + id) drawListGraph(el, "Value over time", past);
  });
}
document.addEventListener("click", e => {
  const hit = s => e.target.closest(s), l = CUR.kind === "wish" ? watchlist(parseHash().arg) : null;
  const b = hit("[data-wish]");
  if (b && sheetCard) {
    const to = b.dataset.wish, id = to === "first" ? newWatchlist("Watchlist") : to === "+" ? newWatchlist() : to;
    if (!id) return;
    // (a name that's taken: it may be on that one already, and this isn't to take it off)
    if (to === "+" && watchlist(id).cards.some(x => x.key === sheetCard.key)) return;
    return wish(sheetCard, id, sheetFin);
  }
  if (!l) return;
  if (hit("[data-wish-rename]")) {
    const name = (prompt("New name", l.name) || "").trim().slice(0, 40);
    if (name) { l.name = name; colPersist(); rerender(); }
  } else if (hit("[data-wish-delete]")) {
    if (l.cards.length && !confirm(`Delete the watchlist ${l.name} and the ${plural(l.cards.length, "card")} on it?`)) return;
    COL.data.wishes = COL.data.wishes.filter(x => x !== l);
    colPersist();
    location.replace("#/col");
  } else if (hit("[data-wish-got]")) {
    const was = l.cards, next = was.filter(x => !COL.map.has(x.key));
    setWishes(l, next);
    toast(`Took ${plural(was.length - next.length, "card")} off ${l.name}`, () => setWishes(l, was));
  }
});

/* ---- the dashboard's Card Counter */
// The cards you have to sell, in collection.json in the private PokeSniper repo:
// {"cards": [{"key", "copies": [what each cost, or null]}]}. Linked, they're in
// the collection here too, in a portfolio of their own, and one that's taken out
// there (sold) comes out here. It only goes this way: Cardex never changes Card
// Counter. It's read with a GitHub key that stays on this phone and isn't in a
// backup, or with the dashboard's sign-in if that's in the same browser.
// Linked on the Settings page.
const CC_PF = "cardcounter", CC_REPO = "giraffeo182/PokeSniper", CC = {busy: false, err: "", keyErr: false, last: 0, form: false};
const badKey = text => Object.assign(new Error(text), {keyErr: true});
const CC_STAYS = "That's from Card Counter. Take it out there and it comes out here.";
function dashKey() { try { const t = JSON.parse(localStorage.getItem("ps_token") || "null"); return /^gh|^github_pat_/.test(t) ? t : ""; } catch { return ""; } }
function ccKey() { const k = store.get("ccKey", ""); return k === "dashboard" ? dashKey() : k; }
const fromCC = x => x.pf.includes(CC_PF) && !!ccKey();
async function ccRead(key) {
  let r;
  try {
    r = await fetch(`https://api.github.com/repos/${CC_REPO}/contents/collection.json`, {cache: "no-store", referrerPolicy: "no-referrer", signal: AbortSignal.timeout?.(20e3),
      headers: {Authorization: `Bearer ${key}`, Accept: "application/vnd.github.raw+json", "X-GitHub-Api-Version": "2022-11-28"}});
  } catch { throw new Error("Couldn't reach GitHub. Check your connection."); }
  if (r.status === 401) throw badKey("GitHub didn't accept the key. It may have expired: make a new one.");
  if (r.status === 403 || r.status === 404) throw badKey("That key can't read PokeSniper. It needs that repository, with Contents: Read-only.");
  if (!r.ok) throw new Error(`GitHub isn't answering right now (${r.status}).`);
  const doc = await r.json().catch(() => null);
  if (!Array.isArray(doc?.cards) || !doc.cards.every(e => e && typeof e.key === "string")) throw new Error("Card Counter's list couldn't be read, so nothing was changed.");
  return doc.cards;
}
// makes the portfolio the same as Card Counter. A copy keeps what you set for it
// here (condition, version, grade, other portfolios); what it cost says which one
// it is, so when one's sold it's that one that goes. -> how many came and went
function ccApply(list) {
  const first = !portfolio(CC_PF), want = new Map(), names = {in: [], out: []};
  for (const e of list) want.set(e.key, [...(want.get(e.key) || []), ...(e.qty === 0 ? [] : readEntry(e).copies.map(x => x.paid))]);
  if (first) { store.set("col.beforeCC", COL.data); COL.data.portfolios.push({id: CC_PF, name: "Card Counter"}); }
  let changed = first;
  const match = (key, was) => {
    const need = [...(want.get(key) || [])], mine = was.filter(x => x.pf.includes(CC_PF)), got = new Map();
    // the first time, a card you'd already put in yourself is taken to be that one
    const pool = first ? was.filter(x => !x.gr) : mine;
    const take = same => { for (let i = 0; i < need.length; i++) { const x = pool.find(y => !got.has(y) && same(y, need[i])); if (x) got.set(x, need.splice(i--, 1)[0]); } };
    take((x, paid) => paid != null && x.paid === paid);
    take(() => true);
    const out = [];
    for (const x of was) {
      if (!got.has(x)) { if (mine.includes(x)) { names.out.push(key); changed = true; } else out.push(x); continue; }
      const paid = got.get(x) ?? x.paid;
      if (paid !== x.paid || !x.pf.includes(CC_PF)) { changed = true; out.push({...x, paid, pf: [...new Set([...x.pf, CC_PF])]}); } else out.push(x);
    }
    for (const paid of need) { names.in.push(key); changed = true; out.push({paid, cond: "NM", fin: "", pf: [CC_PF]}); }
    return out;
  };
  const had = new Set(COL.data.cards.map(e => e.key));
  const cards = COL.data.cards.map(e => ({...e, copies: match(e.key, e.copies)})).filter(e => e.copies.length);
  const fresh = [...want.keys()].filter(k => !had.has(k)).map(key => ({key, copies: match(key, [])})).filter(e => e.copies.length);
  if (changed) { COL.data.cards = [...fresh, ...cards]; colIndex(); colPersist(); }
  return {changed, names};
}
const ccSaid = ({names}) => {
  const say = (keys, verb) => keys.length ? [`${verb} ${keys.length === 1 ? D?.byKey.get(keys[0])?.name || "1 card" : plural(keys.length, "card")}`] : [];
  return [...say(names.in, "added"), ...say(names.out, "took out")].join(", ");
};
async function ccSync(asked) {
  const key = ccKey();
  if (!key || CC.busy || (!asked && (Date.now() - CC.last < 2 * 60e3 || !navigator.onLine))) return;
  CC.busy = true; CC.last = Date.now(); drawCC();
  try {
    const list = await ccRead(key);
    if (ccKey() !== key) return;                       // unlinked meanwhile
    const got = ccApply(list), said = ccSaid(got);
    CC.err = ""; CC.keyErr = false; store.set("ccAt", Date.now());
    if (got.changed) colChanged();
    if (said) toast(`Card Counter: ${said}`); else if (asked) toast("Card Counter: nothing new");
  } catch (e) { CC.err = e.message; CC.keyErr = !!e.keyErr; if (asked) toast(e.message); }
  finally { CC.busy = false; drawCC(); }
}
async function ccLink(key, keep) {
  CC.busy = true; CC.err = ""; CC.keyErr = false; drawCC();
  try {
    const list = await ccRead(key);
    store.set("ccKey", keep); CC.form = false; CC.last = Date.now();
    const said = ccSaid(ccApply(list));
    store.set("ccAt", Date.now());
    ownersLists();
    toast(`Card Counter is linked${said ? `: ${said}` : ""}`);
  } catch (e) { CC.err = e.message; }
  CC.busy = false;
  drawCC();
}
const CC_NEW = `https://github.com/settings/personal-access-tokens/new?name=Cardex&description=Cardex+reads+Card+Counter&target_name=${CC_REPO.split("/")[0]}&expires_in=366&contents=read`;
const ccPanel = () => `<div class="panel" id="ccpanel">${ccPanelIn()}</div>`;
function ccPanelIn() {
  const err = CC.err ? `<div class="err">${esc(CC.err)}</div>` : "", at = store.get("ccAt", null), dash = !!dashKey();
  if (ccKey()) return `<div><b>Card Counter</b></div><div class="muted">${CC.busy ? "Checking Card Counter…" : `Linked${at ? `, checked ${esc(priceAt(at))}` : ""}. Cards you add or take out there change here when you open Cardex.`}</div>${err}
    <div class="links"><button class="btn" data-cc-now ${CC.busy ? "disabled" : ""}>Check now</button><button class="btn" data-cc-off>Unlink</button></div>`;
  return `<div><b>Card Counter</b></div><div class="muted">Put the cards in the PokeSniper dashboard's Card Counter in here, in a portfolio of their own. When you sell one and take it out there, it comes out here too.</div>${err}
    ${!CC.form ? `<div class="links"><button class="btn" data-cc-form>Link Card Counter</button></div>` : `${dash ? `<div class="links"><button class="btn primary" data-cc-dash ${CC.busy ? "disabled" : ""}>Use the dashboard's sign-in</button></div><div class="note">Or use a key that can only read:</div>` : ""}
    <div class="form"><div class="note">1. Open <a href="${CC_NEW}" target="_blank" rel="noopener">GitHub's new key page ↗</a>, signed in as ${CC_REPO.split("/")[0]}. It lasts a year.<br>2. Under Repository access, pick <b>Only select repositories</b>, then <b>PokeSniper</b>.<br>3. Under Permissions, make sure <b>Contents</b> is there and says <b>Read-only</b>.<br>4. Generate it, copy it and paste it here. It stays on this phone.</div>
    <div class="copyrow"><input data-cc-key type="password" placeholder="github_pat_…" aria-label="GitHub key" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"><button class="btn" data-cc-save ${CC.busy ? "disabled" : ""}>${CC.busy ? "Checking…" : "Link"}</button></div></div>`}`;
}
function drawCC() {
  // on the Collection page only when it needs a new key
  const warn = $("#ccwarn");
  if (warn) warn.innerHTML = CC.keyErr && ccKey() ? `<div class="note pad"><span class="err">Card Counter isn't updating.</span> Its key needs replacing in <a href="#/about"><u>Settings</u></a>.</div>` : "";
  const el = $("#ccpanel"), typed = el?.querySelector("[data-cc-key]")?.value;
  if (!el) return;
  el.innerHTML = ccPanelIn();
  const box = el.querySelector("[data-cc-key]");
  if (box && typed) box.value = typed;
}
document.addEventListener("click", e => {
  const hit = s => e.target.closest(s);
  if (hit("[data-cc-form]")) { CC.form = true; drawCC(); return; }
  if (hit("[data-cc-now]")) return ccSync(true);
  if (hit("[data-cc-dash]")) return ccLink(dashKey(), "dashboard");
  if (hit("[data-cc-save]")) {
    const key = $("#ccpanel [data-cc-key]").value.trim();
    if (!/^(github_pat_|gh[a-z]_)\w{20,}$/.test(key)) return toast("That doesn't look like a GitHub key. Copy all of it: it starts with github_pat_.");
    return ccLink(key, key);
  }
  if (hit("[data-cc-off]") && confirm("Unlink Card Counter? Its key comes off this phone. The cards and the portfolio stay, but won't change with Card Counter any more.")) {
    try { localStorage.removeItem("cardex.ccKey"); localStorage.removeItem("cardex.ccAt"); } catch {}
    CC.err = ""; CC.keyErr = false; CC.form = false; rerender();
  }
});

/* ---- a copy of the collection to keep somewhere else */
const backupPanel = () => `<div class="panel"><div><b>Collection backup</b></div>
    <div class="muted">${store.get("backupAt", null) ? `Last backed up ${esc(day(store.get("backupAt")))}. ` : ""}Your collection is only on this phone. Save a backup file now and then so you can bring it back on a new one.</div>
    <div class="links">${COL.data.cards.length || COL.data.wishes.length ? `<button class="btn" data-backup>Save a backup</button>` : ""}<button class="btn" data-restore>Restore one</button></div>
    <input type="file" id="restore" accept=".json,application/json" class="hidden"></div>`;
async function saveBackup() {
  const today = new Date().toISOString().slice(0, 10);
  const file = new File([JSON.stringify({cardex: 2, saved: today, ...COL.data}, null, 1)], `cardex-backup-${today}.json`, {type: "application/json"});
  try {
    if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({files: [file]})) await navigator.share({files: [file]});
    else {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file); a.download = file.name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
    }
    store.set("backupAt", today);
    if (["col", "about"].includes(CUR.kind)) rerender();
  } catch (e) { if (e.name !== "AbortError") toast(`Couldn't save a backup: ${e.message}`); }
}
document.addEventListener("change", async e => {
  if (e.target.id !== "restore" || !e.target.files[0]) return;
  try {
    const doc = JSON.parse(await e.target.files[0].text());
    if (!Array.isArray(doc.cards)) throw new Error("it isn't a Cardex backup");
    const next = readCollection(doc), lists = COL.data.wishes.length && Array.isArray(doc.wishes);
    // (and nor of how you've arranged sets)
    if (!Array.isArray(doc.wishes)) next.wishes = COL.data.wishes; if (!doc.sets) next.sets = COL.data.sets;      // from before there were any: it says nothing of them
    if ((COL.data.cards.length || lists) && !confirm(`Replace the ${plural(COL.data.cards.length, "card")} here with the ${plural(next.cards.length, "card")} in this backup?${lists ? " Your watchlists are replaced too." : ""}`)) return;
    store.set("col.replaced", COL.data);
    COL.data = next;
    colIndex(); colPersist(); applyMyPrices();
    openPortfolio(null);
    toast(`Restored ${plural(next.cards.length, "card")}`);
    ccSync(true);
  } catch (x) { toast(`Couldn't restore that file: ${x.message}`); }
  finally { e.target.value = ""; }
});

/* ---- in a card's close-up */
function ownBox(c) {
  const e = owned(c);
  if (!e) {
    const as = [sheetGr ? esc(gradeName(sheetGr)) : sheetCond !== "NM" ? sheetCond : "", c.fin?.length > 1 && !sheetGr ? esc(verName(c)) : "", addTo() ? esc(portfolio(addTo()).name) : ""].filter(Boolean).join(" · ");
    return `<button class="btn primary" id="own-add">${ICON.plus}<span>Add to collection${as ? `<small>${as}</small>` : ""}</span></button>`;
  }
  const many = e.copies.length > 1;
  const pick = (attr, i, all, on, none) => `<select ${attr}="${i}">${none ? `<option value="">${none}</option>` : ""}${all.map(g => `<option value="${g}" ${g === on ? "selected" : ""}>${g}</option>`).join("")}</select>`;
  const slab = (x, i) => `<div class="copyrow"><label class="paid"><span>Graded by</span>${pick("data-gr-co", i, Object.keys(GRADES), x.gr.co)}</label>
          <label class="paid"><span>Grade</span>${pick("data-gr-g", i, GRADES[x.gr.co], x.gr.g, "Pick…")}</label></div>
        <div class="copyrow"><label class="paid"><span>Cert number</span><span class="field"><input data-gr-cert="${i}" inputmode="${x.gr.co === "PSA" ? "numeric" : "text"}" autocomplete="off" autocapitalize="off" placeholder="Optional" value="${esc(x.gr.cert)}"></span></label>
          <label class="paid"><span>Your own value</span><span class="field">$<input data-gr-val="${i}" inputmode="decimal" placeholder="Optional" value="${x.gr.val ? x.gr.val.toFixed(2) : ""}"></span></label></div>
        <div class="note" data-slab-note="${i}">${slabNote(c, x)}</div>`;
  const pfs = (x, i) => `${fromCC(x) ? `<div class="note">From Card Counter, which also keeps what you paid. When you take it out there, it comes out of here.</div>` : ""}<div class="chips small pfpick">${COL.data.portfolios.filter(p => !(p.id === CC_PF && ccKey())).map(p => `<button class="chip opt ${x.pf.includes(p.id) ? "on" : ""}" data-copy-pf="${i}" data-id="${esc(p.id)}">${esc(p.name)}</button>`).join("")}<button class="chip" data-copy-pf="${i}" data-id="+">+ Portfolio</button></div>`;
  return `<div class="ownbox">
      <div class="ownrow"><div class="qty"><button id="own-minus" aria-label="One fewer">−</button><b>${e.copies.length}</b><button id="own-plus" aria-label="One more">+</button></div>
        <span class="muted">${sheetGr || e.copies.some(x => !x.gr && x.cond === sheetCond && finOf(c, x.fin) === sheetFin) ? "In your collection" : `+ adds ${sheetCond}${c.fin?.length > 1 ? `, ${verName(c).toLowerCase()}` : ""}`}</span><button class="btn remove" id="own-remove">${many ? "Remove all" : "Remove"}</button></div>
      ${sheetGr && !hasSlab(c, sheetGr) ? `<button class="btn primary wide" id="own-slab">${ICON.plus} Add this ${esc(gradeName(sheetGr))}</button>` : ""}
      ${e.copies.map((x, i) => `<div class="copy"><div class="paid"><span>${many ? `Copy ${i + 1}` : "Your copy"}: ${x.gr ? "Graded slab" : condName(x.cond)}</span>${condPicks(`data-copy="${i}" data-copy-cond`, x.gr ? "GR" : x.cond, [["GR", "Graded slab"]])}</div>
        <div class="copyrow">
        <label class="paid"><span>Paid</span><span class="field">$<input data-copy="${i}" inputmode="decimal" placeholder="0.00" value="${x.paid != null ? x.paid.toFixed(2) : ""}"></span></label>
        ${many ? `<button class="copyx" data-copy-del="${i}" aria-label="Remove copy ${i + 1}">${ICON.x}</button>` : ""}</div>
        ${x.gr ? slab(x, i) : ""}${c.fin ? `<div class="copyrow"><label class="paid"><span>Version</span><select data-copy-fin="${i}">${c.fin.map(([k], n) => `<option value="${n ? k : ""}" ${finOf(c, x.fin) === (n ? k : "") ? "selected" : ""}>${FIN[k][1]}</option>`).join("")}</select></label></div>` : ""}${pfs(x, i)}</div>`).join("")}
      <div class="note" id="own-note">${ownNote(c)}</div></div>`;
}
function ownNote(c) {
  const e = owned(c), p = paidFor(c, e.copies), gain = p.worth - p.sum;
  return `Worth ${money(worth(c, e.copies))}${p.n ? ` · paid ${money(p.sum)}${p.n < e.copies.length ? ` for ${p.n} of ${e.copies.length}` : ""} · <span class="${gain >= 0 ? "up" : "down"}">${signed(gain)}</span>` : ""}`;
}

/* ================================================================ scan */
// Point the camera at a card: scan.js finds it in the picture and compares it
// with every card's, a few times a second, all on the phone. The best matches
// line up below to open or add.
const CAM = {worker: null, ready: null, stream: null, video: null, run: 0, look: 0, done: null, score: new Map(), idle: 0, still: false, opening: null,
  fin: null, top: null, told: new Map(), signed: new Map(), slab: null, all: "", again: null};           // its foil, the best match, which look-alike it is, whose signature's on it, what its label says, show them all anyway, list a still picture's again
// the condition + adds a card in: NM again for every new card. condFor: the card
// it was picked for ("" when it was picked before there was one), condUsed: one
// was added in it since
CAM.turn = 0; CAM.tongue = null; CAM.nums = new Map();    // what language it's in, and how well each card's number fits: sawTongue(), sawNumbers()
CAM.finBy = new Map();                       // sawFinish()'s, by card, so going back and forth doesn't start it over
CAM.cond = "NM"; CAM.condFor = ""; CAM.condUsed = false;
// view: what's on the page, past: what the last few looks came to, hold: leave it
// as it is till then, there's a finger on it
CAM.view = null; CAM.past = []; CAM.hold = 0;
CAM.away = 0;                                // looks in a row that saw something else
CAM.next = {name: "", n: 0, s: 0};           // what the looks see, whatever's on the page: how many in a row, and how alike at best
function setCond(k, of = "") {
  CAM.cond = k; CAM.condFor = of; CAM.condUsed = false;
  if ($("#addas")) $("#addas").innerHTML = condPicks("data-as", k);
}
// which scan2.bin goes with this card data. It changes with the cards, and when it's
// learned some that had no picture before. 0: there wasn't one this time
const scanRev = () => D.raw.scan === 0 ? 0 : D.raw.scan ? `${D.cards.length}-${D.raw.scan}` : D.cards.length;
function scanner() {
  if (CAM.ready) return CAM.ready;
  return CAM.ready = (async () => {
    const url = DATA + "scan2.bin", cache = await openCache(), rev = scanRev(), saved = cache && await cache.match(url);
    let buf = null;
    cache?.delete(DATA + "scan.bin").catch(() => {});       // the one before 2.2
    // 4 MB, so it's only fetched again when it knows more
    if (saved && (!rev || store.get("scanCards", 0) === rev)) buf = await saved.arrayBuffer();
    else buf = await dataFile(url, 8e3, () => store.set("scanCards", rev));
    if (!buf) throw new Error("HTTP 404");
    CAM.worker = new Worker("scan.js");
    CAM.worker.onmessage = e => { if (!e.data.look || e.data.look === CAM.look) CAM.done?.(e.data); };   // not an answer about an earlier picture
    CAM.worker.onerror = () => CAM.done?.({error: "the scanner stopped"});
    const got = await new Promise(ok => { CAM.done = ok; CAM.worker.postMessage({load: buf}, [buf]); });
    if (got.error) throw new Error(got.error);
    // reading foil isn't needed to scan, so it goes on without if it can't be had
    try { const r = await fetch("finish.bin"), nets = r.ok && await r.arrayBuffer(); if (nets) CAM.worker.postMessage({nets}, [nets]); } catch {}
    try { const r = await fetch("more.bin"), more = r.ok && await r.arrayBuffer(); if (more) CAM.worker.postMessage({more}, [more]); } catch {}
    try { const r = await fetch("words.bin"), words = r.ok && await r.arrayBuffer(); if (words) CAM.worker.postMessage({reader: words}, [words]); } catch {}
    try { const r = await fetch("labels.bin"), labels = r.ok && await r.arrayBuffer(); if (labels) CAM.worker.postMessage({labels}, [labels]); } catch {}
    // nor are the World Championships signatures, and they're bigger, so nothing waits for them
    fetch("twins.bin").then(r => r.ok && r.arrayBuffer()).then(b => b && CAM.worker?.postMessage({twins: b}, [b])).catch(() => {});
    fetch("signed.bin").then(r => r.ok && r.arrayBuffer()).then(b => b && CAM.worker?.postMessage({signed: b}, [b])).catch(() => {});
  })().catch(e => { CAM.ready = null; CAM.worker?.terminate(); CAM.worker = null; STAMPS.clear(); throw e; });
}
// Cards that look the same but for a stamp are told apart by the spot it's at
// (stamp_index.py in PokeSniper). There are 64 files of those, by the plain
// card's id; the ones for what's in view are fetched when they're needed.
const STAMPS = new Map();
const plainName = c => c.name.replace(/\s*[([].*?[)\]]/g, "").trim().toLowerCase();
function stampsFor(hits) {
  const files = new Set(), top = hits[0]?.[1] || 0;
  if (top < .5) return null;
  const near = hits.slice(0, 12).filter(([id, s]) => s > top - .2 && D.byId.has(id)).map(([id]) => D.byId.get(id));
  for (const c of near) {
    const alike = [...near, ...D.bySet[c.set.i].filter(x => x.num === c.num)].filter(x => x !== c && plainName(x) === plainName(c));
    if (alike.length) for (const x of [c, ...alike]) files.add(x.id % 64);
  }
  const wait = [...files].map(n => {
    if (!STAMPS.has(n)) STAMPS.set(n, getStamps(n).then(() => STAMPS.set(n, null), () => setTimeout(() => STAMPS.delete(n), 15e3)));    // no signal: tried again in a bit
    return STAMPS.get(n);
  }).filter(Boolean);
  return wait.length ? Promise.all(wait) : null;
}
async function getStamps(n) {
  const buf = await dataFile(`${DATA}stamps/${n}.bin`);
  if (!buf) throw new Error("HTTP 404");
  CAM.worker.postMessage({marks: buf}, [buf]);
}
// what scan.js makes of a picture (or a video) inside a box: {hits: [[card id,
// how alike]...], told: [[card, one that looks the same, over 0 if it's that]...]}
const LOOK = [192, 269], SHARP = 3;
const lookCanvas = document.createElement("canvas"), sharpCanvas = document.createElement("canvas"), labelCanvas = document.createElement("canvas");
const drawn = (cv, w, h) => { cv.width = w; cv.height = h; const c = cv.getContext("2d", {willReadFrequently: true}); c.imageSmoothingQuality = "high"; return c; };
// A phone that's short of memory can end the worker without a word: no answer for
// this long, and scanner() starts another
const NO_ANSWER = 8e3;
async function askWorker(m, moved) {
  let late;
  const got = await new Promise(ok => {
    CAM.done = ok;
    CAM.worker.postMessage({look: ++CAM.look, ...m}, moved);
    late = setTimeout(() => {
      if (CAM.done !== ok) return;                // something else has been asked since
      CAM.worker?.terminate(); CAM.worker = CAM.ready = null; STAMPS.clear();
      ok({error: "the scanner stopped"});
    }, NO_ANSWER);
  }).finally(() => clearTimeout(late));
  if (got.error) throw new Error(got.error);
  return got;
}
// full: {img, x, y, k}, the picture this one's made from, at k its size and from (x, y) on
async function lookIn(img, x, y, w, h, finish = null, full = {img, x: 0, y: 0, k: 1}) {
  const [w0, h0] = LOOK, W = w0 * SHARP, H = h0 * SHARP;
  const ctx = drawn(sharpCanvas, W, H);
  // only the part that's there: Safari draws nothing for a box that's partly outside
  const iw = img.videoWidth || img.width, ih = img.videoHeight || img.height;
  const l = Math.max(0, x), t = Math.max(0, y), r = Math.min(iw, x + w), b = Math.min(ih, y + h);
  if (r <= l || b <= t) return {hits: [], told: []};
  ctx.drawImage(img, l, t, r - l, b - t, (l - x) / w * W, (t - y) / h * H, (r - l) / w * W, (b - t) / h * H);
  const {data: big} = ctx.getImageData(0, 0, W, H), small = drawn(lookCanvas, w0, h0);
  small.drawImage(sharpCanvas, 0, 0, w0, h0);
  const {data} = small.getImageData(0, 0, w0, h0);
  // where the card should be, in case its edges can't be made out
  const boxes = [.8, .9, 1].map(s => { const bw = w0 / 1.5 * s, bh = h0 / 1.5 * s; return [(w0 - bw) / 2, (h0 - bh) / 2, bw, bh]; });
  const got = await askWorker({rgba: data, w: w0, h: h0, boxes, big, bw: W, bh: H, finish}, [data.buffer, big.buffer]);
  if (got.twins) got.told.push(...await numberIn(full.img, got.at.map(([u, v]) => [full.x + (x + u * w) / full.k, full.y + (y + v * h) / full.k])).catch(() => []));
  return got;
}
// a part of the card, cut from the picture itself, as sharp as that is, for the
// card at most `wide` across. at: the card's corners, in the picture's own
// pixels. -> {rgba, w, h, q: the corners in it}, null when there's not enough
function cutOut(img, at, [u0, v0, u1, v1], wide) {
  const [a, b, c, d] = at, spot = (u, v) => [0, 1].map(i => a[i] * (1 - u) * (1 - v) + b[i] * u * (1 - v) + c[i] * u * v + d[i] * (1 - u) * v);
  const all = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(p => spot(...p)), side = i => all.map(p => p[i]);
  const x = Math.min(...side(0)), y = Math.min(...side(1)), w = Math.max(...side(0)) - x, h = Math.max(...side(1)) - y;
  const k = Math.min(1, wide / Math.hypot(b[0] - a[0], b[1] - a[1])), W = Math.round(w * k), H = Math.round(h * k);
  const l = Math.max(0, x), t = Math.max(0, y), r = Math.min(img.videoWidth || img.naturalWidth || img.width, x + w), z = Math.min(img.videoHeight || img.naturalHeight || img.height, y + h);
  if (!(W > 40 && H > 20 && W * H < 4e6) || r <= l || z <= t) return null;
  const ctx = drawn(labelCanvas, W, H);
  ctx.drawImage(img, l, t, r - l, z - t, (l - x) * k, (t - y) * k, (r - l) * k, (z - t) * k);
  return {rgba: ctx.getImageData(0, 0, W, H).data, w: W, h: H, q: at.map(([p, q]) => [(p - x) * k, (q - y) * k])};
}
// an old card's number, for which of the ones with its picture it is. It's tiny:
// at lookIn()'s size a 9 and a 25 are all but the same
async function numberIn(img, at) {
  const num = cutOut(img, at, [.6, .85, 1.06, 1.06], 800);
  return num ? (await askWorker({num}, [num.rgba.buffer])).told : [];
}

/* ---- a card that isn't in English */
// The picture's the same in every language, so the camera finds the English card
// whichever it is. scan.js says what the writing's most like ([English, Japanese,
// Korean, Chinese]), and then the Japanese cards with the same text are shown.
const TONGUES = ["English", "Japanese", "Korean", "Chinese"];
async function tongueIn(img, at) {
  const card = cutOut(img, at, [-.03, -.03, 1.03, 1.03], 480);
  return card && (await askWorker({words: card}, [card.rgba.buffer])).tongue;
}
// what the looks so far come to: [its language, how surely], null when there's no telling
function sawTongue(got, asked) {
  if (asked) CAM.tongue = null;
  if (got) { const was = CAM.tongue; CAM.tongue = {n: (was?.n || 0) + 1, v: was ? was.v.map((x, i) => x * .65 + got[i] * .35) : got}; }
  if (!CAM.tongue) return null;
  // the number says it too: of those photos, a Japanese card's fits a Japanese one better
  // than the English card's own in 92 of 100, and an English one's in 7
  const v = [...CAM.tongue.v];
  v[0] -= Math.max(-2.5, Math.min(2.5, (CAM.nums.over || 0) / 10));
  const e = v.map(Math.exp), sum = e.reduce((a, b) => a + b), k = v.indexOf(Math.max(...v)), p = e[k] / sum;
  CAM.tongue.p = e.map(x => x / sum);
  // of sellers' photos it hadn't seen, none of 157 English cards came to .5 Japanese, and 259 of 272 Japanese ones did
  if (p > (k > 1 || (CAM.tongue.n < 2 && !asked) ? .7 : .55)) return [TONGUES[k], p];
  // not English, and no telling which: there are far more Japanese ones
  const [en, jp] = CAM.tongue.p;
  return (CAM.nums.over > 4 && en < .15) || (en < .12 && jp > .4 && (asked || CAM.tongue.n > 1)) ? ["Japanese", 1 - e[0] / sum] : null;
}
// the Japanese cards an English one could be, the likeliest first: [[card, how
// unlikely]...]. A picture often came out again a year or two later in a set of
// high rarities, so it's the one of the same sort that came out just before
// the English one; its number says it for certain (numbersIn)
const sortOf = c => {
  const r = c.r, n = c.name;
  if (c.set.jp) return /Special Art|Character Super/.test(r) ? "alt" : /Art Rare|Character Rare/.test(r) ? "art" : /Shiny/.test(r) ? "shiny" : /^(Hyper|Ultra|Mega Ultra) Rare$/.test(r) ? "gold" : r === "Super Rare" ? "full" : "";
  return /Special Illustration/.test(r) || /Alternate/.test(n) ? "alt" : /Illustration/.test(r) || /^(TG|GG)/.test(c.num) ? "art" : /Shiny/.test(r) ? "shiny"
    : /hyper|rainbow|secret/i.test(r + n) ? "gold" : /Full Art/.test(n) || (r === "Ultra Rare" && c.set.date >= "2023-03") ? "full" : "";
};
const monthOf = d => /^\d{4}-\d\d/.test(d) ? d.slice(0, 4) * 12 + +d.slice(5, 7) : 0;
function japaneseOf(c) {
  if (c.jpn) return c.jpn;
  const its = sortOf(c), at = monthOf(c.set.date);
  return c.jpn = [...new Set(D.same.get(c.i) || [])].map(i => D.cards[i]).map(j => {
    const sort = sortOf(j), both = [its, sort].sort().join(), when = monthOf(j.set.date), gap = at && when ? at - when : 12;
    return [j, (its === sort ? 0 : both === "alt,full" ? .4 : both === "full,gold" ? .5 : 1) + .8 * (gap >= 0 && gap <= 9 ? 0 : Math.min(1, (Math.abs(gap - 4.5) - 4.5) / 36))
      + (/\(/.test(j.name) ? .25 : 0) + (/-P$/i.test(j.num) ? .15 : 0)];
  }).sort((a, b) => a[1] - b[1]);
}
// hits: [[card id, how alike]...] -> the same with the Japanese cards instead
function inJapanese(hits) {
  const out = new Map(), top = hits[0]?.[1] || 0, put = (c, s) => out.set(c.id, Math.max(s, out.get(c.id) || 0));
  for (const [id, s] of hits) {
    const c = D.byId.get(id);
    if (!c || s < top - .12) continue;
    if (c.set.jp) { if (!c.set.ww) put(c, s); } else for (const [j, by] of japaneseOf(c)) put(j, s - .05 * by);
  }
  return [...out].sort((a, b) => b[1] - a[1]);
}
// how well each of these cards' numbers fits the one along the bottom: [[card id, how well]...]
// (not a sideways card's: it's somewhere else on those)
async function numbersIn(img, at, hits, sideways) {
  if (sideways) return [];
  const top = hits[0]?.[1] || 0, own = hits.filter(([, s]) => s > top - .12).map(([id]) => D.byId.get(id)).filter(c => c && !c.set.jp);
  const cards = [...inJapanese(hits).slice(0, 40).map(([id]) => D.byId.get(id)), ...own].filter(c => /^\d+\/\d+$/.test(c.num));
  if (new Set(cards.map(c => c.num)).size < 2) return [];
  const foot = cutOut(img, at, [-.03, .86, 1.03, 1.03], 900);
  return foot ? (await askWorker({foot, nums: cards.map(c => c.num)}, [foot.rgba.buffer])).fits.map((v, i) => [cards[i].id, v]) : [];
}
// A trainer kit's cards have the pictures of ordinary ones, and the number along
// the bottom says which it is: "18/30" or "7/160". -> what tellTwins() in scan.js
// says of old ones, or nothing when it can't be read (in tests with 215 sharp
// pictures and as many blurry ones: 200 were, 197 of them right)
const inKit = c => c.set.slug.includes("-trainer-kit-"), READS = -5;
async function kitNumber(img, at, hits, sideways) {
  const first = hits[0] && D.byId.get(hits[0][0]);
  if (!first || sideways) return [];
  const cards = hits.filter(([, s]) => s > hits[0][1] - .12).map(([id]) => D.byId.get(id))
    .filter(c => c && !c.set.jp && plainName(c) === plainName(first) && /^\d+\/\d+$/.test(c.num));
  if (!cards.some(inKit) || new Set(cards.map(c => c.num)).size < 2) return [];
  const foot = cutOut(img, at, [-.03, .86, 1.03, 1.03], 900);
  if (!foot) return [];
  const {fits} = await askWorker({foot, nums: cards.map(c => c.num)}, [foot.rgba.buffer]), most = Math.max(...fits), n = fits.indexOf(most);
  if (!(most > READS) || most === Math.min(...fits)) return [];
  // the lower id first, so it's the same pair whichever of the two it is
  return cards.map((c, i) => c.id < cards[n].id ? [c.id, cards[n].id, most - fits[i], 1] : [cards[n].id, c.id, fits[i] - most, 1]).filter(([a, b]) => a !== b);
}
// inJapanese(), with how well the numbers fit over how alike they are
function byNumber(hits) {
  const fit = id => CAM.nums.has(id) ? CAM.nums.get(id) : CAM.nums.size ? -4 : 0;
  return inJapanese(hits).map(([id, s]) => [id, s + .04 * fit(id)]).sort((a, b) => b[1] - a[1]);
}
function sawNumbers(got, asked) {
  if (asked) CAM.nums = new Map();
  if (got.length) CAM.nums.n = (CAM.nums.n || 0) + 1;
  const jp = got.filter(([id]) => D.byId.get(id).set.jp), most = Math.max(...jp.map(([, v]) => v));
  if (jp.length && jp.length < got.length) {
    const over = most - Math.max(...got.filter(x => !jp.includes(x)).map(([, v]) => v));
    CAM.nums.over = CAM.nums.over == null ? over : CAM.nums.over * .65 + over * .35;
  }
  for (const [id, v] of jp) { const by = Math.max(-8, v - most), was = CAM.nums.get(id); CAM.nums.set(id, was == null ? by : was * .65 + by * .35); }
}

/* ---- a graded card's label */
// It's above the card, so it's mostly outside of lookIn()'s box, and small:
// it's cut from the picture itself, as sharp as that is. at: the card's
// corners, in the picture's own pixels. -> what scan.js reads there: see
// readLabel(); null when there's no label
// A sideways card is turned in its slab, and at goes by the card itself.
async function labelIn(img, at, sideways) {
  if (sideways > 1) at = at.map((_, i) => at[(i + (sideways === 2 ? 1 : 3)) % 4]);
  const slab = cutOut(img, at, [-.35, -.72, 1.35, .06], 504);
  return slab && (await askWorker({slab}, [slab.rgba.buffer])).slab;
}
// what the looks so far come to: {co, g, cert}, g and cert empty when they
// can't be made out, or null when it isn't a slab. got: labelIn()'s answer,
// undefined when it wasn't looked for this time. of: the card's name
function sawLabel(got, asked, of) {
  if (asked) CAM.slab = null;
  if (got === null && CAM.slab && ++CAM.slab.miss > 2) CAM.slab = null;
  if (got) {
    const now = CAM.slab ||= {of, n: 0, miss: 0, co: new Map(), g: new Map(), cert: new Map()};
    now.n++; now.miss = 0;
    // each look moves it a third of the way
    const vote = (m, k, v) => { const by = asked ? 1 : .34; for (const [x, y] of m) m.set(x, y * (1 - by)); if (k) m.set(k, (m.get(k) || 0) + by * v); };
    vote(now.co, got.co, got.sure); vote(now.g, got.g && `${got.co}|${got.g}`, got.gs);
    if (got.cert) now.cert.set(got.cert, (now.cert.get(got.cert) || 0) + 1);
  }
  const now = CAM.slab, most = m => [...m].sort((a, b) => b[1] - a[1])[0] || ["", 0];
  if (!now) return null;
  const [co, sure] = most(now.co), [g, gs] = most(now.g), [cert, times] = most(now.cert);
  if (sure < .55 || now.n < (asked ? 1 : 2)) return null;
  const its = g.startsWith(co + "|") && gs > .5 ? g.slice(co.length + 1) : "";
  if (!its && !asked && now.n < 5) return null;
  // its number has to be read the same twice, and more than any other
  return {co, g: its, cert: times >= (asked ? 1 : 2) && ![...now.cert].some(([k, n]) => k !== cert && n * 2 > times) ? cert : ""};
}

/* ---- regular, reverse holo, a ball pattern or 1st Edition */
// scan.js says how much the card's foil is like each of these; the ones this
// card comes in are all that count. Some are a card of their own (the
// patterns), some a version of the same one (see FIN).
const PATTERNS = [[2, /master ball/i], [3, /pok[eé] ball pattern/i], [4, /^(pok[eé]|friend|love|quick|dusk) ball$|^team rocket$/i], [5, /energy symbol/i]];
// (a Japanese one's version is in its name)
const versionOf = c => c.set.jp ? (c.name.match(NOTES_RX) || []).join(" ").replace(/[()[\]]/g, "") : c.v;
const kinOf = c => D.bySet[c.set.i].filter(x => x.num === c.num && plainName(x) === plainName(c));
// one that's a card of its own for the pattern in its foil, and what that's called on its button
const BALL_RX = /(master|pok[eé]|friend|love|quick|dusk) ball( pattern| mirror|$)|energy symbol|^team rocket$/i;
const isBall = c => BALL_RX.test(versionOf(c));
const ballName = c => { const m = BALL_RX.exec(versionOf(c)); return !m[1] ? /energy/i.test(m[0]) ? "Energy" : "Team Rocket" : m[1].replace(/^./, x => x.toUpperCase()).replace(/^Poke/, "Poké") + " Ball"; };
// every version there is of a card, for the buttons on top of its page: {c, fin, name}
function versionsOf(c) {
  const own = c => c.fin ? c.fin.map(([k], i) => ({c, fin: i ? k : "", name: `${FIN[k][1]}${isStamped(c, i ? k : "") ? ", stamped" : ""}`})) : [{c, fin: "", name: "Regular"}];
  const kin = kinOf(c), balls = kin.filter(isBall);
  if (!balls.length) return own(c);
  const plain = isBall(c) ? kin.find(x => !versionOf(x)) || kin.find(x => !isBall(x)) : c;
  return [...(plain ? own(plain) : []), ...balls.sort((a, b) => /master/i.test(versionOf(a)) - /master/i.test(versionOf(b))).map(c => ({c, fin: "", name: ballName(c)}))];
}
const plainOf = c => c.set.jp ? kinOf(c).find(x => !versionOf(x)) || c : (c.v && D.bySet[c.set.i].find(x => x.num === c.num && !x.v && plainName(x) === plainName(c))) || c;
function finishesOf(c) {
  c = plainOf(c);
  if (c.set.jp) {
    if (c.set.ww || versionOf(c)) return null;
    const foil = [{n: 0, c, fin: ""}];
    for (const x of kinOf(c)) {
      const v = versionOf(x), n = /mirror|reverse/i.test(v) ? 1 : PATTERNS.find(([, rx]) => rx.test(v.replace(/ pattern$/i, "")) || rx.test(v))?.[0];
      if (n && !foil.some(o => o.n === n)) foil.push({n, c: x, fin: ""});
    }
    return foil.length > 1 ? {c, foil, first: null} : null;
  }
  if (c.v) return null;
  const has = k => c.fin?.some(([f]) => k.includes(f)) && c.fin.find(([f]) => k.includes(f))[0];
  const foil = [{n: 0, c, fin: ""}];
  if (has("R")) foil.push({n: 1, c, fin: "R"});
  for (const x of D.bySet[c.set.i]) if (x.v && x.num === c.num && plainName(x) === plainName(c)) {
    const n = PATTERNS.find(([, rx]) => rx.test(x.v))?.[0];
    if (n && !foil.some(o => o.n === n)) foil.push({n, c: x, fin: ""});
  }
  const first = has("1F") && has("UV") ? [has("UV"), has("1F")] : null;
  return foil.length > 1 || first ? {c, foil: foil.length > 1 ? foil : null, first} : null;
}
const asksFor = c => { const f = c && finishesOf(c); return f && {foil: !!f.foil, first: !!f.first, ball: [2, 3].every(n => f.foil?.some(o => o.n === n))}; };
// what the looks so far come to: {c, fin, not} once it's sure, {some} when it
// can't settle on one, else null. With
// sellers' photos of cards it hadn't seen, over .85 it was right 97% of the
// time for reverse holos, and 94% for Master Ball or Poke Ball
const FIN_SURE = .85;
function sawFinish(c, got, asked) {
  const f = c && finishesOf(c);
  if (!f) { CAM.fin = null; return null; }
  if (asked || !CAM.finBy.has(f.c.id)) CAM.finBy.set(f.c.id, {id: f.c.id, n: 0, foil: null, first: null, ball: null});
  CAM.fin = CAM.finBy.get(f.c.id);
  const now = CAM.fin;
  if (got && (got.foil || got.first != null)) {
    now.n++;
    const mix = (was, v) => was == null ? v : was * .75 + v * .25;
    if (got.foil) now.foil = got.foil.map((v, i) => mix(now.foil?.[i], v));
    // one that says the other counts for more: it may be another copy,
    // and it's looked at closer again
    if (now.first * got.first < 0) now.n = 3;
    if (got.first != null) now.first = now.first * got.first < 0 ? (now.first + got.first) / 2 : mix(now.first, got.first);
    if (got.ball != null) now.ball = mix(now.ball, got.ball);
  }
  if (now.n < (asked ? 1 : 3)) return null;
  if (f.first && now.first != null) {
    const p = 1 / (1 + Math.exp(-now.first));
    return p > FIN_SURE ? {c: f.c, fin: f.first[1]} : p < 1 - FIN_SURE ? {c: f.c, fin: f.first[0]} : null;
  }
  if (!f.foil || !now.foil) return null;
  const e = f.foil.map(o => Math.exp(now.foil[o.n])), sum = e.reduce((a, b) => a + b);
  // Master Ball or Poke Ball has a reader of its own
  const m = f.foil.findIndex(o => o.n === 2), p = f.foil.findIndex(o => o.n === 3);
  if (m >= 0 && p >= 0 && now.ball != null) { const both = e[m] + e[p], share = 1 / (1 + Math.exp(-now.ball)); e[m] = both * share; e[p] = both * (1 - share); }
  const k = e.indexOf(Math.max(...e));
  const its = f.foil[k], others = (...o) => f.foil.map(x => x.c.id).filter(id => !o.some(x => x.c.id === id));
  if (e[k] / sum > FIN_SURE) return {c: its.c, fin: its.fin, not: others(its)};
  // not sure which: the ones it could be, likeliest first
  const could = f.foil.map((o, i) => [o.c.id, e[i] / sum]).filter(([, v]) => v > .1).sort((a, b) => b[1] - a[1]).map(([id]) => id);
  return now.n > 4 || asked ? {some: [...new Set(could)]} : null;
}

/* ---- the camera */
// An iPhone asks for the camera again each time it's started, and forgets the
// OK whenever the address changes (WebKit bug 215884). So there it's only paused
// while the Scan page waits, and let go after a while. Anywhere else it's off:
// nobody wants to be on camera there, even if it means being asked again.
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const CAM_IDLE = 10 * 60e3;
const live = () => CAM.stream?.getVideoTracks()[0]?.readyState === "live";
function endCamera() {
  clearTimeout(CAM.idle);
  for (const t of CAM.stream?.getTracks() || []) t.stop();
  CAM.stream = null;
  if (CAM.video) CAM.video.srcObject = null;
}
function stopCamera() {
  CAM.run++;
  if (!CAM.stream) return;
  if (!IOS || CUR.kind !== "scan") return endCamera();
  CAM.video.pause();
  for (const t of CAM.stream.getTracks()) t.enabled = false;
  clearTimeout(CAM.idle);
  CAM.idle = setTimeout(endCamera, CAM_IDLE);
}
// is the video moving? (one that was paused or in the background may not be)
async function moving(video, ms) {
  const from = video.currentTime, end = Date.now() + ms;
  while (Date.now() < end) {
    if (video.videoWidth && video.currentTime !== from) return true;
    await new Promise(ok => setTimeout(ok, 60));
  }
  return false;
}
// one start at a time, so there's never more than one question
const openCamera = () => CAM.opening ||= openingCamera().finally(() => { CAM.opening = null; if (CUR.kind !== "scan" || CAM.still || document.hidden) stopCamera(); });
async function openingCamera() {
  clearTimeout(CAM.idle);
  const video = CAM.video ||= Object.assign(document.createElement("video"), {id: "video", muted: true, autoplay: true, playsInline: true});
  video.setAttribute("playsinline", "");
  if (!video.isConnected) $("#cam").prepend(video);
  if (live()) {
    for (const t of CAM.stream.getTracks()) t.enabled = true;
    video.play().catch(() => {});
    if (await moving(video, 2500)) return video;
  }
  endCamera();
  if (CUR.kind !== "scan") return video;             // left while it was waking up
  // as sharp as it goes: an old card's number is only a few dots high at 1920 wide
  const ask = (width, height) => navigator.mediaDevices.getUserMedia({audio: false, video: {facingMode: "environment", width: {ideal: width}, height: {ideal: height}}});
  CAM.stream = await ask(3840, 2160).catch(e => { if (e.name === "NotAllowedError") throw e; return ask(1920, 1080); });
  const track = CAM.stream.getVideoTracks()[0];
  if (track.getCapabilities?.().focusMode?.includes("continuous")) track.applyConstraints({advanced: [{focusMode: "continuous"}]}).catch(() => {});
  video.srcObject = CAM.stream;
  video.play().catch(() => {});
  await moving(video, 4000);
  return video;
}
// Zoomed in, the card fills the frame from farther away. Phones can't focus on
// one that's nearer than 15 to 25 cm, which is where 1x would have you hold it
const ZOOMS = [1, 2, 3];
let camZoom = ZOOMS.includes(store.get("camZoom", 2)) ? store.get("camZoom", 2) : 2;
function setZoom(z) {
  camZoom = z;
  store.set("camZoom", z);
  $("#cam").style.setProperty("--zoom", z);
  for (const b of document.querySelectorAll("[data-zoom]")) b.classList.toggle("on", +b.dataset.zoom === z);
}
// the box around the frame, half as big again, in the video's own pixels (the
// video's cropped to fill its place, and zoomed)
function framed(video, grow = 1.5) {
  const v = video.getBoundingClientRect(), f = $("#frame").getBoundingClientRect(), k = Math.max(v.width / video.videoWidth, v.height / video.videoHeight);
  const x = (f.left + f.width / 2 - v.left - v.width / 2) / k + video.videoWidth / 2, y = (f.top + f.height / 2 - v.top - v.height / 2) / k + video.videoHeight / 2;
  const w = f.width / k * grow, h = f.height / k * grow;
  return [x - w / 2, y - h / 2, w, h];
}

/* ---- the page */
function viewScan() {
  setTitle("Scan a card", "");
  setCond("NM");
  main.innerHTML = `<div class="scan"><div class="cam" id="cam"><div class="frame" id="frame"></div>
      <div class="camtools" id="camtools"><div class="zooms">${ZOOMS.map(z => `<button data-zoom="${z}">${z}×</button>`).join("")}</div>
        <button class="shutter" id="shutter" aria-label="Scan what's in the frame"></button></div>
      <div class="cammsg" id="cammsg"><div class="spin"></div><span>Getting the scanner ready…</span></div></div>
    <div class="found"><div class="hline"><b id="foundmsg">Hold it 10 inches away</b><div class="photobtns"><button class="btn" id="takephoto">Phone camera</button><button class="btn" id="usephoto">Photos</button></div></div>
      <div id="addas">${condPicks("data-as", CAM.cond)}</div>
      <div class="hits" id="hits"></div></div>
    <input type="file" id="take" accept="image/*" capture="environment" class="hidden"><input type="file" id="photo" accept="image/*" class="hidden"></div>`;
  setZoom(camZoom);
  CAM.score.clear();
  CAM.still = false; CAM.all = ""; CAM.again = null; CAM.fin = CAM.top = CAM.slab = CAM.view = null; CAM.past = []; CAM.finBy.clear(); CAM.told.clear(); CAM.signed.clear(); CAM.next = {name: "", n: 0, s: 0};
  $("#takephoto").onclick = () => $("#take").click();
  $("#usephoto").onclick = () => $("#photo").click();
  $("#take").onchange = $("#photo").onchange = e => { const f = e.target.files[0]; e.target.value = ""; if (f) scanPhoto(f); };
  $("#camtools").onclick = e => {
    const z = e.target.closest("[data-zoom]");
    if (z) setZoom(+z.dataset.zoom);
    else if (e.target.closest("#shutter")) snap();
  };
  $("#addas").onclick = e => {
    const b = e.target.closest("[data-as]");
    if (!b) return;
    setCond(b.dataset.as, CAM.view && !CAM.view.gone ? CAM.view.name : "");
    drawHits(true);
  };
  $("#hits").addEventListener("pointerdown", () => { CAM.hold = performance.now() + 900; });
  $("#hits").addEventListener("scroll", () => { CAM.hold = performance.now() + 900; }, {passive: true});
  $("#hits").onclick = e => {
    if (e.target.closest("[data-alike]")) { CAM.all = e.target.closest("[data-alike]").dataset.alike; CAM.hold = 0; CAM.now = true; CAM.again?.(); return; }
    const b = e.target.closest("[data-hit]");
    if (!b) return;
    const c = D.cards[+b.dataset.hit], {gr, fins, name} = CAM.view;
    if (e.target.closest(".own") && !(gr ? hasSlab(c, gr) : owned(c))) { CAM.condFor = name; CAM.condUsed = true; addCard(c, CAM.cond, fins.get(c.id), gr); }
    else openCard(c, fins.get(c.id), gr, gr ? null : CAM.cond);
  };
  startCamera();
}
function camMsg(html) { const m = $("#cammsg"); if (m) { m.innerHTML = html; m.classList.toggle("hidden", !html); } }
async function startCamera() {
  const run = ++CAM.run, here = () => run === CAM.run && CUR.kind === "scan";
  camMsg(`<div class="spin"></div><span>Getting the scanner ready…</span>`);
  if (!navigator.mediaDevices?.getUserMedia) return camMsg(`<span>This browser won't share its camera here. Use Phone camera below instead.</span>`);
  let video;
  try { [, video] = await Promise.all([scanner(), openCamera()]); }
  catch (e) {
    if (!here()) return;
    const cam = e instanceof DOMException && !CAM.stream;
    return camMsg(`<span>${!cam ? `Couldn't load the scanner: ${esc(e.message)}. Check your connection.` : e.name === "NotAllowedError" ? "Cardex needs your OK to use the camera. If you said no before, allow it in your phone's settings, or use Phone camera below." : "Couldn't start the camera. Use Phone camera below instead."}</span><button class="btn" data-cam>Try again</button>`);
  }
  if (!here()) return CUR.kind === "scan" || stopCamera();
  camMsg("");
  while (here()) {
    // one look that goes wrong mustn't be the last, nor the phone taking the camera
    // or the scanner away
    if (!live() && !document.hidden) return startCamera();
    if (video.videoWidth && !sheetCard && !document.hidden) try { await scanner(); if (here()) await oneLook(video, here); } catch (e) { console.error(e); }
    await new Promise(ok => setTimeout(ok, 120));
  }
}
async function oneLook(video, here) {
  const top = CAM.fin?.n > 6 && CAM.look % 3 ? null : CAM.top;        // it's slower, so less once it's known
  const box = framed(video), got = await lookIn(video, ...box, asksFor(top)).catch(() => null);
  if (!here() || !got) return;
  let slab, tongue = null, nums = [];
  // the first look at another card is only to see whether the next says so too: reading it can wait
  const it = got.hits[0]?.[1] > SURE && D.byId.get(got.hits[0][0]), other = it && CAM.view && !CAM.view.gone && plainName(it) !== CAM.view.name;
  if (got.at && got.hits[0]?.[1] > .6 && !(other && CAM.next.name !== plainName(it))) {
    const at = got.at.map(([u, v]) => [box[0] + u * box[2], box[1] + v * box[3]]), often = CAM.turn++ % 3 === 0;
    if (!other && (CAM.look % 2 || !CAM.slab || CAM.slab.n < 6)) slab = await labelIn(video, at, got.sideways).catch(() => undefined);
    // once these are known they're only looked at now and then: it may be another copy
    const known = other ? null : CAM.tongue, clear = known && (known.n > 5 || (known.n > 1 && Math.max(...known.p || [0]) > .97));
    if (here() && (!clear || often)) tongue = await tongueIn(video, at).catch(() => null);
    const says = tongue || known?.v;
    if (here() && says && says[0] < Math.log(.9) && (other || !(CAM.nums.n > 4) || often)) nums = await numbersIn(video, at, got.hits, got.sideways).catch(() => []);
    if (here() && !(says && says[0] < Math.log(.1))) got.told.push(...await kitNumber(video, at, got.hits, got.sideways).catch(() => []));
  }
  if (!here()) return;
  stampsFor(got.hits);
  sawCards(got.hits, false, got.told, top && {c: top, ...got.finish}, got.signed, slab, tongue, nums);
}
// each look moves the scores part of the way, so one bad one doesn't shuffle
// A World Championships deck's card is the ordinary one with a player's
// signature on it and a silver border. scan.js says how much it's like each
// signature it could be, and how yellow the border is. With sellers' photos it
// hadn't learned from, three looks each: 75 in 100 signed ones came out right (half
// the ones taken for ordinary had no signature to see), and about 1 in 100
// ordinary cards came out signed.
// -> {plain, ids: whose it could be, likeliest first} when it's signed,
// {not: [ordinary cards]} when it isn't, null when there's no telling
function whoseDeck(signed, asked) {
  for (const [plain, yellow, border, by] of signed) {
    const was = asked ? null : CAM.signed.get(plain), mix = (a, b) => a == null ? b : a * .65 + b * .35;
    CAM.signed.set(plain, {yellow, n: (was?.n || 0) + 1, border: mix(was?.border, border), by: new Map(by.map(([id, s]) => [id, mix(was?.by.get(id), s)]))});
  }
  let best = null;
  const not = [], top = Math.max(0, ...CAM.score.values());
  for (const [plain, w] of CAM.signed) {
    // what was read off a card that isn't there any more says nothing of this one
    if (![plain, ...w.by.keys()].some(id => CAM.score.get(id) > top - .2)) { CAM.signed.delete(plain); continue; }
    if (w.n < (asked ? 1 : 2) || !D.byId.has(plain)) continue;
    // a silver border on a card that's yellow otherwise says it by itself, nearly
    const silver = w.yellow ? Math.min(1, Math.max(0, (.28 - w.border) / .16)) : 0, need = w.yellow ? .36 - .14 * silver : .3;
    const by = [...w.by].filter(([id]) => D.byId.has(id)).sort((a, b) => b[1] - a[1]);
    if (!by.length) continue;
    const over = by[0][1] - need;
    if (over > 0 && over > (best?.over ?? 0)) best = {plain, over, ids: by.filter(([, s]) => s > by[0][1] - .05).map(([id]) => id).slice(0, 4)};
    if (over < -.08 && silver < .5) not.push(plain);
  }
  return best || (not.length ? {not} : null);
}
function signedOnes(who, seen, hidden) {
  const hide = id => { if (!seen.has(id)) return; if (!hidden.includes(id)) hidden.push(id); if (!CAM.all) seen.delete(id); };
  const inDeck = c => c.ntl && c.of >= 0 && c.set.slug === "world-championship-decks";
  if (who.not) {
    for (const id of [...seen.keys()]) { const c = D.byId.get(id); if (inDeck(c) && who.not.includes(D.cards[c.of].id)) hide(id); }
    return;
  }
  const top = Math.max(0, ...seen.values()), name = plainName(D.byId.get(who.plain));
  for (const id of [...seen.keys()]) if (!who.ids.includes(id) && plainName(D.byId.get(id)) === name) hide(id);
  who.ids.forEach((id, n) => { seen.set(id, top + .03 - n * .002); const k = hidden.indexOf(id); if (k >= 0) hidden.splice(k, 1); });
}
// the matches, and what isn't a card doesn't settle on one. In tests with real
// photos nearly everything over .66 is right. asked: show the best there are
const SURE = .66, TOLD = 2, STRONG = .75;      // STRONG: past that hardly any are wrong
function sawCards(hits, asked, told = [], finish = null, signed = [], slab, tongue = null, nums = []) {
  const now = new Map(hits);
  if (asked) CAM.score.clear();
  if (asked || !hits.length) { CAM.tongue = null; CAM.nums = new Map(); CAM.told.clear(); CAM.finBy.clear(); CAM.signed.clear(); CAM.top = CAM.slab = null; }
  const forget = () => { CAM.tongue = null; CAM.nums = new Map(); CAM.finBy.clear(); CAM.told.clear(); CAM.signed.clear(); };
  const here = hits[0] && D.byId.get(hits[0][0]), name0 = here ? plainName(here) : "", was = CAM.next;
  let another = false;
  if (!asked) {
    const sees = here && hits[0][1] > SURE ? name0 : "";
    CAM.next = {name: sees, n: sees && sees === was.name ? was.n + 1 : 1, s: Math.max(hits[0]?.[1] || 0, sees === was.name ? was.s : 0)};
    // Another card's there when two looks in a row say so, or three that are less
    // sure, and the one on the page is nowhere near: then all that's known of that
    // one goes, instead of wearing off
    const its = CAM.view && Math.max(0, ...hits.filter(([id]) => D.byId.has(id) && plainName(D.byId.get(id)) === CAM.view.name).map(([, v]) => v));
    another = !!sees && !!CAM.view && CAM.view.name !== sees && CAM.next.n >= (CAM.next.s > STRONG ? 2 : 3) && its < hits[0][1] - .08;
    if (another) { forget(); CAM.score.clear(); CAM.top = CAM.slab = null; }
  }
  // it's been taken away when two looks in a row see something else: the next may
  // be another copy, so its stamp and foil are read again
  if (!asked && CAM.view) {
    CAM.away = name0 && name0 === CAM.view.name ? 0 : CAM.away + 1;
    if (CAM.away === 2) { if (!another) forget(); CAM.view.old = 10; if (CAM.condUsed) { setCond("NM"); drawHits(); } }
  }
  // which of two that look the same: it takes a few looks that agree, or one that's sure
  for (const [a, b, v, twin] of told) {
    // what's different is only the stamp in one's picture, which says nothing about the card
    if (!twin && UNSTAMP.has(a) !== UNSTAMP.has(b)) continue;
    const k = `${a}-${b}`, was = CAM.told.get(k), to = Math.max(-5, Math.min(5, v));
    CAM.told.set(k, [a, b, asked ? to : was ? was[2] * .7 + to * .3 : to * .6, twin]);
  }
  for (const [id, s] of CAM.score) { const v = s * .6 + (now.get(id) || .4) * .4; if (v < .5) CAM.score.delete(id); else CAM.score.set(id, v); }
  for (const [id, s] of now) if (!CAM.score.has(id)) CAM.score.set(id, asked || another ? s : s * .85);
  // what the numbers say of old cards with the same picture: [card, how surely it's
  // that and not the next best]. A reprint goes with the card it's a reprint of
  const twins = new Map();
  for (const [a, b, v, twin] of CAM.told.values()) if (twin) for (const [id, by] of [[a, -v], [b, v]]) twins.set(id, Math.min(by, twins.get(id) ?? 9));
  const parent = c => c?.of >= 0 && twins.has(D.cards[c.of]?.id) ? D.cards[c.of].id : 0;
  // of cards that look the same, the plain one before its variants and reprints, and a trainer kit's
  const order = ([id, s]) => { const c = D.byId.get(id); return s - (c.v ? .006 : 0) - (parent(c) ? .03 : c.of >= 0 ? .006 : 0) - (c.ntl || inKit(c) ? .01 : 0); };
  const seen = new Map([...CAM.score].filter(([id]) => D.byId.has(id))), out = new Map();
  for (const [a, b, v] of CAM.told.values()) if (Math.abs(v) > TOLD) out.set(v > 0 ? a : b, v > 0 ? b : a);
  for (const [lost, won] of out) if (seen.has(lost) && !seen.has(won) && !out.has(won) && D.byId.has(won)) seen.set(won, seen.get(lost));
  for (const [id, by] of twins) if (by > -1 && D.byId.has(id)) {
    // the picture can be all glare, and then the right one isn't even among those that
    // look like it: it's there too when the number says so, or can't tell
    const kin = plainName(D.byId.get(id)), s = Math.max(0, ...[...seen].filter(([k]) => (twins.has(k) || parent(D.byId.get(k))) && plainName(D.byId.get(k)) === kin).map(([, s]) => s));
    if (s) seen.set(id, Math.max(seen.get(id) || 0, by > .3 ? s : s - .02));
  }
  for (const id of [...seen.keys()]) { const p = parent(D.byId.get(id)); if (p && out.has(p)) out.set(id, out.get(p)); }
  // only when the one it lost to is there itself
  const hidden = [...out].filter(([lost, won]) => seen.has(lost) && seen.has(won) && !out.has(won)).map(([lost]) => lost);
  const first = [...seen].sort((a, b) => b[1] - a[1])[0], name = first && plainName(D.byId.get(first[0]));
  if (!CAM.all) for (const id of hidden) seen.delete(id);
  const who = whoseDeck(signed, asked);
  if (who) signedOnes(who, seen, hidden);
  const list = () => {
    const all = [...seen].sort((a, b) => order(b) - order(a)).slice(0, 8);
    // old ones with the same picture: the likelier first, even when it isn't sure
    for (const [a, b, v, twin] of CAM.told.values()) if (twin && Math.abs(v) > .3) {
      const i = all.findIndex(([id]) => id === (v > 0 ? a : b)), k = all.findIndex(([id]) => id === (v > 0 ? b : a));
      if (i >= 0 && k > i) [all[i], all[k]] = [[all[k][0], all[i][1]], [all[i][0], all[k][1]]];
    }
    return all;
  };
  let best = list();
  // then its foil: what it isn't goes with the look-alikes
  const it = best[0] && D.byId.get(best[0][0]), base = it && plainOf(it);
  const saw = !it || who?.ids ? null : sawFinish(it, finish && plainOf(finish.c) === base ? finish : null, asked), is = saw?.c ? saw : null;
  CAM.top = best[0]?.[1] > SURE || asked ? it : null;
  if (is) {
    const s = best[0][1];
    seen.set(is.c.id, s + .02);
    for (const id of is.not || []) if (seen.has(id) || D.byId.get(id).v) {
      if (!hidden.includes(id)) hidden.push(id);
      if (!CAM.score.has(id)) CAM.score.set(id, s * .99);
      if (CAM.all) seen.set(id, Math.max(seen.get(id) || 0, s - .001)); else seen.delete(id);
    }
    best = list();
  } else if (saw?.some.length > 1) {
    const s = best[0][1];
    saw.some.forEach((id, n) => seen.set(id, s + .05 - n * .01));
    best = list();
  }
  // (a few come both holo and not, with a reverse holo too: which of those isn't checked)
  const both = c => ["N", "H"].every(k => c.fin.some(([f]) => f === k));
  const finHere = c => is && c === is.c && c.fin ? is.fin || (both(c) ? "" : c.fin[0][0]) : "";
  const top = best[0]?.[1] || 0, sure = top > SURE, show = sure || (asked && top > .4);
  // another card, or none: the last one's label doesn't count any more
  const of = show && it ? plainName(it) : "";
  if (CAM.slab && CAM.slab.of !== of) CAM.slab = null;
  const gr = of ? sawLabel(slab, asked, of) : null;
  // nothing that's clearly not it. Only 1 in 20 times did another Pokemon come within .12
  // (none at all once its number's been read)
  const read = [...CAM.told.values()].some(([a, b, v, twin]) => twin && Math.abs(v) > TOLD && (v > 0 ? b : a) === best[0]?.[0]);
  if (sure) best = best.filter(([id, v]) => plainName(D.byId.get(id)) === name ? v >= top - .2 : !read && v >= top - (top > .8 ? .05 : .12));
  sawNumbers(nums, asked);
  const said = sawTongue(tongue, asked), lang = said?.[0] || "English";
  if (show && lang === "Japanese") {
    // the ones with its text, in the order they're likely, and its number over that
    const all = byNumber([...seen].sort((a, b) => b[1] - a[1]));
    if (all.length) {
      // and its foil, if it comes in a pattern too
      const jp = D.byId.get(all[0][0]), its = sawFinish(jp, finish && plainOf(finish.c) === plainOf(jp) ? finish : null, asked);
      const is = its?.c ? [its.c.id] : its?.some || [], not = its ? finishesOf(jp).foil.map(o => o.c.id).filter(id => !is.includes(id)) : [];
      CAM.top = jp;
      if (is.length) { const s = all[0][1]; all.splice(0, all.length, ...is.map((id, n) => [id, s + .05 - n * .01]), ...all.filter(([id]) => !is.includes(id) && (CAM.all || !not.includes(id)))); }
      return steady({name, sure, gr, lang, said: true, more: CAM.all ? 0 : not.length, fins: new Map(), cards: all.filter(([, s]) => s > all[0][1] - .15).slice(0, 8).map(([id]) => ({id, f: ""}))}, asked, another);
    }
  }
  // can't tell the language: the English one, with the Japanese one after it, or before
  // it when it's hardly English
  const un = !said && CAM.tongue && CAM.tongue.p[0] < .15;
  const maybe = show && !said && CAM.tongue && (asked || CAM.tongue.n > (un ? 1 : 3)) && CAM.tongue.p[1] > .2
    ? byNumber([...seen].sort((a, b) => b[1] - a[1])).slice(0, 1).map(([id]) => ({id, f: ""})) : [];
  steady(!show ? null : {name, sure, gr, lang, said: !!said, more: CAM.all ? 0 : hidden.filter(id => CAM.score.get(id) > top - .2).length,
    fins: new Map(is && is.c.fin ? [[is.c.id, is.fin]] : []), cards: [...(un ? maybe : []), ...best.map(([id]) => ({id, f: finHere(D.byId.get(id))})).filter(b => !un || !maybe.some(m => m.id === b.id)),
      ...maybe.filter(m => !un && !best.some(([id]) => id === m.id))]}, asked, another);
}
// What's on the page follows the looks, but not every one: when it can't settle
// on a card they go back and forth, and a card that moves can't be tapped. So
// the first one stays till another's been first a few looks in a row, others
// that keep coming up are added after it, and it all stays when the card's gone,
// till the next one.
// another: the looks are clear it's another card, so that one's there right away.
const PAST = 8;
function steady(v, asked, another) {
  const was = CAM.view, past = CAM.past, now = CAM.now || asked || another;
  const key = x => x.cards[0].id + x.cards[0].f, has = (x, id) => x.cards.some(c => c.id === id);
  if (asked || another) past.length = 0;
  past.push(v);
  if (past.length > PAST) past.shift();
  const run = (f, of = past) => { let n = 0; while (n < of.length && f(of[of.length - 1 - n])) n++; return n; };
  if (v) v.best = Math.max(CAM.next.name === v.name || asked ? CAM.next.s : 0, was?.name === v.name ? was.best : 0);
  if (!v) {
    if (asked) { CAM.view = null; drawHits(); }
    // one that never was more than a guess doesn't stay
    else if (was && !was.gone && was.best < STRONG && run(p => !p) >= 4) { CAM.view = null; drawHits(); }
    else if (was && !was.gone && run(p => !p) >= PAST) was.gone = true;
    return say(asked);
  }
  if (performance.now() < CAM.hold && !asked) return;
  // what isn't a card looks a little like some card, and like another the next look:
  // a guess is only shown once three in a row were the same
  if (!now && (!was || (was.gone && was.name !== v.name)) && v.best < STRONG && !(CAM.next.name === v.name && CAM.next.n >= 3)) return say();
  CAM.now = false;
  if (was?.name === v.name) was.best = v.best;
  // it was there before its language could be read, and now that's known
  const reads = was?.name === v.name && !was.said && v.said;
  if (reads && was.lang === v.lang) was.said = true;
  // which version it is stays too once it's known, or till another copy's had time
  // to be read (old: how many more looks that is)
  if (was && v.cards[0].f) was.old = null;
  if (was && (was.old == null || was.old-- > 0) && v.cards[0].id === was.cards[0].id && !v.cards[0].f && was.cards[0].f) { v.cards[0].f = was.cards[0].f; if (was.fins.has(v.cards[0].id)) v.fins = was.fins; }
  if (!was || was.gone || now || key(v) !== key(was)) {
    // one that's still in the running keeps its place longer than one that's gone
    // (and a look that can't tell doesn't start it over)
    const need = !was || now ? 1 : has(v, was.cards[0].id) ? 5 : 3, told = past.filter(p => p);
    if (run(p => key(p) === key(v), told) >= need || (was && was.lang !== v.lang && (reads || run(p => p.lang === v.lang, told) >= 3))) {
      const next = !was || was.gone || asked || was.name !== v.name;
      if (was && was.name !== v.name) CAM.all = "";
      // another card: its condition is its own
      if (next) { if (CAM.condFor && (CAM.condFor !== v.name || CAM.condUsed)) setCond("NM"); else CAM.condFor = CAM.cond === "NM" ? "" : v.name; }
      CAM.view = v;
      $("#hits").scrollLeft = 0;
      drawHits(true);
      return say();
    }
  }
  const times = id => past.filter(p => p && has(p, id)).length;
  const kept = was.cards.filter((c, n) => !n || run(p => !has(p, c.id), past.filter(p => p)) < 4), more = v.cards.filter(c => !has(was, c.id) && times(c.id) >= 4);
  const cards = [...kept, ...more].slice(0, 8), same = key(v) === key(was), label = g => g ? `${g.co} ${g.g}` : "";
  const other = same && run(p => p && key(p) === key(was) && label(p.gr) === label(v.gr)) >= 2;
  const changed = cards.length !== was.cards.length || more.length || (same && v.more !== was.more && run(p => p && p.more === v.more) >= 3) || (other && label(was.gr) !== label(v.gr));
  if (other) was.gr = v.gr;                  // and its number, once that's read
  if (!changed) return;
  was.cards = cards;
  if (same) was.more = v.more;
  drawHits(true);
  say();
}
function say(asked) {
  const v = CAM.view, on = !!v && !v.gone;
  $("#frame").classList.toggle("on", on && v.sure);
  $("#foundmsg").textContent = !v ? (asked ? "Couldn't find a card in that one" : "Hold it 10 inches away") : v.gone ? "Last one scanned" : !v.sure ? "Not sure. Best guesses:"
    : v.lang !== "English" && !D.byId.get(v.cards[0].id).set.jp ? `Looks ${v.lang}. Only the English one's here`
    : (v.cards.length > 1 ? "Looks like one of these" : "Found it") + (v.gr ? v.gr.g ? `: ${gradeName(v.gr)}` : `, graded by ${v.gr.co}` : "");
}
// fetch: get what they sell for in the condition picked, then draw them again
function drawHits(fetch) {
  const box = $("#hits"), v = CAM.view;
  if (!box) return;
  $("#addas").classList.toggle("off", !!v?.gr);      // a slab's grade says it
  const all = !v ? [] : v.cards.map(({id, f}) => { const c = D.byId.get(id); return tile(c, c.v || (f ? FIN[f][1] : c.set.name), f, v.gr, CAM.cond).replace("data-i=", "data-hit=").replace(/<\/button>$/, `<div class="ask"></div></button>`); });
  if (v?.more) all.push(`<button class="alike" data-alike="${esc(v.name)}">Not it? Show ${v.more} look-alike${v.more > 1 ? "s" : ""}</button>`);
  // the ones that are the same stay as they are, so their pictures don't blink
  const old = new Map([...box.children].map(el => [el.made, el]));
  const next = all.map(html => { let el = old.get(html); if (!el) { const t = document.createElement("template"); t.innerHTML = html; el = t.content.firstElementChild; el.made = html; } return el; });
  if (next.length !== box.children.length || next.some((el, n) => el !== box.children[n])) box.replaceChildren(...next);
  // the lowest listing, put in afterwards for the same reason
  if (v && !v.gr) for (const el of box.querySelectorAll("[data-hit]")) {
    const c = D.cards[+el.dataset.hit], x = c.k === 3 ? null : askOf(c, CAM.cond, v.cards.find(x => x.id === c.id)?.f), said = x ? `<span>Listed</span><b>${money(x.p)}</b>` : "";
    if (el.asks !== said) el.lastElementChild.innerHTML = el.asks = said;
  }
  const need = fetch && v && !v.gr ? v.cards.map(x => D.byId.get(x.id)).filter(c => !c.x && !COND.of.has(c.id)) : [];
  for (const c of need) condFor(c, SCANNING).then(m => { if (m && CAM.view?.cards.some(x => x.id === c.id)) drawHits(); });
}
const again = `<button class="btn" data-cam>Scan another</button>`;
// the shutter: keep what's in the frame now and give the best guesses for it
async function snap() {
  const video = CAM.video;
  if (!video?.videoWidth || !$("#cammsg").classList.contains("hidden")) return;
  const [x, y, w, h] = framed(video), all = document.createElement("canvas"), cv = document.createElement("canvas"), k = Math.min(1, 900 / h);
  cv.width = Math.round(w * k); cv.height = Math.round(h * k);
  const l = Math.max(0, x), t = Math.max(0, y), r = Math.min(video.videoWidth, x + w), b = Math.min(video.videoHeight, y + h);
  cv.getContext("2d").drawImage(video, l, t, r - l, b - t, (l - x) * k, (t - y) * k, (r - l) * k, (b - t) * k);
  all.width = video.videoWidth; all.height = video.videoHeight;
  all.getContext("2d").drawImage(video, 0, 0);
  await scanPicture(cv, cv, [1, .8, 1.25], all, x, y, k);
}
async function scanPhoto(file) {
  CAM.still = true;
  camMsg(`<div class="spin"></div><span>Looking…</span>`);
  CAM.run++;
  const url = URL.createObjectURL(file), img = new Image();
  img.src = url;
  try { await img.decode(); }
  catch { return camMsg(`<span>That photo wouldn't open.</span>${again}`); }
  const cv = document.createElement("canvas"), k = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight));
  cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
  cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
  await scanPicture(cv, img, [1.5, 1.2, 1, .8, .62], img, 0, 0, k);
  URL.revokeObjectURL(url);
}
// a still picture: the card's somewhere near the middle, any size, so it's
// looked at from closer and farther. full: the picture cv was made from, at k
// its size and from (x0, y0) on
async function scanPicture(cv, shown, sizes, full, x0, y0, k) {
  CAM.still = true;
  stopCamera();
  const run = CAM.run, here = () => run === CAM.run && CUR.kind === "scan";
  let told = [], signed = [], finish = null, most = 0, at = null, slab = null, closest = null, sideways = 0;
  try {
    camMsg(`<div class="spin"></div><span>Looking…</span>`);
    await scanner();
    CAM.all = "";
    const all = new Map(), side = Math.min(cv.width, cv.height * LOOK[0] / LOOK[1]);
    for (const s of sizes) {
      const w = side * s, h = w * LOOK[1] / LOOK[0];
      const look = ask => lookIn(cv, (cv.width - w) / 2, (cv.height - h) / 2, w, h, ask, {img: full, x: x0, y: y0, k});
      let got = await look();
      const need = here() && (got.hits[0]?.[1] || 0) > most && stampsFor(got.hits);
      if (need) await Promise.race([need, new Promise(ok => setTimeout(ok, PATIENCE + 1e3))]);    // not for long, when the signal's weak
      const first = got.hits[0]?.[1] > most ? D.byId.get(got.hits[0][0]) : null, ask = asksFor(first);
      if (need || ask) got = await look(ask);
      for (const [id, v] of got.hits) all.set(id, Math.max(v, all.get(id) || 0));
      if (got.hits[0]?.[1] > most) { closest = look; most = got.hits[0][1]; told = got.told; signed = got.signed; sideways = got.sideways; finish = ask && {c: first, ...got.finish}; at = got.at?.map(([u, v]) => [x0 + ((cv.width - w) / 2 + u * w) / k, y0 + ((cv.height - h) / 2 + v * h) / k]); }      // from where it's seen best
      if (!here()) return;
    }
    let tongue = null, nums = [];
    if (at && most > .5) {
      slab = await labelIn(full, at, sideways).catch(() => null);
      tongue = await tongueIn(full, at).catch(() => null);
      if (tongue && tongue[0] < Math.log(.9)) {
        const its = [...all].sort((a, b) => b[1] - a[1]);
        nums = await numbersIn(full, at, its, sideways).catch(() => []);
        sawNumbers(nums, true);
        const c = sawTongue(tongue, true)?.[0] === "Japanese" && D.byId.get(byNumber(its)[0]?.[0]), ask = asksFor(c);
        if (ask && here()) finish = {c, ...(await closest(ask).catch(() => null))?.finish};
      }
      if (here() && !(tongue && tongue[0] < Math.log(.1))) told.push(...await kitNumber(full, at, [...all].sort((a, b) => b[1] - a[1]), sideways).catch(() => []));
    }
    if (!here()) return;
    camMsg(again);
    $("#cammsg").prepend(shown);
    CAM.again = () => sawCards([...all].sort((a, b) => b[1] - a[1]).slice(0, 40), true, told, finish, signed, slab, tongue, nums);
    CAM.again();
  } catch (e) { if (here()) camMsg(`<span>Couldn't look at that one: ${esc(e.message)}.</span>${again}`); }
}
document.addEventListener("click", e => { if (e.target.closest("[data-cam]")) { CAM.still = false; CAM.all = ""; CAM.again = CAM.view = null; CAM.past = []; CAM.score.clear(); CAM.next = {name: "", n: 0, s: 0}; sawCards([]); drawHits(); startCamera(); } });
document.addEventListener("visibilitychange", () => {
  if (CUR.kind !== "scan" || CAM.still) return;         // a picture's being looked at: the camera waits
  if (document.hidden) stopCamera(); else startCamera();
});

/* ================================================================ close-up */
const sheet = $("#sheet");
let sheetCard = null, sheetCond = "NM", sheetFin = "", sheetGr = null;
let wishOpen = false;                        // its watchlists are showing
// what's folded away on it stays the way you left it, on every card
const foldBox = (id, title, inside) => `<details class="fold" data-fold="${id}" ${store.get("folds", {})[id] ? "open" : ""}><summary>${title}</summary>${inside}</details>`;
sheet.addEventListener("toggle", e => { const id = e.target.dataset?.fold; if (id && e.target.isConnected) store.set("folds", {...store.get("folds", {}), [id]: e.target.open}); }, true);

// fin: the version to show it as, gr: the grade on its label, and cond: the condition
// picked there, from the Scan page
// fin: the version, "" for the usual one, null when none was asked for
let openFin = null, openGr = null, openCond = null;
const verHere = c => CUR.ver?.(c) || (CUR.kind === "wish" ? "" : null);
// then it's the one you looked at last, or have, or have on a watchlist
function startFin(c) {
  if (!c.fin) return "";
  const last = store.get("vers", {})[c.id], have = [...new Set((owned(c)?.copies || []).map(x => finOf(c, x.fin)))];
  if (last != null) return finOf(c, last);
  return have.length === 1 ? have[0] : have.length ? "" : finOf(c, COL.data.wishes.flatMap(l => l.cards).find(x => x.key === c.key)?.fin);
}
function pickFin(c, fin) {
  sheetFin = finOf(c, fin);
  const {[c.id]: _, ...rest} = store.get("vers", {}), old = Object.entries(rest).map(([k, v]) => [k, v]);
  store.set("vers", Object.fromEntries([...old.slice(-400), [c.id, sheetFin]]));
  $("#ownbox").innerHTML = ownBox(c);
  drawPicked(c);
}
function openCard(c, fin = null, gr = null, cond = null) {
  openFin = fin; openGr = gr; openCond = cond;
  sheetPushed = true;
  location.hash = `${CUR.path}?c=${c.id}`;
}
function closeCard() {
  if (sheetPushed) history.back();
  else location.replace("#" + CUR.path);
}
function stepCard(d) {
  const i = CUR.shown.indexOf(sheetCard), next = CUR.shown[i + d];
  if (i < 0 || !next) return;
  openFin = verHere(next);
  location.replace(`#${CUR.path}?c=${next.id}`);
}
function syncSheet(id) {
  const c = id && D.byId.get(+id);
  if (!c) {
    if (!sheet.classList.contains("hidden")) { sheet.classList.add("hidden"); document.body.classList.remove("locked"); }
    sheetCard = null;
    return;
  }
  if (sheetCard === c) return;
  // the one your copies are in, if they're all the same
  const had = [...new Set((owned(c)?.copies || []).map(x => x.gr ? "NM" : x.cond))];
  wishOpen = false;
  sheetCard = c; sheetCond = openCond && openCond !== "NM" ? openCond : had.length === 1 ? had[0] : "NM"; openCond = null; sheetFin = openFin == null ? startFin(c) : finOf(c, openFin); sheetGr = openGr; openFin = null; openGr = null;
  sheet.classList.remove("hidden");
  document.body.classList.add("locked");
  drawSheet(c);
  sheet.scrollTop = 0;
}
// what it's called on eBay, with the version picked: (a,b) there is either one
let sheetWords = "";
const ebayUrl = c => `https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent([sheetWords, sheetFin === "R" ? stampOn(c, "R") ? "(reverse,stamped)" : "reverse" : /[1F]/.test(sheetFin) ? "1st edition" : ""].filter(Boolean).join(" "))}&LH_Sold=1&LH_Complete=1`;
// what's for sale there now, which shows photos without signing in
const ebayLive = c => ebayUrl(c).replace("&LH_Sold=1&LH_Complete=1", "");
// PriceCharting's page of this version. Its address follows from the card's name in
// the stamped sets (checked on their own pages); for the rest it's a search there
function pcUrl(c) {
  const v = sheetFin || c.fin?.[0][0], kind = v === "R" ? "reverse holo" : /[1F]/.test(v) ? "1st edition" : "", num = String(c.num).split("/")[0].replace(/^0+(?=\d)/, "");
  const name = c.name.replace(/\(([^)]*)\)|\[([^\]]*)\]/g, "").replace(/\s+/g, " ").trim();
  if (STAMPED[c.set.slug] && !c.v && c.name === name && /^[a-z -]+$/i.test(name) && /^\d+$/.test(num) && v !== "1" && v !== "F")
    return `https://www.pricecharting.com/game/pokemon-${c.set.slug.slice(3)}/${slugify([name, kind, num].join(" "))}`;
  return `https://www.pricecharting.com/search-products?type=prices&q=${encodeURIComponent([c.x ? c.x.l[0].toLowerCase() : c.set.jp ? "japanese" : "", fold(name), kind, num || c.set.name].filter(Boolean).join(" ")).replace(/%20/g, "+")}`;
}
const artistOf = c => D.raw.more?.a[(D.raw.more.ac[c.i] || 0) - 1] || "";
function drawSheet(c) {
  const i = CUR.shown.indexOf(c), n = CUR.shown.length;
  const s = c.set;
  const base = c.of >= 0 ? D.cards[c.of] : null;
  const mons = c.dex.map(x => D.mons.get(x)).filter(Boolean);
  const plain = c.name.replace(/\(([^)]*)\)|\[([^\]]*)\]/g, "").replace(/\s+/g, " ").trim();
  sheetWords = c.x ? `Pokemon ${c.x.l[0]} ${plain} ${String(c.num).split("/")[0].replace(" ", "")} ${/Promos/.test(s.name) ? "promo" : s.name.replace(/^XY.*/, "XY")}` : s.jp ? `Pokemon Japanese ${plain} ${c.num || s.name}` : `${plain} ${String(c.num).split("/")[0]} ${s.name}`;
  sheet.innerHTML = `<header class="bar">
      <button class="icon" id="sx" aria-label="Close">${ICON.prev}</button>
      <div class="ttl"><b>${esc(c.name)}</b><span id="sheetset">${sheetLine(c)}</span></div>
      ${i >= 0 ? `<button class="icon" id="sp" aria-label="Previous card" ${i > 0 ? "" : "disabled style='opacity:.3'"}>${ICON.prev}</button>
      <span class="step">${(i + 1).toLocaleString()} / ${n.toLocaleString()}</span>
      <button class="icon" id="sn" aria-label="Next card" ${i < n - 1 ? "" : "disabled style='opacity:.3'"}>${ICON.next}</button>` : ""}
    </header>
    <div id="vers">${verTabs(c)}</div>
    <div class="body">
      <div><div class="big" id="big" ${holoOn() ? `role="button" tabindex="0" aria-label="See it full screen"` : ""}><img src="${esc(pic(c))}" alt=""><img class="hi" src="${esc(pic(c, true))}" alt="${esc(c.name)}" onload="this.classList.add('ready')"><span id="stamp">${stampOn(c, sheetFin)}</span></div>
      <div class="note mid" id="drawn">${drawnNote(c)}</div></div>
      <div class="info">
        <h2>${esc(c.name)}</h2>
        <div class="sub" id="sheetsub">${subLine(c)}</div>
        ${artistOf(c) ? `<button class="artist" data-say="art by ${esc(artistOf(c))}">Art by <u>${esc(artistOf(c))}</u></button>` : ""}
        <a class="setl" href="#/set/${esc(s.slug)}">${s.logo ? `<img src="${esc(s.logo)}" alt="">` : ""}<span>${esc(s.name)} · ${esc(day(c.date))}</span></a>
        ${base ? `<div class="note">Reprint of <a href="#/set/${esc(base.set.slug)}?c=${base.id}" style="text-decoration:underline">${esc(base.name)} ${esc(base.num)}</a> from ${esc(base.set.name)}</div>` : ""}
        ${c.ntl ? `<div class="note">Not tournament legal</div>` : ""}
        ${c.x ? `<div class="note">Only printed in ${esc(new Intl.ListFormat("en").format(c.x.l))}</div>` : s.jp ? `<div class="note">${c.only ? "Japanese. Never printed in English" : "Japanese"}</div>` : ""}
        <div id="price">${priceTop(c)}</div>
        <div id="prices">${priceBox(c)}</div>
        <div class="graph" id="cardgraph"></div>
        <div class="acts"><div id="ownbox">${ownBox(c)}</div><div id="wishbox">${wishBox(c)}</div></div>
        <div id="pics">${picsBox(c)}</div>
        <div id="conds"><div class="note">Loading sales and prices by condition…</div></div>
        <div id="photos">${photosBox(c)}</div>
        <div class="folds">
          ${foldBox("hist", "Sales history", `<div id="sales"></div><div id="ebaysales">${ebayBox(c)}</div>`)}
          ${foldBox("about", "About this price", `<div id="about"></div>`)}
        </div>
        ${mons.length ? `<div class="monrow">${mons.map(m => `<a class="mon" href="#/mon/${m.n}"><img src="${sprite(m.n)}" alt="">${esc(m.name)}<span>${m.count}</span></a>`).join("")}</div>` : ""}
        ${D.pictured.has(c.i) ? `<div class="note">Also in the picture</div><div class="monrow tight">${D.pictured.get(c.i).map(x => [D.mons.get(x.n), x.note]).filter(([m]) => m).map(([m, note]) =>
          `<a class="mon" href="#/mon/${m.n}/cameos"><img src="${sprite(m.n)}" alt="">${esc(m.name)}${note ? `<span>${esc(note)}</span>` : ""}</a>`).join("")}</div>` : ""}
        <div class="links shops">
          <a class="btn" id="pc" href="${esc(pcUrl(c))}" target="_blank" rel="noopener">PriceCharting ↗</a>
          <a class="btn" id="ebay" href="${esc(ebayUrl(c))}" target="_blank" rel="noopener">eBay sold ↗</a>
          ${!c.x ? `<a class="btn" id="tcg" href="${esc(tcgUrl(c))}" target="_blank" rel="noopener">TCGplayer ↗</a>`
            : c.x.shop === "Cardmarket" && c.x.url ? `<a class="btn" href="${esc(c.x.url)}" target="_blank" rel="noopener">Cardmarket ↗</a>` : ""}
        </div>
      </div>
    </div>`;
  drawCardGraph(c);
  condFor(c).then(p => { if (sheetCard === c) showConds(c, p); });
  loadSlabs(slabsOf(c));
  loadPhotos(c);
  loadEbay(c);
}
// The versions of a card, on top of the page and there as it scrolls: everything
// below is about the one picked
const verName = (c, fin = sheetFin) => c.fin ? FIN[finOf(c, fin) || c.fin[0][0]][1] : "";
const isStamped = (c, fin = sheetFin) => !!STAMPED[c.set.slug] && verName(c, fin) === "Reverse holo";
const verTabs = c => {
  const all = versionsOf(c);
  return all.length < 2 ? "" : `<div class="vtabs ${all.length > 3 ? "many" : ""}" role="group" aria-label="Version">${all.map(x => {
    const {p, est} = condPrice(x.c, "NM", undefined, x.fin), on = x.c === c && sheetFin === x.fin;
    return `<button class="${on ? "on" : ""}" aria-pressed="${on}" data-fin="${x.fin}" data-of="${x.c.id}"><b>${x.name}</b><span>${est && p != null ? "~" : ""}${money(p)}</span></button>`;
  }).join("")}</div>`;
};
const sheetLine = c => esc([c.set.name, c.fin?.length > 1 ? verName(c) : ""].filter(Boolean).join(" · "));
const subLine = c => [c.num, c.r || "No rarity", c.v, c.fin?.length > 1 ? verName(c) + (isStamped(c) ? ", stamped" : "") : ""].filter(Boolean).map(esc).join(" · ");
// the big price, for the condition picked
// what it's worth, in big: the graph goes right under it, and priceBox() after that
function priceTop(c) {
  const {p, est} = condPrice(c, sheetCond, undefined, sheetFin), name = CONDS.find(([k]) => k === sheetCond)[1];
  if (p == null && sheetFin) return `<div class="price"><b>—</b><span class="muted">no sales of the ${FIN[sheetFin][1]} yet</span></div>`;
  if (p == null) return `<div class="price"><b>—</b><span class="muted">${c.x ? "no price found for it yet" : "no sales or listings on TCGplayer"}</span></div>`;
  const why = sheetFin ? (est ? "estimated" : "") : c.k === 4 && sheetCond === "NM" ? `${c.x.shop}, ${day(c.x.at)}` : sheetCond === "NM" || c.k === 3 || c.k === 5 ? KIND[c.k] : est ? "estimated" : "";
  return `<div class="price"><b>${est ? "~" : ""}${money(p)}</b><span class="muted">${why || "TCGplayer market price"}${c.k === 3 && !sheetFin ? "" : `, ${name}`}</span></div>`;
}
function priceBox(c) {
  const {p} = condPrice(c, sheetCond, undefined, sheetFin);
  return `${ebayLine(c)}${p == null ? sheetFin ? "" : myPriceBox(c) : `${condPicks("data-cond", sheetCond)}${c.k === 5 ? myPriceBox(c) : ""}`}`;
}
function drawPrice(c) {
  $("#price").innerHTML = priceTop(c);
  $("#prices").innerHTML = priceBox(c);
}
// the cheapest copy for sale of the version and condition picked: {p, ship, n: how
// many there are, when that's known, near: it's for Lightly Played or better}
function askOf(c, cond = sheetCond, fin = sheetFin) {
  const d = COND.of.get(c.id), kind = kindOf(c, fin), l = d?.l?.[kind]?.[cond];
  if (l) return {p: l[0], ship: l[1], n: l[2]};
  const a = d?.a?.[Object.keys(FIN).find(k => FIN[k][0] === kind)];
  return a?.[0] && /NM|LP/.test(cond) && !(d.l && noneFor(d, cond)) ? {p: a[0], near: true} : null;
}
const myPriceBox = c => `<label class="paid myprice"><span>Your own price for it</span><span class="field">$<input id="myprice" inputmode="decimal" placeholder="0.00" value="${COL.data.prices[c.key]?.toFixed(2) || ""}"></span></label>`;
function showConds(c, p) {
  drawSales(c, p);
  $("#pics").innerHTML = picsBox(c);
  $("#photos").innerHTML = photosBox(c);
  if ($("#tcg")) $("#tcg").href = tcgUrl(c);
  $("#conds").innerHTML = condTable(c, p);
  if (document.activeElement?.id !== "myprice") drawPrice(c);
  if (owned(c) && !document.activeElement?.matches("#ownbox *")) $("#ownbox").innerHTML = ownBox(c);
}
// the page there, for the version and condition picked: without them its prices
// are for every kind of copy together
function tcgUrl(c, cond = sheetCond) {
  const kind = sheetKind(c), q = new URLSearchParams({Language: c.set.jp ? "Japanese" : "English"});
  if (kind) { q.set("Printing", kind); q.set("Condition", CONDS.find(([k]) => k === cond)[1]); }
  return `https://www.tcgplayer.com/product/${c.id}?${q}`;
}
const kindOf = (c, fin) => finOf(c, fin) ? FIN[fin][0] : mainPrinting(c, CV.get(c.id)) || (c.fin ? FIN[c.fin[0][0]][0] : null);
const sheetKind = c => kindOf(c, sheetFin);
// what's changed by picking another version or condition
const drawnNote = c => c.own ? "" : c.like ? "There's no picture of this one. This is another print of it, so the art may be different."
  : c.pic ? `There's no picture of this one. This is the ${c.set.jp && !c.pic.set.jp ? "English" : "regular"} one.` : stampOff(c, sheetFin) ? "The picture was of a 1st Edition, so Cardex took the stamp off." : stampOn(c, sheetFin) ? `There's no official picture of the stamped one, so Cardex drew the stamp on.${LIVE.get(c.id)?.length ? ` <button class="link" data-photos>See real ones ↓</button>` : ""}` : "";
function drawPicked(c) {
  $("#stamp").innerHTML = stampOn(c, sheetFin);
  $("#drawn").innerHTML = drawnNote(c);
  drawPrice(c);
  $("#wishbox").innerHTML = wishBox(c);
  $("#vers").innerHTML = verTabs(c);
  $("#sheetset").innerHTML = sheetLine(c);
  $("#sheetsub").innerHTML = subLine(c);
  $("#pics").innerHTML = picsBox(c);
  $("#photos").innerHTML = photosBox(c);
  $("#ebaysales").innerHTML = ebayBox(c);
  if (COND.of.has(c.id)) { drawSales(c, COND.of.get(c.id)); $("#conds").innerHTML = condTable(c, COND.of.get(c.id)); }
  drawCardGraph(c);
  if ($("#tcg")) $("#tcg").href = tcgUrl(c);
  $("#ebay").href = ebayUrl(c);
  $("#pc").href = pcUrl(c);
  loadPhotos(c);
  loadEbay(c);
}
async function drawCardGraph(c) {
  const el = $("#cardgraph"), fin = sheetFin, past = await pastValue([{c, fin}]);
  if (sheetCard !== c || sheetFin !== fin || el !== $("#cardgraph")) return;
  drawGraph(el, "Market price, Near Mint", past && !past.flat ? past.pts : []);
}
// the day a table has room for: the year only when it isn't the past one
const dayShort = d => Date.now() - Date.parse(d) < 330 * 864e5 ? new Date(d + "T12:00:00").toLocaleDateString("en-US", {month: "short", day: "numeric"}) : day(d);
const kindName = k => Object.values(FIN).find(([n]) => n === k)?.[1] || k;
const weekOf = (p, ago) => new Date(Date.parse(p.w + "T12:00:00") - ago * 7 * 864e5).toISOString().slice(0, 10);
const span = (a, b) => a === b ? money(a) : `${money(a)}–${money(b)}`;
// what sold, when and for how much, and what's for sale: for the version and
// condition picked (catalog.py's CONDITION PRICES says what's in p)
function drawSales(c, p) {
  $("#sales").innerHTML = p?.s ? soldBox(c, p, sheetKind(c)) : "";
  $("#about").innerHTML = aboutBox(c, p);
}
function aboutBox(c, p) {
  if (!p?.s) return "";                      // not looked up yet
  const kind = sheetKind(c), name = CONDS.find(([k]) => k === sheetCond)[1], r = p.v?.[kind]?.[sheetCond];
  // (the latest sales can be a day or two ahead of the year's figures)
  const mine = exactly(p, kind).filter(x => x[2] === sheetCond), month = new Date(Date.parse(p.at) - 30 * 864e5).toISOString().slice(0, 10);
  const many = l => l.reduce((t, x) => t + x[5], 0), sold30 = Math.max(r?.[1] || 0, many(mine.filter(x => x[0] >= month)));
  const stat = (k, v, s) => `<div class="stat"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></div>`;
  const out = [], year = Math.max(r?.[2] || 0, sold30);
  out.push(stat("Sold in 30 days", sold30.toLocaleString(), `${name}, on TCGplayer`));
  if (r?.length > 3) out.push(stat("Low and high, 1 year", span(Math.min(r[6], ...mine.map(x => x[3])), Math.max(r[7], ...mine.map(x => x[3]))), "What copies sold for"));
  const l = p.l?.[kind]?.[sheetCond], letter = Object.keys(FIN).find(k => FIN[k][0] === kind), a = p.a?.[letter];
  // (it's for every condition, so it can be under the only one there is in this one)
  if (a?.[1] && !(l && l[0] > a[1])) out.push(stat("Middle asking price", money(a[1]), "Half are listed for less"));
  if (p.n && !(c.fin?.length > 1)) out.push(stat("For sale now", p.n.toLocaleString(), "In every condition"));
  const price = r?.[0], notes = [], shown = condPrice(c, sheetCond, undefined, sheetFin).p;
  const made = madeBox(p, kind, name, shown);
  if (price != null && year < 6 && !made) notes.push(year ? `Only ${year} ${name} ${year === 1 ? "copy" : "copies"} sold in the past year, so the market price is a rough guess.`
    : `No ${name} copies sold in the past year, so the market price is from older sales.`);
  notes.push("TCGplayer's prices only count sales on TCGplayer. PriceCharting's come from eBay sales.");
  return `<div class="stats inpage">${out.join("")}</div>${notes.map(n => `<div class="note">${n}</div>`).join("")}${made}`;
}
// where the market price comes from: the sales it's the average of (catalog.py's
// CONDITION PRICES, "m"). Nothing for a card looked up before those were kept
function madeBox(p, kind, name, shown) {
  const m = p.m?.[kind]?.[sheetCond], price = p.v?.[kind]?.[sheetCond]?.[0];
  if (!m || price == null) return "";
  const [used, copies, weeks] = m, counted = weeks.slice(0, used), sold = `${name} ${copies === 1 ? "copy" : "copies"} sold there in the last six months`;
  // the sum itself, when it's short and every price is known
  const sum = copies > 1 && copies < 5 && counted.every(w => w.length === 3) ? counted.flatMap(([, n, x]) => Array(n).fill(money(x))) : null;
  const why = used ? (copies === 1 ? `It's what the only ${sold} went for.` : `It's the average of the ${copies} ${sold}${sum ? `: (${sum.join(" + ")}) ÷ ${copies} = ${money(price)}` : ""}.`)
      + (copies < 4 ? " With so few sales, one more can move it a lot." : "")
    : !copies ? `No ${name} copies sold there in the last six months, so it's left over from older sales.`
    : copies > 15 ? `TCGplayer goes by recent sales, and there were ${copies.toLocaleString()} ${sold}.`
    : `TCGplayer goes by recent sales, but the ${copies} ${sold} ${copies === 1 ? "isn't" : "don't average out to"} exactly this price.`;
  const old = shown && Math.abs(shown / price - 1) > .01 ? ` This was the price on ${esc(day(p.at))}.` : "";
  const rows = weeks.map(([ago, n, a, b = a], i) => `<tr class="${used && i >= used ? "past" : ""}"><td>${esc(day(weekOf(p, ago)))}</td><td>${n.toLocaleString()}</td><td><b>${span(a, b)}</b></td>${used ? `<td>${i < used ? "✓" : "too old"}</td>` : ""}</tr>`).join("");
  return `<h3 class="sech">Where ${money(price)} comes from</h3><div class="note why">${why}${old} What sellers are asking doesn't count.</div>
    <table class="conds weeks"><thead><tr><th>Week of</th><th>Sold</th><th>${name}</th>${used ? "<th>Counted</th>" : ""}</tr></thead><tbody>${rows}</tbody></table>${used ? `<div class="note">TCGplayer only says it goes by recent sales. Cardex worked out which ones add up to it.</div>` : ""}`;
}
// whether none in the condition picked among what the runs looked at means there are none
// (they see a card's 50 cheapest listings, its Near Mint ones, and all of the versions in lk)
const noneFor = (p, cond = sheetCond) => p.n <= 50 || cond === "NM" || !!p.lk?.includes(sheetKind(sheetCard));
/* ---- the sales of one version, and photos of them */
// the last few of them that TCGplayer gives the day of, and any sold with photos
function exactly(p, kind) {
  const last = p.x?.[kind] || p.s.filter(x => x[1] === kind), ids = new Set(last.map(x => x[6]).filter(Boolean));
  return [...last, ...(p.ph || []).filter(x => x[1] === kind && !ids.has(x[6]))].sort((a, b) => b[0].localeCompare(a[0]));
}
// and the ones from before that, which it only gives the week of. Newest first:
// {d: day, or the week's first, week, code, a, b: least and most, ship, n, ph, slab}
function soldOf(p, kind) {
  const exact = exactly(p, kind), out = exact.map(([d, , code, a, ship, n, id]) => {
    const ph = id && p.ph?.find(x => x[6] === id);
    return {d, code, a, b: a, ship, n, ph: ph?.[9].length ? ph : null, slab: ph ? slabIn(ph) : ""};
  });
  for (const [code, r] of Object.entries(p.v?.[kind] || {})) {
    const weeks = p.m?.[kind]?.[code]?.[2] || (r.length > 3 ? [[r[3], 0, r[4], r[5]]] : []), starts = weeks.map(w => weekOf(p, w[0]));
    const days = new Map(starts.map(d => [d, 0]));
    // which of those weeks the exact ones are in (a day off, by the clock there)
    for (const x of exact) if (x[2] === code) {
      const inside = (d, by) => { const n = (Date.parse(x[0]) - Date.parse(d)) / 864e5; return n >= -by && n <= 6 + by; };
      const d = starts.find(s => inside(s, 0)) || starts.find(s => inside(s, 1));
      if (d) days.set(d, days.get(d) + x[5]);
    }
    weeks.forEach(([, n, a, b = a], i) => { const left = n ? n - days.get(starts[i]) : days.get(starts[i]) ? 0 : 1; if (left > 0) out.push({d: starts[i], week: true, code, a, b, n: left}); });
  }
  return out.sort((x, y) => y.d.localeCompare(x.d));
}
function ago(d) {
  const n = Math.max(0, Math.round((new Date().setHours(12, 0, 0, 0) - new Date(d + "T12:00:00")) / 864e5));
  return n < 1 ? "today" : n < 2 ? "yesterday" : n < 60 ? `${n} days ago` : `${Math.round(n / 30.4)} months ago`;
}
function soldBox(c, p, kind) {
  const all = soldOf(p, kind), many = c.fin?.length > 1, SHOWN = 10;
  if (!all.length) return "";
  const row = x => `<tr class="${x.code === sheetCond ? "on" : ""}"><td>${x.week ? "Week of " : ""}${esc(day(x.d))}<span class="s">${ago(x.d)}</span></td><td>${x.code}${x.n > 1 ? ` × ${x.n}` : ""}${x.slab ? `<span class="s">${esc(x.slab)}</span>` : ""}</td><td><b>${span(x.a, x.b)}</b>${x.ship ? `<span class="s">+ ${money(x.ship)} shipping</span>` : ""}</td>
    <td>${x.ph ? `<button class="shot" data-shots="${esc(x.ph[6])}" aria-label="Photos of this one"><img src="${shot(x.ph[9][0], 120)}" alt="" loading="lazy"></button>` : ""}</td></tr>`;
  const head = `<thead><tr><th>Sold</th><th>Condition</th><th>Price</th><th></th></tr></thead>`;
  return `<h3 class="sech">Sold on TCGplayer${many ? `, ${esc(kindName(kind).toLowerCase())}` : ""}</h3>
    <table class="conds sold">${head}<tbody>${all.slice(0, SHOWN).map(row).join("")}</tbody></table>
    ${all.length > SHOWN ? `<details class="older"><summary>${all.length - SHOWN} older</summary><table class="conds sold"><tbody>${all.slice(SHOWN).map(row).join("")}</tbody></table></details>` : ""}
    <div class="note">On TCGplayer as of ${esc(day(p.at))}, every condition.${p.ph && !soldShots(c).length ? ` None of ${many ? `the ${esc(kindName(kind).toLowerCase())} ones` : "these"} sold with photos lately.` : ""}${all.some(x => x.week) ? " It only gives the week for older ones." : ""}</div>`;
}
// TCGplayer's sellers' photos, this many dots high (pics.js)
const shot = Sold.url;
// the grade, when the seller says it's a slab: those are sold as Near Mint too
const slabIn = x => /\b(PSA|CGC|BGS|SGC|TAG|ACE)\s*(?:grade\s*)?(10|[1-9](?:\.5)?)\b/i.exec(`${x[7]} ${x[8]}`)?.slice(1).join(" ").toUpperCase() || (/\bgraded?\s*(10|[1-9](?:\.5)?)\b/i.exec(`${x[7]} ${x[8]}`) ? "Graded" : "");
/* ---- what's for sale: the version picked, whatever its condition */
// eBay's, for the stamped reverse holos (ebay_photos.py in PokeSniper)
const LIVE = new Map(), LIVES = new Map();   // card id -> [[item, price, shipping, title, [photos], auction, condition]...], set -> its file
const ebayShot = (k, size) => `https://i.ebayimg.com/images/g/${encodeURIComponent(k)}/s-l${size}.jpg`;
async function loadPhotos(c) {
  if (!isStamped(c) || LIVE.has(c.id)) return;
  const d = await setFile(LIVES, "ebay", c.set.slug);
  if (!d) return;
  LIVE.set(c.id, d.c?.[c.id] || []); LIVE.at = {...LIVE.at, [c.set.slug]: d.at};
  if (sheetCard !== c) return;
  $("#photos").innerHTML = photosBox(c); $("#drawn").innerHTML = drawnNote(c);
}
// {code: its condition, "MP/HP" when the seller said both, p, ship, title, site, href, auction, thumb,
// photos}: eBay's, TCGplayer's with photos, and its cheapest in each condition (catalog.py's
// "o" and "l"). The condition picked first, then by price
function offersOf(c) {
  const d = COND.of.get(c.id) || {}, kind = sheetKind(c), out = [];
  if (isStamped(c)) for (const [item, p, ship, title, ph, auction, code = ""] of LIVE.get(c.id) || [])
    out.push({code, p, ship, title, site: "eBay", href: `https://www.ebay.com/itm/${encodeURIComponent(item)}`, auction, thumb: ebayShot(ph[0], 300), photos: ph.map(k => ebayShot(k, 1600))});
  // a reverse holo put up as the regular one, going by its title, is with the reverse holos
  const reverse = x => /\brev(erse)?\b/i.test(x[4]), R = FIN.R[0], has = c.fin?.some(([k]) => k === "R");
  const own = !d.o ? [] : !has ? d.o[kind] || [] : kind === R ? [...(d.o[R] || []), ...Object.entries(d.o).filter(([k]) => k !== R).flatMap(([, l]) => l.filter(reverse))] : (d.o[kind] || []).filter(x => !reverse(x));
  for (const [p, ship, code, id, title, ph] of own)
    out.push({code, p, ship, title, site: "TCGplayer", href: `https://www.tcgplayer.com/product/listing/${encodeURIComponent(id)}`, thumb: shot(ph[0], 300), photos: ph.map(k => shot(k, 1000))});
  for (const [code, [p, ship, n]] of Object.entries(d.l?.[kind] || {}))
    if (!own.some(x => x[0] === p && x[1] === ship && x[2] === code))
      out.push({code, p, ship, title: n === 1 ? "TCGplayer's only one in this condition" : n ? `Cheapest of TCGplayer's ${n} in this condition` : "TCGplayer's cheapest in this condition", site: "TCGplayer", href: tcgUrl(c, code), photos: []});
  const mine = x => x.code.split("/").includes(sheetCond);
  return out.sort((a, b) => mine(b) - mine(a) || !!a.auction - !!b.auction || a.p + (a.ship || 0) - b.p - (b.ship || 0));
}
const codeName = code => { const l = code.split("/").filter(Boolean).map(k => CONDS.find(([x]) => x === k)?.[1] || k); return l.length > 1 ? `Seller says ${l.join(" and ")}` : l[0] || "Condition not given"; };
const shipText = x => x.ship ? `+ ${money(x.ship)} shipping` : x.ship === 0 ? "free shipping" : "";
let OFFERS = [];
function offerRow(x, i) {
  const on = x.code.split("/").includes(sheetCond);
  return `<div class="offer">${x.photos.length ? `<button class="pic" data-offer="${i}" aria-label="Photos of this one"><img src="${x.thumb}" alt="" loading="lazy">${x.photos.length > 1 ? `<i>${x.photos.length}</i>` : ""}</button>` : `<span class="pic none">No photo</span>`}
    <a href="${esc(x.href)}" target="_blank" rel="noopener"><span class="cnd"><b class="${on ? "on" : ""}">${esc(x.code || "?")}</b>${esc(codeName(x.code))}</span>
      <span class="cost"><b>${money(x.p)}</b> ${x.auction ? "auction, so far" : shipText(x)}</span><span class="what">${esc(x.title)}</span><span class="site">${x.site} ↗</span></a></div>`;
}
// the ones of the version picked that sold with photos. A reverse holo put up as the
// regular one, going by its title, is with the reverse holos
function soldShots(c, kind = sheetKind(c)) {
  const R = FIN.R[0], has = c.fin?.some(([k]) => k === "R");
  return (COND.of.get(c.id)?.ph || []).filter(x => x[9].length && (has && /\brev(erse)?\b/i.test(x[7]) ? R : x[1]) === kind);
}
// {condition: the last one sold in it}, as soldOf() has them. Slabs are sold as Near
// Mint whatever their grade, so they don't count, and one that's of another version
// going by its title is with those
function lastOfEach(c, p, kind) {
  const shots = soldShots(c, kind), ids = new Set(shots.map(x => x[6])), out = {};
  const all = [...soldOf(p, kind).filter(x => !x.slab && !(x.ph && !ids.has(x.ph[6]))), ...shots.filter(x => !slabIn(x)).map(x => ({d: x[0], code: x[2], a: x[3], b: x[3], ship: x[4]}))];
  for (const x of all) if (!out[x.code] || x.d > out[x.code].d) out[x.code] = x;
  return out;
}
// the last one sold with photos in each condition, best first
function picsBox(c) {
  const sold = soldShots(c).filter(x => !slabIn(x)).sort((a, b) => b[0].localeCompare(a[0]));
  if (!sold.length) return "";
  return `<h3 class="sech">Last sold with photos${c.fin?.length > 1 ? `, ${esc(verName(c).toLowerCase())}` : ""}</h3><div class="shots">${CONDS.map(([code]) => soldTile(code, sold.find(x => x[2] === code))).join("")}</div>`;
}
function soldTile(code, x) {
  return x ? `<button data-shots="${esc(x[6])}" aria-label="${condName(code)}, ${money(x[3])}, ${esc(day(x[0]))}: see photos"><img src="${shot(x[9][0], 300)}" alt="" loading="lazy"><b>${code}</b><span class="p">${money(x[3])}</span><span>${esc(day(x[0]))}</span></button>`
    : `<div><span class="none">No pic</span><b>${code}</b></div>`;
}
function photosBox(c) {
  const p = COND.of.get(c.id), kind = sheetKind(c), SHOWN = 3;
  const what = verName(c) && c.fin.length > 1 ? `, ${esc(verName(c).toLowerCase())}` : "", name = CONDS.find(([k]) => k === sheetCond)[1];
  OFFERS = offersOf(c);
  const rows = OFFERS.map(offerRow), here = Math.min(SHOWN, OFFERS.filter(x => x.code.split("/").includes(sheetCond)).length), ebay = OFFERS.some(x => x.site === "eBay"), tcg = OFFERS.some(x => x.site === "TCGplayer");
  const more = `More on <a href="${esc(ebayLive(c))}" target="_blank" rel="noopener">eBay ↗</a>${c.x ? "" : ` or <a href="${esc(tcgUrl(c))}" target="_blank" rel="noopener">TCGplayer ↗</a>`}`;
  const as = [ebay ? `eBay as of ${esc(priceAt(LIVE.at[c.set.slug]))}` : "", tcg ? `TCGplayer as of ${esc(day(p.at))}` : ""].filter(Boolean).join(", ");
  const paid = p?.s ? soldOf(p, kind).filter(x => x.code === sheetCond && !x.slab).map(x => x.b) : [], top = p?.v?.[kind]?.[sheetCond]?.[7], most = top && Math.max(top, ...paid), least = OFFERS.filter(x => x.code === sheetCond && !x.auction)[0];
  const dear = most && least?.p > most ? ` Nobody paid that much for a ${name} one on TCGplayer in the past year: the most was ${money(most)}.` : "";
  const shown = rows.length ? `<h3 class="sech">For sale now${what}</h3>${here ? dear && `<div class="note why">${dear.trim()}</div>` : `<div class="note why">No ${name} ones here.</div>`}
    ${here ? `<div class="offers">${rows.slice(0, here).join("")}</div>` : ""}${rows.length > here ? `<details class="older"><summary>${rows.length - here} more, any condition</summary><div class="offers">${rows.slice(here).join("")}</div></details>` : ""}
    <div class="note">${as}. ${more}.</div>` : "";
  return shown || (p || c.x ? `<div class="note">No listings of this one here yet. ${more}.</div>` : "");
}
function openOffer(x) {
  if (x) openViewer("Photos of one for sale", x.photos, `<b>${money(x.p)}</b> ${x.auction ? "auction, so far" : shipText(x)} · <b>${esc(codeName(x.code))}</b><div>${esc(x.title)}</div>
    <a href="${esc(x.href)}" target="_blank" rel="noopener">See it on ${x.site} ↗</a>`);
}
function openViewer(label, photos, text) {
  $("#viewer")?.remove();
  const el = document.createElement("div");
  el.className = "viewer"; el.id = "viewer"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", label);
  el.innerHTML = `<button class="icon" id="vx" aria-label="Close photos">${ICON.x}</button><div class="strip">${photos.map((src, i) => `<img src="${src}" alt="Photo ${i + 1} of ${photos.length}">`).join("")}</div>
    <div class="cap">${text}${photos.length > 1 ? `<span class="muted"> Swipe for ${photos.length - 1} more</span>` : ""}</div>`;
  sheet.append(el);
  $("#vx").focus();
}
// the card full screen, with the foil of the version picked
function openHolo(c) {
  const fin = sheetFin, type = (D.raw.kind?.k[D.raw.kind.c[c.i]] || ""), late = new Promise(ok => setTimeout(ok, 1500));
  $("#viewer")?.remove();
  const el = document.createElement("div"), tilt = store.get("holo", true) === true;
  if (tilt) tiltAsk();
  el.className = "viewer tilt"; el.id = "viewer"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", c.name);
  el.innerHTML = `<button class="icon" id="vx" aria-label="Close">${ICON.x}</button><div class="holo up"><img src="${esc($("#big .hi.ready")?.src || pic(c))}" alt="${esc(c.name)}">${stampOn(c, fin)}</div>`;
  sheet.append(el);
  $("#vx").focus();
  // which version it is comes with its prices, so those first, but not for long
  Holo.open(el, pic(c, true), pic(c), Promise.race([condFor(c).catch(() => {}), late]).then(() => Holo.foilOf(c, kindOf(c, fin), type, c.of >= 0 ? D.cards[c.of] : c)), tilt);
}
function openShots(id) {
  const x = COND.of.get(sheetCard.id)?.ph?.find(x => x[6] === id);
  if (!x) return;
  const slab = slabIn(x);
  openViewer("Photos of a sold one", x[9].map(k => shot(k, 1000)), `<b>${money(x[3])}</b>${x[4] ? ` + ${money(x[4])} shipping` : ""} · sold as ${CONDS.find(([k]) => k === x[2])[1]}${slab ? ` · ${esc(slab)}` : ""} · ${esc(day(x[0]))}<div>${esc(x[7])}</div>${x[8] && x[8] !== x[7] ? `<div class="muted">${esc(x[8])}</div>` : ""}
    <a href="https://www.tcgplayer.com/product/listing/${encodeURIComponent(x[6])}" target="_blank" rel="noopener">See it on TCGplayer ↗</a>`);
}
/* ---- what it sold for on eBay */
// TCGplayer only knows its own sales, and eBay gives apps none of its own. PokeInvest
// keeps them, by version, for the same free key slab prices take: one or two of the
// month's lookups a card, kept a week on this phone. By itself only for cards over
// EBAY_FROM or yours, and once you've stayed on one: the rest when you tap.
// EB.got: slabKey -> {at, pi: its id there, no: why there's none, s: [[day, price, grade or "", title, address, where]...]}
const EB = {got: store.get("ebaySold", {}), busy: null, off: ""}, EBAY_FROM = 20;
async function findEbay(c, fin) {
  const key = slabKey(c, fin), v = finOf(c, fin) || c.fin?.[0][0], at = new Date().toISOString(), many = c.fin?.length > 1;
  const ask = id => askPI(`sales/${encodeURIComponent(id)}?days=365&limit=200`);
  let pi = EB.got[key]?.pi || SL.got[key]?.pi, d = pi ? await ask(pi) : null;
  if (!d && !(many && /[R1F]/.test(v))) {        // TCGplayer's number is the regular one's there
    d = await ask(c.id);
    if (!d || String(d.tcgplayer_id) !== String(c.id)) return {at, no: "card"};
    if (many && !isVersion(d.name, v)) d = null;
  }
  if (!d) {
    const a = await askSlab(c.id);
    if (!a || String(a.tcgplayer_id) !== String(c.id)) return {at, no: "card"};
    pi = isVersion(a.name, v) ? a.pokeinvest_id : (a.other_printings || []).find(o => isVersion(o.name, v))?.pokeinvest_id;
    d = pi && await ask(pi);
    if (!d) return {at, no: "version"};
  }
  const rows = (d.sales || []).filter(x => x.price_usd > 0 && x.date && x.platform !== "TCGplayer" && x.outlier !== true).sort((a, b) => b.date.localeCompare(a.date))
    .map(x => [x.date, x.price_usd, x.grader ? `${x.grader} ${x.grade || ""}`.trim() : "", String(x.title || "").slice(0, 90), /^https:\/\//.test(x.url || "") ? x.url : "", x.platform || ""]);
  return {at, pi: d.pokeinvest_id, s: [...rows.filter(x => !x[2]).slice(0, 40), ...rows.filter(x => x[2]).slice(0, 20)]};
}
async function loadEbay(c, asked) {
  const fin = sheetFin, key = slabKey(c, fin), here = () => sheetCard === c && sheetFin === fin, had = EB.got[key];
  if (c.x || slabsOff() || (had && Date.now() - Date.parse(had.at) < 7 * 864e5)) return;
  if (!asked) {
    const p = condPrice(c, "NM", undefined, fin).p;
    if (!had && !(p >= EBAY_FROM) && !owned(c)) return;
    await new Promise(ok => setTimeout(ok, 1200));
    if (!here()) return;
  }
  if (EB.busy) { if (EB.busy !== key) await EB.job; if (!here() || EB.busy) return; }
  EB.busy = key;
  const draw = () => { if (sheetCard !== c) return; $("#ebaysales").innerHTML = ebayBox(c); if (document.activeElement?.id !== "myprice") drawPrice(c); };
  draw();
  await (EB.job = (async () => {
    try {
      EB.got[key] = await findEbay(c, fin);
      const all = Object.entries(EB.got).sort(([, a], [, b]) => b.at.localeCompare(a.at));
      store.set("ebaySold", EB.got = Object.fromEntries(all.slice(0, 80)));      // the last ones looked at
    } catch (e) { slabError(e.text || "Couldn't reach PokeInvest for eBay's sales. Are you online?", e.hours || .1); }
    EB.busy = null;
  })());
  draw();
}
// {p, n, days}: the middle of what ungraded ones went for, in the last 90 days, or
// the last year when fewer than three did
function ebayMiddle(c) {
  const raw = (EB.got[slabKey(c, sheetFin)]?.s || []).filter(x => !x[2]);
  for (const days of [90, 365]) {
    const since = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10), l = raw.filter(x => x[0] >= since).map(x => x[1]).sort((a, b) => a - b), m = l.length >> 1;
    if (l.length > (days === 90 ? 2 : 0)) return {p: l.length % 2 ? l[m] : (l[m - 1] + l[m]) / 2, n: l.length, days};
  }
  return null;
}
function ebayLine(c) {
  const m = ebayMiddle(c);
  return m ? `<div class="price ask"><b>${money(m.p)}</b><span class="muted">${m.n === 1 ? "the only ungraded eBay sale" : `middle of ${m.n} ungraded eBay sales`}<br>in the last ${m.days === 90 ? "90 days" : "year"}, any condition</span></div>` : "";
}
function ebayBox(c) {
  if (c.x) return "";
  const got = EB.got[slabKey(c, sheetFin)], what = c.fin?.length > 1 ? `, ${esc(verName(c).toLowerCase())}` : "", head = `<h3 class="sech">Sold on eBay${what}</h3>`;
  const site = `<a href="${esc(ebayUrl(c))}" target="_blank" rel="noopener">eBay's sold page ↗</a>`;
  if (got?.s?.length) {
    const table = l => `<table class="conds sold"><tbody>${l.map(x => `<tr><td>${esc(day(x[0]))}<span class="s">${ago(x[0])}</span></td><td>${x[4] ? `<a href="${esc(x[4])}" target="_blank" rel="noopener">${esc(x[3] || "See it")}</a>` : esc(x[3])}${x[5] && x[5] !== "eBay" ? `<span class="s">${esc(x[5])}</span>` : ""}</td><td>${x[2] ? `<span class="s">${esc(x[2])}</span>` : ""}<b>${money(x[1])}</b></td></tr>`).join("")}</tbody></table>`;
    const raw = got.s.filter(x => !x[2]), slabs = got.s.filter(x => x[2]), older = (l, name) => l.length ? `<details class="older"><summary>${l.length} ${name}</summary>${table(l)}</details>` : "";
    return `${head}${raw.length ? table(raw.slice(0, 6)) : `<div class="note why">No ungraded ones in the past year.</div>`}${older(raw.slice(6), "older")}${older(slabs, "graded")}
      <div class="note">${BY}, as of ${esc(day(got.at))}. The condition is only what the title says.</div>`;
  }
  if (EB.busy === slabKey(c, sheetFin)) return `${head}<div class="note why">Looking up eBay's sales…</div>`;
  if (got) return `${head}<div class="note why">${got.no === "card" ? "PokeInvest doesn't have this card" : got.no === "version" ? "PokeInvest doesn't have this version" : "No sales in the past year at PokeInvest"}. Try ${site}.</div>`;
  if (!store.get("slabKey", "")) return "";      // that's set up in Settings, by whoever wants it
  if (slabsOff()) return `${head}<div class="note why">${esc(SL.err.text)} There's also ${site}.</div>`;
  return `${head}<button class="btn" data-sales>Look up eBay's sales</button>`;
}
function condTable(c, p) {
  if (p == null) return `<div class="note">Couldn't load prices by condition. Check your connection.</div>`;
  const v = p.v || {}, main_ = mainPrinting(c, v), one = c.fin?.length > 1;
  const has = Object.keys(Object.keys(v).length ? v : p.l || {});
  const kinds = one ? [sheetKind(c)].filter(k => v[k] || p.l?.[k]) : has.sort((a, b) => (b === main_) - (a === main_) || /reverse/i.test(a) - /reverse/i.test(b) || a.localeCompare(b));
  if (!kinds.length && c.p == null) return "";
  // every condition gets a price: TCGplayer's, or one worked out from the
  // nearest condition that has one
  const cols = kinds.length ? kinds : [null], guessed = cols.some(x => CONDS.some(([k]) => !v[x]?.[k]));
  const table = x => {
    const last = p.s && x ? lastOfEach(c, p, x) : {}, sales = !!p.s && !!x;
    // (what the cheapest of any version is, for a card nobody asked about by condition, goes with the one it's shown as)
    const asks = CONDS.map(([k]) => { const l = p.l?.[x]?.[k]; return l ? {p: l[0], ship: l[1]} : x && x === sheetKind(c) ? askOf(c, k) : null; }), listed = asks.some(Boolean);
    const row = ([k, name], i) => {
      const q = v[x]?.[k], s = last[k], a = asks[i], {p: price} = one ? condPrice(c, k, undefined, sheetFin) : condPrice(!x || x === main_ ? c : {...c, p: null}, k, x ? v[x] : null);
      return `<tr class="${k === sheetCond ? "on" : ""}" data-cond="${k}"><td title="${name}">${k}</td>${sales ? s ? `<td><b>${span(s.a, s.b)}</b><span class="s">${s.week ? "Week of " : ""}${esc(dayShort(s.d))}</span></td>` : `<td class="none">—</td>` : ""}
        ${!listed ? "" : a ? `<td>${money(a.p)}${a.near ? `<span class="s">NM or LP</span>` : a.ship ? `<span class="s">+ ${money(a.ship)} ship</span>` : ""}</td>` : `<td class="none">—</td>`}
        ${q ? `<td>${money(q[0])}</td>` : price != null ? `<td class="est">~${money(price)}</td>` : `<td class="none">—</td>`}${x ? `<td>${Math.max(q?.[p.s ? 2 : 1] || 0, s ? s.n || 1 : 0).toLocaleString()}</td>` : ""}</tr>`;
    };
    return `<table class="conds prices"><thead><tr><th>${!one && kinds.length > 1 ? esc(x) : ""}</th>${sales ? "<th>Last sold</th>" : ""}${listed ? "<th>Cheapest</th>" : ""}<th>Market</th>${x ? `<th>${p.s ? "Sold/yr" : "Sold/mo"}</th>` : ""}</tr></thead><tbody>${CONDS.map(row).join("")}</tbody></table>`;
  };
  // (the big price is TCGplayer's for the card overall)
  const own = one ? v[sheetKind(c)]?.[sheetCond]?.[0] : v[main_]?.[sheetCond]?.[0], shown = condPrice(c, sheetCond, undefined, sheetFin).p;
  const apart = p.s && own && shown && Math.max(own / shown, shown / own) > 1.5 ? `<div class="note">TCGplayer's prices disagree: ${money(shown)} for the card overall, ${money(own)} for ${condName(sheetCond)} copies alone.</div>` : "";
  const when = c.x ? `TCGplayer doesn't sell this one.${c.k === 4 ? ` Its price is ${c.x.shop === "eBay" ? "from eBay" : "from Cardmarket, in euros turned into dollars"}, and doesn't change daily.` : ""}`
    : !kinds.length ? "TCGplayer has no sales of it by condition."
    : p.s ? `TCGplayer, as of ${esc(day(p.at))}.` : p.last != null
    ? `No sales in the last 30 days, so these are TCGplayer's prices from ${p.last ? `when it last sold, the week of ${esc(day(p.last))}` : "before this year"}.`
    : `TCGplayer market price by condition and copies sold in the last 30 days, as of ${esc(day(p.at))}.`;
  return `<h3 class="sech">Prices by condition${one ? `, ${esc(verName(c).toLowerCase())}` : ""}</h3>${cols.map(table).join("")}
    <div class="note">${when}${guessed ? " ~ is an estimate from the conditions that have a price." : ""}</div>${apart}`;
}
sheet.addEventListener("click", e => {
  // what's being typed is kept first: a tap on a button doesn't end that on an iPhone
  if (e.target.closest("button") && document.activeElement?.matches("#ownbox input")) document.activeElement.blur();
  const c = sheetCard, have = c && owned(c);
  const shots = e.target.closest("[data-shots]");
  if (shots) return openShots(shots.dataset.shots);
  const offer = e.target.closest("[data-offer]");
  if (offer) return openOffer(OFFERS[offer.dataset.offer]);
  if (e.target.closest("#viewer")) { if (e.target.closest("#vx") || e.target.matches(".viewer, .strip")) $("#viewer").remove(); return; }
  if (e.target.closest("#big") && holoOn()) return openHolo(c);
  const mine = e.target.closest("[data-copy-cond]");
  if (mine) return setCopyCond(c, +mine.dataset.copy, mine.dataset.copyCond);
  const pick = e.target.closest("[data-cond]");
  if (pick) { sheetCond = pick.dataset.cond; sheetGr = null; $("#ownbox").innerHTML = ownBox(c); return drawPicked(c); }
  const ver = e.target.closest("[data-fin]");
  // (a ball pattern's a card of its own: its page instead of this one)
  if (ver && +ver.dataset.of !== c.id) { openFin = ver.dataset.fin; return location.replace(`#${CUR.path}?c=${ver.dataset.of}`); }
  if (ver) return pickFin(c, ver.dataset.fin);
  if (e.target.closest("[data-sales]")) return loadEbay(c, true);
  if (e.target.closest("[data-wishes]")) { wishOpen = !wishOpen; return $("#wishbox").innerHTML = wishBox(c); }
  if (e.target.closest("[data-photos]")) { for (const x of $("#photos").querySelectorAll("details")) x.open = true; return $("#photos").scrollIntoView({behavior: "smooth", block: "start"}); }
  const say = e.target.closest("[data-say]");
  if (say) return searchFor(say.dataset.say + " ");
  if (e.target.closest("#own-add, #own-slab")) return addCard(c, sheetCond, sheetFin, sheetGr);
  if (e.target.closest("#own-plus")) return setOwned(c, [...have.copies, newCopy(sheetCond, sheetFin)]);
  const pf = e.target.closest("[data-copy-pf]");
  if (pf) {
    const id = pf.dataset.id === "+" ? newPortfolio() : pf.dataset.id;
    if (!id) return;
    return setOwned(c, have.copies.map((x, j) => j !== +pf.dataset.copyPf ? x
      : {...x, pf: x.pf.includes(id) && pf.dataset.id !== "+" ? x.pf.filter(y => y !== id) : [...new Set([...x.pf, id])]}));
  }
  if (e.target.closest("#own-remove")) {
    const was = have.copies;
    if (was.some(fromCC)) return toast(CC_STAYS);
    setOwned(c, []);
    return toast(`Removed ${c.name}${was.length > 1 ? `, all ${was.length} copies` : ""}`, () => setOwned(c, was));
  }
  const x = e.target.closest("[data-copy-del]");
  if (x || e.target.closest("#own-minus")) {
    const was = have.copies, i = x ? +x.dataset.copyDel : was.findLastIndex(y => !fromCC(y)), gone = was[i];
    if (!gone || fromCC(gone)) return toast(CC_STAYS);
    setOwned(c, was.filter((_, j) => j !== i));
    toast(was.length === 1 ? `Removed ${c.name}` : `Removed copy ${i + 1}${gone.paid != null ? ` (${money(gone.paid)})` : ""}`, () => setOwned(c, was));
    return;
  }
  if (e.target.closest("#sx")) return closeCard();
  if (e.target.closest("#sp")) return stepCard(-1);
  if (e.target.closest("#sn")) return stepCard(1);
  const a = e.target.closest("a[href^='#/']");
  if (a) { forward = true; }
});
// copy i is in this condition, or "GR": it's a slab
function setCopyCond(c, i, to) {
  const was = owned(c).copies, {gr, ...plain} = was[i];
  if (to === (gr ? "GR" : plain.cond)) return;
  const next = to === "GR" ? {...plain, gr: readGrade({co: "PSA"})} : {...plain, cond: to};
  // the price above goes with it when it's the only one
  if (was.length === 1 && to !== "GR") { sheetCond = to; sheetGr = null; }
  setOwned(c, was.map((x, j) => j === i ? next : x));
  drawPicked(c);
  if (gr && (gr.cert || gr.val)) toast(`No longer ${gradeName(gr)}`, () => setOwned(c, was));
}
sheet.addEventListener("change", e => {
  const c = sheetCard, t = e.target, have = c && owned(c);
  const typed = () => { const n = parseFloat(t.value.replace(/[^0-9.]/g, "")), v = isFinite(n) ? Math.round(n * 100) / 100 : null; t.value = v != null ? v.toFixed(2) : ""; return v; };
  if (t.id === "myprice") {
    const v = typed();
    if (v > 0) COL.data.prices[c.key] = v; else delete COL.data.prices[c.key];
    colPersist(); applyMyPrices(); colChanged([c]);
    drawPrice(c);
    return condFor(c).then(p => { if (sheetCard === c) showConds(c, p); });
  }
  if (!have) return;
  const gr = ["grCo", "grG", "grCert", "grVal"].find(k => t.dataset[k] != null);
  if (gr) {
    const i = +t.dataset[gr], x = have.copies[i];
    const next = {...x, gr: readGrade({...x.gr, ...(gr === "grCo" ? {co: t.value} : gr === "grG" ? {g: t.value} : gr === "grCert" ? {cert: t.value} : {val: typed()})})};
    if (gr === "grCert") t.value = next.gr.cert;
    setOwned(c, have.copies.map((y, j) => j === i ? next : y), gr === "grCert" || gr === "grVal");
    return;
  }
  const at = t.dataset.copy ?? t.dataset.copyFin;
  if (at == null) return;
  const now = t.dataset.copy != null ? {paid: typed()} : {fin: t.value};
  setOwned(c, have.copies.map((x, j) => j === +at ? {...x, ...now} : x), true);
});
sheet.addEventListener("keydown", e => { if (e.target.matches("#ownbox input, #myprice") && e.key === "Enter") e.target.blur(); });
document.addEventListener("keydown", e => {
  if (sheet.classList.contains("hidden") || e.target.matches("input, select")) return;
  if (e.key === "Escape" && $("#viewer")) $("#viewer").remove();
  else if (e.key === "Escape") closeCard();
  else if ($("#viewer")) return;
  else if (e.key === "Enter" && e.target.id === "big" && holoOn()) { e.preventDefault(); openHolo(sheetCard); }
  else if (e.key === "ArrowLeft") stepCard(-1);
  else if (e.key === "ArrowRight") stepCard(1);
});
(function swipe() {
  let x0 = null, y0 = null;
  sheet.addEventListener("touchstart", e => {
    if (!e.target.closest("#big")) { x0 = null; return; }
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
  }, {passive: true});
  sheet.addEventListener("touchend", e => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) stepCard(dx < 0 ? 1 : -1);
  }, {passive: true});
})();

function toast(text, undo, label = "Undo") {
  for (const old of document.querySelectorAll(".toast")) old.remove();
  const t = document.createElement("div");
  t.className = "toast";
  t.innerHTML = `<span>${esc(text)}</span>${undo ? `<button>${esc(label)}</button>` : ""}`;
  if (undo) t.querySelector("button").onclick = () => { t.remove(); undo(); };
  document.body.append(t);
  setTimeout(() => t.remove(), undo ? 4000 : Math.max(2400, text.length * 55));
}

// A new version comes in while you're using the last one. It's looked for when Cardex
// opens, and when you come back to it an hour later
if ("serviceWorker" in navigator && !LOCAL) {
  const sw = navigator.serviceWorker, had = !!sw.controller;
  let looked = Date.now();
  sw.register("sw.js").then(reg => {
    const follow = w => { if (!w) return; upState = w.state; w.addEventListener("statechange", () => { upState = w.state === "redundant" ? "failed" : w.state === "activated" ? "" : w.state; }); };
    follow(reg.installing); reg.addEventListener("updatefound", () => follow(reg.installing));
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && Date.now() - looked > 36e5) { looked = Date.now(); reg.update().catch(() => {}); } });
  }).catch(() => {});
  sw.addEventListener("controllerchange", () => { if (had && CUR.kind !== "scan" && !OFF.job) toast("Cardex has an update", () => location.reload(), "Restart"); }, {once: true});
}
boot();
loadChangelog();
