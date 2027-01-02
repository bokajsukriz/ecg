// Feinere Teilung der geistigen Anstrengung: Denken, Kontakt mit Menschen, Aufregung. Ob etwas geistig oder körperlich ist, bestimmt weiter actCat (history.js);
// hier wird nur der geistige Teil verteilt. Die drei Werte ergeben zusammen also immer den geistigen Anteil.
import { actCat } from './history.js';

export const AREAS = [['denken', 'Denken'], ['menschen', 'Kontakt'], ['aufregung', 'Aufregung']];
export const AREA_LABEL = { denken: 'Denken', menschen: 'Kontakt mit Menschen', aufregung: 'Aufregung' };
const DEFAULT = { Telefonat: 'menschen', 'Besuch/Treffen': 'menschen', Arzttermin: 'menschen', Aufregung: 'aufregung', 'Lärm und Reize': 'aufregung' };
let CUSTOM = {};
/** Eigene Zuordnung { Aktivität: Bereich } (Einstellung actArea) */
export function setAreas(map) { CUSTOM = map && typeof map === 'object' ? { ...map } : {}; }
/** Bereich einer geistigen Aktivität, null bei körperlicher, Ruhe oder ohne Art. Ohne Zuordnung zählt sie zum Denken */
export const areaOf = (name) => (!['k', 'b'].includes(actCat(name)) ? null : Object.hasOwn(AREA_LABEL, CUSTOM[name]) ? CUSTOM[name] : Object.hasOwn(DEFAULT, name) ? DEFAULT[name] : 'denken');
/** Stufen eines Tages → Punkte je Bereich und körperlich { denken, menschen, aufregung, koerper }; null, wenn an dem Tag keine Aktivität eingetragen ist */
export function areaPoints(levels) {
  const a = Object.entries(levels || {}).filter(([, v]) => v > 0), out = { denken: 0, menschen: 0, aufregung: 0, koerper: 0 };
  if (!a.length) return null;
  for (const [n, v] of a) { const k = areaOf(n); if (k) out[k] += v; if (['p', 'b'].includes(actCat(n))) out.koerper += v; }
  return out;
}
/** Nachgetragene Aktivitäten zählen hier nicht: Aus alten Aufzeichnungen geschätzte Stufen taugen nicht für einen Vergleich von Tag zu Tag */
export const withAreas = (days) => days.map((d) => { const p = d.est?.has('act_levels') ? null : areaPoints(d.acts); return { ...d, denken: p?.denken ?? null, menschen: p?.menschen ?? null, aufregung: p?.aufregung ?? null, koerper: p?.koerper ?? null }; });

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
/** Tage, ab denen ein Mittel gezeigt wird */
export const AREA_MIN = 3;
/** Punkte je eingetragenem Tag: letzte 7 abgeschlossene Tage gegen die 28 davor. Heute fehlt, denn der Tag läuft noch. null ohne genug Tage */
export function areaWeek(days) {
  const list = withAreas(days.slice(0, -1)), now = list.slice(-7), before = list.slice(-35, -7), v = (a, k) => a.map((d) => d[k]).filter((x) => x !== null), n = v(now, 'denken').length, m = v(before, 'denken').length;
  return n < AREA_MIN ? null : { n, before: m, rows: AREAS.map(([k]) => ({ k, now: mean(v(now, k)), before: m >= AREA_MIN ? mean(v(before, k)) : null })) };
}
