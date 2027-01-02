// IndexedDB: Quelle der Wahrheit. Schema nur per Migration ändern, nie neu anlegen.
//   v1 (Entwurf): recordings (Metadaten eigener Aufnahmen), chunks (Datenblöcke, alle 3 s gesichert)
//   v2: blobs (unveränderte Original-ZIPs importierter Aufnahmen), analyses (abgeleitete Auswertungen),
//       entries (Einträge ohne Rohdaten: summaries.csv, Tageseinträge), settings
const DB_NAME = 'ekg-logger';
export const DB_VERSION = 2;
let dbp;

export function migrate(d, oldVersion) {
  if (oldVersion < 1) {
    d.createObjectStore('recordings', { keyPath: 'id' });
    d.createObjectStore('chunks', { keyPath: ['recId', 'n'] });
  }
  if (oldVersion < 2) {
    d.createObjectStore('blobs', { keyPath: 'id' });
    d.createObjectStore('analyses', { keyPath: 'id' });
    d.createObjectStore('entries', { keyPath: 'entry_id' });
    d.createObjectStore('settings', { keyPath: 'key' });
  }
}

// Hinweis-Funktion der App (Banner), z. B. wenn die Datenbank von einem anderen Tab blockiert wird
let notify = () => {};
export function onNotice(fn) { notify = fn; }

/** Datenbank bei `idb` öffnen (Hauptspeicher oder geschützter Speicher) und bei Bedarf anlegen */
function openAt(idb) {
  return new Promise((res, rej) => {
    const r = idb.open(DB_NAME, DB_VERSION);
    // dauert das Öffnen ungewöhnlich lange, Hinweis zeigen (weiter warten, nicht aufgeben)
    const slow = setTimeout(() => notify('Die Datenbank öffnet nicht. Bitte alle anderen Fenster und Tabs dieser App bzw. von bokajsukriz.github.io schließen.'), 5000);
    r.onupgradeneeded = (e) => migrate(r.result, e.oldVersion);
    r.onsuccess = () => { clearTimeout(slow); notify(''); res(r.result); };
    r.onerror = () => { clearTimeout(slow); rej(r.error); };
    // Ein anderer Tab hält eine ältere Version offen: Hinweis zeigen und warten, bis er sie freigibt
    r.onblocked = () => notify('Die Datenbank ist in einem anderen Tab oder Fenster geöffnet. Bitte dort schließen; die App macht dann automatisch weiter.');
  });
}
function db() {
  if (dbp) return dbp;
  const mine = openHome().then((d) => {
    const drop = () => { if (dbp === mine) dbp = null; };
    // eine neuere Version der App in einem anderen Tab will migrieren: Verbindung freigeben
    d.onversionchange = () => { d.close(); drop(); };
    d.onclose = drop;
    return d;
  });
  mine.catch(() => { if (dbp === mine) dbp = null; });
  return dbp = mine;
}

// ---- Geschützter Speicher (Storage Buckets, Chrome ab 122; Vorbild: Chor-App)
// Einen eigenen, dauerhaft zugesagten Bucket nimmt Chrome vom Aufräumen bei vollem Gerät aus, den Hauptspeicher auf Android nicht verlässlich.
// Umzug vor dem ersten Datenbankzugriff: alles kopieren und zurücklesen → Vermerk im Bucket, erst damit gilt er → ab dem nächsten Start
// die alte Datenbank löschen. Bei jedem Fehler davor bleibt der Hauptspeicher gültig und unverändert.
// Der Vermerk liegt in einer eigenen kleinen Datenbank: so gerät er nie in Backups und übersteht „Alle Daten löschen“.
const BUCKET = 'ekg-daten', MARK_DB = 'ekg-umzug', WINDOW_LOCK = 'ekg-logger-fenster';
const HOME_KEY = 'ekg-datenort', FAIL_KEY = 'ekg-umzug-fehler';
const api = () => globalThis.navigator?.storageBuckets ?? null;
let bucket = null, home = 'main', locked = false, movedNow = false, moveProblem = null;
const ls = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* gesperrt: der Vermerk genügt */ } },
};
const rq = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

