import { describe, it, expect } from 'vitest';
import { RES, BLOCKS_PER_DAY, resonancePlan, stepSwings, blockResult, verdict, testState, seeded, paceSplit } from '../../docs/resonance.js';
import { BREATH, cycleS, wholeCycles } from '../../docs/breath.js';
import { breathDays } from '../../docs/overview.js';
import { modeLabel } from '../../docs/history.js';
import { resonanceHtml, verdictText } from '../../docs/resonanceview.js';

/** RR-Abstände mit bekannter Pulsschwankung (Tal bis Gipfel) je Tempo; edit verändert einzelne Schläge */
function series(steps, hr, swing, edit = (r) => r) {
  const rr = []; let t = 0, i = 0;
  while (t < steps.at(-1).end_s + 5) {
    const s = steps.find((x) => t >= x.start_s && t < x.end_s);
    const v = 60000 / (hr + (s ? swing(s.per_min) / 2 * Math.sin(2 * Math.PI * s.per_min / 60 * (t - s.start_s) - 0.7) : 0));
    const r = edit(v, i++); rr.push(r); t += r / 1000;
  }
  return rr;
}
const stepsOf = (paces) => paces.map((p, i) => ({ per_min: p, start_s: 15 + 150 * i, end_s: 165 + 150 * i }));
const bell = (f0, h) => (f) => 1 + h * Math.exp(-(((f - f0) / 0.8) ** 2) / 2);
/** Blöcke eines ganzen Tests mit Streuung sd */
function blocksFor(fn, sd, n = 8, id = 'x') {
  const r = seeded('rauschen' + id), norm = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  return resonancePlan(id).slice(0, n).map((ps, b) => ps.map((f) => ({ per_min: f, swing: (b % 2 ? 8 : 13) * fn(f) * Math.exp(sd * norm()) })));
}

describe('Plan', () => {
  it('jeder Tag enthält alle sechs Tempi, jeder Block langsam, mittel und schnell', () => {
    for (const id of ['a', 'b', 'c', 'd', 'e']) {
      const p = resonancePlan(id); expect(p).toHaveLength(12); expect(resonancePlan(id)).toEqual(p);
      for (let d = 0; d < 6; d++) expect([...p[2 * d], ...p[2 * d + 1]].sort((x, y) => x - y)).toEqual(RES.paces);
      for (const b of p) expect([...b].sort((x, y) => x - y).map((v) => Math.floor(RES.paces.indexOf(v) / 2))).toEqual([0, 1, 2]);
      expect([...p[2], ...p[3]]).toEqual([...p[0], ...p[1]].reverse());
    }
  });
  it('Tempi und Übungen enden mit einem ganzen Atemzug', () => {
    for (const p of RES.paces) {
      const d = wholeCycles(`p${p}`, RES.step, Math.round), n = d / cycleS(`p${p}`);
      expect(Math.abs(n - Math.round(n))).toBeLessThan(1e-9); expect(Math.abs(d - RES.step)).toBeLessThanOrEqual(6 + 1e-9);
    }
    expect(wholeCycles('p6', RES.step, Math.round)).toBe(150);
    expect([300, 600].map((s) => wholeCycles('seufzen', s))).toEqual([306, 603]);
    expect(wholeCycles('p5.5', 600)).toBeCloseTo(600, 6); // Rundungsfehler ergibt keinen Atemzug mehr
  });
  it('ein Block dauert 8 Minuten', () => expect(RES.lead + 3 * RES.step + RES.tail).toBe(480));
  it('Takt je Tempo im Verhältnis 40:60', () => {
    for (const p of RES.paces) { expect(60 / cycleS(`p${p}`)).toBeCloseTo(p, 9); const s = paceSplit(p); expect(s.exhale / s.inhale).toBeCloseTo(1.5, 9); }
    expect(BREATH['p5.5'].label).toBe('5,5/min');
  });
});

