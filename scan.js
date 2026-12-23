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
 *      {marks: some of stamp_index.py's} any time, and big, bw, bh: the same
 *      picture as rgba but sharper, to look for stamps in.
 * Out: {ready: how many cards}, then {look, hits: [[card id, how alike]...],
 *      told}: the best 40 first (1 is identical), and which of two that look
 *      the same it's more like: [[one, other, under 0 for the one, over 0 for the other]...].
 */
"use strict";
const GX = 10, GY = 14, CELL = 5, DIMS = GX * GY;
let ids = null, table = null;

function load(buf) {
  const view = new DataView(buf);
  if (view.getUint32(0) !== 0x43585332) throw new Error("not a scan index");       // "CXS2"
  const n = view.getUint32(4, true), raw = new Int8Array(buf, 8 + 4 * n, n * DIMS);
  ids = new Uint32Array(buf.slice(8, 8 + 4 * n));
  table = new Float32Array(n * DIMS);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = i * DIMS; k < (i + 1) * DIMS; k++) s += raw[k] * raw[k];
    s = s ? 1 / Math.sqrt(s) : 0;
    for (let k = i * DIMS; k < (i + 1) * DIMS; k++) table[k] = raw[k] * s;
  }
  return n;
}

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
function lines(g, w, h, flip, lo, hi, keep) {
  const across = flip ? h : w, along = flip ? w : h, mid = along / 2, from = Math.round(along * .3), to = Math.round(along * .7), all = [];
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
function quads(rgba, w, h, keep) {
  const {gx, gy} = edges(rgba, w, h), K = 12;
  const L = lines(gx, w, h, false, 2, Math.round(w * .46), K), R = lines(gx, w, h, false, Math.round(w * .54), w - 2, K);
  const T = lines(gy, w, h, true, 2, Math.round(h * .46), K), B = lines(gy, w, h, true, Math.round(h * .54), h - 2, K);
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
  return v;
}
// the closest cards to any of these, best first: [[row, how alike, which q]...]
function compare(qs, keep) {
  const best = new Float32Array(ids.length).fill(-1), by = new Uint8Array(ids.length);
  for (let n = 0; n < qs.length; n++) for (let i = 0, k = 0, q = qs[n]; i < best.length; i++) {
    let s = 0;
    for (let j = 0; j < DIMS; j += 4, k += 4) s += q[j] * table[k] + q[j + 1] * table[k + 1] + q[j + 2] * table[k + 2] + q[j + 3] * table[k + 3];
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
let at = null;                                        // where the last look found the card
function look(rgba, w, h, boxes) {
  const places = [...quads(rgba, w, h, 12), ...boxes.map(boxed)], see = q => feature(straighten(rgba, w, h, q));
  const first = compare(places.map(see), NEAR);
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
          let t = 0;
          for (let j = 0, k = i * DIMS; j < DIMS; j++, k++) t += v[j] * table[k];
          if (t > s) score.set(i, t);
          if (t > top) { top = t; to = p; }
        }
      }
      q = to;
    }
    if (top > most) { most = top; at = q; }
  }
  return [...score].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([i, s]) => [ids[i], s]);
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
if (typeof self !== "undefined" && typeof module === "undefined") self.onmessage = e => {
  const m = e.data;
  try {
    if (m.load) postMessage({ready: load(m.load)});
    else if (m.marks) loadMarks(m.marks);
    else {
      const hits = look(m.rgba, m.w, m.h, m.boxes);
      postMessage({look: m.look, hits, told: tell(hits, m.big, m.bw, m.bh, m.bw / m.w)});
    }
  } catch (x) { postMessage({look: m.look, error: x.message}); }
};
else if (typeof module !== "undefined") module.exports = {load, look, quads, loadMarks, tell, signs, marks};          // for testing it with Node
