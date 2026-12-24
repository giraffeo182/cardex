/*
 * Cardex's card recognizer: a worker, so the camera stays smooth while it
 * looks. It finds the card's edges in the picture, straightens it, and
 * compares it with every card's in scan2.bin, which scan_index.py in
 * PokeSniper builds: feature() here and there have to work out the same 140
 * numbers.
 *
 * In:  {load: scan2.bin's bytes} once, then {look: number, rgba, w, h, boxes},
 *      boxes being places the card might be if its edges can't be made out:
 *      [[x, y, w, h]...].
 *      {marks: some of stamp_index.py's} and {nets: finish.bin's} any time,
 *      and big, bw, bh: the same picture as rgba but sharper, to look for
 *      stamps in. finish: {foil, first, ball}, whether to look for those.
 * Out: {ready: how many cards}, then {look, hits: [[card id, how alike]...],
 *      told}: the best 40 first (1 is identical), and which of two that look
 *      the same it's more like: [[one, other, under 0 for the one, over 0 for the other]...].
 *      finish: {foil: how much it's like each kind, first: over 0 for a 1st
 *      Edition stamp, ball: over 0 for Master Balls, under 0 for Poke
 *      Balls}, for what was asked. at: the card's corners, as shares of the
 *      picture's width and height. sideways, when it's a BREAK card or half a
 *      LEGEND: 1 when it lies the right way up, 2 with its top on the left, 3 on
 *      the right. at goes by the card itself, not by how it's held.
 *      {more: more.bin's} after that, look_train.py's: more to know some cards by.
 *      {twins: twins.bin's} any time, twins_index.py's. Then twins is true when
 *      it's an old card that shares its picture with others, and which one it
 *      is takes {look, num: {rgba, w, h, q}}, the card's bottom right as sharp as
 *      it comes with the card's corners in it: {look, told}, for those.
 * And: {labels: labels.bin's} any time, then {look, slab: {rgba, w, h, q}}, a
 *      picture of the card and what's above it with the card's corners in it:
 *      {look, slab: null, or readLabel()'s answer}.
 */
"use strict";
const GX = 10, GY = 14, CELL = 5, DIMS = GX * GY;
let nets = null;                                      // finish.bin's: see loadNets()
let ids = null, table = null, long = DIMS, lens = null;       // long: how many numbers a card is compared by
let kind = null, upright = 0;                         // each row's (see loadMore()), and how many come before the ones for cards lying on their side

function load(buf) {
  const view = new DataView(buf);
  if (view.getUint32(0) !== 0x43585332) throw new Error("not a scan index");       // "CXS2"
  const n = view.getUint32(4, true), raw = new Int8Array(buf, 8 + 4 * n, n * DIMS);
  ids = new Uint32Array(buf.slice(8, 8 + 4 * n));
  table = new Float32Array(n * DIMS);
  long = DIMS;
  kind = new Uint8Array(upright = n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = i * DIMS; k < (i + 1) * DIMS; k++) s += raw[k] * raw[k];
    s = s ? 1 / Math.sqrt(s) : 0;
    for (let k = i * DIMS; k < (i + 1) * DIMS; k++) table[k] = raw[k] * s;
  }
  if (nets?.look) focus();
  return n;
}
// more.bin (more_index.py): "CXA1", how many, then for each more to know a card
// by its product (uint32), kind and 140 numbers. Kinds: 0, how it looks in photos,
// when that isn't much like its picture; and BREAK cards and LEGEND halves, which
// are sideways: 1 the right way up, 2 with its top on the left, 3 on the right.
// Those are instead of its row in scan2.bin. The 1s come last. A card that's 0
// is the back of one.
const FLAT = 1;
function loadMore(buf) {
  const view = new DataView(buf);
  if (view.getUint32(0) !== 0x43584131) throw new Error("not CXA1");
  const more = view.getUint32(4, true), had = ids.length, n = had + more, t = new Float32Array(n * long), all = new Uint32Array(n), k = new Uint8Array(n), side = new Set();
  t.set(table); all.set(ids); k.set(kind);
  for (let i = had, o = 8; i < n; i++, o += 5 + DIMS) {
    const v = Float32Array.from(new Int8Array(buf, o + 5, DIMS)), l = 1 / Math.sqrt(v.reduce((s, x) => s + x * x, 0) || 1);
    all[i] = view.getUint32(o, true); k[i] = view.getUint8(o + 4);
    if (long === DIMS) for (let j = 0; j < DIMS; j++) t[i * DIMS + j] = v[j] * l;
    else focused(v, 0, t, i * long);
    if (k[i]) side.add(all[i]);
  }
  for (let i = 0; i < had; i++) if (side.has(all[i])) t.fill(0, i * long, (i + 1) * long);
  ids = all; table = t; kind = k;
  upright = k.indexOf(FLAT) < 0 ? n : k.indexOf(FLAT);
}
// finish.bin's "look" turns those 140 numbers into 96 that foil and glare
// change less, learned from sellers' photos next to the cards' own pictures
// (finish_train.py). Without it the 140 are compared as they are.
function focused(v, from, out, to) {
  const {w, i, o} = lens;
  let s = 0;
  for (let b = 0; b < o; b++) {
    let t = 0;
    for (let a = 0, k = b * i; a < i; a++, k++) t += v[from + a] * w[k];
    out[to + b] = t; s += t * t;
  }
  s = s ? 1 / Math.sqrt(s) : 0;
  for (let b = to; b < to + o; b++) out[b] *= s;
  return out;
}
function focus() {
  if (!table || long !== DIMS) return;
  const l = nets.look.layers[0], n = ids.length, t = new Float32Array(n * l.o);
  lens = l;
  for (let i = 0; i < n; i++) focused(table, i * DIMS, t, i * l.o);
  table = t; long = l.o;
}
// the scores the app goes by are the 140 numbers': a picture without a card in
// it gets about as much either way
const likeness = s => long === DIMS ? s : 1 - (1 - s) * nets.look.spread;

