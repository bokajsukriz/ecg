// Gesamtauswertung einer Aufnahme, entspricht analyse() in reference/kardio_report.py (ohne Grafiken/Verlauf).
import { F, isNum, max, min, cumsum, median } from './num.js';
import { hrRiseFor, orthoBp, cleanBp } from './orthostase.js';
import { leanTest } from './stehtest.js';
import { rhythmCheck, RHYTHM_MSG, findRuns, findPauses, heartPauseMsg, runMsg, PAUSE_MS, PAUSE_REL } from './rhythm.js';
import { checkedRr, detrendRr, timeDomain, spectrum, freqGate, freqMsg, baevsky, pnsSns, dfaAlpha1, decelerationCapacity, hrTrend, analysisWindow, standTest, standTime, quality, qualityMsg, gapMask, GAP_RR_MS } from './hrv.js';
import { ecgAnalysis, estimateRrEcgMap, ecgSlots, ecgWindow, ECG_GAP_MAX_FRAC } from './ecg.js';
import { fmt, signed, zword, f0, fmtDur } from './format.js';
import { walkAnalysis, walkMessages, walkSummary, walkEndOf, isWalk, movingEctopic, walkNoise, noisyMsg, pausesOf, pauseMsg, artFrom, startNote } from './walk.js';
import { judgeBeats, ectoText, restText } from './beatcheck.js';
import { hubSummary } from '../live.js';
import { blockResult } from '../resonance.js';
import { pacedFollow, pacedVerdict } from '../paced.js';
import { sitResult } from '../phonepulse.js';
import { analyseEkg } from './ekg.js';

/** Bei jeder Änderung an einer Definition erhöhen: gespeicherte Auswertungen werden dann neu berechnet. */
export const ANALYSIS_VERSION = '3.13.0';
export const REFERENCE = 'kardio_report.py Version 3.4';
export const SLOW_BREATH = 9.0;
/** Mayer-Hinweis nur bei einem echten LF-Gipfel: ab 4,5/min (darunter eher langsame Drift) und mindestens 3-mal über dem Median des LF-Bands */
export const MAYER_MIN = 4.5, MAYER_REL = 3;
export const POTS_HINT = 30;
/** Klartext-Sätze, die nur Werte der Ergebnis-Kacheln wiederholen (RMSSD mit PNS/Stressindex, Atmung im normalen Bereich,
 *  Anstieg im Stehtest); die Ergebnisseite und der Bericht blenden sie neben den Kacheln aus. Muss zu den Sätzen unten passen. */
export const TILE_REPEATS = [/^RMSSD \d+ ms \(Schlag-zu-Schlag-Schwankung, vor allem vom Vagus gesteuert\) liegt /, /^Atmung etwa \d+\/min, im normalen Bereich/, /^Stehtest: Anstieg /];
export const repeatsTile = (m) => TILE_REPEATS.some((re) => re.test(m));
export const HUB_NOTE = 'Nicht mit Ruhewerten vergleichen; langsames Atmen verschiebt die Schwankung ins LF-Band und erhöht RMSSD.';

export const HIST_COLS = ['study_id', 'datum', 'uhrzeit', 'lage', 'kontext', 'notiz', 'dauer_s', 'puls', 'rmssd', 'ln_rmssd',
  'sdnn', 'pnn50', 'lf', 'hf', 'lf_hf', 'atmung_min', 'extraschlaege', 'messfehler', 'pns_index',
  'sns_index', 'stressindex', 'dfa_a1', 'rsa_bpm', 'puls_liegend', 'anstieg_1min', 'anstieg_3min',
  'anstieg_5min', 'anstieg_10min', 'befinden', 'garmin_nacht_hrv', 'protokoll', 'strecke',
  'gehen_dauer_s', 'gehen_puls_gleichmaessig', 'gehen_puls_spitze', 'gehen_zeit_ueber_grenze_s',
  'gehen_dfa_a1_median', 'gehen_dfa_a1_min', 'gehen_schwellenpuls', 'erholung_60s', 'erholung_120s'];
/** Neue Spalten, hinten angehängt */
export const EXTRA_COLS = ['quelle', 'qualitaet', 'rohdaten', 'symptome', 'mahlzeit_2h', 'koffein', 'einschwingen_s',
  'stressindex_wurzel', 'bremsfaehigkeit', 'pulstrend', 'kohaerenz', 'atmung_cv', 'qrs_ms', 'p_welle', 'unruhiger_start',
  'kontaktverlust', 'luecken', 'hintergrund', 'erholung_haltung', 'pulsgrenze', 'analysis_version',
  // ab 3.1: Messmodus der App, Aktivität, Atemübung
  'modus', 'aktivitaet', 'aktiv_dauer_s', 'aktiv_puls_spitze', 'aktiv_zeit_ueber_grenze_s', 'atemuebung',
  // ab 3.2: Ende der Erholung beim Gehen, Atemübung mit Taktgeber
  'erholung_puls_60s', 'erholung_rmssd_60s', 'puls_hub_takt', 'puls_hub_vorher',
  // ab 3.3: EKG-Lücken, Datenqualität im Auswertefenster, Dauer des Stehtests, unsichere Frequenzwerte
  'ekg_luecken', 'ekg_luecken_s', 'korrigiert_anteil_pct', 'rr_luecken', 'qualitaet_unsicher', 'stehtest_min',
  'frequenz_unsicher',
  // ab 3.6: Puls im Stehtest, Mittel der letzten 3 min (Vergleich mit der Erholung im Stehen nach dem Gehen)
  'puls_stehen_letzte3',
  // ab 3.11: Extraschläge im EKG nachgesehen, Form und ungeklärte Abstände
  'extraschlaege_kammer', 'extraschlaege_vorhof', 'unklare_abstaende'];

