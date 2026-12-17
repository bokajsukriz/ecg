// Gemeinsame Hilfen für die Paritätstests: Sollwerte laden, Toleranzen deuten, Ist-Werte zuordnen.
import fs from 'node:fs';
import path from 'node:path';

/** "±0.2 /min" → abs 0.2; "±1 %" → rel 0.01; "±1 Prozentpunkt" → abs 1; "exakt" → exact */
export function parseTolerance(s) {
  if (s === 'exakt') return { kind: 'exact' };
  if (/oder beide null/.test(s)) s = s.replace(/\(oder beide null\)/, '');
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
  if (res.kind === 'walk') return walkValues(res);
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
    extraschlag_form: res.ecto_rows.map((x) => x.form), ekg_luecken: n(e.gap_n), ekg_luecken_s: n(e.gap_s), ekg_fehlend_anteil: n(e.gap_frac),
    frequenz_unsicher: res.row.frequenz_unsicher,
    ...qualValues(res),
  };
}

/** Datenqualität (Ergebniszeile) im Format von make_expected.py */
const qualValues = (res) => ({
  korrigiert_anteil_pct: res.row.korrigiert_anteil_pct, rr_luecken: res.row.rr_luecken,
  kontaktverlust: res.row.kontaktverlust, qualitaet_unsicher: res.row.qualitaet_unsicher,
});
const QUAL_TOL = { korrigiert_anteil_pct: '±0.001', rr_luecken: 'exakt', kontaktverlust: 'exakt', qualitaet_unsicher: 'exakt' };

/** Toleranz je Schlüssel: aus der Datei; Schlüssel ohne Angabe bekommen eine strenge Prüfung */
export function toleranceFor(key, tolTable) {
  if (key === 'stehtest') return parseTolerance(tolTable.stehtest);
  if (tolTable[key]) return parseTolerance(tolTable[key]);
  const strict = {
    anzahl_rr: 'exakt', extraschlag_rr_indizes: 'exakt', messfehler: 'exakt', auswertefenster_s: 'exakt', startdrift: 'exakt',
    ekg_r_zacken: 'exakt', ln_rmssd: '±0.01', rmssd_unkorrigiert: '±1 %', vlf: '±10 %', lfnu: '±1', hfnu: '±1',
    stressindex_wurzel: '±2.5 %', pulstrend_pro_min: '±0.05', atmung_cv_prozent: '±1',
    extraschlag_form: 'exakt', ekg_luecken: 'exakt', ekg_luecken_s: '±0.001', ekg_fehlend_anteil: '±0.0001', frequenz_unsicher: 'exakt', ...QUAL_TOL,
  };
  return strict[key] ? parseTolerance(strict[key]) : null;
}

export function loadExpected(dir) {
  const p = path.join(dir, 'expected_values.json');
  return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null;
}

/** Gehen: Ist-Werte im Format von tools/make_expected.py */
export function walkValues(res) {
  const W = res.walk;
  return {
    study_id: res.study_id, protokoll: 'gehen', anzahl_rr: res.n_rr, extraschlaege: res.art.ectopic.length,
    messfehler: res.art.missed.length + res.art.extra.length, gehdauer_s: W.walk_s, gleichmaessig_ab_s: W.steady_start_s,
    puls_mittel: W.hr_mean, puls_gleichmaessig: W.hr_steady, puls_spitze_10s: W.hr_peak10, puls_je_minute: W.minutes.map((m) => m.hr),
    zeit_ueber_grenze_s: W.time_above_s, puls_ende: W.hr_end, erholung_60s: W.hrr60, erholung_120s: W.hrr120,
    dfa_a1_median: W.alpha_median, dfa_a1_min: W.alpha_min, dfa_a1_anteil_unter_075_prozent: W.alpha_below_share,
    dfa_a1_unabhaengig_unter_075: W.alpha_below_indep,
    schwellenpuls: W.hr_at_thr, schwellenpuls_r2: W.hr_at_thr_r2,
    fenster: W.windows.map((w) => ({ t_mitte_s: w.t_mid, alpha: w.alpha, puls: w.hr, korrigiert_prozent: w.artifact_pct })),
    ...qualValues(res),
  };
}

/** Toleranzen fürs Gehen: aus der Datei, sonst streng (tatsächliche Abweichung liegt unter der Rundung) */
export function walkToleranceFor(key, tolTable) {
  const t = (s) => parseTolerance(s);
  const map = {
    puls_mittel: tolTable.gehen_puls, puls_gleichmaessig: tolTable.gehen_puls, puls_spitze_10s: tolTable.gehen_puls,
    puls_ende: tolTable.gehen_puls, zeit_ueber_grenze_s: tolTable.gehen_zeit_ueber_grenze_s,
    dfa_a1_median: tolTable.gehen_dfa_a1, dfa_a1_min: tolTable.gehen_dfa_a1, schwellenpuls: tolTable.gehen_schwellenpuls,
    erholung_60s: tolTable.erholung, erholung_120s: tolTable.erholung,
    anzahl_rr: 'exakt', extraschlaege: 'exakt', messfehler: 'exakt', gehdauer_s: '±0.05', gleichmaessig_ab_s: 'exakt',
    dfa_a1_anteil_unter_075_prozent: '±0.1', dfa_a1_unabhaengig_unter_075: 'exakt', schwellenpuls_r2: '±0.01', protokoll: 'exakt', ...QUAL_TOL,
  };
  return map[key] ? t(map[key]) : null;
}
