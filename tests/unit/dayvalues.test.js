import { describe, it, expect } from 'vitest';
import { parseDayValues, planDayImport, DAY_FIELDS } from '../../docs/dayvalues.js';

const today = '2026-12-20';
describe('Tageswerte einlesen', () => {
  it('Datumsformate: ISO, deutsch mit und ohne Jahr, Monatsname, Wochentag davor', () => {
    const text = ['Datum;Stress', '2026-12-20;19', '19.12.2026 28', '18.12.26\t23', '17.12. 26', 'Mittwoch 16. Dezember 23', '15. Dez 2026, 26'].join('\n');
    const { items, errors } = parseDayValues(text, 'garmin_stress', { today });
    expect(errors).toEqual([]);
    expect(items.map((i) => [i.datum, i.v])).toEqual([['2026-12-15', 26], ['2026-12-16', 23], ['2026-12-17', 26], ['2026-12-18', 23], ['2026-12-19', 28], ['2026-12-20', 19]]);
  });
  it('ohne Jahr: jüngstes Datum bis heute (21.12. ohne Jahr → Vorjahr)', () => {
    const { items } = parseDayValues('21.12. 30\n20.12. 19', 'garmin_stress', { today });
    expect(items.map((i) => i.datum)).toEqual(['2025-12-21', '2026-12-20']);
  });
  it('Schritte mit Tausenderpunkt, Fehler je Zeile, letzte Zeile je Tag gilt', () => {
    const { items, errors } = parseDayValues('20.12. 4.512\n19.12. 3100\n19.12. 3200\nfoo 12\n18.12.\n17.12. 200000\n2027-01-01 10', 'steps', { today });
    expect(items.map((i) => [i.datum, i.v])).toEqual([['2026-12-19', 3200], ['2026-12-20', 4512]]);
    expect(errors.map((e) => e.reason)).toEqual(['Datum nicht erkannt', 'Datum nicht erkannt', 'Wert außerhalb 0–100000', 'Datum liegt in der Zukunft']);
  });
  it('Stress über 100 ist ungültig', () => {
    expect(parseDayValues('20.12. 120', 'garmin_stress', { today }).errors[0].reason).toMatch(/außerhalb 0–100/);
  });
  it('Plan: neu, ergänzen, gleich, abweichend; ersetzen nur mit overwrite', () => {
    const items = [{ datum: 'a', v: 1 }, { datum: 'b', v: 2 }, { datum: 'c', v: 3 }, { datum: 'd', v: 4 }];
    const ent = { b: { garmin_stress: null }, c: { garmin_stress: 3 }, d: { garmin_stress: 9 } };
    expect(planDayImport(items, ent, 'garmin_stress').map((r) => [r.status, r.write])).toEqual([['neu', true], ['ergaenzen', true], ['gleich', false], ['abweichend', false]]);
    expect(planDayImport(items, ent, 'garmin_stress', { overwrite: true })[3]).toMatchObject({ status: 'abweichend', write: true, old: 9 });
  });
  it('Felder: Stress, Schritte, Nacht-HRV', () => {
    expect(Object.keys(DAY_FIELDS)).toEqual(['garmin_stress', 'steps', 'garmin_night_hrv_ms']);
  });
});
