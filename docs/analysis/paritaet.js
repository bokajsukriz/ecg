// Vergleich der JS-Auswertung mit den Sollwerten des Python-Referenzskripts (Format von docs/reference/expected_values.py).
// EINE Implementierung für die Paritätstests (tests/parity) und die Referenz-Nachrechnung (docs/referenz.html).
// Reine Funktionen ohne Browser-/Node-Zugriff; die Toleranzen kommen aus der Sollwert-Datei bzw. von Python (TOLERANZ).

/** "±0.2 /min" → abs 0.2; "±1 %" → rel 0.01; "±1 Prozentpunkt" → abs 1; "exakt" → exact */
export function parseTolerance(s) {
  if (s === 'exakt') return { kind: 'exact' };
  if (/oder beide null/.test(s)) s = s.replace(/\(oder beide null\)/, '');
  const m = /±\s*([\d.]+)\s*(%)?/.exec(s);
  if (!m) throw new Error('Toleranz unbekannt: ' + s);
  return m[2] ? { kind: 'rel', v: Number(m[1]) / 100 } : { kind: 'abs', v: Number(m[1]) };
}

/** Toleranz als Text für Anzeige und Bericht */
export const toleranceText = (t) => (!t ? '–' : t.kind === 'exact' ? 'exakt' : t.kind === 'rel' ? `±${+(t.v * 100).toPrecision(6)} %` : `±${t.v}`);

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
    study_id: res.study_id, anzahl_rr: res.n_rr, ...beatValues(res), extraschlag_rr_indizes: res.art.ectopic, auswertefenster_s: res.window,
    rmssd_unkorrigiert: res.td_raw.rmssd, puls: res.td.puls, mean_rr: res.td.mean_rr, rmssd: res.td.rmssd, ln_rmssd: res.td.ln_rmssd,
    sdnn: res.td.sdnn, pnn50: res.td.pnn50, sd1: res.td.sd1, sd2: res.td.sd2, vlf: res.fd.vlf, lf: res.fd.lf, hf: res.fd.hf,
    lf_hf: res.fd.lf_hf, lfnu: res.fd.lfnu, hfnu: res.fd.hfnu, lf_peak_min: res.fd.lf_peak, hf_peak_min: res.fd.hf_peak,
    stressindex: res.bv.si, stressindex_wurzel: res.bv.si_sqrt, pns_index: res.pns, sns_index: res.sns, dfa_a1: res.dfa,
    deceleration_capacity: res.dc, pulstrend_pro_min: res.trend, atmung_min: n(e.breath_min), atmung_cv_prozent: n(e.breath_cv),
    rsa_bpm: n(e.rsa_bpm), 'kohärenz': n(e.breath_coh), ekg_r_zacken: n(e.n_beats), qrs_ms: n(e.qrs_ms),
    p_welle_sichtbar: n(e.p_visible), startdrift: n(e.start_drift), stehtest: res.stand,
    ekg_luecken: n(e.gap_n), ekg_luecken_s: n(e.gap_s), ekg_fehlend_anteil: n(e.gap_frac),
    frequenz_unsicher: res.row.frequenz_unsicher,
    ...qualValues(res),
  };
}

/** Extraschläge, Fehler und ungeklärte Abstände nach dem Blick ins EKG */
const beatValues = (res) => ({
  extraschlaege: res.row.extraschlaege, messfehler: res.row.messfehler, unklare_abstaende: res.row.unklare_abstaende,
  extraschlag_form: res.ecto_rows.map((x) => x.form), extraschlag_ekg_s: res.ecto_rows.map((x) => (x.ecg_s == null ? null : Math.round(x.ecg_s * 100) / 100)),
});
const BEAT_TOL = { messfehler: 'exakt', unklare_abstaende: 'exakt', extraschlag_form: 'exakt', extraschlag_ekg_s: 'exakt' };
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
    anzahl_rr: 'exakt', extraschlag_rr_indizes: 'exakt', auswertefenster_s: 'exakt', startdrift: 'exakt',
    ekg_r_zacken: 'exakt', ln_rmssd: '±0.01', rmssd_unkorrigiert: '±1 %', vlf: '±10 %', lfnu: '±1', hfnu: '±1',
    stressindex_wurzel: '±2.5 %', pulstrend_pro_min: '±0.05', atmung_cv_prozent: '±1',
    ...BEAT_TOL, ekg_luecken: 'exakt', ekg_luecken_s: '±0.001', ekg_fehlend_anteil: '±0.0001', frequenz_unsicher: 'exakt', ...QUAL_TOL,
  };
  return strict[key] ? parseTolerance(strict[key]) : null;
}

