// Verlauf: Messungen (aus Auswertungen) und Einträge ohne Rohdaten als einheitliche Zeilen,
// persönlicher Normalbereich, 7-Tage-Mittel, CSV und Markdown für den Chat.
import { HIST_COLS, EXTRA_COLS, localParts, autoContext, modeOf } from './analysis/auswertung.js';
import { BREATH } from './breath.js';
import { fmt } from './analysis/format.js';

export const EXPORT_COLS = [...HIST_COLS, ...EXTRA_COLS, 'anstieg_stehtest', 'aktivitaeten'];
export const PROTOCOLS = { ruhe: 'Ruhe', stehtest: 'Stehtest', frei: 'Frei', uebung: 'Atemübung', gehen: 'Gehen', aktivitaet: 'Aktivität' };
export const MODES = { morgen: 'Morgen', ruhe: 'Ruhe', aktivitaet: 'Aktivität', atemuebung: 'Atemübung' };
export const ACTIVITIES = { spaziergang: 'Spaziergang', arztbesuch: 'Arztbesuch', haushalt: 'Haushalt', sonstiges: 'Sonstiges' };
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
  if (m === 'ruhe' && r.protocol === 'frei') return 'Ruhe (offen)';
  if (m === 'aktivitaet') return ACTIVITIES[r.aktivitaet] || (r.protocol === 'gehen' ? 'Spaziergang' : 'Aktivität');
  if (m === 'atemuebung') return 'Atemübung' + (BREATH[r.atemuebung] ? ' ' + BREATH[r.atemuebung].label : '');
  return MODES[m] || PROTOCOLS[r.protocol] || r.protocol || 'Messung';
}
export const POSTURES = { liegend: 'liegend', sitzend: 'sitzend', stehend: 'stehend', gehend: 'gehend', aktiv: 'aktiv' };
/** Gehen ist keine Ruhemessung: nie in Ruhe-Trends, Normalbereich oder Ruhetabelle */
export const isWalkRow = (r) => r.protocol === 'gehen' || r.lage === 'gehend';
/** Zeilen für Ruhe-Auswertungen: Morgen, Ruhe und Tagebuch (ohne Atemübung und Aktivität) */
/** Ruhe-Verlauf, Normalbereich und Ruhe-Tabelle nur aus ruhe und stehtest (und älteren Einträgen ohne Protokoll) */
export const isRestProtocol = (r) => !r.protocol || r.protocol === 'ruhe' || r.protocol === 'stehtest';
export const restRows = (rows) => rows.filter((r) => rowMode(r) === 'tag' || (['morgen', 'ruhe'].includes(rowMode(r)) && isRestProtocol(r) && !isWalkRow(r)));
export const CONTEXTS = { morgens: 'morgens', tagsueber: 'tagsüber', abends: 'abends' };
const DAY = 86400000;
const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/** Anstieg im Stehtest: längster verfügbarer Zeitpunkt (10, sonst 5, sonst 3 min) */
function standRise(r) {
  for (const k of ['anstieg_10min', 'anstieg_5min', 'anstieg_3min']) if (num(r[k]) !== null) return num(r[k]);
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
    if (a && a.row) rows.push({ ...a.row, ...base, aktivitaet: a.row.aktivitaet ?? m.activity ?? null, atemuebung: a.row.atemuebung ?? m.breathing ?? null, protokoll: base.protocol, quelle: base.quelle, anstieg_stehtest: standRise(a.row), msgs: a.msgs, notes: a.notes });
    else rows.push({ ...base, study_id: m.id, lage: m.patch?.posture || 'liegend', kontext: m.patch?.context || autoContext(lp.hour), notiz: m.patch?.note ?? m.note ?? '' });
  }
  for (const e of entries) {
    if (e.deleted_at) continue;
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
      befinden: num(e.wellbeing_0_10), garmin_nacht_hrv: num(e.garmin_night_hrv_ms), anstieg_stehtest: num(e.stand_rise_bpm),
      rohdaten: 0, quelle: e.source || '', qualitaet: e.quality || '',
      strecke: e.route || '', gehen_puls_gleichmaessig: num(e.walk_hr_steady_bpm), erholung_60s: num(e.walk_hrr60_bpm),
      symptome: levelsText(e.symptoms), aktivitaeten: levelsText(e.activities),
      sym_levels: parseLevels(e.symptoms), act_levels: parseLevels(e.activities),
    });
  }
  return rows.sort((a, b) => a.time - b.time);
}

