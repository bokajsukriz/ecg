// Gemeinsame Hilfen für die Paritätstests: Sollwerte laden, Toleranzen deuten, Ist-Werte zuordnen.
import fs from 'node:fs';
import path from 'node:path';

/** "±0.2 /min" → abs 0.2; "±1 %" → rel 0.01; "±1 Prozentpunkt" → abs 1; "exakt" → exact */
export function parseTolerance(s) {
  if (s === 'exakt') return { kind: 'exact' };
  const m = /±\s*([\d.]+)\s*(%)?/.exec(s);
  if (!m) throw new Error('Toleranz unbekannt: ' + s);
  return m[2] ? { kind: 'rel', v: Number(m[1]) / 100 } : { kind: 'abs', v: Number(m[1]) };
}

export function within(actual, expected, tol) {
  if (expected === null || expected === undefined) return actual === null || actual === undefined || Number.isNaN(actual);
  if (tol.kind === 'exact') return JSON.stringify(actual) === JSON.stringify(expected);
  if (typeof actual !== 'number' || Number.isNaN(actual)) return false;
  const d = Math.abs(actual - expected);
  return tol.kind === 'abs' ? d <= tol.v + 1e-9 : d <= Math.abs(expected) * tol.v + 1e-9;
}

/** Ist-Werte im Format von tools/make_expected.py */
export function actualValues(res) {
  const e = res.ecg || {};
  const n = (v) => (v === undefined ? null : v);
  return {
    study_id: res.study_id, anzahl_rr: res.n_rr, extraschlaege: res.art.ectopic.length, extraschlag_rr_indizes: res.art.ectopic,
    messfehler: res.art.missed.length + res.art.extra.length, auswertefenster_s: res.window,
    rmssd_unkorrigiert: res.td_raw.rmssd, puls: res.td.puls, mean_rr: res.td.mean_rr, rmssd: res.td.rmssd, ln_rmssd: res.td.ln_rmssd,
    sdnn: res.td.sdnn, pnn50: res.td.pnn50, sd1: res.td.sd1, sd2: res.td.sd2, vlf: res.fd.vlf, lf: res.fd.lf, hf: res.fd.hf,
    lf_hf: res.fd.lf_hf, lfnu: res.fd.lfnu, hfnu: res.fd.hfnu, lf_peak_min: res.fd.lf_peak, hf_peak_min: res.fd.hf_peak,
    stressindex: res.bv.si, stressindex_wurzel: res.bv.si_sqrt, pns_index: res.pns, sns_index: res.sns, dfa_a1: res.dfa,
    deceleration_capacity: res.dc, pulstrend_pro_min: res.trend, atmung_min: n(e.breath_min), atmung_cv_prozent: n(e.breath_cv),
    rsa_bpm: n(e.rsa_bpm), 'kohärenz': n(e.breath_coh), ekg_r_zacken: n(e.n_beats), qrs_ms: n(e.qrs_ms),
    p_welle_sichtbar: n(e.p_visible), startdrift: n(e.start_drift), stehtest: res.stand,
  };
}

/** Toleranz je Schlüssel: aus der Datei; Schlüssel ohne Angabe bekommen eine strenge Prüfung */
export function toleranceFor(key, tolTable) {
  if (key === 'stehtest') return parseTolerance(tolTable.stehtest);
  if (tolTable[key]) return parseTolerance(tolTable[key]);
  const strict = {
    anzahl_rr: 'exakt', extraschlag_rr_indizes: 'exakt', messfehler: 'exakt', auswertefenster_s: 'exakt', startdrift: 'exakt',
    ekg_r_zacken: 'exakt', ln_rmssd: '±0.01', rmssd_unkorrigiert: '±1 %', vlf: '±10 %', lfnu: '±1', hfnu: '±1',
    stressindex_wurzel: '±2.5 %', pulstrend_pro_min: '±0.05', atmung_cv_prozent: '±1',
  };
  return strict[key] ? parseTolerance(strict[key]) : null;
}

export function loadExpected(dir) {
  const p = path.join(dir, 'expected_values.json');
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null;
}
