/*
 * Cardex: every Pokémon card, every set, with prices. Built to be quick on a
 * phone: one data file (dex.json, built by build_dex.py in PokeSniper) holds
 * every card, so after the first load nothing but pictures comes off the
 * network. It's kept in the browser's cache and checked for new prices in the
 * background.
 *
 * Pages live in the address's #: #/sets, #/set/<slug>, #/dex, #/mon/<number>,
 * #/search, #/col, and ?c=<TCGplayer id> for a card's close-up, so the
 * phone's back button does what you'd expect.
 *
 * The collection is kept on the phone and, once signed in, synced with
 * collection.json in PokeSniper: the same list the dashboard's Card Counter
 * shows its ETB promos from, {"show_pct": 80, "cards": [{"key", "qty",
 * "paid", "copies"}]}, newest first. copies: what each copy cost, null when
 * not entered; qty and paid (the average) are worked out from it.
 */
"use strict";

const REPO = "giraffeo182/cardex";
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
const DATA = LOCAL ? "data/" : `https://raw.githubusercontent.com/${REPO}/data/`;
const DATA_CACHE = "cardex-data";

const $ = (s, el = document) => el.querySelector(s);
const main = $("#main");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const fold = s => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[\u2019`]/g, "'").toLowerCase();
const money = v => v == null ? "—" : "$" + v.toLocaleString("en-US", {minimumFractionDigits: 2, maximumFractionDigits: 2});
const signed = v => v == null ? "—" : `${v > 0.004 ? "+" : v < -0.004 ? "−" : ""}${money(Math.abs(v))}`;
const plural = (n, w) => `${n.toLocaleString()} ${w}${n === 1 ? "" : "s"}`;
const store = {
  get(k, d) { try { const v = localStorage.getItem("cardex." + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("cardex." + k, JSON.stringify(v)); } catch {} },
};
const cardImg = (id, size = "200w") => `https://tcgplayer-cdn.tcgplayer.com/product/${id}_${size}.jpg`;
const SPRITES = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon";
const sprite = n => `${SPRITES}/${n}.png`;
const artwork = n => `${SPRITES}/other/official-artwork/${n}.png`;
const dexNo = n => "#" + String(n).padStart(4, "0");
const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
const day = iso => iso ? new Date(iso.length === 10 ? iso + "T12:00:00" : iso).toLocaleDateString("en-US", {month: "short", day: "numeric", year: "numeric"}) : "";
const ICON = {
  search: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>`,
  x: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>`,
  prev: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>`,
  next: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>`,
  plus: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>`,
  check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`,
};

// Rarities in the order a collector climbs them, for the filter chips; the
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
  set: [["num", "Number"], ["pd", "Price: high to low"], ["pa", "Price: low to high"], ["name", "Name"]],
  mon: [["num", "Oldest first"], ["new", "Newest first"], ["pd", "Price: high to low"], ["pa", "Price: low to high"]],
  search: [["pd", "Price: high to low"], ["pa", "Price: low to high"], ["num", "Newest sets first"], ["new", "Oldest sets first"], ["name", "Name"]],
  col: [["vd", "Value: high to low"], ["add", "Recently added"], ["pd", "Price: high to low"], ["set", "Set"], ["name", "Name"]],
};
// Variants (Poké Ball patterns, staff stamps...), reprints from Prize Packs
// and the like, and not-tournament-legal cards (World Championship decks):
// hidden unless switched on, remembered between visits
const OPT = Object.assign({variants: false, reprints: false, ntl: false}, store.get("opts", {}));

/* ================================================================ data */
let D = null;
let lastCheck = 0;

function setData(doc) {
  const sets = doc.sets.map((s, i) => ({...s, i}));
  const bySlug = new Map(sets.map(s => [s.slug, s]));
  const cards = doc.cards.map((r, i) => ({
    i, name: r[0], num: r[1], r: doc.rar[r[2]] ?? "", id: r[3], set: sets[r[4]], p: r[5] ?? null, dex: r[6] || [],
    v: r[7] >= 0 ? doc.var[r[7]] : "", of: r[8] ?? -1, ntl: !!r[9], date: r[10] || "",
    key: cardKey(r[0], r[1], sets[r[4]].slug, r[11]),
  }));
  const bySet = sets.map(() => []), byDex = new Map(), repsOf = new Map(), byId = new Map(), byKey = new Map();
  for (const c of cards) {
    bySet[c.set.i].push(c);
    byId.set(c.id, c);
    byKey.set(c.key, c);
    if (!c.date) c.date = c.set.date;
    for (const n of c.dex) { if (!byDex.has(n)) byDex.set(n, []); byDex.get(n).push(c); }
    if (c.of >= 0) { if (!repsOf.has(c.of)) repsOf.set(c.of, []); repsOf.get(c.of).push(c); }
  }
  // a Pokémon's cards oldest first; sort is stable so a set keeps its order
  for (const list of byDex.values()) list.reverse().sort((a, b) => a.date.localeCompare(b.date));
  const mons = new Map();
  for (const g of doc.gens) for (const [n, name, count] of g.mons) mons.set(n, {n, name, count, gen: g.gen, region: g.region});
  D = {raw: doc, sets, bySlug, cards, bySet, byDex, repsOf, byId, byKey, mons, gens: doc.gens, eras: doc.eras};
}
// A card's catalog key, the one Card Counter saves: catalog.py's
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
// the text a search looks through, made once per card when first needed
const hay = c => c._q || (c._q = fold(`${c.name} ${c.num} ${c.set.name} ${c.set.code || ""} ${c.r} ${short(c.r)} ${c.v}`));
const nameHay = c => c._n || (c._n = fold(`${c.name} ${c.v}`));

async function openCache() { try { return await caches.open(DATA_CACHE); } catch { return null; } }

async function boot() {
  const cache = await openCache();
  const hit = cache && await cache.match(DATA + "dex.json").catch(() => null);
  if (hit) {
    try { setData(await hit.json()); route(); if (COL.sync) syncNow(); } catch { D = null; }
  }
  checkForUpdate(!D);
}
// bust: skip GitHub's few-minute cache too, for right after a refresh.
// Says whether new data came in.
async function checkForUpdate(first, bust) {
  lastCheck = Date.now();
  try {
    const r = await fetch(DATA + "dex.json" + (bust ? `?t=${Date.now()}` : ""), {cache: "no-cache"});
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const text = await r.text();
    const doc = JSON.parse(text);
    if (D && doc.prices === D.raw.prices && doc.catalog === D.raw.catalog) return false;
    const cache = await openCache();
    cache?.put(DATA + "dex.json", new Response(text, {headers: {"content-type": "application/json"}})).catch(() => {});
    const had = !!D;
    setData(doc);
    COND.clear();
    if (had) { rerender(); toast("Prices updated"); } else { route(); if (COL.sync) syncNow(); }
    return true;
  } catch (e) {
    if (first && !D) main.innerHTML = `<div class="empty">Couldn't load the cards: ${esc(e.message)}.<br>Check your connection and pull to reload.</div>`;
  }
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && D && Date.now() - lastCheck > 30 * 60e3) checkForUpdate(false);
});

