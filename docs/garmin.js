// Verbindung zur eigenen Garmin-Zwischenstation (server/garmin-worker.js, Einrichtung in doku/GARMIN_SERVER.md).
// Die App unterschreibt jede Anfrage. Der private Teil des Schlüsselpaars ist als „nicht auslesbar“ erzeugt: Er liegt in einer eigenen
// kleinen Datenbank, gerät so nie in Backups und lässt sich auch von Skripten nur benutzen, nicht kopieren.
const DB = 'ekg-garmin', STORE = 'k', ALG = { name: 'ECDSA', namedCurve: 'P-256' };

const rq = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
async function withStore(mode, fn) {
  const o = indexedDB.open(DB, 1);
  o.onupgradeneeded = () => o.result.createObjectStore(STORE);
  const d = await rq(o);
  try {
    const t = d.transaction(STORE, mode), done = new Promise((res, rej) => { t.oncomplete = res; t.onerror = t.onabort = () => rej(t.error); });
    const [v] = await Promise.all([fn(t.objectStore(STORE)), done]);
    return v;
  } finally { d.close(); }
}
const read = (k) => withStore('readonly', (s) => rq(s.get(k)));
const write = (k, v) => withStore('readwrite', (s) => rq(s.put(v, k)));
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Öffentlicher Schlüssel als Text oder null, solange keiner erzeugt ist */
export async function publicKey() {
  const p = await read('pair');
  return p ? b64(await crypto.subtle.exportKey('raw', p.publicKey)) : null;
}
/** Neues Schlüsselpaar erzeugen; ein vorhandenes wird ersetzt */
export async function createKey() {
  await write('pair', await crypto.subtle.generateKey(ALG, false, ['sign', 'verify']));
  return publicKey();
}
export const serverUrl = () => read('url').then((u) => u || null);
/** Adresse prüfen: nur https und nur Cloudflare Workers → 'https://name.konto.workers.dev' oder null */
export function parseServer(text) {
  const s = String(text || '').trim();
  let u;
  try { u = new URL(/^[a-z]+:\/\//i.test(s) ? s : 'https://' + s); } catch { return null; }
  return u.protocol === 'https:' && !u.port && !u.username && /^[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(u.hostname) ? u.origin : null;
}
export const setServer = (origin) => write('url', origin);
export const disconnect = () => withStore('readwrite', (s) => rq(s.clear()));

export class GarminError extends Error { constructor(code, info = {}) { super(code); this.code = code; Object.assign(this, info); } }

/** Eine Abfrage stellen: name wie in QUERIES des Servers, params z. B. { from, to }. Antwort: Daten oder null (nichts vorhanden). */
export async function request(name, params = {}) {
  const [pair, server] = [await read('pair'), await serverUrl()];
  if (!pair || !server) throw new GarminError('nicht-eingerichtet');
  const url = new URL(`/v1/${name}`, server);
  url.search = new URLSearchParams(params);
  const time = String(Date.now());
  const text = ['GET', url.host, url.pathname + url.search, time].join('\n');
  const sign = b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, new TextEncoder().encode(text)));
  let res;
  try {
    res = await fetch(url, { headers: { 'X-Zeit': time, 'X-Unterschrift': sign }, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', redirect: 'error', signal: AbortSignal.timeout(50000) });
  } catch { throw new GarminError('nicht-erreichbar'); }
  const json = await res.json().catch(() => undefined);
  if (!res.ok) throw new GarminError(json?.error || 'antwort', { status: res.status, garmin: json?.garmin, wait: Number(res.headers.get('Retry-After')) || null });
  if (json === undefined) throw new GarminError('antwort', { status: res.status });
  return json;
}

const TEXT = {
  'nicht-eingerichtet': 'Die Verbindung ist noch nicht eingerichtet.',
  'nicht-erreichbar': 'Der Server ist nicht erreichbar. Bitte Internetverbindung, Adresse und Werbeblocker prüfen.',
  einrichtung: 'Auf dem Server fehlt GARMIN_KEY oder APP_KEY.',
  unterschrift: 'Der Server erkennt dieses Handy nicht. Stimmt APP_KEY mit dem öffentlichen Schlüssel oben überein?',
  uhrzeit: 'Die Uhr des Handys weicht mehr als 2 Minuten ab. Bitte automatische Uhrzeit einschalten.',
  herkunft: 'Der Server nimmt nur Anfragen der veröffentlichten App an.',
  'garmin-schluessel': 'Garmin hat den Garmin-Schlüssel abgelehnt. Abgelaufen, widerrufen oder unvollständig eingetragen?',
  'garmin-anmeldung': 'Die Anmeldung bei Garmin ist fehlgeschlagen. Bitte später noch einmal versuchen.',
  'garmin-nicht-erreichbar': 'Der Server erreicht Garmin nicht. Bitte später noch einmal versuchen.',
  'zu-viele': 'Zu viele Anfragen bei Garmin. Bitte später noch einmal versuchen.',
  garmin: 'Garmin hat diese Abfrage abgelehnt.',
};
export const errorText = (e) => (TEXT[e?.code] || 'Unerwartete Antwort des Servers.') + (e?.garmin ? ` (Garmin: HTTP ${e.garmin})` : '');
/** Fehler, bei denen weitere Abfragen zwecklos sind */
export const isFatal = (e) => e?.code !== 'garmin' && e?.code !== 'garmin-antwort';