/* ---- finding the card */
// The four corners of whatever looks most like a card in the picture: long
// straight edges, upright give or take 12 degrees, a card's shape apart.
// Several guesses, since the art's frame and a sleeve have edges too; which
// one it is comes out when they're compared with the cards.
const RATIO = 63 / 88;
function edges(rgba, w, h) {
  // how fast brightness or color changes across and down, capped so one bold
  // line in the art doesn't drown out a card's faint edge
  const n = w * h, V = [0, 1, 2].map(() => new Float32Array(n)), gx = new Float32Array(n), gy = new Float32Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const y = .299 * rgba[p] + .587 * rgba[p + 1] + .114 * rgba[p + 2];
    V[0][i] = y; V[1][i] = (rgba[p] - y) * .9; V[2][i] = (rgba[p + 2] - y) * .7;
  }
  for (const v of V) for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, a = v[i - w - 1], b = v[i - w + 1], c = v[i + w - 1], d = v[i + w + 1];
    const dx = Math.abs(b + d + 2 * v[i + 1] - a - c - 2 * v[i - 1]), dy = Math.abs(c + d + 2 * v[i + w] - a - b - 2 * v[i - w]);
    if (dx > gx[i]) gx[i] = dx;
    if (dy > gy[i]) gy[i] = dy;
  }
  let m = 0;
  for (let i = 0; i < n; i++) m += gx[i] + gy[i];
  const cap = 3 * m / (2 * n) + 1;
  for (let i = 0; i < n; i++) { gx[i] = Math.min(1, gx[i] / cap); gy[i] = Math.min(1, gy[i] / cap); }
  return {gx, gy, w, h};
}
// the strongest nearly upright lines (x = at + lean * (y - mid)) between lo and
// hi, looking only where any card in the frame would be; for the level ones the
// picture's read sideways
const LEAN = 11, STEP = .022;
function lines(g, w, h, flip, lo, hi, keep, reach = .2) {
  const across = flip ? h : w, along = flip ? w : h, mid = along / 2, from = Math.round(along * (.5 - reach)), to = Math.round(along * (.5 + reach)), all = [];
  for (let l = -LEAN; l <= LEAN; l++) for (let at = lo; at < hi; at++) {
    let s = 0;
    for (let t = from; t < to; t += 2) {
      const c = Math.round(at + l * STEP * (t - mid));
      if (c > 0 && c < across - 1) s += flip ? g[c * w + t] : g[t * w + c];
    }
    all.push([s, at, l]);
  }
  all.sort((a, b) => b[0] - a[0]);
  const out = [];
  for (const c of all) {
    if (out.every(o => Math.abs(o[1] - c[1]) > 2 || Math.abs(o[2] - c[2]) > 3)) out.push(c);
    if (out.length === keep) break;
  }
  return out;
}
// [the upright ones, the ones on their side]
function quads(rgba, w, h, keep, side = 0) {
  const {gx, gy} = edges(rgba, w, h), K = 12;
  const T = lines(gy, w, h, true, 2, Math.round(h * .46), K), B = lines(gy, w, h, true, Math.round(h * .54), h - 2, K);
  // one on its side is only about a third as tall as the picture
  const sides = reach => [lines(gx, w, h, false, 2, Math.round(w * .46), K, reach), lines(gx, w, h, false, Math.round(w * .54), w - 2, K, reach)];
  return [shapes(gx, gy, w, h, ...sides(.2), T, B, RATIO, keep), side ? shapes(gx, gy, w, h, ...sides(.11), T, B, 1 / RATIO, side) : []];
}
function shapes(gx, gy, w, h, L, R, T, B, RATIO, keep) {
  const cross = (v, z) => {                                 // where an upright and a level line meet
    const a = v[1], p = v[2] * STEP, b = z[1], q = z[2] * STEP, y = (b + q * (a - p * h / 2 - w / 2)) / (1 - p * q);
    return [a + p * (y - h / 2), y];
  };
  const along = (g, a, b) => {                              // how much of a side has an edge under it
    let s = 0;
    for (let i = 1; i < 20; i++) {
      const x = Math.round(a[0] + (b[0] - a[0]) * i / 20), y = Math.round(a[1] + (b[1] - a[1]) * i / 20);
      if (x > 0 && y > 0 && x < w - 1 && y < h - 1) s += g[y * w + x];
    }
    return s / 19;
  };
  const all = [];
  for (const l of L) for (const r of R) {
    if (Math.abs(l[2] - r[2]) > 9) continue;
    const cw = r[1] - l[1];
    if (cw < w * .3) continue;
    for (const t of T) for (const b of B) {
      const ch = b[1] - t[1], ratio = cw / ch;
      if (ratio < RATIO * .86 || ratio > RATIO * 1.16 || Math.abs(t[2] - b[2]) > 9 || Math.abs(l[2] + r[2] + t[2] + b[2]) > 9) continue;
      const q = [cross(l, t), cross(r, t), cross(r, b), cross(l, b)];
      const e = [along(gx, q[0], q[3]), along(gx, q[1], q[2]), along(gy, q[0], q[1]), along(gy, q[3], q[2])];
      all.push({q, s: (e[0] + e[1] + e[2] + e[3]) / 4 + Math.min(...e) - Math.abs(Math.log(ratio / RATIO))});
    }
  }
  all.sort((a, b) => b.s - a.s);
  const out = [], apart = w * .018;
  for (const c of all) {
    if (out.every(o => o.q.some((p, i) => Math.abs(p[0] - c.q[i][0]) > apart || Math.abs(p[1] - c.q[i][1]) > apart))) out.push(c);
    if (out.length === keep) break;
  }
  return out.map(c => c.q);
}
// the picture inside four corners, straightened: size UW x UH
const UW = GX * CELL, UH = GY * CELL;
// (as brightness)
function straighten(rgba, w, h, q) {
  const [a, b, c, d] = q, sx = a[0] - b[0] + c[0] - d[0], sy = a[1] - b[1] + c[1] - d[1];
  const x1 = b[0] - c[0], x2 = d[0] - c[0], y1 = b[1] - c[1], y2 = d[1] - c[1], z = x1 * y2 - x2 * y1 || 1e-9;
  const g = (sx * y2 - x2 * sy) / z, k = (x1 * sy - sx * y1) / z;
  const A = b[0] - a[0] + g * b[0], B = d[0] - a[0] + k * d[0], D = b[1] - a[1] + g * b[1], E = d[1] - a[1] + k * d[1];
  const out = new Float32Array(UW * UH);
  for (let j = 0, p = 0; j < UH; j++) for (let i = 0; i < UW; i++) {
    const u = (i + .5) / UW, v = (j + .5) / UH, n = g * u + k * v + 1;
    const x = Math.min(w - 1, Math.max(0, Math.round((A * u + B * v + a[0]) / n - .5))), y = Math.min(h - 1, Math.max(0, Math.round((D * u + E * v + a[1]) / n - .5))), t = (y * w + x) * 4;
    out[p++] = .299 * rgba[t] + .587 * rgba[t + 1] + .114 * rgba[t + 2];
  }
  return out;
}

/* ---- which card it is */
// how each cell of a straightened picture differs from the ones around it
function feature(pic) {
  const g = new Float32Array(DIMS), v = new Float32Array(DIMS);
  for (let y = 0, p = 0; y < UH; y++) for (let x = 0; x < UW; x++, p++) g[(y / CELL | 0) * GX + (x / CELL | 0)] += pic[p] / (CELL * CELL);
  let n = 0;
  for (let y = 0, i = 0; y < GY; y++) for (let x = 0; x < GX; x++, i++) {
    let s = 0, q = 0;
    for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) {
      const c = g[Math.min(GY - 1, Math.max(0, y + b)) * GX + Math.min(GX - 1, Math.max(0, x + a))];
      s += c; q += c * c;
    }
    s /= 25;
    v[i] = Math.min(2, Math.max(-2, (g[i] - s) / (Math.sqrt(Math.max(0, q / 25 - s * s)) + 4)));
    n += v[i] * v[i];
  }
  n = n ? 1 / Math.sqrt(n) : 0;
  for (let i = 0; i < DIMS; i++) v[i] *= n;
  return long === DIMS ? v : focused(v, 0, new Float32Array(long), 0);
}
// the closest cards to any of these, best first: [[row, how alike, which q]...].
// From the `flat`th on they're of something on its side
function compare(qs, keep, flat) {
  const best = new Float32Array(ids.length).fill(-1), by = new Uint8Array(ids.length);
  for (let n = 0; n < qs.length; n++) for (let i = n < flat ? 0 : upright, k = i * long, to = n < flat ? upright : ids.length, q = qs[n]; i < to; i++) {
    let s = 0;
    for (let j = 0; j < long; j += 4, k += 4) s += q[j] * table[k] + q[j + 1] * table[k + 1] + q[j + 2] * table[k + 2] + q[j + 3] * table[k + 3];
    if (s > best[i]) { best[i] = s; by[i] = n; }
  }
  return Array.from(best.keys()).sort((a, b) => best[b] - best[a]).slice(0, keep).map(i => [i, best[i], by[i]]);
}
const boxed = ([x, y, w, h]) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
// corners moved a little: wider, taller, over, up
function nudged(q, a, b, dx, dy) {
  const [A, B, C, D] = q, at = (u, v) => [0, 1].map(i => A[i] * (1 - u) * (1 - v) + B[i] * u * (1 - v) + C[i] * u * v + D[i] * (1 - u) * v);
  return [at(-a + dx, -b + dy), at(1 + a + dx, -b + dy), at(1 + a + dx, 1 + b + dy), at(-a + dx, 1 + b + dy)];
}
const NEAR = 120, TRIES = 3;
let at = null, sideways = 0;                          // where the last look found the card, and its kind
function look(rgba, w, h, boxes) {
  const see = q => feature(straighten(rgba, w, h, q)), any = upright < ids.length, [up, side] = quads(rgba, w, h, 12, any ? 8 : 0);
  const places = [...up, ...boxes.map(boxed)], flat = places.length;
  if (any) places.push(...side, ...[.66, .8, .95].map(s => boxed([w * (1 - s) / 2, (h - w * s * RATIO) / 2, w * s, w * s * RATIO])));
  const first = compare(places.map(see), NEAR, flat);
  // then the corners of the likeliest places are fitted better, against the
  // cards that came closest
  const score = new Map(first.map(([i, s]) => [i, s])), spots = [...new Set(first.map(f => f[2]))].slice(0, TRIES);
  let most = -1;
  for (const spot of spots) {
    let q = places[spot], top = -1;
    for (const step of [.03, .015]) {
      let to = q;
      for (const [a, b, x, y] of [[0, 0, 0, 0], [1, 0, 0, 0], [-1, 0, 0, 0], [0, 1, 0, 0], [0, -1, 0, 0], [1, 1, 0, 0], [-1, -1, 0, 0], [0, 0, 1, 0], [0, 0, -1, 0], [0, 0, 0, 1], [0, 0, 0, -1]]) {
        const p = nudged(q, a * step, b * step, x * step, y * step), v = see(p);
        for (const [i, s] of score) {
          if (i >= upright !== spot >= flat) continue;
          let t = 0;
          for (let j = 0, k = i * long; j < long; j++, k++) t += v[j] * table[k];
          if (t > s) score.set(i, t);
          if (t > top) { top = t; to = p; }
        }
      }
      q = to;
    }
    if (top > most) { most = top; at = q; }
  }
  const best = [...score].sort((a, b) => b[1] - a[1]), seen = new Set();
  if (!ids[best[0][0]]) return at = null, sideways = 0, [];             // a back
  // the corners from the card's own top left on, however it's held
  sideways = kind[best[0][0]];
  if (sideways > FLAT) at = sideways === 2 ? [at[3], at[0], at[1], at[2]] : [at[1], at[2], at[3], at[0]];
  return best.filter(([i]) => ids[i] && !seen.has(ids[i]) && seen.add(ids[i])).slice(0, 40).map(([i, s]) => [ids[i], likeness(s)]);
}

