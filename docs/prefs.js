// Persönliche Einstellungen im Format „hrv-settings“ (settings.json, format_version 1).
// Im Code stehen nur neutrale Voreinstellungen. Persönliche Werte liegen ausschließlich im Browser-Speicher
// und in Backups. Jeder Wert darf null sein (dann gilt die Voreinstellung); unbekannte Schlüssel bleiben erhalten.
import * as store from './store.js';

export const SETTINGS_FORMAT = 'hrv-settings', SETTINGS_VERSION = 1, SETTINGS_FILE = 'settings.json';

/** Felder: Pfad, Voreinstellung, Typ, Bereich, Beschriftung, Erklärung. retired: seit 3.0 ohne Wirkung und nicht mehr angezeigt, bleibt in settings.json erhalten */
export const FIELDS = [
  { path: 'person.age_years', def: null, type: 'int', min: 10, max: 110, label: 'Alter (Jahre)', help: 'Nur für die Pulsschwelle im Stehtest: 12–19 Jahre 40/min, sonst 30/min. Leer = 30/min.' },
  { path: 'walk.hr_limit_bpm', def: null, type: 'int', min: 60, max: 200, label: 'Pulsgrenze bei Aktivität (/min)', help: 'Liegt das 10-s-Mittel darüber, vibriert das Handy zweimal lang (wie oft: die beiden Einstellungen darunter). Leer = aus. Eine persönliche Vorgabe, keine Empfehlung der App.' },
  { path: 'walk.hr_limit_delay_s', def: 0, type: 'int', min: 0, max: 120, label: 'Pulsgrenze: Hinweis erst nach … s über der Grenze', help: '0 = sofort (wie bisher). Liegt die Grenze knapp am normalen Gehpuls, vibriert es sonst oft; Vorschlag: 20 s.' },
  { path: 'walk.hr_limit_gap_min', def: 1, type: 'int', min: 1, max: 5, label: 'Pulsgrenze: frühestens alle … min wieder', help: '1–5 Minuten zwischen zwei Hinweisen.' },
  { path: 'walk.alpha1_alert', def: true, type: 'bool', label: 'α1-Hinweis bei Aktivität', help: 'Drei kurze Vibrationen, wenn DFA α1 in zwei gültigen Fenstern hintereinander unter der Schwelle liegt; danach mindestens 2 Minuten Ruhe.' },
  { path: 'walk.alpha1_threshold', def: 0.75, type: 'num', min: 0.3, max: 1.5, step: 0.05, label: 'α1-Schwelle', help: '0,75 ≈ erste ventilatorische Schwelle bei Gesunden (Rogers et al. 2021); nach Virusinfekten nicht geprüft.' },
  { path: 'breathing.inhale_s', retired: true, def: 4, type: 'num', min: 3, max: 6, step: 0.5, label: 'Eigener Takt: einatmen (s)', help: 'Für die Atemübung „Eigener Takt“, 3–6 s.' },
  { path: 'breathing.exhale_s', retired: true, def: 6, type: 'num', min: 4, max: 8, step: 0.5, label: 'Eigener Takt: ausatmen (s)', help: '4–8 s.' },
  { path: 'breathing.duration_min', retired: true, def: 5, type: 'int', min: 1, max: 60, label: 'Atemübung: Dauer (min)', help: 'Voreinstellung für die Minutenauswahl auf der Startseite.' },
  { path: 'breathing.baseline_min', def: 1, type: 'num', min: 0, max: 5, step: 0.5, label: 'Atemübung: Ausgangswert (min)', help: 'So lange normal atmen, bevor der Taktgeber startet (Vergleich „vorher“).' },
  { path: 'rest_reference.posture', def: null, type: 'enum', options: ['liegend', 'sitzend', 'stehend'], label: 'Startwert Ruhe: Lage', help: 'Gilt nur, solange es noch keine 5 eigenen Ruhemessungen in dieser Lage gibt.' },
  { path: 'rest_reference.hr_bpm', def: null, type: 'num', min: 30, max: 150, step: 0.1, label: 'Startwert Ruhe: Puls (/min)', help: 'Mittelwert.' },
  { path: 'rest_reference.hr_sd', def: null, type: 'num', min: 0, max: 30, step: 0.1, label: 'Startwert Ruhe: Puls SD', help: 'Standardabweichung.' },
  { path: 'rest_reference.ln_rmssd_mean', def: null, type: 'num', min: 1, max: 6, step: 0.001, label: 'Startwert Ruhe: ln RMSSD Mittel', help: 'Natürlicher Logarithmus von RMSSD in ms (z. B. 3,6 ≈ 37 ms).' },
  { path: 'rest_reference.ln_rmssd_sd', def: null, type: 'num', min: 0, max: 2, step: 0.001, label: 'Startwert Ruhe: ln RMSSD SD', help: '' },
  { path: 'rest_reference.n', def: null, type: 'int', min: 1, max: 1000, label: 'Startwert Ruhe: Anzahl Messungen', help: '' },
  { path: 'rest_reference.source', def: null, type: 'text', label: 'Startwert Ruhe: Quelle', help: 'Woher die Werte stammen.' },
  { path: 'night_hrv_reference.typical_ms', def: null, type: 'num', min: 5, max: 250, step: 1, label: 'Nacht-HRV üblich (ms)', help: 'z. B. Garmin-Nachtwert.' },
  { path: 'night_hrv_reference.low_ms', def: null, type: 'num', min: 5, max: 250, step: 1, label: 'Nacht-HRV Untergrenze (ms)', help: 'Darunter zählt der Tageswert im Tageshinweis als außerhalb deines üblichen Bereichs.' },
  { path: 'overview.load_threshold', def: 7, type: 'int', min: 1, max: 30, label: 'Belastender Tag ab … Punkten', help: 'Gilt nur, solange weniger als 7 Tage mit Puls der Uhr da sind; danach zählt die Anstrengung des Tages ab 60 von 100. Punkte = Summe der Stufen aller Aktivitäten eines Tages (leicht 1, mittel 2, schwer 3). Vorläufiger Wert zum Vergleichen der Tage, keine Empfehlung.' },
  { path: 'compare.start_date', def: null, type: 'date', label: 'Neuer Start ab (Vergleich mit deinem Start)', help: 'Leer = die ersten 4 Wochen mit genug Einträgen. Setze ein Datum, wenn sich etwas Grundlegendes geändert hat, z. B. ein neues Medikament oder eine neue Dosis. Frühere Daten bleiben erhalten, zählen aber nicht für den Start.' },
  { path: 'compare.start_reason', def: null, type: 'text', label: 'Grund für den neuen Start', help: 'z. B. „neues Medikament“. Erscheint beim Vergleich; in den Verlaufsgrafiken markiert eine Linie das Datum.' },
  { path: 'display.live_rmssd_free', def: true, type: 'bool', label: 'Live-RMSSD bei Ruhe ohne feste Dauer', help: 'Aufnahme auf der Seite „Messen“. Bei Ruhe mit fester Dauer und bei Morgen bleibt der Blindmodus, damit Zuschauen die Messung nicht beeinflusst.' },
  { path: 'display.live_rmssd_exercise', def: true, type: 'bool', label: 'Live-RMSSD bei der Atemübung', help: '' },
  { path: 'display.live_alpha1_walk', def: true, type: 'bool', label: 'Live-α1 bei Aktivität', help: 'Gilt für den Spaziergang.' },
];

