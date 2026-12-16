// IndexedDB: Metadaten je Aufnahme + fortlaufende Datenblöcke (crash-sicher alle paar Sekunden).
const DB_NAME = 'ekg-logger';
let dbp;
function db() {
  return dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore('recordings', { keyPath: 'id' });
      d.createObjectStore('chunks', { keyPath: ['recId', 'n'] });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const out = fn(t.objectStore(store));
    t.oncomplete = () => res(out?.result ?? out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error ?? new Error('Transaktion abgebrochen'));
  });
}
export const putMeta = (m) => tx('recordings', 'readwrite', (s) => s.put(m));
export const allMeta = () => tx('recordings', 'readonly', (s) => s.getAll());
export const putChunk = (c) => tx('chunks', 'readwrite', (s) => s.put(c));
export const getChunks = (id) => tx('chunks', 'readonly', (s) => s.getAll(IDBKeyRange.bound([id, 0], [id, Infinity])));
export async function deleteRec(id) {
  await tx('chunks', 'readwrite', (s) => s.delete(IDBKeyRange.bound([id, 0], [id, Infinity])));
  await tx('recordings', 'readwrite', (s) => s.delete(id));
}
