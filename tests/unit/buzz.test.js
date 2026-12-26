import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { buzz } from '../../docs/buzz.js';
import { thinPts } from '../../docs/liveview.js';

describe('buzz', () => {
  let log, t0;
  beforeEach(() => { vi.useFakeTimers(); log = []; t0 = Date.now(); vi.stubGlobal('navigator', { vibrate: (ms) => { log.push([Date.now() - t0, ms]); return true; } }); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  it('fordert jeden Impuls über 1000 ms an und bricht ihn nach der gewünschten Dauer ab', () => {
    expect(buzz([500, 200, 500])).toBe(true);
    vi.runAllTimers();
    expect(log).toEqual([[0, 1100], [500, 0], [700, 1100], [1200, 0]]);
  });
  it('ein neuer Hinweis ersetzt den laufenden vollständig', () => {
    buzz([500, 200, 500]); vi.advanceTimersByTime(100); buzz(80); vi.runAllTimers();
    expect(log).toEqual([[0, 1100], [100, 1100], [180, 0]]);
  });
  it('meldet, wenn der Browser nicht vibrieren kann', () => {
    vi.stubGlobal('navigator', {});
    expect(buzz(80)).toBe(false);
  });
});

describe('thinPts', () => {
  it('mittelt lange Verläufe, erhält Lücken und den letzten Zeitpunkt', () => {
    const pts = Array.from({ length: 1000 }, (_, i) => [i * 2, i === 500 ? null : 100]);
    const out = thinPts(pts, 240);
    expect(out.length).toBeLessThan(260);
    expect(out.filter((p) => p[1] == null)).toHaveLength(1);
    expect(out.at(-1)).toEqual([1998, 100]);
    expect(thinPts(pts.slice(0, 50), 240)).toHaveLength(50);
  });
});