// prices by condition, one small file per set, fetched when a card is opened
const COND = new Map();
function condFor(c) {
  const slug = c.set.slug;
  if (!COND.has(slug)) COND.set(slug, (async () => {
    const url = DATA + `cond/${slug}.json`, cache = await openCache();
    try {
      const r = await fetch(url, {cache: "no-cache"});
      if (r.status === 404) return {};
      if (!r.ok) throw new Error(r.status);
      cache?.put(url, r.clone()).catch(() => {});
      return await r.json();
    } catch {
      const saved = cache && await cache.match(url);
      if (saved) return saved.json();
      COND.delete(slug);
      return null;
    }
  })());
  return COND.get(slug).then(m => m && (m[c.id] || {}));
}

/* ================================================================ routing */
// MEM: what each page looked like (scroll, how many cards drawn, filters) so
// coming back to it puts it back; following a link into a page starts it fresh
const MEM = new Map();
const CUR = {path: null, kind: null, shown: [], drawn: 0, f: null, from: null};
let forward = false, sheetPushed = false;

function parseHash() {
  const [path, qs] = (location.hash.slice(1) || "/sets").split("?");
  const parts = path.split("/").filter(Boolean);
  const kind = ["sets", "set", "dex", "mon", "search", "col", "about"].includes(parts[0]) ? parts[0] : "sets";
  return {path: "/" + (parts.length ? parts.join("/") : "sets"), kind, arg: parts[1] ? decodeURIComponent(parts[1]) : null,
          card: new URLSearchParams(qs || "").get("c")};
}
function remember() {
  if (CUR.path) MEM.set(CUR.path, {y: window.scrollY, drawn: CUR.drawn, f: CUR.f});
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
    draw(r);
  }
  syncSheet(r.card);
}
function rerender() {
  remember();
  const path = CUR.path;
  CUR.path = null;
  draw(parseHash());
  if (path !== CUR.path) return;
  syncSheet(parseHash().card);
}
function draw(r) {
  CUR.path = r.path; CUR.kind = r.kind; CUR.shown = []; CUR.drawn = 0; CUR.f = null;
  CUR.progress = null; CUR.tile = null; main.onclick = null;
  clearTimeout(TAP.t); TAP.t = 0; TAP.i = -1;
  if (CUR.io) CUR.io.disconnect();
  const tab = {set: "sets", mon: "dex"}[r.kind] || r.kind;
  for (const a of document.querySelectorAll(".tabs a")) a.classList.toggle("on", a.dataset.tab === tab);
  $("#back").classList.toggle("hidden", !["set", "mon", "about"].includes(r.kind));
  $("#info").classList.toggle("hidden", r.kind === "about");
  if (r.kind === "set") viewSet(r.arg);
  else if (r.kind === "about") viewAbout();
  else if (r.kind === "mon") viewMon(+r.arg);
  else if (r.kind === "dex") viewDex();
  else if (r.kind === "search") viewSearch();
  else if (r.kind === "col") viewCol();
  else viewSets();
  renderPriceBar(); markNew();
  const m = MEM.get(r.path);
  if (m) {
    while (CUR.drawn < Math.min(m.drawn, CUR.shown.length)) drawMore();
    requestAnimationFrame(() => window.scrollTo(0, m.y));
  } else window.scrollTo(0, 0);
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
  else location.replace(CUR.kind === "mon" ? "#/dex" : "#/sets");
};

/* ================================================================ sets */
// a main set: has a logo, or is a big new expansion whose logo isn't out yet
const isMain = s => !!s.logo || (s.count >= 100 && s.era !== "Other Promos & Reprints" && !/battle academy|trainer kit/i.test(s.name));
function viewSets() {
  const n = D.cards.length, at = D.raw.prices || D.raw.catalog;
  setTitle("Cardex", `${n.toLocaleString()} cards · ${D.sets.length} sets${at ? " · prices " + day(at) : ""}`);
  const f = CUR.f = MEM.get(CUR.path)?.f || {q: ""};
  main.innerHTML = `<div class="tools"><div class="row">${searchBox("Find a set", f.q)}</div></div>${priceBar()}<div id="sets"></div>`;
  const list = $("#sets");
  const tile = s => `<a class="stile" href="#/set/${esc(s.slug)}">
      <div class="slogo">${s.logo ? `<img src="${esc(s.logo)}" alt="" loading="lazy">` : `<span>${esc(s.code || "")}</span>`}</div>
      <div class="sname">${esc(s.name)}</div>
      <div class="sfoot"><span>${esc(day(s.date))}</span><span>${s.count.toLocaleString()}${s.code ? " · " + esc(s.code) : ""}</span></div></a>`;
  const fill = () => {
    const words = fold(f.q).split(/\s+/).filter(Boolean);
    const ok = s => words.every(w => fold(`${s.name} ${s.code || ""} ${s.era}`).includes(w));
    // sets with a logo by era, then the rest (promos, kits, reprint groups)
    const eras = D.eras.map(e => ({name: e.name, sets: e.sets.map(i => D.sets[i]).filter(ok)}));
    const main_ = eras.map(e => [e, e.sets.filter(isMain)]).filter(([, s]) => s.length);
    const more = eras.map(e => [e, e.sets.filter(s => !isMain(s))]).filter(([, s]) => s.length);
    list.innerHTML = main_.map(([e, s]) => `<section class="era"><h2>${esc(e.name)}</h2><div class="sgrid">${s.map(tile).join("")}</div></section>`).join("") +
      (more.length ? `<section class="era"><h2>Promos, kits &amp; reprints</h2>${more.map(([e, s]) =>
        `<h3>${esc(e.name)}</h3><div class="sgrid bare">${s.map(tile).join("")}</div>`).join("")}</section>` : "") ||
      `<div class="empty">No sets match.</div>`;
  };
  wireSearch(v => { f.q = v; fill(); });
  fill();
  stickyShadow();
}

/* ================================================================ what's new */
// changelog.json, next to this script: Cardex's versions, newest first. The
// ⓘ in the bar gets a dot until the newest one's been seen here.
const LOG = {list: null};
async function loadChangelog() {
  try { LOG.list = (await (await fetch("changelog.json", {cache: "no-cache"})).json()).versions; } catch {}
  if (CUR.kind === "about") rerender(); else markNew();
}
function markNew() {
  const v = LOG.list?.[0]?.version;
  $("#info").classList.toggle("new", !!v && v !== store.get("seenVersion", null));
}
function viewAbout() {
  const top = LOG.list?.[0];
  setTitle("What's new", top ? `Cardex ${top.version}` : "Cardex");
  if (top) store.set("seenVersion", top.version);
  main.innerHTML = !LOG.list ? `<div class="empty">Couldn't load the version history. Check your connection.</div>`
    : `<h2 class="sec">Version history</h2><div class="vers">${LOG.list.map((v, i) => `<div class="ver">
        <div class="hline"><b>v${esc(v.version)}${i ? "" : `<em class="tag">You're on this</em>`}</b><span>${esc(day(v.date))}</span></div>
        <h3>${esc(v.title)}</h3><ul>${v.notes.map(n => `<li>${esc(n)}</li>`).join("")}</ul></div>`).join("")}</div>`;
}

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
  cardList({
    hero: `<div class="hero">${s.logo ? `<div class="logo"><img src="${esc(s.logo)}" alt=""></div>` : ""}
      <div><h1>${esc(s.name)}</h1><div class="sub">${esc(s.era)} · ${esc(day(s.date))}${s.code ? " · " + esc(s.code) : ""} · ${plural(s.count, "card")}</div></div></div>`,
    base: list, isRep: c => reps.has(c), kind: "set", placeholder: `Search ${s.name}`, showSet: c => reps.has(c), progress: true,
  });
}
function viewMon(n) {
  const m = D.mons.get(n);
  if (!m) return location.replace("#/dex");
  setTitle(m.name, dexNo(n));
  cardList({
    hero: `<div class="hero"><div class="art"><img src="${artwork(n)}" alt=""></div>
      <div><h1>${esc(m.name)}</h1><div class="sub">${dexNo(n)} · Gen ${ROMAN[m.gen] || m.gen}${m.region ? " · " + esc(m.region) : ""} · ${plural(m.count, "card")}</div></div></div>`,
    base: D.byDex.get(n) || [], kind: "mon", placeholder: `Search ${m.name} cards`, showSet: () => true,
    empty: `No ${esc(m.name)} cards yet.`, progress: true,
  });
}
let searchText = "";
function viewSearch() {
  setTitle("Search", "Every card in every set");
  cardList({base: D.cards, kind: "search", placeholder: "Card, number or set", showSet: () => true, search: true});
  const input = $(".tools input");
  if (!input.value && !matchMedia("(pointer: coarse)").matches) input.focus();
}

