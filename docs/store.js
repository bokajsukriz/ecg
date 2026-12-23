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

function db() {
  return dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    // dauert das Öffnen ungewöhnlich lange, Hinweis zeigen (weiter warten, nicht aufgeben)
    const slow = setTimeout(() => notify('Die Datenbank öffnet nicht. Bitte alle anderen Fenster und Tabs dieser App bzw. von bokajsukriz.github.io schließen.'), 5000);
    r.onupgradeneeded = (e) => migrate(r.result, e.oldVersion);
    r.onsuccess = () => {
      clearTimeout(slow);
      const d = r.result;
      // eine neuere Version der App in einem anderen Tab will migrieren: Verbindung freigeben
      d.onversionchange = () => { d.close(); dbp = null; };
      d.onclose = () => { dbp = null; };
      notify('');
      res(d);
    };
    r.onerror = () => { clearTimeout(slow); dbp = null; rej(r.error); };
    // Ein anderer Tab hält eine ältere Version offen: Hinweis zeigen und warten, bis er sie freigibt
    r.onblocked = () => notify('Die Datenbank ist in einem anderen Tab oder Fenster geöffnet. Bitte dort schließen; die App macht dann automatisch weiter.');
  });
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
export const deleteEntryForever = (id) => tx('entries', 'readwrite', (s) => s.delete(id));

// ---- Einstellungen
export async function getSetting(key, fallback = null) {
  const r = await tx('settings', 'readonly', (s) => s.get(key));
  return r === undefined ? fallback : r.value;
}
export const setSetting = (key, value) => tx('settings', 'readwrite', (s) => s.put({ key, value }));
export async function allSettings() {
  const rows = await tx('settings', 'readonly', (s) => s.getAll());
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

/** Endgültig löschen (nur aus dem Papierkorb heraus) */
export async function deleteRec(id) {
  await tx('chunks', 'readwrite', (s) => s.delete(IDBKeyRange.bound([id, 0], [id, Infinity])));
  await tx('blobs', 'readwrite', (s) => s.delete(id));
  await tx('analyses', 'readwrite', (s) => s.delete(id));
  await tx('recordings', 'readwrite', (s) => s.delete(id));
}

// ---- alles löschen oder ersetzen: eine einzige Transaktion, also ganz oder gar nicht (z. B. wenn der Speicher nicht reicht)
const DATA_STORES = ['recordings', 'chunks', 'blobs', 'analyses', 'entries'];
async function txAll(fn) {
  const d = await db(), names = [...DATA_STORES, 'settings'];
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

export async function isEmpty() {
  const [r, e] = await Promise.all([tx('recordings', 'readonly', (s) => s.count()), tx('entries', 'readonly', (s) => s.count())]);
  return r === 0 && e === 0;
}
