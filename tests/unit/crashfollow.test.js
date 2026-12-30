// Dip, Einbruch und „tired & wired“: Nachfrage, Felder, Überblick – nur erfundene Werte.
import { describe, it, expect } from 'vitest';
import { addDays, crashFollow, dayState, stateFields, stateOptions, eveningDone, qAnswered, qRow, FOLLOW_DAYS } from '../../docs/survey.js';
import { stateHtml, eveningHtml } from '../../docs/surveyview.js';
import { overviewDays, overviewCalc, episodes } from '../../docs/overview.js';
import { overviewHtml } from '../../docs/overviewview.js';
import { weekStats } from '../../docs/weekly.js';

const D0 = '2027-03-01', S = { n: 'none', d: 'dip', c: 'crash', w: 'wired' };
/** „c.wn“: je Zeichen ein Tag, Punkt = kein Eintrag */
const entries = (s) => [...s].flatMap((x, i) => (S[x] ? [{ entry_id: 'day-' + addDays(D0, i), kind: 'day', datetime: addDays(D0, i) + 'T12:00:00', ...stateFields(S[x]) }] : []));
const follow = (s) => crashFollow(entries(s), addDays(D0, s.length));
const days = (s) => overviewDays(entries(s).map((e) => ({ id: e.entry_id, kind: 'day', datum: e.datetime.slice(0, 10), sym_levels: {}, act_levels: {}, ...qRow(e) })), addDays(D0, s.length - 1));

describe('Nachfrage nach einem Einbruch', () => {
  it('läuft bis „Baseline“, auch über Tage ohne Antwort', () => {
    expect(follow('nc')).toEqual({ state: 'crash', since: addDays(D0, 1) });
    expect(follow('ncc.ww.')).toEqual({ state: 'wired', since: addDays(D0, 1) });
    for (const s of ['ncwn', 'nd', 'n', '', 'cn..']) expect(follow(s)).toBe(null);
    expect(follow('c' + '.'.repeat(FOLLOW_DAYS - 1))).toBeTruthy(); expect(follow('c' + '.'.repeat(FOLLOW_DAYS))).toBe(null);
  });
  it('zählt nur frühere Tage und keine gelöschten Einträge', () => {
    const e = entries('nc'); expect(crashFollow(e, addDays(D0, 1))).toBe(null);
    e[1].deleted_at = 'x'; expect(crashFollow(e, addDays(D0, 2))).toBe(null);
  });
  it('Felder hin und zurück; frühere Antworten bleiben lesbar', () => {
    for (const s of ['none', 'dip', 'crash', 'wired']) expect(dayState(stateFields(s))).toBe(s);
    expect(dayState(stateFields(null))).toBe(null); expect(dayState({ q_crash: 0 })).toBe('none'); expect(dayState({ q_crash: 1 })).toBe('crash');
    expect(stateOptions({ state: 'wired' }).map((o) => o[1])).toEqual(['wieder Einbruch', 'noch tired & wired', 'Baseline']);
  });
  it('Zustand allein ist noch keine Abendabfrage', () => {
    expect(qAnswered(stateFields('wired'))).toBe(true); expect(eveningDone(stateFields('wired'))).toBe(false); expect(eveningDone({ q_fatigue: 0 })).toBe(true);
  });
  it('Eingetragenes bleibt wählbar; laufender Einbruch auch am schlechten Tag gefragt', () => {
    expect(stateHtml(stateFields('dip'), { state: 'crash', since: D0 })).toMatch(/data-v="dip"[^>]*aria-checked="true"/);
    expect(eveningHtml(null, { follow: { state: 'crash', since: D0 }, day: addDays(D0, 2) })).toMatch(/<div class="q-row"><span class="q-l" id="ql-state">.*Einbruch seit 01\.03\., Tag 3/);
    expect(eveningHtml(null)).toMatch(/<div class="q-row q-more"><span class="q-l" id="ql-state">/);
  });
});

describe('Überblick', () => {
  it('Dip und tired & wired sind keine Einbruchstage; Rückfall ist derselbe Einbruch, nach Baseline ein neuer', () => {
    const d = days('ndcwcwnc'); expect(d.map((x) => x.crash)).toEqual([0, 0, 1, 0, 1, 0, 0, 1]);
    expect(d.map((x) => x.state)).toEqual(['none', 'dip', 'crash', 'wired', 'crash', 'wired', 'none', 'crash']);
    expect(episodes(d)).toEqual([2, 7]); expect(episodes(days('cwwwwwc'))).toEqual([0]); expect(episodes(days('wc'))).toEqual([1]);
  });
  it('Kopfzeile und Zeichen', () => {
    const html = (s) => { const d = days(s); return overviewHtml(d, overviewCalc(d)); };
    expect(html('cw')).toContain('Heute: tired &amp; wired nach dem Einbruch'); expect(html('cw')).toContain('class="ov-wired"');
    expect(html('nd')).toContain('Heute: Dip, kein Einbruch'); expect(html('nd')).toContain('class="ov-dip"'); expect(html('nc')).not.toMatch(/class="(wired|dip)"/);
  });
  it('Woche zählt getrennt', () => {
    const rows = entries('dcwwn').map((e) => ({ kind: 'day', datum: e.datetime.slice(0, 10), ...qRow(e) }));
    expect(weekStats(rows, D0)).toMatchObject({ crash: 1, wired: 2, dip: 1, asked: 5 });
  });
});
