// The pictures saved on the phone, by their key (see key): written by the
// page (savePics in app.js), read by the service worker (sw.js). A database and
// not the cache the rest is in, because that slows down with tens of thousands
// of things in it. "none" has the cards TCGplayer has no picture of, and when
// that was, so they aren't asked for every time.
"use strict";
const Pics = (() => {
  let opening = null;
  const open = () => opening ||= new Promise((ok, no) => {
    const r = indexedDB.open("cardex-pics", 1);
    r.onupgradeneeded = () => { for (const s of ["pics", "none", "meta"]) r.result.createObjectStore(s); };
    r.onsuccess = () => { r.result.onclose = () => { opening = null; }; ok(r.result); };
    r.onerror = () => { opening = null; no(r.error); };
  });
  const answer = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  // iPhones drop the connection now and then: once more on a new one
  async function use(what) {
    try { return await what(await open()); }
    catch (e) { if (e?.name === "QuotaExceededError") throw e; opening = null; return what(await open()); }
  }
  const store = (db, s) => db.transaction(s).objectStore(s);
  // what a picture's kept under: TCGplayer's number for its small picture of a
  // card, minus that for the big one, and the address for one from anywhere else
  const CARD = /^https:\/\/tcgplayer-cdn\.tcgplayer\.com\/product\/(\d+)_(200w|in_1000x1000)\.jpg$/;
  const key = url => { const m = CARD.exec(url); return m ? (m[2] === "200w" ? 1 : -1) * m[1] : new URL(url).href; };
  return {
    key,
    get: id => use(db => answer(store(db, "pics").get(id))),
    count: () => use(db => answer(store(db, "pics").count())),
    ids: () => use(db => answer(store(db, "pics").getAllKeys())),
    bytes: () => use(async db => await answer(store(db, "meta").get("bytes")) || 0),
    // [[key, when it was looked for]...]
    none: () => use(async db => {
      const s = store(db, "none"), [ids, at] = await Promise.all([answer(s.getAllKeys()), answer(s.getAll())]);
      return ids.map((id, i) => [id, at[i]]);
    }),
    // got: [[key, {b: ArrayBuffer, t: its type}]...], none: [key...]
    put: (got, none = []) => use(db => new Promise((ok, no) => {
      const t = db.transaction(["pics", "none", "meta"], "readwrite"), meta = t.objectStore("meta");
      t.oncomplete = () => ok();
      t.onabort = () => no(t.error);
      for (const [id, x] of got) t.objectStore("pics").put(x, id);
      for (const id of none) t.objectStore("none").put(Date.now(), id);
      const was = meta.get("bytes");
      was.onsuccess = () => meta.put((was.result || 0) + got.reduce((n, [, x]) => n + x.b.byteLength, 0), "bytes");
    })),
    clear: () => use(db => new Promise((ok, no) => {
      const t = db.transaction(["pics", "none", "meta"], "readwrite");
      t.oncomplete = () => ok();
      t.onabort = () => no(t.error);
      for (const s of ["pics", "none", "meta"]) t.objectStore(s).clear();
    })),
  };
})();

// Sellers' photos of the cards that sold, one size of each. TCGplayer shows those
// to anybody but lets no other site read them, so they can't go in the database:
// a cache takes one as it came, without the page seeing what's in it, and the
// service worker hands it to the picture on the page. In 64 caches, by the start
// of their id, since a big one is slow.
const Sold = (() => {
  const SIZE = 1000, NAME = "cardex-sold-", UUID = /^[0-9a-f-]{36}$/i;
  const url = (id, height = SIZE) => `https://static.tcgplayer.com/${btoa(JSON.stringify({key: `${id}.jpg`, edits: {resize: {height}}}))}`;
  const box = id => caches.open(NAME + (parseInt(id.slice(0, 2), 16) & 63));
  const each = async what => { for (const k of await caches.keys()) if (k.startsWith(NAME)) await what(k); };
  const idOf = address => {
    try { const id = JSON.parse(atob(new URL(address).pathname.slice(1))).key.slice(0, 36); return UUID.test(id) ? id : null; } catch { return null; }
  };
  return {
    url,
    // the saved one for this address, whatever size that asks for
    match: async address => { const id = idOf(address); return id ? (await box(id)).match(url(id)) : undefined; },
    has: async id => !!await (await box(id)).match(url(id)),
    put: async (id, response) => (await box(id)).put(url(id), response),
    drop: async id => (await box(id)).delete(url(id)),
    ids: async () => {
      const out = [], boxes = (await caches.keys()).filter(k => k.startsWith(NAME));
      await Promise.all(Array.from({length: 8}, async () => { for (let k; k = boxes.pop();) for (const r of await (await caches.open(k)).keys()) { const id = idOf(r.url); if (id) out.push(id); } }));
      return out;
    },
    clear: () => each(k => caches.delete(k)),
  };
})();
