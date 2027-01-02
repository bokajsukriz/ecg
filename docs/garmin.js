// Garmin-Werte in der Android-App: abrufen (über native.js, Schlüssel und Internet kennt nur Android), ordnen, aufheben, ins Tagebuch übernehmen.
// Eigene Datenbank: lässt sich für sich allein löschen. Sie kommt ins Vollbackup, nie ins Chat-Paket. Die Web-App bewahrt sie nach dem Einspielen nur auf.
import { DAY_FIELDS } from './dayvalues.js';
const DB = 'ekg-garmin-daten';

/** Abfragen (Namen wie in Garmin.java): step = Tage je Abfrage, depth = Tage zurück beim ersten Abruf */
export const QUERIES = [
  ...['tage', 'schlaf', 'hrv', 'body-battery', 'aktivitaeten'].map((name) => ({ name, step: 28, depth: 365 })), // „tage“ enthält Stress und Schritte
  ...['puls-tag', 'schlaf-nacht', 'hrv-nacht'].map((name) => ({ name, step: 1, depth: 30 })),
  ...['vo2max', 'gewicht'].map((name) => ({ name, step: 28, depth: 365, daily: true })),
  ...['trinken', 'wellness'].map((name) => ({ name, step: 28, depth: 28, daily: true })), // daily: einmal am Tag genügt
  ...['fitnessalter', 'pulszonen', 'spo2-tag', 'ernaehrung'].map((name) => ({ name, step: 1, depth: 1 })), { name: 'gewichtsziel', step: 28, depth: 1 },
];
/**
 * Abfragen am Tag. Garmin nennt keine Grenze; Berichte reichen von etwa 47 bis über 200 ohne Sperre. Sperrt Garmin (HTTP 429), hört die App für den Tag auf,
 * merkt sich die Zahl und bleibt künftig 2 % darunter (dayLimit). Älteres nimmt höchstens 70 %, damit Neues Platz hat.
 */
export const BUDGET = 150, OLD_SHARE = 0.7;
/** So viele Abfragen bleiben jeden Tag für „Puls aktualisieren“ frei; der große Abruf hört vorher auf */
export const RESERVE = 6;
/** Selbsttätige Pulsabrufe (stündlich im Hintergrund, bei offener App alle PULSE_MS) hören bei diesem Anteil des Tageslimits auf, damit der große Abruf und der Knopf Platz haben */
export const AUTO_SHARE = 0.85, PULSE_MS = 15 * 60000;
const autoMost = (i) => Math.floor(dayLimit(i) * AUTO_SHARE);
const LEARN_MIN = 20;
/** Tageslimit nach dem, was sich die App gemerkt hat (cap.n: gelungene Abfragen bis zur Sperre) */
export const dayLimit = (i) => (i?.cap ? Math.max(1, min(BUDGET, Math.floor(i.cap.n * 0.98))) : BUDGET);
/**
 * Garmin hat an diesem Tag nach n Abfragen gesperrt: was sich merken? best: meiste Abfragen, die an einem früheren Tag gutgingen.
 * Liegt n weit darunter (unter 90 %), kann es nicht am Tageslimit liegen (zu schnell, Störung): nur vormerken. Kommt das binnen 14 Tagen an einem anderen Tag wieder, gilt es doch.
 */
