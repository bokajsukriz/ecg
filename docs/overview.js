// Überblick: führt Tagebuch, Abendabfrage, Uhrwerte und Morgenmessungen je Kalendertag zusammen. Nur Rechnung, Darstellung in overviewview.js.
// Regeln (doku/AUDIT_MEDIZIN.md): Fehlendes bleibt null und wird nie zu 0; einzelne Tage werden nicht bewertet; keine Aussage über Ursachen.
import { RESONANCE } from './breath.js';
import { Q_ITEMS, addDays, dayOf } from './survey.js';
import { rowMode, refUsable, firstPerDay, actCat, unsureRow, crashRow } from './history.js';

export const HEAVY_DEF = 7; // Punkte, ab denen ein Tag als belastend zählt (Einstellung overview.load_threshold), solange es nur Punkte gibt
export const HEAVY_SCORE = 60, SCORES_MIN = 7; // dasselbe für die Zahl von 0 bis 100 (50 = üblicher Tag); so viele Tage mit Zahl, bis sie die Punkte ablöst
export const BAND_MIN = 14, EP_MIN = 5, RATE_MIN = 5, AFTER_DAYS = 3;
const MAX_DAYS = 730, NONE = new Set();
/** Namen der sechs Beschwerden in Einträgen vor der Abendabfrage; Muskelschwäche stand damals nicht zur Auswahl */
const OLD_NAMES = { erschoepfung: ['Erschöpfung'], denkprobleme: ['Denkprobleme', 'Konzentration', 'Konzentration/Denkprobleme'], schwindel: ['Schwindel'],
  kopfschmerz: ['Kopfschmerz'], muskelschmerz: ['Muskelschmerz'], muskelschwaeche: ['Muskelschwäche'] };
const NOT_ASKED = new Set(['muskelschwaeche']);

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const sd = (a) => { const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };
const fin = (v) => (Number.isFinite(v) ? v : null);
export const valuesOf = (days, key) => days.map((d) => d[key]).filter((v) => v !== null && v !== undefined);

/** Stufen aus der früheren Symptomliste in der Reihenfolge von Q_ITEMS; null, wenn die Liste an dem Tag nicht ausgefüllt wurde */
function oldLevels(levels) {
  const l = levels || {}, hit = Q_ITEMS.map((q) => OLD_NAMES[q.col].map((n) => l[n]).find((v) => v > 0) ?? null);
  return hit.some((v) => v !== null) ? hit.map((v, i) => v ?? (NOT_ASKED.has(Q_ITEMS[i].col) ? null : 0)) : null;
}
/** Einbruch: Abendabfrage oder früher „Crash/PEM“ in den Symptomen. „Nein“ nur, wenn danach gefragt war, sonst null (unbekannt) */
function crashOf(r, lv) {
  if (crashRow(r)) return 1;
  return r.einbruch === 0 || lv ? 0 : null;
}
/** Tageszustand: 'crash' | 'wired' | 'dip' | 'none' | null (unbekannt) */
const stateOf = (r, crash) => (crash === 1 ? 'crash' : r.tired_wired === 1 ? 'wired' : r.dip === 1 ? 'dip' : crash === 0 ? 'none' : null);
/** Summe der Stufen aller Aktivitäten ohne Pausen; null, wenn keine Aktivität eingetragen ist */
function loadOf(levels) {
  const a = Object.entries(levels || {}).filter(([, v]) => v > 0);
  return a.length ? a.reduce((s, [n, v]) => s + (actCat(n) === 'n' ? 0 : v), 0) : null;
}
/** Morgenmessungen, die auch sonst als Bezug taugen: je Tag die erste, nur in der Lage, die am häufigsten vorkommt */
function mornings(rows) {
  const all = rows.filter((r) => refUsable(r) && (rowMode(r) === 'morgen' || (rowMode(r) === 'ruhe' && r.kontext === 'morgens')));
  const n = {}; for (const r of all) n[r.lage] = (n[r.lage] || 0) + 1;
  const lage = Object.keys(n).sort((a, b) => n[b] - n[a])[0];
  return new Map(firstPerDay(all.filter((r) => r.lage === lage)).map((r) => [r.datum, r]));
}

/** Atemübungen ohne Resonanztest (wechselnde Tempi): je Tag die erste → Map Tag → { rmssd, pattern }. Verschiedene Atemmuster ergeben verschiedene Werte, die Darstellung verbindet sie nicht */
export function breathDays(rows) {
  const all = rows.filter((r) => rowMode(r) === 'atemuebung' && r.atemuebung !== RESONANCE && r.kind === 'rec' && !r.error && !r.demo && !unsureRow(r) && Number.isFinite(r.rmssd));
  return new Map(firstPerDay(all).map((r) => [r.datum, { rmssd: r.rmssd, pattern: r.atemuebung || '' }]));
}

