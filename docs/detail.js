// Unterseite je Wert der Startseite: nur Rechnung, Darstellung in detailview.js. Bereich und normale Tage wie im Überblick (overview.js).
// Fehlendes bleibt null und wird nie zu 0; Sätze gibt es nur, wenn die Werte dafür reichen; keine Aussage über Ursachen.
import { addDays } from './survey.js';
import { BASE_SPAN, EP_MIN, STATE_MIN, STATE_KEYS, compareStates, episodes, isCalm, isOut, place } from './overview.js';

const ok = Number.isFinite, isLog = (key) => !!STATE_KEYS.find(([k]) => k === key)?.[4];
/** Mittel, RMSSD und Nacht-HRV auf dem Logarithmus wie in compareStates */
export const avg = (v, log = false) => (v.length ? (log ? Math.exp(v.reduce((s, x) => s + Math.log(x), 0) / v.length) : v.reduce((s, x) => s + x, 0) / v.length) : null);
/** Werte im Zeitraum: n Tage bis heute, '' = alle. shift: um so viele Zeiträume früher */
export function within(series, range, today, shift = 0) {
  if (!range) return shift ? [] : series;
  const n = Number(range), to = addDays(today, -n * shift), from = addDays(to, 1 - n);
  return series.filter((d) => d.date >= from && d.date <= to);
}
/**
 * Kennzahlen eines Zeitraums: Mittel, Tage im Bereich, höchster und niedrigster Wert, Unterschied zum Zeitraum davor.
 * Der Vergleich braucht in beiden Zeiträumen mindestens die Hälfte der Tage. calm: Seite, die wie im Bereich zählt (isOut)
 */
export function periodStats(series, { key, range, today, base, opt, calm = 0 }) {
  const list = within(series, range, today).filter((d) => ok(d.v)), prev = within(series, range, today, 1).filter((d) => ok(d.v)), log = isLog(key), min = Number(range) / 2;
  if (!list.length) return { n: 0 };
  const pos = list.map((d) => place(d.v, base, opt)), m = avg(list.map((d) => d.v), log);
  return { n: list.length, mean: m, inside: pos[0] ? pos.filter((p) => !isOut(p, calm)).length : null,
    max: list.reduce((a, b) => (b.v > a.v ? b : a)), min: list.reduce((a, b) => (b.v < a.v ? b : a)), diff: range && list.length >= min && prev.length >= min ? m - avg(prev.map((d) => d.v), log) : null };
}
/** Wie viele normale Tage der letzten 90 lagen über und unter dem Wert von heute (nach Rundung)? null unter 7 Tagen. days: der letzte ist heute */
export function rank(days, key, v, { step = 1 } = {}) {
  const q = (x) => Math.round(x / step), all = days.slice(0, -1), c = all.filter((d, i) => i >= all.length - BASE_SPAN && isCalm(all, i) && ok(d[key])).map((d) => q(d[key]));
  return ok(v) && c.length >= 7 ? { n: c.length, higher: c.filter((x) => x > q(v)).length, lower: c.filter((x) => x < q(v)).length } : null;
}
/** Mittel an normalen Tagen, am Tag vor einem Einbruch und im Einbruch; null ohne Werte im Einbruch */
export function kinds(days, key) {
  const c = compareStates(days, key), pre = episodes(days).map((i) => days[i - 1]).filter((d) => d && d.crash !== 1 && d.state !== 'wired' && ok(d[key])).map((d) => d[key]);
  return c.crash.n ? { calm: c.calm, before: { n: pre.length, v: pre.length >= STATE_MIN ? avg(pre, isLog(key)) : null }, crash: c.crash, few: c.crash.ep < EP_MIN } : null;
}
/** Tage −3 bis +6 um den Beginn der letzten drei Einbrüche mit mindestens vier Werten, jüngster zuerst: [{ date, v: [10 Werte oder null] }] */
export const AROUND = [-3, -2, -1, 0, 1, 2, 3, 4, 5, 6];
export const around = (days, key) => episodes(days).map((i) => ({ date: days[i].date, v: AROUND.map((o) => { const x = days[i + o]?.[key]; return ok(x) ? x : null; }) })).filter((e) => e.v.filter((x) => x !== null).length >= 4).slice(-3).reverse();
/** So viele Nächte oder Tage in Folge im Bereich gelten als zurück; ein einzelner guter Wert ist oft Zufall */
export const BACK_RUN = 3;
/**
 * Wie viele Tage nach dem letzten Einbruchstag lag der Wert wieder im Bereich, und zwar BACK_RUN Tage in Folge (gezählt bis zum ersten davon)? { date, days } oder { date, days: null }, wenn noch nicht.
 * null, wenn er am letzten Einbruchstag gar nicht außerhalb lag, der Einbruch noch läuft oder dazwischen Werte fehlen
 */
export function recovery(days, key, base, opt, calm = 0) {
  const last = days.findLastIndex((d) => d.crash === 1), out = (i) => isOut(place(days[i]?.[key], base, opt), calm);
  if (last < 0 || last === days.length - 1 || !out(last)) return null;
  for (let i = last + 1, run = 0; i < days.length; i++) {
    const o = out(i);
    if (o === null) return null;
    run = o ? 0 : run + 1;
    if (run === BACK_RUN) return { date: days[last].date, days: i - last - BACK_RUN + 1 };
  }
  return { date: days[last].date, days: null };
}
/** Seit wie vielen Tagen in Folge liegt der Wert auf derselben Seite außerhalb? { n, side }, ab 2 Tagen */
export function streak(days, key, base, opt, calm = 0) {
  let n = 0, side = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    const p = place(days[i][key], base, opt);
    if (!isOut(p, calm) || (side && p.side !== side)) break;
    side = p.side; n++;
  }
  return n >= 2 ? { n, side } : null;
}