const get = (o, path) => path.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
function set(o, path, v) {
  const ks = path.split('.'); let a = o;
  for (const k of ks.slice(0, -1)) { if (a[k] == null || typeof a[k] !== 'object') a[k] = {}; a = a[k]; }
  a[ks.at(-1)] = v;
}

/** Leere Einstellungen: alle bekannten Felder null */
export function emptySettings() {
  const o = { format: SETTINGS_FORMAT, format_version: SETTINGS_VERSION, synthetic: false, updated: null, note: null };
  for (const f of FIELDS) set(o, f.path, null);
  return o;
}

/** Wert mit Voreinstellung */
export function eff(p, path) {
  const v = get(p, path);
  if (v !== null && v !== undefined) return v;
  return FIELDS.find((f) => f.path === path)?.def ?? null;
}
export const raw = get;

/** Eingabe prüfen und normalisieren; ungültig → null */
export function normalize(field, v) {
  if (v === '' || v === null || v === undefined) return null;
  if (field.type === 'bool') return v === true || v === 'true' || v === 1 || v === '1';
  if (field.type === 'enum') return field.options.includes(v) ? v : null;
  if (field.type === 'date') return /^\d{4}-\d\d-\d\d$/.test(v) && Number.isFinite(Date.parse(v)) ? v : null;
  if (field.type === 'text') return String(v).slice(0, 200);
  const n = Number(String(v).replace(',', '.'));
  if (!Number.isFinite(n) || n < field.min || n > field.max) return null;
  return field.type === 'int' ? Math.round(n) : n;
}

