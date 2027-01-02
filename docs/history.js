// Verlauf: Messungen (aus Auswertungen) und Einträge ohne Rohdaten als einheitliche Zeilen,
// persönlicher Normalbereich, 7-Tage-Mittel, CSV und Markdown für den Chat.
import { HIST_COLS, EXTRA_COLS, localParts, autoContext, modeOf } from './analysis/auswertung.js';
import { BREATH, RESONANCE } from './breath.js';
import { fmt } from './analysis/format.js';
import { Q_COLS, qRow, SURVEY_KINDS, addDays, estFields, EST_ROW } from './survey.js';

export const EXPORT_COLS = [...HIST_COLS, ...EXTRA_COLS, 'anstieg_stehtest', 'aktivitaeten', 'schritte', 'garmin_stress',
  // ab App 2.6: Stehtest (Beschwerden, Abbruch, Blutdruck) und Abendabfrage
  'stehtest_beschwerden_vorher', 'stehtest_beschwerden', 'stehtest_beschwerden_danach', 'stehtest_abbruch', 'blutdruck', ...Q_COLS, 'rhythmus_unregelmaessig', 'pausen', 'laengste_pause_s', 'schnelle_serien'];
export const PROTOCOLS = { ruhe: 'Ruhe', stehtest: 'Stehtest', frei: 'Frei', uebung: 'Atemübung', gehen: 'Gehen', aktivitaet: 'Aktivität', ekg: 'EKG', handyvergleich: 'Handy-Vergleich' };
export const MODES = { morgen: 'Morgen', ruhe: 'Ruhe', aktivitaet: 'Aktivität', atemuebung: 'Atemübung', ekg: 'EKG' };
export const ACTIVITIES = { spaziergang: 'Spaziergang', offen: 'Offene Messung', arztbesuch: 'Arztbesuch', haushalt: 'Haushalt', sonstiges: 'Sonstiges' };
/** Messmodus einer Verlaufszeile; ältere Aufnahmen und Einträge ohne Rohdaten nach Protokoll */
export function rowMode(r) {
  if (r.modus) return r.modus;
  if (r.kind === 'day') return 'tag';
  return modeOf({ protocol: r.protocol });
}
/** Anzeigename, z. B. „Morgen + Stehtest“, „Haushalt“, „Atemübung 4/6“ */
export function modeLabel(r) {
  const m = rowMode(r);
  if (m === 'tag') return 'Tagebuch';
  if (m === 'morgen') return r.protocol === 'stehtest' ? 'Morgen + Stehtest' : 'Morgen';
  if (r.protocol === 'handyvergleich') return PROTOCOLS.handyvergleich;
  if (m === 'ruhe' && r.protocol === 'frei') return 'Ruhe (offen)';
  if (m === 'aktivitaet') return ACTIVITIES[r.aktivitaet] || (r.protocol === 'gehen' ? 'Spaziergang' : 'Aktivität');
  if (m === 'atemuebung' && r.atemuebung === RESONANCE) return BREATH[RESONANCE].label;
  if (m === 'atemuebung') return 'Atemübung' + (BREATH[r.atemuebung] ? ' ' + BREATH[r.atemuebung].label : '');
  return MODES[m] || PROTOCOLS[r.protocol] || r.protocol || 'Messung';
}
export const POSTURES = { liegend: 'liegend', sitzend: 'sitzend', stehend: 'stehend', gehend: 'gehend', aktiv: 'aktiv' };
/** Gehen ist keine Ruhemessung: nie in Ruhe-Trends, Normalbereich oder Ruhetabelle */
export const isWalkRow = (r) => r.protocol === 'gehen' || r.lage === 'gehend';

/** Gehen: hinter dem Satz zur Erholung im Stehen der Puls im letzten Stehtest davor (Mittel der letzten 3 min), wenn es einen gibt */
export function withStandRef(msgs, rows, time, standMsg) {
  const i = msgs.indexOf(standMsg);
  if (i < 0) return msgs;
  const ref = (rows || []).filter((r) => r.kind !== 'diary' && Number.isFinite(r.puls_stehen_letzte3) && Number.isFinite(r.time) && !(r.time > time))
    .sort((p, q) => q.time - p.time)[0];
  if (!ref) return msgs;
  const [y, m, d] = String(ref.datum).split('-');
  const txt = `Puls im Stehtest (letzte 3 min): ${Math.round(ref.puls_stehen_letzte3)} am ${d}.${m}.${y}, ${ref.uhrzeit} Uhr.`;
  return [...msgs.slice(0, i + 1), txt, ...msgs.slice(i + 1)];
}
/** Zeilen für Ruhe-Auswertungen: Morgen, Ruhe und Tagebuch (ohne Atemübung und Aktivität) */
/** Ruhe-Verlauf, Normalbereich und Ruhe-Tabelle nur aus ruhe und stehtest (und älteren Einträgen ohne Protokoll) */
export const isRestProtocol = (r) => !r.protocol || r.protocol === 'ruhe' || r.protocol === 'stehtest';
export const restRows = (rows) => rows.filter((r) => rowMode(r) === 'tag' || (['morgen', 'ruhe'].includes(rowMode(r)) && isRestProtocol(r) && !isWalkRow(r)));
export const CONTEXTS = { morgens: 'morgens', tagsueber: 'tagsüber', abends: 'abends' };
const DAY = 86400000;
const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/** Anstieg im Stehtest: längster verfügbarer Zeitpunkt (10, sonst 5, 3, 1 min) – dieselbe Reihe wie in der Ergebniskarte */
function standRise(r) {
  for (const k of ['anstieg_10min', 'anstieg_5min', 'anstieg_3min', 'anstieg_1min']) if (num(r[k]) !== null) return num(r[k]);
  return null;
}
/** Zeitpunkt (min Stehen) des Anstiegs aus standRise; nur vergleichbar mit Tests desselben Zeitpunkts */
export function standRiseMin(r) {
  for (const m of [10, 5, 3, 1]) if (num(r[`anstieg_${m}min`]) !== null) return m;
  return null;
}

