// Import: schon vorhandene Einträge Angabe für Angabe mit dem Backup abgleichen, statt sie ganz zu überspringen.
// Es zählt nur, was im Backup ausgefüllt ist; leere Felder löschen nie etwas.
import { parseLevels, levelsString, LEVELS } from './history.js';
import { Q_STATE, Q_ITEMS, Q_YESNO, LOADS, W_ITEMS, W_FIELDS, EV_WORSE, EV_STRENGTH, EV_TYPES, evTypes, wText, dayOf, estFields, estMark, estUnclear, isEstimated, EST_PART, HEAD_F, HEAD_LEVELS } from './survey.js';

const LEVEL_LISTS = ['symptoms', 'activities']; // „Schwindel:2; Haushalt:1“: jeder Punkt zählt einzeln
const SKIP = new Set(['entry_id', 'kind', 'source', 'quality', 'imported', 'duplicate', 'deleted_at', 'created', 'week_start', 'q_time', 'answered_at', 'est', 'garmin_auto']);
const LABELS = {
  note: 'Notiz', wellbeing_0_10: 'Befinden', garmin_night_hrv_ms: 'Nacht-HRV', steps: 'Schritte', garmin_stress: 'Stress', q_short: 'Schlechter Tag', q_load: 'Belastung', [HEAD_F]: 'Kopf am Morgen',
  datetime: 'Beginn', ev_duration_min: 'Dauer (min)', ev_types: 'Art', ev_strength: 'Stärke', ev_worse: 'Verschlechterung', ev_worse_at: 'Schlechter ab', ev_recovered_at: 'Wieder wie vorher',
  act_name: 'Aktivität', act_min: 'Dauer (min)', act_strength: 'Stufe', plan_time: 'Uhrzeit', mode: 'Art der Messung', counts: 'Zählt mit', posture: 'Lage', context: 'Tageszeit', symptoms: 'Symptome', meal_last_2h: 'Mahlzeit', caffeine: 'Koffein', route: 'Strecke', protocol: 'Protokoll', hr_bpm: 'Puls', rmssd_ms: 'RMSSD', sdnn_ms: 'SDNN',
  stand_symptoms_before: 'Beschwerden vor dem Stehen', stand_symptoms_during: 'Beschwerden beim Stehen', stand_symptoms_after: 'Beschwerden danach',
  ...Object.fromEntries([...Q_ITEMS, ...Q_YESNO, ...Q_STATE, ...W_ITEMS].map((q) => [q.f, q.label.replace(/\?$/, '')])),
};
const YES_NO = new Set([...Q_YESNO, ...Q_STATE].map((q) => q.f).concat( 'q_short', 'counts'));
const TIMES = new Set(['datetime', 'ev_worse_at', 'ev_recovered_at']);
const empty = (v) => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length);
/** Vergleichswert: Zahl oder Text, Zeitpunkt oder Liste gelten unabhängig von der Schreibweise in der Datei als gleich */
const norm = (k, v) => (empty(v) ? '' : TIMES.has(k) && Number.isFinite(Date.parse(v)) ? String(Date.parse(v)) : Array.isArray(v) ? [...v].sort().join('; ') : String(v).replace(/\r\n?/g, '\n').trim());

/** Wert für die Vorschau */
export function showValue(k, v) {
  if (empty(v)) return 'leer';
  if (typeof v === 'boolean') return v ? 'ja' : 'nein';
  if (YES_NO.has(k)) return Number(v) ? 'ja' : 'nein';
  if (TIMES.has(k)) return new Date(v).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
  if (W_FIELDS.includes(k)) return wText(W_ITEMS.find((w) => w.f === k), v) || String(v);
  if (k === 'q_load') return LOADS[v] || String(v);
  if (k === HEAD_F) return HEAD_LEVELS.find(([n]) => n === Number(v))?.[1] || String(v);
  if (k === 'ev_worse') return EV_WORSE[v] || String(v);
  if (k === 'ev_strength' || k === 'act_strength') return EV_STRENGTH[v] || String(v);
  if (k === 'ev_types') return evTypes({ ev_types: v }).map((t) => EV_TYPES[t]).join(', ') || String(v);
  return Array.isArray(v) ? v.join(', ') : String(v);
}
const change = (k, from, to) => ({ label: LABELS[k] || k, from: showValue(k, from), to: showValue(k, to) });

