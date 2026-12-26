// Korrekturen aus echten Messungen (Auswertung 3.6.0), nur mit synthetischen Aufnahmen.
import { describe, it, expect } from 'vitest';
import { parseRecordingFiles } from '../../docs/analysis/parse.js';
import { analyseRecording } from '../../docs/analysis/auswertung.js';
import { GAP_RR_MS, gapMask, quality } from '../../docs/analysis/hrv.js';
import { ratio3015Info, R3015_TXT } from '../../docs/analysis/stehtest.js';

const HEAD = 'index,t_ms,rr_raw,rr_ms,hr_bpm,flags,contact_supported,contact_detected,arrival_ms';
/** RR-Liste (ms) → Dateien einer Aufnahme (rr_raw.csv ohne Ankunftszeit-Sprünge, Ankunft = Gurtzeit) */
export function filesFor(rrList, meta, markers = null) {
  const lines = [HEAD]; let t = 0;
  rrList.forEach((rr, i) => { t += rr; lines.push(`${i},${t.toFixed(0)},${Math.round(rr * 1.024)},${rr.toFixed(2)},${Math.round(60000 / rr)},0x16,1,1,${t.toFixed(1)}`); });
  const f = { 'study_meta.json': JSON.stringify({ app: 'EKG-Logger', synthetic: true, study_datetime: '2027-03-01T07:00:00Z', actual_duration_seconds: Math.round(t / 1000), ...meta }), 'rr_raw.csv': lines.join('\n') };
  if (markers) f['markers.csv'] = ['t_ms,ecg_sample,ecg_time_s,label,uncertain', ...markers.map(([ts, lab]) => `${Math.round(ts * 1000)},0,0,${lab},0`)].join('\n');
  return f;
}
/** Puls hrAt(s) mit leichter Atemschwankung (12/min, ±2 %), damit nichts als Fehler gilt */
export function rrSeries(hrAt, total) {
  const out = []; let t = 0;
  while (t < total) { const v = (60000 / hrAt(t)) * (1 + 0.02 * Math.sin(2 * Math.PI * 0.2 * t)); out.push(v); t += v / 1000; }
  return out;
}
/** ersetzt die Schläge zwischen a und a + dur (s) durch einen einzigen langen Abstand */
export function withGap(rr, a, dur) {
  const out = []; let t = 0, gap = 0, done = false;
  for (const v of rr) {
    const s = t; t += v / 1000;
    if (t > a && s < a + dur) { gap += v; continue; }
    if (gap && !done) { out.push(gap); done = true; }
    out.push(v);
  }
  return out;
}
const analyse = async (files) => analyseRecording(await parseRecordingFiles(files), { timeZone: 'Europe/Berlin' });

