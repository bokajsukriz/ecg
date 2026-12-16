// Einstellungen (settings.json, hrv-settings): neutrale Voreinstellungen, Rundreise, unbekannte Schlüssel.
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

vi.mock('../../docs/store.js', () => ({ getSetting: async () => null, setSetting: async () => {} }));
const P = await import('../../docs/prefs.js');
const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'synthetic');

describe('Einstellungen', () => {
  it('neutrale Voreinstellungen im Code', () => {
    const e = P.emptySettings();
    expect(P.eff(e, 'person.age_years')).toBeNull();
    expect(P.eff(e, 'walk.hr_limit_bpm')).toBeNull();
    expect(P.eff(e, 'walk.alpha1_alert')).toBe(true);
    expect(P.eff(e, 'walk.alpha1_threshold')).toBe(0.75);
    expect(P.eff(e, 'breathing.inhale_s')).toBe(4);
    expect(P.eff(e, 'breathing.exhale_s')).toBe(6);
    expect(P.eff(e, 'breathing.duration_min')).toBe(5);
    expect(P.eff(e, 'breathing.baseline_min')).toBe(1);
    expect(P.eff(e, 'rest_reference.ln_rmssd_mean')).toBeNull();
    expect(P.eff(e, 'night_hrv_reference.low_ms')).toBeNull();
    for (const k of ['live_rmssd_free', 'live_rmssd_exercise', 'live_alpha1_walk']) expect(P.eff(e, 'display.' + k)).toBe(true);
  });
  it('Export → Import ergibt dasselbe, unbekannte Schlüssel bleiben', () => {
    const src = P.parseSettings(fs.readFileSync(path.join(FIX, 'settings_beispiel.json'), 'utf8'));
    const a = P.mergeSettings(P.emptySettings(), src);
    const b = P.mergeSettings(P.emptySettings(), P.parseSettings(P.settingsJson(a)));
    expect(b).toEqual(a);
    expect(a.x_unbekannt).toEqual({ bleibt: true });
    expect(a.rest_reference.ln_rmssd_mean).toBe(3.6);
    expect(P.diffSettings(a, b)).toEqual([]);
  });
  it('null heißt Voreinstellung; ungültige Werte werden null', () => {
    const f = P.FIELDS.find((x) => x.path === 'breathing.inhale_s');
    expect(P.normalize(f, '9')).toBeNull();
    expect(P.normalize(f, '4,5')).toBe(4.5);
    const m = P.mergeSettings(P.emptySettings(), { walk: { alpha1_threshold: null } });
    expect(P.eff(m, 'walk.alpha1_threshold')).toBe(0.75);
  });
  it('Unterschiede alt → neu für die Vorschau', () => {
    const a = P.emptySettings(), b = P.mergeSettings(a, { walk: { hr_limit_bpm: 100 } });
    expect(P.diffSettings(a, b)).toEqual([{ path: 'walk.hr_limit_bpm', label: expect.any(String), from: null, to: 100 }]);
  });
  it('falsches Format wird abgelehnt', () => {
    expect(() => P.parseSettings('{"blind":true}')).toThrow(/hrv-settings/);
  });
});
