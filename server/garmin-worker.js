// Garmin-Zwischenstation als Cloudflare Worker: holt Werte über die Garmin Personal API und reicht sie an die EKG-App weiter.
// Einrichtung: doku/GARMIN_SERVER.md. Diese eine Datei wird im Cloudflare-Dashboard eingefügt, ohne Build und ohne Bibliotheken.
//
// Regeln: Nichts speichern, nichts protokollieren (kein console.*). Nur Anfragen mit gültiger Unterschrift der App beantworten.
// Nur die Abfragen aus QUERIES, nur lesend, nie eine vom Aufrufer gelieferte Adresse.
// Variablen: GARMIN_KEY (Secret, persönlicher Garmin-Schlüssel), APP_KEY (öffentlicher Schlüssel der App; mehrere mit Leerzeichen trennen).

const APP_ORIGIN = 'https://bokajsukriz.github.io';
const GARMIN = 'https://personal.connectapi.garmin.com';
const TOKEN_PATH = '/personalapitoken-service/personal-api/personal-api-key/token';
const MAX_SKEW_MS = 120000;  // so alt darf eine Unterschrift höchstens sein
const MAX_DAYS = 28;         // Garmin lehnt beim Stress längere Zeiträume ab
const TIMEOUT_MS = 20000;

// Erlaubte Abfragen: Parameter und Pfad bei Garmin. Pfade wie in Garmins eigenem Client „garmin-connect-personal-api-python“ 1.1.0.
const RANGE = ['from', 'to'], DAY = ['day'], ID = ['id'];
const QUERIES = {
  'tage': [RANGE, (p) => `/usersummary-service/v2/dailysummaries?startDate=${p.from}&endDate=${p.to}`],
  'schritte': [RANGE, (p) => `/usersummary-service/stats/steps/daily/${p.from}/${p.to}`],
  'stress': [RANGE, (p) => `/usersummary-service/stats/stress/daily/${p.from}/${p.to}`],
  'trinken': [RANGE, (p) => `/usersummary-service/stats/hydration/daily/${p.from}/${p.to}`],
  'schlaf': [RANGE, (p) => `/sleep-service/sleep/dailySleepSummariesByDate?startDate=${p.from}&endDate=${p.to}`],
  'schlaf-nacht': [DAY, (p) => `/sleep-service/sleep/dailySleep?date=${p.day}`],
  'hrv': [RANGE, (p) => `/hrv-service/hrv/daily/${p.from}/${p.to}`],
  'hrv-nacht': [DAY, (p) => `/hrv-service/hrv/${p.day}`],
  'body-battery': [RANGE, (p) => `/wellness-service/wellness/bodyBattery/reports/daily?startDate=${p.from}&endDate=${p.to}`],
  'puls-tag': [DAY, (p) => `/wellness-service/wellness/dailyHeartRate?date=${p.day}`],
  'spo2-tag': [DAY, (p) => `/wellness-service/wellness/daily/spo2acclimation/${p.day}`],
  'vo2max': [RANGE, (p) => `/metrics-service/metrics/maxmet/daily/${p.from}/${p.to}`],
  'fitnessalter': [DAY, (p) => `/fitnessage-service/fitnessage/v2/${p.day}`],
  'pulszonen': [[], () => '/biometric-service/heartRateZones/v2'],
  'gewicht': [RANGE, (p) => `/weight-service/weight/range/${p.from}/${p.to}?includeAll=true`],
  'gewichtsziel': [RANGE, (p) => `/goal-service/goal/user/effective/weightgoal/${p.from}/${p.to}`],
  'ernaehrung': [DAY, (p) => `/nutrition-service/food/logs/${p.day}`],
  'wellness': [RANGE, (p) => `/wellnessactivity-service/activity/summary/range/${p.from}/${p.to}`],
  'aktivitaeten': [RANGE, (p) => `/activitylist-service/activities/search/activities?start=0&limit=200&startDate=${p.from}&endDate=${p.to}`],
  'aktivitaet': [ID, (p) => `/activity-service/activity/${p.id}`],
  // Heikle Gruppen: Die App fragt sie nur ab, wenn sie dort eingeschaltet sind.
  'aktivitaeten-ort': [RANGE, (p) => `/activitylist-service/activities/search/activities?start=0&limit=200&startDate=${p.from}&endDate=${p.to}`, { place: true }],
  'aktivitaet-datei': [ID, (p) => `/download-service/files/activity/${p.id}`, { file: true }],
  'zyklus': [DAY, (p) => `/periodichealth-service/menstrualcycle/summary/${p.day}`],
  'zyklus-tag': [DAY, (p) => `/periodichealth-service/menstrualcycle/dayview/${p.day}?todayDate=${p.day}`],
  'profil': [[], () => '/userprofile-service/userprofile/settings'],
};

