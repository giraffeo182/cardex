// A card full screen that leans as the phone's tilted or it's dragged, with its
// foil drawn over the picture: foilOf() says where a card's foil is and which
// kind, open() shows it. There's only one flat picture of each card, so the foil
// is made up: the right kind for the set and version, not that very card's.
"use strict";
const Holo = (() => {
  /* ------------------------------------------------ which foil, and where */
  // Where the picture is on a card, from its left, top, right and bottom edge
  // (measured on TCGplayer's pictures), by when the card's from. [Pokémon, Trainer, Energy]
  const WINDOWS = {
    base: [[.11, .115, .895, .53], [.09, .225, .91, .56], [.08, .13, .92, .72]],
    ecard: [[.1, .125, .965, .485], [.095, .155, .895, .49], [.1, .09, .97, .65]],
    ex: [[.06, .09, .94, .46], [.085, .145, .875, .49], [.05, .08, .95, .69]],
    dp: [[.08, .1, .93, .5], [.085, .145, .91, .5], [.05, .08, .95, .69]],
    hgss: [[.06, .1, .945, .515], [.075, .155, .915, .53], [.05, .08, .95, .69]],
    bw: [[.075, .105, .925, .495], [.09, .155, .905, .51], [.05, .15, .95, .61]],
    evo: [[.11, .14, .9, .535], [.1, .22, .92, .56], [.05, .13, .95, .72]],
    sm: [[.075, .105, .928, .487], [.075, .145, .93, .515], [.05, .145, .95, .645]],
    sv: [[.07, .097, .945, .49], [.075, .145, .94, .515], [.06, .14, .95, .635]],
  };
  // when each kind of card came in, in English and in Japanese, with the foil the
  // holos had (Bulbapedia's names for them)
  const TIMES = [["base", "cosmos", "1996-01", "1996-01"], ["ecard", "cosmos", "2002-09", "2001-12"], ["ex", "cosmos", "2003-07", "2003-01"],
    ["dp", "cosmos", "2007-05", "2006-11"], ["hgss", "cosmos", "2010-02", "2009-10"], ["bw", "tinsel", "2011-04", "2010-12"], ["bw", "sheen", "2013-10", "2013-11"],
    ["sm", "web", "2017-02", "2016-12"], ["sm", "line", "2019-11", "2019-11"], ["sv", "mirage", "2023-01", "2023-01"]];
  const ERAS = {Base: 0, Gym: 0, Neo: 0, "e-Card": 1, EX: 2, "Diamond & Pearl": 3, Platinum: 3, "HeartGold & SoulSilver": 4, "Black & White": 5, XY: 6,
    "Sun & Moon": 7, "Sword & Shield": 8, "Scarlet & Violet": 9, "Mega Evolution": 9};
  const STAR = /^(base-set|base-set-shadowless|jungle|fossil)$/, TINSEL = /black-bolt|white-flare/;
  const timeOf = c => ERAS[c.set.era] ?? TIMES.findLastIndex(t => c.date >= t[c.set.jp ? 3 : 2]);
  // named in what the card's called: "Cosmos Holo", "Cracked Ice Holo"
  const NAMED = [[/\bcosmos? holo/i, "cosmos"], [/cracked ice/i, "ice"], [/tinsel/i, "tinsel"], [/water web/i, "web"], [/line holo/i, "line"], [/sparkle/i, "star"]];
  const FULL = /^(Double|Triple|Super|Shiny|Trainer|Mega Attack|ACE|Amazing|Kagayaku|Prism|Rare Ace|Rare BREAK)|LEGEND/;
  const ETCHED = /Illustration|Art Rare|^Character|^Shiny (Ultra|Secret)|Pikachu|Black White|RGB|Futuristic|Classic Collection/;
  const beyond = c => { const m = /^0*(\d+)\/0*(\d+)$/.exec(c.num); return !!m && +m[1] > +m[2]; };
  // {look: which foil, at: where: "art", "rev" (all but the picture) or "full",
  // win: where the picture is}, look "" for a card without any. printing is
  // TCGplayer's name of the version ("Reverse Holofoil"), type its kind of card
  function foilOf(c, printing, type, from = c) {
    const t = Math.max(0, timeOf(from)), [era, usual] = TIMES[t], label = `${c.name} ${c.v}`, r = c.r;
    const win = WINDOWS[from.set.slug === "evolutions" ? "evo" : era][/Energy/.test(type) ? 2 : type.includes("|") || c.dex.length ? 0 : 1];
    // (their picture goes all the way to the edge: Black & White's to Sword & Shield's EX, GX and V)
    const bare = t > 4 && t < 9 && /(\bEX|\bV|\bGX|\bVMAX|\bVSTAR|V-UNION)$/.test(c.name.replace(/ [([].*/, ""));
    const is = (look, at) => ({look, at, win, bare});
    if (/non-holo/i.test(label)) return is("", "full");
    if (/master ball (pattern|mirror)/i.test(label)) return is("master", "rev");
    if (/poke ball pattern/i.test(label)) return is("ball", "rev");
    // (Ascended Heroes' have one big ball or symbol, that's already in the picture)
    if (/energy symbol pattern/i.test(label) || /(friend|love|quick|dusk) ball pattern|mirror (holo|foil)/i.test(label) || /^(Poke|Friend|Love|Quick|Dusk) Ball$|^Team Rocket$/.test(c.v)) return is("shimmer", "rev");
    const named = NAMED.find(([re]) => re.test(label))?.[1];
    if (/reverse/i.test(printing || "")) return is(named || (from.set.slug === "legendary-collection" ? "burst" : TINSEL.test(from.set.slug) ? "tinsel" : "shimmer"), from.set.slug === "legendary-collection" ? "full" : "rev");
    const holo = printing ? /holo/i.test(printing) : !/^(Common|Uncommon|Rare|None|Unconfirmed|)$/.test(r);
    if (!holo && !named) return is("", "full");
    if (named) return is(named, "art");
    // the ones that shine all over
    const secret = r === "Secret Rare", alt = /alternat/i.test(label), big = /\b(GX|VMAX|VSTAR)\b/.test(c.name);
    if (r === "Rainbow Rare" || (!alt && (t === 7 || t === 8) && ((secret && (big || /Supporter/.test(type))) || (c.set.jp && r === "Hyper Rare")))) return is("rainbow", "full");
    if (/BREAK/.test(r + type) || /^(Hyper|Mega Hyper|Mega Ultra) Rare$/.test(r) || (!alt && secret && t > 5) || (c.set.jp && r === "Ultra Rare" && t > 6)) return is("gold", "full");
    if (/^(Radiant Rare|Kagayaku)$/.test(r)) return is("cross", "full");
    if (ETCHED.test(r) || secret || (t > 4 && /^(Ultra|Super) Rare/.test(r) && (beyond(c) || /full art|secret/i.test(label)))) return is("etched", "full");
    const look = STAR.test(from.set.slug) && !c.set.jp ? "star" : TINSEL.test(from.set.slug) ? "tinsel" : usual;
    if (FULL.test(r) || (t > 4 && (r === "Ultra Rare" || /(\bex|\bEX|\bV|\bGX|\bVMAX|\bVSTAR|V-UNION)$/.test(c.name.replace(/ \(.*/, "")))) || /LEGEND|VMAX|VSTAR/.test(type) || /^Basic Energy/.test(type)) return is(look, "full");
    return is(look, "art");
  }

  /* ------------------------------------------------ the patterns */
  // Each is a tile: red how much of the foil's there, green which way that bit
  // faces (so when it flashes), blue fine glitter.
  // hue: which way the colors go, and how fast; band: the smooth shine; flake: the
  // bits that flash; dust: the glitter; relief: how much the foil follows the picture
  const LOOKS = {
    star: {tile: 1, hue: [.7, .7, 1.1], band: .22, flake: 1.25, dust: .25, relief: 0},
    cosmos: {tile: .8, hue: [.6, .8, 1.2], band: .3, flake: 1, dust: .2, relief: 0},
    burst: {tile: 1.1, hue: [.5, .8, 1.4], band: .25, flake: 1.1, dust: .3, relief: 0},
    ice: {tile: .9, hue: [.9, .4, 1.2], band: .2, flake: 1.1, dust: .1, relief: 0},
    web: {tile: .7, hue: [.35, .9, 1.3], band: .5, flake: .5, dust: .08, relief: .3},
    tinsel: {tile: .9, hue: [.15, 1, .9], band: .45, flake: 1.1, dust: .15, relief: 0},
    sheen: {tile: 1, hue: [.7, .7, 2], band: .75, flake: 0, dust: .1, relief: .4},
    line: {tile: 1, hue: [1, .12, 1.7], band: .45, flake: .45, dust: .08, relief: .3},
    mirage: {tile: 1, hue: [1, .25, 1.6], band: .7, flake: 0, dust: .1, relief: .5},
    shimmer: {tile: 1, hue: [.8, .6, 1.2], band: .55, flake: 0, dust: .4, relief: .3},
    ball: {tile: [.396, .427], from: [.126, .85], hue: [.8, .6, 1], band: .25, flake: 1.1, dust: .4, relief: 0},
    master: {tile: [.396, .427], from: [.126, .85], hue: [.8, .6, 1], band: .25, flake: 1.1, dust: .4, relief: 0},
    etched: {tile: .5, hue: [.6, .8, 1.2], band: .5, flake: .4, dust: .12, relief: 1.6},
    cross: {tile: .24, hue: [.7, .7, 1.3], band: .3, flake: .75, dust: .1, relief: .5},
    rainbow: {tile: .5, hue: [.55, .85, 1], band: .75, flake: .3, dust: .25, relief: 1.2},
    gold: {tile: .5, hue: [.6, .8, 1], band: .7, flake: .35, dust: .35, relief: 1.4, tint: [1, .78, .34]},
  };
  const SIZE = 512;
  // the same every time, so a card's foil doesn't change
  function dice(seed) { return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  // draws something nine times, so it carries on over the tile's edges
  function around(g, x, y, r, what) {
    for (const dx of [-SIZE, 0, SIZE]) for (const dy of [-SIZE, 0, SIZE]) if (x + dx > -r && x + dx < SIZE + r && y + dy > -r && y + dy < SIZE + r) { g.save(); g.translate(x + dx, y + dy); what(); g.restore(); }
  }
  const shade = (much, face) => `rgb(${much * 255 | 0},${face * 255 | 0},0)`;
  function star(g, r, thin) {
    g.beginPath();
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, d = i % 2 ? r * thin : r; g.lineTo(Math.cos(a) * d, Math.sin(a) * d); }
    g.fill();
  }
  // a Poké Ball or a Master Ball, as the foil has them: the lines aren't foil
  function ball(g, r, master, face) {
    const lit = shade(.95, face), dim = shade(.55, (face + .3) % 1), line = r * .12;
    const half = (up, color) => { g.fillStyle = color; g.beginPath(); g.arc(0, up ? -line * .9 : line * .9, r, up ? Math.PI : 0, up ? 2 * Math.PI : Math.PI); g.fill(); };
    half(true, lit);
    g.save(); g.beginPath(); g.arc(0, line * .9, r, 0, Math.PI); g.arc(0, line * .9, r * .84, Math.PI, 0, true); g.fillStyle = lit; g.fill(); g.restore();
    half(false, dim);
    g.fillStyle = "#000";
    if (master) {
      for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * r * .62, -r * .55, r * .24, r * .3, s * .7, 0, 7); g.fill(); }
      g.strokeStyle = "#000"; g.lineWidth = r * .11; g.lineJoin = "miter"; g.beginPath();
      g.moveTo(-r * .24, -r * .42); g.lineTo(-r * .2, -r * .78); g.lineTo(0, -r * .52); g.lineTo(r * .2, -r * .78); g.lineTo(r * .24, -r * .42); g.stroke();
    }
    g.beginPath(); g.arc(0, 0, r * .34, 0, 7); g.fill();
    g.fillStyle = lit; g.beginPath(); g.arc(0, 0, r * .22, 0, 7); g.fill();
  }
  // the points nearest each spot on the tile: for the shapes in cracked ice and water web
  function cells(many, rnd, put) {
    const at = Array.from({length: many}, () => [rnd() * SIZE, rnd() * SIZE, rnd()]);
    for (let y = 0; y < SIZE; y += 2) for (let x = 0; x < SIZE; x += 2) {
      let a = 1e9, b = 1e9, face = 0;
      for (const [px, py, f] of at) {
        let dx = Math.abs(px - x), dy = Math.abs(py - y);
        if (dx > SIZE / 2) dx = SIZE - dx;
        if (dy > SIZE / 2) dy = SIZE - dy;
        const d = dx * dx + dy * dy;
        if (d < a) { b = a; a = d; face = f; } else if (d < b) b = d;
      }
      put(x, y, Math.sqrt(b) - Math.sqrt(a), face);
    }
  }
  function draw(look) {
    const el = document.createElement("canvas"); el.width = el.height = SIZE;
    const g = el.getContext("2d", {willReadFrequently: true}), rnd = dice(7);
    g.fillStyle = "#000"; g.fillRect(0, 0, SIZE, SIZE);
    if (look === "star" || look === "burst") {
      const many = look === "star" ? 150 : 26;
      for (let i = 0; i < many; i++) {
        const x = rnd() * SIZE, y = rnd() * SIZE, face = rnd(), big = rnd() ** 3, r = look === "star" ? 3 + 15 * big : 24 + 50 * big;
        around(g, x, y, r, () => {
          if (look === "star") { g.fillStyle = shade(.55 + .45 * rnd(), face); g.rotate(face); star(g, r, .22); g.beginPath(); g.arc(0, 0, r * .33, 0, 7); g.fill(); }
          else for (let n = 0; n < 40; n++) { g.fillStyle = shade(.9, (face + n / 40) % 1); g.save(); g.rotate(n * Math.PI / 20); g.fillRect(r * .15, -.8, r * (.5 + .35 * (n % 3) / 2), 1.8); g.restore(); }
        });
      }
    } else if (look === "cosmos") {
      for (let i = 0; i < 230; i++) {
        const x = rnd() * SIZE, y = rnd() * SIZE, face = rnd(), r = i < 26 ? 14 + 20 * rnd() : 1.5 + 7 * rnd() ** 2, ring = rnd() < .4;
        around(g, x, y, r + 2, () => {
          g.fillStyle = shade(i < 26 ? .5 : .95, face); g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill();
          if (i < 26) { g.fillStyle = shade(.85, (face + .35) % 1); g.beginPath(); g.arc(r * .2, -r * .15, r * (ring ? .7 : .45), 0, 7); g.fill(); }
        });
      }
    } else if (look === "ice" || look === "web") {
      cells(look === "ice" ? 46 : 60, rnd, (x, y, edge, face) => {
        g.fillStyle = look === "ice" ? shade(edge < 2.5 ? .15 : .9, face) : shade(Math.max(0, 1 - edge / 16) ** 1.5, (face * .3 + edge / 60) % 1);
        g.fillRect(x, y, 2, 2);
      });
    } else if (look === "tinsel") {
      for (let y = 0; y < SIZE; y += 4) for (let x = -rnd() * 60; x < SIZE;) { const w = 20 + 90 * rnd(); g.fillStyle = shade(.35 + .65 * rnd(), rnd()); g.fillRect(x, y, w, 3); x += w; }
    } else if (look === "line") {
      for (let x = 0; x < SIZE;) { const w = 6 + 26 * rnd(); g.fillStyle = shade(.3 + .7 * rnd(), rnd()); g.fillRect(x, 0, Math.min(w, SIZE - x), SIZE); x += w; }
    } else if (look === "ball" || look === "master") {
      // (as on a scan of Black Bolt's Snivy: big and small ones in turn)
      const h = SIZE / 2, w = SIZE / .396;
      g.scale(1, .396 / .427);
      const v = .427 / .396 * h;
      [[0, 0, .084], [h, 0, .05], [0, v, .05], [h, v, .084]].forEach(([x, y, r], i) => {
        for (const dx of [0, SIZE]) for (const dy of [0, 2 * v]) { g.save(); g.translate(x + dx, y + dy); ball(g, r * w, look === "master", .15 + .2 * i); g.restore(); }
      });
    } else if (look === "cross") {
      for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) for (const s of [0, 1]) {
        g.fillStyle = shade(.85, s ? .15 : .65); g.save(); g.translate(i * 64 + (s ? 32 : 0) + 16, j * 64 + (s ? 32 : 0) + 16); g.rotate(Math.PI / 4); g.fillRect(-20, -20, 40, 40); g.restore();
      }
    } else if (/etched|rainbow|gold/.test(look)) {
      // fine lines that wander, like a fingerprint
      const im = g.getImageData(0, 0, SIZE, SIZE), k = 2 * Math.PI / SIZE;
      for (let y = 0, o = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++, o += 4) {
        const bend = 2.2 * Math.sin(x * k + 1) + 1.6 * Math.sin(y * k * 2 + 2 * Math.sin(x * k)) + 1.2 * Math.sin((x + y) * k * 2);
        im.data[o] = 255 * (.5 + .5 * Math.sin(y * k * 34 + bend * 4)); im.data[o + 1] = 255 * (.5 + .5 * Math.sin(bend * 1.3));
      }
      g.putImageData(im, 0, 0);
    } else { g.fillStyle = shade(1, .5); g.fillRect(0, 0, SIZE, SIZE); }
    const im = g.getImageData(0, 0, SIZE, SIZE);
    for (let o = 0; o < im.data.length; o += 4) im.data[o + 2] = 255 * rnd();
    g.putImageData(im, 0, 0);
    return el;
  }

  /* ------------------------------------------------ drawing it */
  const VERT = `attribute vec2 a; varying vec2 v; void main() { v = vec2(a.x, 1. - a.y); gl_Position = vec4(a * 2. - 1., 0., 1.); }`;
  const FRAG = `precision highp float;
    varying vec2 v;
    uniform sampler2D card, pat;
    uniform vec2 px, tilt, tile, from;
    uniform vec3 hue, tint;
    uniform vec4 win, edge, how;      // where the picture is; what's inside the border; band, flake, dust, relief
    uniform float tall, at;     // at: 0 no foil, 1 the picture, 2 all but that, 3 everywhere
    float lum(vec2 p) { return dot(texture2D(card, p).rgb, vec3(.3, .59, .11)); }
    float box(vec4 b, vec2 p) { vec2 s = vec2(.004, .003), m = smoothstep(b.xy - s, b.xy + s, p) * (1. - smoothstep(b.zw - s, b.zw + s, p)); return m.x * m.y; }
    vec3 colors(float h) { return .54 + .36 * cos(6.2832 * (h + vec3(0., .33, .67))); }
    void main() {
      vec2 p = vec2(v.x, v.y * tall), mid = p - vec2(.5, tall * .5);
      vec3 c = texture2D(card, v).rgb;
      vec2 light = vec2(-tilt.x, tilt.y) * vec2(.6, .75) + vec2(-.12, -.22);
      float near = exp(-dot(mid - light, mid - light) / .24), l = dot(c, vec3(.3, .59, .11));
      if (at > .5) {
        float art = box(win, v);
        float where = box(edge, v) * (at < 1.5 ? art : at < 2.5 ? 1. - .75 * art : 1.);
        vec4 t = texture2D(pat, (p - from) / tile);
        vec2 slope = vec2(lum(v + vec2(px.x, 0.)) - lum(v - vec2(px.x, 0.)), lum(v + vec2(0., px.y)) - lum(v - vec2(0., px.y)));
        float roll = tilt.x * 1.1 - tilt.y * .9;
        float h = dot(p, hue.xy) * hue.z + roll * .65 + dot(slope, vec2(1., .7)) * how.w;
        vec3 smooth_ = colors(h);
        // a stripe of light that goes across as it turns
        float sweep = pow(.5 + .5 * cos(6.2832 * (dot(p, normalize(hue.xy)) * .85 + roll * .55 + dot(slope, vec2(.6)) * how.w * .4)), 3.);
        float flash = pow(.5 + .5 * cos(6.2832 * (t.g * 2. + roll * 1.1 + dot(p, vec2(.5, .3)))), 5.) * t.r;
        float dust = step(.93, t.b) * pow(.5 + .5 * cos(6.2832 * (t.b * 90. + roll * 1.8)), 6.);
        vec3 foil = smooth_ * how.x * (.16 + .5 * sweep + .5 * near)
          + mix(colors(h + t.g), vec3(1.), .3) * how.y * flash * (.3 + .7 * near + .3 * sweep)
          + mix(smooth_, vec3(1.), .6) * how.z * dust * (.3 + near + sweep);
        if (tint.r > 0.) foil = mix(foil, dot(foil, vec3(.4)) * tint * 1.5, .8);
        // it shows through light ink more than through dark
        foil *= where * mix(.55, 1., smoothstep(.03, .6, l));
        c *= 1. - .16 * where * (1. - near);
        c = 1. - (1. - c) * (1. - clamp(foil * .62, 0., 1.)) + c * foil * .24;
      }
      gl_FragColor = vec4(c + (at > .5 ? .1 : .16) * near * (1. - l * .5), 1.);
    }`;
  // How far in the plain border goes, on the left, top, right and bottom, by the
  // picture's own colors, or null without one: from most of the edge in, it's one
  // color that ends about where borders do. (Silver ones get lighter and darker
  // along the edge, and newer cards' art bursts out over them here and there)
  function borderOf(img) {
    const w = 240, h = Math.round(w * img.naturalHeight / img.naturalWidth), el = document.createElement("canvas");
    el.width = w; el.height = h;
    const g = el.getContext("2d", {willReadFrequently: true});
    g.drawImage(img, 0, 0, w, h);
    const {data} = g.getImageData(0, 0, w, h), start = Math.round(w * .02), MANY = 40;
    const sides = [0, 1, 2, 3].map(side => {
      const along = side % 2 ? w : h, ends = [];
      const at = (i, d) => 4 * (side === 0 ? i * w + d : side === 1 ? d * w + i : side === 2 ? i * w + w - 1 - d : (h - 1 - d) * w + i);
      for (let n = 0; n < MANY; n++) {
        const i = Math.round(along * (.12 + .76 * n / (MANY - 1))), a = at(i, start);
        const off = d => { const b = at(i, d); return Math.hypot(data[a] - data[b], data[a + 1] - data[b + 1], data[a + 2] - data[b + 2]) > 38; };
        let d = start;
        while (d < w * .09 && !(off(d) && off(d + 1))) d++;
        if (d > w * .029 && d < w * (side === 3 ? .085 : .068)) ends.push(d);
      }
      return ends.sort((x, y) => x - y);
    });
    if (sides.reduce((t, l) => t + l.length, 0) < MANY * 4 * .36) return null;
    const mid = l => l[l.length >> 1], all = mid(sides.flat().sort((x, y) => x - y));
    return sides.map((l, n) => ((l.length > 7 ? mid(l) : all) + .7) / (n % 2 ? h : w));
  }
  // the part of a card that can have foil: not its border, but for the ones that
  // are gold or rainbow to the edge, or have their picture there
  function insideOf(img, foil) {
    if (/gold|rainbow/.test(foil.look) || foil.bare) return [-1, -1, 2, 2];
    const b = borderOf(img);
    return b ? [b[0], b[1], 1 - b[2], 1 - b[3]] : [.05, .036, .95, .964];
  }
  function painter(el, img, foil) {
    const gl = el.getContext("webgl", {alpha: false, antialias: false, powerPreference: "low-power"});
    if (!gl) return null;
    const p = gl.createProgram();
    for (const [kind, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
      const s = gl.createShader(kind); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) { console.warn(gl.getShaderInfoLog(s)); return null; }
      gl.attachShader(p, s);
    }
    gl.linkProgram(p); gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(p, "a"), u = n => gl.getUniformLocation(p, n);
    gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    const texture = (n, from, wrap) => {
      gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, from);      // (throws if the page may not read the picture)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    };
    const w = img.naturalWidth, h = img.naturalHeight, look = LOOKS[foil.look], tile = look ? [].concat(look.tile) : [1];
    texture(0, img, gl.CLAMP_TO_EDGE);
    texture(1, look ? draw(foil.look) : new ImageData(1, 1), gl.REPEAT);
    gl.uniform1i(u("card"), 0); gl.uniform1i(u("pat"), 1);
    gl.uniform2f(u("px"), 1.5 / w, 1.5 / h); gl.uniform1f(u("tall"), h / w);
    gl.uniform1f(u("at"), look ? {art: 1, rev: 2, full: 3}[foil.at] : 0);
    if (look) {
      gl.uniform2f(u("tile"), tile[0], tile[1] ?? tile[0]); gl.uniform2f(u("from"), ...(look.from || [0, 0]));
      gl.uniform3f(u("hue"), ...look.hue); gl.uniform3f(u("tint"), ...(look.tint || [0, 0, 0]));
      gl.uniform4f(u("win"), ...foil.win); gl.uniform4f(u("edge"), ...insideOf(img, foil)); gl.uniform4f(u("how"), look.band, look.flake, look.dust, look.relief);
    }
    const lean = u("tilt");
    return {
      paint(x, y) { gl.viewport(0, 0, el.width, el.height); gl.uniform2f(lean, x, y); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); },
      done() { gl.getExtension("WEBGL_lose_context")?.loseContext(); },
    };
  }
  // the picture, in a way the page may read it. The browser can have it kept
  // from before in a way it may not: then it's got again
  const load = (src, cors = true) => new Promise((ok, no) => { const i = new Image(); if (cors) i.crossOrigin = "anonymous"; i.onload = () => ok(i); i.onerror = no; i.src = src; });
  async function readable(src) {
    try { return await load(src); } catch {}
    const r = await fetch(src, {cache: "reload"});
    if (!r.ok) throw new Error(r.status);
    const url = URL.createObjectURL(await r.blob());
    try { return await load(url); } finally { URL.revokeObjectURL(url); }
  }

  /* ------------------------------------------------ which way it leans */
  // The phone's own axes, from the three angles it gives: how far its face has
  // turned from where it was, whichever way it's held
  function axes({alpha, beta, gamma}) {
    const k = Math.PI / 180, a = (alpha || 0) * k, b = beta * k, c = gamma * k, [A, B, C, S, T, U] = [Math.cos(a), Math.cos(b), Math.cos(c), Math.sin(a), Math.sin(b), Math.sin(c)];
    return {x: [A * C - S * T * U, C * S + A * T * U, -B * U], y: [-B * S, A * B, T], z: [A * U + C * S * T, S * U - A * C * T, B * C]};
  }
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const toward = (a, b, n) => { const v = a.map((x, i) => x + (b[i] - x) * n), d = Math.hypot(...v) || 1; return v.map(x => x / d); };
  const clamp = (x, m = 1) => Math.max(-m, Math.min(m, x));
  const MOST = 16;                       // how far it leans, in degrees
  const TURN = 1.4;                      // how much of that for turning the phone: all of it at about 45 degrees

  // The phone's angles, for whichever card's open. An iPhone asks first, and only
  // from a tap: once each time Cardex is started, so it's still listened to between cards
  let hear = null, asked = null, listening = false;
  const heard = e => hear?.(e);
  const listen = () => { if (!listening) { listening = true; window.addEventListener("deviceorientation", heard); } };
  // false if it was said no to
  function askMotion() {
    const ask = window.DeviceOrientationEvent?.requestPermission;
    if (!ask) { listen(); return Promise.resolve(true); }
    return asked ||= ask.call(DeviceOrientationEvent).then(a => { if (a === "granted") listen(); return a === "granted"; }, () => { asked = null; return true; });
  }

  // Shows it in el, a page over the rest that has one .holo (with the picture in
  // it, for till the foil's there and if it can't be). foil: a promise of
  // foilOf()'s answer. motion: whether it goes by the phone too. It stops by itself once el is taken away or not shown
  function open(el, src, small, foil, motion = true) {
    const card = el.querySelector(".holo"), calm = matchMedia("(prefers-reduced-motion: reduce)").matches, stop = new AbortController(), on = {signal: stop.signal};
    let brush = null, canvas = null, still = null, held = null, over = false, tx = 0, ty = 0, x = 0, y = 0, shown = "", t0 = performance.now(), last = t0, moved = false;
    const turned = e => {
      if (e.beta == null || e.gamma == null) return;
      const now = axes(e);
      if (!still) { still = now; return; }
      // where it's held becomes the new middle, slowly
      still = {x: toward(still.x, now.x, .008), y: toward(still.y, now.y, .008)};
      if (held || over) return;
      const across = dot(still.x, now.z), up = dot(still.y, now.z), way = (screen.orientation?.angle ?? window.orientation ?? 0) * Math.PI / 180;
      moved = true;
      tx = clamp((across * Math.cos(way) + up * Math.sin(way)) * TURN); ty = clamp((up * Math.cos(way) - across * Math.sin(way)) * TURN);
    };
    hear = motion && !calm ? turned : null;

    const lean = (px, py) => { const r = el.getBoundingClientRect(); return [px / r.width, py / r.height]; };
    const grab = (px, py) => { held = {px, py, x, y}; moved = true; };
    const drag = (px, py) => { const [dx, dy] = lean(px - held.px, py - held.py); tx = clamp(held.x + dx * 2); ty = clamp(held.y - dy * 2.6); };
    const drop = () => { if (held) { held = null; tx = ty = 0; still = null; } };
    // fingers as touches and not pointers: a phone takes those away when it thinks it's a scroll
    card.addEventListener("touchstart", e => { if (e.touches.length === 1) grab(e.touches[0].clientX, e.touches[0].clientY); }, {...on, passive: true});
    el.addEventListener("touchmove", e => { if (e.touches.length > 1) return; if (e.cancelable) e.preventDefault(); if (held) drag(e.touches[0].clientX, e.touches[0].clientY); }, {...on, passive: false});
    for (const k of ["touchend", "touchcancel"]) el.addEventListener(k, drop, on);
    // a mouse only has to be over it
    el.addEventListener("pointermove", e => {
      if (e.pointerType !== "mouse") return;
      const r = card.getBoundingClientRect();
      over = moved = true;
      tx = clamp((e.clientX - r.left - r.width / 2) / (r.width * .6)); ty = clamp(-(e.clientY - r.top - r.height / 2) / (r.height * .6));
    }, on);
    el.addEventListener("pointerleave", () => { if (over) { over = false; tx = ty = 0; } }, on);

    const fit = img => {
      const r = img.naturalWidth / img.naturalHeight;
      if (r > 0) card.style.setProperty("--shape", r);
    };
    const flat = card.querySelector("img");
    if (flat.complete && flat.naturalWidth) fit(flat); else flat.addEventListener("load", () => fit(flat), {once: true});
    (async () => {
      const [img, what] = await Promise.all([readable(src).catch(() => readable(small)), foil]);
      if (stop.signal.aborted) return;
      fit(img);
      canvas = document.createElement("canvas");
      const dots = Math.min(devicePixelRatio || 1, 2.5);
      canvas.width = Math.round(card.clientWidth * dots); canvas.height = Math.round(card.clientHeight * dots);
      const made = painter(canvas, img, what);
      if (!made) return;
      canvas.addEventListener("webglcontextlost", () => { brush = null; canvas.remove(); }, on);
      brush = made; shown = "";
      brush.paint(x, y);
      flat.after(canvas);
    })().catch(() => {});                 // then it's the picture, that leans all the same

    (function frame(now) {
      if (!el.isConnected || !el.offsetWidth) {
        stop.abort(); if (hear === turned) hear = null;
        // (an iPhone could ask again if it wasn't listened to any more)
        if (!hear && !asked && listening) { listening = false; window.removeEventListener("deviceorientation", heard); }
        brush?.done(); brush = null; if (el.isConnected) el.remove();
        return;
      }
      // it turns a little by itself first, till it's moved
      const s = (now - t0) / 1000;
      if (!moved && !calm && s < 3.2) { const f = Math.sin(Math.PI * s / 3.2); tx = .45 * f * Math.sin(s * 3.1); ty = .25 * f * Math.cos(s * 2.3); } else if (!moved) tx = ty = 0;
      // (by the clock, so it's as quick on a screen that draws twice as often)
      const n = 1 - Math.exp(-Math.min(100, Math.max(0, now - last)) / 150);
      last = now; x += (tx - x) * n; y += (ty - y) * n;
      const is = `${x.toFixed(4)} ${y.toFixed(4)}`;
      if (is !== shown) {
        shown = is;
        card.style.transform = `rotateX(${(y * MOST).toFixed(2)}deg) rotateY(${(x * MOST).toFixed(2)}deg)`;
        brush?.paint(x, y);
      }
      requestAnimationFrame(frame);
    })(t0);
  }
  return {foilOf, open, askMotion, insideOf, draw, LOOKS};
})();