/** Lückenlose Liste der Kalendertage vom ersten Eintrag bis heute (JJJJ-MM-TT) */
export function overviewDays(rows, today, { events = [] } = {}) {
  const day = new Map(), any = {}, am = mornings(rows);
  for (const r of rows) {
    if (r.kind === 'day' && (!day.has(r.datum) || r.id === 'day-' + r.datum)) day.set(r.datum, r);
    if (r.demo) continue;
    for (const k of ['befinden', 'garmin_nacht_hrv']) if (Number.isFinite(r[k]) && (r.kind === 'day' || !any[k]?.has(r.datum))) (any[k] ||= new Map()).set(r.datum, r[k]); // Tagebuch vor Angaben zu einer Messung
  }
  const keys = [...day.keys(), ...am.keys(), ...Object.values(any).flatMap((m) => [...m.keys()])].filter((k) => k <= today).sort();
  if (!keys.length) return [];
  const from = keys[0] > addDays(today, 1 - MAX_DAYS) ? keys[0] : addDays(today, 1 - MAX_DAYS), out = [];
  for (let k = from; k <= today; k = addDays(k, 1)) {
    const r = day.get(k) || {}, crash = crashOf(r, oldLevels(r.sym_levels)), m = am.get(k), q = Q_ITEMS.map((x) => fin(r[x.col])), hasQ = q.some((v) => v !== null), lv = oldLevels(r.sym_levels);
    out.push({
      date: k, wb: any.befinden?.get(k) ?? null, q: hasQ ? q : null, lv: hasQ ? null : lv, crash, state: stateOf(r, crash), infection: r.infekt === 1, head: fin(r.kopf_morgen),
      syms: r.sym_levels || {}, acts: r.act_levels || {}, load: loadOf(r.act_levels), night: any.garmin_nacht_hrv?.get(k) ?? null,
      rmssd: fin(m?.rmssd), pulse: fin(m?.puls), lage: m?.lage || '', steps: fin(r.schritte), stress: k === today ? null : fin(r.garmin_stress), note: r.notiz || '',
      events: events.filter((e) => dayOf(e.datetime) === k), est: r.est || NONE,
    });
  }
  return out;
}

/** Gesamtbefinden 0–10 (10 = sehr gut): Mittel aus Befinden und umgedrehter Erschöpfung. Fehlt eines, zählt das andere allein; frühere Stufen 1–3 zählen nicht */
export function wellbeing(d) {
  const v = [d.wb, d.q?.[0] == null ? null : 10 - d.q[0]].filter((x) => x !== null && x !== undefined);
  return v.length ? mean(v) : null;
}
/**
 * Belastung als Zahl von 0 bis 100 (dayload.js) statt als Punktsumme: Punkte steigen schon, wenn jemand mehr einträgt, der Puls ist für alle Tage gleich da.
 * scores: Map Tag → { score, part }. Beides wird nie gemischt: erst ab SCORES_MIN Tagen gilt überall die Zahl, und Tage ohne Puls sind dann unbekannt
 */
export function withScores(days, scores) {
  if (!scores || scores.size < SCORES_MIN) return days;
  return days.map((d) => { const s = scores.get(d.date); return { ...d, load: s?.score ?? null, scored: true, part: !!s?.part }; });
}
export const isScored = (days) => !!days[0]?.scored;
/** Belastung über drei Kalendertage bis Tag i: Summe der Punkte oder Mittel der Zahlen; null, sobald einer davon fehlt oder noch läuft */
export function sum3(days, i) {
  const a = [0, 1, 2].map((k) => (days[i - k]?.part ? null : days[i - k]?.load)), s = a.every((v) => Number.isFinite(v)) ? a[0] + a[1] + a[2] : null;
  return s !== null && days[i].scored ? Math.round(s / 3) : s;
}
export function lastIndex(days, f) { for (let i = days.length - 1; i >= 0; i--) if (f(days[i], i) != null) return i; return -1; }

/** Erste Tage der Einbrüche. Liegen zwischen zwei Einbruchstagen nur bis zu 3 unbekannte Tage, zählt es als derselbe Einbruch.
 * „Tired & wired“ gehört noch dazu: Wird es daraus wieder schlechter, ist das ein Rückfall und kein neuer Einbruch */