describe('A: lange RR-Abstände als Signallücke, 30:15-Quotient', () => {
  const stand = rrSeries((t) => (t < 300 ? 62 : t < 330 ? 62 + (t - 300) * 0.8 : 86), 300 + 610);
  const meta = { study_id: 'synth-stehtest-luecke', protocol: 'stehtest', mode: 'morgen', posture: 'liegend', settle_seconds: 60, stand_at_seconds: 300 };
  const gapRr = withGap(stand, 306, 8);
  it('synthetischer Stehtest: der Gurt meldet einen RR von etwa 8000 ms 6 s nach dem Aufstehen', () => {
    expect(Math.max(...gapRr)).toBeGreaterThan(7800);
    expect(Math.max(...gapRr)).toBeGreaterThan(GAP_RR_MS);
  });
  it('Quotient nicht bestimmbar, rr_luecken = 1, übrige Stehtest-Werte wie ohne Lücke (±1/min)', async () => {
    const a0 = await analyse(filesFor(stand, meta)), a = await analyse(filesFor(gapRr, meta));
    expect(a0.lean.r3015).toBeGreaterThan(1);
    expect(a.lean.r3015).toBeNull();
    expect(a.lean.r3015_reason).toBe('luecke');
    expect(a.lean.extras).toContain(R3015_TXT.luecke);
    expect(a.lean.extras.join(' ')).not.toMatch(/30:15-Quotient \d/);
    expect(a.row.rr_luecken).toBe(1);
    expect(a.quality.rr_luecken).toBe(1);
    expect(a0.row.rr_luecken).toBe(0);
    for (const k of ['puls_liegend', 'puls_1min', 'puls_3min', 'puls_5min', 'puls_10min']) expect(Math.abs(a.stand[k] - a0.stand[k])).toBeLessThanOrEqual(1);
    const peak = (l) => l.checks.find((c) => c.label.startsWith('Höchster')).value;
    expect(Math.abs(parseInt(peak(a.lean).replace('−', '-')) - parseInt(peak(a0.lean).replace('−', '-')))).toBeLessThanOrEqual(1);
    // geglätteter Puls ohne die erfundenen Schläge der Lücke: kein Einbruch
    expect(Math.min(...a.lean.plot.hr.filter((_, i) => a.lean.plot.t[i] > 0))).toBeGreaterThan(60);
  });
  it('Pulsgrafik: die Lücke wird nicht gezeichnet (Linie unterbrochen)', async () => {
    const a = await analyse(filesFor(gapRr, meta));
    expect(a.plot.hr.hr.filter((v) => v === null).length).toBe(1);
    expect(a.plot.hr_range[0]).toBeGreaterThan(50);
  });
  it('gapMask markiert die von der Korrektur erfundenen Schläge, sonst nichts', () => {
    let t = 0; const t_ms = gapRr.map((v) => (t += v));
    const rr = { t_ms: Float64Array.from(t_ms), rr_ms: Float64Array.from(gapRr) };
    const clean = [...gapRr.slice(0, 10)]; // ohne Lücke: keine Markierung
    expect(gapMask({ t_ms: rr.t_ms.slice(0, 10), rr_ms: rr.rr_ms.slice(0, 10) }, clean).some((v) => v)).toBe(false);
    const j = gapRr.findIndex((v) => v > GAP_RR_MS);
    const split = [...gapRr.slice(0, j), ...Array(8).fill(gapRr[j] / 8), ...gapRr.slice(j + 1)];
    const m = gapMask(rr, split);
    expect([...m].reduce((p, q) => p + q, 0)).toBe(8);
    expect(m[j - 1]).toBe(0); expect(m[j + 8]).toBe(0);
  });
  it('rr_luecken zählt Signallücken auch ohne Ankunftszeit (bisher null)', () => {
    const rr = { t_ms: Float64Array.from([800, 1600, 9600, 10400]), rr_ms: Float64Array.from([800, 800, 8000, 800]) };
    const art = { ectopic: [], missed: [], extra: [], longshort: [] };
    expect(quality(rr, {}, art, [0, 1, 2, 3]).rr_luecken).toBe(1);
    expect(quality(rr, {}, art, [0, 1, 2, 3]).qualitaet_unsicher).toBe(1);
    expect(quality(rr, {}, art, [0, 1]).rr_luecken).toBeNaN();
  });
  it('30:15: korrigierter Schlag oder roher RR über 2000 ms in den Schlägen 1–40 → nicht bestimmbar; Quotient über 2,0 unplausibel', () => {
    const rr = rrSeries((t) => (t < 300 ? 60 : 80), 400);
    let t = 0; const t_ms = rr.map((v) => (t += v));
    expect(ratio3015Info(rr, 300).reason).toBeNull();
    expect(ratio3015Info(rr, 300, { t_ms, rr_ms: rr, flagged: new Set([t_ms.findIndex((v) => v > 310000)]) }).reason).toBe('luecke');
    const odd = rr.slice(); const k = t_ms.findIndex((v) => v > 320000); odd[k] = 2100;
    expect(ratio3015Info(rr, 300, { t_ms, rr_ms: odd, flagged: new Set() }).reason).toBe('luecke');
    const big = rr.slice(); big[k] = 1900; big[t_ms.findIndex((v) => v > 305000)] = 600;
    expect(ratio3015Info(big, 300).reason).toBe('unplausibel');
    expect(ratio3015Info(big, 300).value).toBeNaN();
  });
});