/** Vermerk „Umzug fertig“ lesen, mit value schreiben */
async function mark(b, value) {
  const r = b.indexedDB.open(MARK_DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore('m');
  const d = await rq(r);
  try {
    if (value === undefined) return await rq(d.transaction('m').objectStore('m').get('done'));
    await new Promise((res, rej) => {
      const t = d.transaction('m', 'readwrite', { durability: 'strict' });
      t.oncomplete = res; t.onerror = t.onabort = () => rej(t.error);
      t.objectStore('m').put(value, 'done');
    });
    return value;
  } finally { d.close(); }
}
/** Liegen die Daten im Bucket? true/false; null = unklar, Hauptspeicher ist da. Wirft, statt mit einer leeren Datenbank weiterzumachen. */
async function locate() {
  const hinted = ls.get(HOME_KEY) === 'bucket';
  const names = await api().keys().catch(() => null);
  if (names && !names.includes(BUCKET)) { if (hinted) ls.set(HOME_KEY, null); return false; }
  try {
    if (!names) throw new Error('keine Antwort');
    bucket = await api().open(BUCKET, { persisted: true });
    const m = await mark(bucket);
    if (m) ls.set(HOME_KEY, 'bucket');
    return !!m;
  } catch (cause) {
    const main = await indexedDB.databases?.().then((l) => l.some((d) => d.name === DB_NAME), () => false);
    if (hinted || !main) throw new Error('Der geschützte Speicher lässt sich gerade nicht öffnen. Bitte die App ganz schließen und neu öffnen.', { cause });
    return null;
  }
}
async function openHome() {
  if (!api() || !navigator.locks) return openAt(indexedDB);
  let there = await locate();
  if (!locked) {
    if (there === false && mayMove()) await alone(async () => { if ((await locate()) === false) await move(); });
    // Solange ein Fenster offen ist, hält es diese Sperre: niemand zieht um, während es schreibt
    await new Promise((res, rej) => { navigator.locks.request(WINDOW_LOCK, { mode: 'shared' }, () => { res(); return new Promise(() => {}); }).catch(rej); });
    locked = true;
    there = await locate();
    if (there && !movedNow) setTimeout(() => cleanUp().catch((e) => console.warn('Alte Datenbank nicht gelöscht', e)), 5000);
  }
  home = there ? 'bucket' : 'main';
  return openAt(there ? bucket.indexedDB : indexedDB);
}
/** fn nur ausführen, wenn kein anderes Fenster der App offen ist (kurz warten: beim Neuladen gibt die alte Seite ihre Sperre erst frei) */
async function alone(fn) {
  let got = false;
  try { await navigator.locks.request(WINDOW_LOCK, { signal: AbortSignal.timeout(1500) }, () => { got = true; return fn(); }); } catch (e) { if (got) throw e; moveProblem = 'fenster'; }
}
/** Nach einem Fehlschlag beim Kopieren erst nach einem Tag wieder von selbst versuchen */
function mayMove() {
  let f = null; try { f = JSON.parse(ls.get(FAIL_KEY)); } catch { /* egal */ }
  if (!f || f.reason === 'zusage' || !(Date.now() - f.at < 86400000)) return true;
  moveProblem = f.reason; return false;
}
export const retryMove = () => ls.set(FAIL_KEY, null);

/** Gleichheit gespeicherter Werte (Binärdaten bytegenau) */
export function same(a, b) {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Object.prototype.toString.call(a) !== Object.prototype.toString.call(b)) return false;
  if (a instanceof Date) return a.getTime() === b.getTime();
  if (a instanceof ArrayBuffer) return same(new Uint8Array(a), new Uint8Array(b));
  if (ArrayBuffer.isView(a)) {
    if (a.byteLength !== b.byteLength) return false;
    const x = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), y = new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
    return true;
  }
  if (typeof a.kind === 'string' && typeof a.isSameEntry === 'function') return a.kind === b.kind && a.name === b.name; // Backup-Ordner
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.hasOwn(b, k) && same(a[k], b[k]));
}
const problem = (reason, message = reason) => Object.assign(new Error(message), { reason });
const putAll = (d, name, rows) => new Promise((res, rej) => {
  const t = d.transaction(name, 'readwrite', { durability: 'strict' }); // „fertig“ heißt wirklich auf dem Datenträger
  t.oncomplete = res; t.onerror = t.onabort = () => rej(t.error ?? new Error('Transaktion abgebrochen'));
  for (const x of rows) t.objectStore(name).put(x);
});
const ALL_STORES = ['recordings', 'chunks', 'blobs', 'analyses', 'entries', 'settings'];
const countAll = async (d) => Object.fromEntries(await Promise.all(ALL_STORES.map(async (n) => [n, await rq(d.transaction(n).objectStore(n).count())])));
/** Einen Speicher in Portionen kopieren und jede zurücklesen */
async function copyStore(from, to, name, step) {
  const n = name === 'blobs' ? 2 : 50, key = from.transaction(name).objectStore(name).keyPath;
  const keyOf = (x) => (Array.isArray(key) ? key.map((k) => x[k]) : x[key]);
  for (let last = null; ;) {
    const get = (d, range) => rq(d.transaction(name).objectStore(name).getAll(range, n));
    const rows = await get(from, last === null ? null : IDBKeyRange.lowerBound(last, true));
    if (!rows.length) return;
    await putAll(to, name, rows);
    const first = keyOf(rows[0]); last = keyOf(rows.at(-1));
    if (!same(rows, await get(to, IDBKeyRange.bound(first, last)))) throw problem('pruefung', `${name}: Kopie stimmt nicht überein`);
    step(rows.length);
  }
}
const dropBucket = async () => { if ((await api().keys()).includes(BUCKET)) await api().delete(BUCKET); };

