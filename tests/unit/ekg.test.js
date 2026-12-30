// EKG-Aufnahme: Rhythmusanalyse aus dem rohen EKG, Sätze, Live-Rechnung und Verlauf. Nur synthetische Signale.
import { describe, it, expect } from 'vitest';
import { ecgRhythm } from '../../docs/analysis/ecgrhythm.js';
import { analyseRecording } from '../../docs/analysis/auswertung.js';
import { findings, SYMPTOM } from '../../docs/analysis/ekg.js';
import { LiveRhythm } from '../../docs/ekglive.js';
import { resultHtml, listItem, historyTabHtml } from '../../docs/views.js';
import { buildEkgReport } from '../../docs/ekgresult.js';
import { ekgSignal, EKG_VERSION } from '../../docs/analysis/ekg.js';
import { buildRows, restRows, refUsable, shortMarkdown, modeLabel } from '../../docs/history.js';
import { extraBeats } from '../../docs/extrabeats.js';

const FS = 130;
const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const g = (t, m, s, a) => a * Math.exp(-((t - m) ** 2) / (2 * s * s));
const SHAPE = {
  N: (t) => g(t, -0.16, 0.02, 90) + g(t, 0, 0.011, 1500) + g(t, 0.035, 0.012, -400) + g(t, 0.24, 0.035, 220),
  V: (t) => g(t, 0, 0.028, 1200) + g(t, 0.07, 0.03, -900) + g(t, 0.28, 0.05, 420),
};
SHAPE.S = SHAPE.N; SHAPE.P = (t) => g(t, 0, 0.024, 900) + g(t, 0.06, 0.02, -700);
/** steps: [[Abstand s, Form], …] → EKG in µV. opt: noise [[von, bis]], cut [[von, bis]] fehlende Daten, sign, tall (T-Wellen-Faktor) */
function ecg(steps, { noise = [], cut = [], flat = [], sign = 1, tall = 0, seed = 3 } = {}) {
  const r = rng(seed), at = []; let t = 0.6; at.push([t, 'N']); for (const [d, k] of steps) { t += d; at.push([t, k]); }
  const n = Math.floor((t + 1) * FS), x = new Float64Array(n);
  for (const [b, k] of at) for (let i = Math.max(0, Math.floor((b - 0.4) * FS)); i < Math.min(n, (b + 0.6) * FS); i++) x[i] += sign * (SHAPE[k](i / FS - b) + (tall ? g(i / FS - b, 0.26, 0.04, tall) : 0));
  const uV = [], ts = [];
  for (let i = 0; i < n; i++) {
    const s = i / FS, on = (l) => l.some(([a, z]) => s >= a && s < z); if (on(cut)) continue;
    uV.push(on(flat) ? 0 : x[i] + 25 * (r() - 0.5) + 60 * Math.sin(s * 1.5) + (on(noise) ? 2500 * (r() - 0.5) : 0)); ts.push(s);
  }
  return { ecg_uV: Float64Array.from(uV), time_s: Float64Array.from(ts), beats: at };
}
const reg = (n, rr = 0.85, k = 'N') => Array.from({ length: n }, (_, i) => [rr * (1 + 0.02 * Math.sin(i / 2.7)), k]);
const run = (steps, o = {}, a = {}) => ecgRhythm(ecg(steps, o), FS, FS, a);
const types = (R) => R.events.map((e) => e.type), of = (R, t) => R.events.filter((e) => e.type === t);
const serious = ['serie', 'pause', 'auslasser', 'unregelmaessig', 'bigeminus', 'trigeminus', 'paar', 'schnell', 'langsam', 'form'];
const big = (n) => Array.from({ length: n }, () => [[0.52, 'V'], [1.18, 'N']]).flat();