/** Zeilen aus Aufnahmen (+Auswertung) und Einträgen; gelöschte (Papierkorb) ausgenommen */
export function buildRows(metas, analyses, entries) {
  const amap = analyses instanceof Map ? analyses : new Map(analyses.map((a) => [a.id, a]));
  const rows = [];
  for (const m of metas) {
    if (m.deleted_at || m.status === 'recording') continue;
    const a = amap.get(m.id);
    const lp = localParts(m.started, tz());
    const base = {
      id: m.id, kind: 'rec', time: Date.parse(m.started), protocol: m.protocol || (a?.row?.protokoll) || 'frei',
      datum: lp.datum, uhrzeit: lp.uhrzeit, rohdaten: 1, quelle: m.source || 'EKG-Logger', qualitaet: '', error: a?.error || (!a ? 'noch nicht ausgewertet' : null),
      demo: !!m.demo, synthetic: !!m.synthetic, modus: a?.row?.modus || m.mode || modeOf({ protocol: m.protocol || a?.row?.protokoll }),
    };
    if (a && a.row) rows.push({ ...a.row, ...base, aktivitaet: a.row.aktivitaet ?? m.activity ?? null, atemuebung: a.row.atemuebung ?? m.breathing ?? null, protokoll: base.protocol, quelle: base.quelle, anstieg_stehtest: standRise(a.row), anstieg_nach_min: standRiseMin(a.row), msgs: a.msgs, notes: a.notes });
    else rows.push({ ...base, study_id: m.id, lage: m.patch?.posture || 'liegend', kontext: m.patch?.context || autoContext(lp.hour), notiz: m.patch?.note ?? m.note ?? '' });
  }
  for (const e of entries) {
    if (e.deleted_at || SURVEY_KINDS.includes(e.kind)) continue; // Ereignisse und Wochenfragebogen sind keine Verlaufszeilen
    const t = Date.parse(e.datetime);
    if (Number.isNaN(t)) continue;
    const lp = localParts(new Date(t).toISOString(), tz());
    const rmssd = num(e.rmssd_ms);
    rows.push({
      id: e.entry_id, study_id: e.entry_id, kind: e.kind === 'day' ? 'day' : 'summary', time: t, datum: lp.datum, uhrzeit: lp.uhrzeit,
      protocol: e.protocol || (e.kind === 'day' ? 'tag' : ''), protokoll: e.protocol || (e.kind === 'day' ? 'tageseintrag' : ''),
      lage: e.posture || '', kontext: e.context || '', notiz: e.note || '', dauer_s: null,
      puls: num(e.hr_bpm), rmssd, ln_rmssd: rmssd ? Math.log(rmssd) : null, sdnn: num(e.sdnn_ms), pnn50: null,
      lf: num(e.lf_ms2), hf: num(e.hf_ms2), lf_hf: num(e.lf_hf), atmung_min: null, extraschlaege: num(e.extra_beats), messfehler: null,
      pns_index: null, sns_index: null, stressindex: num(e.stressindex), dfa_a1: null, rsa_bpm: null,
      befinden: num(e.wellbeing_0_10), garmin_nacht_hrv: num(e.garmin_night_hrv_ms), schritte: num(e.steps), garmin_stress: num(e.garmin_stress), anstieg_stehtest: num(e.stand_rise_bpm),
      rohdaten: 0, zaehlt: isTrue(e.counts), ...(e.mode && e.kind !== 'day' ? { modus: e.mode } : {}), quelle: e.source || '', qualitaet: e.quality || '',
      strecke: e.route || '', gehen_puls_gleichmaessig: num(e.walk_hr_steady_bpm), erholung_60s: num(e.walk_hrr60_bpm),
      symptome: levelsText(e.symptoms), aktivitaeten: levelsText(e.activities),
      sym_levels: parseLevels(e.symptoms), act_levels: parseLevels(e.activities),
      ...(e.kind === 'day' ? { ...qRow(e), est: new Set([...estFields(e)].map((f) => EST_ROW[f])) } : {}), // est: aus der Akte nachgetragen
    });
  }
  return rows.sort((a, b) => a.time - b.time);
}

export function filterRows(rows, { protocol = '', lage = '', kontext = '', withSummaries = true } = {}) {
  return rows.filter((r) => (!protocol || r.protocol === protocol) && (!lage || r.lage === lage) && (!kontext || r.kontext === kontext)
    && (withSummaries || counted(r)));
}

