import { describe, it, expect } from 'vitest';
import { extraBeats, extraBeatsHtml, rate, timeTxt } from '../../docs/extrabeats.js';

const TODAY = '2027-03-30';
/** Aufnahme mit konstantem Puls 60: s Sekunden Signal; kinds: Form je Extraschlag */
function rec(id, datum, s, kinds = [], o = {}) {
  const snip = { fs: 130, at: 260, v: Array.from({ length: 521 }, (_, i) => (i === 260 ? 1000 : 0)) };
  return { row: { id, kind: 'rec', datum, uhrzeit: '08:00', time: Date.parse(datum + 'T08:00:00Z'), modus: 'morgen', protocol: 'ruhe', error: null, demo: false, ...o },
    a: { id, plot: { hr: { hr: [null, ...Array(s).fill(60)] } }, beats: { unclear: Array(o.unclear || 0).fill(1) }, ecto_rows: kinds.map((kind, i) => ({ t: 60 + i, kind, form: 'eher Kammer', snip: kind ? snip : null })) } };
}
const run = (recs, range = '91') => extraBeats(recs.map((r) => r.row), recs.map((r) => r.a), { range, today: TODAY });

describe('Übersicht Extraschläge', () => {
  it('zählt über Messungen und bezieht auf die Messzeit mit Signal', () => {
    const d = run([rec('a', '2027-03-28', 300), rec('b', '2027-03-29', 900, ['kammer', 'kammer', 'vorhof', null], { modus: 'aktivitaet', unclear: 2 })]);
    expect([d.n, d.count, d.s, d.beats, d.days, d.hitDays, d.unclear]).toEqual([4, 2, 1200, 1200, 2, 1, 2]);
    expect(d.form).toEqual({ kammer: 2, vorhof: 1, unklar: 0, ohne: 1 });
    expect(rate(d)).toBe(2);
    expect(d.modes.map((m) => [m.mode, m.n, rate(m)])).toEqual([['morgen', 0, null], ['aktivitaet', 4, 4 / 900 * 600]]);
  });
  it('lässt Demo, Einträge, unregelmäßige Folge, fehlende Auswertung und andere Zeiträume weg', () => {
    const old = rec('e', '2027-03-20', 600, ['kammer']); delete old.a.beats;
    const recs = [rec('a', '2027-03-29', 600, ['kammer']), rec('b', '2027-03-29', 600, ['kammer'], { demo: true }), rec('c', '2027-03-29', 600, ['kammer'], { rhythmus_unregelmaessig: 1 }),
      rec('d', '2027-03-29', 600, [], { error: 'Zu wenige Herzschläge' }), old, rec('f', '2027-03-02', 600, ['kammer']), rec('g', '2027-03-29', 600, ['kammer'], { kind: 'summary' })];
    const d = run(recs, '28');
    expect([d.n, d.count, d.skipped]).toEqual([1, 1, { open: 2, irregular: 1 }]);
    expect(run(recs, '').n).toBe(2);
    expect(extraBeatsHtml(d).body).toContain('Nicht mitgezählt: 1 Messung mit unregelmäßiger Herzschlagfolge und 2 Messungen ohne fertige Auswertung.');
  });
  it('Säulen: Tage, Wochen, 4 Wochen; jede Messung genau einmal, die letzte endet heute', () => {
    for (const [first, step] of [['2027-03-29', 1], ['2027-03-03', 1], ['2027-01-05', 7], ['2026-04-01', 28], ['2022-01-01', 84]]) {
      const d = run([rec('a', first, 600, ['kammer']), rec('b', TODAY, 600, ['kammer', 'kammer'])], '');
      expect(d.step).toBe(step); expect(d.bins.length).toBeLessThanOrEqual(31); expect(d.bins.at(-1).to).toBe(TODAY);
      expect(d.bins.reduce((x, b) => x + b.n, 0)).toBe(3); expect(d.bins.at(-1).n).toBeGreaterThanOrEqual(2);
      const hit = d.bins.find((b) => b.n); expect(hit.from <= first && first <= hit.to).toBe(true);
    }
  });
  it('Texte: ohne Messung, ohne Extraschlag, Einzahl; nicht gemessen ist nicht 0', () => {
    expect(extraBeatsHtml(run([], ''), { range: '' }).body).toContain('Noch keine ausgewertete Messung');
    const none = extraBeatsHtml(run([rec('a', TODAY, 300)])).body;
    expect(none).toContain('Keine Extraschläge in 1 Messung<'); expect(none).not.toContain('eb-bar'); expect(none.match(/eb-zero/g)).toHaveLength(1); expect(none).toContain('nicht gemessen');
    const one = extraBeatsHtml(run([rec('a', TODAY, 300, ['kammer'])])).body;
    expect(one).toContain('1 Extraschlag in 1 Messung'); expect(one).toContain('An 1 von 1 Messtag'); expect(one).toContain('erst ab 10 min Messzeit'); expect(one).toContain('112');
    expect([timeTxt(20), timeTxt(780), timeTxt(3600), timeTxt(7500)]).toEqual(['unter 1 min', '13 min', '1 h', '2 h 5 min']);
  });
});
