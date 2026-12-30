// Verlaufsdiagramme: Datums-Ticks, robuste Skala, Lücken, Ausreißer, wenige und viele Punkte
import { describe, it, expect } from 'vitest';
import { timeTicks, robustDomain, trendChart, setChartWidth, hrChart } from '../../docs/charts.js';

const DAY = 86400000;
const day = (y, m, d) => new Date(y, m - 1, d, 12).getTime();
const pts = (vals, start = day(2026, 10, 1)) => vals.map((v, i) => ({ time: start + i * DAY, v, title: String(v) }));

describe('timeTicks', () => {
  it('höchstens maxN Ticks, aufsteigend, im Bereich', () => {
    for (const span of [1, 5, 28, 91, 365, 900]) {
      const t0 = day(2026, 1, 3), t1 = t0 + span * DAY;
      const { ticks } = timeTicks(t0, t1, 5);
      expect(ticks.length).toBeLessThanOrEqual(5);
      expect(ticks.every((t, i) => t >= t0 && t <= t1 && (i === 0 || t > ticks[i - 1]))).toBe(true);
    }
  });
  it('Wochenticks liegen auf Montagen, Monatsticks auf dem Ersten', () => {
    const w = timeTicks(day(2026, 11, 1), day(2026, 12, 15), 7);
    expect(w.ticks.length).toBeGreaterThan(1);
    expect(w.ticks.every((t) => new Date(t).getDay() === 1)).toBe(true);
    const m = timeTicks(day(2026, 1, 10), day(2026, 12, 20), 6);
    expect(m.ticks.every((t) => new Date(t).getDate() === 1)).toBe(true);
  });
  it('Beschriftung deutsch: „2. Nov“, Januar mit Jahr', () => {
    const w = timeTicks(day(2026, 11, 1), day(2026, 11, 20), 4);
    expect(w.fmt(day(2026, 11, 2))).toBe('2. Nov');
    const m = timeTicks(day(2026, 6, 1), day(2027, 5, 1), 6);
    expect(m.fmt(new Date(2027, 0, 1).getTime())).toBe('Jan 27');
  });
});

describe('robustDomain', () => {
  it('ein Ausreißer bestimmt die Skala nicht (ab 8 Werten)', () => {
    const vals = [40, 42, 38, 45, 41, 39, 44, 43, 129];
    const d = robustDomain(vals, { minSpan: 10 });
    expect(d.hi).toBeLessThan(60);
    expect(d.isOut(129)).toBe(true);
    expect(d.isOut(45)).toBe(false);
  });
  it('unter 8 Werten wird nichts ausgeschlossen', () => {
    const d = robustDomain([40, 42, 129], { minSpan: 10 });
    expect(d.isOut(129)).toBe(false);
  });
  it('Mindestspanne bei konstanten Werten, auch logarithmisch', () => {
    const d = robustDomain([50, 50, 50], { minSpan: 10 });
    expect(d.hi - d.lo).toBeGreaterThanOrEqual(10);
    const l = robustDomain([50], { minSpan: 10, log: true });
    expect(Math.exp(l.hi) - Math.exp(l.lo)).toBeGreaterThanOrEqual(9.5);
  });
  it('leere Liste ergibt einen gültigen Bereich', () => {
    const d = robustDomain([]);
    expect(d.hi).toBeGreaterThan(d.lo);
  });
});

describe('trendChart', () => {
  const base = { title: 'RMSSD', unit: 'ms', minSpan: 10 };
  it('1 Punkt: kein Mittel, gültiges SVG mit Textalternative', () => {
    const p = pts([42]);
    const s = trendChart({ ...base, points: p, mean7: [{ time: p[0].time, v: 42 }], t0: p[0].time - DAY, t1: p[0].time + DAY });
    expect(s).toContain('<svg');
    expect(s).toMatch(/aria-label="[^"]*42/);
    expect(s).not.toContain('class="tc-mean"');
    expect(s).not.toMatch(/NaN|Infinity/);
  });
  it('Lücke > 3 Tage unterbricht die Mittel-Linie', () => {
    const p = [...pts([40, 41, 42, 43]), ...pts([44, 45, 46], day(2026, 10, 12))];
    const m = p.map((x) => ({ time: x.time, v: x.v }));
    const s = trendChart({ ...base, points: p, mean7: m, t0: p[0].time - DAY, t1: p[p.length - 1].time + DAY });
    const d = s.match(/class="tc-mean"[^>]*d="([^"]+)"|d="([^"]+)"[^>]*class="tc-mean"/);
    const dd = d[1] || d[2];
    expect((dd.match(/M/g) || []).length).toBe(2);
  });
  it('Einzelwerte sind verbunden, erst mehr als 14 Tage Abstand unterbricht; Linie bleibt in der Grafik', () => {
    const link = (p) => trendChart({ ...base, points: p, t0: p[0].time - DAY, t1: p[p.length - 1].time + DAY }).match(/class="tc-link" d="([^"]+)"/)?.[1];
    expect(link(pts([42]))).toBeUndefined();
    const d = link([...pts([40, 41, 42]), ...pts([44, 45], day(2026, 10, 10)), ...pts([46, 47], day(2026, 11, 10))]);
    expect(d.match(/M/g)).toHaveLength(2);
    expect(d.match(/L/g)).toHaveLength(5);
    const out = link(pts([40, 42, 38, 45, 41, 39, 44, 43, 129]));
    expect(Math.min(...[...out.matchAll(/[ML][\d.-]+ ([\d.-]+)/g)].map((x) => Number(x[1])))).toBeGreaterThanOrEqual(10);
  });
  it('Ausreißer erscheint als Markierung mit Zahl, nicht als Punkt außerhalb', () => {
    const p = pts([40, 42, 38, 45, 41, 39, 44, 43, 129]);
    const s = trendChart({ ...base, points: p, t0: p[0].time - DAY, t1: p[p.length - 1].time + DAY });
    expect(s).toContain('tc-out');
    expect(s).toContain('129');
  });
  it('200 Punkte: kleinere Punkte, keine Tick-Flut, Breite wird eingehalten', () => {
    const vals = Array.from({ length: 200 }, (_, i) => 40 + 8 * Math.sin(i / 9));
    const p = pts(vals);
    const s = trendChart({ ...base, points: p, t0: p[0].time - DAY, t1: p[199].time + DAY, w: 356, log: true });
    expect(s).toContain('viewBox="0 0 356 ');
    expect(s).toContain('dense');
    const ticks = (s.match(/class="tc-tick"/g) || []).length;
    expect(ticks).toBeLessThanOrEqual(Math.floor((356 - 46) / 62) + 1 + 6);
    expect(s).not.toMatch(/NaN|Infinity/);
  });
  it('data-tc enthält die Punkte für das Antippen', () => {
    const p = pts([40, 41]);
    const s = trendChart({ ...base, points: p, t0: p[0].time - DAY, t1: p[1].time + DAY });
    const raw = s.match(/data-tc='([^']+)'/)[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    const j = JSON.parse(raw);
    expect(j.length).toBe(2);
  });
});

describe('Detaildiagramme in echter Breite', () => {
  it('setChartWidth bestimmt die Zeichenbreite', () => {
    setChartWidth(356);
    const s = hrChart({ t: [0, 1, 2], hr: [60, 62, 61] });
    expect(s).toContain('viewBox="0 0 356 ');
    setChartWidth(560);
  });
});
