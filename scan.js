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
 * Out: {ready: how many cards}, then {look, hits: [[card id, how alike]...]},
 *      the best 40 first (1 is identical).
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
function look(rgba, w, h, boxes) {
  const places = [...quads(rgba, w, h, 12), ...boxes.map(boxed)], see = q => feature(straighten(rgba, w, h, q));
  const first = compare(places.map(see), NEAR);
  // then the corners of the likeliest places are fitted better, against the
  // cards that came closest
  const score = new Map(first.map(([i, s]) => [i, s])), spots = [...new Set(first.map(f => f[2]))].slice(0, TRIES);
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
  }
  return [...score].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([i, s]) => [ids[i], s]);
}
if (typeof self !== "undefined" && typeof module === "undefined") self.onmessage = e => {
  const m = e.data;
  try {
    if (m.load) postMessage({ready: load(m.load)});
    else postMessage({look: m.look, hits: look(m.rgba, m.w, m.h, m.boxes)});
  } catch (x) { postMessage({look: m.look, error: x.message}); }
};
else if (typeof module !== "undefined") module.exports = {load, look, quads};          // for testing it with Node