/* ---- which of the ones that look alike */
// Two cards that only differ by a stamp: the spot it's at, from both cards'
// pictures (stamp_index.py), against the same spot on the card in the camera.
const CW = 200, CH = 280, BOX = 6, SHIFT = 8, marks = new Map();
let stamp = null;                                     // Pokemon Center's, by itself
function loadMarks(buf) {
  const v = new DataView(buf), px = new Uint8Array(buf);
  if (v.getUint32(0) !== 0x43584d31) throw new Error("not CXM1");
  for (let n = v.getUint32(4, true), o = 8; n--;) {
    const W = px[o + 10], H = px[o + 11], w = W & 127, h = H & 127;
    const m = {a: v.getUint32(o, true), b: v.getUint32(o + 4, true), x: px[o + 8], y: px[o + 9] * 2, w, h, two: W > 127, center: H > 127, px: px.subarray(o + 12, o + 12 + w * h)};
    o += 12 + w * h;
    if (!m.a) stamp = m;
    else if (w) marks.set(m.a + "-" + m.b, m);
  }
}
// part of the card in the picture, straightened, as print detail without the
// light on it: compare() in stamp_index.py has the same
function detail(rgba, w, h, q, x0, y0, W, H) {
  const [a, b, c, d] = q, sx = a[0] - b[0] + c[0] - d[0], sy = a[1] - b[1] + c[1] - d[1];
  const x1 = b[0] - c[0], x2 = d[0] - c[0], y1 = b[1] - c[1], y2 = d[1] - c[1], z = x1 * y2 - x2 * y1 || 1e-9;
  const g = (sx * y2 - x2 * sy) / z, k = (x1 * sy - sx * y1) / z;
  const A = b[0] - a[0] + g * b[0], B = d[0] - a[0] + k * d[0], D = b[1] - a[1] + g * b[1], E = d[1] - a[1] + k * d[1];
  const iw = W + 2 * BOX, ih = H + 2 * BOX, S = new Float64Array((iw + 1) * (ih + 1)), Q = new Float64Array((iw + 1) * (ih + 1)), v = new Float32Array(iw * ih);
  for (let j = 0, i = 0; j < ih; j++) for (let l = 0; l < iw; l++, i++) {
    const X = Math.min(CW - 1, Math.max(0, x0 - BOX + l)), Y = Math.min(CH - 1, Math.max(0, y0 - BOX + j));
    for (let t = 0; t < 4; t++) {
      const u = (X + (t & 1 ? .75 : .25)) / CW, r = (Y + (t & 2 ? .75 : .25)) / CH, n = g * u + k * r + 1;
      const px = Math.min(w - 1, Math.max(0, (A * u + B * r + a[0]) / n | 0)), py = Math.min(h - 1, Math.max(0, (D * u + E * r + a[1]) / n | 0)), p = (py * w + px) * 4;
      v[i] += (.299 * rgba[p] + .587 * rgba[p + 1] + .114 * rgba[p + 2]) / 4;
    }
  }
  const s = iw + 1, N = (2 * BOX + 1) ** 2, out = new Float32Array(W * H);
  for (let j = 0, i = 0; j < ih; j++) for (let l = 0, r = 0, t = 0; l < iw; l++, i++) {
    r += v[i]; t += v[i] * v[i];
    S[(j + 1) * s + l + 1] = S[j * s + l + 1] + r; Q[(j + 1) * s + l + 1] = Q[j * s + l + 1] + t;
  }
  const area = (T, l, j) => T[(j + 2 * BOX + 1) * s + l + 2 * BOX + 1] - T[j * s + l + 2 * BOX + 1] - T[(j + 2 * BOX + 1) * s + l] + T[j * s + l];
  for (let j = 0, i = 0; j < H; j++) for (let l = 0; l < W; l++, i++) {
    const m = area(S, l, j) / N;
    out[i] = (v[(j + BOX) * iw + l + BOX] - m) / (Math.sqrt(Math.max(0, area(Q, l, j) / N - m * m)) + 12);
  }
  return out;
}
// Signs of what b has and a doesn't:
// much: the spot fitted as so much of a plus so much of the difference (near 0
//       it's a, near 1 it's b), wherever within SHIFT it fits best, so the
//       picture they share doesn't get a say
// left: how much what a doesn't explain is where the difference is, dark or
//       light: stamps are shiny, and turn from one to the other
// bare: how much like the Pokemon Center stamp by itself the likest part is
function signs(rgba, w, h, q, m) {
  const W = m.w + 2 * SHIFT, H = m.h + 2 * SHIFT, pic = detail(rgba, w, h, q, m.x - SHIFT, m.y - SHIFT, W, H), n = m.w * m.h;
  const A = new Float32Array(n), D = new Float32Array(n);
  let sa = 0, sd = 0, aa = 0, ad = 0, dd = 0;
  for (let i = 0; i < n; i++) { sa += A[i] = m.px[i] & 15; sd += D[i] = (m.px[i] >> 4) - A[i]; }
  for (let i = 0; i < n; i++) { A[i] -= sa / n; D[i] -= sd / n; aa += A[i] * A[i]; ad += A[i] * D[i]; dd += D[i] * D[i]; }
  const z = aa * dd - ad * ad;
  if (z < 1e-3 * aa * dd || !aa) return null;
  let fits = 0, much = .5, at = 0, mean = 0;
  for (let dy = 0; dy <= 2 * SHIFT; dy++) for (let dx = 0; dx <= 2 * SHIFT; dx++) {
    let ca = 0, cd = 0, s = 0, ss = 0;
    for (let y = 0, i = 0; y < m.h; y++) for (let x = 0, p = (y + dy) * W + dx; x < m.w; x++, p++, i++) { const v = pic[p]; ca += v * A[i]; cd += v * D[i]; s += v; ss += v * v; }
    const k = (ca * dd - cd * ad) / z, d = (cd * aa - ca * ad) / z, fit = (k * ca + d * cd) / (ss - s * s / n + 1e-6);
    if (fit > fits && k > 0) { fits = fit; much = d / k; at = dy * W + dx; mean = s / n; }
  }
  if (!fits) return null;
  let ca = 0, r1 = 0, r2 = 0, d1 = 0, d2 = 0, rd = 0;
  for (let y = 0, i = 0; y < m.h; y++) for (let x = 0; x < m.w; x++, i++) ca += pic[at + y * W + x] * A[i];
  const k = Math.max(0, ca / aa);
  for (let y = 0, i = 0; y < m.h; y++) for (let x = 0; x < m.w; x++, i++) {
    const r = Math.abs(pic[at + y * W + x] - mean - k * A[i]), d = Math.abs(D[i]);
    r1 += r; r2 += r * r; d1 += d; d2 += d * d; rd += r * d;
  }
  const left = (rd - r1 * d1 / n) / Math.sqrt((r2 - r1 * r1 / n) * (d2 - d1 * d1 / n) + 1e-9);
  let bare = 0;
  if (m.center && stamp) {
    const {w: tw, h: th} = stamp, N = tw * th, T = Float32Array.from(stamp.px), t = T.reduce((s, v) => s + v, 0) / N;
    let l = 0;
    for (let i = 0; i < N; i++) { T[i] -= t; l += T[i] * T[i]; }
    for (let dy = 0; dy <= H - th; dy++) for (let dx = 0; dx <= W - tw; dx++) {
      let c = 0, s = 0, ss = 0;
      for (let y = 0, i = 0; y < th; y++) for (let x = 0, p = (y + dy) * W + dx; x < tw; x++, p++, i++) { const v = pic[p]; c += v * T[i]; s += v; ss += v * v; }
      bare = Math.max(bare, c / Math.sqrt(l * (ss - s * s / N) + 1e-9));
    }
  }
  return {much: Math.min(1.5, Math.max(-1, much)), left, bare, fits};
}
// over 0: it's b; under 0: a. The further, the surer: from 662 looks at real
// photos of Pokemon Center stamped promos and plain ones, past 2 it's right 99
// times in 100. The others haven't been tried on as many, so they count less.
function judge(rgba, w, h, q, m) {
  const s = signs(rgba, w, h, q, m);
  if (!s) return 0;
  const much = Math.min(1, Math.abs(s.much));
  if (m.center) return 7.8 * much + 5.4 * s.left + 4.4 * s.bare - 5.4;
  if (s.fits < .2) return 0;
  return .7 * (m.two ? 10.8 * (Math.min(1, Math.max(0, s.much)) - .5) : 8.4 * much + 6.2 * s.left - 4.8);
}
// the card as look() found it, in a sharper copy of the same picture
function tell(hits, rgba, w, h, scale) {
  if (!at || !hits.length || !marks.size) return [];
  const near = new Map(hits.filter(([, s]) => s > hits[0][1] - .2)), q = at.map(([x, y]) => [x * scale, y * scale]);
  return [...marks.values()].filter(m => near.has(m.a) || near.has(m.b)).sort((x, y) => Math.max(near.get(y.a) || 0, near.get(y.b) || 0) - Math.max(near.get(x.a) || 0, near.get(x.b) || 0))
    .slice(0, 24).map(m => [m.a, m.b, judge(rgba, w, h, q, m)]);
}