// ------------------------------------------------------------------ Bezug, üblicher Bereich, Tageshinweis
// Nach Plews et al. 2012/2013 und Buchheit 2014: ein Wert je Tag (erste Messung), ln RMSSD, Basis der letzten
// 60 Tage, Tageshinweis über das 7-Tage-Mittel gegen die Basis mit kleinster bedeutsamer Änderung 0,5 × SD.
export const REF_DAYS = 60, REF_MIN = 5, REF_FULL = 14, HINT_MIN = 10;
const dayKey = (r) => r.datum || new Date(r.time).toISOString().slice(0, 10);
const isTrue = (v) => v === true || v === 1 || v === '1' || v === 'true';
/** zählt nirgends im Vergleich: Messqualität unsicher oder Herzschlagfolge auffällig unregelmäßig (HRV dann nicht deutbar) */
export const unsureRow = (r) => isTrue(r.qualitaet_unsicher) || isTrue(r.rhythmus_unregelmaessig);
/** zählt wie eine eigene Aufnahme: mit Rohdaten oder nachgetragen und ausdrücklich als belastbar markiert (z. B. aus Elite HRV) */
export const counted = (r) => r.rohdaten === 1 || isTrue(r.zaehlt);
/** Messung taugt für Bezug, Tageshinweis und 7-Tage-Mittel: Ruhe/Morgen in Ruhe, nicht Demo, Qualität nicht unsicher, keine Mahlzeit ≤ 2 h */
export function refUsable(r, { includeSummaries = false } = {}) {
  return ['morgen', 'ruhe'].includes(rowMode(r)) && isRestProtocol(r) && !isWalkRow(r) && Number.isFinite(r.ln_rmssd)
    && (includeSummaries || counted(r)) && !r.demo && !unsureRow(r) && !isTrue(r.mahlzeit_2h) && !isTrue(r.koffein);
}
/** Ein Wert je Kalendertag: die erste Messung des Tages (Zeilen nach Zeit sortiert) */
export function firstPerDay(rows) {
  const seen = new Set();
  return [...rows].sort((x, y) => x.time - y.time).filter((r) => { const k = dayKey(r); if (seen.has(k)) return false; seen.add(k); return true; });
}
const groupMode = (r) => { const m = rowMode(r); return ['morgen', 'ruhe'].includes(m) ? m : 'ruhe'; };
/** Vergleichsgruppe: Morgen gegen Morgen (gleiche Lage); Ruhe gegen Ruhe gleicher Lage und Tageszeit */
export function sameGroup(r, ref) {
  if (r.lage !== ref.lage || rowMode(r) !== groupMode(ref)) return false;
  return groupMode(ref) === 'morgen' || r.kontext === ref.kontext;
}
/** Vergleichbare frühere Messungen (gleiche Gruppe), ein Wert je Tag */
export function comparable(rows, ref, { includeSummaries = false } = {}) {
  if (isWalkRow(ref)) return [];
  return firstPerDay(rows.filter((r) => r.id !== ref.id && r.time < ref.time && dayKey(r) !== (ref.datum || null) && sameGroup(r, ref) && refUsable(r, { includeSummaries })));
}

/** Mittel der letzten n Ruhemessungen (Rohdaten, ruhe/stehtest) in derselben Haltung vor einem Zeitpunkt */
export function restMeanFor(rows, lage, before, n = 3) {
  const sel = rows.filter((r) => counted(r) && r.lage === lage && r.time < before && isRestProtocol(r)
    && ['morgen', 'ruhe'].includes(rowMode(r)) && Number.isFinite(r.puls) && !r.demo).slice(-n);
  if (!sel.length) return null;
  const m = (k) => { const v = sel.map((r) => r[k]).filter(Number.isFinite); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  return { n: sel.length, puls: m('puls'), rmssd: m('rmssd') };
}
// Startwert aus den Einstellungen (rest_reference, night_hrv_reference); gesetzt von der App nach dem Laden
let SETTINGS_REF = { rest: null, nightLow: null };
export function setReferenceSettings({ rest = null, nightLow = null } = {}) { SETTINGS_REF = { rest, nightLow }; }

const meanSd = (v) => {
  const mu = v.reduce((a, b) => a + b, 0) / v.length;
  return { mu, sd: v.length > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - mu) ** 2, 0) / (v.length - 1)) : 0 };
};
const isCrashName = (n) => /crash|\bpem\b/i.test(n);
/** Einbruch laut Tagebuch: Abendabfrage oder früher „Crash/PEM“ in den Symptomen */
export const crashRow = (r) => r.einbruch === 1 || Object.entries(r.sym_levels || {}).some(([n, v]) => v > 0 && isCrashName(n));
const offCache = new WeakMap();
/** Tage, die nicht in den üblichen Bereich gehören: Dip, „tired & wired“, Einbruch und die 3 Tage danach. Tage ohne Angabe bleiben drin */
export function offDays(rows) {
  let s = offCache.get(rows); if (s) return s;
  s = new Set();
  for (const r of rows) {
    if (r.kind !== 'day') continue;
    if (crashRow(r)) for (let k = 0; k <= 3; k++) s.add(addDays(r.datum, k));
    else if (r.dip === 1 || r.tired_wired === 1) s.add(r.datum);
  }
  offCache.set(rows, s); return s;
}
/** Basis: Tage der letzten 60 Tage; sind es weniger als 5, die letzten 30 Tage mit Messung (seltene Messungen) */
function baseWindow(days, ref) {
  const recent = days.filter((r) => r.time >= ref.time - REF_DAYS * DAY);
  return recent.length >= REF_MIN ? recent : days.slice(-30);
}
/**
 * Bezug für eine Ruhemessung, in dieser Reihenfolge:
 * (1) ≥ 5 Tage der eigenen Gruppe (Morgen: gleiche Lage; Ruhe: gleiche Lage und Tageszeit),
 * (2) ≥ 5 Tage gleicher Lage (Morgen und Ruhe), (3) Startwert aus den Einstellungen, wenn die Lage passt, (4) sonst keiner.
 * Ohne Tage mit Dip, Einbruch (und die 3 danach) und „tired & wired“. Je Tag die erste Messung, Basis der letzten 60 Tage: Mittel ± SD von ln RMSSD, Puls als Mittel und SD.
 */