// Nie weitergeben: Angaben zum Konto. Der Ort nur bei den Abfragen mit place; Garmin setzt ihn auch in den Namen der Aktivität.
const ACCOUNT = /^owner|profile|displayName|fullName|userName|email|^user(Id|Uuid)$/i;
const PLACE = /latitude|longitude|polyline|location|^(start|end|min|max)?(lat|lon|lng)$|^activityName$|^description$|image|^(city|country)/i;
function clean(v, place = false) {
  if (Array.isArray(v)) return v.map((x) => clean(x, place));
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.entries(v).filter(([k]) => !ACCOUNT.test(k) && (place || !PLACE.test(k))).map(([k, x]) => [k, clean(x, place)]));
}

class Fail extends Error { constructor(status, error, extra) { super(error); Object.assign(this, { status, error, extra }); } }

const COMMON = {
  'Access-Control-Allow-Origin': APP_ORIGIN, 'Vary': 'Origin', 'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'", 'Referrer-Policy': 'no-referrer',
};
const reply = (status, body, headers = {}) => new Response(body, { status, headers: { ...COMMON, 'Content-Type': 'application/json', ...headers } });

const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Unterschrift prüfen: ECDSA P-256 über Methode, Server, Pfad samt Parametern und Zeitpunkt */
async function verify(req, url, env) {
  const keys = String(env.APP_KEY || '').split(/\s+/).filter(Boolean);
  if (!keys.length || !env.GARMIN_KEY) throw new Fail(503, 'einrichtung');
  const time = req.headers.get('X-Zeit') || '', sign = req.headers.get('X-Unterschrift') || '';
  if (!/^\d{13}$/.test(time) || !/^[\w-]{86}$/.test(sign)) throw new Fail(401, 'unterschrift');
  const data = new TextEncoder().encode(['GET', url.host, url.pathname + url.search, time].join('\n'));
  let ok = false;
  for (const k of keys) {
    try {
      const key = await crypto.subtle.importKey('raw', unb64(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
      ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, unb64(sign), data);
    } catch { /* unlesbarer Eintrag in APP_KEY zählt nicht */ }
    if (ok) break;
  }
  if (!ok) throw new Fail(401, 'unterschrift');
  // Erst nach gültiger Unterschrift: Die Auskunft „Uhr geht falsch“ bekommt nur die eigene App
  if (Math.abs(Date.now() - Number(time)) > MAX_SKEW_MS) throw new Fail(401, 'uhrzeit');
}

const isDay = (s) => { if (!/^20\d\d-\d\d-\d\d$/.test(s)) return false; const d = new Date(s + 'T00:00:00Z'); return !isNaN(d) && d.toISOString().slice(0, 10) === s; };
/** Abfrage aus dem Pfad /v1/<name> lesen; alles Unerwartete wird abgelehnt */
function plan(url) {
  const name = url.pathname.startsWith('/v1/') ? url.pathname.slice(4) : '';
  if (!Object.hasOwn(QUERIES, name)) throw new Fail(404, 'unbekannt');
  const [names, path, opts = {}] = QUERIES[name], got = [...url.searchParams.keys()];
  if (got.length !== names.length || !names.every((n) => got.includes(n))) throw new Fail(400, 'parameter');
  const p = Object.fromEntries(url.searchParams);
  if (!names.every((n) => (n === 'id' ? /^[1-9]\d{0,18}$/.test(p.id) : isDay(p[n])))) throw new Fail(400, 'parameter');
  if (p.from) { const n = (Date.parse(p.to) - Date.parse(p.from)) / 864e5; if (n < 0 || n >= MAX_DAYS) throw new Fail(400, 'zeitraum'); }
  return { path: path(p), ...opts };
}

/** Garmin aufrufen. Weiterleitungen nie folgen, damit Schlüssel und Zugang nur an Garmin gehen. */
async function garmin(path, init) {
  try { return await fetch(GARMIN + path, { ...init, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) }); }
  catch { throw new Fail(504, 'garmin-nicht-erreichbar'); }
}
// Zugang (24 h gültig) nur im Arbeitsspeicher; der Garmin-Schlüssel selbst geht nur an TOKEN_PATH
let access = null;
async function token(env) {
  if (access && access.key === env.GARMIN_KEY && access.until > Date.now()) return access.token;
  access = null;
  const res = await garmin(TOKEN_PATH, { method: 'POST', headers: { Accept: '*/*', Authorization: `ApiKey ${env.GARMIN_KEY.trim()}` } });
  if (res.status === 429) throw new Fail(429, 'zu-viele', res.headers.get('Retry-After'));
  if (res.status === 401 || res.status === 403) throw new Fail(502, 'garmin-schluessel', res.status);
  if (!res.ok) throw new Fail(502, 'garmin-anmeldung', res.status);
  const t = (await res.text()).trim();
  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(t)) throw new Fail(502, 'garmin-anmeldung', res.status);
  let until = 0;
  try { until = JSON.parse(new TextDecoder().decode(unb64(t.split('.')[1]))).exp * 1000 - 3600000; } catch { /* ohne Ablaufzeit nicht aufheben */ }
  access = { key: env.GARMIN_KEY, token: t, until: until || 0 };
  return t;
}