export function filterRows(rows, { protocol = '', lage = '', kontext = '', withSummaries = true } = {}) {
  return rows.filter((r) => (!protocol || r.protocol === protocol) && (!lage || r.lage === lage) && (!kontext || r.kontext === kontext)
    && (withSummaries || r.rohdaten === 1));
}

/** Vergleichbare frühere Messungen (gleiche Lage und Tageszeit): gleiche Lage und gleicher Kontext, keine Atemübung, kein Gehen */
export function comparable(rows, ref, { includeSummaries = false } = {}) {
  return rows.filter((r) => r.id !== ref.id && r.time < ref.time && r.lage === ref.lage && r.kontext === ref.kontext
    && ['morgen', 'ruhe'].includes(rowMode(r)) && isRestProtocol(r) && !isWalkRow(r) && !isWalkRow(ref) && Number.isFinite(r.ln_rmssd) && (includeSummaries || r.rohdaten === 1));
}

/** Mittel der letzten n Ruhemessungen (Rohdaten, ruhe/stehtest) in derselben Haltung vor einem Zeitpunkt */
export function restMeanFor(rows, lage, before, n = 3) {
  const sel = rows.filter((r) => r.kind === 'rec' && r.rohdaten === 1 && r.lage === lage && r.time < before && isRestProtocol(r)
    && ['morgen', 'ruhe'].includes(rowMode(r)) && Number.isFinite(r.puls)).slice(-n);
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
/**
 * Bezug für eine Ruhemessung, in dieser Reihenfolge:
 * (1) ≥ 5 eigene Ruhemessungen gleicher Lage und Tageszeit, (2) ≥ 5 gleicher Lage,
 * (3) Startwert aus den Einstellungen, wenn die Lage passt, (4) sonst keiner.
 * Aus den letzten 30: Mittel ± SD von ln RMSSD, Puls als Mittel und SD.
 */
export function referenceFor(rows, ref, { includeSummaries = false, rest = SETTINGS_REF.rest } = {}) {
  const base = rows.filter((r) => r.id !== ref.id && r.time < ref.time && r.lage === ref.lage
    && ['morgen', 'ruhe'].includes(rowMode(r)) && isRestProtocol(r) && !isWalkRow(r) && Number.isFinite(r.ln_rmssd) && (includeSummaries || r.rohdaten === 1));
  const sameCtx = base.filter((r) => r.kontext === ref.kontext);
  const pick = (sel, kind, label) => {
    const last = sel.slice(-30), ln = meanSd(last.map((r) => r.ln_rmssd)), hrs = last.map((r) => r.puls).filter(Number.isFinite);
    const hr = hrs.length ? meanSd(hrs) : { mu: null, sd: null };
    return { kind, label, n: last.length, mu: ln.mu, sd: ln.sd, hr_mu: hr.mu, hr_sd: hr.sd };
  };
  if (sameCtx.length >= 5) return pick(sameCtx, 'lage_tageszeit', `${sameCtx.slice(-30).length} Messungen, gleiche Lage und Tageszeit`);
  if (base.length >= 5) return pick(base, 'lage', `${base.slice(-30).length} Messungen, gleiche Lage`);
  if (rest && rest.posture === ref.lage && Number.isFinite(rest.ln_rmssd_mean) && Number.isFinite(rest.ln_rmssd_sd)) {
    return { kind: 'settings', label: 'Startwert aus den Einstellungen', n: rest.n ?? null, mu: rest.ln_rmssd_mean, sd: rest.ln_rmssd_sd,
      hr_mu: rest.hr_bpm ?? null, hr_sd: rest.hr_sd ?? null, source: rest.source ?? null };
  }
  return { kind: 'none', n: sameCtx.length, missing: 5 - sameCtx.length };
}

/** Persönlicher Normalbereich (für Grafiken und Ergebniskarte) */
export function normalRange(rows, ref, opts) {
  const R = referenceFor(rows, ref, opts);
  if (R.kind === 'none') return { n: R.n, missing: R.missing };
  const lo = Math.exp(R.mu - R.sd), hi = Math.exp(R.mu + R.sd);
  const v = ref.rmssd;
  return { ...R, lo, hi, pos: !Number.isFinite(v) ? null : v < lo ? 'unter' : v > hi ? 'über' : 'im' };
}
export function normalRangeText(nr) {
  if (!nr) return '';
  if (nr.missing) return `Noch ${nr.missing} Messung${nr.missing > 1 ? 'en' : ''} mit gleicher Lage und Tageszeit, dann zeigt die App deinen persönlichen Normalbereich.`;
  return `Persönlicher Normalbereich (${nr.label}): RMSSD ${fmt(nr.lo)}–${fmt(nr.hi)} ms.` +
    (nr.pos ? ` Diese Messung liegt ${nr.pos === 'im' ? 'im' : nr.pos === 'unter' ? 'unter dem' : 'über dem'} Bereich.` : '');
}

export const DAY_HINT = {
  0: 'Deine Werte liegen in deinem üblichen Bereich.',
  1: (n) => `Ein Wert liegt außerhalb deines Bereichs (${n}). Achte heute auf dein Gefühl.`,
  2: (n) => `Mehrere Werte liegen außerhalb deines Bereichs (${n}). Heute eher ein ruhiger Tag.`,
};
/**
 * Tageshinweis. v = { rmssd, puls, night } (fehlend = null), R = Bezug (referenceFor), nightLow = Untergrenze Nacht-HRV.
 * Auffällig: ln RMSSD < Mittel − 1 SD; Puls > Mittel + max(5, 2·SD); Nacht-HRV < Untergrenze.
 * Gibt null zurück, wenn nichts prüfbar ist.
 */
export function dayHint(v, R, nightLow = SETTINGS_REF.nightLow) {
  const names = []; let checked = 0;
  const hasR = R && R.kind !== 'none';
  if (hasR && Number.isFinite(v.rmssd) && v.rmssd > 0 && Number.isFinite(R.mu) && Number.isFinite(R.sd)) {
    checked++; if (Math.log(v.rmssd) < R.mu - R.sd) names.push('RMSSD');
  }
  if (hasR && Number.isFinite(v.puls) && Number.isFinite(R.hr_mu)) {
    checked++; if (v.puls > R.hr_mu + Math.max(5, 2 * (Number.isFinite(R.hr_sd) ? R.hr_sd : 0))) names.push('Puls');
  }
  if (Number.isFinite(v.night) && Number.isFinite(nightLow)) { checked++; if (v.night < nightLow) names.push('Nacht-HRV'); }
  if (!checked) return null;
  const n = names.length;
  return { count: n, names, text: n === 0 ? DAY_HINT[0] : n === 1 ? DAY_HINT[1](names[0]) : DAY_HINT[2](names.join(', ')) };
}
/** Tageshinweis zu einer Ruhemessung aus dem Verlauf (Nacht-HRV aus dem Tagebuch desselben Tages) */
export function dayHintFor(rows, row) {
  if (!row || row.kind !== 'rec' || !isRestProtocol(row) || !['morgen', 'ruhe'].includes(rowMode(row)) || isWalkRow(row)) return null;
  const day = rows.find((r) => r.kind === 'day' && r.datum === row.datum && Number.isFinite(r.garmin_nacht_hrv));
  const night = Number.isFinite(row.garmin_nacht_hrv) ? row.garmin_nacht_hrv : day ? day.garmin_nacht_hrv : null;
  const h = dayHint({ rmssd: row.rmssd, puls: row.puls, night }, referenceFor(rows, row));
  return h ? { ...h, datum: row.datum } : null;
}

/** 7-Tage-Mittel (gleitend, Kalenderzeit) für eine Spalte; gibt [{time, v}] zurück */
export function mean7(rows, key) {
  const pts = rows.filter((r) => Number.isFinite(r[key]));
  return pts.map((r) => {
    const w = pts.filter((q) => q.time > r.time - 7 * DAY && q.time <= r.time).map((q) => q[key]);
    return { time: r.time, v: w.reduce((a, b) => a + b, 0) / w.length };
  });
}
export function meanLastDays(rows, key, days, now = Date.now()) {
  const v = rows.filter((r) => r.time > now - days * DAY && Number.isFinite(r[key])).map((r) => r[key]);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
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
  const sel = all.filter((r) => !isWalkRow(r) && rowMode(r) !== 'aktivitaet'), walks = all.filter(isWalkRow);
  const acts = all.filter((r) => rowMode(r) === 'aktivitaet' && !isWalkRow(r));
  const head = '| Datum | Zeit | Art | Lage | Puls | RMSSD | Atmung | Extra | Stress | PNS | Anstieg | Befinden | Garmin | Notiz |';
  const sepOf = (h) => '|' + h.split('|').slice(1, -1).map(() => '---').join('|') + '|';
  const n = (v, d = 0) => (Number.isFinite(v) ? Number(v).toFixed(d) : '');
  const cell = (v) => String(v || '').replace(/\|/g, '/').replace(/\n/g, ' ');
  const dt = (r) => `${r.datum.slice(8, 10)}.${r.datum.slice(5, 7)}.`;
  const art = (r) => (r.kind === 'summary' ? `ohne Rohdaten (${r.quelle})` : modeLabel(r));
  const lines = sel.map((r) => `| ${dt(r)} | ${r.uhrzeit} | ${art(r)} | ${r.lage || ''} | ${n(r.puls)} | ${n(r.rmssd)} | ${n(r.atmung_min, 1)} | ${r.extraschlaege ?? ''} | ${n(r.stressindex)} | ${n(r.pns_index, 1)} | ${n(r.anstieg_stehtest)} | ${r.befinden ?? ''} | ${r.garmin_nacht_hrv ?? ''} | ${cell([r.notiz, r.symptome && 'Symptome: ' + r.symptome, r.aktivitaeten && 'Aktivitäten: ' + r.aktivitaeten].filter(Boolean).join(' – '))} |`);
  let out = `HRV-Verlauf, letzte ${days} Tage (${sel.length} Einträge; EKG-Logger, kein Medizinprodukt)\n\n${head}\n${sepOf(head)}\n${lines.join('\n')}\n`;
  if (walks.length) {
    const wh = '| Datum | Zeit | Strecke | Gehdauer (min) | Puls gleichmäßig | Spitze | über Grenze (s) | α1 Median | Erholung 1 min | Notiz |';
    const wl = walks.map((r) => `| ${dt(r)} | ${r.uhrzeit} | ${cell(r.strecke)} | ${n(r.gehen_dauer_s / 60, 1)} | ${n(r.gehen_puls_gleichmaessig)} | ${n(r.gehen_puls_spitze)} | ${n(r.gehen_zeit_ueber_grenze_s)} | ${n(r.gehen_dfa_a1_median, 2)} | ${n(r.erholung_60s)} | ${cell(r.notiz)} |`);
    out += `\nSpaziergänge (${walks.length}; nur innerhalb derselben Strecke vergleichen)\n\n${wh}\n${sepOf(wh)}\n${wl.join('\n')}\n`;
  }
  if (acts.length) {
    const ah = '| Datum | Zeit | Aktivität | Dauer (min) | Puls Mittel | Spitze | über Grenze (s) | Notiz |';
    const al = acts.map((r) => `| ${dt(r)} | ${r.uhrzeit} | ${modeLabel(r)} | ${n(r.aktiv_dauer_s / 60, 1)} | ${n(r.puls)} | ${n(r.aktiv_puls_spitze)} | ${n(r.aktiv_zeit_ueber_grenze_s)} | ${cell(r.notiz)} |`);
    out += `\nAktivitäten (${acts.length})\n\n${ah}\n${sepOf(ah)}\n${al.join('\n')}\n`;
  }
  return out;
}

// ------------------------------------------------------------------ Tagebuch: Stufen als Text („Schwindel:2; Haushalt:1“)
export const LEVELS = ['', 'leicht', 'mittel', 'stark'];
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