function cardList({hero = "", base, kind, placeholder, showSet, isRep, search = false, empty = "No cards match.", filters = true, progress = false}) {
  const sorts = SORTS[kind];
  const f = CUR.f = MEM.get(CUR.path)?.f || {q: search ? searchText : "", rar: [], own: "",
    sort: sorts.some(([v]) => v === store.get("sort." + kind)) ? store.get("sort." + kind) : sorts[0][0]};
  main.innerHTML = `${hero}<div class="tools">
      <div class="row">${searchBox(placeholder, f.q)}<select class="sort" aria-label="Sort">${sorts.map(([v, t]) =>
        `<option value="${v}" ${f.sort === v ? "selected" : ""}>${t}</option>`).join("")}</select></div>
      <div class="chips" id="rar"></div><div class="chips small" id="opts"></div></div>
    <div class="mons hidden" id="monhits"></div><div class="have hidden" id="have"></div><div class="count" id="count"></div><div class="grid" id="grid"></div><div class="more" id="more"></div>`;
  const rep = isRep || (c => c.of >= 0);
  let tog = [];
  // how much of this set or Pokémon you have, and the Have / Need chips' counts
  const progressLine = () => {
    if (!progress) return;
    const have = tog.filter(owned), pct = tog.length ? have.length / tog.length : 0;
    const worth = have.reduce((t, c) => t + (c.p || 0) * owned(c).qty, 0);
    $("#have").innerHTML = `<div class="hline"><span>You have <b>${have.length.toLocaleString()}</b> of ${tog.length.toLocaleString()}${have.length ? ` · ${Math.floor(pct * 100)}%` : ""}</span>${have.length ? `<span>${money(worth)}</span>` : ""}</div>
      <div class="meter"><i style="width:${(pct * 100).toFixed(1)}%"></i></div>`;
    $("#have").classList.toggle("hidden", !tog.length);
    for (const [k, n] of [["have", have.length], ["need", tog.length - have.length]]) {
      const b = $(`[data-ownf="${k}"] .n`);
      if (b) b.textContent = n.toLocaleString();
    }
  };
  CUR.progress = progressLine;
  const update = () => {
    const okV = c => !filters || OPT.variants || !c.v, okN = c => !filters || OPT.ntl || !c.ntl, okR = c => !filters || OPT.reprints || !rep(c);
    const words = fold(f.q).split(/\s+/).filter(Boolean);
    const idle = search && !words.length && !f.rar.length;
    // the toggles and their counts, for what's here
    const opts = [["variants", "Variants", base.filter(c => c.v && okN(c) && okR(c)).length],
                  ["reprints", "Reprints", base.filter(c => rep(c) && okV(c) && okN(c)).length],
                  ["ntl", "Not legal", base.filter(c => c.ntl && okV(c) && okR(c)).length]].filter(o => filters && o[2]);
    let list = tog = base.filter(c => okV(c) && okN(c) && okR(c));
    const ownChips = progress && tog.length ? [["have", "Have"], ["need", "Need"]].map(([k, t]) =>
      `<button class="chip ${f.own === k ? "on" : ""}" data-ownf="${k}">${t}<span class="n"></span></button>`).join("") : "";
    $("#opts").innerHTML = ownChips + opts.map(([k, t, n]) => `<button class="chip opt ${OPT[k] ? "on" : ""}" data-opt="${k}">${t}<span class="n">${n.toLocaleString()}</span></button>`).join("");
    $("#opts").classList.toggle("hidden", !$("#opts").innerHTML);
    if (words.length) {
      // the cards whose name has every word, when there are some ("charizard
      // ex" means the ex cards, not every Charizard from an EX-era set);
      // otherwise the words can be in the number, set or rarity too
      // (a number, like "pikachu 151", can be the set or card number)
      const named = list.filter(c => { const n = nameHay(c), h = hay(c); return words.every(w => (/^\d+$/.test(w) ? h : n).includes(w)); });
      list = named.length ? named : list.filter(c => { const h = hay(c); return words.every(w => h.includes(w)); });
    }
    const counts = new Map();
    for (const c of list) counts.set(c.r, (counts.get(c.r) || 0) + 1);
    const rars = [...counts.keys()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
    f.rar = f.rar.filter(r => counts.has(r));
    $("#rar").innerHTML = rars.length > 1 || f.rar.length ? `<button class="chip ${f.rar.length ? "" : "on"}" data-rar="*">All</button>` +
      rars.map(r => `<button class="chip ${f.rar.includes(r) ? "on" : ""}" data-rar="${esc(r)}" title="${esc(r || "No rarity")}">${esc(short(r))}<span class="n">${counts.get(r).toLocaleString()}</span></button>`).join("") : "";
    $("#rar").classList.toggle("hidden", !$("#rar").innerHTML);
    if (f.rar.length) list = list.filter(c => f.rar.includes(c.r));
    if (f.own) list = list.filter(c => !!owned(c) === (f.own === "have"));
    const worth = c => (c.p || 0) * (owned(c)?.qty || 1);
    const by = {
      pd: (a, b) => (b.p ?? -1) - (a.p ?? -1),
      pa: (a, b) => (a.p ?? 1e9) - (b.p ?? 1e9),
      name: (a, b) => a.name.localeCompare(b.name) || a.i - b.i,
      vd: (a, b) => worth(b) - worth(a),
      add: (a, b) => COL.order.get(a.key) - COL.order.get(b.key),
      set: (a, b) => a.set.i - b.set.i || a.i - b.i,
    }[f.sort];
    if (by) list = [...list].sort(by);
    else if (f.sort === "new") list = [...list].reverse();
    // search: the Pokémon whose name it is, to jump to their page
    if (search) {
      const q = fold(f.q.trim());
      const hits = q.length >= 2 ? [...D.mons.values()].filter(m => {
        const n = fold(m.name);
        return m.count && (n.includes(q) || q.startsWith(n + " ") || q.endsWith(" " + n));
      }).slice(0, 12) : [];
      $("#monhits").innerHTML = hits.map(m => `<a class="mon" href="#/mon/${m.n}"><img src="${sprite(m.n)}" alt="" loading="lazy">${esc(m.name)}<span>${m.count}</span></a>`).join("");
      $("#monhits").classList.toggle("hidden", !hits.length);
    }
    if (idle) list = [];
    CUR.shown = list;
    // on the Collection page, every copy you have
    const n = kind === "col" ? list.reduce((t, c) => t + (owned(c)?.qty || 1), 0) : list.length;
    const total = list.reduce((t, c) => t + (c.p || 0) * (kind === "col" ? owned(c)?.qty || 1 : 1), 0);
    $("#count").innerHTML = idle ? "" : list.length ? `<b>${plural(n, "card")}</b> · ${money(total)} total` : "";
    progressLine();
    $("#grid").innerHTML = "";
    CUR.drawn = 0;
    CUR.tile = c => tile(c, showSet(c));
    if (idle) $("#grid").innerHTML = `<div class="empty" style="grid-column: 1 / -1">Type a card's name, number or set. Or pick a rarity above to see every one, like every SIR by price.</div>`;
    else if (!list.length) $("#grid").innerHTML = `<div class="empty" style="grid-column: 1 / -1">${!base.length ? empty : f.own === "need" && tog.length && tog.every(owned) ? "You have every one. Nice." : "No cards match."}</div>`;
    else drawMore();
  };
  CUR.update = update;
  let t = 0;
  wireSearch(v => { f.q = v; if (search) searchText = v; clearTimeout(t); t = setTimeout(update, search ? 120 : 40); });
  $(".tools select").onchange = e => { f.sort = e.target.value; store.set("sort." + kind, f.sort); update(); window.scrollTo(0, scrollTop()); };
  $("#rar").onclick = e => {
    const b = e.target.closest("[data-rar]");
    if (!b) return;
    const r = b.dataset.rar;
    if (r === "*") f.rar = [];
    else f.rar = f.rar.includes(r) ? f.rar.filter(x => x !== r) : [...f.rar, r];
    update(); window.scrollTo(0, Math.min(window.scrollY, scrollTop()));
  };
  $("#opts").onclick = e => {
    const o = e.target.closest("[data-ownf]");
    if (o) { f.own = f.own === o.dataset.ownf ? "" : o.dataset.ownf; update(); return; }
    const b = e.target.closest("[data-opt]");
    if (!b) return;
    OPT[b.dataset.opt] = !OPT[b.dataset.opt]; store.set("opts", OPT); update();
  };
  $("#grid").onclick = e => {
    const b = e.target.closest("[data-i]");
    if (!b) return;
    const c = D.cards[+b.dataset.i];
    // the corner +: add it without opening it (a card you have opens, to change)
    if (e.target.closest(".own") && !owned(c)) {
      setOwned(c, [null]);
      toast(`Added ${c.name}`, () => setOwned(c, []));
      return;
    }
    // a second tap on the same card soon after: mark it owned instead of
    // opening it, so a single tap waits a moment to see if another comes
    if (TAP.i === c.i && TAP.t) { clearTimeout(TAP.t); TAP.t = 0; TAP.i = -1; return markOwned(c); }
    clearTimeout(TAP.t);
    TAP.i = c.i;
    TAP.t = setTimeout(() => { TAP.t = 0; TAP.i = -1; openCard(c); }, 260);
  };
  CUR.io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) drawMore(); }, {rootMargin: "900px"});
  CUR.io.observe($("#more"));
  update();
  stickyShadow();
}
const TAP = {i: -1, t: 0};
function markOwned(c) {
  if (owned(c)) return toast(`You already have ${c.name}`);
  setOwned(c, [null]);
  toast(`Added ${c.name}`, () => setOwned(c, []));
  $(`#grid [data-i="${c.i}"]`)?.classList.add("pop");
}
// where the list starts, to scroll back to after changing a filter
const scrollTop = () => { const h = $(".hero"); return h ? h.offsetHeight : 0; };
function tile(c, withSet) {
  const q = owned(c)?.qty || 0;
  return `<button class="card ${q ? "mine" : ""}" data-i="${c.i}"><div class="art"><img src="${cardImg(c.id)}" alt="" loading="lazy" decoding="async">
      <span class="own ${q ? "on" : ""}" aria-label="${q ? `You have ${q}` : "Add to collection"}">${q > 1 ? "×" + q : q ? ICON.check : ICON.plus}</span></div>
    <div class="nm">${esc(c.name)}</div>
    <div class="meta"><span>${esc(c.num)}</span><span class="pr">${money(c.p)}</span></div>
    <div class="sub">${esc(withSet ? c.set.name : short(c.r))}</div></button>`;
}
const PAGE = 60;
function drawMore() {
  if (CUR.drawn >= CUR.shown.length) return;
  const next = CUR.shown.slice(CUR.drawn, CUR.drawn + PAGE);
  $("#grid").insertAdjacentHTML("beforeend", next.map(CUR.tile).join(""));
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
  const at = tools.offsetTop - $("#bar").offsetHeight;
  const on = () => tools.classList.toggle("stuck", window.scrollY > at + 1);
  window.onscroll = on; on();
}

