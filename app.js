/*
 * Cardex: every Pokémon card, every set, with prices. Built to be quick on a
 * phone: one data file (dex.json, built by build_dex.py in PokeSniper) holds
 * every card, so after the first load nothing but pictures comes off the
 * network. It's kept in the browser's cache and checked for new prices in the
 * background.
 *
 * Pages live in the address's #: #/sets, #/set/<slug>, #/dex, #/mon/<number>,
 * #/search, and ?c=<TCGplayer id> for a card's close-up, so the phone's back
 * button does what you'd expect.
 */
"use strict";

const REPO = "giraffeo182/cardex";
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
const DATA = LOCAL ? "data/" : `https://raw.githubusercontent.com/${REPO}/data/`;
const DATA_CACHE = "cardex-data";

const $ = (s, el = document) => el.querySelector(s);
const main = $("#main");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const fold = s => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[’`]/g, "'").toLowerCase();
const money = v => v == null ? "—" : "$" + v.toLocaleString("en-US", {minimumFractionDigits: 2, maximumFractionDigits: 2});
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
  }));
  const bySet = sets.map(() => []), byDex = new Map(), repsOf = new Map(), byId = new Map();
  for (const c of cards) {
    bySet[c.set.i].push(c);
    byId.set(c.id, c);
    if (!c.date) c.date = c.set.date;
    for (const n of c.dex) { if (!byDex.has(n)) byDex.set(n, []); byDex.get(n).push(c); }
    if (c.of >= 0) { if (!repsOf.has(c.of)) repsOf.set(c.of, []); repsOf.get(c.of).push(c); }
  }
  // a Pokémon's cards oldest first; sort is stable so a set keeps its order
  for (const list of byDex.values()) list.reverse().sort((a, b) => a.date.localeCompare(b.date));
  const mons = new Map();
  for (const g of doc.gens) for (const [n, name, count] of g.mons) mons.set(n, {n, name, count, gen: g.gen, region: g.region});
  D = {raw: doc, sets, bySlug, cards, bySet, byDex, repsOf, byId, mons, gens: doc.gens, eras: doc.eras};
}
// the text a search looks through, made once per card when first needed
const hay = c => c._q || (c._q = fold(`${c.name} ${c.num} ${c.set.name} ${c.set.code || ""} ${c.r} ${short(c.r)} ${c.v}`));
const nameHay = c => c._n || (c._n = fold(`${c.name} ${c.v}`));

async function openCache() { try { return await caches.open(DATA_CACHE); } catch { return null; } }

async function boot() {
  const cache = await openCache();
  const hit = cache && await cache.match(DATA + "dex.json").catch(() => null);
  if (hit) {
    try { setData(await hit.json()); route(); } catch { D = null; }
  }
  checkForUpdate(!D);
}
async function checkForUpdate(first) {
  lastCheck = Date.now();
  try {
    const r = await fetch(DATA + "dex.json", {cache: "no-cache"});
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const text = await r.text();
    const doc = JSON.parse(text);
    if (D && doc.prices === D.raw.prices && doc.catalog === D.raw.catalog) return;
    const cache = await openCache();
    cache?.put(DATA + "dex.json", new Response(text, {headers: {"content-type": "application/json"}})).catch(() => {});
    const had = !!D;
    setData(doc);
    COND.clear();
    if (had) { rerender(); toast("Prices updated"); } else route();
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
  const kind = ["sets", "set", "dex", "mon", "search"].includes(parts[0]) ? parts[0] : "sets";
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
  if (CUR.io) CUR.io.disconnect();
  const tab = {set: "sets", mon: "dex"}[r.kind] || r.kind;
  for (const a of document.querySelectorAll(".tabs a")) a.classList.toggle("on", a.dataset.tab === tab);
  $("#back").classList.toggle("hidden", !["set", "mon"].includes(r.kind));
  if (r.kind === "set") viewSet(r.arg);
  else if (r.kind === "mon") viewMon(+r.arg);
  else if (r.kind === "dex") viewDex();
  else if (r.kind === "search") viewSearch();
  else viewSets();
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
  main.innerHTML = `<div class="tools"><div class="row">${searchBox("Find a set", f.q)}</div></div><div id="sets"></div>`;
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
    base: list, isRep: c => reps.has(c), kind: "set", placeholder: `Search ${s.name}`, showSet: c => reps.has(c),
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
    empty: `No ${esc(m.name)} cards yet.`,
  });
}
let searchText = "";
function viewSearch() {
  setTitle("Search", "Every card in every set");
  cardList({base: D.cards, kind: "search", placeholder: "Card, number or set", showSet: () => true, search: true});
  const input = $(".tools input");
  if (!input.value && !matchMedia("(pointer: coarse)").matches) input.focus();
}

function cardList({hero = "", base, kind, placeholder, showSet, isRep, search = false, empty = "No cards match."}) {
  const sorts = SORTS[kind];
  const f = CUR.f = MEM.get(CUR.path)?.f || {q: search ? searchText : "", rar: [],
    sort: sorts.some(([v]) => v === store.get("sort." + kind)) ? store.get("sort." + kind) : sorts[0][0]};
  main.innerHTML = `${hero}<div class="tools">
      <div class="row">${searchBox(placeholder, f.q)}<select class="sort" aria-label="Sort">${sorts.map(([v, t]) =>
        `<option value="${v}" ${f.sort === v ? "selected" : ""}>${t}</option>`).join("")}</select></div>
      <div class="chips" id="rar"></div><div class="chips small" id="opts"></div></div>
    <div class="mons hidden" id="monhits"></div><div class="count" id="count"></div><div class="grid" id="grid"></div><div class="more" id="more"></div>`;
  const rep = isRep || (c => c.of >= 0);
  const update = () => {
    const okV = c => OPT.variants || !c.v, okN = c => OPT.ntl || !c.ntl, okR = c => OPT.reprints || !rep(c);
    const words = fold(f.q).split(/\s+/).filter(Boolean);
    const idle = search && !words.length && !f.rar.length;
    // the toggles and their counts, for what's here
    const opts = [["variants", "Variants", base.filter(c => c.v && okN(c) && okR(c)).length],
                  ["reprints", "Reprints", base.filter(c => rep(c) && okV(c) && okN(c)).length],
                  ["ntl", "Not legal", base.filter(c => c.ntl && okV(c) && okR(c)).length]].filter(o => o[2]);
    $("#opts").innerHTML = opts.map(([k, t, n]) => `<button class="chip opt ${OPT[k] ? "on" : ""}" data-opt="${k}">${t}<span class="n">${n.toLocaleString()}</span></button>`).join("");
    $("#opts").classList.toggle("hidden", !opts.length);
    let list = base.filter(c => okV(c) && okN(c) && okR(c));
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
    const by = {
      pd: (a, b) => (b.p ?? -1) - (a.p ?? -1),
      pa: (a, b) => (a.p ?? 1e9) - (b.p ?? 1e9),
      name: (a, b) => a.name.localeCompare(b.name) || a.i - b.i,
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
    const total = list.reduce((t, c) => t + (c.p || 0), 0);
    $("#count").innerHTML = idle ? "" : list.length ? `<b>${plural(list.length, "card")}</b> · ${money(total)} total` : "";
    $("#grid").innerHTML = "";
    CUR.drawn = 0;
    CUR.tile = c => tile(c, showSet(c));
    if (idle) $("#grid").innerHTML = `<div class="empty" style="grid-column: 1 / -1">Type a card's name, number or set. Or pick a rarity above to see every one, like every SIR by price.</div>`;
    else if (!list.length) $("#grid").innerHTML = `<div class="empty" style="grid-column: 1 / -1">${base.length ? "No cards match." : empty}</div>`;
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
    const b = e.target.closest("[data-opt]");
    if (!b) return;
    OPT[b.dataset.opt] = !OPT[b.dataset.opt]; store.set("opts", OPT); update();
  };
  $("#grid").onclick = e => {
    const b = e.target.closest("[data-i]");
    if (b) openCard(D.cards[+b.dataset.i]);
  };
  CUR.io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) drawMore(); }, {rootMargin: "900px"});
  CUR.io.observe($("#more"));
  update();
  stickyShadow();
}
// where the list starts, to scroll back to after changing a filter
const scrollTop = () => { const h = $(".hero"); return h ? h.offsetHeight : 0; };
function tile(c, withSet) {
  return `<button class="card" data-i="${c.i}"><div class="art"><img src="${cardImg(c.id)}" alt="" loading="lazy" decoding="async"></div>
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
  if (e.target.closest("#sx")) return closeCard();
  if (e.target.closest("#sp")) return stepCard(-1);
  if (e.target.closest("#sn")) return stepCard(1);
  const a = e.target.closest("a[href^='#/']");
  if (a) { forward = true; }
});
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

function toast(text) {
  const t = document.createElement("div");
  t.className = "toast"; t.textContent = text;
  document.body.append(t);
  setTimeout(() => t.remove(), 2400);
}

if ("serviceWorker" in navigator && !LOCAL) navigator.serviceWorker.register("sw.js").catch(() => {});
boot();
