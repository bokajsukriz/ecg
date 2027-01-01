// Puls am Handy gegen Puls ohne Handy, aus Bildschirmzeit und Garmins Pulsreihe, und der Vergleich im Sitzen mit Brustgurt. Nur Rechnung, Darstellung in screenview.js und dayview.js.
// Beschreibt einen Zusammenhang, keine Ursache: Ob jemand sitzt oder steht, kennt die App nicht. Annahmen zu Abständen und Fristen sind nicht an echten Messreihen belegt.
import { LiveFilter } from './live.js';
const MIN = 60000;

/** Handyphase: ab MIN_PHASE, Unterbrechungen unter GAP trennen nicht. Vergleich: höchstens NEAR davor oder danach, mindestens REF_N Pulswerte (Garmin: einer je 2 min) */
export const MIN_PHASE = 10 * MIN, GAP = 5 * MIN, NEAR = 90 * MIN, REF_N = 10, ON_N = 3;
/** So lange danach zählt nichts: nach dem Handy, nach einer Aktivität, nach Headspace und Ähnlichem (ab CALM_LONG), nach dem Aufwachen; LAG: der Puls braucht etwas, bis er sich ändert */
export const CARRY = 5 * MIN, AFTER_ACT = 30 * MIN, AFTER_CALM = 15 * MIN, CALM_LONG = 3 * MIN, AFTER_WAKE = 30 * MIN, LAG = 2 * MIN;
/** Tage, ab denen verglichen wird */
export const MIN_DAYS = 7;

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const median = (a) => { const s = [...a].sort((x, y) => x - y), n = s.length; return (s[(n - 1) >> 1] + s[n >> 1]) / 2; };
/** Zeitlich geordnete Abschnitte [von, bis] zusammenfassen, wenn weniger als gap dazwischen liegt */
export function join(list, gap = GAP) { const out = []; for (const [a, b] of list) { const l = out.at(-1); if (l && a - l[1] < gap) l[1] = Math.max(l[1], b); else out.push([a, b]); } return out; }
/** Gespeicherter Tag der Bildschirmzeit → { on, calm }: Abschnitte [von, bis] mit gezählten und mit ausgenommenen Apps, Sekunden ab Mitternacht */
export function splitDay(day, out = () => false) {
  const on = [], calm = [];
  for (const [x, len, p] of day?.seg || []) (out(p) ? calm : on).push([x, x + len]);
  return { on: join(on, 60), calm: join(calm, 60) };
}
/**
 * Ein Tag: { pulse: [[ms, Puls], …], on, calm, acts: [[von, bis], …] in ms, from, to (wach, höchstens bis zum letzten Abruf) }
 * → { n (Phasen), on, ref (Puls), diff } oder null. Median je Phase, lange Phasen zählen mehr.
 */
export function dayDiff({ pulse, on, calm, acts, from, to }) {
  const inside = (l, t, after) => l.some(([a, b]) => t >= a && t < b + after), ph = join(on), rest = calm.filter(([a, b]) => b - a >= CALM_LONG), list = [];
  const ok = pulse.filter((p) => p?.[1] >= 25 && p[1] <= 240 && p[0] >= from + AFTER_WAKE && p[0] < to && !inside(acts, p[0], AFTER_ACT) && !inside(rest, p[0], AFTER_CALM) && !inside(calm, p[0], 0));
  const free = ok.filter(([t]) => !inside(ph, t, CARRY));
  for (const [a, b] of ph) {
    if (b - a < MIN_PHASE) continue;
    const x = ok.filter(([t]) => t >= a + LAG && t < b), y = free.filter(([t]) => t >= a - NEAR && t < b + NEAR);
    if (x.length >= ON_N && y.length >= REF_N) list.push({ on: median(x.map((p) => p[1])), ref: median(y.map((p) => p[1])), w: x.length });
  }
  if (!list.length) return null;
  const w = list.reduce((s, x) => s + x.w, 0), avg = (k) => list.reduce((s, x) => s + x[k] * x.w, 0) / w;
  return { n: list.length, on: avg('on'), ref: avg('ref'), diff: avg('on') - avg('ref') };
}
const T95 = [NaN, 12.71, 4.3, 3.18, 2.78, 2.57, 2.45, 2.36, 2.31, 2.26, 2.23, 2.2, 2.18, 2.16, 2.14, 2.13, 2.12, 2.11, 2.1, 2.09, 2.09, 2.08, 2.07, 2.07, 2.06, 2.06, 2.06, 2.05, 2.05, 2.05];
/** Mittel mit 95-%-Bereich; lo und hi erst ab zwei Werten. sure: der Bereich schließt 0 aus */
export function spread(x) {
  const n = x.length, m = n ? mean(x) : null; if (n < 2) return { n, m, lo: null, hi: null, sure: false };
  const h = (T95[n - 1] ?? 2.04) * Math.sqrt(x.reduce((s, v) => s + (v - m) ** 2, 0) / (n - 1) / n);
  return { n, m, lo: m - h, hi: m + h, sure: m - h > 0 || m + h < 0 };
}
/** Alle Tage zusammen; die Einheit ist der Tag, nicht die Phase, sonst täuschte ein einzelner Tag mit vielen Phasen Sicherheit vor. days: [{ date, …dayDiff }] */
export function phonePulse(days) {
  return { days, ...spread(days.map((d) => d.diff)), phases: days.reduce((s, d) => s + d.n, 0), on: days.length ? mean(days.map((d) => d.on)) : null, ref: days.length ? mean(days.map((d) => d.ref)) : null };
}

