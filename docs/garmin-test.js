// Garmin-Test (Versuch, nicht Teil der App): Lässt sich die Garmin Personal API direkt aus dem Browser abfragen (CORS), und
// welche Daten kommen an? Pfade und Anmeldung wie im Client „garmin-connect-personal-api-python“ 1.1.0 (PyPI, Garmin Ltd.).
// Schlüssel und Zugangstoken bleiben im Arbeitsspeicher; es wird nichts gespeichert.
const BASE = 'https://personal.connectapi.garmin.com';
const TOKEN_PATH = '/personalapitoken-service/personal-api/personal-api-key/token';
const DAYS = 7;

/** Abfragen: a = erster Tag, b = gewählter Tag */
const QUERIES = [
  ['Tagesübersicht', (a, b) => `/usersummary-service/v2/dailysummaries?startDate=${a}&endDate=${b}`],
  ['Schritte', (a, b) => `/usersummary-service/stats/steps/daily/${a}/${b}`],
  ['Stress', (a, b) => `/usersummary-service/stats/stress/daily/${a}/${b}`],
  ['Schlaf, eine Nacht', (a, b) => `/sleep-service/sleep/dailySleep?date=${b}`],
  ['Schlaf, Übersicht', (a, b) => `/sleep-service/sleep/dailySleepSummariesByDate?startDate=${a}&endDate=${b}`],
  ['HRV, eine Nacht', (a, b) => `/hrv-service/hrv/${b}`],
  ['HRV, Übersicht', (a, b) => `/hrv-service/hrv/daily/${a}/${b}`],
  ['Body Battery', (a, b) => `/wellness-service/wellness/bodyBattery/reports/daily?startDate=${a}&endDate=${b}`],
  ['Puls, ein Tag', (a, b) => `/wellness-service/wellness/dailyHeartRate?date=${b}`],
];

const $ = (id) => document.getElementById(id);
const el = (tag, text) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; return e; };
const show = (id, text) => { $(id).textContent = text; $(id).hidden = !text; };
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const minusDays = (day, n) => { const [y, m, d] = day.split('-').map(Number); return iso(new Date(y, m - 1, d - n)); };