describe('Muster im EKG', () => {
  it('gleichmäßiger Rhythmus: nichts gemeldet', () => { const R = run(reg(200)); expect(R.events).toEqual([]); expect(R.beats.length).toBe(201); });
  it('Atemschwankung und langsam steigender Puls sind keine Extraschläge', () => {
    expect(run(Array.from({ length: 200 }, (_, i) => [0.9 + 0.13 * Math.sin(i / 1.6), 'N'])).events.filter((e) => serious.includes(e.type) || e.type === 'extra')).toEqual([]);
    expect(run(Array.from({ length: 220 }, (_, i) => [0.95 - 0.0015 * i, 'N'])).events.filter((e) => e.type === 'extra')).toEqual([]);
  });
  it('einzelne frühe Schläge: normal geformt oder breiter', () => {
    const s = run([...reg(40), [0.55, 'S'], [1.0, 'N'], ...reg(40)]), v = run([...reg(40), [0.5, 'V'], [1.2, 'N'], ...reg(40)]);
    expect(of(s, 'extra').map((e) => e.wide)).toEqual([false]); expect(of(v, 'extra').map((e) => e.wide)).toEqual([true]);
  });
  it('sehr früher Schlag kurz nach der T-Welle wird gefunden', () => expect(run([...reg(40), [0.34, 'V'], [1.3, 'N'], ...reg(40)]).beats.filter((b) => b.c === 'V')).toHaveLength(1));
  it('Bigeminus und Trigeminus', () => {
    const b = run([...reg(40), ...big(12), ...reg(40)]); expect(of(b, 'bigeminus')).toHaveLength(1); expect(b.beats.filter((x) => x.c === 'V')).toHaveLength(12);
    const t = run([...reg(40), ...Array.from({ length: 10 }, () => [[0.85, 'N'], [0.52, 'V'], [1.18, 'N']]).flat(), ...reg(40)]); expect(of(t, 'trigeminus')).toHaveLength(1);
  });
  it('durchgehender Bigeminus: der schmale Schlag bleibt der normale', () => { const R = run(big(70)); expect(of(R, 'bigeminus').length).toBeGreaterThan(0); expect(R.beats.filter((b) => b.c === 'V').length).toBeGreaterThan(60); });
  it('Paar und Serie', () => {
    const p = run([...reg(40), [0.5, 'V'], [0.5, 'V'], [1.2, 'N'], ...reg(40)]); expect(of(p, 'paar')).toHaveLength(1);
    const s = run([...reg(40), ...Array(5).fill([0.42, 'V']), [1.2, 'N'], ...reg(40)]); expect(of(s, 'serie')).toHaveLength(1); expect(of(s, 'serie')[0]).toMatchObject({ n: 5, wide: true });
  });
  it('Pause mit sichtbarer Nulllinie', () => { const R = run([...reg(40), [3.4, 'N'], ...reg(40)]); expect(of(R, 'pause')).toHaveLength(1); expect(of(R, 'pause')[0].s).toBeCloseTo(3.4, 1); });
  it('ungeordnete Folge', () => { const r = rng(9); expect(of(run(Array.from({ length: 220 }, () => [0.5 + 0.7 * r(), 'N'])), 'unregelmaessig').length).toBeGreaterThan(0); });
  it('viele frühe Schläge auf ruhigem Grundtakt bleiben Extraschläge, statt „unregelmäßig“ zu heißen', () => {
    const r = rng(5), steps = [...reg(20)]; let n = 0;
    while (steps.length < 260) { steps.push([0.55, 'S'], [1.05, 'N'], ...reg(1 + Math.floor(5 * r()))); n++; }
    const R = run(steps); expect(of(R, 'unregelmaessig')).toEqual([]); expect(R.beats.filter((b) => b.c === 'S').length).toBeGreaterThan(0.9 * n);
  });
  it('gleiches EKG, gleiches Ergebnis, auch umgekehrt gepolt und anders verstärkt', () => {
    const e = ecg([...reg(40), [0.5, 'V'], [1.2, 'N'], ...reg(30), [0.55, 'S'], [1, 'N'], ...reg(30)]), cls = (k) => ecgRhythm({ ...e, ecg_uV: e.ecg_uV.map((v) => k * v) }, FS, FS).beats.map((b) => b.c).join('');
    expect(cls(1)).toMatch(/^N+VN+SN+$/); expect(cls(1)).toBe(cls(1)); expect(cls(-1)).toBe(cls(1)); expect(cls(0.6)).toBe(cls(1));
  });
  it('einzelner pünktlicher Schlag mit Bewegung darüber zählt nicht, der frühe mit Pause danach und zwei gleiche schon', () => {
    const wide = (R) => R.beats.filter((b) => b.c === 'V').length;
    expect(wide(run([...reg(40), [0.85, 'V'], [0.85, 'N'], ...reg(40)]))).toBe(0);
    expect(wide(run([...reg(40), [0.5, 'V'], [1.2, 'N'], ...reg(40)]))).toBe(1);
    expect(wide(run([...reg(40), [0.85, 'V'], ...reg(20), [0.85, 'V'], ...reg(40)]))).toBe(2);
  });
  it('sehr früher Schlag bei schnellem Puls bleibt erhalten, wenn danach ein Schlag fehlt', () => {
    const R = run([...reg(40, 0.5), [0.3, 'P'], [0.7, 'N'], ...reg(40, 0.5)]); expect(R.beats.filter((b) => b.c === 'V')).toHaveLength(1); expect(of(R, 'auslasser')).toEqual([]);
    expect(run([...reg(40, 0.5), [0.3, 'P'], [0.2, 'N'], ...reg(40, 0.5)]).beats.filter((b) => b.c === 'V')).toEqual([]); // Bewegung zwischen zwei pünktlichen Schlägen
  });
  it('langsame Folge breiter Schläge ist eine Serie', () => {
    const R = run([...reg(40), ...Array(6).fill([0.8, 'V']), [1, 'N'], ...reg(40)]); expect(of(R, 'serie')).toHaveLength(1); expect(of(R, 'serie')[0]).toMatchObject({ n: 6, wide: true });
  });
  it('nach unten zeigende Zacken und hohe T-Wellen zählen nicht doppelt', () => {
    expect(run(reg(100), { sign: -1 }).beats).toHaveLength(101); expect(run(reg(100), { tall: 700 }).beats).toHaveLength(101);
  });
});