export function learnLimit({ cap = null, best = 0, odd = null }, n, day) {
  if (n < LEARN_MIN) return { cap, odd }; // gleich zu Beginn abgewiesen: Sperre vom Vortag oder Störung, kein Tageslimit
  if (n >= best * 0.9) return { cap: { n, day }, odd: null };
  if (odd && odd.day !== day && Date.parse(day) - Date.parse(odd.day) <= 14 * DAY) { const m = Math.max(n, odd.n); return { cap: { n: m, day }, best: m, odd: null }; }
  return { cap, odd: { n, day } };
}
/** Gemerktes Limit vergessen (Knopf unter „Mehr → Garmin“) */
export const forgetLimit = () => setInfo({ cap: null, best: 0, odd: null });
const BLOCKED = 999; // so viele gelten als verbraucht, wenn Garmin selbst gesperrt hat
const DAY = 86400000;
export const addDay = (k, n) => new Date(Date.parse(k + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
const min = (a, b) => (a < b ? a : b), max = (a, b) => (a > b ? a : b);

/**
 * Was ist noch abzurufen? state[name] = { a, b, goal }: lückenlos vorhanden von a bis b, erster Abruf reicht bis goal zurück.
 * Zuerst Neues: Übersichten über 28 Tage noch einmal für die letzten RECHECK Tage, weil die Uhr manches erst später überträgt (kostet keine weitere Abfrage),
 * Abfragen für einzelne Tage ab dem Vortag des letzten Abrufs: der war noch nicht zu Ende. Dann lückenhafte Tage (gaps, siehe gapsOf), dann schrittweise Älteres.
 */
export const RECHECK = 14, GAP_DAYS = 7;
export function plan(state, today, gaps = []) {
  const fresh = [], old = [];
  for (const { name, step, depth, daily } of QUERIES) {
    let { a, b, goal } = state[name] || {}; // depth 1: nur der heutige Stand zählt, einmal am Tag
    if (!b || depth === 1) { goal = addDay(today, 1 - depth); const from = max(goal, addDay(today, 1 - step)); if (depth > 1 || b !== today) fresh.push({ name, from, to: today }); a = from; }
    else if (!daily || b !== today) for (let f = step === 1 ? addDay(min(b, today), -1) : max(min(a, addDay(min(b, today), -1)), addDay(min(b, today), -RECHECK)); f <= today; f = addDay(f, step)) fresh.push({ name, from: f, to: min(today, addDay(f, step - 1)) });
    if (depth > 1) for (let t = addDay(a, -1); t >= goal; t = addDay(t, -step)) old.push({ name, from: max(goal, addDay(t, 1 - step)), to: t });
  }
  // Älteres: zuerst der Puls (die Tageskurve braucht Vergleichstage), dann reihum, damit alle Werte gleich weit zurück da sind, wenn unterbrochen wird
  const day = (x) => (x.name === 'puls-tag' ? -1000 : 0) + (Date.parse(today) - Date.parse(x.to)) / (QUERIES.find((q) => q.name === x.name).step === 1 ? DAY / 9 : DAY);
  const again = gaps.filter((g) => !fresh.some((x) => x.name === g.name && x.from === g.day)).map((g) => ({ name: g.name, from: g.day, to: g.day, old: true }));
  return [...fresh, ...again, ...old.sort((x, y) => day(x) - day(y)).map((j) => ({ ...j, old: true }))];
}
/**
 * Tage vor gestern, die beim Abruf noch leer oder nicht vollständig waren (Uhr nicht rechtzeitig verbunden): einmal am Tag noch einmal fragen.
 * raw: Map „Name|Tag“ → Antwort. Puls gilt als vollständig, wenn er bis mindestens 22 Uhr reicht.
 */
export function gapsOf(raw, state, today) {
  const out = [];
  for (let n = 2; n <= GAP_DAYS; n++) for (const { name } of QUERIES.filter((q) => q.step === 1 && q.depth > 1)) {
    const day = addDay(today, -n), s = state[name], j = raw.get(`${name}|${day}`); if (!s || day < s.a || day > s.b) continue;
    const last = name === 'puls-tag' && Array.isArray(j?.heartRateValues) ? j.heartRateValues.findLast((v) => v?.[1] > 0)?.[0] : null;
    if (j == null || (name === 'puls-tag' ? !(last >= new Date(`${day}T22:00`).getTime()) : name === 'schlaf-nacht' ? !!j.dailySleepDTO && !j.dailySleepDTO.sleepTimeSeconds : false)) out.push({ name, day });
  }
  return out;
}
/** Stand nach einer gelungenen Abfrage */
export function advance(state, { name, from, to }, today) {
  const q = QUERIES.find((x) => x.name === name), s = state[name] || { a: from, b: to, goal: addDay(today, 1 - q.depth) };
  return { ...state, [name]: { ...s, a: min(s.a, from), b: max(s.b, to) } };
}

// ---------------------------------------------------------------- Ordnen: Garmins Antwort → Werte je Tag
const num = (v, lo = 0, hi = Infinity) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null); // Garmin meldet „kein Wert“ oft als -1
const isDay = (s) => typeof s === 'string' && /^\d{4}-\d\d-\d\d/.test(s);
const list = (j, ...keys) => { for (const k of keys) if (Array.isArray(j?.[k])) return j[k]; return Array.isArray(j) ? j : j ? [j] : []; };
const READ = {
  'tage': (j) => list(j, 'data').map((d) => [d.calendarDate, {
    steps: num(d.movement?.steps?.value), steps_goal: num(d.movement?.steps?.goal, 1), distance_m: num(d.movement?.distanceInMeters ?? d.movement?.steps?.distanceInMeters),
    stress: num(d.stress?.avgLevel), stress_max: num(d.stress?.maxLevel), rhr: num(d.heartRate?.restingValue, 20, 250), hr_min: num(d.heartRate?.minValue ?? d.heartRate?.min, 20, 250), hr_max: num(d.heartRate?.maxValue ?? d.heartRate?.max, 20, 250),
    bb_charged: num(d.bodyBattery?.chargedValue), bb_drained: num(d.bodyBattery?.drainedValue), bb_min: num(d.bodyBattery?.minValue), bb_max: num(d.bodyBattery?.maxValue, 1),
    kcal: num(d.calories?.burnedTotal), kcal_active: num(d.calories?.burnedActive), intensity_min: d.intensityMinutes ? (num(d.intensityMinutes.moderate) ?? 0) + 2 * (num(d.intensityMinutes.vigorous) ?? 0) : null,
    spo2: num(d.pulseOx?.avgValue, 50, 100), spo2_min: num(d.pulseOx?.minValue, 50, 100), resp: num(d.respiration?.avgValue, 3, 60) }]),
  'schritte': (j) => list(j).map((d) => [d.calendarDate, { steps: num(d.totalSteps), steps_goal: num(d.stepGoal, 1), distance_m: num(d.totalDistance) }]),
  'stress': (j) => list(j).map((d) => [d.calendarDate, { stress: num(d.values?.overallStressLevel) }]),
  'schlaf': (j) => list(j).map((d) => [d.calendarDate, {
    sleep_s: num(d.sleepTimeSeconds, 1), deep_s: num(d.deepSleepSeconds), light_s: num(d.lightSleepSeconds), rem_s: num(d.remSleepSeconds), awake_s: num(d.awakeSleepSeconds),
    sleep_score: num(d.sleepScores?.overall?.value, 1, 100), sleep_hr: num(d.avgHeartRate, 20, 250), sleep_stress: num(d.avgSleepStress), sleep_resp: num(d.averageRespirationValue, 3, 60),
    // „Local“ ist Ortszeit, als wäre sie UTC: Uhrzeit deshalb mit getUTC… lesen
    sleep_start: num(d.sleepStartTimestampLocal, 1), sleep_end: num(d.sleepEndTimestampLocal, 1) }]),
  'hrv': (j) => list(j, 'hrvSummaries').map((d) => [d.calendarDate, { hrv: num(d.lastNightAvg, 1, 500), hrv_week: num(d.weeklyAvg, 1, 500), hrv_low: num(d.baseline?.balancedLow, 1, 500), hrv_high: num(d.baseline?.balancedUpper, 1, 500) }]),
  'body-battery': (j) => list(j).map((d) => [d.date, { bb_charged: num(d.charged), bb_drained: num(d.drained) }]),
  'vo2max': (j) => list(j).map((d) => [d.generic?.calendarDate, { vo2max: num(d.generic?.vo2MaxPreciseValue ?? d.generic?.vo2MaxValue, 5, 100) }]),
  'fitnessalter': (j, day) => [[day, { fitness_age: num(j?.fitnessAge, 5, 120) }]],
  'gewicht': (j) => list(j, 'dailyWeightSummaries').map((d) => [d.summaryDate ?? d.calendarDate, { weight_kg: num((d.latestWeight?.weight ?? d.weight) / 1000, 20, 400) }]),
  'aktivitaeten': (j) => {
    const by = {};
    for (const x of list(j)) if (isDay(x.startTimeLocal)) (by[x.startTimeLocal.slice(0, 10)] ??= []).push({ id: x.activityId, type: x.activityType?.typeKey || '', time: x.startTimeLocal.slice(11, 16), duration_s: num(x.duration), distance_m: num(x.distance, 1), hr: num(x.averageHR, 20, 250), hr_max: num(x.maxHR, 20, 250), kcal: num(x.calories, 1), bb: num(x.differenceBodyBattery, -100, 100) });
    return Object.entries(by).map(([k, a]) => [k, { activities: a.sort((p, q) => (p.time < q.time ? -1 : 1)) }]);
  },
};
/** → [[Tag, { Feld: Wert }], …]; fehlende Werte entfallen, damit sie nichts Vorhandenes löschen */
export function readDays(name, json, day) {
  if (!READ[name] || json == null) return [];
  return READ[name](json, day).filter(([d]) => isDay(d)).map(([d, f]) => [d.slice(0, 10), Object.fromEntries(Object.entries(f).filter(([, v]) => v != null))]).filter(([, f]) => Object.keys(f).length);
}

// ---------------------------------------------------------------- Tagebuch
const FIELDS = { steps: 'steps', garmin_stress: 'stress', garmin_night_hrv_ms: 'hrv' };
/**
 * Welche Tagebuchwerte sind zu schreiben? days: [{ date, … }], entries: alle Einträge. garmin_auto im Eintrag merkt sich, was von hier kam:
 * Nur das wird später erneuert. Von Hand Eingetragenes und Geleertes bleibt. Der laufende Tag bekommt nur die Nacht-HRV.
 */
export function planDiary(days, entriesByDate, trashed, today, skip = null) {
  const out = [], differ = [];
  for (const d of days) {
    if (d.date > today || d.date === skip || trashed.has(d.date)) continue;
    const e = entriesByDate[d.date], auto = e?.garmin_auto || {}, set = {};
    for (const [field, from] of Object.entries(FIELDS)) {
      if (d[from] == null || (d.date === today && field !== 'garmin_night_hrv_ms')) continue;
      const F = DAY_FIELDS[field], v = Math.round(d[from]), old = e?.[field] ?? null;
      if (v < F.min || v > F.max || v === old) continue;
      if (old === null ? auto[field] == null : old === auto[field]) set[field] = v; else if (old !== null) differ.push({ date: d.date, field, old, v });
    }
    if (Object.keys(set).length) out.push({ date: d.date, entry: e || null, set: { ...set, garmin_auto: { ...auto, ...set } } });
  }
  return { write: out, differ };
}

// ---------------------------------------------------------------- Datenbank
const rq = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
let dbp = null;
const db = () => (dbp ??= (async () => {
  const o = indexedDB.open(DB, 1);
  o.onupgradeneeded = () => { o.result.createObjectStore('days', { keyPath: 'date' }); o.result.createObjectStore('raw'); o.result.createObjectStore('meta'); };
  const d = await rq(o);
  d.onversionchange = () => { d.close(); dbp = null; };
  return d;
})().catch((e) => { dbp = null; throw e; }));
async function tx(stores, mode, fn) {
  const t = (await db()).transaction(stores, mode), done = new Promise((res, rej) => { t.oncomplete = res; t.onerror = t.onabort = () => rej(t.error ?? new Error('Garmin-Daten nicht gespeichert')); });
  const [v] = await Promise.all([fn((n) => t.objectStore(n)), done]);
  return v;
}
/** Alle Tage, ältester zuerst */
export const allDays = () => tx(['days'], 'readonly', (s) => rq(s('days').getAll()));
/** Mittlerer Puls zwischen Einschlafen und Aufwachen aus Garmins Pulsreihe; null ohne Schlafzeiten oder wenn mehr als ein Drittel fehlt. sleep_start: Ortszeit, als wäre sie UTC */
export function nightPulse(d, values) {
  if (!d?.sleep_start || !(d.sleep_end > d.sleep_start) || !Array.isArray(values)) return null;
  const local = (ms) => { const x = new Date(ms); return new Date(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate(), x.getUTCHours(), x.getUTCMinutes()).getTime(); };
  const a = local(d.sleep_start), b = local(d.sleep_end), v = values.filter((p) => p?.[0] >= a && p[0] <= b && p[1] >= 25 && p[1] <= 240).map((p) => p[1]);
  return v.length * 2 >= ((b - a) / 60000) * (2 / 3) ? Math.round(v.reduce((x, y) => x + y, 0) / v.length) : null; // ein Wert je 2 min
}
/** Ruhepuls und Nachtpuls, die in den Übersichten fehlen, aus den Tagesverläufen ergänzen (Garmin nennt den Ruhepuls dort auch) */
export const fillPulse = () => tx(['days', 'raw'], 'readwrite', async (s) => {
  const days = (await rq(s('days').getAll())).filter((d) => d.rhr == null || d.sleep_hr == null).slice(-60), raw = (k) => rq(s('raw').get(k));
  for (const d of days) {
    const [p, n, before] = await Promise.all([raw(`puls-tag|${d.date}`), raw(`schlaf-nacht|${d.date}`), raw(`puls-tag|${addDay(d.date, -1)}`)]), set = {};
    const rhr = num(p?.json?.restingHeartRate, 20, 250) ?? num(n?.json?.restingHeartRate, 20, 250), list = [before, p].flatMap((x) => (Array.isArray(x?.json?.heartRateValues) ? x.json.heartRateValues : []));
    if (d.rhr == null && rhr !== null) set.rhr = rhr;
    const hr = d.sleep_hr == null ? num(n?.json?.dailySleepDTO?.avgHeartRate, 20, 250) ?? nightPulse(d, list) : null; if (hr !== null) set.sleep_hr = hr;
    if (Object.keys(set).length) s('days').put({ ...d, ...set });
  }
});
/** Pulsverläufe von Tag a bis b: Map Tag → [[ms, Puls], …] */
export const pulseDays = (a, b) => tx(['raw'], 'readonly', async (s) => {
  const r = IDBKeyRange.bound(`puls-tag|${a}`, `puls-tag|${b}`), [keys, all] = await Promise.all([rq(s('raw').getAllKeys(r)), rq(s('raw').getAll(r))]);
  return new Map(keys.map((k, i) => [k.split('|')[1], all[i].json?.heartRateValues]).filter(([, v]) => Array.isArray(v)));
});
/** Antworten für einzelne Tage aus der letzten Woche: Map „Name|Tag“ → Antwort */
const lately = (today) => tx(['raw'], 'readonly', async (s) => {
  const names = QUERIES.filter((q) => q.step === 1 && q.depth > 1), out = new Map();
  for (const { name } of names) { const r = IDBKeyRange.bound(`${name}|${addDay(today, -GAP_DAYS)}`, `${name}|${today}`), [keys, all] = await Promise.all([rq(s('raw').getAllKeys(r)), rq(s('raw').getAll(r))]); keys.forEach((k, i) => out.set(k, all[i].json)); }
  return out;
});
export const info = () => tx(['meta'], 'readonly', async (s) => (await rq(s('meta').get('info'))) || {});
const setInfo = (v) => tx(['meta'], 'readwrite', async (s) => { const m = s('meta'); m.put({ ...((await rq(m.get('info'))) || {}), ...v }, 'info'); });
export async function wipe() {
  await stop(); await N()?.call('garmin.auto.drop').catch(() => {});
  const { auto } = await info(); // „im Hintergrund“ bleibt ausgeschaltet, wenn es aus war
  await tx(['days', 'raw', 'meta'], 'readwrite', async (s) => { for (const n of ['days', 'raw', 'meta']) s(n).clear(); if (auto === false) s('meta').put({ auto }, 'info'); });
}
/** Antwort, geordnete Werte und Stand in einem Zug speichern */
const save = (job, json, today) => tx(['days', 'raw', 'meta'], 'readwrite', async (s) => {
  if (json != null) s('raw').put({ from: job.from, to: job.to, at: Date.now(), json }, `${job.name}|${job.from}`);
  for (const [date, f] of readDays(job.name, json, job.to)) s('days').put({ ...((await rq(s('days').get(date))) || { date }), ...f });
  const m = s('meta'), state = (await rq(m.get('state'))) || {};
  m.put(advance(state, job, today), 'state');
});

// ---------------------------------------------------------------- Vollbackup (garmin.json, IMPORT_FORMAT.md)
export const BACKUP_FORMAT = 'garmin-daten';
/** Inhalt von garmin.json oder null, wenn es nichts zu sichern gibt. Der Garmin-Schlüssel gehört nicht dazu: Diese Datei kennt ihn nicht. */
export async function exportBackup() {
  const o = await tx(['days', 'raw', 'meta'], 'readonly', async (s) => {
    const [days, keys, raw, state, i] = await Promise.all([rq(s('days').getAll()), rq(s('raw').getAllKeys()), rq(s('raw').getAll()), rq(s('meta').get('state')), rq(s('meta').get('info'))]);
    return { days, raw: keys.map((k, n) => ({ key: k, ...raw[n] })), state: state || {}, info: { at: i?.at || 0, tried: i?.tried || 0, used: i?.used ? { day: i.used.day, n: Math.min(i.used.n, 999) } : null, ...(i?.cap ? { cap: i.cap } : {}), ...(i?.best ? { best: i.best } : {}) } };
  });
  return o.days.length || o.raw.length ? { format: BACKUP_FORMAT, format_version: 1, ...o } : null;
}
const obj = (o) => o && typeof o === 'object' && !Array.isArray(o), day10 = (s) => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(Date.parse(s)), text = (s, n) => typeof s === 'string' && s.length <= n;
const pick = (o, ok) => Object.fromEntries(Object.entries(o).filter(([k, v]) => ok(v, k)));
/** garmin.json prüfen: Nur Bekanntes in der erwarteten Form kommt weiter */
export function parseBackup(json) {
  const o = JSON.parse(json);
  if (o?.format !== BACKUP_FORMAT || o.format_version !== 1 || !Array.isArray(o.days) || !Array.isArray(o.raw)) throw new Error('unbekanntes Format');
  const ms = (v) => (Number.isFinite(v) && v > 0 && v <= Date.now() ? v : 0), names = new Set(QUERIES.map((q) => q.name)), u = o.info?.used, c = o.info?.cap;
  return {
    days: o.days.filter((d) => obj(d) && day10(d.date)).map((d) => ({ ...pick(d, (v) => Number.isFinite(v)), date: d.date,
      ...(Array.isArray(d.activities) ? { activities: d.activities.filter((a) => obj(a) && text(a.time, 5) && text(a.type, 80)).map((a) => pick(a, (v, key) => v === null || Number.isFinite(v) || key === 'time' || key === 'type')) } : {}) })),
    raw: o.raw.filter((r) => obj(r) && text(r.key, 60) && day10(r.from) && day10(r.to) && names.has(r.key.split('|')[0]) && r.key.endsWith(`|${r.from}`)).map((r) => ({ key: r.key, from: r.from, to: r.to, at: ms(r.at), json: r.json })),
    state: Object.fromEntries(Object.entries(obj(o.state) ? o.state : {}).filter(([n, s]) => names.has(n) && [s?.a, s?.b, s?.goal].every(day10) && s.a <= s.b).map(([n, { a, b, goal }]) => [n, { a, b, goal }])),
    info: { at: ms(o.info?.at), tried: ms(o.info?.tried), used: day10(u?.day) && Number.isFinite(u.n) ? { day: u.day, n: u.n } : null,
      ...(day10(c?.day) && Number.isFinite(c.n) && c.n > 0 ? { cap: { n: c.n, day: c.day } } : {}), ...(Number.isFinite(o.info?.best) && o.info.best > 0 && o.info.best < BLOCKED ? { best: o.info.best } : {}) },
  };
}
/** Abrufstand zusammenführen: Überlappen sich beide, gilt die ganze Spanne; sonst die neuere, damit keine Lücke als vorhanden gilt */
export function mergeState(own, other) {
  const out = { ...own };
  for (const [n, y] of Object.entries(other)) {
    const x = own[n];
    out[n] = !x ? y : x.a <= y.b && y.a <= x.b ? { a: min(x.a, y.a), b: max(x.b, y.b), goal: min(x.goal, y.goal) } : y.b > x.b ? y : x;
  }
  return out;
}
/** Geprüfte Garmin-Daten aus einem Backup ergänzen. Bei verschiedenen Werten gilt der jüngere Abruf. */
export async function mergeBackup(b) {
  await stop();
  await tx(['days', 'raw', 'meta'], 'readwrite', async (s) => {
    const m = s('meta'), [days, keys, raw, state, i = {}] = await Promise.all([rq(s('days').getAll()), rq(s('raw').getAllKeys()), rq(s('raw').getAll()), rq(m.get('state')), rq(m.get('info'))]);
    const have = new Map(days.map((d) => [d.date, d])), at = new Map(keys.map((k, n) => [k, raw[n].at || 0])), last = (x) => Math.max(x.at || 0, x.tried || 0), newer = last(b.info) > last(i);
    for (const d of b.days) s('days').put(newer ? { ...have.get(d.date), ...d } : { ...d, ...have.get(d.date) });
    for (const { key, ...r } of b.raw) if (!at.has(key) || r.at > at.get(key)) s('raw').put(r, key);
    m.put(mergeState(state || {}, b.state), 'state');
    const u = i.used, v = b.info.used; // Garmin zählt je Konto: heute schon verbrauchte Abfragen gelten weiter
    const cap = b.info.cap && (!i.cap || b.info.cap.day > i.cap.day) ? b.info.cap : i.cap;
    m.put({ ...i, ...(cap ? { cap } : {}), ...(i.best || b.info.best ? { best: Math.max(i.best || 0, b.info.best || 0) } : {}), at: Math.max(i.at || 0, b.info.at), tried: Math.max(i.tried || 0, b.info.tried), used: !u || v?.day > u.day ? v : v?.day === u.day ? { day: u.day, n: Math.max(u.n, v.n) } : u }, 'info');
  });
}

// ---------------------------------------------------------------- Verbindung und Abruf
const N = () => globalThis.ekgNative;
export const status = () => N().call('garmin.status');
export const enterKey = () => N().call('garmin.key');
export const forget = () => N().call('garmin.forget');
export const PAUSE_MS = 1000, AUTO_MS = 5 * 3600000;
let running = null, cancel = false, collecting = null;
/** Auftrag für den Abruf im Hintergrund (PulseJob.java) erneuern: an oder aus und wie viele Abfragen heute schon verbraucht sind */
export async function arm(today) {
  const i = await info(), u = i.used;
  await N().call('garmin.auto.set', { on: i.auto !== false && i.last?.code !== 'schluessel', day: today, used: u?.day === today ? u.n : 0, most: autoMost(i) });
}
export const setAuto = (on) => setInfo({ auto: on });
/** Was der Hintergrund geholt hat, übernehmen und seine Abfragen mitzählen. → true, wenn neuer Puls da ist. Der Abrufstand (state) bleibt: Tage davor können noch lückenhaft sein. */
export const collect = (today) => (collecting ??= take(today).finally(() => { collecting = null; }));
async function take(today) {
  const f = await N().call('garmin.auto.found');
  if (!f) return false;
  const i = await info(), u = i.used, n = (u?.day === f.day ? u.n : 0) + (f.n || 0), json = f.json ? JSON.parse(f.json) : null;
  const fresh = await tx(['raw', 'meta'], 'readwrite', async (s) => {
    const key = `puls-tag|${f.day}`, m = s('meta'), old = json && await rq(s('raw').get(key)), ok = !!json && !(old?.at >= f.at);
    if (ok) s('raw').put({ from: f.day, to: f.day, at: f.at, json }, key);
    if (!u || f.day >= u.day) m.put({ ...i, ...(u && u.day !== f.day && u.n < BLOCKED && u.n > (i.best || 0) ? { best: u.n } : {}), used: { day: f.day, n: f.blocked ? BLOCKED : n }, ...(f.blocked ? learnLimit(i, n - 1, f.day) : {}) }, 'info');
    return ok;
  });
  await N().call('garmin.auto.got', { rev: f.rev });
  return fresh;
}
/** Soll die offene App den Puls von selbst holen? Nicht öfter als alle PULSE_MS und nur, solange das Tageslimit Platz lässt */
export async function pulseDue(today, now = Date.now()) {
  const [i, r] = await Promise.all([info(), tx(['raw'], 'readonly', (s) => rq(s('raw').get(`puls-tag|${today}`)))]), age = now - (r?.at || 0);
  return i.last?.code !== 'schluessel' && !(i.used?.day === today && i.used.n >= autoMost(i)) && !(age >= 0 && age < PULSE_MS);
}
export const isRunning = () => !!running;
export async function stop() { cancel = true; await running?.catch(() => {}); }
/** Alles Fehlende abrufen. Ergebnis { ok, done, text }. Lehnt Garmin eine Gruppe ab, läuft es mit den übrigen weiter. only: nur das Neueste dieser Abfrage, der große Abruf bleibt fällig.
 * Der Vortag kommt dabei nur mit, wenn heute noch nichts geladen wurde. limit: „app“ (eigenes Tageslimit) oder „garmin“ (gesperrt), wenn deshalb etwas liegen blieb */
export function sync(today, progress = () => {}, pause = N().pause ?? PAUSE_MS, only = null) {
  if (running) return running;
  cancel = false;
  running = (async () => {
    await collect(today).catch((e) => console.warn(e)); // zuerst: seine Abfragen zählen mit
    const state = (await tx(['meta'], 'readonly', (s) => rq(s('meta').get('state')))) || {}, bad = new Map();
    const before = await info(), u = before.used, used = u?.day === today ? u.n : 0, most = dayLimit(before), keep = min(RESERVE, Math.floor(most / 4)), gaps = only || before.gaps === today ? [] : gapsOf(await lately(today), state, today), jobs = plan(state, today, gaps).filter((j) => !only || (j.name === only && !j.old && (j.to === today || state[only]?.b !== today)));
    if (u && u.day !== today && u.n < BLOCKED && u.n > (before.best || 0)) await setInfo({ best: before.best = u.n }); // gestern ohne Sperre so weit gekommen
    if (gaps.length) await setInfo({ gaps: today });
    let done = 0, sent = 0, end = null, later = 0;
    for (const [i, job] of jobs.entries()) {
      if (cancel) { end = { code: 'abbruch', text: 'Abruf angehalten.' }; break; }
      if (bad.has(job.name)) continue;
      if (used + sent >= (only ? most : job.old ? Math.floor(most * OLD_SHARE) : most - keep)) { later++; continue; }
      progress(i, jobs.length);
      sent++;
      await setInfo({ used: { day: today, n: used + sent } });
      try {
        const { name, from, to } = job, t = await N().call('garmin.get', { name, from, to });
        await save(job, t == null ? null : JSON.parse(t), today);
        done++;
      } catch (e) {
        if (e.name === 'grenze') await setInfo({ used: { day: today, n: BLOCKED }, ...learnLimit(before, used + sent - 1, today) });
        if (e.name !== 'abgelehnt') { end = { code: e.name, text: e.message }; break; } // Schlüssel, Netz, Pause: weitere Abfragen sind zwecklos
        bad.set(job.name, e.message);
      }
      await new Promise((r) => setTimeout(r, pause));
    }
    const res = { ok: !end, code: end?.code ?? null, done, text: end?.text ?? '', later, limit: !later ? null : used >= BLOCKED ? 'garmin' : 'app', rejected: [...bad.keys()] };
    if (!only || res.code === 'schluessel') await setInfo({ tried: Date.now(), ...(end ? {} : { at: Date.now() }), last: res });
    await arm(today).catch((e) => console.warn(e));
    return res;
  })().finally(() => { running = null; });
  return running;
}
/** Bericht ohne Messwerte: welche Verläufe über den Tag Garmin herausgibt (6 Abfragen) */
export async function probe(today) {
  const u = (await info()).used, n = u?.day === today ? u.n : 0;
  await setInfo({ used: { day: today, n: n + 6 } });
  return N().call('garmin.probe', { day: addDay(today, -1) });
}
/** Ist ein selbsttätiger Abruf fällig? Nach abgelehntem Schlüssel erst wieder nach einem neuen. */
export const due = (i, now = Date.now()) => i.last?.code !== 'schluessel' && !(now - (i.at || 0) >= 0 && now - (i.at || 0) < AUTO_MS) && !(now - (i.tried || 0) >= 0 && now - (i.tried || 0) < 20 * 60000);
export const clearError = () => setInfo({ last: null, tried: 0 });
