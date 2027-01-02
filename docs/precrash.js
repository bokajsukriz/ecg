// Die zwei Tage vor jedem Einbruch gegen normale Tage derselben Zeit. Nur Rechnung, Darstellung in precrashview.js.
// Verglichen wird jeder Einbruch mit sich selbst einige Wochen davor und danach (wie in einer Fall-Crossover-Studie): So stören Jahreszeit, Krankheitsdauer und
// langsame Veränderungen nicht. Die Aussage bleibt ein Zusammenhang. Regeln wie in overview.js: Unbekanntes bleibt unbekannt, Geschätztes zählt nicht.
import { episodes, isCalm } from './overview.js';
import { spread } from './phonepulse.js';

/** Tage vor dem Einbruch, Umkreis und Zahl der Vergleiche, Einbrüche bis zu einer vorläufigen und bis zu einer Aussage */
export const PRE_DAYS = 2, AROUND = 28, REFS = 4, EARLY = 10, ENOUGH = 20;
/** Feld, Name, Art der Zahl; what: Belastung oder Befinden davor */
export const PRE_KEYS = [
  ['denken', 'Denken', 'pt', 'load'], ['menschen', 'Kontakt mit Menschen', 'pt', 'load'], ['aufregung', 'Aufregung', 'pt', 'load'], ['koerper', 'Körper', 'pt', 'load'],
  ['talk', 'Telefonate', 'min', 'load'], ['scr', 'Handyzeit', 'min', 'load'], ['pc', 'Computerzeit', 'min', 'load'], ['steps', 'Schritte', 'n', 'load'],
  ['tired', 'Erschöpfung', 'q', 'state'], ['head', 'Kopf am Morgen', 'head', 'state'],
];
const fin = (v) => (Number.isFinite(v) ? v : null), mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const wd = (k) => new Date(k + 'T00:00:00Z').getUTCDay();
/** Mittel der bekannten Werte an den zwei Tagen vor Tag i */
function before(days, i, key) { const v = [1, 2].map((k) => fin(days[i - k]?.[key])).filter((x) => x !== null); return v.length ? mean(v) : null; }

/**
 * days: lückenlose Tage aus overviewDays samt Feldern aus PRE_KEYS, heute zuletzt.
 * → { eps: [{ i, date, vals: { Feld: { pre, ref, n } } }] ältester zuerst, ill: wegen Infekt ausgelassen, sum: [{ key, name, unit, what, n, up, pre, ref, m, lo, hi, sure }] }
 */
export function preCrash(days) {
  const start = episodes(days), last = days.length - 1, near = new Set(start.flatMap((i) => [i - 2, i - 1])), sick = (i) => [0, 1, 2].some((k) => days[i - k]?.infection);
  const starts = start.filter((i) => i >= PRE_DAYS && !sick(i));
  // Vergleichstag j: selbst normal, beide Tage davor ohne Einbruch, „tired & wired“, Infekt und nicht zugleich die Tage vor einem Einbruch
  const free = days.map((_, j) => j).filter((j) => j >= PRE_DAYS && j < last && isCalm(days, j) && !sick(j) && [1, 2].every((k) => days[j - k].crash !== 1 && days[j - k].state !== 'wired' && !near.has(j - k)));
  const eps = starts.map((i) => {
    // gleicher Wochentag zuerst, dann die nächsten: Unter der Woche ist anderes los als am Wochenende
    const refs = free.filter((j) => Math.abs(j - i) <= AROUND).sort((a, b) => (wd(days[a].date) !== wd(days[i].date)) - (wd(days[b].date) !== wd(days[i].date)) || Math.abs(a - i) - Math.abs(b - i) || a - b);
    const vals = {};
    for (const [key] of PRE_KEYS) {
      const pre = before(days, i, key), r = []; if (pre === null) continue;
      for (const j of refs) { const v = before(days, j, key); if (v !== null) r.push(v); if (r.length === REFS) break; }
      if (r.length) vals[key] = { pre, ref: mean(r), n: r.length };
    }
    return { i, date: days[i].date, vals };
  });
  const sum = PRE_KEYS.map(([key, name, unit, what]) => {
    const v = eps.map((e) => e.vals[key]).filter(Boolean), s = spread(v.map((x) => x.pre - x.ref));
    return { key, name, unit, what, ...s, up: v.filter((x) => x.pre > x.ref).length, pre: v.length ? mean(v.map((x) => x.pre)) : null, ref: v.length ? mean(v.map((x) => x.ref)) : null };
  }).filter((x) => x.n);
  return { eps, ill: start.filter((i) => i >= PRE_DAYS && sick(i)).length, sum };
}
/** Minuten in Telefonaten je Tag; vor dem ersten Telefonat unbekannt, danach 0, wenn keins eingetragen ist. calls: [{ date, min }] */
export function withTalk(days, calls) {
  const by = new Map(), first = calls.map((c) => c.date).sort()[0]; for (const c of calls) by.set(c.date, (by.get(c.date) || 0) + c.min);
  return days.map((d) => ({ ...d, talk: first && d.date >= first ? by.get(d.date) || 0 : null }));
}