import { walkAnalysis, NOISY_PCT } from '../../docs/analysis/walk.js';
import { LiveCalc, LIVE } from '../../docs/live.js';
/** Spaziergang: walkS s Gehen bei hrWalk (Anstieg in den ersten 60 s), danach 130 s Erholung im Stehen */
export function walkRr({ walkS = 600, hrWalk = 95, hrRest = 80, total = walkS + 130, hrFn = null } = {}) {
  return rrSeries(hrFn || ((t) => (t < 60 ? 80 + (hrWalk - 80) * t / 60 : t < walkS ? hrWalk : hrRest + (hrWalk - hrRest) * Math.exp(-(t - walkS) / 30))), total);
}
const walkMeta = (o = {}) => ({ study_id: 'synth-gehen', protocol: 'gehen', mode: 'aktivitaet', activity: 'spaziergang', posture: 'gehend', walk_end_seconds: 600, recovery_posture: 'stehend', ...o });
/** Kontaktstörungen: Schlag k wird in 291 ms + Rest geteilt (falsch erkannte Zacke) */
const withArtifacts = (rr, ks) => rr.flatMap((v, i) => (ks.includes(i) ? [291, v - 291] : [v]));

describe('C: Signalqualität beim Gehen und bei Aktivitäten', () => {
  const base = walkRr();
  const ks = Array.from({ length: 18 }, (_, i) => 60 + i * 35);
  it('mehr als 1 % korrigiert ohne EKG: unklare Abstände statt Extraschlägen oder Fehlern, Spitze aus ungestörten Fenstern', async () => {
    const clean = await analyse(filesFor(base, walkMeta()));
    // dazu ein Extraschlag-Muster (zu früh, danach Pause): bei vielen Störungen ohne EKG nicht als Extraschlag gezählt
    const odd = withArtifacts(base, ks); const j = 400; odd[j] *= 0.7; odd[j + 1] *= 1.3;
    const a = await analyse(filesFor(odd, walkMeta()));
    expect(a.noise.many).toBe(true);
    expect(a.noise.noisy).toBe(false); // ohne EKG und ohne Kontaktverlust: Gurtkontakt nicht behaupten
    expect(a.noise.pct).toBeGreaterThan(NOISY_PCT);
    const txt = a.msgs.join(' ');
    expect(txt).toMatch(/\d+ unklare Abstände, EKG ansehen/);
    expect(txt).not.toMatch(/Gurtkontakt|Erkennungsfehler korrigiert|Extraschläge? erkannt/);
    expect(a.row.extraschlaege).toBe(0);
    expect(a.row.messfehler).toBe(0);
    expect(a.row.unklare_abstaende).toBeGreaterThanOrEqual(18);
    expect(Math.abs(a.walk.hr_peak10 - clean.walk.hr_peak10)).toBeLessThan(1);
    expect(a.walk.hr_peak10_unsure).toBe(false);
    expect(clean.noise.many).toBe(false);
    expect(clean.msgs.join(' ')).not.toMatch(/Viele Störungen|unklare/);
  });
  it('Aktivität: ebenso', async () => {
    const a = await analyse(filesFor(withArtifacts(base, ks), { study_id: 'synth-haushalt', protocol: 'aktivitaet', mode: 'aktivitaet', activity: 'haushalt', posture: 'aktiv' }));
    expect(a.kind).toBe('activity');
    expect(a.msgs.join(' ')).toMatch(/unklare Abstände, EKG ansehen/);
  });
  it('keine ungestörten 10-s-Fenster: Spitze wie bisher, aber als unsicher markiert', () => {
    const rr = walkRr({ walkS: 200, total: 260 });
    let t = 0; const t_ms = Float64Array.from(rr, (v) => (t += v));
    const art = { ectopic: [], missed: [], extra: [], longshort: rr.map((_, i) => i).filter((i) => i % 6 === 0) };
    const W = walkAnalysis({ t_ms, rr_ms: Float64Array.from(rr) }, rr, art, 200);
    expect(W.hr_peak10_unsure).toBe(true);
    expect(W.hr_peak10).toBeGreaterThan(90);
  });
  it('live: „Gurt prüfen“ beim Gehen, wenn der Filter in 60 s mehr als 5 % ersetzt, dreimal hintereinander', () => {
    const run = (every) => {
      const c = new LiveCalc({ rmssd: false, alpha: false, strap: true }); const ev = [];
      for (let i = 0; i < 200; i++) ev.push(...c.feed(i % every === 0 && i > 10 ? [291, 700 - 291] : [700]));
      return ev.filter((e) => e.type === 'strap');
    };
    const bad = run(8), good = run(1000);
    expect(LIVE.strapPct).toBe(5);
    expect(bad.length).toBeGreaterThan(5);
    expect(bad.at(-1).checkStrap).toBe(true);
    expect(bad.findIndex((e) => e.checkStrap)).toBeGreaterThanOrEqual(2); // erst beim dritten Mal
    expect(good.some((e) => e.checkStrap)).toBe(false);
  });
});