/** Eintrag abgleichen. overwrite=false ergänzt nur, was bisher leer war. → { entry, changes: [{ label, from, to }] } */
export function mergeEntry(old, inc, { overwrite = true } = {}) {
  const entry = { ...old }, changes = [];
  const est = estFields(old), incEst = estFields(inc), took = (k) => (incEst.has(k) ? est.add(k) : est.delete(k)); // nachgetragen oder eigen: gilt je Angabe, wie in der Quelle
  let survey = false;
  // Bis 2.11.0 wurde ein Tag mit mehrzeiliger Notiz beim Einspielen nach der ersten Zeile abgeschnitten (Art „summary“, Rest fehlt): aus dem Backup reparieren
  const cut = (a, b) => (a.kind || 'summary') === 'summary' && (b.kind || 'summary') !== 'summary' && a.entry_id === b.entry_id;
  if (cut(old, inc)) { entry.kind = inc.kind; overwrite = true; changes.push({ label: 'Eintrag', from: 'unvollständig', to: 'repariert' }); }
  for (const [k, v] of Object.entries(inc)) {
    if (SKIP.has(k) || empty(v) || (k === 'datetime' && !['event', 'act', 'plan'].includes(old.kind))) continue;
    if (k === 'note' && cut(inc, old) && String(old.note || '').startsWith(v + '\n')) continue; // abgeschnittene Notiz ersetzt keine vollständige
    if (LEVEL_LISTS.includes(k) && entry.kind === 'day') {
      const have = parseLevels(old[k]), now = { ...have };
      for (const [name, level] of Object.entries(parseLevels(v))) {
        if (have[name] === level || (have[name] && !overwrite)) continue;
        now[name] = level; changes.push({ label: name, from: have[name] ? LEVELS[have[name]] : 'leer', to: LEVELS[level] });
      }
      const s = levelsString(now); if (s !== (old[k] ?? null)) took(k);
      entry[k] = s;
    } else if (norm(k, old[k]) !== norm(k, v) && (overwrite || empty(old[k]))) {
      entry[k] = v; took(k); changes.push(change(k, old[k], v));
      if (/^[qw]_/.test(k)) survey = true;
    }
  }
  // Von Garmin eingetragene Werte: Herkunft mitnehmen, wo jetzt der Wert aus dem Backup steht
  for (const [k, v] of Object.entries(inc.garmin_auto || {})) if (old.garmin_auto?.[k] == null && norm(k, entry[k]) === norm(k, inc[k])) entry.garmin_auto = { ...entry.garmin_auto, [k]: v };
  // Uhrzeit der Abfrage gehört zu den Antworten und wechselt nur mit ihnen
  if (survey) for (const k of ['q_time', 'answered_at']) if (!empty(inc[k])) entry[k] = inc[k];
  if (changes.length && (isEstimated(old) || isEstimated(inc))) Object.assign(entry, estUnclear(old) || estUnclear(inc) ? { quality: EST_PART, est: null } : estMark(entry, est));
  return { entry, changes };
}

/** Angaben zu einer vorhandenen Aufnahme (Notiz, Symptome, Lage …); die Rohdaten sind gleich und bleiben. → { patch, changes } */
export function mergeContext(have, inc, keys, { overwrite = true } = {}) {
  const patch = {}, changes = [];
  for (const k of keys) {
    let v = inc[k];
    if (empty(v)) continue;
    if (k === 'symptoms' && Array.isArray(v) && Array.isArray(have[k])) v = [...new Set([...have[k], ...v])]; // ergänzen, nichts streichen
    else if (!overwrite && !empty(have[k])) continue;
    if (norm(k, have[k]) !== norm(k, v)) { patch[k] = v; changes.push(change(k, have[k], v)); }
  }
  return { patch, changes };
}

/** Übrig gebliebene Zeile einer abgeschnittenen mehrzeiligen Notiz (Einspielen bis 2.11.0): kein Datum, nirgends sichtbar */
export const isFragment = (e) => (e.kind || 'summary') === 'summary' && !/^\d{4}-\d\d-\d\d/.test(e.datetime || '');

/** Vorhandenen Eintrag finden: gleiche ID, beim Tagebuch auch derselbe Kalendertag */
export function findEntry(entries, inc) {
  return entries.find((e) => e.entry_id === inc.entry_id)
    || (inc.kind === 'day' && entries.find((e) => e.kind === 'day' && !e.deleted_at && dayOf(e.datetime) === dayOf(inc.datetime))) || null;
}
