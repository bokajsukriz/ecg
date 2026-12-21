// Fester Ausgangswert für Puls und RMSSD: die ersten 4 Wochen mit genug Messtagen, verglichen mit den letzten 4 Wochen.
// Er wandert nicht mit, damit eine langsame Veränderung nicht im mitlaufenden Bezug (60 Tage) verschwindet.
import { firstPerDay, refUsable, sameGroup, rowMode } from './history.js';
import { addDays, dm } from './survey.js';
import { fmt } from './analysis/format.js';

export const START_DAYS = 28, START_MIN = 10;
/** Mindestunterschied (doku/AUDIT_MEDIZIN.md, Abschnitt 2): RMSSD 20 %, Puls 3/min; sonst die eigene Schwankung */
export const MIN_RMSSD = Math.log(1.2), MIN_PULSE = 3, NEIGHBOUR = 1.4;
let FROM = null, REASON = '';
/** „Neuer Start ab“ aus den Einstellungen (JJJJ-MM-TT) oder null */
export function setCompareFrom(d, reason = '') { FROM = d || null; REASON = FROM ? String(reason || '').trim() : ''; }
/** Zusatz für die Anzeige, z. B. „Neuer Start ab 03.02. (neues Medikament).“ */
export const startNote = () => (FROM ? `Neuer Start ab ${dm(FROM)}${REASON ? ` (${REASON})` : ''}.` : '');
export const compareFrom = () => FROM;

const stats = (v) => { const n = v.length, m = v.reduce((a, b) => a + b, 0) / n; return { n, m, ss: v.reduce((a, b) => a + (b - m) ** 2, 0) }; };
/**
 * Start gegen heute für die Gruppe der Messung `ref` (Messmodus, Lage, bei Ruhe Tageszeit), ein Wert je Tag.
 * → { code: 'offen' | 'gleich' | 'anders', text, note?, start, recent, rmssd, puls }
 */
export function hrvStart(rows, ref, from = FROM) {
  const days = firstPerDay(rows.filter((r) => sameGroup(r, ref) && refUsable(r) && Number.isFinite(r.puls) && (!from || r.datum >= from)));
  const within = (a, b) => days.filter((r) => r.datum >= a && r.datum <= b);
  let A = [], most = 0;
  for (const d of days) { const w = within(d.datum, addDays(d.datum, START_DAYS - 1)); most = Math.max(most, w.length); if (w.length >= START_MIN) { A = w; break; } }
  if (!A.length) return { code: 'offen', text: `Dein Start steht noch nicht fest. Er entsteht von selbst aus den ersten 4 Wochen mit mindestens ${START_MIN} Messtagen (bisher ${most}).` };
  const aEnd = addDays(A[0].datum, START_DAYS - 1), end = days.at(-1).datum, bFrom = addDays(end, 1 - START_DAYS), B = within(bFrom, end);
  const span = `${dm(A[0].datum)}–${dm(aEnd)}, ${A.length} Tage`;
  const what = `${rowMode(ref) === 'morgen' ? 'morgens' : 'Ruhe'}, ${ref.lage}`;
  if (bFrom <= aEnd || B.length < START_MIN) return { code: 'offen', start: A, text: `Dein Start steht fest (${what}, ${span}). Der Vergleich erscheint, sobald danach 4 weitere Wochen mit mindestens ${START_MIN} Messtagen vorliegen.` };
  const cmp = (get, min) => {
    const a = stats(A.map(get)), b = stats(B.map(get)), sd = Math.sqrt((a.ss + b.ss) / (a.n + b.n - 2));
    const diff = b.m - a.m, limit = Math.max(min, 2 * sd * Math.sqrt(1 / a.n + 1 / b.n) * NEIGHBOUR);
    return { from: a.m, to: b.m, diff, limit, state: Math.abs(diff) < limit ? 'gleich' : diff > 0 ? 'höher' : 'niedriger' };
  };
  const ln = cmp((r) => r.ln_rmssd, MIN_RMSSD), hr = cmp((r) => r.puls, MIN_PULSE), changed = [hr.state !== 'gleich' ? `Puls ${hr.state}` : '', ln.state !== 'gleich' ? `RMSSD ${ln.state}` : ''].filter(Boolean);
  return { code: changed.length ? 'anders' : 'gleich', start: A, recent: B, puls: hr, rmssd: ln,
    text: `Letzte 4 Wochen (${B.length} Tage) gegen deinen Start (${what}, ${span}): Puls ${fmt(hr.from)} → ${fmt(hr.to)}/min, RMSSD ${fmt(Math.exp(ln.from))} → ${fmt(Math.exp(ln.to))} ms. `
      + (changed.length ? `Mehr als deine Schwankung: ${changed.join(' und ')}.` : 'Kein Unterschied, der größer ist als deine Schwankung.'),
    note: changed.length ? 'Das beweist weder Erholung noch Verschlechterung. Auch Medikamente, Infekte, Schlaf und Kondition verschieben diese Werte. Entscheidend sind deine Beschwerden (Reiter „Tagebuch“).' : null };
}