import { pausesOf, PAUSE } from '../../docs/analysis/walk.js';
import { walkCharts } from '../../docs/charts.js';
describe('B: Pausen beim Gehen und bei Aktivitäten', () => {
  // 70 s Sitzpause mitten im Spaziergang: Puls 75 statt 94
  const hrFn = (t) => (t < 60 ? 80 + 14 * t / 60 : t < 600 ? (t >= 300 && t < 370 ? 75 : 94) : 80 + 14 * Math.exp(-(t - 600) / 30));
  const paused = walkRr({ hrFn });
  it('automatisch erkannt: aus Hauptabschnitt und α1 herausgenommen, Puls je Minute unverändert', async () => {
    const a = await analyse(filesFor(paused, walkMeta()));
    const W = a.walk;
    expect(W.pauses.length).toBe(1);
    const p = W.pauses[0];
    expect(p.source).toBe('auto');
    expect(p.start_s).toBeGreaterThan(295); expect(p.start_s).toBeLessThan(310);
    expect(p.end_s).toBeGreaterThan(365); expect(p.end_s).toBeLessThan(380);
    expect(Math.round(p.hr)).toBeGreaterThanOrEqual(75); expect(Math.round(p.hr)).toBeLessThanOrEqual(77);
    expect(Math.abs(W.hr_steady - 94)).toBeLessThan(1);
    expect(a.msgs.join(' ')).toMatch(/Pause unterwegs von Minute 5,\d bis 6,\d \(Puls um 7\d\); aus Hauptabschnitt und α1 herausgenommen\./);
    // kein α1-Fenster mit mehr als 20 s Pause
    for (const w of W.windows) expect(Math.max(0, Math.min(p.end_s, w.t_mid + 60) - Math.max(p.start_s, w.t_mid - 60))).toBeLessThanOrEqual(PAUSE.winMax);
    expect(W.minutes[5].hr).toBeLessThan(85); // Minute 6 zeigt die Pause ehrlich
    expect(walkCharts(W)).toContain('Pause von Minute');
  });
  it('ohne Pause: keine Meldung, Hauptabschnitt wie gemessen', async () => {
    const a = await analyse(filesFor(walkRr({ hrWalk: 94 }), walkMeta()));
    expect(a.walk.pauses).toEqual([]);
    expect(a.msgs.join(' ')).not.toMatch(/Pause/);
  });
  it('gesetzte Pausen (Marker pause_start/pause_end) haben Vorrang vor der automatischen Erkennung', async () => {
    const a = await analyse(filesFor(paused, walkMeta(), [[150, 'pause_start'], [200, 'pause_end']]));
    expect(a.walk.pauses).toEqual([expect.objectContaining({ start_s: 150, end_s: 200, source: 'gesetzt' })]);
    expect(a.msgs.join(' ')).toMatch(/Pause unterwegs von Minute 2,5 bis 3,3 .*mit „Pause“ gesetzt/);
  });
  it('Marker: offene Pause bis zum Ende des Gehens, Ende ohne Beginn wird übergangen', () => {
    const m = { header: ['t_ms', 'label'], rows: [['50000', 'pause_end'], ['100000', 'pause_start'], ['130000', 'pause_end'], ['400000', 'pause_start']] };
    expect(pausesOf(m, 600)).toEqual([[100, 130], [400, 600]]);
  });
});