export function episodes(days) {
  const out = []; let last = -Infinity; // letzter Einbruchstag, solange kein „nein“ dazwischenliegt
  days.forEach((d, i) => { if (d.crash === 1) { if (i - last > 4) out.push(i); last = i; } else if (d.state === 'wired') { if (i - last <= 4) last = i; } else if (d.crash === 0) last = -Infinity; });
  return out;
}
/** Mittel ± 1 SD ab BAND_MIN Werten, von BASE_MIN bis dahin vorläufig (prelim) und etwas breiter: Aus so wenigen Werten sind Mittel und Streuung unsicher.
 * Der Faktor nähert t(0,84; n−1) · √(1 + 1/n) an, also den Bereich, in dem etwa 2 von 3 neuen Werten liegen (bei 8 Werten 1,14). log rechnet auf dem Logarithmus (RMSSD, wie im übrigen Verlauf) */
function band(v, log = false) {
  const n = v.length, prelim = n < BAND_MIN;
  if (n < BASE_MIN) return { n };
  const x = log ? v.map(Math.log) : v, m = mean(x), s = sd(x) * (prelim ? (1 + 0.5 / (n - 1)) * Math.sqrt(1 + 1 / n) : 1), f = log ? Math.exp : (y) => y;
  return { n, lo: f(m - s), hi: f(m + s), prelim };
}

export function overviewCalc(days, { heavy: points = HEAVY_DEF } = {}) {
  const scored = isScored(days), heavy = scored ? HEAVY_SCORE : points;
  const ep = episodes(days), start = new Set(ep), prior = days.slice(0, -1); // heute zählt nicht zum Vergleich
  const calm = prior.filter((d, i) => i >= prior.length - 90 && isCalm(days, i));
  const morning = (k, log) => { const all = valuesOf(prior, k); return { ...band(valuesOf(calm, k), log), all: all.length, mean: all.length ? mean(all) : null }; };
  // Einbruch in den 3 Tagen nach einem Tag: nur Tage ohne Einbruch, deren Folgetage bekannt sind (oder schon einen Beginn zeigen)
  const hit = (i) => [1, 2, 3].some((k) => start.has(i + k));
  const known = days.map((_, i) => i).filter((i) => days[i].load !== null && days[i].crash === 0 && days[i].state !== 'wired' && (hit(i) || [1, 2, 3].every((k) => days[i + k] && days[i + k].crash !== null)));
  const part = (f) => { const a = known.filter((i) => f(days[i].load)); return { n: a.length, hit: a.filter(hit).length }; };
  return { ep, heavy, scored, night: compareStates(days).base, sleep_hr: compareStates(days, 'sleep_hr').base, rmssd: morning('rmssd', true), pulse: morning('pulse'),
    rate: { heavy: part((l) => l >= heavy), rest: part((l) => l < heavy) } };
}

/** Normaler Tag: gefragt und verneint, also ohne Dip, Einbruch und „tired & wired“, und nicht in den 3 Tagen nach einem Einbruch. Unbekannt zählt nicht als normal */
export const isCalm = (days, i) => days[i].state === 'none' && ![1, 2, 3].some((k) => days[i - k]?.crash === 1);
/** Werte, die nach Art des Tages getrennt werden: Feld, Name, Einheit, Nachkommastellen, log (RMSSD). Nicht dabei: Schritte, Schlafdauer, Gewicht, VO₂max
 * (hängen am Verhalten oder ändern sich nicht von Tag zu Tag). Die letzten vier kommen von der Uhr (withWatch) */
export const STATE_KEYS = [['night', 'Nacht-HRV', 'ms', 0, true], ['rmssd', 'HRV morgens', 'ms', 0, true], ['pulse', 'Puls morgens', '/min', 0, false], ['stress', 'Stress', '', 0, false],
  ['sleep_hr', 'Nachtpuls (Uhr)', '/min', 0, false], ['rhr', 'Ruhepuls (Uhr)', '/min', 0, false], ['bb_max', 'Body Battery', '', 0, false], ['resp', 'Atmung (Uhr)', '/min', 1, false]];
/** Tage um Werte der Garmin-Uhr ergänzen; heute fehlt die Body Battery, denn ihr Höchstwert steht erst am Abend fest */
export function withWatch(days, watch = []) {
  const by = new Map(watch.map((g) => [g.date, g])), last = days.length - 1;
  return days.map((d, i) => { const g = by.get(d.date) || {}; return { ...d, sleep_hr: fin(g.sleep_hr), rhr: fin(g.rhr), resp: fin(g.sleep_resp ?? g.resp), sleep_h: Number.isFinite(g.sleep_s) ? g.sleep_s / 3600 : null, sleep_score: fin(g.sleep_score), bb_max: i === last ? null : fin(g.bb_max) }; });
}
/** Zahl der Werte für ein Mittel im Vergleich und für die Baseline, Zeitraum des Vergleichs und der Baseline (Tage) */
export const STATE_MIN = 3, BASE_MIN = 7, STATE_SPAN = 365, BASE_SPAN = 90;
/**
 * Ein Wert an normalen Tagen, bei Dip, Einbruch und „tired & wired“, dazu die Baseline mit Korridor (Mittel ± 1 SD) aus den normalen Tagen der
 * letzten 90 Tage. Ähnlich Garmins HRV-Status (ab etwa 3 Wochen, bis zu 90 Tage), dort aber ohne Herausrechnen. Damit verglichen wird der Schnitt der letzten 7 Tage.
 * Es gilt der Tag des Eintrags, bei der Nacht der, an dem sie endet; heute zählt nur im 7-Tage-Schnitt. RMSSD auf ln.
 */