/* ---- old cards with the same picture */
// Jungle's Pinsir is 9/64 as a holo, 25/64 without, and 29/130 in Base Set 2.
// Foil washes out in the light, so what tells them apart is the number in the
// corner, the set's symbol, and a bit the picture's background: how much each of
// those is like each card's own (twins_index.py), wherever it fits best.
const NUM = [.78, .945, 600, 6], SCALES = [1.04, 1.01, .98, .95, .92];                 // left, top, how wide the card is then, the contrast's reach
const SPOTS = [null, [.83, .5, 200, 4, 9], [.1, .13, 80, 3, 4]];                      // and how far to look
const twins = new Map(), groups = [];                 // card -> {id, group, holo, spots: [{w, h, v}, ...], half}, and them by group
let asked = [];                                       // the groups the last look came to: [{all, sym, art}]
// a mean of 0 and a length of 1, so that times the picture is how alike they are
function level({w, h, v}) {
  const m = v.reduce((s, p) => s + p, 0) / v.length, d = v.map(p => p - m), l = 1 / Math.sqrt(d.reduce((s, p) => s + p * p, 0) || 1);
  return {w, h, v: d.map(p => p * l)};
}
function halved({w, h, v}) {
  const W = w >> 1, H = h >> 1, out = new Float32Array(W * H);
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) { const p = 2 * (y * w + x); out[i] = (v[p] + v[p + 1] + v[p + w] + v[p + w + 1]) / 4; }
  return {w: W, h: H, v: out};
}
function loadTwins(buf) {
  const v = new DataView(buf), px = new Uint8Array(buf);
  if (v.getUint32(0) !== 0x43585433) throw new Error("not CXT3");
  for (let n = v.getUint32(4, true), o = 16; n--;) {
    const t = {id: v.getUint32(o, true), group: v.getUint16(o + 4, true), holo: px[o + 6] & 1, base: px[o + 6] >> 1, spots: []}, many = px[o + 7] ? 3 : 2;
    o += 8;
    for (let k = 0; k < many; k++) {
      const w = px[8 + 2 * k], h = px[9 + 2 * k], out = new Float32Array(w * h);
      for (let i = 0; i < out.length; i++) out[i] = px[o + (i >> 1)] >> (i & 1 ? 4 : 0) & 15;
      t.spots.push(level({w, h, v: out}));
      if (!k) t.half = level(halved({w, h, v: out}));
      o += out.length + 1 >> 1;
    }
    twins.set(t.id, t);
    (groups[t.group] ||= []).push(t);
  }
}
// a part of the card, W by H from (x0, y0) on when the card's wide, as local contrast
function contrast(rgba, w, h, q, x0, y0, wide, W, H, box, by) {
  x0 -= box; y0 -= box; W += 2 * box; H += 2 * box;
  const tall = wide * 1.4, g = part(rgba, w, h, q, [x0 / wide, y0 / tall, (x0 + W) / wide, (y0 + H) / tall], W, H, true, by);
  // local contrast, from sums over everything above and left
  const S = new Float64Array((W + 1) * (H + 1)), Q = new Float64Array(S.length), I = W + 1;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0, r = 0, z = 0; x < W; x++, i++) {
    r += g[i]; z += g[i] * g[i];
    S[(y + 1) * I + x + 1] = S[y * I + x + 1] + r; Q[(y + 1) * I + x + 1] = Q[y * I + x + 1] + z;
  }
  const k = 2 * box + 1, iw = W - 2 * box, ih = H - 2 * box, d = new Float32Array(iw * ih), sum = (T, x, y) => T[(y + k) * I + x + k] - T[y * I + x + k] - T[(y + k) * I + x] + T[y * I + x];
  for (let y = 0, i = 0; y < ih; y++) for (let x = 0; x < iw; x++, i++) {
    const m = sum(S, x, y) / (k * k);
    d[i] = (g[(y + box) * W + x + box] - m) / (Math.sqrt(Math.max(0, sum(Q, x, y) / (k * k) - m * m)) + 12);
  }
  return {w: iw, h: ih, v: d};
}
// how much each of these is like d at its best from (x0, y0) to (x1, y1): [[how alike, x, y], ...]
function fits(d, all, x0, y0, x1, y1) {
  const {w: sw, h: sh} = all[0], N = sw * sh, has = new Float32Array(N), best = all.map(() => [-1, 0, 0]);
  for (let dy = Math.max(0, y0); dy <= Math.min(y1, d.h - sh); dy++) for (let dx = Math.max(0, x0); dx <= Math.min(x1, d.w - sw); dx++) {
    let m = 0, l = 0;
    for (let y = 0, i = 0; y < sh; y++) for (let x = 0, p = (y + dy) * d.w + dx; x < sw; x++, p++, i++) { const v = has[i] = d.v[p]; m += v; l += v * v; }
    const by = 1 / Math.sqrt(l - m * m / N + 1e-6);
    for (let j = 0; j < all.length; j++) {
      const t = all[j].v;
      let c = 0;
      for (let i = 0; i < N; i++) c += has[i] * t[i];
      if (c * by > best[j][0]) best[j] = [c * by, dx, dy];
    }
  }
  return best;
}
// how much spot n of the card in the picture is like that of each of these, 1 being the same
function likeSpot(rgba, w, h, q, n, all) {
  const [u, v, wide, box, far] = SPOTS[n], {w: sw, h: sh} = all[0];
  const d = contrast(rgba, w, h, q, Math.floor(u * wide + 1e-6) - far, Math.floor(v * wide * 1.4 + 1e-6) - far, wide, sw + 2 * far, sh + 2 * far, box, n > 1 ? 4 : 2);
  return fits(d, all, 0, 0, 2 * far, 2 * far).map(([v]) => v);
}
// the same for the number. In a sleeve the corners it finds are the sleeve's, so
// the card may be smaller than they say and off to a side: looked for coarsely
// everywhere it could be, then closely where it fitted best
function likeNumber(rgba, w, h, q, all) {
  const [u, v, wide, box] = NUM, {w: sw, h: sh} = all[0].spots[0], fx = 28, fy = 26, got = all.map(() => []);
  for (const s of SCALES) {
    const W = wide / s, x0 = Math.round(((u - .5) * s + .5) * W) - fx, y0 = Math.round(((v - .5) * s + .5) * W * 1.4) - fy;
    const d = contrast(rgba, w, h, q, x0, y0, W, sw + 2 * fx, sh + 2 * fy, box, 2);
    fits(halved(d), all.map(t => t.half), 0, 0, 1e3, 1e3).forEach(([c, x, y], j) => got[j].push([c, d, 2 * x, 2 * y]));
  }
  return got.map((g, j) => Math.max(...g.sort((a, b) => b[0] - a[0]).slice(0, 2).map(([, d, x, y]) => fits(d, [all[j].spots[0]], x - 2, y - 2, x + 2, y + 2)[0][0])));
}
// the groups what look() found could be from; true when there are any
function askTwins(hits, rgba, w, h, scale) {
  asked = [];
  if (!at || !hits.length || !twins.size) return false;
  // the corners it finds are a bit inside the real ones
  const [cx, cy] = [0, 1].map(k => at.reduce((s, p) => s + p[k], 0) / 4), q = at.map(([x, y]) => [(cx + (x - cx) * 1.02) * scale, (cy + (y - cy) * 1.02) * scale]);
  const near = new Set(hits.filter(([id, s]) => s > hits[0][1] - .2 && twins.has(id)).slice(0, 8).map(([id]) => twins.get(id).group));
  for (const n of [...near].slice(0, 2)) {
    const all = groups[n], [sym, art] = [1, 2].map(k => all[0].spots[k] && likeSpot(rgba, w, h, q, k, all.map(t => t.spots[k])));
    asked.push({all, sym, art});
  }
  return asked.length > 0;
}
// [[one, other, over 0 when it's the other and under 0 for the one, as the log
// of the odds, 1], ...] for each two in those
function tellTwins(rgba, w, h, q) {
  const out = [];
  for (const {all, sym, art} of asked) {
    const num = likeNumber(rgba, w, h, q, all);
    for (let a = 0; a < all.length; a++) for (let b = a + 1; b < all.length; b++) {
      const more = (v, by, best) => (v[a] - v[b]) * (by + best * Math.max(v[a], v[b])), holo = all[a].holo - all[b].holo;
      out.push([all[a].id, all[b].id, -(more(num, 25.1, 20.1) + (all[a].base || all[b].base ? 0 : more(sym, 2.7, 2.7)) + (holo ? 3.1 * (art[a] - art[b]) : 0)), 1]);
    }
  }
  return out;
}