describe('Störungen sind kein Rhythmus', () => {
  const bad = (R) => types(R).filter((t) => serious.includes(t));
  it('fehlende Daten: keine Pause', () => { const R = run(reg(120), { cut: [[40, 44], [60, 63.1]] }); expect(bad(R)).toEqual([]); expect(R.mask.filter((m) => m.why === 'luecke')).toHaveLength(2); });
  it('starke Störung: maskiert', () => { const R = run(reg(140), { noise: [[40, 50]] }); expect(bad(R)).toEqual([]); expect(R.mask.some((m) => m.a < 45 && m.b > 45)).toBe(true); });
  it('Bewegung laut Sensor hilft nur bei der Beurteilung, sauberes EKG bleibt auswertbar', () => { const R = run(reg(140), {}, { moving: new Set(Array.from({ length: 15 }, (_, k) => 40 + k)) }); expect(bad(R)).toEqual([]); });
  it('abgefallene Elektrode (Nulllinie ohne Rauschen) ist keine Pause', () => expect(of(run(reg(120), { flat: [[40, 48]] }), 'pause')).toEqual([]));
  it('nur Rauschen: kein Ergebnis oder nichts Auffälliges', () => { const R = run(reg(60), { noise: [[0, 60]] }); if (R) expect(bad(R)).toEqual([]); });
});