/** Messmodus aus study_meta (mode), für ältere Aufnahmen aus dem Protokoll abgeleitet */
export function modeOf(meta) {
  if (meta.mode) return meta.mode;
  const p = meta.protocol; if (p === 'ekg') return p;
  return p === 'gehen' || p === 'aktivitaet' ? 'aktivitaet' : p === 'uebung' ? 'atemuebung' : p === 'stehtest' ? 'morgen' : 'ruhe';
}

/** Ortszeit-Teile für ein ISO-Datum */
export function localParts(iso, timeZone) {
  const d = new Date(iso);
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(d).map((x) => [x.type, x.value]));
  return { datum: `${p.year}-${p.month}-${p.day}`, uhrzeit: `${p.hour}:${p.minute}`, hour: Number(p.hour) };
}
export const autoContext = (hour) => (hour < 11 ? 'morgens' : hour >= 18 ? 'abends' : 'tagsueber');

const sub = (a, idx) => idx.map((i) => a[i]);
/** Beschwerden, Abbruchgrund und Blutdruck des Stehtests als Text für verlauf.csv */
const standExport = (meta) => ({
  stehtest_beschwerden_vorher: (meta.stand_symptoms_before || []).join('; '), stehtest_beschwerden: (meta.stand_symptoms_during || []).join('; '),
  stehtest_beschwerden_danach: (meta.stand_symptoms_after || []).join('; '), stehtest_abbruch: meta.stand_abort || '',
  blutdruck: cleanBp(meta.orthostatic_bp).map((b) => `${b.min === -1 ? 'liegend Anfang' : b.min === 0 ? 'liegend Ende' : `${b.min} min`} ${b.sys}/${b.dia}`).join('; '),
});
/** Auffälliger Ruhepuls im Liegen oder Sitzen (Grenzen vorsichtig gewählt, keine Diagnose) */
export const REST_HIGH = 100, REST_LOW = 45;
export function restPulseMsg(hr, lage, protocol) {
  if (protocol === 'uebung' || !['liegend', 'sitzend'].includes(lage) || !(hr > REST_HIGH || hr < REST_LOW)) return null;
  return hr > REST_HIGH
    ? `Ruhepuls ${f0(hr)}/min ist ungewöhnlich hoch. Nach 10 Minuten Ruhe wiederholen. Bleibt er über ${REST_HIGH}, ärztlich abklären lassen.`
    : `Ruhepuls ${f0(hr)}/min ist niedrig. Bei Trainierten oder mit Betablockern kann das normal sein. Mit Schwindel oder Schwäche ärztlich abklären lassen.`;
}
const nzv = (v) => (isNum(v) ? v : null);
/** Qualitätsfelder der Ergebniszeile; kontaktverlust = Schläge ohne Hautkontakt im Fenster */
const qualRow = (q) => ({ korrigiert_anteil_pct: nzv(q.korrigiert_anteil_pct), rr_luecken: nzv(q.rr_luecken), kontaktverlust: q.kontaktverlust, qualitaet_unsicher: q.qualitaet_unsicher });
/** Zählung im EKG (judgeBeats) als Ergebnisfelder; ohne EKG bleibt die Form leer */
const beatRow = (J) => ({ extraschlaege: J.rows.length, messfehler: J.errors.length, unklare_abstaende: J.unclear.length,
  extraschlaege_kammer: J.has_ecg ? J.by.kammer : null, extraschlaege_vorhof: J.has_ecg ? J.by.vorhof : null });
/** Im EKG bestätigte Pausen ab PAUSE_MS (kürzere sind nur längere Abstände) */
const longPauses = (J, rr) => { const m = median(rr.rr_ms); return J.pauses.filter((i) => rr.rr_ms[i] >= PAUSE_MS && rr.rr_ms[i] >= PAUSE_REL * m).map((i) => ({ i, t: rr.t_ms[i] / 1000, s: rr.rr_ms[i] / 1000, state: 'pause' })); };
/** Gehen und Aktivität: auffällige Abstände im EKG nachsehen und erst danach über Störungen urteilen */
function moveBeats(rec, art, W, idx) {
  const J = judgeBeats(rec, art, { from: W.start_idx, rrEcto: walkNoise(W, art, idx).many ? [] : movingEctopic(art) });
  const pauses = longPauses(J, rec.rr), pm = heartPauseMsg(pauses);
  return { J, pauses, noise: walkNoise(W, art, idx, J), msgs: [ectoText(J), ...(pm ? [pm] : []), ...restText(J, J.pauses.length - pauses.length)] };
}
const allIdx = (rr) => Array.from({ length: rr.rr_ms.length }, (_, i) => i);
/** Roh-RR und korrigierte Indizes für den 30:15-Quotienten */
const rawFor = (rr, art) => ({ t_ms: rr.t_ms, rr_ms: rr.rr_ms, flagged: new Set([...art.ectopic, ...art.missed, ...art.extra, ...art.longshort, ...(art.contact || [])]) });
/** Pulsgrafik aus den Roh-RR: Signallücken (RR über GAP_RR_MS) und Schläge vor from_s werden nicht gezeichnet (null unterbricht die Linie) */
export function hrPlot(rr, fromS = 0) {
  const t = [], hr = [];
  for (let i = 0; i < rr.rr_ms.length; i++) {
    const ti = rr.t_ms[i] / 1000;
    t.push(ti); hr.push(rr.rr_ms[i] > GAP_RR_MS || ti - rr.rr_ms[i] / 1000 < fromS - 1e-9 ? null : 60000 / rr.rr_ms[i]);
  }
  const v = hr.filter((x) => x != null);
  return { hr: { t, hr }, hr_range: v.length ? [Math.min(...v), Math.max(...v)] : [NaN, NaN] };
}

/**
 * rec: { meta, rr: {t_ms, rr_ms, contact_*}, ecg: {ecg_uV}|null }
 * opts: { timeZone, age } (Alter nur für die Pulsschwelle im Stehtest)
 */