export function referenceFor(rows, ref, { includeSummaries = false, rest = SETTINGS_REF.rest } = {}) {
  const off = offDays(rows), cut = new Set();
  const prior = rows.filter((r) => r.id !== ref.id && r.time < ref.time && (!ref.datum || dayKey(r) !== ref.datum) && r.lage === ref.lage && refUsable(r, { includeSummaries })
    && !(off.has(dayKey(r)) && cut.add(dayKey(r))));
  const group = firstPerDay(prior.filter((r) => sameGroup(r, ref)));
  const lage = firstPerDay(prior);
  const pick = (days, kind, what) => {
    const last = baseWindow(days, ref), ln = meanSd(last.map((r) => r.ln_rmssd)), hrs = last.map((r) => r.puls).filter(Number.isFinite);
    const hr = hrs.length ? meanSd(hrs) : { mu: null, sd: null };
    return { kind, label: `${last.length} Tage, ${what}${cut.size ? ', ohne Dips und Einbrüche' : ''}`, n: last.length, mu: ln.mu, sd: ln.sd, hr_mu: hr.mu, hr_sd: hr.sd, prelim: last.length < REF_FULL };
  };
  const gm = groupMode(ref);
  if (group.length >= REF_MIN) return pick(group, 'lage_tageszeit', gm === 'morgen' ? `Morgenmessungen ${ref.lage}` : `Ruhe ${ref.lage}, gleiche Tageszeit`);
  if (lage.length >= REF_MIN) return pick(lage, 'lage', `Ruhe und Morgen ${ref.lage}`);
  if (rest && rest.posture === ref.lage && Number.isFinite(rest.ln_rmssd_mean) && Number.isFinite(rest.ln_rmssd_sd)) {
    return { kind: 'settings', label: 'Startwert aus den Einstellungen', n: rest.n ?? null, mu: rest.ln_rmssd_mean, sd: rest.ln_rmssd_sd,
      hr_mu: rest.hr_bpm ?? null, hr_sd: rest.hr_sd ?? null, source: rest.source ?? null, prelim: false };
  }
  return { kind: 'none', n: group.length, missing: REF_MIN - group.length };
}

/** Üblicher Bereich (Mittel ± 1 SD von ln RMSSD; etwa 2 von 3 Tagen liegen darin) für Grafiken und Ergebniskarte */
export function normalRange(rows, ref, opts) {
  const R = referenceFor(rows, ref, opts);
  if (R.kind === 'none') return { n: R.n, missing: R.missing };
  const lo = Math.exp(R.mu - R.sd), hi = Math.exp(R.mu + R.sd);
  const v = ref.rmssd;
  return { ...R, lo, hi, pos: !Number.isFinite(v) ? null : v < lo ? 'unter' : v > hi ? 'über' : 'im' };
}
export function normalRangeText(nr) {
  if (!nr) return '';
  if (nr.missing) return `Ab ${REF_MIN} Tagen mit vergleichbarer Ruhemessung (gleiche Lage, je Tag die erste) zeigt die App deinen üblichen Bereich; es fehlen noch ${nr.missing}.`;
  return `Dein üblicher Bereich (Mittel ± 1 SD, ${nr.label}${nr.prelim ? `; vorläufig bis ${REF_FULL} Tage` : ''}): RMSSD ${fmt(nr.lo)}–${fmt(nr.hi)} ms. Etwa jede dritte Messung liegt außerhalb.` +
    (nr.pos ? ` Diese Messung liegt ${nr.pos === 'im' ? 'im' : nr.pos === 'unter' ? 'unter dem' : 'über dem'} Bereich.` : '');
}