/** Gehen: Ist-Werte im Format von tools/make_expected.py */
export function walkValues(res) {
  const W = res.walk;
  return {
    study_id: res.study_id, protokoll: 'gehen', anzahl_rr: res.n_rr, ...beatValues(res), gehdauer_s: W.walk_s, gleichmaessig_ab_s: W.steady_start_s,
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
    anzahl_rr: 'exakt', extraschlaege: 'exakt', ...BEAT_TOL, gehdauer_s: '±0.05', gleichmaessig_ab_s: 'exakt',
    dfa_a1_anteil_unter_075_prozent: '±0.1', dfa_a1_unabhaengig_unter_075: 'exakt', schwellenpuls_r2: '±0.01', protokoll: 'exakt', ...QUAL_TOL,
  };
  return map[key] ? t(map[key]) : null;
}

/**
 * Eine Auswertung der App (res = analyseRecording) gegen die Sollwerte want einer Aufnahme prüfen (tol = Toleranztabelle).
 * Gibt die Abweichungen zurück: [{ key, js, py, tol, text }] (leer = alles innerhalb der Toleranzen).
 */
export function vergleiche(res, want, tol) {
  const got = actualValues(res);
  const fails = [];
  const fail = (key, js, py, t, text) => fails.push({ key, js, py, tol: toleranceText(t), text: text ?? `${key}: ${JSON.stringify(js)} statt ${JSON.stringify(py)}` });
  const check = (key, js, py, t) => { if (!within(js, py, t)) fail(key, js, py, t); };
  const isWalk = want.protokoll === 'gehen';
  if ((res.kind === 'walk') !== isWalk) { fail('protokoll', res.kind === 'walk' ? 'gehen' : 'ruhe', isWalk ? 'gehen' : 'ruhe', { kind: 'exact' }); return fails; }
  if (isWalk) {
    for (const [k, v] of Object.entries(want)) {
      if (k === 'study_datetime') continue;
      if (k === 'study_id') { if (got.study_id !== v) fail('study_id', got.study_id, v, { kind: 'exact' }, 'study_id'); continue; }
      if (k === 'puls_je_minute') {
        const tp = parseTolerance(tol.gehen_puls);
        if (got[k].length !== v.length) fail(k, got[k].length, v.length, { kind: 'exact' }, `${k}: ${got[k].length} statt ${v.length} Minuten`);
        v.forEach((x, i) => check(`${k}[${i}]`, got[k][i], x, tp));
        continue;
      }
      if (k === 'fenster') {
        const ta = parseTolerance(tol.gehen_fenster.replace(/^.*alpha\s*/, ''));
        if (got[k].length !== v.length) { fail(k, got[k].length, v.length, { kind: 'exact' }, `fenster: ${got[k].length} statt ${v.length}`); continue; }
        v.forEach((w, i) => {
          const g = got[k][i];
          if (g.t_mitte_s !== w.t_mitte_s) fail(`fenster[${i}].t_mitte_s`, g.t_mitte_s, w.t_mitte_s, { kind: 'exact' }, `fenster[${i}].t_mitte_s`);
          check(`fenster[${i}].alpha`, g.alpha, w.alpha, ta);
          check(`fenster[${i}].puls`, g.puls, w.puls, parseTolerance(tol.gehen_puls));
          check(`fenster[${i}].korrigiert_prozent`, g.korrigiert_prozent, w.korrigiert_prozent, { kind: 'abs', v: 0.01 });
        });
        continue;
      }
      const t = walkToleranceFor(k, tol);
      if (!t) { fail(k, got[k], v, null, `${k}: keine Toleranz`); continue; }
      check(k, got[k], v, t);
    }
    return fails;
  }
  for (const [k, v] of Object.entries(want)) {
    if (k === 'study_datetime') continue;
    if (k === 'stehtest') {
      if (v === null) { if (got.stehtest) fail('stehtest', got.stehtest, null, { kind: 'exact' }, 'stehtest: erwartet null'); continue; }
      const t = parseTolerance(tol.stehtest);
      for (const [kk, vv] of Object.entries(v)) check(`stehtest.${kk}`, got.stehtest?.[kk], vv, t);
      continue;
    }
    if (k === 'study_id') { if (got.study_id !== v) fail('study_id', got.study_id, v, { kind: 'exact' }, 'study_id'); continue; }
    // Einordnung Vorhof/Kammer: nur vergleichbar, wenn die App die RR-/EKG-Zuordnung der Referenz (1:1) nutzt
    if (k === 'extraschlag_form' && (res.rr_ecg_map.scale !== 1 || res.rr_ecg_map.lag !== 0)) continue;
    const t = toleranceFor(k, tol);
    if (!t) continue;
    check(k, got[k], v, t);
  }
  return fails;
}