async function answer(req, env) {
  const url = new URL(req.url);
  if (req.headers.get('Origin') !== APP_ORIGIN) throw new Fail(403, 'herkunft');
  if (req.method === 'OPTIONS') return reply(204, null, { 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Allow-Headers': 'X-Zeit, X-Unterschrift', 'Access-Control-Max-Age': '7200' });
  if (req.method !== 'GET') throw new Fail(405, 'methode');
  await verify(req, url, env);
  const q = plan(url);
  const get = async () => garmin(q.path, { headers: { Accept: q.file ? 'application/zip, application/octet-stream' : 'application/json', Authorization: `Bearer ${await token(env)}` } });
  let res = await get();
  if (res.status === 401) { access = null; res = await get(); }  // Zugang vorzeitig ungültig: einmal erneuern
  if (res.status === 429) throw new Fail(429, 'zu-viele', res.headers.get('Retry-After'));
  if (res.status === 404) return reply(200, 'null');
  if (!res.ok) throw new Fail(502, 'garmin', res.status);
  if (q.file) return reply(200, res.body, { 'Content-Type': 'application/zip' });
  const text = await res.text();
  if (!text.trim()) return reply(200, 'null');
  let json;
  try { json = JSON.parse(text); } catch { throw new Fail(502, 'garmin-antwort', res.status); }
  return reply(200, JSON.stringify(clean(json, q.place)));
}

export default {
  async fetch(req, env) {
    try { return await answer(req, env); } catch (e) {
      // Nur Kennung und Statuscode, nie Text von Garmin
      if (!(e instanceof Fail)) return reply(500, '{"error":"intern"}');
      const wait = e.status === 429 && /^\d{1,5}$/.test(e.extra || '') ? { 'Retry-After': e.extra, 'Access-Control-Expose-Headers': 'Retry-After' } : {};
      return reply(e.status, JSON.stringify({ error: e.error, ...(typeof e.extra === 'number' ? { garmin: e.extra } : {}) }), wait);
    }
  },
};