async function move() {
  let from, to;
  try {
    await dropBucket(); // Rest eines abgebrochenen Versuchs
    await navigator.storage?.persist?.().catch(() => false);
    const b = await api().open(BUCKET, { persisted: true });
    if (!(await b.persisted()) && !(await b.persist().catch(() => false))) throw problem('zusage');
    from = await openAt(indexedDB); to = await openAt(b.indexedDB);
    const counts = await countAll(from), total = Object.values(counts).reduce((x, y) => x + y, 0);
    let done = 0;
    for (const n of ALL_STORES) await copyStore(from, to, n, (k) => { done += k; notify(`Deine Daten ziehen in den geschützten Speicher um: ${Math.round((100 * done) / total)} % …`); });
    if (!same(counts, await countAll(to)) || !same(counts, await countAll(from))) throw problem('pruefung', 'Anzahl stimmt nicht überein');
    await mark(b, { at: new Date().toISOString(), counts });
    movedNow = true; moveProblem = null; ls.set(FAIL_KEY, null); ls.set(HOME_KEY, 'bucket');
  } catch (e) {
    to?.close(); to = null;
    moveProblem = e?.reason || (/quota/i.test(`${e?.name} ${e?.message}`) ? 'voll' : 'fehler');
    ls.set(FAIL_KEY, JSON.stringify({ at: Date.now(), reason: moveProblem }));
    if (moveProblem !== 'zusage') console.warn('Umzug in den geschützten Speicher', e);
    await dropBucket().catch(() => {});
  } finally { from?.close(); to?.close(); notify(''); }
}
/** Ab dem nächsten Start: alte Datenbank löschen. Hat ein Fenster mit einer älteren App-Version noch hineingeschrieben, Fehlendes vorher nachholen. */
async function cleanUp() {
  if (!(await indexedDB.databases()).some((d) => d.name === DB_NAME)) return;
  const old = await openAt(indexedDB);
  try {
    if (!same((await mark(bucket)).counts, await countAll(old))) {
      const now = await db();
      for (const n of ['recordings', 'chunks', 'blobs', 'entries']) {
        const have = new Set((await rq(now.transaction(n).objectStore(n).getAllKeys())).map(String));
        for (const k of await rq(old.transaction(n).objectStore(n).getAllKeys())) if (!have.has(String(k))) await putAll(now, n, [await rq(old.transaction(n).objectStore(n).get(k))]);
      }
    }
  } finally { old.close(); }
  await new Promise((res, rej) => { const r = indexedDB.deleteDatabase(DB_NAME); r.onsuccess = r.onblocked = res; r.onerror = () => rej(r.error); });
}
/** Liegen die Daten im geschützten Speicher? */
/** Die Android-App hat einen eigenen Speicher, den das Handy nie von selbst leert */
const native = () => !!globalThis.ekgNative;
export const isProtected = async () => { await db(); return home === 'bucket' || native(); };
/** Für die Anzeige unter „Mehr → Speicher“ */
export async function storageState() {
  await db();
  const s = home === 'bucket' ? bucket : globalThis.navigator?.storage;
  return { native: native(), home, supported: !!api(), problem: moveProblem, persisted: !!(await s?.persisted?.()), estimate: (await s?.estimate?.()) ?? null };
}

async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const out = fn(t.objectStore(store));
    t.oncomplete = () => res(out instanceof IDBRequest ? out.result : out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error ?? new Error('Transaktion abgebrochen'));
  });
}

// ---- eigene Aufnahmen (wie bisher) und importierte (kind: 'import')
export const putMeta = (m) => tx('recordings', 'readwrite', (s) => s.put(m));
export const getMeta = (id) => tx('recordings', 'readonly', (s) => s.get(id));
export const allMeta = () => tx('recordings', 'readonly', (s) => s.getAll());
export const putChunk = (c) => tx('chunks', 'readwrite', (s) => s.put(c));
export const getChunks = (id) => tx('chunks', 'readonly', (s) => s.getAll(IDBKeyRange.bound([id, 0], [id, Infinity])));

// ---- Original-ZIPs importierter Aufnahmen (unverändert)
export const putBlob = (b) => tx('blobs', 'readwrite', (s) => s.put(b));
export const getBlob = (id) => tx('blobs', 'readonly', (s) => s.get(id));