export function analyseRecording(rec, { timeZone, age = null } = {}) {
  const { meta, rr } = rec;
  const tz = timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin';
  const when = localParts(meta.study_datetime, tz);
  const lage = meta.posture || 'liegend';
  const kontext = meta.context || autoContext(when.hour);
  const notiz = meta.note || '';
  const standAt = standTime(meta, rec.markers);

  if (meta.protocol === 'ekg') return analyseEkg(rec, { when, kontext, notiz, tz, version: ANALYSIS_VERSION, row: Object.fromEntries([...HIST_COLS, ...EXTRA_COLS].map((c) => [c, null])) });
  if (rr.rr_ms.length < 30) throw new Error('Zu wenige Herzschläge für eine Auswertung');
  const { art, rrClean } = checkedRr(rr);
  if (isWalk(meta)) return analyseWalk(rec, { art, rrClean, when, kontext, notiz, tz });
  if (meta.protocol === 'aktivitaet') return analyseActivity(rec, { art, rrClean, when, kontext, notiz, tz });
  const gmask = gapMask(rr, rrClean);
  const stand = standAt != null ? standTest(rrClean, standAt, 600, gmask) : null;
  const win = analysisWindow(meta, rr, rrClean, standAt);
  if (win.seg.length < 30) throw new Error('Auswertefenster zu kurz (weniger als 30 Schläge)');
  const tdRaw = timeDomain(win.raw.rr_ms);
  // Zeitbereich (SDNN, RMSSD, SD1/SD2) und Stressindex aus der bereinigten, NICHT trendbereinigten Folge: Die Normwerte
  // (Nunan 2010, Baevsky) stammen aus unbereinigten Kurzzeitmessungen; die Trendbereinigung (λ = 500) verkleinert SDNN
  // und die Spannweite MxDMn deutlich und verdoppelte den Stressindex (Audit, doku/AUDIT.md). Spektrum, α1 und
  // Bremsfähigkeit nutzen weiter die trendbereinigte Folge (Kubios).
  const seg = detrendRr(win.seg);
  const td = timeDomain(win.seg);
  const sp = spectrum(seg, 4.0, win.seg), f = sp.f, p = sp.p;
  const winLen = win.seg.reduce((a, b) => a + b, 0) / 1000;
  const bv = baevsky(win.seg);
  const { pns, sns } = pnsSns(td, bv.si_sqrt);
  const dfa = dfaAlpha1(seg);
  const dc = decelerationCapacity(seg);
  // Pulstrend aus der bereinigten Folge: ein einzelner verpasster oder doppelter Schlag verfälscht die Regression sonst
  const trend = hrTrend(cumsum(win.seg), win.seg);

  const fs = Number(meta.ecg_sampling_rate_estimated_hz || meta.ecg_sampling_rate_hz || 130);
  let ecgres = null, ecgError = null, ecgPos = null;
  if (rec.ecg && rec.ecg.ecg_uV.length) {
    const slots = ecgSlots(rec.ecg, Number(meta.ecg_sampling_rate_hz || 130));
    ecgPos = Float64Array.from(slots, (k) => k / fs);
    const w = ecgWindow(rec.ecg, slots, win.settle, win.end, fs);
    if (w.x.length > fs * 60) {
      try { ecgres = ecgAnalysis(w.x, fs, w.pos); ecgres.offset_s = w.offset; }
      catch (e) { ecgError = e.message; ecgres = null; }
    }
  }
  const rrMap = estimateRrEcgMap(rr, ecgres, fs);
  const J = judgeBeats(rec, art);
  const breath = ecgres ? ecgres.breath_min : NaN;
  // Bei getaktetem Atmen schwankt der Puls absichtlich stark: dort keine Rhythmusprüfung
  const rhythm = meta.protocol === 'uebung' ? null : rhythmCheck(win.raw.rr_ms), irregular = !!rhythm?.irregular;
  // Pausen: lange Abstände der ganzen Aufnahme im EKG nachsehen. Bestätigte zählen nicht als Erkennungsfehler oder Signallücke
  const pauses = findPauses(rr, ecgres ? rec.ecg.ecg_uV : [], ecgPos || [], fs, rrMap), sure = longPauses(J, rr);
  for (const p of sure) { const q = pauses.find((x) => x.i === p.i); if (q) q.state = 'pause'; else pauses.push(p); }
  const isPause = new Set(pauses.filter((p) => p.state === 'pause').map((p) => p.i));
  for (const k of ['errors', 'unclear', 'pauses']) J[k] = J[k].filter((i) => !isPause.has(i));
  J.unclear_rows = J.unclear_rows.filter((x) => !isPause.has(x.i));
  const runs = rhythm && !irregular ? findRuns(Array.from(rr.rr_ms)) : [];
  const nEcto = J.rows.length, nErr = J.errors.length;
  // Signallücken in der Stehphase zählen in rr_luecken mit (das Auswertefenster endet vor dem Aufstehen)
  const standIdx = stand ? allIdx(rr).filter((i) => rr.t_ms[i] / 1000 > standAt && rr.t_ms[i] / 1000 - rr.rr_ms[i] / 1000 < standAt + 600) : null;
  const qual = quality(rr, meta, art, win.rawIdx, standIdx);
  const fd = freqGate(sp.fd, winLen, qual.korrigiert_anteil_pct);
  // Bei gemessener Atmung unter 9/min liegt die Atemschwankung im LF-Band: LF/HF und die normierten Anteile sind dann
  // kein Maß für Sympathikus/Vagus und werden nicht ausgegeben (Billman 2013; Task Force 1996)
  fd.atmung_langsam = Number.isFinite(breath) && breath < SLOW_BREATH ? 1 : 0;
  if (fd.atmung_langsam) { fd.lf_hf = NaN; fd.lfnu = NaN; fd.hfnu = NaN; }

  // ---------------- Klartext (wie „Auf einen Blick“)
  const msgs = [];
  if (irregular) msgs.push(RHYTHM_MSG);
  for (const m of [heartPauseMsg(pauses), runMsg(runs, rr.t_ms), restPulseMsg(td.puls, lage, meta.protocol)]) if (m) msgs.push(m);
  msgs.push((irregular ? `${nEcto} Abstände mit Extraschlag-Muster; bei so unregelmäßiger Folge nicht sicher als Extraschläge zu werten.` : ectoText(J, ` (ohne Korrektur: RMSSD ${f0(tdRaw.rmssd)} statt ${f0(td.rmssd)} ms)`)) +
    (ecgres && ecgres.p_visible ? ' P-Welle im Mittelschlag sichtbar (Vorhoferregung erkennbar; keine Rhythmusdiagnose).'
      : ecgres ? ' Die P-Welle ist je nach Gurtlage und Haltung, im Liegen oft, zu klein für eine sichere Erkennung.' : ''));
  msgs.push(...restText(J));
  // bestätigte Pausen über GAP_RR_MS sind keine Lücke im Pulssignal
  const longPause = pauses.filter((p) => isPause.has(p.i) && p.s * 1000 > GAP_RR_MS && win.rawIdx.includes(p.i)).length;
  const qm = qualityMsg({ ...qual, rr_luecken: qual.rr_luecken - longPause, luecken_fenster: qual.luecken_fenster - longPause });
  if (qm && !/eingeschränkt: \./.test(qm)) msgs.push(qm);
  const rmssdTxt = `RMSSD ${f0(td.rmssd)} ms (Schlag-zu-Schlag-Schwankung, vor allem vom Vagus gesteuert)`;
  // langsames Atmen (Atemübung): kein Vergleich mit Ruhewerten Gesunder
  if (irregular) msgs.push(`${rmssdTxt}: wegen der unregelmäßigen Folge nicht deutbar.`);
  else msgs.push(meta.protocol === 'uebung' ? `${rmssdTxt}; PNS-Index ${signed(pns, 1)}, Stressindex ${f0(bv.si)}.`
    : `${rmssdTxt} liegt ${zword((td.rmssd - 42) / 15)} gesunder Erwachsener (Bezug nicht nach Alter getrennt); PNS-Index ${signed(pns, 1)}, Stressindex ${f0(bv.si)}.`);
  if (!rec.ecg || !rec.ecg.ecg_uV.length) msgs.push('Keine EKG-Aufnahme: Atmung nicht bestimmbar; LF/HF daher nur eingeschränkt deutbar.');
  else if (Number.isNaN(breath)) msgs.push('Atmung aus dem EKG nicht sicher bestimmbar; LF/HF daher nur eingeschränkt deutbar.');
  else if (breath < SLOW_BREATH) msgs.push(`Atmung etwa ${f0(breath)}/min, also langsamer als 9/min. Die Atemschwankung fällt ins LF-Band; LF/HF wird deshalb nicht angezeigt.`);
  else if (breath < 10.5) msgs.push(`Atmung etwa ${fmt(breath, 1)}/min, knapp über der Grenze von 9/min. Ein Teil der Atemschwankung rutscht ins LF-Band; LF/HF${Number.isNaN(fd.lf_hf) ? '' : ` (${fmt(fd.lf_hf, 1)})`} fällt dadurch zu hoch aus.`);
  else msgs.push(`Atmung etwa ${f0(breath)}/min, im normalen Bereich${Number.isNaN(fd.lf_hf) ? '.' : `; LF/HF ${fmt(fd.lf_hf, 1)}.`}`);
  if (ecgres && !Number.isNaN(ecgres.rsa_bpm)) msgs.push(`Im Atemtakt schwankt dein Puls um etwa ${f0(ecgres.rsa_bpm)} Schläge/min.`);
  const dur = Number(meta.actual_duration_seconds || 0), planned = Number(meta.planned_duration_seconds || 0);
  msgs.push(...freqMsg(winLen, qual.korrigiert_anteil_pct, planned, dur));
  if (Math.abs(trend) >= 1) msgs.push(`Der Puls ${trend < 0 ? 'sank' : 'stieg'} während der Messung um etwa ${f0(Math.abs(trend))}/min pro Minute – ` +
    (trend < 0 ? 'du warst vermutlich noch nicht ganz zur Ruhe gekommen.' : 'du wurdest vermutlich eher unruhiger.'));
  if (stand) {
    const rises = [3, 5, 10].map((m) => [m, stand[`anstieg_${m}min`]]).filter(([, v]) => !Number.isNaN(v));
    if (rises.length) {
      const lo = f0(Math.min(...rises.map(([, v]) => v))), hi = f0(Math.max(...rises.map(([, v]) => v)));
      const span = lo === hi ? lo : `${lo}–${hi}`;
      msgs.push(rises.length === 1 ? `Stehtest: Anstieg ${span} Schläge/min nach ${rises[0][0]} Minuten Stehen.`
        : `Stehtest: Anstieg ${span} Schläge/min von Minute ${rises[0][0]} bis ${rises[rises.length - 1][0]}.`);
    }
  }
  // zusätzliche Hinweise (in der Referenz in den Abschnitten „Frequenzanalyse“ und „Datenqualität“)
  const mayer = !Number.isNaN(breath) && breath >= 10.5 && fd.lf >= fd.hf * 0.8 && fd.lf_peak >= MAYER_MIN && fd.lf_peak < SLOW_BREATH && fd.lf_peak_rel >= MAYER_REL;
  const border = !Number.isNaN(breath) && breath >= SLOW_BREATH && breath < 10.5;
  const qn = qualityNotes(meta, rr, win.rawIdx);
  const contactLost = qn.contactLost, gaps = qn.gaps, bg = qn.bg;
  // Atemübung mit Takt: Puls-Hub je Atemzyklus (Spezifikation 2.5)
  let hub = null, paced = null;
  const pStart = Number(meta.pacer_start_seconds), pIn = Number(meta.pacer_inhale_s), pEx = Number(meta.pacer_exhale_s);
  if (meta.protocol === 'uebung' && Number.isFinite(pStart) && pIn > 0 && pEx > 0) {
    hub = hubSummary(F(rr.rr_ms), pStart, pIn + pEx);
    hub.inhale_s = pIn; hub.exhale_s = pEx; hub.start_s = pStart;
    const follow = pacedFollow(F(rr.rr_ms), pStart, pIn + pEx);
    paced = { follow, verdict: pacedVerdict(follow, { cycleS: pIn + pEx, breath: isNum(breath) ? breath : null, disconnects: Number(meta.disconnects) || 0, extra: J.extra.length / rr.rr_ms.length }) };
    if (hub.during != null) msgs.push(`Puls-Hub im Takt ${fmt(pIn, Number.isInteger(pIn) ? 0 : 1)}/${fmt(pEx, Number.isInteger(pEx) ? 0 : 1)}: im Median ${fmt(hub.during, 1)} Schläge/min je Atemzug` +
      (hub.before != null ? ` (vorher ohne Takt ${fmt(hub.before, 1)}).` : '.'));
    msgs.push(HUB_NOTE);
  }

  const notes = [];
  if (mayer) notes.push('Der LF-Gipfel liegt nicht bei deiner Atemfrequenz. Das sind vermutlich Blutdruck-Regelwellen (Mayer-Wellen), die bei Kreislaufbelastung, im Stehen oder nach dem Essen stärker werden.');
  if (ecgres && ecgres.start_drift) notes.push('Unruhiger Start: Das Signal war in den ersten Sekunden stark verschoben. Gurt vor dem Start 1–2 Minuten einschwingen lassen.');
  notes.push(...qn);
  if (ecgres && ecgres.gap_n) {
    notes.push(`EKG-Lücken im Auswertefenster: ${ecgres.gap_n}, zusammen ${fmt(ecgres.gap_s, 1)} s. Atmung, Puls-Hub und Form der Extraschläge stammen nur aus lückenlosen Abschnitten` +
      (ecgres.gap_frac > ECG_GAP_MAX_FRAC ? `; es fehlen ${fmt(100 * ecgres.gap_frac)} % des EKG, Atmung und Puls-Hub sind deshalb nicht bestimmbar.` : '.'));
  }
  const open = pauses.filter((p) => p.state === 'offen' && p.s * 1000 <= GAP_RR_MS && !J.unclear.includes(p.i));
  if (open.length) notes.push(`${open.length === 1 ? 'Ein langer Abstand' : `${open.length} lange Abstände`} zwischen zwei Herzschlägen (bis ${fmt(Math.max(...open.map((p) => p.s)), 1)} s): Ob das eine Pause oder eine Störung war, lässt sich ohne brauchbares EKG nicht sagen.`);
  if (standIdx) {
    const lg = standIdx.filter((i) => rr.rr_ms[i] > GAP_RR_MS && !isPause.has(i));
    if (lg.length) notes.push(`Signallücke im Stehen: ${lg.length === 1 ? `${fmt(rr.rr_ms[lg[0]] / 1000, 1)} s` : `${lg.length}-mal, zusammen ${fmt(lg.reduce((p, i) => p + rr.rr_ms[i], 0) / 1000, 1)} s`} ohne Pulssignal (Gurt hat keine Schläge gemeldet). Diese Zeit zählt nicht in die Stehtest-Werte.`);
  }
  if (stand && meta.protocol === 'stehtest') {
    if (!(stand.stehtest_min >= 10)) notes.push('Stehtest kürzer als 10 Minuten: Übliche Kriterien beziehen sich auf 10 Minuten Stehen.');
  }

  const trendTxt = Math.abs(trend) < 1 ? 'stabil, du warst vermutlich zur Ruhe gekommen'
    : trend < 0 ? 'fallend: am Anfang vermutlich noch nicht ganz ruhig; nächstes Mal 1–2 Minuten länger warten' : 'steigend: vermutlich unruhiger geworden oder Bewegung';

  const nz = (v) => (isNum(v) ? v : null);
  const row = {
    study_id: meta.study_id, datum: when.datum, uhrzeit: when.uhrzeit, lage, kontext, notiz, dauer_s: nz(meta.actual_duration_seconds),
    puls: td.puls, rmssd: td.rmssd, ln_rmssd: td.ln_rmssd, sdnn: td.sdnn, pnn50: td.pnn50, lf: nz(fd.lf), hf: nz(fd.hf), lf_hf: nz(fd.lf_hf),
    atmung_min: nz(breath), ...beatRow(J), pns_index: nz(pns), sns_index: nz(sns), stressindex: nz(bv.si), dfa_a1: nz(dfa),
    rsa_bpm: ecgres ? nz(ecgres.rsa_bpm) : null,
    puls_liegend: stand ? nz(stand.puls_liegend) : null,
    anstieg_1min: stand ? nz(stand.anstieg_1min) : null, anstieg_3min: stand ? nz(stand.anstieg_3min) : null,
    anstieg_5min: stand ? nz(stand.anstieg_5min) : null, anstieg_10min: stand ? nz(stand.anstieg_10min) : null,
    stehtest_min: stand ? nz(stand.stehtest_min) : null, puls_stehen_letzte3: stand ? nz(stand.puls_letzte3) : null,
    befinden: nz(meta.wellbeing_0_10), garmin_nacht_hrv: nz(meta.garmin_night_hrv_ms),
    // angehängt
    protokoll: meta.protocol || (standAt != null ? 'stehtest' : 'ruhe'), strecke: '',
    gehen_dauer_s: null, gehen_puls_gleichmaessig: null, gehen_puls_spitze: null, gehen_zeit_ueber_grenze_s: null,
    gehen_dfa_a1_median: null, gehen_dfa_a1_min: null, gehen_schwellenpuls: null, erholung_60s: null, erholung_120s: null,
    quelle: meta.source || meta.app || '', qualitaet: '', rohdaten: 1,
    symptome: Array.isArray(meta.symptoms) ? meta.symptoms.join('; ') : '', mahlzeit_2h: meta.meal_last_2h ?? null, koffein: meta.caffeine ?? null,
    modus: modeOf(meta), atemuebung: meta.breathing_pattern || null,
    einschwingen_s: win.settle, stressindex_wurzel: nz(bv.si_sqrt), bremsfaehigkeit: nz(dc), pulstrend: trend,
    kohaerenz: ecgres ? nz(ecgres.breath_coh) : null, atmung_cv: ecgres ? nz(ecgres.breath_cv) : null,
    qrs_ms: ecgres ? nz(ecgres.qrs_ms) : null, p_welle: ecgres ? (ecgres.p_visible ? 1 : 0) : null,
    unruhiger_start: ecgres ? (ecgres.start_drift ? 1 : 0) : null, kontaktverlust: contactLost, luecken: gaps, hintergrund: bg,
    erholung_haltung: null, pulsgrenze: null, analysis_version: ANALYSIS_VERSION,
    puls_hub_takt: hub ? nz(hub.during) : null, puls_hub_vorher: hub ? nz(hub.before) : null,
    ekg_luecken: ecgres ? ecgres.gap_n : null, ekg_luecken_s: ecgres ? ecgres.gap_s : null,
    ...qualRow(qual), frequenz_unsicher: fd.unsicher, rhythmus_unregelmaessig: rhythm ? (irregular ? 1 : 0) : null,
    pausen: isPause.size, laengste_pause_s: isPause.size ? Math.max(...pauses.filter((p) => isPause.has(p.i)).map((p) => p.s)) : null, schnelle_serien: rhythm ? runs.length : null,
    ...(stand ? standExport(meta) : {}),
  };

  // Daten für Grafiken (kompakt)
  const hp = hrPlot(rr);
  const specIdx = []; for (let k = 0; k < f.length; k++) if (f[k] >= 0.033 && f[k] <= 0.45) specIdx.push(k);
  let rsaPlot = null;
  if (ecgres && !Number.isNaN(breath)) {
    const tg = ecgres.edr_t, t0 = tg[tg.length - 1] - tg[0] > 120 ? tg[0] + 60 : tg[0];
    const idx = []; for (let i = 0; i < tg.length; i++) if (tg[i] >= t0 && tg[i] < t0 + 40) idx.push(i);
    rsaPlot = { t: sub(tg, idx).map((v) => v - t0), edr: sub(ecgres.edr, idx), hr: sub(ecgres.hr_g, idx), t0: t0 + (ecgres.offset_s || 0) };
  }
  const ecgSummary = ecgres ? {
    n_beats: ecgres.n_beats, p_amp: ecgres.p_amp, p_ms: ecgres.p_ms, p_visible: ecgres.p_visible, p_snr: ecgres.p_snr, r_amp: ecgres.r_amp,
    qrs_on: ecgres.qrs_on, qrs_off: ecgres.qrs_off, qrs_ms: ecgres.qrs_ms, start_drift: ecgres.start_drift,
    breath_min: nz(ecgres.breath_min), breath_raw_min: ecgres.breath_raw_min, breath_prom: ecgres.breath_prom, breath_coh: ecgres.breath_coh, breath_coh_nseg: ecgres.breath_coh_nseg,
    breath_cv: nz(ecgres.breath_cv), rsa_bpm: nz(ecgres.rsa_bpm), n_breaths: ecgres.n_breaths,
    gap_n: ecgres.gap_n, gap_s: ecgres.gap_s, gap_frac: ecgres.gap_frac,
    median_t: Array.from(ecgres.median_t), median: Array.from(ecgres.median),
  } : null;

  return {
    analysis_version: ANALYSIS_VERSION, reference: REFERENCE, computed: new Date().toISOString(), timeZone: tz,
    kind: 'rest', study_id: meta.study_id, row, td, td_raw: tdRaw, fd, bv, pns, sns, dfa: nz(dfa), dc: nz(dc), trend, trend_txt: trendTxt,
    stand, stand_at: standAt, lean: stand ? leanTest({ rrClean, standAt, stand, bpList: meta.orthostatic_bp, rmssdLie: td.rmssd, raw: rawFor(rr, art), mask: gmask, limit: hrRiseFor(age), morning: kontext === 'morgens',
      sym: { before: meta.stand_symptoms_before, during: meta.stand_symptoms_during, after: meta.stand_symptoms_after }, abort: meta.stand_abort || null }) : null, bp: stand ? orthoBp(meta.orthostatic_bp, stand, hrRiseFor(age)) : null, window: [win.settle, Number.isFinite(win.end) ? win.end : null], fs,
    art, beats: J, ecto_rows: J.rows, rr_ecg_map: rrMap, n_rr: rr.rr_ms.length, rhythm, pauses, runs, msgs, notes, mayer, border, ecg: ecgSummary, ecg_error: ecgError, hub, paced,
    ...(meta.phone_compare ? { vergleich: { ...sitResult(F(rr.rr_ms), meta.phone_compare, { reason: meta.recording_reason, disconnects: Number(meta.disconnects) || 0 }), steps: meta.phone_compare.steps } } : {}),
    ...(meta.resonance ? { resonanz: blockResult(F(rr.rr_ms), meta.resonance, { reason: meta.recording_reason, disconnects: Number(meta.disconnects) || 0, extra: J.extra.length }) } : {}),
    quality: { n: rr.rr_ms.length, gaps, err: nErr, trend, drift: ecgres ? ecgres.start_drift : false, contact_lost: contactLost, ...qualRow(qual) },
    plot: {
      hr: hp.hr,
      spec: { f: sub(f, specIdx), p: sub(p, specIdx) },
      poinc: Array.from(seg),
      rsa: rsaPlot,
      hr_range: hp.hr_range,
    },
  };
}

