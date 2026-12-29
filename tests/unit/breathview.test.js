import { it, expect } from 'vitest';
import { fillAt, wavePoint, waveLoop, clampPace, paceHtml, paceNumber, SLOW } from '../../docs/breathview.js';
import { BREATH, inhaleExhale } from '../../docs/breath.js';

it('jedes einstellbare Tempo hat ein Atemmuster im Verhältnis 40:60', () => {
  for (let v = SLOW.min; v <= SLOW.max; v += SLOW.step) {
    const { inhale, exhale } = inhaleExhale(`p${v}`);
    expect(exhale / inhale).toBeCloseTo(1.5, 9); expect(60 / (inhale + exhale)).toBeCloseTo(v, 9);
  }
  expect(BREATH[SLOW.start].phases).toHaveLength(2);
  expect([3, 4.2, 5.3, 9].map(clampPace)).toEqual([4, 4, 5.5, 7]);
});
it('Atemkurve: unten bei Beginn, oben am Ende des Einatmens, Seufzen mit Stufe', () => {
  expect(fillAt('p6', 0)).toBe(0); expect(fillAt('p6', 4)).toBeCloseTo(1, 9); expect(fillAt('p6', 10)).toBeCloseTo(0, 9);
  expect(fillAt('seufzen', 2)).toBeCloseTo(0.72, 9); expect(fillAt('seufzen', 3)).toBeCloseTo(1, 9);
  expect(wavePoint('p6', 30)[0]).toBe(334); expect(waveLoop('p6')).toBe(30); expect(waveLoop('seufzen')).toBe(27);
  expect(paceNumber('p5.5')).toBe('5,5'); expect(paceHtml('seufzen')).toContain('1 s nachatmen'); expect(paceHtml('p4')).not.toContain('NaN');
});