// ---- Auswertungen (abgeleitet, jederzeit neu berechenbar)
export const putAnalysis = (a) => tx('analyses', 'readwrite', (s) => s.put(a));
export const getAnalysis = (id) => tx('analyses', 'readonly', (s) => s.get(id));
export const allAnalyses = () => tx('analyses', 'readonly', (s) => s.getAll());

// ---- Einträge ohne Rohdaten
export const putEntry = (e) => tx('entries', 'readwrite', (s) => s.put(e));
export const getEntry = (id) => tx('entries', 'readonly', (s) => s.get(id));
export const allEntries = () => tx('entries', 'readonly', (s) => s.getAll());
/** gone: auf Wunsch gelöscht, kommt auch mit einem älteren Backup nicht wieder (importer.js) */
export async function deleteEntryForever(id, { gone = false } = {}) { if (gone) await noteGone(id); await tx('entries', 'readwrite', (s) => s.delete(id)); }
const GONE_MAX = 5000;
const noteGone = (id) => tx('settings', 'readwrite', (s) => { const r = s.get('gone'); r.onsuccess = () => s.put({ key: 'gone', value: [...new Set([...(r.result?.value || []), String(id)])].slice(-GONE_MAX) }); return r; });

// ---- Einstellungen
export async function getSetting(key, fallback = null) {
  const r = await tx('settings', 'readonly', (s) => s.get(key));
  if (r?.value?.ekgDir) return globalThis.ekgNative?.dir(r.value) ?? fallback; // Backup-Ordner der Android-App (native.js)
  return r === undefined ? fallback : r.value;
}
let settingHook = null;
/** fn(Schlüssel) nach jeder geänderten Einstellung (app.js: Backup vormerken) */
export const onSetting = (fn) => { settingHook = fn; };
export async function setSetting(key, value) { const r = await tx('settings', 'readwrite', (s) => s.put({ key, value })); settingHook?.(key); return r; }
export async function allSettings() {
  const rows = await tx('settings', 'readonly', (s) => s.getAll());
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

/** Endgültig löschen (nur aus dem Papierkorb heraus) */
export async function deleteRec(id, { gone = true } = {}) {
  if (gone) await noteGone(id);
  await tx('chunks', 'readwrite', (s) => s.delete(IDBKeyRange.bound([id, 0], [id, Infinity])));
  await tx('blobs', 'readwrite', (s) => s.delete(id));
  await tx('analyses', 'readwrite', (s) => s.delete(id));
  await tx('recordings', 'readwrite', (s) => s.delete(id));
}

// ---- alles löschen oder ersetzen: eine einzige Transaktion, also ganz oder gar nicht (z. B. wenn der Speicher nicht reicht)
const DATA_STORES = ALL_STORES.filter((n) => n !== 'settings');
async function txAll(fn) {
  const d = await db(), names = ALL_STORES;
  return new Promise((res, rej) => {
    const t = d.transaction(names, 'readwrite');
    t.oncomplete = () => res();
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error ?? new Error('Transaktion abgebrochen'));
    fn(Object.fromEntries(names.map((n) => [n, t.objectStore(n)])));
  });
}
/** Alles löschen, auch Einstellungen und den gemerkten Backup-Ordner */
export const wipeAll = () => txAll((s) => { for (const o of Object.values(s)) o.clear(); });
/** Messungen und Einträge vollständig ersetzen; Einstellungen: genannte Schlüssel setzen bzw. entfernen, übrige bleiben */
export const replaceAll = ({ metas, blobs, entries, settings = {}, dropSettings = [] }) => txAll((s) => {
  for (const n of DATA_STORES) s[n].clear();
  for (const m of metas) s.recordings.put(m);
  for (const b of blobs) s.blobs.put(b);
  for (const e of entries) s.entries.put(e);
  for (const k of dropSettings) s.settings.delete(k);
  for (const [key, value] of Object.entries(settings)) s.settings.put({ key, value });
});

/** Import: alles Neue in einem Zug; wird die App dabei beendet, ist nichts halb eingespielt */
export const addAll = ({ metas, blobs, entries, settings = {}, dropAnalyses = [], dropEntries = [] }) => txAll((s) => {
  for (const id of dropEntries) s.entries.delete(id);
  for (const id of dropAnalyses) s.analyses.delete(id); // Angaben geändert: neu auswerten
  for (const m of metas) s.recordings.put(m);
  for (const b of blobs) s.blobs.put(b);
  for (const e of entries) s.entries.put(e);
  for (const [key, value] of Object.entries(settings)) s.settings.put({ key, value });
});

export async function isEmpty() {
  const [r, e] = await Promise.all([tx('recordings', 'readonly', (s) => s.count()), tx('entries', 'readonly', (s) => s.count())]);
  return r === 0 && e === 0;
}