/** Live-Hinweise (Marker alarm_alpha1 / alarm_puls) aus markers.csv; t in Sekunden auf der RR-Achse */
export function alarmsOf(markers) {
  if (!markers || !markers.header) return [];
  const jl = markers.header.indexOf('label'), jt = markers.header.indexOf('t_ms');
  if (jl < 0 || jt < 0) return [];
  const out = [];
  for (const r of markers.rows) {
    const m = /^alarm_(alpha1|puls)$/.exec((r[jl] || '').trim());
    const t = Number(r[jt]);
    if (m && Number.isFinite(t)) out.push({ t: t / 1000, kind: m[1] });
  }
  return out;
}

/** Hinweise zur Datenqualität (App-Ergänzung, für Ruhe und Gehen gleich). Indizes: berücksichtigte RR-Zeilen */
function qualityNotes(meta, rr, idx) {
  const notes = [];
  let contactLost = 0;
  if (rr.contact_supported && rr.contact_detected) {
    for (const i of idx) if (rr.contact_supported[i] === 1 && rr.contact_detected[i] === 0) contactLost++;
  }
  if (contactLost) notes.push(`Kontaktverlust: ${contactLost} Herzschläge ohne Hautkontakt gemeldet. Gurt anfeuchten und fester anlegen.`);
  if (meta.rr_twins_removed) notes.push(`${meta.rr_twins_removed} doppelt gespeicherte Herzschläge entfernt (Verbindungsfehler früherer App-Versionen). Vor dieser Korrektur war die RMSSD hier zu niedrig.`);
  const gaps = Number(meta.ble_ecg_sequence_gaps || 0);
  if (gaps) notes.push(`Lücken im EKG: ${gaps} (insgesamt ${Number(meta.missing_ecg_samples || 0)} fehlende Messpunkte).`);
  if (Number(meta.disconnects || 0)) notes.push(`Verbindungsabbrüche: ${meta.disconnects}. Die Zeitachse ist ab dort nicht lückenlos.`);
  const bg = Array.isArray(meta.background_events) && !meta.phone_compare ? meta.background_events.length : 0;
  if (bg) notes.push(`Die App war ${bg}-mal im Hintergrund. Android drosselt die App dann: Live-Hinweise (z. B. zur Pulsgrenze) können ausgefallen sein, und Lücken im Pulssignal lassen sich oft nicht zählen.`);
  notes.contactLost = contactLost; notes.gaps = gaps; notes.bg = bg;
  return notes;
}