/* ================================================================ collection */
// data: collection.json's shape, kept on the phone. pending: changes made here
// that GitHub hasn't got yet (key -> its entry, or null when taken out);
// each sync lays them over GitHub's copy, so the dashboard's edits and these
// both survive. sync: {token, repo} once signed in.
const MAX_COPIES = 999;                      // of one card
function entry(key, copies) {
  const known = copies.filter(v => v != null);
  return {key, qty: copies.length, paid: known.length ? Math.round(known.reduce((t, v) => t + v, 0) / known.length * 100) / 100 : null, copies};
}
// a saved entry; one from before copies had their own prices has only qty and paid
function readEntry(e) {
  const price = v => v == null || v === "" || !(+v >= 0) ? null : +v;
  return entry(e.key, Array.isArray(e.copies) && e.copies.length ? e.copies.slice(0, MAX_COPIES).map(price)
    : Array(Math.min(MAX_COPIES, Math.max(1, Math.floor(+e.qty) || 1))).fill(price(e.paid)));
}
// what was paid for a card, on the copies with a price
function paidFor(e) {
  const known = e.copies.filter(v => v != null);
  return {n: known.length, sum: known.reduce((t, v) => t + v, 0)};
}
const COL = {
  data: Object.assign({show_pct: 80, cards: []}, store.get("col", {})),
  pending: store.get("colPending", {}),
  sync: store.get("sync", null),
  map: new Map(), order: new Map(),
  state: "", at: 0, error: "", timer: 0, saving: false, again: false, note: "",
};
COL.data.cards = COL.data.cards.map(readEntry);
function colIndex() {
  COL.map = new Map(COL.data.cards.map(e => [e.key, e]));
  COL.order = new Map(COL.data.cards.map((e, i) => [e.key, i]));
}
colIndex();
const owned = c => COL.map.get(c.key);
function colPersist() { store.set("col", COL.data); store.set("colPending", COL.pending); }

