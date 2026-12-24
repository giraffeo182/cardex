// The card pictures saved on the phone, by TCGplayer's number: written by the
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
  return {
    get: id => use(db => answer(store(db, "pics").get(id))),
    count: () => use(db => answer(store(db, "pics").count())),
    ids: () => use(db => answer(store(db, "pics").getAllKeys())),
    bytes: () => use(async db => await answer(store(db, "meta").get("bytes")) || 0),
    async none(since) {
      return use(async db => {
        const s = store(db, "none"), [ids, at] = await Promise.all([answer(s.getAllKeys()), answer(s.getAll())]);
        return ids.filter((_, i) => at[i] > since);
      });
    },
    // got: [[id, ArrayBuffer]...], none: [id...]
    put: (got, none = []) => use(db => new Promise((ok, no) => {
      const t = db.transaction(["pics", "none", "meta"], "readwrite"), meta = t.objectStore("meta");
      t.oncomplete = () => ok();
      t.onabort = () => no(t.error);
      for (const [id, buf] of got) t.objectStore("pics").put(buf, id);
      for (const id of none) t.objectStore("none").put(Date.now(), id);
      const was = meta.get("bytes");
      was.onsuccess = () => meta.put((was.result || 0) + got.reduce((n, [, b]) => n + b.byteLength, 0), "bytes");
    })),
    clear: () => use(db => new Promise((ok, no) => {
      const t = db.transaction(["pics", "none", "meta"], "readwrite");
      t.oncomplete = () => ok();
      t.onabort = () => no(t.error);
      for (const s of ["pics", "none", "meta"]) t.objectStore(s).clear();
    })),
  };
})();