/** Qualitätssatz beim Gehen/bei Aktivität: Der Anteil korrigierter Schläge steht bei vielen Störungen schon im Störungshinweis */
function pushQualityMsg(msgs, qual, noise) {
  const m = qualityMsg(qual);
  if (m && (!noise.noisy || qual.rr_luecken > 0)) msgs.push(m);
}

/** Gehen (analyse_walk): keine Ruhekennzahlen, kein EKG-Teil */
function analyseWalk(rec, { art: art0, rrClean, when, kontext, notiz, tz }) {
  const { meta, rr } = rec;
  const walkEnd = walkEndOf(meta, rrClean);
  const hrLimit = isNum(Number(meta.hr_limit_bpm)) && Number(meta.hr_limit_bpm) > 0 ? Number(meta.hr_limit_bpm) : null;
  const W = walkAnalysis(rr, rrClean, art0, walkEnd, hrLimit, { pauses: pausesOf(rec.markers, walkEnd) });
  // vor dem stabilen Start wird nichts ausgewertet (auch keine Extraschläge oder Fehler gezählt)
  const art = artFrom(art0, W.start_idx), idx = allIdx(rr).slice(W.start_idx);
  const { J, noise, pauses, msgs: beatMsgs } = moveBeats(rec, art, W, idx);
  const msgs = walkMessages(W, hrLimit, beatMsgs, meta.recovery_posture || null, noise);
  const qual = quality(rr, meta, art, idx);
  pushQualityMsg(msgs, qual, noise);
  const notes = qualityNotes(meta, rr, idx);
  if (startNote(W)) notes.push(startNote(W));
  if (!meta.walk_end_seconds) notes.push('Ende des Gehens nicht markiert: angenommen 2 Minuten vor Aufnahmeende.');
  const nz = (v) => (isNum(v) ? v : null);
  const row = Object.fromEntries([...HIST_COLS, ...EXTRA_COLS].map((c) => [c, null]));
  Object.assign(row, {
    study_id: meta.study_id, datum: when.datum, uhrzeit: when.uhrzeit, lage: 'gehend', kontext, notiz, dauer_s: nz(meta.actual_duration_seconds),
    puls: nz(W.hr_mean), ...beatRow(J), protokoll: 'gehen', strecke: meta.route || '',
    gehen_dauer_s: W.walk_s, gehen_puls_gleichmaessig: nz(W.hr_steady), gehen_puls_spitze: nz(W.hr_peak10),
    gehen_zeit_ueber_grenze_s: nz(W.time_above_s), gehen_dfa_a1_median: nz(W.alpha_median), gehen_dfa_a1_min: nz(W.alpha_min),
    gehen_schwellenpuls: nz(W.hr_at_thr), erholung_60s: nz(W.hrr60), erholung_120s: nz(W.hrr120),
    befinden: nz(meta.wellbeing_0_10), garmin_nacht_hrv: nz(meta.garmin_night_hrv_ms),
    quelle: meta.source || meta.app || '', qualitaet: '', rohdaten: 1,
    symptome: Array.isArray(meta.symptoms) ? meta.symptoms.join('; ') : '', mahlzeit_2h: meta.meal_last_2h ?? null, koffein: meta.caffeine ?? null,
    kontaktverlust: notes.contactLost, luecken: notes.gaps, hintergrund: notes.bg,
    erholung_haltung: meta.recovery_posture || null, pulsgrenze: hrLimit, analysis_version: ANALYSIS_VERSION,
    modus: 'aktivitaet', aktivitaet: meta.activity || 'spaziergang',
    erholung_puls_60s: nz(W.rec60?.hr), erholung_rmssd_60s: nz(W.rec60?.rmssd),
    ...qualRow(qual),
  });
  const alarms = alarmsOf(rec.markers);
  if (alarms.length) msgs.push(`Hinweise während des Gehens: ${alarms.filter((a) => a.kind === 'alpha1').length}× α1 unter der Schwelle, ${alarms.filter((a) => a.kind === 'puls').length}× Pulsgrenze.`);
  return {
    analysis_version: ANALYSIS_VERSION, reference: REFERENCE, computed: new Date().toISOString(), timeZone: tz,
    kind: 'walk', study_id: meta.study_id, row, walk: walkSummary(W), noise, alarms, art, beats: J, pauses, ecto_rows: J.rows,
    n_rr: rr.rr_ms.length, msgs, notes: [...notes], fs: null, window: [0, W.walk_s],
    quality: { n: rr.rr_ms.length, gaps: notes.gaps, err: J.errors.length, contact_lost: notes.contactLost, ...qualRow(qual) },
    plot: hrPlot(rr, W.start_s || 0),
  };
}