/** Tiefe Zusammenführung: bekannte Felder aus src (wenn vorhanden), unbekannte Schlüssel bleiben */
export function mergeSettings(base, src) {
  const out = structuredClone(base || emptySettings());
  const walk = (a, b) => {
    for (const [k, v] of Object.entries(b || {})) {
      if (v && typeof v === 'object' && !Array.isArray(v)) { if (!a[k] || typeof a[k] !== 'object') a[k] = {}; walk(a[k], v); }
      else a[k] = v;
    }
  };
  walk(out, src);
  for (const f of FIELDS) { const v = get(out, f.path); set(out, f.path, v === undefined ? null : normalize(f, v)); }
  out.format = SETTINGS_FORMAT; out.format_version = SETTINGS_VERSION;
  return out;
}

/** settings.json lesen; wirft bei falschem Format */
export function parseSettings(text) {
  const o = JSON.parse(typeof text === 'string' ? text.replace(/^﻿/, '') : new TextDecoder().decode(text).replace(/^﻿/, ''));
  if (o.format !== SETTINGS_FORMAT) throw new Error('Keine Einstellungsdatei (format ≠ hrv-settings)');
  if (Number(o.format_version) > SETTINGS_VERSION) throw new Error(`Einstellungen aus einer neueren Version (${o.format_version})`);
  return o;
}
export const settingsJson = (p) => JSON.stringify(p, null, 2);

/** Unterschiede alt → neu für die Import-Vorschau */
export function diffSettings(a, b) {
  const out = [];
  for (const f of FIELDS) {
    const x = get(a, f.path) ?? null, y = get(b, f.path) ?? null;
    if (JSON.stringify(x) !== JSON.stringify(y)) out.push({ path: f.path, label: f.label, from: x, to: y });
  }
  if ((a?.note ?? null) !== (b?.note ?? null)) out.push({ path: 'note', label: 'Notiz', from: a?.note ?? null, to: b?.note ?? null });
  return out;
}

// ---------- Speicher (IndexedDB, Store „settings“, Schlüssel „prefs“)
let cache = null;
export async function load() {
  if (cache) return cache;
  let p = await store.getSetting('prefs');
  if (!p) {
    // Übernahme aus App 2.1: Pulsgrenze und Alter lagen als einzelne Einstellungen vor
    p = emptySettings();
    const [hr, age] = await Promise.all([store.getSetting('hrLimit'), store.getSetting('age')]);
    if (Number(hr) > 0) set(p, 'walk.hr_limit_bpm', Number(hr));
    if (Number(age) > 0) set(p, 'person.age_years', Number(age));
    if (hr || age) { p.updated = new Date().toISOString(); await store.setSetting('prefs', p); }
  }
  cache = mergeSettings(p, {});
  return cache;
}
export async function save(p) {
  p.updated = new Date().toISOString();
  cache = mergeSettings(p, {});
  await store.setSetting('prefs', cache);
  return cache;
}
export async function setField(path, value) {
  const p = structuredClone(await load());
  const f = FIELDS.find((x) => x.path === path);
  set(p, path, f ? normalize(f, value) : value);
  return save(p);
}
export const resetCache = () => { cache = null; };
