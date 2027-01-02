// Atemübung: Folgt der Puls dem Takt? Nur erfundene Pulsfolgen; wahre Atmung, Pulswelle, langsame Eigenwelle (0,095 Hz) und Rauschen sind bekannt.
import { describe, it, expect } from 'vitest';
import { pacedFollow, pacedVerdict } from '../../docs/paced.js';
import { breathResultHtml, verdictWords, usualText } from '../../docs/breathresult.js';
import { hubSummary } from '../../docs/live.js';
import { seeded } from '../../docs/resonance.js';

function session({ rate = 6, amp = 5, mayer = 1.2, noise = 1, offAfter = 1e9, min = 10, hr = 64, drop = 0, seed = 1 } = {}) {
  const rnd = seeded(`s${seed}`), g = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd()), rr = [];
  let t = 0, ph = 0, mph = 6 * rnd(), last = 0;
  while (t < 60 + min * 60) {
    const on = t >= 60, r = !on || t - 60 > offAfter ? 13 : rate;
    ph += 2 * Math.PI * r / 60 * last; mph += 2 * Math.PI * 0.095 * last + 0.15 * g();
    const x = 60000 / (hr + (r > 9 ? 0.4 : 1) * amp * Math.sin(ph - 0.6) + mayer * Math.sin(mph) + noise * g());
    rr.push(rnd() < drop ? 2 * x : x); last = x / 1000; t += last;
  }
  return rr;
}
const run = (o, x = {}) => { const f = pacedFollow(session(o), 60, 10); return { f, v: pacedVerdict(f, { cycleS: 10, ...x }) }; };
const kinds = (o, x) => Array.from({ length: 20 }, (_, i) => run({ ...o, seed: i }, x).v.kind);

describe('Atemzüge im Takt', () => {
  it('im Takt geatmet: gut, auch flacher und bei 20 Minuten', () => {
    expect(new Set(kinds({}))).toEqual(new Set(['good']));
    expect(new Set(kinds({ min: 20 }))).toEqual(new Set(['good']));
    expect(run({}).f.cycles.length).toBe(60);
    expect(kinds({ amp: 3 }).filter((k) => k === 'good').length).toBeGreaterThanOrEqual(18);
  });
  it('anderes Tempo fällt auf, obwohl der Puls-Hub gleich bleibt', () => {
    for (const rate of [6.5, 7, 8]) for (const k of kinds({ rate })) expect(['low', 'mixed']).toContain(k);
    const hub = (o) => hubSummary(session(o), 60, 10).during;
    expect(Math.abs(hub({ rate: 8 }) - hub({}))).toBeLessThan(1.5);
    expect(run({ rate: 7 }, { breath: 7 }).v.kind).toBe('fast');
    expect(run({ rate: 7 }, { breath: 12 }).v.kind).toBe('low'); // das Doppelte kann ein Rechenfehler sein
  });
  it('frei geatmet ist nie „gut“, auch nicht mit starker langsamer Eigenwelle', () => {
    for (const mayer of [1.2, 4]) expect(kinds({ rate: 13, mayer })).not.toContain('good');
  });
  it('Anfang im Takt, Rest nicht: nennt die guten Minuten', () => {
    const V = Array.from({ length: 20 }, (_, i) => run({ offAfter: 360, seed: i }).v), part = V.filter((v) => v.kind === 'part');
    expect(V.some((v) => v.kind === 'good')).toBe(false);
    expect(part.length).toBeGreaterThanOrEqual(15);
    for (const v of part) expect(Math.abs(v.minutes - 6)).toBeLessThanOrEqual(1);
  });
  it('schwingt der Puls kaum, gibt es kein Urteil über den Takt', () => {
    for (const k of kinds({ amp: 0.8, mayer: 0.5 })) expect(['weak', 'good']).toContain(k);
    expect(kinds({ amp: 0.8, mayer: 0.5 })).toContain('weak');
  });
  it('nicht auswertbar: zu kurz, Verbindung, Extraschläge, gestörtes Signal', () => {
    expect(run({ min: 1.5 }).v).toEqual({ kind: 'bad', why: 'short' });
    expect(run({}, { disconnects: 1 }).v.why).toBe('link');
    expect(run({}, { extra: 0.06 }).v.why).toBe('extra');
    expect(run({ drop: 0.3 }).v.why).toBe('signal');
  });
  it('Puls vorher und während, gemessene Welle steigt beim Einatmen', () => {
    const { f } = run({});
    expect(f.hr_before).toBeGreaterThan(62); expect(f.hr_before).toBeLessThan(66);
    expect(f.hr_during).toBeGreaterThan(62); expect(f.hr_during).toBeLessThan(66);
    expect(f.shape[5]).toBeGreaterThan(f.shape[0]);
    expect(pacedFollow([], 60, 10)).toMatchObject({ cycles: [], n: 0, hr_before: null, hr_during: null });
  });
});

describe('Ergebnisseite der Atemübung', () => {
  const page = (o, x, past = []) => { const { f, v } = run(o, x); return breathResultHtml({ a: { paced: { follow: f, verdict: v }, hub: { during: 11, inhale_s: 4, exhale_s: 6 }, td: { puls: 64, rmssd: 43 }, row: { atmung_min: 6.1, kohaerenz: 0.9, extraschlaege: 0 } }, info: 'x', past, warn: ['<b>'], details: '', share: '' }); };
  it('gut: Punkte, Tipp, üblicher Bereich erst ab 5 Übungen; Texte maskiert; keine style-Attribute', () => {
    const h = page({}, {}, [9, 10, 11, 12, 13]);
    expect(h).toContain('Gut im Takt'); expect(h.match(/<circle/g)).toHaveLength(60);
    expect(h).toContain('Bei dir sonst meist 9 bis 13.'); expect(h).toContain('&lt;b&gt;'); expect(h).not.toMatch(/style=|NaN|undefined/);
    expect(usualText([9, 10, 11, 12])).toBe('');
  });
  it('nicht auswertbar: weder Punkte noch Puls noch Hub, und im falschen Tempo kein „schwingt mit“', () => {
    const h = page({}, { disconnects: 1 });
    expect(h).toContain('Diesmal nicht auswertbar'); expect(h).not.toMatch(/<circle|br-pulse|br-hub/);
    expect(page({ rate: 8 })).not.toContain('br-hub');
  });
  it('Tipp nennt nur eine kürzere, wählbare Dauer', () => {
    const f = { hit: 40, n: 60 };
    expect(verdictWords(f, { kind: 'part', minutes: 6 }, { minutes: 10 }).tip).toMatch(/^Probier 5 Minuten\./);
    expect(verdictWords(f, { kind: 'part', minutes: 12 }, { minutes: 20 }).tip).toMatch(/^Probier 10 Minuten\./);
    expect(verdictWords(f, { kind: 'part', minutes: 3 }, { minutes: 5 }).tip).toBe('Bequem atmen, nicht extra tief.');
  });
});