// ---------- Fortschritt der Referenz-Nachrechnung (reine Logik; Speicherung macht referenz.js)

/** Neuer, leerer Lauf. version = Auswertungsversion der App; ein Lauf mit anderer Version wird verworfen. */
export const neuerLauf = (version) => ({ analysis_version: version, werkzeug: WERKZEUG, gestartet: null, ergebnisse: {} });
/** Stand der Nachrechnung selbst: erhöhen, wenn sich ihre Logik ändert; dann werden Aufnahmen mit Fehler erneut geprüft */
export const WERKZEUG = 2;
/** Aktivitäten (Arztbesuch, Haushalt, Sonstiges) und EKG-Aufnahmen wertet nur die App aus; das Referenzskript kennt sie nicht */
export const nurApp = (meta) => ['aktivitaet', 'ekg'].includes(meta.protocol);

/** Gespeicherten Lauf übernehmen, wenn er zur aktuellen Auswertungsversion passt, sonst neu beginnen */
export function laufFuer(gespeichert, version) {
  if (!(gespeichert && gespeichert.analysis_version === version && gespeichert.ergebnisse && typeof gespeichert.ergebnisse === 'object')) return neuerLauf(version);
  if (gespeichert.werkzeug === WERKZEUG) return gespeichert;
  // neuere Nachrechnung: Fehler von früher noch einmal prüfen, übereinstimmende Ergebnisse behalten
  const ergebnisse = Object.fromEntries(Object.entries(gespeichert.ergebnisse).filter(([, e]) => e.status !== 'fehler'));
  return { ...gespeichert, werkzeug: WERKZEUG, ergebnisse };
}

/** Aufnahmen, die geprüft werden sollen: nicht gelöscht, nicht in Aufnahme, älteste zuerst */
export const zuPruefen = (metas) =>
  metas.filter((m) => !m.deleted_at && m.status !== 'recording').sort((a, b) => String(a.started).localeCompare(String(b.started)));

/** Noch offene Aufnahmen (ohne gespeichertes Ergebnis) */
export const offene = (metas, lauf) => zuPruefen(metas).filter((m) => !lauf.ergebnisse[m.id]);

/**
 * Ergebnis einer Aufnahme: jsFehler/pyFehler = Fehlertext oder null, diffs = Abweichungen (nur wenn beide ohne Fehler).
 * status: 'ok' | 'abweichung' | 'fehler'
 */
export function ergebnisZeile(meta, { jsFehler = null, pyFehler = null, diffs = [], nurApp = false, abgelehnt = null }) {
  // nurApp: keine Referenz vorhanden; abgelehnt: App und Python lehnen die Aufnahme beide ab (z. B. zu kurz) – das ist Übereinstimmung
  const status = nurApp ? 'nurApp' : abgelehnt ? 'abgelehnt' : jsFehler || pyFehler ? 'fehler' : diffs.length ? 'abweichung' : 'ok';
  return { started: meta.started, modus: meta.mode || meta.protocol || '', status, jsFehler, pyFehler, diffs, ...(abgelehnt ? { abgelehnt } : {}) };
}