describe('Live wie nach der Messung', () => {
  const live = (e) => { const L = new LiveRhythm(), out = { beats: [], spots: [], fast: false, first: null }; let i = 0;
    while (i < e.ecg_uV.length) { const seq = Math.round(e.time_s[i] * FS), s = []; while (i < e.ecg_uV.length && s.length < 73 && Math.round(e.time_s[i] * FS) === seq + s.length) s.push(e.ecg_uV[i++]);
      const r = L.push(seq, s); if (r) { out.first ??= seq / FS; out.beats.push(...r.beats); out.spots.push(...r.spots); out.fast ||= r.veryFast; out.hr = r.hr ?? out.hr; } } return out; };
  it('jeder Schlag genau einmal und fast immer gleich eingeordnet', () => {
    const e = ecg([...reg(60), ...big(8), ...reg(30), [0.55, 'S'], [1, 'N'], ...reg(30)]), L = live(e), R = ecgRhythm(e, FS, FS);
    for (let k = 1; k < L.beats.length; k++) expect(L.beats[k][0]).toBeGreaterThan(L.beats[k - 1][0]);
    const full = new Map(R.beats.map((b) => [b.p, b.c])), hit = L.beats.filter(([p, c]) => [-2, -1, 0, 1, 2].some((d) => full.get(p + d) === c));
    expect(L.beats.length).toBeGreaterThan(R.beats.length - 5); expect(hit.length / L.beats.length).toBeGreaterThan(0.97);
    expect(L.spots.filter((s) => s.wide).length).toBeGreaterThanOrEqual(7); expect(L.spots[0].snip.v.length).toBeGreaterThan(400);
  });
  it('Ansicht mitten in der Messung: letzte Sekunden sofort, schon Gemeldetes nicht noch einmal; in Bewegung nur bei sauberem EKG', () => {
    const e = ecg([...reg(12), ...big(4), ...reg(10)]), v = Array.from(e.ecg_uV), packets = []; for (let i = 0; i < v.length; i += 73) packets.push([5000 + i, v.slice(i, i + 73)]);
    const open = (o, opts = { quiet: true }) => new LiveRhythm(opts).fill({ packets, ...o });
    const a = open({}); expect(a.beats.length).toBeGreaterThan(15); expect(a.spots.length).toBeGreaterThanOrEqual(3);
    const last = a.beats.at(-1)[0]; expect(open({ after: last }).beats).toEqual([]); expect(open({ after: last }).spots).toEqual([]);
    // bewegt, aber sauberes EKG: breite Schläge bleiben markiert und tragen das Kennzeichen
    const all = Array.from({ length: 80 }, (_, k) => 30 + k), m = open({ moved: all });
    expect(a.spots.every((s) => !s.move)).toBe(true); expect(m.moved).toBe(true); expect(m.spots.length).toBeGreaterThanOrEqual(3); expect(m.spots.every((s) => s.move && s.wide)).toBe(true);
    // Störung nahe an der Stelle: in Bewegung nicht beurteilt, sonst schon
    const p = (a.spots[0].p - 5000) / FS, bad = packets.map(([q, s]) => [q, s.map((x, i) => { const t = (q - 5000 + i) / FS; return x + (t > p - 2 && t < p - 0.4 ? 300 * Math.sin(2 * Math.PI * 9 * t) : 0); })]);
    const L = open({ packets: bad, moved: all }), near = (r) => r.spots.some((s) => Math.abs(s.p - a.spots[0].p) < 5); expect(near(m)).toBe(true); expect(near(L)).toBe(false);
    expect(open({ packets: [] })).toBeNull();
  });
  it('Datenlücke: keine Pause; sehr schneller Puls erst nach 30 s', () => {
    expect(live(ecg(reg(80), { cut: [[30, 34]] })).spots.filter((s) => s.type === 'pause')).toEqual([]);
    expect(live(ecg(reg(60, 0.36))).fast).toBe(false); expect(live(ecg(reg(170, 0.36))).fast).toBe(true); expect(live(ecg(reg(100, 0.6))).fast).toBe(false);
  });
});

const rec = (steps, o = {}, meta = {}, marks = []) => { const e = ecg(steps, o); return {
  meta: { app: 'EKG-Logger', synthetic: true, study_id: 'synth-ekg', study_datetime: '2027-03-01T10:00:00Z', actual_duration_seconds: Math.round(e.time_s.at(-1)), ecg_sampling_rate_hz: FS, protocol: 'ekg', mode: 'ekg', posture: 'liegend', ...meta },
  rr: { t_ms: new Float64Array(0), rr_ms: new Float64Array(0), contact_supported: new Float64Array(0), contact_detected: new Float64Array(0) }, ecg: e,
  markers: { header: ['t_ms', 'ecg_sample', 'ecg_time_s', 'label', 'uncertain'], rows: marks.map((s) => [String(1000 * s), String(Math.round(s * FS)), String(s), SYMPTOM, '0']) } }; };
const an = (...a) => ({ id: 'x1', ...analyseRecording(rec(...a), { timeZone: 'Europe/Berlin' }) });
const META = { id: 'x1', started: '2027-03-01T10:00:00Z', protocol: 'ekg', mode: 'ekg', status: 'completed', duration: 120 };