// ---------------------------------------------------------------- Vergleich im Sitzen: gleicher Platz, mit und ohne Handy, Reihenfolge abwechselnd
/** Sekunden: erst ankommen (lead), dann je Teil step, davon zählt alles nach skip. PAIRS: ab so vielen Vergleichen gibt es ein Urteil */
export const SIT = { lead: 60, step: 600, skip: 120, maxReplaced: 0.05, used: 0.6, away: 0.1 }, PAIRS = 6;
export const SIT_TEXT = { handy: 'Handy normal benutzen, sitzen bleiben', ohne: 'Handy weglegen, sitzen bleiben' };
/** Womit beginnt der nächste Vergleich? Abwechselnd nach der Zahl der gültigen, damit Ankommen und Müdigkeit beide Teile gleich treffen */
export const sitOrder = (list) => (list.filter((x) => x.ok && x.first === 'handy').length > list.filter((x) => x.ok && x.first === 'ohne').length ? ['ohne', 'handy'] : ['handy', 'ohne']);
/**
 * Puls und RMSSD je Teil. rrMs: Abstände, steps: [{ key, start_s, end_s }] auf der RR-Achse. RMSSD nur aus aufeinanderfolgenden, nicht ersetzten Schlägen.
 * → { first, handy, ohne: { puls, rmssd }, valid, why }
 */
export function sitResult(rrMs, { steps = [] }, { reason = 'completed', disconnects = 0 } = {}) {
  const f = new LiveFilter(), beats = []; for (const rr of rrMs) beats.push(...f.push(rr)); beats.push(...f.flush());
  const part = (s) => {
    const a = s.start_s + SIT.skip, all = beats.filter((b) => b.t > a && b.t <= s.end_s), ok = all.filter((b) => !b.replaced), covered = all.reduce((x, b) => x + b.raw / 1000, 0) / (s.end_s - a);
    if (!(s.end_s - a >= 300) || covered < 0.9 || 1 - ok.length / all.length > SIT.maxReplaced) return null;
    let q = 0, n = 0; for (let i = 1; i < all.length; i++) if (!all[i].replaced && !all[i - 1].replaced) { q += (all[i].raw - all[i - 1].raw) ** 2; n++; }
    return { puls: 60000 / mean(ok.map((b) => b.raw)), rmssd: n ? Math.sqrt(q / n) : null };
  };
  const by = Object.fromEntries(steps.filter((s) => s.end_s != null).map((s) => [s.key, part(s)])), { handy = null, ohne = null } = by;
  const why = reason !== 'completed' || steps.length < 2 ? 'vorzeitig beendet' : disconnects > 0 ? 'die Verbindung zum Gurt war unterbrochen' : !handy || !ohne ? 'das Signal war gestört oder der Puls zu unregelmäßig' : null;
  return { first: steps[0]?.key ?? null, handy, ohne, valid: !why, why };
}
/** Wurde das Handy wie gedacht benutzt? on: Abschnitte [von, bis] in ms aus der Bildschirmzeit, t0: Beginn der Aufnahme. null: passt */
export function sitUse(steps, t0, on) {
  const share = (s) => { const a = t0 + s.start_s * 1000, b = t0 + s.end_s * 1000; return on.reduce((x, [p, q]) => x + Math.max(0, Math.min(q, b) - Math.max(p, a)), 0) / (b - a); };
  const h = steps.find((s) => s.key === 'handy'), o = steps.find((s) => s.key === 'ohne');
  return h && share(h) < SIT.used ? 'das Handy war im Handyteil kaum in Gebrauch' : o && share(o) > SIT.away ? 'das Handy war auch im anderen Teil in Gebrauch' : null;
}
/** Alle Vergleiche: list = [{ ok, r: sitResult }]. Puls als Unterschied in Schlägen, RMSSD als Verhältnis (Logarithmus) */
export function sitSummary(list) {
  const r = list.filter((x) => x.ok).map((x) => x.r), hrv = r.filter((x) => x.handy.rmssd > 0 && x.ohne.rmssd > 0), l = spread(hrv.map((x) => Math.log(x.handy.rmssd / x.ohne.rmssd)));
  const pct = (v) => (v === null ? null : (Math.exp(v) - 1) * 100), avg = (a, k, j) => (a.length ? mean(a.map((x) => x[k][j])) : null);
  return { n: r.length, puls: { ...spread(r.map((x) => x.handy.puls - x.ohne.puls)), handy: avg(r, 'handy', 'puls'), ohne: avg(r, 'ohne', 'puls') }, rmssd: { ...l, m: pct(l.m), lo: pct(l.lo), hi: pct(l.hi), handy: avg(hrv, 'handy', 'rmssd'), ohne: avg(hrv, 'ohne', 'rmssd') }, ready: r.length >= PAIRS };
}