/** Zähler für die Übersicht */
export function zusammenfassung(lauf) {
  const z = { geprueft: 0, ok: 0, abweichung: 0, pyFehler: 0, jsFehler: 0, abgelehnt: 0, nurApp: 0 };
  for (const e of Object.values(lauf.ergebnisse)) {
    z.geprueft++;
    if (e.pyFehler) z.pyFehler++;
    if (e.jsFehler) z.jsFehler++;
    if (e.status === 'ok') z.ok++;
    if (e.status === 'abweichung') z.abweichung++;
    if (e.status === 'abgelehnt') z.abgelehnt++;
    if (e.status === 'nurApp') z.nurApp++;
  }
  return z;
}

/** Wert kurz als Text (Arrays/Objekte gekürzt), für Tabelle und Bericht */
export function kurz(v, max = 60) {
  const s = v === undefined ? '–' : typeof v === 'number' ? String(+v.toPrecision(8)) : v === null ? '–' : typeof v === 'string' ? v : JSON.stringify(v);
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

const zelle = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

/**
 * Bericht als Markdown – ohne Rohdaten, nur Datum, Modus, Kennzahlen und Abweichungen.
 * info: { appVersion, analysisVersion, pyodide, pakete: { name: version }, erzeugt }
 */
export function berichtMarkdown(lauf, info) {
  const z = zusammenfassung(lauf);
  const L = [];
  L.push('# Referenz-Nachrechnung', '');
  L.push(`- App ${info.appVersion}, Auswertung ${info.analysisVersion}`);
  L.push(`- Python-Referenzskript kardio_report.py ${info.referenzVersion || info.analysisVersion} in Pyodide ${info.pyodide}` +
    (info.pakete ? ` (${Object.entries(info.pakete).map(([n, v]) => `${n} ${v}`).join(', ')})` : ''));
  L.push('- Hinweis: Pyodide bringt andere Paketversionen mit als `tools/requirements-reference.txt`; kleine Rundungsunterschiede sind möglich.');
  if (info.erzeugt) L.push(`- Erstellt: ${info.erzeugt}`);
  L.push('', '## Übersicht', '');
  L.push(`- geprüft: ${z.geprueft}`, `- übereinstimmend: ${z.ok}`, `- abweichend: ${z.abweichung}`, `- Fehler in Python: ${z.pyFehler}`, `- Fehler in JS (App): ${z.jsFehler}`,
    `- von beiden abgelehnt (z. B. zu kurz): ${z.abgelehnt}`, `- nicht vergleichbar (Aktivität oder EKG, nur in der App): ${z.nurApp}`);
  const eintraege = Object.values(lauf.ergebnisse).sort((a, b) => String(a.started).localeCompare(String(b.started)));
  const abw = eintraege.filter((e) => e.status === 'abweichung');
  if (abw.length) {
    L.push('', '## Abweichungen', '', '| Datum | Modus | Kennzahl | App | Python | Toleranz |', '|---|---|---|---|---|---|');
    for (const e of abw) for (const d of e.diffs) L.push(`| ${zelle(String(e.started).slice(0, 16).replace('T', ' '))} | ${zelle(e.modus)} | ${zelle(d.key)} | ${zelle(kurz(d.js))} | ${zelle(kurz(d.py))} | ${zelle(d.tol)} |`);
  }
  const err = eintraege.filter((e) => e.jsFehler || e.pyFehler);
  if (err.length) {
    L.push('', '## Fehler', '', '| Datum | Modus | Wo | Meldung |', '|---|---|---|---|');
    for (const e of err) {
      if (e.pyFehler) L.push(`| ${zelle(String(e.started).slice(0, 16).replace('T', ' '))} | ${zelle(e.modus)} | Python | ${zelle(kurz(e.pyFehler, 200))} |`);
      if (e.jsFehler) L.push(`| ${zelle(String(e.started).slice(0, 16).replace('T', ' '))} | ${zelle(e.modus)} | App (JS) | ${zelle(kurz(e.jsFehler, 200))} |`);
    }
  }
  if (!abw.length && !err.length) L.push('', 'Alle geprüften Aufnahmen stimmen innerhalb der Toleranzen überein.');
  return L.join('\n') + '\n';
}