const OPTS = { credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' };
/** fetch mit Zeitgrenze. Verbietet Garmin den Zugriff aus dem Browser, wirft fetch einen TypeError ohne Angabe des Grunds. */
const call = (path, init = {}) => fetch(BASE + path, { ...OPTS, signal: AbortSignal.timeout(20000), ...init });
const requestToken = (key) => call(TOKEN_PATH, { method: 'POST', headers: { Accept: '*/*', Authorization: `ApiKey ${key}` } });
const requestData = (path, token) => call(path, { headers: { Accept: 'application/json', Authorization: `Bearer ${token}` } });

/** Nach einem Netzfehler: Ist der Server ohne Leserecht (no-cors) erreichbar, liegt es an der Browser-Sperre, sonst am Netz. */
async function reachable() {
  try { await call('/', { mode: 'no-cors' }); return true; } catch { return false; }
}
async function explain(err) {
  if (err?.name === 'TimeoutError') return 'Garmin hat nicht innerhalb von 20 Sekunden geantwortet. Bitte später noch einmal versuchen.';
  return await reachable()
    ? 'Garmin ist erreichbar, aber der Browser darf die Antwort nicht lesen.'
    : 'Garmin ist nicht erreichbar. Bitte Internetverbindung und Werbeblocker prüfen; das sagt noch nichts über den Zugang aus.';
}

// ---------- 1. Zugang ohne Schlüssel
/** 'offen' (Antwort lesbar) oder der Grund als Text */
async function probe(request) {
  try { return { status: (await request()).status }; } catch (err) { return { reason: await explain(err) }; }
}
let access = 'nicht geprüft';
async function check() {
  $('check').disabled = true;
  show('check-result', 'Prüfe …');
  const token = await probe(() => requestToken('test-ohne-gueltigen-schluessel'));
  const data = await probe(() => requestData(QUERIES[1][1](iso(new Date()), iso(new Date())), 'test'));
  const line = (r) => (r.reason ? r.reason : `lesbar (HTTP ${r.status})`);
  access = `Anmeldung: ${line(token)} Datenabruf: ${line(data)}`;
  const verdict = !token.reason && !data.reason
    ? 'Der Browser darf Garmins Antworten lesen. Der direkte Weg ist wahrscheinlich möglich; Schritt 2 zeigt es sicher.'
    : 'Der direkte Weg klappt so nicht. Manche Server sperren nur bei falschem Schlüssel; Schritt 2 mit echtem Schlüssel gibt Gewissheit.';
  show('check-result', `${verdict} (Anmeldung: ${line(token)} · Datenabruf: ${line(data)})`);
  $('check').disabled = false;
}

// ---------- 2. Daten mit Schlüssel
const typeName = (v) => (v === null ? 'leer' : { number: 'Zahl', string: 'Text', boolean: 'ja/nein' }[typeof v] || typeof v);
/** Schlüssel, die selbst Daten sind (Datum, Kennung), nicht in den Bericht übernehmen */
const safeKey = (k) => (/^[A-Za-z_][A-Za-z_]*\d{0,2}$/.test(k) && k.length <= 60 ? k : '<variabel>');

/** Aufbau einer Antwort als Map Pfad → Datentypen, ohne Werte. Listen werden über alle Einträge zusammengefasst. */
function structure(v, path = '', out = new Map()) {
  const add = (t) => { if (!out.has(path)) out.set(path, new Set()); out.get(path).add(t); };
  if (Array.isArray(v)) {
    if (!v.length) add('leere Liste');
    for (const x of v) structure(x, path + '[]', out);
  } else if (v && typeof v === 'object') {
    const keys = Object.keys(v);
    if (!keys.length) add('leeres Objekt');
    for (const k of keys) structure(v[k], (path ? path + '.' : '') + safeKey(k), out);
  } else add(typeName(v));
  return out;
}
/** Kommt überhaupt ein Zahlenwert an? */
const hasNumbers = (s) => [...s.values()].some((t) => t.has('Zahl'));

async function query(path, token) {
  let res;
  try { res = await requestData(path, token); } catch (err) { return { result: 'Fehler', detail: await explain(err) }; }
  let text;
  try { text = await res.text(); } catch { return { result: `HTTP ${res.status}`, detail: 'Antwort abgebrochen' }; }
  if (res.status === 429) return { result: 'HTTP 429', detail: 'Zu viele Anfragen, später noch einmal versuchen', raw: text };
  if (!res.ok) return { result: `HTTP ${res.status}`, detail: 'Von Garmin abgelehnt', raw: text };
  if (!text.trim()) return { result: 'leer', detail: 'Keine Daten für diesen Zeitraum' };
  let json;
  try { json = JSON.parse(text); } catch { return { result: `HTTP ${res.status}`, detail: 'Antwort ist kein JSON', raw: text }; }
  const s = structure(json);
  return { result: hasNumbers(s) ? 'Daten da' : 'keine Werte', detail: `${s.size} Felder`, raw: JSON.stringify(json, null, 2), fields: s };
}

function render(rows, day) {
  const head = el('tr');
  for (const t of ['Abfrage', 'Ergebnis', 'Hinweis']) head.append(el('th', t));
  $('summary').replaceChildren(head, ...rows.map((r) => { const tr = el('tr'); tr.append(el('td', r.name), el('td', r.result), el('td', r.detail)); return tr; }));
  $('raw').replaceChildren(...rows.filter((r) => r.raw).map((r) => {
    const d = el('details'), pre = el('pre', r.raw);
    pre.className = 'scroll small';
    d.append(el('summary', r.name), pre);
    return d;
  }));
  $('report').value = ['# Garmin-Test', `Zugang ohne Schlüssel: ${access}`, `Zeitraum: ${DAYS} Tage bis ${day}`, '',
    ...rows.flatMap((r) => [`## ${r.name}: ${r.result} (${r.detail})`, ...(r.fields ? [...r.fields].map(([p, t]) => `${p || '(Wert)'}: ${[...t].join(' | ')}`) : []), ''])].join('\n');
  show('copy-status', '');
  $('result').hidden = false;
}

async function load() {
  const key = $('key').value.trim(), day = $('day').value;
  if (!key) return show('status', 'Bitte zuerst den Schlüssel eintragen.');
  if (!day) return show('status', 'Bitte einen Tag wählen.');
  // Kopfzeilen erlauben nur druckbare ASCII-Zeichen; sonst sähe der Fehler wie eine Browser-Sperre aus
  if (!/^[\x21-\x7e]+$/.test(key)) return show('status', 'Der Schlüssel enthält Leerzeichen oder Sonderzeichen. Bitte neu kopieren.');
  $('key').value = '';
  $('load').disabled = true;
  $('result').hidden = true;
  try {
    show('status', 'Anmeldung bei Garmin …');
    let token;
    try {
      const res = await requestToken(key);
      if (res.status === 401 || res.status === 403) return show('status', `Garmin hat den Schlüssel abgelehnt (HTTP ${res.status}). Abgelaufen oder unvollständig kopiert? Der Zugang aus dem Browser funktioniert aber.`);
      if (!res.ok) return show('status', `Anmeldung fehlgeschlagen (HTTP ${res.status}). Bitte später noch einmal versuchen.`);
      token = (await res.text()).trim();
    } catch (err) { return show('status', `Anmeldung nicht möglich: ${await explain(err)}`); }
    if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return show('status', 'Garmin hat geantwortet, aber nicht mit einem Zugangstoken in der erwarteten Form.');
    const rows = [], from = minusDays(day, DAYS - 1);
    for (const [name, path] of QUERIES) {
      show('status', `Lade ${name} (${rows.length + 1} von ${QUERIES.length}) …`);
      rows.push({ name, ...await query(path(from, day), token) });
    }
    render(rows, day);
    show('status', `Fertig: ${rows.filter((r) => r.result === 'Daten da').length} von ${rows.length} Abfragen liefern Daten.`);
  } finally { $('load').disabled = false; }
}

async function copy() {
  try { await navigator.clipboard.writeText($('report').value); show('copy-status', 'Bericht kopiert.'); }
  catch { $('report').select(); show('copy-status', 'Kopieren nicht erlaubt: Der Bericht ist markiert, bitte von Hand kopieren.'); }
}

$('day').max = iso(new Date());
$('day').value = minusDays(iso(new Date()), 1); // gestern: sicher vollständig übertragen
$('check').addEventListener('click', check);
$('load').addEventListener('click', load);
$('copy').addEventListener('click', copy);