export const DAY_HINT = {
  0: 'Puls und RMSSD zeigen heute nichts Auffälliges im Vergleich zu deinen bisherigen Werten. Das heißt nicht, dass der Tag belastbar ist. Dein Befinden zählt mehr.',
  night: 'Die Nacht-HRV liegt nicht unter deiner Untergrenze. Das heißt nicht, dass der Tag belastbar ist. Dein Befinden zählt mehr.',
  odd: (n) => `Ungewöhnlicher Wert (${n}). Das ist nicht automatisch gut und kommt auch zufällig vor. Bleibt es so oder kommen Schwindel, Ohnmacht oder ein unregelmäßiger Puls dazu: ärztlich abklären.`,
  low: 'Dein Puls ist niedriger als sonst. Das kommt auch zufällig vor und ist nicht automatisch ein gutes Zeichen; achte heute darauf, wie es dir geht.',
  1: (n) => `Ein Wert liegt außerhalb deines üblichen Bereichs (${n}). Das kommt auch zufällig vor; achte heute darauf, wie es dir geht.`,
  2: (n) => `Mehrere Werte liegen außerhalb deines üblichen Bereichs (${n}). Ein einzelner Morgen sagt wenig; wenn du dich auch so fühlst, plane den Tag eher ruhig.`,
};
/**
 * Tageshinweis. v = { rmssd, puls, night, ln7, n7, prevLn } (fehlend = null), R = Bezug (referenceFor), nightLow = Untergrenze Nacht-HRV.
 * RMSSD außerhalb: 7-Tage-Mittel von ln RMSSD (≥ 3 Tage) < Mittel − 0,5·SD (kleinste bedeutsame Änderung),
 * oder heute < Mittel − 2·SD, oder heute und am Vortag < Mittel − 1·SD.
 * Puls > Mittel + max(5, 2·SD); ungewöhnlich in die andere Richtung (odd): RMSSD > Mittel + 2,5·SD, Puls < Mittel − max(8, 2,5·SD); schon ab derselben Grenze wie nach oben (max(5, 2·SD)) steht „niedriger als sonst“ (low). Nacht-HRV < Untergrenze. RMSSD und Puls erst ab 10 Tagen Bezug (oder Startwert).
 * Gibt null zurück, wenn nichts prüfbar ist.
 */
export function dayHint(v, R, nightLow = SETTINGS_REF.nightLow) {
  const names = [], odd = []; let checked = 0, low = false;
  const hasR = R && R.kind !== 'none' && (R.kind === 'settings' || (R.n ?? 0) >= HINT_MIN) && Number.isFinite(R.mu) && Number.isFinite(R.sd);
  const today = Number.isFinite(v.rmssd) && v.rmssd > 0 ? Math.log(v.rmssd) : null;
  if (hasR && (today !== null || Number.isFinite(v.ln7))) {
    checked++;
    if (Number.isFinite(v.ln7) && (v.n7 ?? 0) >= 3 && v.ln7 < R.mu - 0.5 * R.sd) names.push('RMSSD im 7-Tage-Mittel');
    else if (today !== null && today < R.mu - 2 * R.sd) names.push('RMSSD heute deutlich');
    else if (today !== null && Number.isFinite(v.prevLn) && today < R.mu - R.sd && v.prevLn < R.mu - R.sd) names.push('RMSSD zwei Tage in Folge');
  }
  if (hasR && today !== null && today > R.mu + 2.5 * R.sd && R.sd > 0) odd.push('RMSSD viel höher als sonst');
  if (hasR && Number.isFinite(v.puls) && Number.isFinite(R.hr_mu)) {
    const lim = Math.max(5, 2 * (Number.isFinite(R.hr_sd) ? R.hr_sd : 0));
    checked++; if (v.puls > R.hr_mu + lim) names.push('Puls');
    if (v.puls < R.hr_mu - Math.max(8, 2.5 * (Number.isFinite(R.hr_sd) ? R.hr_sd : 0))) odd.push('Puls viel niedriger als sonst'); else low = v.puls < R.hr_mu - lim;
  }
  if (Number.isFinite(v.night) && Number.isFinite(nightLow)) { checked++; if (v.night < nightLow) names.push('Nacht-HRV'); }
  if (!checked) return null;
  const n = names.length;
  const main = n > 1 ? DAY_HINT[2](names.join(', ')) : n ? DAY_HINT[1](names[0]) : odd.length || low ? '' : hasR ? DAY_HINT[0] : DAY_HINT.night;
  return { count: n, names, odd, low, text: [main, low ? DAY_HINT.low : '', odd.length ? DAY_HINT.odd(odd.join(', ')) : ''].filter(Boolean).join(' ') };
}
/** 7-Tage-Mittel von ln RMSSD (ein Wert je Tag, Gruppe der Messung) bis einschließlich zum Tag der Messung */
export function lnWeek(rows, row) {
  const days = firstPerDay(rows.filter((r) => (r.id === row.id || (r.time <= row.time && sameGroup(r, row) && refUsable(r))) && Number.isFinite(r.ln_rmssd)));
  const end = row.time, week = days.filter((r) => r.time > end - 7 * DAY && r.time <= end);
  const prevKey = dayKey({ time: Date.parse((row.datum || dayKey(row)) + 'T12:00:00') - DAY });
  const prev = days.find((r) => dayKey(r) === prevKey);
  return { ln7: week.length ? week.reduce((a, r) => a + r.ln_rmssd, 0) / week.length : null, n7: week.length, prevLn: prev ? prev.ln_rmssd : null };
}
/** Tageshinweis zu einer Ruhemessung aus dem Verlauf (Nacht-HRV aus dem Tagebuch desselben Tages) */
export function dayHintFor(rows, row) {
  if (!row || !counted(row) || !isRestProtocol(row) || !['morgen', 'ruhe'].includes(rowMode(row)) || isWalkRow(row)) return null;
  if (isTrue(row.rhythmus_unregelmaessig)) return { count: 0, names: [], datum: row.datum, unsure: true, text: 'Die Herzschlagfolge war auffällig unregelmäßig. Diese Messung ist nicht deutbar und zählt nicht für den Tageshinweis (siehe Hinweise).' };
  if (isTrue(row.qualitaet_unsicher)) return { count: 0, names: [], datum: row.datum, unsure: true, text: 'Diese Messung ist unsicher (viele korrigierte Schläge oder Lücken); sie zählt nicht für den Tageshinweis. Am besten wiederholen.' };
  const day = rows.find((r) => r.kind === 'day' && r.datum === row.datum && Number.isFinite(r.garmin_nacht_hrv));
  const night = Number.isFinite(row.garmin_nacht_hrv) ? row.garmin_nacht_hrv : day ? day.garmin_nacht_hrv : null;
  const h = dayHint({ rmssd: row.rmssd, puls: row.puls, night, ...lnWeek(rows, row) }, referenceFor(rows, row));
  if (!h) return null;
  const cond = [isTrue(row.mahlzeit_2h) ? 'Mahlzeit in den letzten 2 h' : '', isTrue(row.koffein) ? 'Koffein' : ''].filter(Boolean);
  return { ...h, datum: row.datum, text: h.text + (cond.length ? ` Gemessen mit ${cond.join(' und ')}: eingeschränkt vergleichbar.` : '') };
}

