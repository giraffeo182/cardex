/*
 * Cardex's search: finds cards from what you'd call them. "grovyle leaf" is
 * every Grass type Grovyle, "lycanroc illustration rare" its IRs.
 *
 * What's typed is cut into words, and each stretch of them can be read more
 * than one way: a phrase from LEXICON below (a type, a rarity, a stage, an
 * era...), words in a card's name or set, or its number. A card is found when
 * its readings cover everything typed, so "dark charizard" is Dark Charizard
 * and the Darkness type Charizards too. A word that's nothing at all is taken
 * for a typo of the nearest one that is.
 *
 * Search.use(D) when the cards change (app.js's D), then Search.find(text, cards, off).
 */
"use strict";

const Search = (() => {
  // the cards, how they're spoken of in the tests below, and what's been worked
  // out about them so far
  let D = null, F = [], names, sets, species, codes, lexWords, masks, texts;

  /* ------------------------------------------------------------ words */
  const plain = s => String(s ?? "").replace(/♀/g, " f ").replace(/♂/g, " m ").replace(/δ/gi, " delta species ").replace(/[☆★]/g, " star ")
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\bnidoran\W+(?:(female|girl)|male|boy)\b/g, (_, she) => `nidoran ${she ? "f" : "m"}`);
  const NOT_WORDS = new Set(["and"]);         // dropped, here and there: "sun and moon" is "Sun & Moon"
  // (a / stays only in a number: "4/102", "tg05/tg30", "/102")
  const split = s => s.replace(/['\u2019`.]/g, "").split(/[^a-z0-9/]+/).flatMap(w => /^([a-z]*\d+[a-z]?)?\/[a-z]*\d+$/.test(w) ? [w] : w.split("/")).filter(w => w && !NOT_WORDS.has(w));
  const THEIRS = {drowsee: "drowzee", exeggcutor: "exeggutor"};      // TCGplayer's own typos
  // a name's words, and the other ways to write some: "rocket" for Rocket's, "hooh"
  function wordsOf(text) {
    const s = plain(text), out = new Set(split(s.replace(/\//g, " ")));
    for (const w in THEIRS) if (out.has(w)) out.add(THEIRS[w]);
    for (const m of s.matchAll(/([a-z0-9]+)['\u2019`]s\b/g)) out.add(m[1]);
    for (const m of s.matchAll(/[a-z0-9']+(?:-[a-z0-9']+)+/g)) out.add(m[0].replace(/[-']/g, ""));
    return out;
  }
  // 088 -> 88, TG05 -> tg5
  const trim = n => n.trim().toLowerCase().replace(/^([a-z]*)0+(?=\d)/, "$1");

  /* ------------------------------------------------------------ what a card can be called */
  const TRAINER = new Set(["Supporter", "Item", "Stadium", "Tool", "Technical Machine", "Trainer"]);
  const TYPES = {Grass: ["grass", "leaf"], Fire: ["fire"], Water: ["water"], Lightning: ["lightning", "electric"], Psychic: ["psychic"],
    Fighting: ["fighting"], Darkness: ["darkness", "dark"], Metal: ["metal", "steel"], Fairy: ["fairy"], Dragon: ["dragon"], Colorless: ["colorless", "normal"]};
  // only with "type" after it
  const TYPES_TOO = {Grass: ["bug", "green"], Fire: ["red"], Water: ["ice", "blue"], Lightning: ["thunder", "yellow"], Psychic: ["ghost", "purple"], Fighting: ["rock", "ground"],
    Darkness: ["black"], Metal: ["silver"], Colorless: ["flying", "white", "colourless"]};
  const REGIONS = ["kanto", "johto", "hoenn", "sinnoh", "unova", "kalos", "alola", "galar", "paldea"];
  const BABIES = new Set([172, 173, 174, 175, 236, 238, 239, 240, 298, 360, 406, 433, 438, 439, 440, 446, 447, 458, 848]);
  const EEVEES = new Set([134, 135, 136, 196, 197, 470, 471, 700]);
  const STARTERS = [1, 152, 252, 387, 495, 650, 722, 810, 906];                // nine in a row from each
  const ERAS = {"Mega Evolution": ["mega evolution", "me", "mega"], "Scarlet & Violet": ["scarlet violet", "sv"], "Sword & Shield": ["sword shield", "swsh"],
    "Sun & Moon": ["sun moon", "sm"], "XY": ["xy"], "Black & White": ["black white", "bw"], "HeartGold & SoulSilver": ["heartgold soulsilver", "heart gold soul silver", "hgss"],
    "Platinum": ["platinum"], "Diamond & Pearl": ["diamond pearl", "dp"], "POP Series": ["pop series", "pop"], "EX": ["ex"], "e-Card": ["e card", "ecard", "e reader", "ereader"],
    "Neo": ["neo"], "Gym": ["gym"], "Base": ["base"]};
  const ONLY_WITH_ERA = new Set(["mega", "ex", "base", "me"]);
  const WOTC = new Set(["Base", "Gym", "Neo", "e-Card"]);
  const MODERN = new Set(["Scarlet & Violet", "Mega Evolution"]), RAINBOWS = new Set(["Sword & Shield", "Sun & Moon"]);

  const is = (...r) => { const s = new Set(r); return c => s.has(c.r); };
  const beyond = c => { const m = /^0*(\d+)\/0*(\d+)$/.exec(c.num); return !!m && +m[1] > +m[2]; };
  const alt = f => /\balternat/.test(f.notes);
  // TCGplayer calls Sun & Moon's and Sword & Shield's rainbow and gold cards
  // Secret Rare alike: the rainbow ones are Pokémon and Supporters, the gold ones the rest
  const rainbow = (c, f) => c.r === "Rainbow Rare" || (c.r === "Secret Rare" && RAINBOWS.has(c.set.era) && !alt(f) && (/\b(GX|VMAX|VSTAR)$/.test(f.name) || f.kinds.has("Supporter")));
  const gold = (c, f) => ["Hyper Rare", "Mega Hyper Rare", "Mega Ultra Rare"].includes(c.r)
    || (c.r === "Secret Rare" && ["Sword & Shield", "Sun & Moon", "XY", "Black & White"].includes(c.set.era) && !alt(f) && !/\bVMAX$/.test(f.name) && !f.kinds.has("Supporter"));
  const goldStar = (c, f) => c.dex.length > 0 && /\bStar$/.test(f.name) && !/Prism Star$/.test(f.name);
  const SIR = is("Special Illustration Rare", "Special Art Rare"), IR = is("Illustration Rare", "Art Rare");
  const printed = letters => c => !!c.fin && c.fin.some(([k]) => letters.includes(k));

  // [what it's called here, the ways to say it, the test, and more:
  //  own: the word isn't looked for in sets' names too ("charizard ex" isn't every Charizard of the EX sets)
  //  fin: the versions of the card it means, to show the price of
  //  lang: not in English, so those are let in]
  // test: (the card as app.js has it, f: {name: without its notes, notes, kinds: its types or what else it is, stage})
  const LEXICON = [
    ...Object.entries(TYPES).flatMap(([t, say]) => [
      [`${t} type`, say, (c, f) => f.kinds.has(t), {own: 1}],
      [`${t} type`, [...say, ...(TYPES_TOO[t] || [])].map(w => `${w} type`), (c, f) => f.kinds.has(t)]]),
    // what kind of card
    ["Trainer", ["trainer", "trainer card"], (c, f) => [...f.kinds].some(k => TRAINER.has(k)), {own: 1}],
    ["Supporter", ["supporter", "supporter card"], (c, f) => f.kinds.has("Supporter"), {own: 1}],
    ["Item", ["item", "item card"], (c, f) => f.kinds.has("Item"), {own: 1}],
    ["Stadium", ["stadium", "stadium card"], (c, f) => f.kinds.has("Stadium"), {own: 1}],
    ["Pokémon Tool", ["tool", "pokemon tool"], (c, f) => f.kinds.has("Tool"), {own: 1}],
    ["Technical Machine", ["technical machine", "tm"], (c, f) => f.kinds.has("Technical Machine"), {own: 1}],
    ["Energy", ["energy", "energies", "energy card"], (c, f) => f.energy, {own: 1}],
    ["Basic Energy", ["basic energy", "basic energies"], (c, f) => f.kinds.has("Basic Energy")],
    ["Special Energy", ["special energy", "special energies"], (c, f) => f.kinds.has("Special Energy")],
    ["Basic", ["basic", "basic pokemon"], (c, f) => f.stage === "Basic", {own: 1}],
    ["Stage 1", ["stage 1", "stage one", "stage1"], (c, f) => f.stage === "Stage 1"],
    ["Stage 2", ["stage 2", "stage two", "stage2"], (c, f) => f.stage === "Stage 2"],
    ["Baby Pokémon", ["baby", "babies", "baby pokemon"], c => c.dex.some(n => BABIES.has(n))],
    ["Eeveelutions", ["eeveelution", "eevee evolution"], c => c.dex.some(n => EEVEES.has(n))],
    ["Starters", ["starter", "starter pokemon"], c => c.dex.some(n => STARTERS.some(s => n >= s && n < s + 9)), {own: 1}],
    // the special ones
    ["ex", ["ex"], (c, f) => /\b(ex|EX)$/.test(f.name), {own: 1}],
    ["GX", ["gx"], (c, f) => /\bGX$/i.test(f.name), {own: 1}],
    ["V", ["v", "pokemon v"], (c, f) => /[^-]\bV$/.test(f.name), {own: 1}],
    ["VMAX", ["vmax", "v max"], (c, f) => /\bVMAX$/i.test(f.name), {own: 1}],
    ["VSTAR", ["vstar", "v star"], (c, f) => /\bVSTAR$/i.test(f.name), {own: 1}],
    ["V-UNION", ["v union", "vunion"], (c, f) => /\bV-UNION/i.test(f.name), {own: 1}],
    ["TAG TEAM", ["tag team", "tagteam"], (c, f) => / & /.test(f.name) && /\bGX$/i.test(f.name)],
    ["Mega", ["mega", "mega pokemon"], (c, f) => /(^|& )(M|Mega) /.test(f.name) && c.dex.length > 0, {own: 1}],
    ["BREAK", ["break"], (c, f) => /\bBREAK$/.test(f.name), {own: 1}],
    ["LV.X", ["lvx", "lv x", "level x", "lvl x"], (c, f) => /\bLV\.?\s?X$/i.test(f.name), {own: 1}],
    ["LEGEND", ["legend"], (c, f) => /\bLEGEND$/i.test(f.name) && c.dex.length > 0, {own: 1}],
    ["Prime", ["prime"], (c, f) => /\bprime\b/.test(f.notes), {own: 1}],
    ["Gold Star", ["gold star", "goldstar", "star"], goldStar],
    ["Prism Star", ["prism star", "prism"], (c, f) => /Prism Star$/.test(f.name) || c.r === "Prism Rare"],
    ["Crystal type", ["crystal", "crystal type"], c => ["skyridge", "aquapolis"].includes(c.set.slug) && c.dex.length > 0 && beyond(c)],
    ["Delta Species", ["delta species", "delta", "delta type"], (c, f) => /\bdelta species\b/.test(f.notes)],
    ["Radiant", ["radiant", "radiant rare", "kagayaku"], (c, f) => ["Radiant Rare", "Kagayaku"].includes(c.r) || /^Radiant /.test(f.name)],
    ["Amazing Rare", ["amazing", "amazing rare"], is("Amazing Rare")],
    ["ACE SPEC", ["ace spec", "acespec", "ace spec rare"], is("ACE SPEC Rare", "Rare Ace", "ACE Rare")],
    // rarities, in English and Japanese
    ["Illustration Rare", ["illustration rare", "ir", "art rare", "ar", "illus rare"], IR],
    ["Special Illustration Rare", ["special illustration rare", "special illustration", "sir", "special art rare", "sar", "special art"], SIR],
    ["Illustration Rares", ["illustration", "illustration art"], c => IR(c) || SIR(c)],
    ["Full art", ["full art", "fullart", "fa", "full art rare"], (c, f) => /full art/.test(f.notes) || (c.r === "Ultra Rare" && MODERN.has(c.set.era)) || c.r === "Super Rare"],
    ["Alt art", ["alt art", "alternate art", "alternative art", "alt", "alternate full art", "alt full art", "altart"], (c, f) => alt(f) || SIR(c)],
    ["Ultra Rare", ["ultra rare", "ur", "ultra"], is("Ultra Rare")],
    ["Super Rare", ["super rare", "sr"], is("Super Rare", "Super Rare Holo")],
    ["Secret Rare", ["secret rare", "secret"], (c, f) => c.r === "Secret Rare" || c.r === "Shiny Secret Rare" || beyond(c) || /\bsecret\b/.test(f.notes)],
    ["Rainbow Rare", ["rainbow rare", "rainbow"], rainbow],
    ["Gold", ["gold", "gold rare", "gold card", "golden"], gold],
    ["Hyper Rare", ["hyper rare", "hr", "hyper"], (c, f) => /^(Mega )?Hyper Rare$/.test(c.r) || rainbow(c, f)],
    ["Mega Hyper Rare", ["mega hyper rare", "mhr", "mega hyper", "mega ultra rare", "mur"], is("Mega Hyper Rare", "Mega Ultra Rare")],
    ["Mega Attack Rare", ["mega attack rare", "mega attack"], is("Mega Attack Rare")],
    ["Black White Rare", ["black white rare", "bwr"], is("Black White Rare")],
    ["Double Rare", ["double rare", "rr"], is("Double Rare")],
    ["Triple Rare", ["triple rare", "rrr"], is("Triple Rare")],
    ["Character Rare", ["character rare", "chr", "character super rare", "csr", "character art"], c => /^Character/.test(c.r) || /^TG/.test(c.num)],
    ["Trainer Gallery", ["trainer gallery", "tg"], c => /^TG\d/.test(c.num)],
    ["Galarian Gallery", ["galarian gallery", "gg"], c => /^GG\d/.test(c.num)],
    ["Radiant Collection", ["radiant collection", "rc"], c => /^RC\d/.test(c.num)],
    ["Shiny", ["shiny", "shinies", "shiny rare", "shiny pokemon", "shiny holo rare", "shiny holo"], (c, f) => /^(Shiny|Shining)/.test(c.r) || /^Shining /.test(f.name) || /\bshiny\b/.test(f.notes) || goldStar(c, f)],
    ["Shiny Ultra Rare", ["shiny ultra rare", "shiny ultra"], is("Shiny Ultra Rare")],
    ["Holo", ["holo", "holofoil", "holographic", "holo rare", "rare holo", "foil"], c => /\bHolo\b/.test(c.r) || printed("HVF")(c)],
    ["Rare", ["rare"], c => /\bRare\b/.test(c.r), {own: 1}],
    ["Uncommon", ["uncommon", "uc"], is("Uncommon", "Ultra-Rare Uncommon"), {own: 1}],
    ["Common", ["common"], is("Common", "Common Holo", "Ultra-Rare Common"), {own: 1}],
    ["Promo", ["promo", "promo card", "promotional", "black star promo", "black star"], c => c.r === "Promo" || /\bpromos?\b/i.test(c.set.name)],
    // versions
    ["Reverse holo", ["reverse holo", "reverse", "reverse holofoil", "rev holo", "reverse foil", "rh"], printed("R"), {fin: "R"}],
    ["1st Edition", ["1st edition", "first edition", "1st ed", "first ed", "1st"], printed("1F"), {fin: "1F"}],
    ["Stamped", ["stamped", "stamp"], (c, f) => /\bstamp/.test(f.notes)],
    // where and when it's from
    ...Object.entries(ERAS).flatMap(([era, say]) => [
      [`${era} era`, say.filter(w => !ONLY_WITH_ERA.has(w)), c => c.set.era === era, {own: +(era === "XY")}],
      [`${era} era`, say.flatMap(w => [`${w} era`, `${w} series`]), c => c.set.era === era]]),
    ["Vintage", ["vintage", "wotc", "wizards", "wizards of the coast", "wotc era", "vintage era"], c => WOTC.has(c.set.era)],
    ["Trainer Kit", ["trainer kit"], c => /trainer kit/i.test(c.set.name)],
    ...REGIONS.flatMap((r, i) => [
      [`Gen ${i + 1}`, [r, `${r} region`, `gen ${i + 1}`, `gen${i + 1}`, `generation ${i + 1}`], c => c.dex.some(n => D.mons.get(n)?.gen === i + 1)]]),
    ["Japanese", ["japanese", "japan", "jp", "jpn", "jap"], c => !!c.set.jp && !c.set.ww, {lang: 1}],
    ["English", ["english", "eng"], c => !c.set.jp, {own: 1}],
    ...["Chinese", "Korean", "Indonesian", "Thai"].map(l => [l, [l.toLowerCase()], c => !!c.x?.l.includes(l), {lang: 1}]),
    ["Other languages", ["other language", "not in english", "foreign"], c => !!c.set.jp, {lang: 1}],
  ].map(([label, say, test, more = {}], n) => ({n, label, say, test, ...more}));
  const PHRASES = new Map();                   // "illustration rare" -> [LEXICON's]
  for (const l of LEXICON) for (const s of l.say) PHRASES.set(s, [...(PHRASES.get(s) || []), l]);
  const LONGEST = Math.max(...[...PHRASES.keys()].map(s => s.split(" ").length));
  // words that say nothing by themselves
  const STOP = new Set(["a", "an", "the", "of", "all", "any", "every", "with", "from", "in", "for", "that", "are", "is", "card", "cards", "pokemon", "pokemons",
    "type", "types", "version", "versions", "show", "me", "find", "ones", "era"]);
  const phrase = s => PHRASES.get(s) || (/[^s]s$/.test(s) ? PHRASES.get(s.slice(0, -1)) : null) || [];

  /* ------------------------------------------------------------ getting ready */
  function use(d) { if (d !== D) { D = d; F = []; names = null; } }
  function ready() {
    if (names) return;
    names = new Map(); sets = new Map(); codes = new Map(); masks = new Map(); texts = new Map();
    const put = (m, w, i) => { const l = m.get(w); if (!l) m.set(w, [i]); else if (l[l.length - 1] !== i) l.push(i); };
    const seen = new Map(), kind = D.raw.kind;
    F = D.cards.map(c => {
      const text = `${c.name} ${c.v}`;
      let s = seen.get(text);
      if (!s) {
        const notes = [...c.name.matchAll(/\(([^)]*)\)|\[([^\]]*)\]/g)].map(m => m[1] || m[2]);
        seen.set(text, s = {words: wordsOf(text), name: c.name.replace(/\(([^)]*)\)|\[([^\]]*)\]/g, "").replace(/\s+/g, " ").trim(), notes: plain([...notes, c.v].join(" · "))});
      }
      for (const w of s.words) put(names, w, c.i);
      const [type = "", stage = ""] = (kind?.k[kind.c[c.i]] || "").split("|");
      const kinds = /Energy|Machine/.test(type) ? [type] : type.split(" ");
      const energy = /Energy$/.test(type);
      if (energy) for (const [t] of Object.entries(TYPES)) if (s.words.has(t.toLowerCase())) kinds.push(t);
      return {name: s.name, notes: s.notes, kinds: new Set(kinds), stage, energy, num: c.num.split("/").map(trim)};
    });
    for (const s of D.sets) {
      for (const w of wordsOf(s.name)) put(sets, w, s.i);
      if (s.code) put(codes, plain(s.code).replace(/[^a-z0-9]/g, ""), s.i);
    }
    // Pokémon that go by one word: it means them, not the sets named after them
    species = new Set();
    for (const m of D.mons.values()) { const w = split(plain(m.name)); if (w.length === 1) species.add(w[0]); }
    lexWords = new Set([...PHRASES.keys()].flatMap(s => s.split(" ")).filter(w => w.length > 3));
  }

  /* ------------------------------------------------------------ what words match */
  // every reading of some words is a mask: a byte per card, 1 where it fits
  const blank = () => new Uint8Array(D.cards.length);
  const fill = (mask, list) => { for (const i of list) mask[i] = 1; };
  const fillSet = (mask, i) => { for (const c of D.bySet[i]) mask[c.i] = 1; };
  function lexMask(l) {
    let m = masks.get(l.n);
    if (!m) { m = blank(); for (const c of D.cards) if (l.test(c, F[c.i])) m[c.i] = 1; masks.set(l.n, m); }
    return m;
  }
  const starting = (map, w) => [...map.keys()].filter(k => k.startsWith(w));
  const singular = w => w.length > 3 && /[^s]s$/.test(w) ? w.slice(0, -1) : null;

  function numberMask(w) {
    const [a, b] = w.split("/").map(trim), year = /^(199[6-9]|20[0-4]\d)$/.test(w), m = blank();
    let any = false;
    for (const c of D.cards) {
      const [n, of = ""] = F[c.i].num;
      if (b !== undefined ? (!a || n === a) && of === b : n === a || (year && c.date.startsWith(w))) any = m[c.i] = 1;
    }
    return any ? m : null;
  }
  // a word in the name, the set or the number. last: it may be only the start
  // of one, still being typed. loose: look harder. null when it's nowhere
  function textMask(w, {last = false, loose = false, own = false} = {}) {
    const key = `${w}|${+last}${+loose}${+own}`;
    if (texts.has(key)) return texts.get(key);
    if (texts.size > 60) texts.clear();
    let m = null;
    const add = f => { m ||= blank(); f(m); };
    if (/\d/.test(w)) m = numberMask(w);
    if (!w.includes("/")) {
      const mon = species.has(w) && !loose;
      // one letter: only N, until there's more
      const alone = mon || (w.length === 1 && names.has(w));
      let inName = names.has(w) ? [w] : [], inSet = sets.has(w) && !mon && !own ? [w] : [];
      if (!alone && (last || loose || !(inName.length || inSet.length || m)) && !/^\d+$/.test(w)) {
        inName = starting(names, w);
        if (!own && (loose || w.length < 3 || ![...species].some(s => s.startsWith(w)))) inSet = starting(sets, w);
      }
      if ((loose || !(inName.length || inSet.length || m)) && w.length > 2 && !/^\d+$/.test(w)) inName = [...names.keys()].filter(k => k.includes(w));
      for (const k of inName) add(m => fill(m, names.get(k)));
      for (const k of inSet) for (const i of sets.get(k)) add(m => fillSet(m, i));
      if (loose || !m) for (const i of codes.get(w) || []) add(m => fillSet(m, i));
      if (!m && !own && sets.has(w)) for (const i of sets.get(w)) add(m => fillSet(m, i));
      if (!m && singular(w)) m = textMask(singular(w), {last, loose, own});
    }
    texts.set(key, m);
    return m;
  }

  /* ------------------------------------------------------------ typos */
  // letters added, left out, wrong or swapped, up to max
  function distance(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let two = null, one = Array.from({length: b.length + 1}, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const row = [i];
      let least = i;
      for (let j = 1; j <= b.length; j++) {
        row[j] = Math.min(one[j] + 1, row[j - 1] + 1, one[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], two[j - 2] + 1);
        least = Math.min(least, row[j]);
      }
      if (least > max) return max + 1;
      [two, one] = [one, row];
    }
    return one[b.length];
  }
  // how it sounds, more or less: "snorlacks" is Snorlax
  const SOUNDS = new Map();
  const sound = w => {
    if (!SOUNDS.has(w)) SOUNDS.set(w, w.replace(/ck?s$|ks/g, "x").replace(/ph/g, "f").replace(/ck/g, "k").replace(/igh/g, "i").replace(/ou|oo/g, "u").replace(/(.)\1/g, "$1"));
    return SOUNDS.get(w);
  };
  // (not "charizard ex", from a set's "Charizard-EX")
  const joined = (a, b) => !!a && !!b && !species.has(a) && a.length > 1 && b.length > 1 && (names.has(a + b) || sets.has(a + b));
  const known = (w, last) => STOP.has(w) || phrase(w).length > 0 || lexWords.has(w) || (last && w.length > 2 && [...lexWords].some(k => k.startsWith(w))) || !!textMask(w, {last});
  function nearest(w, last) {
    if (w.length < 4 || /\d/.test(w)) return null;
    const max = w.length < 6 ? 1 : w.length < 10 ? 2 : 3;
    let best = null, least = 99;
    const look = (k, bonus) => {
      if (k.length < 3) return;
      let d = distance(w, k, max);
      if (last && k.length > w.length) d = Math.min(d, distance(w, k.slice(0, w.length), max) + .3);
      if (w.length > 4 && sound(w) === sound(k)) d = Math.min(d, .4);
      if (d > 1 && k[0] === w[0] && sound(w).length > 3 && sound(k).length > 3) d = Math.min(d, distance(sound(w), sound(k), max) + .4);
      if (d > max + .4) return;
      const score = d + (k[0] === w[0] ? 0 : .6) - bonus;
      if (score < least) { least = score; best = k; }
    };
    for (const k of species) look(k, .5);
    for (const k of lexWords) look(k, .4);
    for (const k of sets.keys()) look(k, .1);
    for (const [k, l] of names) look(k, Math.min(.3, l.length / 1000));
    return best;
  }
  // "charizardvmax": a Pokémon and something else run together
  function apart(w) {
    for (let n = w.length - 1; n > 2; n--) {
      const a = w.slice(0, n), b = w.slice(n);
      if (species.has(a) && (phrase(b).length || (b.length > 2 && names.has(b)))) return [a, b];
    }
    return null;
  }

  /* ------------------------------------------------------------ reading what's typed */
  function read(text) {
    const prices = [];
    let s = plain(text);
    // "under $20", "over 100"
    s = s.replace(/(under|below|less than|cheaper than|up to|at most|<)\s*\$?\s*(\d+(?:\.\d+)?)(?![\d/])/g, (_, w, n) => { prices.push({label: `Under $${n}`, test: c => c.p != null && c.p <= +n}); return " "; })
      .replace(/(over|above|more than|at least|>)\s*\$?\s*(\d+(?:\.\d+)?)(?![\d/])/g, (_, w, n) => { prices.push({label: `Over $${n}`, test: c => c.p != null && c.p >= +n}); return " "; });
    const typing = !/[\s,]$/.test(s), fixed = [];
    let words = split(s).slice(0, 14);
    words = words.flatMap((w, i) => {
      const last = typing && i === words.length - 1;
      // (two words that are one: "leaf green", "pidge ot")
      if (known(w, last) || joined(words[i - 1], w) || joined(w, words[i + 1])) return [w];
      const two = apart(w), near = !two && nearest(w, last);
      if (near) fixed.push([w, near]);
      return two || (near ? [near] : [w]);
    });
    return {words, prices, fixed, typing};
  }

  // Every way to read each stretch of the words: [{i, j, mask, l?}]
  function readings({words, typing}, off, loose) {
    const n = words.length, out = [], lex = [];
    for (let i = 0; i < n; i++) for (let j = i + 1; j <= Math.min(n, i + LONGEST); j++) {
      const s = words.slice(i, j).join(" ");
      let hits = phrase(s);
      // the start of one, still being typed after something else: "lycanroc illus"
      if (!hits.length && typing && j === n && i > 0 && s.length > 2) hits = [...new Set([...PHRASES].filter(([k]) => k.startsWith(s)).flatMap(([, l]) => l))];
      for (const l of hits) lex.push({i, j, l});
    }
    // "special illustration rare" isn't "illustration rare" with a word more
    const on = lex.filter(x => !off.has(x.l.label));
    const inside = (i, j) => on.some(y => i >= y.i && j <= y.j && y.j - y.i > j - i);
    const phrases = on.filter(x => !inside(x.i, x.j));
    for (const x of phrases) out.push({...x, mask: lexMask(x.l)});
    for (let i = 0; i < n; i++) {
      const w = words[i], last = typing && i === n - 1, here = phrase(w), offHere = lex.some(x => i >= x.i && i < x.j && off.has(x.l.label));
      const own = !loose && here.some(l => l.own);
      const mask = textMask(w, {last: last && (n === 1 || !here.length), loose, own});
      if (mask) out.push({i, j: i + 1, mask});
      // a word that says nothing, or part of a phrase that's been switched off
      if ((STOP.has(w) && n > 1 && !inside(i, i + 1)) || (offHere && !mask)) out.push({i, j: i + 1, mask: null});
      if (joined(w, words[i + 1])) out.push({i, j: i + 2, mask: textMask(w + words[i + 1])});
    }
    // a set's whole name, or the start of it: "ex dragon frontiers"
    for (let i = 0; i < n; i++) for (let j = i + 2; j <= n; j++) {
      const s = words.slice(i, j).join(" "), whole = D.sets.filter(x => { const t = x._w ||= split(plain(x.name)).join(" "); return t === s || (typing && j === n && !words.slice(i, j).some(w => species.has(w)) && t.startsWith(s)); });
      if (whole.length) { const mask = blank(); for (const x of whole) fillSet(mask, x.i); out.push({i, j, mask}); }
    }
    return {out, phrases};
  }
  // the cards whose readings cover all n words
  function covered(cards, n, out, tests, skip = -1) {
    const from = Array.from({length: n}, () => []);
    for (const r of out) from[r.i].push(r);
    if (skip >= 0) from[skip].push({i: skip, j: skip + 1, mask: null});
    return cards.filter(c => {
      let at = 1;
      for (let i = 0; i < n; i++) if (at >> i & 1) for (const r of from[i]) if (!r.mask || r.mask[c.i]) at |= 1 << r.j;
      return at >> n & 1 && tests.every(t => t.test(c));
    });
  }

  /* find(text, cards, off): the cards of these it means.
   * off: labels of phrases not to read as one (tapped off).
   * {list, phrases: [{label, on}], fixed: [[typed, read as]], without: "a word that had to be left out",
   *  lang: other languages were asked for, fin: letters of the version asked for, mons: Pokémon in it} */
  function find(text, cards, off = new Set()) {
    ready();
    const q = read(text), n = q.words.length, tests = q.prices.filter(p => !off.has(p.label));
    let {out, phrases} = readings(q, off, false), list = covered(cards, n, out, tests), without = "";
    if (!list.length && n) {
      const more = readings(q, off, true);
      const found = covered(cards, n, more.out, tests);
      if (found.length) { list = found; phrases = more.phrases; }
      // still none: leave out the one word (or phrase) that finds the most like it,
      // but not the Pokémon while there's something else to leave out
      else if (n > 1) {
        const parts = [...phrases.filter(x => x.j - x.i > 1), ...q.words.map((_, i) => ({i, j: i + 1})).filter(w => !phrases.some(x => x.j - x.i > 1 && w.i >= x.i && w.i < x.j))];
        let best = null;
        for (const p of parts) {
          const blanks = Array.from({length: p.j - p.i}, (_, k) => ({i: p.i + k, j: p.i + k + 1, mask: null}));
          const got = covered(cards, n, [...out, ...blanks], tests), mon = p.j - p.i === 1 && species.has(q.words[p.i]);
          if (got.length && (!best || mon < best.mon || (mon === best.mon && got.length < best.got.length))) best = {got, mon, p};
        }
        if (best) { list = best.got; without = q.words.slice(best.p.i, best.p.j).join(" "); phrases = phrases.filter(x => x.i < best.p.i || x.i >= best.p.j); }
      }
    }
    const shown = new Map();
    for (const x of phrases) if (!shown.has(x.l.label) && list.some(c => x.mask?.[c.i] ?? lexMask(x.l)[c.i])) shown.set(x.l.label, {label: x.l.label, on: true});
    for (const p of q.prices) shown.set(p.label, {label: p.label, on: !off.has(p.label)});
    for (const l of LEXICON) if (off.has(l.label) && !shown.has(l.label) && l.say.some(s => ` ${q.words.join(" ")} `.includes(` ${s} `) || ` ${q.words.join(" ")} `.includes(` ${s}s `))) shown.set(l.label, {label: l.label, on: false});
    const all = q.words.join(" "), lone = all.replace(/ /g, "");
    const mons = !lone || lone.length < 2 ? [] : [...D.mons.values()].filter(m => {
      const w = m._w ||= split(plain(m.name)).join(" ");
      return ` ${all} `.includes(` ${w} `) || w.replace(/ /g, "").includes(lone);
    }).sort((a, b) => (b._w === all) - (a._w === all));
    return {list, phrases: [...shown.values()], fixed: q.fixed, without, lang: phrases.some(x => x.l.lang), fin: phrases.find(x => x.l.fin)?.l.fin || "", mons};
  }
  // get ready before anything's typed
  return {use, find, warm: () => { if (D) ready(); }};
})();
if (typeof module !== "undefined") module.exports = Search;