/* ---- the World Championships decks' signatures */
// Each is the ordinary card with one player's signature printed over the
// bottom right of its art. signatures.py has what each player's looks like and
// where it is on each card, so: take the ordinary card's own detail out of that
// spot, and see how much what's left is like each of the signatures it could be.
const signed = new Map(), ordinary = new Map();       // the ordinary card's id -> the spot, and its signed ones; a signed one's -> the ordinary one's
function loadSigned(buf) {
  const v = new DataView(buf), px = new Uint8Array(buf), looks = [];
  if (v.getUint32(0) !== 0x43584731) throw new Error("not CXG1");
  let o = 8;
  for (let n = v.getUint16(4, true); n--;) {
    const w = px[o], h = px[o + 1], t = new Float32Array(w * h);
    let m = 0, l = 0;
    for (let i = 0; i < t.length; i++) m += t[i] = px[o + 2 + i];
    m /= t.length;
    for (let i = 0; i < t.length; i++) l += (t[i] -= m) * t[i];
    l = Math.sqrt(l) || 1;
    for (let i = 0; i < t.length; i++) t[i] /= l;
    looks.push({w, h, t}); o += 2 + w * h;
  }
  for (let n = v.getUint16(6, true); n--;) {
    const id = v.getUint32(o, true), x = px[o + 4], y = px[o + 5] * 2, w = px[o + 6], h = px[o + 7], many = px[o + 8] & 127, yellow = px[o + 8] > 127, by = [];
    const own = px.subarray(o + 9, o += 9 + (w * h + 1 >> 1));
    for (let i = 0; i < many; i++, o += 9) by.push({id: v.getUint32(o, true), look: looks[v.getUint16(o + 4, true)], x: px[o + 6] - x, y: px[o + 7] * 2 - y, far: px[o + 8] & 127, wide: px[o + 8] > 127 ? 20 : 6});
    for (const b of by) ordinary.set(b.id, id);
    signed.set(id, {id, x, y, w, h, own, yellow, by});
  }
}
// where (u, v) of the card is in the picture
function spotAt([a, b, c, d], u, v) {
  const sx = a[0] - b[0] + c[0] - d[0], sy = a[1] - b[1] + c[1] - d[1], x1 = b[0] - c[0], x2 = d[0] - c[0], y1 = b[1] - c[1], y2 = d[1] - c[1], z = x1 * y2 - x2 * y1 || 1e-9;
  const g = (sx * y2 - x2 * sy) / z, k = (x1 * sy - sx * y1) / z, m = g * u + k * v + 1;
  return [((b[0] - a[0] + g * b[0]) * u + (d[0] - a[0] + k * d[0]) * v + a[0]) / m, ((b[1] - a[1] + g * b[1]) * u + (d[1] - a[1] + k * d[1]) * v + a[1]) / m];
}
// [[a signed one's id, how much it's like its signature], ...], the likest first
function whoSigned(rgba, w, h, q, m) {
  const S = 6, W = m.w + 2 * S, H = m.h + 2 * S, n = m.w * m.h;
  const A = m.plain ||= Float32Array.from({length: n}, (_, i) => ((i & 1 ? m.own[i >> 1] >> 4 : m.own[i >> 1] & 15) - 7.5) / 3.5);
  let sa = 0, aa = 0;
  for (let i = 0; i < n; i++) { sa += A[i]; aa += A[i] * A[i]; }
  aa -= sa * sa / n;
  // how well the ordinary card fits a picture of the spot, W wide, from there on
  const fitAt = (pic, W, at) => {
    let c = 0, s = 0, ss = 0, i = 0;
    for (let y = 0; y < m.h; y++) for (let x = 0, p = at + y * W; x < m.w; x++, p++, i++) { const v = pic[p]; c += v * A[i]; s += v; ss += v * v; }
    const cov = c - s * sa / n, k = Math.max(0, cov / (aa + 1e-6));
    return {fit: cov / Math.sqrt(aa * (ss - s * s / n) + 1e-6), k, mean: (s - k * sa) / n};
  };
  let pic = detail(rgba, w, h, q, m.x - S, m.y - S, W, H), top = null, dx = 0, dy = 0;
  for (let y = 0; y <= 2 * S; y++) for (let x = 0; x <= 2 * S; x++) { const f = fitAt(pic, W, y * W + x); if (!top || f.fit > top.fit) { top = f; dx = x - S; dy = y - S; } }
  // the corners look() finds are a little off, so they're moved until the
  // ordinary card's art fits the best: across, down, wider, taller, leaning
  const cx = m.x + m.w / 2, cy = m.y + m.h / 2, by = [dx, dy, 0, 0, 0, 0];
  const moved = b => [[0, 0], [CW, 0], [CW, CH], [0, CH]].map(([x, y]) => spotAt(q, (x + b[0] + b[2] * (x - cx) + b[3] * (y - cy)) / CW, (y + b[1] + b[4] * (x - cx) + b[5] * (y - cy)) / CH));
  const look = b => { const p = detail(rgba, w, h, moved(b), m.x, m.y, m.w, m.h); return {...fitAt(p, m.w, 0), p}; };
  top = look(by);
  if (top.fit > .15) for (const step of [1, .5, .25]) for (let i = 0; i < 6; i++) for (const way of [1, -1]) {
    const to = [...by];
    to[i] += way * step * (i < 2 ? 1 : .02);
    const f = look(to);
    if (f.fit > top.fit) { top = f; by[i] = to[i]; break; }
  }
  const {k, mean} = top;
  pic = top.p;
  const left = new Float32Array(n);
  for (let y = 0, i = 0; y < m.h; y++) for (let x = 0; x < m.w; x++, i++) left[i] = Math.min(1.2, Math.max(-1.2, pic[i] - mean - k * A[i]));
  return m.by.map(b => {
    const {w: tw, h: th, t} = b.look;
    let best = 0, bx = 0, by = 0;
    for (let y = Math.max(0, b.y - b.far); y <= Math.min(m.h - th, b.y + b.far); y++) for (let x = Math.max(0, b.x - b.wide); x <= Math.min(m.w - tw, b.x + b.wide); x++) {
      let c = 0, s = 0, ss = 0;
      for (let j = 0, i = 0; j < th; j++) for (let l = 0, p = (y + j) * m.w + x; l < tw; l++, p++, i++) { const v = left[p]; c += v * t[i]; s += v; ss += v * v; }
      // shiny ink is lighter or darker than the art, depending on the light
      const like = Math.abs(c) / Math.sqrt(ss - s * s / (tw * th) + 1e-6);
      if (like > best) { best = like; bx = x; by = y; }
    }
    return [b.id, best - (b.far > 12 ? .05 : 0), bx + m.x, by + m.y];          // where it is on this one is a guess: anywhere near is more often a bit like it
  }).sort((a, b) => b[1] - a[1]);
}