/** 7-Tage-Mittel (gleitend, Kalenderzeit, ein Wert je Tag) für eine Spalte; log: auf ln rechnen (RMSSD); all: jede Messung zählt, auch mehrere am Tag (Atemübungen); gibt [{time, v}] zurück */
export function mean7(rows, key, { log = false, all = false } = {}) {
  const ok = rows.filter((r) => Number.isFinite(r[key]) && (!log || r[key] > 0));
  const pts = all ? ok.sort((x, y) => x.time - y.time) : firstPerDay(ok);
  const tf = log ? Math.log : (x) => x, back = log ? Math.exp : (x) => x;
  return pts.map((r) => {
    const w = pts.filter((q) => q.time > r.time - 7 * DAY && q.time <= r.time).map((q) => tf(q[key]));
    return { time: r.time, v: back(w.reduce((a, b) => a + b, 0) / w.length) };
  });
}
/** Vergleichsgruppe: Morgen, Ruhe (liegend/sitzend), Ruhe im Stehen, Gehen, übrige Aktivitäten, alle Atemübungen gemeinsam (gleich in welchem Tempo), Resonanztest (Gehen hat andere Kennzahlen als die übrigen) */
const groupOf = (r) => { const m = rowMode(r); return isWalkRow(r) ? 'gehen' : m === 'atemuebung' && r.atemuebung === 'resonanz' ? 'resonanz' : m === 'ruhe' && r.lage === 'stehend' ? 'ruhe:stehend' : m; };
/**
 * Alle früheren Werte einer Spalte aus derselben Vergleichsgruppe, unabhängig von Alter und Tageszeit, nach Zeit sortiert:
 * Aufnahmen und mitzählende Einträge, ohne Demo und unsichere Messungen, die Messung selbst ausgenommen. Gibt Zahlen zurück.
 */
export function pastValues(rows, cur, key) {
  const g = groupOf(cur);
  return rows.filter((r) => r.kind !== 'day' && r.id !== cur.id && counted(r) && !r.demo && !unsureRow(r) && r.time < cur.time && groupOf(r) === g && Number.isFinite(r[key]))
    .sort((x, y) => x.time - y.time).map((r) => r[key]);
}
/**
 * Mittel der `days` Kalendertage bis einschließlich `end` (JJJJ-MM-TT), ein Wert je Tag (Tagebuch vor Angaben zu einer Messung).
 * Beide Grenzen gelten, damit sich „letzte 7 Tage“ und „7 Tage davor“ nie überlappen. → { v, n }
 */
export function meanDays(rows, key, end, days = 7) {
  const from = addDays(end, 1 - days), by = new Map();
  for (const r of rows) if (r.datum >= from && r.datum <= end && Number.isFinite(r[key]) && (!by.has(r.datum) || r.kind === 'day')) by.set(r.datum, r[key]);
  const v = [...by.values()];
  return { v: v.length ? v.reduce((a, b) => a + b, 0) / v.length : null, n: v.length };
}