describe('Messwert', () => {
  it('trifft die Pulsschwankung bei jedem Tempo, bei niedrigem und hohem Puls', () => {
    for (const hr of [52, 80]) for (const ps of [[4.5, 5.5, 6.5], [5, 6, 7]]) for (const s of stepSwings(series(stepsOf(ps), hr, () => 10), stepsOf(ps))) expect(Math.abs(s.swing / 10 - 1)).toBeLessThan(0.05);
  });
  it('einzelne Extraschläge ändern ihn kaum', () => {
    const st = stepsOf([4.5, 6, 7]), rr = series(st, 65, () => 12, (r, i) => (i % 50 === 20 ? r * 0.6 : i % 50 === 21 ? r * 1.4 : r));
    for (const s of stepSwings(rr, st)) expect(Math.abs(s.swing / 12 - 1)).toBeLessThan(0.12);
  });
  it('völlig unregelmäßiger Puls ist nicht auswertbar', () => {
    const st = stepsOf([4.5, 6, 7]), r = seeded('af'), rr = []; let t = 0; while (t < 480) { const v = 450 + 650 * r(); rr.push(v); t += v / 1000; }
    expect(blockResult(rr, { test: 't', block: 0, steps: st }).valid).toBe(false);
  });
  it('vorzeitig beendet, Abbruch der Verbindung und viele Extraschläge machen den Block ungültig', () => {
    const st = stepsOf([4.5, 6, 7]), rr = series(st, 65, () => 12), res = { test: 't', block: 0, steps: st };
    expect(blockResult(rr, res)).toMatchObject({ valid: true, why: null, test: 't', block: 0 });
    expect(blockResult(rr, res, { reason: 'stopped' }).valid).toBe(false);
    expect(blockResult(rr, res, { disconnects: 1 }).valid).toBe(false);
    expect(blockResult(rr, res, { extra: rr.length * 0.1 }).valid).toBe(false);
    expect(blockResult(rr, { ...res, steps: st.slice(0, 2) }).valid).toBe(false);
  });
});

describe('Urteil', () => {
  it('deutliche Resonanz: ein Tempo, trotz verschiedener Niveaus morgens und abends', () => {
    const v = verdict(blocksFor(bell(5.5, 1), 0.05)); expect(v.kind).toBe('clear'); expect(v.pace).toBe(5.5);
    expect([...v.profile].sort((a, b) => b.rel - a.rel)[0].per_min).toBe(5.5);
  });
  it('gleiche Werte überall: kein klarer Favorit', () => expect(verdict(blocksFor(() => 1, 0)).kind).toBe('none'));
  it('steigt zum langsamen Rand: Bereich mit offenem Ende statt eines Tempos', () => {
    const v = verdict(blocksFor((f) => Math.exp(-0.3 * (f - 4.5)), 0.05)); expect(v).toMatchObject({ kind: 'range', edge: 'low' }); expect(verdictText(v).head).toContain('bis etwa');
  });
  it('ohne Resonanz höchstens selten ein Tempo oder Bereich', () => {
    let n = 0; for (let i = 0; i < 60; i++) if (verdict(blocksFor(() => 1, 0.2, 8, 'f' + i), { runs: 199 }).kind !== 'none') n++;
    expect(n).toBeLessThanOrEqual(8);
  });
});