// how yellow its border is. These decks' are silver, whatever the ordinary card's is
function yellowness(rgba, w, h, q) {
  const all = [];
  for (const [box, W, H] of [[[.07, .012, .93, .022], 40, 2], [[.07, .978, .93, .988], 40, 2], [[.017, .05, .03, .95], 2, 60], [[.97, .05, .983, .95], 2, 60]]) {
    const v = part(rgba, w, h, q, box, W, H, false), n = W * H;
    for (let i = 0; i < n; i++) { const r = v[i], g = v[n + i], b = v[2 * n + i]; all.push((Math.min(r, g) - b) / (Math.max(r, g, b) + 8)); }
  }
  return all.sort((a, b) => a - b)[all.length >> 1];
}
// for what look() found: [[the ordinary card's id, is its border yellow, how
// yellow this one's is, whoSigned()'s answer], ...]
function tellSigned(hits, rgba, w, h, scale) {
  if (!at || !hits.length || !signed.size) return [];
  const q = at.map(([x, y]) => [x * scale, y * scale]), ids = new Set();
  for (const [id, s] of hits) if (s > hits[0][1] - .2 && ids.size < 5) { const o = signed.has(id) ? id : ordinary.get(id); if (o) ids.add(o); }
  if (!ids.size) return [];
  const yellow = yellowness(rgba, w, h, q);
  return [...ids].map(id => [id, signed.get(id).yellow, yellow, whoSigned(rgba, w, h, q, signed.get(id)).map(([i, s]) => [i, s])]);
}

