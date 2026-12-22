/*
 * Cardex's card recognizer: a worker, so the camera stays smooth while it
 * looks. It compares a picture with every card's in scan.bin, which
 * scan_index.py in PokeSniper builds: feature() here and there have to work
 * out the same 128 numbers.
 *
 * In:  {load: scan.bin's bytes} once, then {look: number, rgba, w, h, boxes},
 *      boxes being where in the picture the card might be: [[x, y, w, h]...].
 * Out: {ready: how many cards}, then {look, hits: [[card id, how alike]...]},
 *      the best 40 first (1 is identical, a good match is over about .8).
 */
"use strict";
const GX = 8, GY = 11, CX = 4, CY = 5, WEIGHT = .8, DIMS = GX * GY + 2 * CX * CY;
let ids = null, table = null;

function load(buf) {
  const view = new DataView(buf);
  if (view.getUint32(0) !== 0x43585331) throw new Error("not a scan index");       // "CXS1"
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
// running sums of brightness and the two color channels, so the average of
// any box is four lookups
function sums(rgba, w, h) {
  const W = w + 1, out = [0, 1, 2].map(() => new Float64Array(W * (h + 1)));
  for (let y = 0, p = 0; y < h; y++) {
    let a = 0, b = 0, c = 0;
    for (let x = 0; x < w; x++, p += 4) {
      const Y = .299 * rgba[p] + .587 * rgba[p + 1] + .114 * rgba[p + 2], at = (y + 1) * W + x + 1;
      a += Y; b += (rgba[p] - Y) * .713; c += (rgba[p + 2] - Y) * .564;
      out[0][at] = out[0][at - W] + a; out[1][at] = out[1][at - W] + b; out[2][at] = out[2][at - W] + c;
    }
  }
  return {W, h, w, out};
}
function grid(S, ch, box, nx, ny, to, at) {
  const t = S.out[ch], X = [], Y = [];
  for (let i = 0; i <= nx; i++) X.push(Math.min(S.w, Math.max(0, Math.round(box[0] + box[2] * i / nx))));
  for (let i = 0; i <= ny; i++) Y.push(Math.min(S.h, Math.max(0, Math.round(box[1] + box[3] * i / ny))));
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const n = (X[i + 1] - X[i]) * (Y[j + 1] - Y[j]);
    to[at++] = n ? (t[Y[j + 1] * S.W + X[i + 1]] - t[Y[j] * S.W + X[i + 1]] - t[Y[j + 1] * S.W + X[i]] + t[Y[j] * S.W + X[i]]) / n : 0;
  }
}
const mean = (v, a, b) => { let s = 0; for (let i = a; i < b; i++) s += v[i]; return s / (b - a); };
function feature(S, box) {
  const v = new Float32Array(DIMS), L = GX * GY, C = CX * CY;
  grid(S, 0, box, GX, GY, v, 0); grid(S, 1, box, CX, CY, v, L); grid(S, 2, box, CX, CY, v, L + C);
  for (const [a, b] of [[0, L], [L, L + C], [L + C, DIMS]]) { const m = mean(v, a, b); for (let i = a; i < b; i++) v[i] -= m; }
  let s = 0, c = 0, n = 0;
  for (let i = 0; i < L; i++) s += v[i] * v[i];
  for (let i = L; i < DIMS; i++) c += v[i] * v[i];
  s = 1 / (Math.sqrt(s / L) + 6) / Math.sqrt(L); c = WEIGHT / (Math.sqrt(c / (2 * C)) + 4) / Math.sqrt(2 * C);
  for (let i = 0; i < DIMS; i++) { v[i] *= i < L ? s : c; n += v[i] * v[i]; }
  n = n ? 1 / Math.sqrt(n) : 0;
  for (let i = 0; i < DIMS; i++) v[i] *= n;
  return v;
}
function look(rgba, w, h, boxes) {
  const S = sums(rgba, w, h), best = new Float32Array(ids.length).fill(-1);
  for (const box of boxes) {
    const q = feature(S, box);
    for (let i = 0, k = 0; i < best.length; i++) {
      let s = 0;
      for (let j = 0; j < DIMS; j += 4, k += 4) s += q[j] * table[k] + q[j + 1] * table[k + 1] + q[j + 2] * table[k + 2] + q[j + 3] * table[k + 3];
      if (s > best[i]) best[i] = s;
    }
  }
  return Array.from(best.keys()).sort((a, b) => best[b] - best[a]).slice(0, 40).map(i => [ids[i], best[i]]);
}
if (typeof self !== "undefined" && typeof module === "undefined") self.onmessage = e => {
  const m = e.data;
  try {
    if (m.load) postMessage({ready: load(m.load)});
    else postMessage({look: m.look, hits: look(m.rgba, m.w, m.h, m.boxes)});
  } catch (x) { postMessage({look: m.look, error: x.message}); }
};
else if (typeof module !== "undefined") module.exports = {load, look};          // for testing it with Node