describe('Auswertung und Anzeige', () => {
  const a = an([...reg(50), [0.5, 'V'], [1.2, 'N'], ...reg(60), [3.4, 'N'], ...reg(30)], {}, {}, [44, 80]);
  it('auch ohne RR-Werte des Gurts; HRV bleibt leer', () => {
    expect(a).toMatchObject({ kind: 'ekg', row: { modus: 'ekg', protokoll: 'ekg', extraschlaege: 1, extraschlaege_kammer: 1, pausen: 1, ekg_gespuert: 2, rmssd: null, ln_rmssd: null, stressindex: null } });
    expect(a.row.puls).toBeGreaterThan(60); expect(JSON.stringify(a)).not.toMatch(/NaN|Infinity/);
  });
  it('trägt den Stand der EKG-Rechnung', () => expect(a.ekg_version).toBe(EKG_VERSION));
  it('gespürte Momente: was war im EKG davor', () => { expect(a.ekg.felt[0].with).toEqual(['früher Schlag, breiter']); expect(a.ekg.felt[1].with).toEqual([]); });
  it('Ergebnis, Bericht und Liste: Hinweis auf 112, keine Diagnose, keine Krankheitsnamen, kein Inline-Stil', () => {
    const rows = buildRows([META], [a], []), html = resultHtml({ a, meta: META, rows }), rep = buildEkgReport(a, META, ekgSignal(rec([...reg(50), [0.5, 'V'], [1.2, 'N'], ...reg(60), [3.4, 'N'], ...reg(30)])));
    for (const h of [html, rep]) { expect(h).toContain('112'); expect(h).toMatch(/[Kk]eine Diagnose/); expect(h).not.toMatch(/undefined|NaN|\[object/); expect(h).not.toMatch(/Vorhofflimmern|Tachykardie|AV-Block|Arrhythmie/); }
    expect(html).not.toMatch(/ style=/); expect(rep).toMatch(/<svg class="eg" viewBox="0 0 250 (\d+)" width="250mm" height="\1mm"/);
    expect(listItem(rows[0], META)).toContain('2-mal gespürt'); expect(historyTabHtml('ekg', rows).body).toContain('data-id="x1"'); expect(modeLabel(rows[0])).toBe('EKG');
  });
  it('zählt nie als Ruhemessung, aber bei den Extraschlägen', () => {
    const rows = buildRows([META], [a], []); expect(restRows(rows)).toEqual([]); expect(refUsable(rows[0])).toBe(false);
    const md = shortMarkdown(rows, 14, Date.parse('2027-03-02')); expect(md).toContain('(0 Einträge'); expect(md).toContain('EKG-Aufnahmen (1;');
    const x = extraBeats(rows, [a], { range: '', today: '2027-03-02' }); expect(x.n).toBe(1); expect(x.modes.map((m) => m.mode)).toEqual(['ekg']);
  });
  it('kurze Aufnahme und viele Störungen werden benannt', () => {
    const k = an(reg(60)); expect(k.msgs.join(' ')).toContain('zu kurz'); expect(k.ekg.findings).toEqual([]);
    const s = an(reg(140), { noise: [[20, 70]] }); expect(s.row.qualitaet_unsicher).toBe(1); expect(s.msgs[0]).toContain('auswertbar'); expect(resultHtml({ a: s, meta: META, rows: [] })).toContain('Zu viele Störungen');
  });
  it('Reihenfolge und Dringlichkeit der Sätze', () => {
    const f = findings([{ type: 'extra', t0: 1, t1: 1 }, { type: 'serie', wide: true, n: 6, s: 2, rate: 170, t0: 5, t1: 7 }, { type: 'pause', s: 2.4, t0: 9, t1: 11 }], { nBeats: 300, extra: 1, wide: 1, usable: 99 });
    expect(f.map((x) => [x.key, x.level])).toEqual([['serie-breit', 'zeigen'], ['pause', 'info'], ['extra', 'info']]);
    expect(findings([], { nBeats: 200, extra: 20, wide: 0, usable: 99 })[0]).toMatchObject({ key: 'extra', level: 'zeigen' });
  });
});