/* ---- foil, and the 1st Edition stamp */
// Three small neural networks (and focused()'s numbers), taught with thousands of sellers' photos
// (finish_train.py in PokeSniper). finish.bin: "CXF1", how long its description
// is, that, then the weights, a byte each.
function readNets(buf) {
  const v = new DataView(buf);
  if (v.getUint32(0) !== 0x43584631) throw new Error("not CXF1");
  const n = v.getUint32(4, true), about = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n)));
  const raw = new Int8Array(buf, 8 + n);
  for (const net of Object.values(about)) for (const l of net.layers || []) {
    // each output's own scale
    const size = l.i * l.k * (l.kw || l.k), w = new Float32Array(l.o * size);
    for (let o = 0; o < l.o; o++) for (let i = 0; i < size; i++) w[o * size + i] = raw[l.at + o * size + i] * l.scale[o];
    l.w = w;
  }
  return about;
}
function loadNets(buf) {
  nets = readNets(buf);
  if (nets.look) focus();
}
// x: {c, w, h, v: channel after channel}. A layer looks at k x k and moves by s;
// kw, sw and pw are for ones that go another way across, and p for no edge
// (written out for the usual 3 x 3 and rows of 5: a phone has a few of these to do
// for every look)
function conv(x, l) {
  const {k, s, kw = k, sw = s, p: pad = k >> 1, pw = kw >> 1} = l, W = x.w + 2 * pw, H = x.h + 2 * pad;
  const w = Math.floor((W - kw) / sw) + 1, h = Math.floor((H - k) / s) + 1, n = w * h, out = new Float32Array(l.o * n), f = l.w;
  let v = x.v;
  if (pw || pad) {
    v = new Float32Array(x.c * W * H);
    for (let c = 0, from = 0; c < x.c; c++) for (let y = 0; y < x.h; y++, from += x.w) v.set(x.v.subarray(from, from + x.w), (c * H + y + pad) * W + pw);
  }
  for (let o = 0, wi = 0; o < l.o; o++) {
    const to = o * n;
    for (let c = 0; c < l.i; c++) {
      const at = c * W * H;
      if (k === 3 && kw === 3) {
        const a = f[wi], b = f[wi + 1], d = f[wi + 2], e = f[wi + 3], g = f[wi + 4], i = f[wi + 5], j = f[wi + 6], m = f[wi + 7], r = f[wi + 8];
        wi += 9;
        for (let y = 0, q = to; y < h; y++) for (let p = at + y * s * W, t = p + W, u = t + W, end = q + w; q < end; q++, p += sw, t += sw, u += sw)
          out[q] += a * v[p] + b * v[p + 1] + d * v[p + 2] + e * v[t] + g * v[t + 1] + i * v[t + 2] + j * v[u] + m * v[u + 1] + r * v[u + 2];
      } else for (let ky = 0; ky < k; ky++) {
        if (kw === 5) {
          const a = f[wi], b = f[wi + 1], d = f[wi + 2], e = f[wi + 3], g = f[wi + 4];
          wi += 5;
          for (let y = 0, q = to; y < h; y++) for (let p = at + (y * s + ky) * W, end = q + w; q < end; q++, p += sw) out[q] += a * v[p] + b * v[p + 1] + d * v[p + 2] + e * v[p + 3] + g * v[p + 4];
        } else for (let kx = 0; kx < kw; kx++) {
          const a = f[wi++];
          if (a) for (let y = 0, q = to; y < h; y++) for (let p = at + (y * s + ky) * W + kx, end = q + w; q < end; q++, p += sw) out[q] += a * v[p];
        }
      }
    }
    const b = l.b[o];
    for (let q = to; q < to + n; q++) { const z = out[q] + b; out[q] = l.relu && z < 0 ? 0 : z; }
  }
  return {c: l.o, w, h, v: out};
}
// the part of a card from (u0, v0) to (u1, v1), straightened: red, green and
// blue, or only how bright; so many looks across and down at each pixel
function part(rgba, w, h, q, [u0, v0, u1, v1], W, H, gray, by = 2) {
  const [a, b, c, d] = q, sx = a[0] - b[0] + c[0] - d[0], sy = a[1] - b[1] + c[1] - d[1];
  const x1 = b[0] - c[0], x2 = d[0] - c[0], y1 = b[1] - c[1], y2 = d[1] - c[1], z = x1 * y2 - x2 * y1 || 1e-9;
  const g = (sx * y2 - x2 * sy) / z, k = (x1 * sy - sx * y1) / z;
  const A = b[0] - a[0] + g * b[0], B = d[0] - a[0] + k * d[0], D = b[1] - a[1] + g * b[1], E = d[1] - a[1] + k * d[1];
  const n = W * H, out = new Float32Array(gray ? n : 3 * n), t = by * by;
  for (let j = 0, i = 0; j < H; j++) for (let l = 0; l < W; l++, i++) for (let s = 0; s < t; s++) {
    const u = u0 + (u1 - u0) * (l + (s % by + .5) / by) / W, r = v0 + (v1 - v0) * (j + ((s / by | 0) + .5) / by) / H, m = g * u + k * r + 1;
    const px = Math.min(w - 1, Math.max(0, (A * u + B * r + a[0]) / m | 0)), py = Math.min(h - 1, Math.max(0, (D * u + E * r + a[1]) / m | 0)), p = (py * w + px) * 4;
    if (gray) out[i] += (.299 * rgba[p] + .587 * rgba[p + 1] + .114 * rgba[p + 2]) / t;
    else { out[i] += rgba[p] / t; out[n + i] += rgba[p + 1] / t; out[2 * n + i] += rgba[p + 2] / t; }
  }
  return out;
}
// [regular, reverse holo, Master Ball, Poke Ball, another ball, energy]: how
// much it's like each
function foilOf(rgba, w, h, q) {
  const f = nets.foil, v = part(rgba, w, h, q, [f.edge, f.edge, 1 - f.edge, 1 - f.edge], f.w, f.h, false);
  let m = 0, s = 0;
  for (const p of v) m += p;
  m /= v.length;
  for (const p of v) s += (p - m) ** 2;
  s = Math.sqrt(s / v.length) + 8;
  for (let i = 0; i < v.length; i++) v[i] = (v[i] - m) / s;
  let x = {c: 3, w: f.w, h: f.h, v};
  for (const l of f.layers) if (l.relu) x = conv(x, l);
  return [...conv({c: 2 * x.c, w: 1, h: 1, v: ends(x)}, f.layers.at(-1)).v];
}
// each one's average and its most
function ends(x) {
  const n = x.w * x.h, out = new Float32Array(2 * x.c);
  for (let c = 0; c < x.c; c++) {
    let t = 0, top = -1e9;
    for (let i = c * n; i < (c + 1) * n; i++) { t += x.v[i]; if (x.v[i] > top) top = x.v[i]; }
    out[c] = t / n; out[x.c + c] = top;
  }
  return out;
}
// what one part of the card shows, by its local contrast. first: over 0, there's
// a 1st Edition stamp down its left side. ball: over 0, the pattern's Master
// Balls, under 0 Poke Balls
// local contrast only: each spot next to the average of the 21 x 21 around it,
// edges repeated
function nearby(g, W, H) {
  const R = 10, v = new Float32Array(W * H);
  // (one line of sums that takes the next in and lets the last one go)
  const mean = src => {
    const row = new Float32Array(W * H), out = new Float32Array(W * H), sums = new Float64Array(W);
    for (let y = 0; y < H; y++) {
      const at = y * W, last = at + W - 1;
      let t = 0;
      for (let d = -R; d <= R; d++) t += src[Math.min(last, at + Math.max(0, d))];
      for (let x = 0; x < W; x++) { row[at + x] = t; t += src[Math.min(last, at + x + R + 1)] - src[at + Math.max(0, x - R)]; }
    }
    for (let d = -R; d <= R; d++) { const at = Math.min(H - 1, Math.max(0, d)) * W; for (let x = 0; x < W; x++) sums[x] += row[at + x]; }
    for (let y = 0; y < H; y++) {
      const next = Math.min(H - 1, y + R + 1) * W, gone = Math.max(0, y - R) * W;
      for (let x = 0, at = y * W; x < W; x++) { out[at + x] = sums[x] / 441; sums[x] += row[next + x] - row[gone + x]; }
    }
    return out;
  };
  const m = mean(g), s = mean(g.map((p, i) => (p - m[i]) ** 2));
  for (let i = 0; i < v.length; i++) v[i] = (g[i] - m[i]) / (Math.sqrt(Math.max(0, s[i])) + 12);
  return v;
}
function spotOf(f, rgba, w, h, q) {
  let x = {c: 1, w: f.w, h: f.h, v: nearby(part(rgba, w, h, q, f.box, f.w, f.h, true), f.w, f.h)};
  for (const l of f.layers) x = conv(x, l);
  const n = x.w * x.h, sum = c => { let t = 0; for (let i = c * n; i < (c + 1) * n; i++) t += Math.exp(Math.min(60, 2 * x.v[i])); return Math.log(t) / 2; };
  return x.c > 1 ? sum(0) - sum(1) : sum(0);
}

/* ---- what language it's in, and its number */
// words.bin (words_train.py in PokeSniper): "tongue" tells the writing apart,
// [English, Japanese, Korean, Chinese], and "foot" reads the number along the
// bottom of the card, a letter (or none) for each few pixels across.
let words = null;
const logs = v => { const top = Math.max(...v), t = Math.log(v.reduce((a, x) => a + Math.exp(x - top), 0)) + top; return v.map(x => x - t); };
function tongueOf(rgba, w, h, q) {
  if (!words) return null;
  const f = words.tongue;
  let x = {c: 1, w: f.w, h: f.h, v: nearby(part(rgba, w, h, q, f.box, f.w, f.h, true), f.w, f.h)};
  for (const l of f.layers.slice(0, -1)) x = conv(x, l);
  return logs([...conv({c: 2 * x.c, w: 1, h: 1, v: ends(x)}, f.layers.at(-1)).v]);
}
// nums: the numbers it could be, as printed -> how likely each is (its log)
function numberFits(rgba, w, h, q, nums) {
  if (!words) return nums.map(() => 0);
  const f = words.foot, last = f.layers.at(-1);
  let x = {c: 1, w: f.w, h: f.h, v: nearby(part(rgba, w, h, q, f.box, f.w, f.h, true), f.w, f.h)};
  for (const l of f.layers.slice(0, -1)) x = conv(x, l);
  // the most each of the last ones sees anywhere up or down
  const row = new Float32Array(x.c * x.w).fill(-1e9);
  for (let c = 0; c < x.c; c++) for (let y = 0; y < x.h; y++) for (let i = 0; i < x.w; i++) row[c * x.w + i] = Math.max(row[c * x.w + i], x.v[(c * x.h + y) * x.w + i]);
  const o = conv({c: x.c, w: x.w, h: 1, v: row}, last), at = Array.from({length: o.w}, (_, i) => logs(Array.from({length: o.c}, (_, c) => o.v[c * o.w + i])));
  const add = (a, b) => a === -Infinity ? b : b === -Infinity ? a : Math.max(a, b) + Math.log1p(Math.exp(-Math.abs(a - b)));
  return nums.map(num => {
    // every way of writing it out over the columns, nothing (0) between letters
    const say = [0]; for (const k of num) say.push(f.letters.indexOf(k) + 1, 0);
    let was = say.map((k, i) => i < 2 ? at[0][k] : -Infinity);
    for (let t = 1; t < at.length; t++) was = say.map((k, i) => at[t][k] + add(add(was[i], i ? was[i - 1] : -Infinity), i > 1 && k && k !== say[i - 2] ? was[i - 2] : -Infinity));
    return add(was.at(-1), was.at(-2));
  });
}
// what the card look() found last is like, in the sharper picture
function finish(rgba, w, h, scale, what) {
  if (!at || !nets || !what) return null;
  const q = at.map(([x, y]) => [x * scale, y * scale]);
  return {foil: what.foil ? foilOf(rgba, w, h, q) : null, first: what.first ? spotOf(nets.first, rgba, w, h, q) : null, ball: what.ball ? spotOf(nets.ball, rgba, w, h, q) : null};
}