// copies: what each copy cost (null: not entered); none takes the card out.
// typing: a price box did it, so the box it's in isn't redrawn
function setOwned(c, copies, typing) {
  const e = COL.map.get(c.key);
  if (!copies.length) {
    if (!e) return;
    COL.data.cards = COL.data.cards.filter(x => x !== e);
    COL.pending[c.key] = null;
    COL.note = `take out ${c.name}`;
  } else {
    const now = entry(c.key, copies.slice(0, MAX_COPIES));
    if (!e) {
      COL.data.cards.unshift(now);
      COL.note = `add ${c.name}`;
    } else {
      Object.assign(e, now);
      COL.note = COL.note || `${c.name}`;
    }
    COL.pending[c.key] = now;
  }
  colIndex(); colPersist(); colChanged([c], typing);
  if (COL.sync) { clearTimeout(COL.timer); COL.timer = setTimeout(syncNow, 1500); }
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
  CUR.progress?.();
  if (sheetCard) {
    // nor while a price is being typed: a sync finishing would wipe it
    const boxes = $("#ownbox").querySelectorAll("[data-copy]"), e = owned(sheetCard);
    if (e && boxes.length === e.qty && (typing || document.activeElement?.matches("#ownbox [data-copy]"))) $("#own-note").innerHTML = ownNote(sheetCard);
    else $("#ownbox").innerHTML = ownBox(sheetCard);
  }
  if (CUR.kind === "col") { clearTimeout(colRedraw); colRedraw = setTimeout(rerender, sheetCard ? 0 : 250); }
}

