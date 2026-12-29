// Garmin-Verbindungstest (Versuch, noch nicht Teil der App): Schlüsselpaar erzeugen, eigenen Server eintragen und prüfen, welche Daten
// ankommen. Der Garmin-Schlüssel wird hier nie eingegeben, er liegt nur auf dem Server. Abgerufene Werte werden nicht gespeichert.
import * as garmin from './garmin.js';
const DAYS = 7;

/** Abfragen: r = Zeitraum, d = gewählter Tag. Standort, Zyklus und Profil bleiben außen vor. */
const r = (a, b) => ({ from: a, to: b }), d = (a, b) => ({ day: b }), none = () => ({});
const QUERIES = [
  ['Tagesübersicht', 'tage', r], ['Schritte', 'schritte', r], ['Stress', 'stress', r], ['Trinkmenge', 'trinken', r],
  ['Schlaf, Übersicht', 'schlaf', r], ['Schlaf, eine Nacht', 'schlaf-nacht', d], ['HRV, Übersicht', 'hrv', r], ['HRV, eine Nacht', 'hrv-nacht', d],
  ['Body Battery', 'body-battery', r], ['Puls, ein Tag', 'puls-tag', d], ['Sauerstoff, ein Tag', 'spo2-tag', d], ['VO2max', 'vo2max', r],
  ['Fitnessalter', 'fitnessalter', d], ['Pulszonen', 'pulszonen', none], ['Gewicht', 'gewicht', r], ['Gewichtsziel', 'gewichtsziel', r],
  ['Ernährung', 'ernaehrung', d], ['Wellness-Aktivitäten', 'wellness', r], ['Aktivitäten', 'aktivitaeten', r],
];

const $ = (id) => document.getElementById(id);
const el = (tag, text) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; return e; };
const show = (id, text) => { $(id).textContent = text; $(id).hidden = !text; };
const iso = (t) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
const minusDays = (day, n) => { const [y, m, t] = day.split('-').map(Number); return iso(new Date(y, m - 1, t - n)); };

// ---------- 1. Verbindung
async function refresh() {
  const [key, url] = [await garmin.publicKey(), await garmin.serverUrl()];
  $('app-key').value = key || '';
  $('key-box').hidden = !key;
  $('create').hidden = !!key;
  $('disconnect').hidden = !key && !url;
  if (url && !$('url').value) $('url').value = url;
}
async function create() {
  $('create').disabled = true;
  try { await garmin.createKey(); await refresh(); } finally { $('create').disabled = false; }
}
async function disconnect() {
  await garmin.disconnect();
  $('url').value = ''; $('result').hidden = true;
  await refresh();
  show('status', 'Verbindung getrennt. Lösche auf dem Server auch APP_KEY und GARMIN_KEY, wenn du sie nicht mehr brauchst.');
}

// ---------- 2. Daten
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

async function query(name, params) {
  const json = await garmin.request(name, params);
  if (json === null) return { result: 'leer', detail: 'Keine Daten für diesen Zeitraum' };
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
  $('report').value = ['# Garmin-Test', `Zeitraum: ${DAYS} Tage bis ${day}`, '',
    ...rows.flatMap((r) => [`## ${r.name}: ${r.result} (${r.detail})`, ...(r.fields ? [...r.fields].map(([p, t]) => `${p || '(Wert)'}: ${[...t].join(' | ')}`) : []), ''])].join('\n');
  show('copy-status', '');
  $('result').hidden = false;
}

async function load() {
  const url = garmin.parseServer($('url').value), day = $('day').value;
  if (!await garmin.publicKey()) return show('status', 'Bitte zuerst oben das Schlüsselpaar erzeugen.');
  if (!url) return show('status', 'Bitte die Adresse des Servers eintragen, sie endet auf „.workers.dev“.');
  if (!day) return show('status', 'Bitte einen Tag wählen.');
  $('load').disabled = true;
  $('result').hidden = true;
  try {
    await garmin.setServer(url);
    await refresh();
    const rows = [], from = minusDays(day, DAYS - 1);
    for (const [title, name, params] of QUERIES) {
      show('status', `Lade ${title} (${rows.length + 1} von ${QUERIES.length}) …`);
      try { rows.push({ name: title, ...await query(name, params(from, day)) }); } catch (e) {
        if (!(e instanceof garmin.GarminError)) throw e;
        if (garmin.isFatal(e)) { if (rows.length) render(rows, day); return show('status', `Abgebrochen bei „${title}“: ${garmin.errorText(e)}`); }
        rows.push({ name: title, result: 'abgelehnt', detail: garmin.errorText(e) });
      }
    }
    render(rows, day);
    show('status', `Fertig: ${rows.filter((x) => x.result === 'Daten da').length} von ${rows.length} Abfragen liefern Daten.`);
  } finally { $('load').disabled = false; }
}

async function copy() {
  try { await navigator.clipboard.writeText($('report').value); show('copy-status', 'Bericht kopiert.'); }
  catch { $('report').select(); show('copy-status', 'Kopieren nicht erlaubt: Der Bericht ist markiert, bitte von Hand kopieren.'); }
}

$('day').max = iso(new Date());
$('day').value = minusDays(iso(new Date()), 1); // gestern: sicher vollständig übertragen
const run = (fn) => () => fn().catch((e) => show('status', `Unerwarteter Fehler: ${e?.message || e}`));
$('create').addEventListener('click', run(create));
$('disconnect').addEventListener('click', run(disconnect));
$('load').addEventListener('click', run(load));
$('copy').addEventListener('click', copy);
$('copy-key').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('app-key').value); show('key-status', 'Kopiert.'); } catch { $('app-key').select(); show('key-status', 'Bitte von Hand kopieren.'); }
});
run(refresh)();