import { walkMessages, REC_STANDING_MSG } from '../../docs/analysis/walk.js';
import { withStandRef } from '../../docs/history.js';
describe('D: Text zur Erholung nach dem Stehenbleiben', () => {
  const W = (o) => ({ walk_s: 600, hr_steady: 95, hr_peak10: 100, time_above_s: 0, rec60: null, hr_at_thr: NaN, alpha_median: NaN, hrr120: NaN, ...o });
  it('Puls 1 min danach 1/min höher, Ende ohne Störungen: kein Störungs-Satz, sondern der Hinweis zum Stehen', () => {
    const m = walkMessages(W({ hrr60: -1, rec_disturbed: false }), null, [], 'stehend');
    expect(m.join(' ')).not.toMatch(/Messstörung/);
    expect(m).toContain(REC_STANDING_MSG);
  });
  it('Störungs-Satz nur mit korrigierten Schlägen in den letzten 10 s vor dem Stehenbleiben oder 50–60 s danach', async () => {
    const m = walkMessages(W({ hrr60: -1, rec_disturbed: true }), null, [], 'stehend').join(' ');
    expect(m).toMatch(/ungewöhnlich; oft verfälscht eine Messstörung/);
    expect(m).not.toContain(REC_STANDING_MSG);
    // in der Auswertung: Artefakt 55 s nach dem Stehenbleiben
    const base = walkRr({ hrRest: 96 });
    let t = 0; const k = base.findIndex((v) => (t += v / 1000) > 655);
    const a = await analyse(filesFor(withArtifacts(base, [k]), walkMeta()));
    expect(a.walk.rec_disturbed).toBe(true);
    const a0 = await analyse(filesFor(base, walkMeta()));
    expect(a0.walk.rec_disturbed).toBe(false);
    expect(a0.msgs).toContain(REC_STANDING_MSG);
  });
  it('nur im Stehen und nur bei Änderung zwischen −5 und +5/min', () => {
    expect(walkMessages(W({ hrr60: 4.9 }), null, [], 'stehend')).toContain(REC_STANDING_MSG);
    expect(walkMessages(W({ hrr60: 12 }), null, [], 'stehend')).not.toContain(REC_STANDING_MSG);
    expect(walkMessages(W({ hrr60: 2 }), null, [], 'sitzend')).not.toContain(REC_STANDING_MSG);
  });
  it('mit Stehtest: daneben der Puls im Stehtest (letzte 3 min) mit Datum und Uhrzeit', async () => {
    const st = await analyse(filesFor(rrSeries((t) => (t < 300 ? 62 : 84), 910), { study_id: 'synth-st', protocol: 'stehtest', mode: 'morgen', posture: 'liegend', settle_seconds: 60, stand_at_seconds: 300 }));
    expect(Math.round(st.row.puls_stehen_letzte3)).toBe(84);
    const rows = [{ ...st.row, id: 's', kind: 'rec', time: Date.parse('2027-02-28T07:00:00Z') }];
    const msgs = ['a', REC_STANDING_MSG, 'b'];
    const out = withStandRef(msgs, rows, Date.parse('2027-03-01T15:00:00Z'), REC_STANDING_MSG);
    expect(out[2]).toBe(`Puls im Stehtest (letzte 3 min): 84 am ${st.row.datum.split('-').reverse().join('.')}, ${st.row.uhrzeit} Uhr.`);
    expect(withStandRef(msgs, rows, Date.parse('2027-02-01T15:00:00Z'), REC_STANDING_MSG)).toEqual(msgs); // nur frühere Stehtests
    expect(withStandRef(['a'], rows, Date.now(), REC_STANDING_MSG)).toEqual(['a']);
  });
});