/* ---- syncing with Card Counter (collection.json in PokeSniper) */
async function ghApi(path, opts = {}) {
  const r = await fetch(`https://api.github.com/repos/${COL.sync.repo}${path}`, {
    method: opts.method || "GET", cache: "no-store",
    headers: {Authorization: `Bearer ${COL.sync.token}`, Accept: "application/vnd.github+json",
              ...(opts.body ? {"Content-Type": "application/json"} : {})},
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (!r.ok) {
    const e = new Error((await r.json().catch(() => ({}))).message || `GitHub said ${r.status}`);
    e.status = r.status;
    throw e;
  }
  return r.json();
}
const b64 = text => {
  const b = new TextEncoder().encode(text);
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, "")), ch => ch.charCodeAt(0)));
// GitHub's copy with this phone's changes on top
function withPending(doc) {
  const cards = (doc.cards || []).map(readEntry);
  for (const [key, v] of Object.entries(COL.pending)) {
    const at = cards.findIndex(e => e.key === key);
    if (v === null) { if (at >= 0) cards.splice(at, 1); }
    else if (at >= 0) cards[at] = readEntry({...v, key});
    else cards.unshift(readEntry({...v, key}));
  }
  return {...doc, show_pct: doc.show_pct ?? 80, cards};
}
async function syncNow() {
  if (!COL.sync) return;
  clearTimeout(COL.timer);
  if (COL.saving) { COL.again = true; return; }
  COL.saving = true; COL.state = "Syncing…"; COL.error = ""; showSyncState();
  const sent = JSON.parse(JSON.stringify(COL.pending)), note = COL.note;
  COL.note = "";
  try {
    for (let attempt = 0; ; attempt++) {
      let doc = {show_pct: 80, cards: []}, sha;
      try {
        const f = await ghApi("/contents/collection.json?ref=main");
        doc = JSON.parse(unb64(f.content)); sha = f.sha;
      } catch (e) { if (e.status !== 404) throw e; }
      const merged = withPending(doc);
      if (Object.keys(sent).length) {
        const body = {show_pct: merged.show_pct, cards: merged.cards};
        try {
          await ghApi("/contents/collection.json", {method: "PUT", body: {
            message: `Cardex: ${note || "Card Counter"}`, content: b64(JSON.stringify(body, null, 2) + "\n"), sha, branch: "main"}});
        } catch (e) {
          if ((e.status === 409 || e.status === 422) && attempt < 2) continue;      // changed meanwhile: again
          throw e;
        }
      }
      // done with what was sent, unless it changed again while saving
      for (const [k, v] of Object.entries(sent)) if (JSON.stringify(COL.pending[k]) === JSON.stringify(v)) delete COL.pending[k];
      COL.data = withPending(merged);
      break;
    }
    colIndex(); colPersist();
    COL.state = "Synced"; COL.at = Date.now();
    colChanged();
  } catch (e) {
    COL.error = e.status === 401 ? "GitHub didn't accept the token (expired or revoked?). Sign in again with a new one."
      : e.status === 403 || e.status === 404 ? `Can't save to ${COL.sync.repo} with this token: it needs Contents: Read and write on it.`
      : `Couldn't sync: ${e.message}. Your changes are kept on this phone and go up next time.`;
    COL.state = "";
    if (Object.keys(sent).length && !COL.note) COL.note = note;
  } finally {
    COL.saving = false;
    showSyncState();
    if (COL.again) { COL.again = false; syncNow(); }
  }
}
document.addEventListener("visibilitychange", () => {
  if (!COL.sync || !D) return;
  if (document.visibilityState === "hidden") { if (COL.timer) syncNow(); }
  else if (Date.now() - COL.at > 60e3) syncNow();
});
// the dashboard's sign-in, when it's in this browser (same github.io origin)
function dashboardSignin() {
  try {
    const token = JSON.parse(localStorage.getItem("ps_token") || "null");
    const repo = JSON.parse(localStorage.getItem("ps_repo") || "null");
    return token && token !== "demo" ? {token, repo: repo || "giraffeo182/PokeSniper"} : null;
  } catch { return null; }
}
async function connect(token, repo) {
  COL.sync = {token: token.trim(), repo: repo.trim().replace(/^https:\/\/github\.com\//, "").replace(/\.git$/, "").replace(/\/$/, "")};
  try {
    const r = await ghApi("");
    if (!r.permissions?.push) throw new Error("This token can read the repo but can't save to it. It needs Contents: Read and write.");
  } catch (e) {
    COL.sync = null;
    throw e.status === 401 ? new Error("GitHub didn't accept that token. Copy it again; it starts with github_pat_.")
      : e.status === 404 ? new Error(`Can't see ${repo}. Check the name, and that the token has access to it.`) : e;
  }
  store.set("sync", COL.sync);
  await syncNow();
  rerender();
}
const ago = t => { const m = Math.round((Date.now() - t) / 60e3); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`; };
function syncText() {
  if (COL.error) return COL.error;
  if (COL.state === "Syncing…") return "Syncing…";
  const waiting = Object.keys(COL.pending).length;
  return waiting ? `${plural(waiting, "change")} waiting to sync` : COL.at ? `Synced ${ago(COL.at)}` : "Not synced yet";
}
function showSyncState() {
  const el = $("#syncstate");
  if (el) { el.textContent = syncText(); el.classList.toggle("err", !!COL.error); }
}
function syncPanel() {
  if (COL.sync) return `<div class="panel"><div><b>Synced with Card Counter</b> <span class="muted">· ${esc(COL.sync.repo)}</span></div>
      <div class="muted ${COL.error ? "err" : ""}" id="syncstate">${esc(syncText())}</div>
      <div class="links"><button class="btn" id="sync-now">Sync now</button><button class="btn" id="sync-off">Stop syncing</button></div></div>`;
  const dash = dashboardSignin();
  return `<div class="panel"><div><b>Saved on this phone only</b></div>
      <div class="muted">Sync with Card Counter in PokeSniper to back it up and see the same collection on the dashboard.</div>
      ${dash ? `<div class="links"><button class="btn primary" id="sync-dash">Use the dashboard's sign-in</button></div>` : ""}
      ${dash ? "" : `<div class="links"><button class="btn primary" id="sync-open">Sign in to sync</button></div>`}
      <details id="sync-form" class="${dash ? "" : "solo"}"><summary>${dash ? "Or sign in with a token" : "Sign in with a token"}</summary>
        <div class="form">
          <input id="sync-repo" value="giraffeo182/PokeSniper" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Repo">
          <input id="sync-token" type="password" placeholder="github_pat_…" autocomplete="off" aria-label="Token">
          <button class="btn primary" id="sync-go">Sync</button>
          <div class="note">The token the dashboard signs in with (Contents: Read and write on PokeSniper). It's kept on this device only.</div>
          <div class="note err" id="sync-err"></div>
        </div></details></div>`;
}

/* ---- when prices were last updated, and fetching new ones now */
// "Refresh now" starts the same prices-only run as the dashboard's Refresh
// prices button (scan.yml in the runner repo, which republishes Cardex's data
// at the end), watches it, then loads the new prices. It needs a sign-in:
// Cardex's, or the dashboard's in this browser. Without one it only checks
// for prices newer than the ones on the phone.
const PR = {busy: false, text: ""};
const WORKFLOW = "scan.yml";
const sleep = ms => new Promise(r => setTimeout(r, ms));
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
    <button class="btn" data-refresh>Refresh now</button></div></div>`;
function renderPriceBar() {
  const at = D?.raw.prices;
  for (const el of document.querySelectorAll("[data-price-age]")) {
    el.textContent = PR.busy ? PR.text : at ? `Updated ${priceAt(at)} · ${since(at)}` : "Not fetched yet";
    el.classList.toggle("warn", !PR.busy && !!at && Date.now() - Date.parse(at) > 36 * 3600e3);
    el.title = "TCGplayer's market prices. They put out new ones once a day, about 4pm Eastern.";
  }
  for (const b of document.querySelectorAll("[data-refresh]")) { b.disabled = PR.busy; b.textContent = PR.busy ? "Refreshing…" : "Refresh now"; }
}
setInterval(renderPriceBar, 60e3);
function prStep(text) { PR.text = text; renderPriceBar(); }

async function ghAs(who, path, opts = {}) {
  const r = await fetch(`https://api.github.com${path}`, {
    method: opts.method || "GET", cache: "no-store",
    headers: {Authorization: `Bearer ${who.token}`, Accept: "application/vnd.github+json",
              ...(opts.body ? {"Content-Type": "application/json"} : {})},
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (!r.ok) {
    const e = new Error((await r.json().catch(() => ({}))).message || `GitHub said ${r.status}`);
    e.status = r.status;
    throw e;
  }
  return r.status === 204 ? null : r.json();
}
// settings.json's runner_repo: the repo whose Actions run the scans
async function runnerRepo(who) {
  try {
    const f = await ghAs(who, `/repos/${who.repo}/contents/settings.json`);
    const text = new TextDecoder().decode(Uint8Array.from(atob(f.content.replace(/\s/g, "")), ch => ch.charCodeAt(0)));
    return (JSON.parse(text).runner_repo || "").trim() || who.repo;
  } catch { return who.repo; }
}
async function pricesRun(who, runner, test) {
  const r = await ghAs(who, `/repos/${runner}/actions/workflows/${WORKFLOW}/runs?event=workflow_dispatch&per_page=10`);
  return r.workflow_runs.find(x => x.display_title === "Refresh prices" && test(x)) || null;
}
// resume: {runner, id} of a refresh this phone started before it was closed
async function refreshPrices(resume) {
  if (PR.busy) return;
  const who = COL.sync || dashboardSignin(), before = D?.raw.prices;
  PR.busy = true; prStep("Checking for new prices…");
  try {
    if (!who) {
      if (!await checkForUpdate(false, true)) toast("Already up to date. Sign in on Collection to fetch new ones.");
      return;
    }
    let runner = resume?.runner, run = resume ? {id: resume.id} : null;
    if (!run) {
      runner = await runnerRepo(who);
      run = await pricesRun(who, runner, x => x.status !== "completed");   // one going already: wait for it
    }
    if (!run) {
      prStep("Starting a price refresh on GitHub…");
      const clicked = Date.now();
      await ghAs(who, `/repos/${runner}/actions/workflows/${WORKFLOW}/dispatches`, {method: "POST", body: {ref: "main",
        inputs: {etb: "false", hunter: "false", email: "false", hunter_args: "", prices_only: "true"}}});
      for (let i = 0; i < 12 && !run; i++) {         // GitHub doesn't say which run it started
        await sleep(i ? 2500 : 1500);
        run = await pricesRun(who, runner, x => Date.parse(x.created_at) > clicked - 60e3);
      }
      if (!run) throw new Error("GitHub didn't list the refresh. Try again in a minute.");
    }
    store.set("refresh", {runner, id: run.id, at: resume?.at || Date.now()});
    for (const t = Date.now(); Date.now() - t < 15 * 60e3;) {
      run = await ghAs(who, `/repos/${runner}/actions/runs/${run.id}`);
      if (run.status === "completed") break;
      prStep(run.status === "in_progress" ? "Fetching today's prices on GitHub…" : "Waiting for GitHub to start…");
      await sleep(6000);
    }
    if (run.status !== "completed") throw new Error("it's taking a while. The new prices show up here when it's done.");
    if (run.conclusion !== "success") toast("The refresh had a problem. See it on the dashboard's Run tab.");
    prStep("Loading the new prices…");
    for (let i = 0; i < 4; i++) {
      if (await checkForUpdate(false, true) || D?.raw.prices !== before) return;
      await sleep(4000);
    }
    toast("Already up to date: TCGplayer puts out new prices once a day, about 4pm Eastern.");
  } catch (e) {
    toast(e.status === 401 ? "GitHub didn't accept the sign-in. Sign in again on Collection."
      : e.status === 403 || e.status === 404 ? "This sign-in can't start runs: its token needs Actions: Read and write on the runner repo."
      : `Couldn't refresh prices: ${e.message}`);
  } finally {
    PR.busy = false; store.set("refresh", null); renderPriceBar();
  }
}
document.addEventListener("click", e => { if (e.target.closest("[data-refresh]")) refreshPrices(); });

/* ---- the Collection page */
// one value a day (by the prices' date), kept on this phone, for the chart
function recordValue(v) {
  const day_ = (D.raw.prices || new Date().toISOString()).slice(0, 10);
  const h = store.get("history", {});
  if (h[day_] === Math.round(v * 100) / 100) return h;
  h[day_] = Math.round(v * 100) / 100;
  const keys = Object.keys(h).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - 730))) delete h[k];
  store.set("history", h);
  return h;
}
function spark(h) {
  const pts = Object.entries(h).sort(([a], [b]) => a.localeCompare(b));
  if (pts.length < 2) return `<div class="note">Your value is recorded each day you open Cardex, so a chart of it shows up here from tomorrow.</div>`;
  const vs = pts.map(p => p[1]), lo = Math.min(...vs), hi = Math.max(...vs), W = 300, H = 56;
  const xy = pts.map(([, v], i) => `${(i / (pts.length - 1) * W).toFixed(1)},${(H - 4 - (hi > lo ? (v - lo) / (hi - lo) : .5) * (H - 8)).toFixed(1)}`);
  const d = vs[vs.length - 1] - vs[0];
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${xy.join(" ")}"/></svg>
    <div class="note"><span class="${d > 0.004 ? "up" : d < -0.004 ? "down" : ""}">${signed(d)}</span> since ${esc(day(pts[0][0]))}</div>`;
}
function viewCol() {
  const items = COL.data.cards.map(e => ({e, c: D.byKey.get(e.key)}));
  const mine = items.filter(x => x.c);
  let value = 0, copies = 0, paid = 0, paidValue = 0, paidN = 0, best = null;
  for (const {e, c} of mine) {
    const v = (c.p || 0) * e.qty;
    value += v; copies += e.qty;
    const p = paidFor(e);
    paid += p.sum; paidValue += (c.p || 0) * p.n; paidN += p.n;
    if (!best || (c.p || 0) > (best.p || 0)) best = c;
  }
  const pct = COL.data.show_pct ?? 80, gain = paidValue - paid;
  setTitle("Collection", `${plural(copies, "card")} · ${money(value)}`);
  const h = mine.length ? recordValue(value) : {};
  // the sets you've started, most complete first
  const bySet = new Map();
  for (const {c} of mine) bySet.set(c.set, (bySet.get(c.set) || 0) + 1);
  const sets = [...bySet].map(([s, n]) => ({s, n, of: Math.max(s.count, n)})).sort((a, b) => b.n / b.of - a.n / a.of || b.n - a.n);
  const setRow = ({s, n, of}) => `<a class="srow" href="#/set/${esc(s.slug)}">
      <div class="slogo">${s.logo ? `<img src="${esc(s.logo)}" alt="" loading="lazy">` : `<span>${esc(s.code || "")}</span>`}</div>
      <div class="sbody"><div class="hline"><b>${esc(s.name)}</b><span>${n} / ${of}</span></div><div class="meter"><i style="width:${(n / of * 100).toFixed(1)}%"></i></div></div></a>`;
  const hero = !mine.length ? `<div class="empty">Nothing in your collection yet.<br>Tap the <b>+</b> on any card, or <b>Add to collection</b> when it's open.</div>${syncPanel()}` : `
    <div class="total"><div class="k">Collection value</div><div class="v">${money(value)}</div>
      <div class="sub">${plural(copies, "card")}${copies !== mine.length ? ` · ${mine.length.toLocaleString()} different` : ""} · prices ${esc(day(D.raw.prices))}</div>${spark(h)}</div>
    <div class="stats">
      <div class="stat"><div class="k">You paid</div><div class="v">${paidN ? money(paid) : "—"}</div><div class="s">${paidN ? `for ${plural(paidN, "card")}` : "Add it on a card's page"}</div></div>
      <div class="stat"><div class="k">Gain</div><div class="v ${gain > 0.004 ? "up" : gain < -0.004 ? "down" : ""}">${paidN ? signed(gain) : "—"}</div><div class="s">${paidN ? "on the cards with a price paid" : "Value minus what you paid"}</div></div>
      <div class="stat"><div class="k">Card show offer</div><div class="v">${money(value * pct / 100)}</div><div class="s">${pct}% of market</div></div>
      <div class="stat"><div class="k">Top card</div><div class="v">${money(best.p)}</div><div class="s">${esc(best.name)}</div></div>
    </div>
    ${items.length > mine.length ? `<div class="note pad">${plural(items.length - mine.length, "card")} in Card Counter isn't in the catalog, so it isn't counted.</div>` : ""}
    ${syncPanel()}${priceBar()}
    <h2 class="sec">Sets</h2><div class="slist">${sets.slice(0, 4).map(setRow).join("")}
      ${sets.length > 4 ? `<details><summary>All ${sets.length} sets</summary>${sets.slice(4).map(setRow).join("")}</details>` : ""}</div>
    <h2 class="sec">Your cards</h2>`;
  cardList({hero, base: mine.map(x => x.c), kind: "col", placeholder: "Search your cards", showSet: () => true, filters: false, empty: ""});
  if (!mine.length) for (const id of ["#count", "#grid", ".tools"]) $(id)?.classList.add("hidden");
  main.onclick = async e => {
    const t = e.target;
    if (t.closest("#sync-now")) return syncNow();
    if (t.closest("#sync-open")) { $("#sync-form").open = true; t.closest(".links").remove(); return $("#sync-token").focus(); }
    if (t.closest("#sync-off")) {
      if (!confirm("Stop syncing on this device? Your collection stays here, and on GitHub as it is now.")) return;
      COL.sync = null; COL.at = 0; COL.error = ""; store.set("sync", null); return rerender();
    }
    const dash = t.closest("#sync-dash"), go = t.closest("#sync-go");
    if (!dash && !go) return;
    const err = $("#sync-err"), btn = dash || go;
    const who = dash ? dashboardSignin() : {token: $("#sync-token").value, repo: $("#sync-repo").value};
    if (!who.token.trim()) { err.textContent = "Paste your token first."; return; }
    btn.disabled = true; btn.textContent = "Signing in…";
    try { await connect(who.token, who.repo); toast("Synced with Card Counter"); }
    catch (x) { btn.disabled = false; btn.textContent = dash ? "Use the dashboard's sign-in" : "Sync"; if (err) err.textContent = x.message; else toast(x.message); }
  };
}

/* ---- in a card's close-up */
function ownBox(c) {
  const e = owned(c);
  if (!e) return `<button class="btn primary wide" id="own-add">${ICON.plus} Add to collection</button>`;
  const many = e.qty > 1;
  return `<div class="ownbox">
      <div class="ownrow"><div class="qty"><button id="own-minus" aria-label="One fewer">−</button><b>${e.qty}</b><button id="own-plus" aria-label="One more">+</button></div>
        <span class="muted">${many ? "What each one cost" : "What it cost"}</span></div>
      <div class="copies">${e.copies.map((v, i) => `<div class="copy"><label class="paid"><span>${many ? `Copy ${i + 1}` : "Paid"}</span><span class="field">$<input data-copy="${i}" inputmode="decimal" placeholder="0.00" value="${v != null ? v.toFixed(2) : ""}"></span></label>${
        many ? `<button class="copyx" data-copy-del="${i}" aria-label="Take out copy ${i + 1}">${ICON.x}</button>` : ""}</div>`).join("")}</div>
      <div class="note" id="own-note">${ownNote(c)}</div></div>`;
}
function ownNote(c) {
  const e = owned(c), p = paidFor(e), gain = (c.p || 0) * p.n - p.sum;
  return `In your collection · worth ${money((c.p || 0) * e.qty)}${p.n ? ` · paid ${money(p.sum)}${p.n < e.qty ? ` for ${p.n} of ${e.qty}` : ""} · <span class="${gain >= 0 ? "up" : "down"}">${signed(gain)}</span>` : ""}`;
}

/* ================================================================ close-up */
const sheet = $("#sheet");
const CONDS = [["NM", "Near Mint"], ["LP", "Lightly Played"], ["MP", "Moderately Played"], ["HP", "Heavily Played"], ["DMG", "Damaged"]];
let sheetCard = null;

function openCard(c) {
  sheetPushed = true;
  location.hash = `${CUR.path}?c=${c.id}`;
}
function closeCard() {
  if (sheetPushed) history.back();
  else location.replace("#" + CUR.path);
}
function stepCard(d) {
  const i = CUR.shown.indexOf(sheetCard), next = CUR.shown[i + d];
  if (i >= 0 && next) location.replace(`#${CUR.path}?c=${next.id}`);
}
function syncSheet(id) {
  const c = id && D.byId.get(+id);
  if (!c) {
    if (!sheet.classList.contains("hidden")) { sheet.classList.add("hidden"); document.body.classList.remove("locked"); }
    sheetCard = null;
    return;
  }
  if (sheetCard === c) return;
  sheetCard = c;
  sheet.classList.remove("hidden");
  document.body.classList.add("locked");
  drawSheet(c);
  sheet.scrollTop = 0;
}
function drawSheet(c) {
  const i = CUR.shown.indexOf(c), n = CUR.shown.length;
  const s = c.set;
  const base = c.of >= 0 ? D.cards[c.of] : null;
  const mons = c.dex.map(x => D.mons.get(x)).filter(Boolean);
  const plain = c.name.replace(/\(([^)]*)\)|\[([^\]]*)\]/g, "").replace(/\s+/g, " ").trim();
  const ebay = `https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(`${plain} ${String(c.num).split("/")[0]} ${s.name}`)}&LH_Sold=1&LH_Complete=1`;
  sheet.innerHTML = `<header class="bar">
      <button class="icon" id="sx" aria-label="Close">${ICON.prev}</button>
      <div class="ttl"><b>${esc(c.name)}</b><span>${esc(s.name)}</span></div>
      ${i >= 0 ? `<button class="icon" id="sp" aria-label="Previous card" ${i > 0 ? "" : "disabled style='opacity:.3'"}>${ICON.prev}</button>
      <span class="step">${(i + 1).toLocaleString()} / ${n.toLocaleString()}</span>
      <button class="icon" id="sn" aria-label="Next card" ${i < n - 1 ? "" : "disabled style='opacity:.3'"}>${ICON.next}</button>` : ""}
    </header>
    <div class="body">
      <div class="big" id="big"><img src="${cardImg(c.id)}" alt=""><img class="hi" src="${cardImg(c.id, "in_1000x1000")}" alt="${esc(c.name)}" onload="this.classList.add('ready')"></div>
      <div class="info">
        <h2>${esc(c.name)}</h2>
        <div class="sub">${[c.num, c.r || "No rarity", c.v].filter(Boolean).map(esc).join(" · ")}</div>
        <a class="setl" href="#/set/${esc(s.slug)}">${s.logo ? `<img src="${esc(s.logo)}" alt="">` : ""}<span>${esc(s.name)} · ${esc(day(c.date))}</span></a>
        ${base ? `<div class="note">Reprint of <a href="#/set/${esc(base.set.slug)}?c=${base.id}" style="text-decoration:underline">${esc(base.name)} ${esc(base.num)}</a> from ${esc(base.set.name)}</div>` : ""}
        ${c.ntl ? `<div class="note">Not tournament legal</div>` : ""}
        <div class="price"><b>${money(c.p)}</b><span class="muted">market${c.p != null ? ", Near Mint" : ""}</span></div>
        <div id="ownbox">${ownBox(c)}</div>
        <div id="conds"><div class="note">Loading prices by condition…</div></div>
        ${mons.length ? `<div class="monrow">${mons.map(m => `<a class="mon" href="#/mon/${m.n}"><img src="${sprite(m.n)}" alt="">${esc(m.name)}<span>${m.count}</span></a>`).join("")}</div>` : ""}
        <div class="links">
          <a class="btn" href="https://www.tcgplayer.com/product/${c.id}" target="_blank" rel="noopener">TCGplayer ↗</a>
          <a class="btn" href="${esc(ebay)}" target="_blank" rel="noopener">eBay sold ↗</a>
        </div>
      </div>
    </div>`;
  condFor(c).then(p => { if (sheetCard === c) $("#conds").innerHTML = condTable(p); });
}
function condTable(p) {
  if (p == null) return `<div class="note">Couldn't load prices by condition. Check your connection.</div>`;
  const v = p.v || {};
  const kinds = Object.keys(v).sort((a, b) => /reverse/i.test(a) - /reverse/i.test(b) || a.localeCompare(b));
  if (!kinds.length) return p.at ? `<div class="note">No TCGplayer sales in the last month, so no prices by condition.</div>`
    : `<div class="note">No prices by condition for this card yet.</div>`;
  const rows = CONDS.filter(([k]) => kinds.some(x => v[x][k])).map(([k, name]) => `<tr><td>${name}</td>${kinds.map(x => {
    const q = v[x][k];
    return q ? `<td><b>${money(q[0])}</b><span class="s">${Number(q[1]).toLocaleString()} sold</span></td>` : `<td class="none">—</td>`;
  }).join("")}</tr>`).join("");
  return `<table class="conds"><thead><tr><th>Condition</th>${kinds.map(x => `<th>${esc(x)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>
    <div class="note">TCGplayer market price by condition and copies sold in the last 30 days, as of ${esc(day(p.at))}</div>`;
}
sheet.addEventListener("click", e => {
  const c = sheetCard, have = c && owned(c);
  if (e.target.closest("#own-add")) return setOwned(c, [null]);
  if (e.target.closest("#own-plus")) {
    setOwned(c, [...have.copies, null]);
    return $(`#ownbox [data-copy="${have.copies.length - 1}"]`)?.focus();      // straight to what it cost
  }
  const x = e.target.closest("[data-copy-del]");
  if (x || e.target.closest("#own-minus")) {
    const was = have.copies, i = x ? +x.dataset.copyDel : was.length - 1, paid = was[i];
    setOwned(c, was.filter((_, j) => j !== i));
    if (was.length === 1 || paid != null) toast(was.length === 1 ? `Took out ${c.name}` : `Took out the ${money(paid)} copy`, () => setOwned(c, was));
    return;
  }
  if (e.target.closest("#sx")) return closeCard();
  if (e.target.closest("#sp")) return stepCard(-1);
  if (e.target.closest("#sn")) return stepCard(1);
  const a = e.target.closest("a[href^='#/']");
  if (a) { forward = true; }
});
sheet.addEventListener("change", e => {
  const i = e.target.dataset.copy, have = sheetCard && owned(sheetCard);
  if (i == null || !have) return;
  const n = parseFloat(e.target.value.replace(/[^0-9.]/g, "")), v = isFinite(n) ? Math.round(n * 100) / 100 : null;
  e.target.value = v != null ? v.toFixed(2) : "";
  setOwned(sheetCard, have.copies.map((old, j) => j === +i ? v : old), true);
});
sheet.addEventListener("keydown", e => { if (e.target.dataset.copy != null && e.key === "Enter") e.target.blur(); });
document.addEventListener("keydown", e => {
  if (sheet.classList.contains("hidden") || e.target.matches("input, select")) return;
  if (e.key === "Escape") closeCard();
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

function toast(text, undo) {
  for (const old of document.querySelectorAll(".toast")) old.remove();
  const t = document.createElement("div");
  t.className = "toast";
  t.innerHTML = `<span>${esc(text)}</span>${undo ? `<button>Undo</button>` : ""}`;
  if (undo) t.querySelector("button").onclick = () => { t.remove(); undo(); };
  document.body.append(t);
  setTimeout(() => t.remove(), undo ? 4000 : Math.max(2400, text.length * 55));
}

if ("serviceWorker" in navigator && !LOCAL) navigator.serviceWorker.register("sw.js").catch(() => {});
boot();
loadChangelog();
{ const r = store.get("refresh", null); if (r && Date.now() - r.at < 20 * 60e3) refreshPrices(r); }