const ACTIVITY_LABEL = { offen: 'Offene Messung', arztbesuch: 'Arztbesuch', haushalt: 'Haushalt', sonstiges: 'Sonstiges', spaziergang: 'Spaziergang' };
/** Aktivität ohne Erholungsphase (Arztbesuch, Haushalt, Sonstiges): Pulsverlauf, Mittel, Spitze, Zeit über der Grenze.
 *  Eigene Auswertung der App, nicht Teil von kardio_report.py (dort würde die Aufnahme wie eine Ruhemessung gelesen). */
function analyseActivity(rec, { art: art0, rrClean, when, kontext, notiz, tz }) {
  const { meta, rr } = rec;
  const total = rrClean.reduce((a, b) => a + b, 0) / 1000;
  const hrLimit = isNum(Number(meta.hr_limit_bpm)) && Number(meta.hr_limit_bpm) > 0 ? Number(meta.hr_limit_bpm) : null;
  const W = walkAnalysis(rr, rrClean, art0, total, hrLimit, { pauses: pausesOf(rec.markers, total) });
  const art = artFrom(art0, W.start_idx), idx = allIdx(rr).slice(W.start_idx);
  const { J, noise, pauses, msgs: beatMsgs } = moveBeats(rec, art, W, idx);
  const nz = (v) => (isNum(v) ? v : null);
  const label = ACTIVITY_LABEL[meta.activity] || 'Aktivität';
  const msgs = [`${label}: ${fmtDur(W.walk_s)} (min:s), Puls im Mittel ${f0(W.hr_mean)}/min, Spitze ${f0(W.hr_peak10)}/min (10-s-Mittel${W.hr_peak10_unsure ? ', unsicher' : ''}).`];
  if (noise.noisy) msgs.push(noisyMsg(noise.n));
  for (const p of W.pauses) msgs.push(pauseMsg(p, true));
  if (hrLimit) msgs.push(W.time_above_s === 0 ? `Die ganze Zeit unter deiner Grenze von ${fmt(hrLimit)}/min.` : `Etwa ${fmt(W.time_above_s / 60, 1)} Minuten über deiner Grenze von ${fmt(hrLimit)}/min.`);
  msgs.push(...beatMsgs);
  const qual = quality(rr, meta, art, idx);
  pushQualityMsg(msgs, qual, noise);
  const notes = qualityNotes(meta, rr, idx);
  if (startNote(W)) notes.push(startNote(W));
  const row = Object.fromEntries([...HIST_COLS, ...EXTRA_COLS].map((c) => [c, null]));
  Object.assign(row, {
    study_id: meta.study_id, datum: when.datum, uhrzeit: when.uhrzeit, lage: 'aktiv', kontext, notiz, dauer_s: nz(meta.actual_duration_seconds),
    puls: nz(W.hr_mean), ...beatRow(J), protokoll: 'aktivitaet', strecke: '',
    befinden: nz(meta.wellbeing_0_10), garmin_nacht_hrv: nz(meta.garmin_night_hrv_ms),
    quelle: meta.source || meta.app || '', qualitaet: '', rohdaten: 1,
    symptome: Array.isArray(meta.symptoms) ? meta.symptoms.join('; ') : '', mahlzeit_2h: meta.meal_last_2h ?? null, koffein: meta.caffeine ?? null,
    kontaktverlust: notes.contactLost, luecken: notes.gaps, hintergrund: notes.bg, pulsgrenze: hrLimit, analysis_version: ANALYSIS_VERSION,
    modus: 'aktivitaet', aktivitaet: meta.activity || 'sonstiges', aktiv_dauer_s: W.walk_s, aktiv_puls_spitze: nz(W.hr_peak10),
    aktiv_zeit_ueber_grenze_s: nz(W.time_above_s),
    ...qualRow(qual),
  });
  return {
    analysis_version: ANALYSIS_VERSION, reference: REFERENCE + ' (Aktivität: eigene Auswertung der App)', computed: new Date().toISOString(), timeZone: tz,
    kind: 'activity', study_id: meta.study_id, row, walk: walkSummary(W), noise, art, beats: J, pauses, ecto_rows: J.rows,
    n_rr: rr.rr_ms.length, msgs, notes: [...notes], fs: null, window: [0, W.walk_s],
    quality: { n: rr.rr_ms.length, gaps: notes.gaps, err: J.errors.length, contact_lost: notes.contactLost, ...qualRow(qual) },
    plot: hrPlot(rr, W.start_s || 0),
  };
}