import { stableStart } from '../../docs/analysis/walk.js';
import fs from 'node:fs';
import { parseRecordingZip } from '../../docs/analysis/parse.js';
describe('E: Störungen am Anfang', () => {
  const base = walkRr();
  const disturbed = [1280, 1660, 1450, ...base];
  it('Auswertung und Grafik beginnen beim ersten Lauf von 10 Schlägen innerhalb ±20 % ihres Medians; Zeitachse bleibt', async () => {
    const a = await analyse(filesFor(disturbed, walkMeta({ walk_end_seconds: 604 })));
    expect(a.walk.start_s).toBeCloseTo(4.39, 2);
    const W = a.walk, i0 = W.grid.t.findIndex((t) => t >= W.start_s);
    expect(W.grid.t[0]).toBe(0);
    expect(W.grid.roll10.slice(0, i0).every((v) => !Number.isFinite(v))).toBe(true);
    expect(Number.isFinite(W.grid.roll10[i0])).toBe(true);
    // Pulsgrafik: die drei Startschläge (36–47/min) werden nicht gezeichnet
    expect(a.plot.hr.hr.slice(0, 3)).toEqual([null, null, null]);
    expect(a.plot.hr_range[0]).toBeGreaterThan(60);
    expect(Math.min(...W.minutes.map((m) => m.hr))).toBeGreaterThan(75);
    expect(a.notes.join(' ')).toMatch(/Ausgewertet ab Sekunde 4: Davor war das Signal noch nicht stabil/);
    // davor nichts gezählt (Fehler, Extraschläge)
    expect(a.row.messfehler).toBe(0);
    expect(a.art.missed.concat(a.art.extra, a.art.longshort).every((i) => i >= 3)).toBe(true);
  });
  it('stabiler Beginn: Start bei 0, keine Meldung', async () => {
    const a = await analyse(filesFor(base, walkMeta()));
    expect(a.walk.start_s).toBe(0);
    expect(a.notes.join(' ')).not.toMatch(/Ausgewertet ab/);
  });
  it('stableStart: ohne stabilen Lauf ab 0', () => {
    const rr = { rr_ms: [500, 1000, 500, 1000, 500, 1000, 500, 1000, 500, 1000, 500], t_ms: [] };
    expect(stableStart(rr)).toEqual({ idx: 0, t_s: 0 });
  });
  it('synthetische Aufnahme synth_09: Startstörung, Sitzpause und Signallücke', async () => {
    const a = analyseRecording(await parseRecordingZip(fs.readFileSync('tests/fixtures/synthetic/synth_09_gehen_pause.zip')), { timeZone: 'Europe/Berlin' });
    expect(a.walk.start_s).toBeGreaterThan(4);
    expect(a.walk.pauses.length).toBe(1);
    expect(a.row.rr_luecken).toBe(1);
    expect(a.msgs.join(' ')).toMatch(/Pause unterwegs von Minute 5,\d bis 6,\d/);
  });
});

import { limitAlertStep } from '../../docs/live.js';
describe('F: Pulsgrenze ohne Dauervibration', () => {
  /** Puls pendelt um die Grenze: je 15 s darüber, 10 s darunter, 20 min lang (1-s-Takt wie die Anzeige) */
  const run = (opts) => {
    const st = { since: null, last: -Infinity }; let n = 0;
    for (let T = 0; T < 1200; T++) if (limitAlertStep(st, T, T % 25 < 15, opts)) n++;
    return n;
  };
  it('Voreinstellung wie bisher: sofort, höchstens einmal pro Minute', () => {
    expect(run()).toBe(20);
    expect(run({ delayS: 0, gapS: 60 })).toBe(20);
  });
  it('„erst nach 20 s über der Grenze“: kurze Ausflüge lösen nichts aus', () => {
    expect(run({ delayS: 20, gapS: 60 })).toBe(0);
    const st = { since: null, last: -Infinity }, hits = [];
    for (let T = 0; T < 200; T++) if (limitAlertStep(st, T, T >= 30, { delayS: 20, gapS: 60 })) hits.push(T);
    expect(hits).toEqual([50, 110, 170]);
  });
  it('„frühestens alle 3 min“', () => {
    expect(run({ delayS: 0, gapS: 180 })).toBe(7);
  });
  it('neue Einstellungen mit Voreinstellung 0 s und 1 min', async () => {
    const { vi } = await import('vitest');
    vi.doMock('../../docs/store.js', () => ({ getSetting: async () => null, setSetting: async () => {} }));
    const P = await import('../../docs/prefs.js');
    const e = P.emptySettings();
    expect(P.eff(e, 'walk.hr_limit_delay_s')).toBe(0);
    expect(P.eff(e, 'walk.hr_limit_gap_min')).toBe(1);
    const gap = P.FIELDS.find((f) => f.path === 'walk.hr_limit_gap_min');
    expect(P.normalize(gap, '6')).toBeNull();
    expect(P.normalize(gap, '5')).toBe(5);
  });
});