// ------------------------------------------------------------------ Export
const csvCell = (v) => {
  if (v === null || v === undefined || (typeof v === 'number' && !Number.isFinite(v))) return '';
  if (typeof v === 'number') return String(Math.round(v * 100) / 100);
  if (typeof v === 'boolean') return v ? '1' : '0';
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
/** verlauf.csv: Spalten wie HIST_COLS im Referenzskript, neue Felder hinten angehängt */
export function verlaufCsv(rows) {
  const lines = [EXPORT_COLS.join(',')];
  for (const r of rows) lines.push(EXPORT_COLS.map((c) => csvCell(c === 'study_id' ? (r.study_id ?? r.id) : r[c])).join(','));
  return lines.join('\n') + '\n';
}

/** Gehen-Zeilen einer Strecke (leere Strecke = ohne Angabe), zeitlich sortiert */
export function walkRows(rows, route = null) {
  return rows.filter((r) => isWalkRow(r) && (route === null || (r.strecke || '') === route));
}
export function walkRoutes(rows) {
  return [...new Set(walkRows(rows).map((r) => r.strecke || ''))];
}

/** Kompakte Markdown-Tabelle der letzten `days` Tage; Spaziergänge in einer eigenen kleinen Tabelle */
export function shortMarkdown(rows, days = 14, now = Date.now()) {
  const all = rows.filter((r) => r.time > now - days * DAY);
  const sel = all.filter((r) => !isWalkRow(r) && !['aktivitaet', 'ekg'].includes(rowMode(r))), ekg = all.filter((r) => rowMode(r) === 'ekg'), walks = all.filter(isWalkRow);
  const acts = all.filter((r) => rowMode(r) === 'aktivitaet' && !isWalkRow(r));
  const head = '| Datum | Zeit | Art | Lage | Puls | RMSSD | Atmung | Extraschl. | Stressindex | PNS | Anstieg | Befinden | Garmin | Stress | Schritte | Notiz |';
  const sepOf = (h) => '|' + h.split('|').slice(1, -1).map(() => '---').join('|') + '|';
  const n = (v, d = 0) => (Number.isFinite(v) ? fmt(v, d) : '');
  const cell = (v) => String(v || '').replace(/\|/g, '/').replace(/\n/g, ' ');
  const dt = (r) => `${r.datum.slice(8, 10)}.${r.datum.slice(5, 7)}.`;
  const art = (r) => (r.kind === 'summary' ? `${counted(r) ? modeLabel(r) + ', nachgetragen' : 'ohne Rohdaten'} (${r.quelle})` : modeLabel(r));
  const lines = sel.map((r) => `| ${dt(r)} | ${r.uhrzeit} | ${art(r)} | ${r.lage || ''} | ${n(r.puls)} | ${n(r.rmssd)} | ${n(r.atmung_min, 1)} | ${r.extraschlaege ?? ''} | ${n(r.stressindex)} | ${n(r.pns_index, 1)} | ${n(r.anstieg_stehtest)} | ${r.befinden ?? ''} | ${r.garmin_nacht_hrv ?? ''} | ${r.garmin_stress ?? ''} | ${r.schritte ?? ''} | ${cell([r.notiz, r.symptome && 'Symptome: ' + r.symptome, r.aktivitaeten && 'Aktivitäten: ' + r.aktivitaeten].filter(Boolean).join(' – '))} |`);
  let out = `HRV-Verlauf, letzte ${days} Tage (${sel.length} Einträge; EKG-Logger, kein Medizinprodukt)\n\n${head}\n${sepOf(head)}\n${lines.join('\n')}\n`;
  if (walks.length) {
    const wh = '| Datum | Zeit | Strecke | Gehdauer (min) | Puls Hauptabschnitt | Spitze | über Grenze (min) | α1 Median | Erholung 1 min | Haltung danach | Notiz |';
    const wl = walks.map((r) => `| ${dt(r)} | ${r.uhrzeit} | ${cell(r.strecke)} | ${n(r.gehen_dauer_s / 60, 1)} | ${n(r.gehen_puls_gleichmaessig)} | ${n(r.gehen_puls_spitze)} | ${n(r.gehen_zeit_ueber_grenze_s / 60, 1)} | ${n(r.gehen_dfa_a1_median, 2)} | ${n(r.erholung_60s)} | ${Number.isFinite(r.erholung_60s) ? r.erholung_haltung || 'stehend' : ''} | ${cell(r.notiz)} |`);
    out += `\nSpaziergänge (${walks.length}; nur innerhalb derselben Strecke vergleichen)\n\n${wh}\n${sepOf(wh)}\n${wl.join('\n')}\n`;
  }
  if (acts.length) {
    const ah = '| Datum | Zeit | Aktivität | Dauer (min) | Puls Mittel | Spitze | über Grenze (min) | Notiz |';
    const al = acts.map((r) => `| ${dt(r)} | ${r.uhrzeit} | ${modeLabel(r)} | ${n(r.aktiv_dauer_s / 60, 1)} | ${n(r.puls)} | ${n(r.aktiv_puls_spitze)} | ${n(r.aktiv_zeit_ueber_grenze_s / 60, 1)} | ${cell(r.notiz)} |`);
    out += `\nAktivitäten (${acts.length})\n\n${ah}\n${sepOf(ah)}\n${al.join('\n')}\n`;
  }
  if (ekg.length) {
    const eh = '| Datum | Zeit | Dauer (min) | Lage | Puls | Extraschl. | Hinweise der App | Notiz |';
    const el = ekg.map((r) => `| ${dt(r)} | ${r.uhrzeit} | ${n(r.dauer_s / 60, 1)} | ${r.lage || ''} | ${n(r.puls)} | ${r.extraschlaege ?? ''} | ${cell((r.msgs || []).join(' '))} | ${cell(r.notiz)} |`);
    out += `\nEKG-Aufnahmen (${ekg.length}; oft wegen Beschwerden gestartet, automatische Hinweise, keine Diagnose)\n\n${eh}\n${sepOf(eh)}\n${el.join('\n')}\n`;
  }
  return out;
}

// ------------------------------------------------------------------ Tagebuch: Stufen als Text („Schwindel:2; Haushalt:1“)
export const LEVELS = ['', 'leicht', 'mittel', 'schwer'];
/** Art der Anstrengung je Aktivität: k = kognitiv, p = körperlich, b = beides, n = keine (Ruhe). Eigene Zuordnung geht vor. */
export const CAT_LABEL = { k: 'kognitiv', p: 'körperlich', b: 'kognitiv und körperlich', n: 'keine Anstrengung' };
// Icons: Lucide "brain" (ISC) und Tabler "run" (MIT), siehe docs/LICENSES-ICONS.md
const SVG_BRAIN = '<svg class="ic-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 18V5"/><path d="M15 13a4.17 4.17 0 0 1-3-4 4.17 4.17 0 0 1-3 4"/><path d="M17.707 6.294A3 3 0 1 0 12 5a3 3 0 1 0-5.707 1.294"/><path d="M17.996 5.125a4 4 0 0 1 2.526 5.77"/><path d="M18 18a4 4 0 0 0 2-7.465"/><path d="M19.967 17.482a4 4 0 1 1-7.967.517 4 4 0 1 1-7.967-.517"/><path d="M6 18a4 4 0 0 1-2-7.465"/><path d="M6.004 5.125a4 4 0 0 0-2.526 5.77"/></svg>';
const SVG_RUN = '<svg class="ic-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M11.007 5a2 2 0 1 0 4 0a2 2 0 1 0 -4 0"/><path d="M4 17l5 1l.75 -1.5"/><path d="M15 21v-4l-4 -3l1 -6"/><path d="M7 12v-3l5 -1l3 3l3 1"/></svg>';
export const CAT_ICON = { k: SVG_BRAIN, p: SVG_RUN, b: SVG_BRAIN + SVG_RUN, n: '' };
export const DEFAULT_ACT_CAT = { Spaziergang: 'p', Haushalt: 'p', Einkaufen: 'b', Arbeit: 'k', Arzttermin: 'k', 'Besuch/Treffen': 'k', Bildschirm: 'k', Autofahren: 'k', Sport: 'p', 'Hinlegen/Pause': 'n' };
let CUSTOM_CAT = {};
export function setActCats(map) { CUSTOM_CAT = map && typeof map === 'object' ? { ...map } : {}; }
/** 'k' | 'p' | 'b' | 'n', oder null, wenn der Aktivität noch keine Art zugeordnet ist */
export const actCat = (name) => (['k', 'p', 'b', 'n'].includes(CUSTOM_CAT[name]) ? CUSTOM_CAT[name] : DEFAULT_ACT_CAT[name] ?? null);
/**
 * Gesamtanstrengung eines Tages: Summe der Stufen (leicht 1, mittel 2, schwer 3) aller Aktivitäten, getrennt nach kognitiv und
 * körperlich; „beides“ zählt in beide Summen. Aktivitäten ohne Art zählen nicht (stehen in unklar).
 */
export function exertionOf(actLevels) {
  const out = { k: 0, p: 0, unklar: [] };
  for (const [name, v] of Object.entries(actLevels || {})) {
    const c = actCat(name);
    if (c == null) { if (v > 0) out.unklar.push(name); continue; }
    if (c === 'k' || c === 'b') out.k += v;
    if (c === 'p' || c === 'b') out.p += v;
  }
  return out;
}
/**
 * Schritte (Garmin) als eigene Zeile der Heatmap: je mehr Schritte, desto dunkler, linear in feinen Tönen,
 * die wie ein Verlauf wirken. Skala von 0 bis zum eigenen höchsten Tag im gezeigten Zeitraum (stepsMax): kein fester
 * Zielwert, weil mehr Schritte nicht heißt, dass es besser geht. Klassen statt
 * style-Attribut, weil die CSP (style-src 'self') Inline-Styles sperrt.
 * Ergebnis: Ton 0 (keine Schritte) bis STEPS_TONES (höchster Tag); Deckkraft in style.css 0,08 + 0,92 × Ton / STEPS_TONES.
 */
export const STEPS_TONES = 16;
/** oberes Ende der Skala: höchster Tag, auf volle 500 aufgerundet */
export const stepsMax = (list) => Math.max(500, Math.ceil(Math.max(0, ...list.filter(Number.isFinite)) / 500) * 500);
export const stepsShade = (v, max) => (Number.isFinite(v) ? Math.round(Math.min(1, Math.max(0, v / max)) * STEPS_TONES) : 0);
export function parseLevels(t) {
  const out = {};
  if (!t) return out;
  if (typeof t === 'object') return { ...t };
  for (const part of String(t).split(';')) {
    const [k, v] = part.split(':').map((x) => x.trim());
    if (k) out[k] = Math.max(1, Math.min(3, Number(v) || 1));
  }
  return out;
}
export const levelsString = (o) => Object.entries(o).filter(([, v]) => v > 0).map(([k, v]) => `${k}:${v}`).join('; ') || null;
export function levelsText(t) {
  const o = parseLevels(t);
  return Object.entries(o).map(([k, v]) => `${k} (${LEVELS[v]})`).join(', ') || '';
}
