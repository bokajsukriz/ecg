// Live-Dashboard: Reihen, Alarm, Zwischenspeicher für Capture. Nur synthetische Folgen.
import { describe, it, expect } from 'vitest';
import { LiveDash, CaptureBuffer, DASH } from '../../docs/livedash.js';
import { lineChartSvg, rmssdLines } from '../../docs/liveview.js';
import { baevsky } from '../../docs/analysis/hrv.js';

function seq(n, { hr = 70, amp = 30, f = 0.2, seed = 3 } = {}) {
  let s = seed; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const out = []; let t = 0;
  for (let i = 0; i < n; i++) { const v = 60000 / hr + amp * Math.sin(2 * Math.PI * f * t) + (rnd() - 0.5) * 10; out.push(v); t += v / 1000; }
  return out;
}

describe('LiveDash', () => {
  it('liefert Puls, RMSSD, α1 und Stressindex nach den Anlaufzeiten', () => {
    const d = new LiveDash();
    d.feed(seq(100)); // ≈ 85 s
    expect(d.last('hr')[1]).toBeGreaterThan(60); expect(d.last('hr')[1]).toBeLessThan(80);
    expect(d.last('rmssd')).not.toBeNull();
    expect(d.last('alpha')).toBeNull(); expect(d.last('si')).toBeNull();
    d.feed(seq(300, { seed: 5 })); // ≈ 6 min
    expect(d.last('alpha')).not.toBeNull(); expect(d.last('si')).not.toBeNull();
    expect(d.s.si.at(-1)[0]).toBeGreaterThan(300);
    expect(d.s.si.filter((p) => p[1] != null)[0][0]).toBeGreaterThanOrEqual(DASH.siWin); // erster Wert erst mit vollem Fenster
  });
  it('Stressindex = Baevsky über 5 min der nicht trendbereinigten Folge', () => {
    const rr = seq(480, { seed: 9 }), d = new LiveDash();
    d.feed(rr);
    const T = d.s.si.at(-1)[0];
    const sel = d.beats.filter((x) => x.t > T - 300 && x.t <= T).map((x) => x.rr);
    expect(d.last('si')[1]).toBeCloseTo(baevsky(Float64Array.from(sel)).si, 6);
  });
  it('Ausreißer machen das Fenster ungültig statt falscher Werte', () => {
    const rr = seq(200); for (let i = 20; i < 190; i += 6) rr[i] = 2400; // viele Aussetzer
    const d = new LiveDash(); d.feed(rr);
    expect(d.s.alpha.at(-1)[1]).toBeNull();
    expect(d.quality().pct).toBeGreaterThan(5);
  });
  it('Alarm nur mit Haken: Puls über der Grenze, höchstens einmal pro Minute', () => {
    const rr = seq(300, { hr: 110, amp: 5 });
    const off = new LiveDash({ hrLimit: 100 }); expect(off.feed(rr).filter((e) => e.type === 'pulse')).toHaveLength(0);
    const on = new LiveDash({ hrLimit: 100, alarm: true }); const ev = on.feed(rr).filter((e) => e.type === 'pulse');
    expect(ev.length).toBeGreaterThanOrEqual(2); // ≈ 164 s
    for (let i = 1; i < ev.length; i++) expect(ev[i].T - ev[i - 1].T).toBeGreaterThanOrEqual(DASH.pulseGap);
    const nolim = new LiveDash({ alarm: true }); expect(nolim.feed(rr).filter((e) => e.type === 'pulse')).toHaveLength(0);
  });
  it('α1-Alarm: zwei Fenster unter der Schwelle, danach 120 s Pause', () => {
    const d = new LiveDash({ alarm: true, alphaThreshold: 10 }); // jede gültige Messung liegt darunter
    const ev = d.feed(seq(700, { seed: 2 })).filter((e) => e.type === 'alpha');
    expect(ev.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < ev.length; i++) expect(ev[i].T - ev[i - 1].T).toBeGreaterThanOrEqual(120);
    const off = new LiveDash({ alarm: false, alphaThreshold: 10 }); expect(off.feed(seq(700, { seed: 2 })).filter((e) => e.type === 'alpha')).toHaveLength(0);
  });
  it('Bewegung: RMSSD 1 min und Stressindex 5 min unsicher, Puls und α1 nicht; ein kurzer Ruck zählt nicht', () => {
    const d = new LiveDash(), step = (sec, moving) => { const end = d.T + sec; for (const rr of seq(sec * 2, { seed: 8 })) { if (d.T >= end) break; const s = Math.floor(d.T); d.feed([rr]); if (Math.floor(d.T) > s) d.motion(moving); } };
    step(320, false); step(2, true); step(20, false);
    expect(d.moved('rmssd')).toBe(false); expect(d.s.si.at(-1)[2]).toBe(0);
    step(15, true);
    expect(d.moved('rmssd')).toBe(true); expect(d.moved('si')).toBe(true); // sofort, nicht erst beim nächsten Fenster
    expect(d.moved('hr')).toBe(false); expect(d.moved('alpha')).toBe(false);
    step(30, false); expect(d.s.rmssd.at(-1)[1]).not.toBeNull(); expect(d.s.rmssd.at(-1)[2]).toBe(2);
    step(40, false); expect(d.moved('rmssd')).toBe(false); expect(d.s.rmssd.at(-1)[2]).toBe(0); expect(d.s.si.at(-1)[2]).toBe(2);
    step(260, false); expect(d.moved('si')).toBe(false); expect(d.s.si.at(-1)[2]).toBe(0);
  });
  it('Bewegung vor dem Startpunkt (Einschwingen) macht RMSSD nicht unsicher', () => {
    const d = new LiveDash(); d.feed(seq(20)); for (let i = 0; i < 6; i++) d.motion(true);
    d.feed(seq(20)); const t0 = d.T - 5; d.feed(seq(10));
    expect(d.moved('rmssd')).toBe(true); expect(d.moved('rmssd', d.T, t0)).toBe(false);
    for (let i = 0; i < 6; i++) d.motion(true);
    expect(d.moved('rmssd', d.T, t0)).toBe(true);
  });
  it('RMSSD-Kurve: kräftige Linie endet beim Sitzungswert, auch wenn die letzten 60 s davon abweichen', () => {
    // unruhiger Beginn (große Sprünge), danach ruhig: Die letzten 60 s fallen steil ab, die Sitzung nicht
    const d = new LiveDash(); d.feed([...Array.from({ length: 10 }, (_, i) => (i % 2 ? 1000 : 900)), ...Array.from({ length: 90 }, (_, i) => (i % 2 ? 965 : 935))]);
    const { pts, thin } = rmssdLines(d.points('rmssd', 300)), st = d.rm.state;
    expect(pts.at(-1)[1]).toBe(st.session.value); expect(thin.at(-1)[1]).toBe(st.last60.value);
    expect(st.session.value - st.last60.value).toBeGreaterThan(3);
    const svg = lineChartSvg(pts, 60, d.T, { thin }), y = (re) => Number(svg.match(re)[1]);
    expect(y(/class="lc-dot" cx="[\d.]+" cy="([\d.]+)"/)).toBeLessThan(y(/class="lc-thin" d="[^"]*,([\d.]+)"/)); // größerer Wert liegt höher
  });
  it('Lücke markiert alle Verläufe und startet die Fenster neu', () => {
    const d = new LiveDash(); d.feed(seq(200)); d.gap();
    for (const k of ['hr', 'rmssd', 'alpha', 'si']) expect(d.s[k].at(-1)[1]).toBeNull();
    d.feed(seq(40)); expect(d.s.alpha.at(-1)[1]).toBeNull(); // noch kein neues α1-Fenster
    expect(d.gaps).toBe(1);
  });
  it('Verlauf wird auf 30 min begrenzt', () => {
    const d = new LiveDash(); d.feed(seq(3000, { seed: 4 })); // ≈ 43 min
    expect(d.s.hr[0][0]).toBeGreaterThan(d.T - DASH.keepS - 700);
  });
});

function ecgFrame(i, n = 73) { return { ts: BigInt(i) * 562_000_000n, samples: Array.from({ length: n }, (_, k) => (i * n + k) % 500) }; }
function fill(buf, sec) {
  const rr = seq(Math.ceil(sec * 1.2)); let t = 0, k = 0, j = 0;
  for (const r of rr) { if (t >= sec) break; buf.addRr({ rr: [r * 1.024], hr: 70, flags: 0x10, contactSupported: true, contactDetected: true }, t * 1000); t += r / 1000; }
  while (j * 0.562 < sec) { buf.addEcg(ecgFrame(j), j * 562); j++; k++; }
}
describe('CaptureBuffer', () => {
  it('verwirft die erste RR-Meldung und hält höchstens bufferS', () => {
    const b = new CaptureBuffer();
    b.addRr({ rr: [800 * 1.024], hr: 75, flags: 0x10, contactSupported: true, contactDetected: true }, 0);
    expect(b.rr).toHaveLength(0);
    fill(b, 1000);
    expect(b.seconds()).toBeLessThanOrEqual(DASH.bufferS); expect(b.seconds()).toBeGreaterThan(DASH.bufferS - 5);
    expect(b.rr.length).toBeLessThan(1700);
  });
  it('Snapshot beginnt bei 0 und passt zu RR und EKG', () => {
    const b = new CaptureBuffer(); fill(b, 400);
    const s = b.snapshot(120);
    expect(s.seconds).toBeGreaterThan(115); expect(s.seconds).toBeLessThanOrEqual(121);
    expect(s.rr[0][0]).toBe(0);
    expect(s.rr[0][1]).toBeCloseTo(Number(s.rr[0][3]), 0); // t_ms des ersten Schlags = sein Abstand
    expect(s.rr.at(-1)[1] / 1000).toBeCloseTo(s.seconds, 0);
    expect(s.frames[0].seq).toBe(0);
    expect(s.samples / 130).toBeGreaterThan(s.seconds - 1.5); expect(s.samples / 130).toBeLessThan(s.seconds + 1.5);
    expect(s.gaps).toBe(0);
  });
  it('ohne Daten kein Snapshot; EKG-Lücke wird gezählt', () => {
    const b = new CaptureBuffer(); expect(b.snapshot()).toBeNull();
    fill(b, 60); b.addEcg({ ts: BigInt(200) * 562_000_000n, samples: Array(73).fill(1) }, 1);
    const s = b.snapshot(); expect(s.gaps).toBe(1); expect(s.missingSamples).toBeGreaterThan(1000);
  });
  it('Neuverbindung erscheint als Warnung', () => {
    const b = new CaptureBuffer(); fill(b, 100); b.reconnected();
    expect(b.snapshot().warnings[0]).toMatch(/Neu verbunden/);
  });
});

describe('dashConfig (Live-Bild in der Messung)', () => {
  it('Stressindex nur in Ruhe, nicht beim Gehen, bei Aktivität, Stehtest oder Atemübung', async () => {
    const { dashConfig } = await import('../../docs/livedash.js');
    for (const p of ['ruhe', 'frei']) { expect(dashConfig(p).tiles).toEqual(['hr', 'rmssd', 'alpha', 'si']); }
    for (const p of ['gehen', 'aktivitaet', 'stehtest', 'uebung']) {
      expect(dashConfig(p).tiles).not.toContain('si');
    }
  });
  it('Reiter „Live“: vier Kurven gleichzeitig, kein EKG', async () => {
    const { dashConfig } = await import('../../docs/livedash.js');
    expect(dashConfig('live')).toMatchObject({ tiles: ['hr', 'rmssd', 'alpha', 'si'], all: true });
  });
  it('Gehen: Puls mit Pulsgrenze und α1, ohne RMSSD; die Zeit steht zwischen den Kacheln', async () => {
    const { dashConfig } = await import('../../docs/livedash.js');
    const c = dashConfig('gehen');
    expect(c).toEqual({ tiles: ['hr', 'alpha'], time: true, hrLine: true });
  });
});