/* ---- a graded card's label */
// Three more networks, taught with 5,700 sellers' photos of slabs
// (slabs/ in PokeSniper): "where" says whose label is above the card, if
// there is one, and exactly where it is; "grade" reads the grade off it, and
// "cert" its number. labels.bin is like finish.bin. Its "kinds" have, for each
// company's label, where on it the grade and the number are.
let labels = null;
const normal = (v, least) => {
  let m = 0, s = 0;
  for (const p of v) m += p;
  m /= v.length;
  for (const p of v) s += (p - m) ** 2;
  s = Math.sqrt(s / (v.length - 1)) + least;
  return v.map(p => (p - m) / s);
};
function run(net, v, c) {
  let x = {c, w: net.w, h: net.h, v};
  for (const l of net.layers) x = conv(l.i > x.c ? {c: x.v.length, w: 1, h: 1, v: x.v} : x, l);
  return x;
}
const likely = v => { const top = Math.max(...v), e = Array.from(v, x => Math.exp(x - top)), s = e.reduce((a, b) => a + b); return e.map(x => x / s); };
// How many pixels wide the card has to be for its label's number to be
// readable, and how sure of it to be: they print it in different sizes. With
// sellers' photos it hadn't seen, that gave a number for 5 in 6, and 97 in 100
// of those were right. TAG's is tiny and sideways, and too often came out wrong
const CLEAR = {PSA: [0, .5], ACE: [0, .5], CGC: [330, .5], BGS: [450, .5], SGC: [450, .5]};
// q: the card's corners in the picture. -> {co, how sure it is that it's
// theirs, g: the grade, gs: how sure, cert, cs}, null when it's not a slab
function readLabel(rgba, w, h, q) {
  if (!labels) return null;
  const {where, grade, cert, kinds, on, lens} = labels;
  const o = run(where, normal(part(rgba, w, h, q, where.box, where.w, where.h, false), 8), 3).v;
  const is = likely(o.slice(0, kinds.length)), k = is.indexOf(Math.max(...is)), kind = kinds[k];
  if (!kind || is[k] < .8) return null;
  // the label itself, straightened: its corners are off from where they'd be on most
  const its = on.map(([u, v], i) => spotAt(q, u + o[kinds.length + 2 * i] / 10, v + o[kinds.length + 2 * i + 1] / 10));
  const [[X0, Y0], , [X1, Y1]] = labels.rect, spot = ([x0, x1, y0, y1], up) => {
    const at = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => spotAt(its, (x - X0) / (X1 - X0), (y - Y0) / (Y1 - Y0)));
    return up ? [at[3], at[0], at[1], at[2]] : at;          // it's written upwards
  };
  const whole = [0, 0, 1, 1], out = {co: kind.co, sure: is[k], g: "", gs: 0, cert: "", cs: 0};
  const a = run(grade, normal(part(rgba, w, h, spot(kind.grade), whole, grade.w, grade.h, false), 8), 3).v, n = labels.grades.length;
  const p = likely(a.slice(0, n)), half = likely(a.slice(n));
  for (const [i, g] of labels.grades.entries()) if (!labels.only[g] || labels.only[g].includes(kind.co)) for (const [j, s] of half.entries()) {
    if (j && (!+g || +g > 9 || kind.co === "ACE" || (kind.co === "PSA" && g === "9"))) continue;
    if (p[i] * s > out.gs) { out.gs = p[i] * s; out.g = g + (j ? ".5" : ""); }
  }
  if (!kind.cert || !CLEAR[kind.co]) return out;
  const c = run(cert, normal(part(rgba, w, h, spot(kind.cert, kind.up), whole, cert.w, cert.h, true), 6), 1), many = c.c;
  let sure = 1, last = many - 1;
  for (let x = 0; x < c.w; x++) {
    const p = likely(Array.from({length: many}, (_, i) => c.v[i * c.w + x])), i = p.indexOf(Math.max(...p));
    if (i !== last || i === many - 1) sure = Math.min(sure, p[i]);
    if (i !== last && i < many - 1) out.cert += labels.letters[i];
    last = i;
  }
  const [wide, least] = CLEAR[kind.co], ok = sure > least && Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) >= wide && lens[kind.co].includes(out.cert.length) && /^\d+$/.test(out.cert);
  if (ok) out.cs = sure; else out.cert = "";
  return out;
}
if (typeof self !== "undefined" && typeof module === "undefined") self.onmessage = e => {
  const m = e.data;
  try {
    if (m.load) postMessage({ready: load(m.load)});
    else if (m.marks) loadMarks(m.marks);
    else if (m.nets) loadNets(m.nets);
    else if (m.more) loadMore(m.more);
    else if (m.signed) loadSigned(m.signed);
    else if (m.twins) loadTwins(m.twins);
    else if (m.labels) labels = readNets(m.labels);
    else if (m.reader) words = readNets(m.reader);
    else if (m.words) postMessage({look: m.look, tongue: tongueOf(m.words.rgba, m.words.w, m.words.h, m.words.q)});
    else if (m.foot) postMessage({look: m.look, fits: numberFits(m.foot.rgba, m.foot.w, m.foot.h, m.foot.q, m.nums)});
    else if (m.num) postMessage({look: m.look, told: tellTwins(m.num.rgba, m.num.w, m.num.h, m.num.q)});
    else if (m.slab) postMessage({look: m.look, slab: readLabel(m.slab.rgba, m.slab.w, m.slab.h, m.slab.q)});
    else {
      const hits = look(m.rgba, m.w, m.h, m.boxes);
      if (!hits.length) return postMessage({look: m.look, hits, told: [], signed: [], finish: null, at: null});
      // what the rest go by is where things are on an upright card
      if (sideways) return postMessage({look: m.look, hits, sideways, told: [], signed: [], finish: null, at: at.map(([x, y]) => [x / m.w, y / m.h])});
      postMessage({look: m.look, hits, twins: askTwins(hits, m.big, m.bw, m.bh, m.bw / m.w), told: [...tell(hits, m.big, m.bw, m.bh, m.bw / m.w).filter(([a, b]) => !twins.has(a) || twins.get(a).group !== twins.get(b)?.group)], signed: tellSigned(hits, m.big, m.bw, m.bh, m.bw / m.w), finish: finish(m.big, m.bw, m.bh, m.bw / m.w, m.finish), at: at && at.map(([x, y]) => [x / m.w, y / m.h])});
    }
  } catch (x) { postMessage({look: m.look, error: x.message}); }
};
else if (typeof module !== "undefined") module.exports = {tongueOf, numberFits, loadWords: b => { words = readNets(b); }, loadTwins, askTwins, tellTwins, likeNumber, twins, groups, where: () => at, readLabel, loadLabels: b => { labels = readNets(b); }, loadSigned, whoSigned, tellSigned, yellowness, signed, load, loadMore, sideways: () => sideways, look, quads, loadMarks, tell, signs, judge, marks, loadNets, foilOf, spot: (name, ...a) => spotOf(nets[name], ...a)};          // for testing it with Node