describe('Stand', () => {
  const recs = (blocks, test = 't') => blocks.map((steps, i) => ({ time: i, day: `2027-01-0${1 + (i >> 1)}`, r: { test, block: i, steps, valid: true, why: null } }));
  const good = blocksFor(bell(5.5, 1), 0.05, 12), flat = blocksFor(() => 1, 0.15, 12, 'flach');
  it('leer, unterwegs und für heute fertig', () => {
    expect(testState([])).toMatchObject({ test: null, next: 0, total: 8, result: null });
    const st = testState(recs(good.slice(0, 2)), { today: '2027-01-01' }); expect(st).toMatchObject({ next: 2, today: BLOCKS_PER_DAY, result: null });
    expect(resonanceHtml(st)).toContain('Für heute fertig'); expect(resonanceHtml(testState([]))).not.toContain('res-interim');
  });
  it('ein ungültiger Block wird wiederholt und zählt nicht für heute', () => {
    const r = recs(good.slice(0, 3)); r[2].r = { ...r[2].r, valid: false, why: 'vorzeitig beendet' };
    const st = testState(r, { today: '2027-01-02' }); expect(st).toMatchObject({ next: 2, today: 0 }); expect(resonanceHtml(st)).toContain('Der letzte Block zählt nicht: vorzeitig beendet');
  });
  it('nach 4 Tagen eindeutig: fertig; unklar: 6 Tage oder vorzeitig zeigen', () => {
    expect(testState(recs(good.slice(0, 8))).result).toMatchObject({ kind: 'clear', pace: 5.5, days: 4 });
    const u = testState(recs(flat.slice(0, 8))); expect(u).toMatchObject({ result: null, unclear: true, total: 12 });
    expect(testState(recs(flat.slice(0, 8)), { shown: 't' }).result).toMatchObject({ early: true });
    expect(testState(recs(flat)).result).toMatchObject({ days: 6 });
  });
  it('Zwischenstand nach jedem gültigen Block, fehlende Tempi ohne Wert', () => {
    const one = testState(recs(good.slice(0, 1))); expect(one.interim.filter((p) => p.n === 1)).toHaveLength(3);
    for (const p of one.interim.filter((x) => !x.n)) expect(p).toMatchObject({ rel: null, swing: null });
    expect(resonanceHtml(one)).toContain('3 Tempi fehlen noch');
    const three = testState(recs(good.slice(0, 4))), top = [...three.interim].sort((a, b) => b.rel - a.rel)[0];
    expect([...three.interim].sort((a, b) => b.swing - a.swing)[0]).toBe(top); expect(top.swing).toBeGreaterThan(8);
    expect(top.per_min).toBe(5.5); expect(three.result).toBeNull(); expect(resonanceHtml(three)).toContain('Vorn liegt gerade 5,5 pro Minute');
    const bad = recs(good.slice(0, 1)); bad[0].r = { ...bad[0].r, valid: false, why: 'x' }; expect(testState(bad).interim).toBeNull();
  });
  it('Top 3 je fertigem Tag: im Verhältnis zum eigenen Block, später gemessene Tage ändern nichts', () => {
    const mk = (block, sw, valid = true) => ({ time: block, day: '2027-01-01', r: { test: 't', block, valid, why: null, steps: Object.entries(sw).map(([p, v]) => ({ per_min: Number(p), swing: v })) } });
    // abends alles doppelt so stark: ohne Bezug auf den Block lägen alle drei Abendtempi vorn
    const day = [mk(0, { 4.5: 9, 5.5: 14, 7: 7 }), mk(1, { 5: 22, 6: 24, 6.5: 16 })], st = testState([...day, mk(2, { 5: 9, 6: 10, 6.5: 3 })]);
    expect(st.days.map((d) => [d.day, d.top.map((p) => p.per_min)])).toEqual([[1, [5.5, 6, 5]]]);
    const v = st.days[0].top.map((p) => p.swing); expect(v[0]).toBeGreaterThan(v[1]); expect(v[1]).toBeGreaterThan(v[2]); expect(v[1] / v[2]).toBeCloseTo(24 / 22, 9); // im Block bleibt das Verhältnis
    expect(testState([...day, mk(2, { 5: 9, 6: 10, 6.5: 3 }), mk(3, { 4.5: 9, 5.5: 1, 7: 7 })]).days[0]).toEqual(st.days[0]);
    expect(resonanceHtml(st)).toContain('Top 3 pro Tag'); expect(resonanceHtml(testState(day.slice(0, 1)))).not.toContain('res-top');
    expect(testState([day[0], mk(1, { 5: 1, 6: 2, 6.5: 3 }, false)]).days).toEqual([]);
    expect(testState(recs(good.slice(0, 8))).days).toHaveLength(4); expect(resonanceHtml(testState(recs(good.slice(0, 8))))).toContain('Tag 4');
  });
  it('neuer Test: alte Blöcke zählen nicht', () => expect(testState(recs(good), { test: 'neu' })).toMatchObject({ test: 'neu', next: 0, result: null }));
});

it('Resonanztest zählt nicht als Atemübung im HRV-Graphen und hat einen eigenen Namen', () => {
  const r = { id: '1', kind: 'rec', modus: 'atemuebung', atemuebung: 'resonanz', datum: '2027-01-01', time: 1, rmssd: 60 };
  expect(breathDays([r]).size).toBe(0); expect(modeLabel(r)).toBe('Resonanztest'); expect(modeLabel({ ...r, atemuebung: 'p5.5' })).toBe('Atemübung 5,5/min');
});