export function compareStates(days, key = 'night') {
  const log = !!STATE_KEYS.find(([k]) => k === key)?.[4], prior = days.slice(0, -1), ep = episodes(days);
  const m = (a) => (log ? Math.exp(mean(a.map((x) => Math.log(x.v)))) : mean(a.map((x) => x.v)));
  const ok = (v) => Number.isFinite(v) && (!log || v > 0);
  const at = prior.map((d, i) => ({ i, v: d[key], s: d.state, calm: isCalm(days, i) })).filter((x) => ok(x.v));
  const avg = (a, min = STATE_MIN) => ({ n: a.length, v: a.length >= min ? m(a) : null });
  const year = at.filter((x) => x.i >= prior.length - STATE_SPAN), of = (s) => year.filter((x) => x.s === s), crash = of('crash');
  const last = at.filter((x) => x.calm && x.i >= prior.length - BASE_SPAN), week = days.slice(-7).filter((d) => ok(d[key])).map((d) => ({ v: d[key] }));
  return { calm: avg(year.filter((x) => x.calm)), dip: avg(of('dip')), wired: avg(of('wired')), crash: { ...avg(crash), ep: new Set(crash.map((x) => ep.findLast((e) => e <= x.i))).size },
    unknown: year.filter((x) => x.s === null).length, est: year.filter((x) => x.s !== null && prior[x.i].est?.has('einbruch')).length, week: avg(week, 4), base: { ...band(last.map((x) => x.v), log), ...avg(last, BASE_MIN) } };
}

/**
 * Lage eines einzelnen Werts zum Korridor: z = -1 und 1 sind dessen Grenzen, also Mittel ± 1 SD; side: -1 darunter, 0 darin, 1 darüber.
 * Verglichen wird, was angezeigt wird (step: Rundung). min: kleinste halbe Breite für den Abstand, damit bei fast gleichen Werten nicht jede Kleinigkeit weit außerhalb steht.
 * Etwa jeder dritte normale Tag liegt außerhalb von ± 1 SD. null ohne Wert oder Korridor.
 */
export function place(v, base, { step = 1, min = step } = {}) {
  if (!Number.isFinite(v) || base?.lo == null) return null;
  const q = (x) => Math.round(x / step), { lo, hi } = base, h = Math.max((hi - lo) / 2, min);
  const side = q(v) < q(lo) ? -1 : q(v) > q(hi) ? 1 : 0;
  const z = side ? side * (1 + Math.max(0, side < 0 ? lo - v : v - hi) / h) : hi > lo ? Math.max(-1, Math.min(1, (2 * v - lo - hi) / (hi - lo))) : 0;
  return { z, side };
}
/** Außerhalb des Bereichs? calm: Seite, die nie auffällt (1: mehr Schlaf, -1: weniger Bildschirmzeit); null ohne Lage */
export const isOut = (p, calm = 0) => (p ? p.side !== 0 && p.side !== calm : null);

/** Mittel je Abstand zum ersten Tag eines Einbruchs; null bei weniger als EP_MIN bekannten Werten */
export function episodeCurve(days, ep, key, offsets) {
  return offsets.map((o) => { const v = valuesOf(ep.map((i) => days[i + o]).filter(Boolean), key); return v.length >= EP_MIN ? mean(v) : null; });
}
/** Mittel der bis zu 28 Tage vor Tag i → { v, n } oder null */
export function meanBefore(days, i, f) {
  const v = days.slice(Math.max(0, i - 28), i).map(f).filter((x) => x !== null && x !== undefined);
  return v.length ? { v: mean(v), n: v.length } : null;
}
/** Belastung in den 3 Tagen vor dem Einbruch, der an Tag i noch läuft, und das Mittel der früheren 3-Tage-Werte (sum3) */
export function loadBefore(days, i, ep) {
  const s = [...ep].reverse().find((x) => x <= i);
  if (s === undefined) return null;
  const v = sum3(days, s - 1), o = days.map((_, j) => (j < s - 1 ? sum3(days, j) : null)).filter((x) => x !== null);
  return v !== null && o.length >= 5 ? { v, mean: mean(o), n: o.length } : null;
}
