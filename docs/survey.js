// Fragen des Tagebuchs: Abendabfrage (0–10), Wochenfragebogen und Belastungsereignisse. Nur Definitionen und Umwandlung,
// keine Rechnung (weekly.js) und keine Darstellung (surveyview.js).
// Selbst gebaut und nicht wissenschaftlich geprüft: taugt nur für den Vergleich einer Person mit sich selbst.

const pad = (n) => String(n).padStart(2, '0');
/** Kalendertag (Ortszeit) als JJJJ-MM-TT */
export const dayOf = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
/** Kalendertag verschieben; rechnet in UTC, damit die Zeitumstellung keine Rolle spielt */
export const addDays = (key, n) => new Date(Date.parse(key + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
/** Montag der Woche, in der der Tag liegt */
export const mondayOf = (key) => addDays(key, -((new Date(key + 'T00:00:00Z').getUTCDay() + 6) % 7));
export const dm = (key) => `${key.slice(8)}.${key.slice(5, 7)}.`;
export const weekLabel = (monday) => `${dm(monday)}–${dm(addDays(monday, 6))}`;

// ------------------------------------------------------------------ Abendabfrage
/** f: Feld im Tageseintrag, col: Spalte in verlauf.csv. Die ersten beiden entscheiden über das Wochenurteil. */
export const Q_ITEMS = [
  { f: 'q_fatigue', col: 'erschoepfung', label: 'Erschöpfung' },
  { f: 'q_cognition', col: 'denkprobleme', label: 'Denkprobleme' },
  { f: 'q_dizziness', col: 'schwindel', label: 'Schwindel' },
  { f: 'q_headache', col: 'kopfschmerz', label: 'Kopfschmerz' },
  { f: 'q_muscle_pain', col: 'muskelschmerz', label: 'Muskelschmerz' },
  { f: 'q_muscle_weakness', col: 'muskelschwaeche', label: 'Muskelschwäche' },
];
export const Q_YESNO = [
  { f: 'q_crash', col: 'einbruch', label: 'Einbruch heute?', help: '' },
  { f: 'q_infection', col: 'infekt', label: 'Infekt oder Fieber?', help: '' },
];
/** Dip und „tired & wired“ stehen neben q_crash, damit „Einbruch“ seine Bedeutung behält. Gefragt wird alles zusammen als ein Tageszustand */
export const Q_STATE = [{ f: 'q_dip', col: 'dip', label: 'Dip heute?' }, { f: 'q_wired', col: 'tired_wired', label: 'Tired & wired heute?' }];
export const STATE_LABEL = { none: 'nein', dip: 'Dip', crash: 'Einbruch', wired: 'Tired & wired' };
export const LOADS = { weniger: 'weniger', ueblich: 'wie üblich', mehr: 'mehr' };
export const Q_NUM_FIELDS = [...Q_ITEMS.map((q) => q.f), ...Q_YESNO.map((q) => q.f), ...Q_STATE.map((q) => q.f), 'q_short'];
export const Q_FIELDS = [...Q_NUM_FIELDS, 'q_load', 'q_time'];
export const Q_COLS = [...Q_ITEMS.map((q) => q.col), ...Q_YESNO.map((q) => q.col), 'belastung_gefuehl', 'schlechter_tag', 'abfrage_zeit', ...Q_STATE.map((q) => q.col), 'kopf_morgen'];
/** „Wie ist der Kopf heute?“ am Morgen, ein Tipp auf der Startseite. Gehört nicht zur Abendabfrage und zählt dort nicht als Antwort */
export const HEAD_F = 'head_morning', HEAD_LEVELS = [[1, 'klar'], [2, 'mittel'], [3, 'schlecht']];
/** Gefragt wird morgens von 4 bis 13 Uhr, nachtragen geht im Tagebuch */
export const headAsk = (e, hour) => hour >= 4 && hour < 13 && e?.[HEAD_F] == null;

/** wurde an diesem Tag etwas in der Abendabfrage beantwortet? */
export const qAnswered = (e) => !!e && (Q_NUM_FIELDS.some((f) => f !== 'q_short' && e[f] != null) || e.q_load != null);
/** Abendabfrage erledigt? Der Tageszustand allein genügt nicht, denn nach ihm fragt schon morgens die Startseite */
export const eveningDone = (e) => !!e && ([...Q_ITEMS.map((q) => q.f), 'q_infection'].some((f) => e[f] != null) || e.q_load != null);

// ------------------------------------------------------------------ Dip, Einbruch und die Tage danach
/** 'crash' | 'wired' | 'dip' | 'none' (gefragt und verneint) | null (unbekannt) */
export const dayState = (e) => (!e ? null : Number(e.q_crash) === 1 ? 'crash' : Number(e.q_wired) === 1 ? 'wired' : Number(e.q_dip) === 1 ? 'dip' : e.q_crash != null ? 'none' : null);
/** Antwort → Felder; null löscht alle drei */
export const stateFields = (s) => (s === null ? { q_crash: null, q_dip: null, q_wired: null } : { q_crash: Number(s === 'crash'), q_dip: Number(s === 'dip'), q_wired: Number(s === 'wired') });
/** So viele Tage ohne Antwort darf es geben, bevor die App nicht mehr nach einem alten Einbruch fragt */
export const FOLLOW_DAYS = 14;
/** Läuft vor dem Tag `day` noch ein Einbruch (oder „tired & wired“)? → { state, since } mit Stand der letzten Antwort und erstem Tag, sonst null */
export function crashFollow(entries, day) {
  const by = new Map();
  for (const e of entries) if (e.kind === 'day' && !e.deleted_at) { const k = dayOf(e.datetime); if (!by.has(k) || e.entry_id === 'day-' + k) by.set(k, e); }
  let state = null, since = null;
  for (let k = addDays(day, -1), gap = 0; gap < FOLLOW_DAYS; k = addDays(k, -1)) {
    const s = dayState(by.get(k));
    if (s === null) { gap++; continue; }
    if (s !== 'crash' && s !== 'wired') break;
    state ||= s; since = k; gap = 0;
  }
  return state && { state, since };
}
/** Antworten zur Auswahl: [Zustand, Text]. Während eines Einbruchs fragt die App nach dem Verlauf statt nach „nein / Dip / Einbruch“ */
export const stateOptions = (follow) => (follow
  ? [['crash', follow.state === 'crash' ? 'Weiter' : 'Einbruch'], ['wired', 'W&T'], ['none', 'Ende']] // nach W&T wäre „Weiter“ zweideutig
  : [['none', 'nein'], ['dip', 'Dip'], ['crash', 'Einbruch']]);
export const STATE_HELP = 'Dip: sehr müde nach zu viel, erholt sich schnell. Einbruch (Crash): deutlich schlechter als sonst, der Alltag ging nicht wie üblich.';

// ------------------------------------------------------------------ Aus der Akte Nachgetragenes (nachtrag.js)
/** Kennzeichen in `quality`: ganzer Tag geschätzt, oder auch Eigenes dabei (selbst ausgefüllt oder nachträglich geändert) */
export const EST_ALL = 'nachgetragen, geschätzt', EST_PART = 'teils nachgetragen, geschätzt';
/** Felder, die nachgetragen sein können → Name in den Verlaufszeilen (history.js). Der Tageszustand sind drei Felder, die zusammengehören */
export const EST_ROW = { wellbeing_0_10: 'befinden', ...Object.fromEntries([...Q_ITEMS, ...Q_YESNO, ...Q_STATE].map((q) => [q.f, q.col])), q_load: 'belastung_gefuehl', symptoms: 'sym_levels', activities: 'act_levels', note: 'notiz' };
const STATE_F = ['q_crash', 'q_dip', 'q_wired'], filled = (v) => v !== null && v !== undefined && v !== '';
export const isEstimated = (e) => e?.kind === 'day' && [EST_ALL, EST_PART].includes(e.quality);
/** 3.21.0 merkte sich nicht, welche Angaben geschätzt sind. War der Tag schon teils eigen, lässt es sich nicht mehr trennen */
export const estUnclear = (e) => isEstimated(e) && !filled(e.est) && e.quality === EST_PART;
/** Nachgetragene Felder eines Tages (Set); bei estUnclear vorsichtshalber alle ausgefüllten */
export function estFields(e) {
  if (!isEstimated(e)) return new Set();
  const all = Object.keys(EST_ROW).filter((f) => filled(e[f]));
  if (!filled(e.est)) return new Set(all);
  const own = new Set(String(e.est).split(';').map((s) => s.trim()));
  return new Set(all.filter((f) => own.has(f)));
}
/** Kennzeichen zu einer Menge nachgetragener Felder; e: der Eintrag mit seinen neuen Werten */
export function estMark(e, est) {
  const all = Object.keys(EST_ROW).filter((f) => filled(e[f])), l = all.filter((f) => est.has(f));
  return l.length ? { est: l.join('; '), quality: l.length === all.length ? EST_ALL : EST_PART } : { est: null, quality: 'eigene Angabe' };
}
/** Von Hand geändert (v: neue Werte): Diese Felder sind ab jetzt eigene Angaben */
export function estAfterEdit(prev, v) {
  if (!isEstimated(prev)) return { quality: 'eigene Angabe' };
  if (estUnclear(prev)) return { quality: EST_PART };
  const est = estFields(prev), diff = (f) => f in v && (v[f] ?? null) !== (prev[f] ?? null), state = STATE_F.some(diff);
  for (const f of [...est]) if (diff(f) || (state && STATE_F.includes(f))) est.delete(f);
  return estMark({ ...prev, ...v }, est);
}
/** Nachgetragenes entfernen, Eigenes und Uhrwerte bleiben → Eintrag, oder null, wenn nichts übrig ist */
export function withoutEst(e) {
  const out = { ...e, est: null, quality: 'eigene Angabe' };
  for (const f of estFields(e)) out[f] = null;
  if (!qAnswered(out)) out.q_time = null;
  return qAnswered(out) || ['q_short', HEAD_F, 'wellbeing_0_10', 'garmin_night_hrv_ms', 'steps', 'garmin_stress', 'note', 'symptoms', 'activities'].some((f) => filled(out[f])) ? out : null;
}

/** Tageseintrag → Spalten; fehlende Antworten bleiben null und werden nie zu 0 */
export function qRow(e) {
  const n = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  return {
    ...Object.fromEntries([...Q_ITEMS, ...Q_YESNO, ...Q_STATE].map((q) => [q.col, n(e[q.f])])),
    belastung_gefuehl: e.q_load || null, schlechter_tag: n(e.q_short), abfrage_zeit: e.q_time || null, kopf_morgen: n(e[HEAD_F]),
  };
}

// ------------------------------------------------------------------ Wochenfragebogen
export const W_QUESTION = 'Was ging in den letzten 7 Tagen meistens, ohne dass es danach deutlich schlechter wurde?';
export const W_NOTE = 'Selbst gebaut, nicht geprüft. Nur zum Vergleich mit dir selbst.';
export const NA = 'na';
/** Stufen von wenig nach viel; der Index ist der gespeicherte Wert */
export const W_ITEMS = [
  { f: 'w_talk', label: 'Gespräch am Stück', levels: ['unter 5 min', '5–10 min', '10–20 min', '20–40 min', 'über 40 min', 'wie vor der Erkrankung'] },
  { f: 'w_focus', label: 'Kopfarbeit am Stück', levels: ['unter 10 min', '10–20 min', '20–30 min', '30–60 min', 'über 60 min', 'wie vor der Erkrankung'] },
  { f: 'w_recovery', label: 'Nach 30 min Kopfarbeit', levels: ['so lange geht nicht', 'muss schlafen', 'über 30 min hinlegen', '10–30 min ruhige Pause', 'unter 10 min Pause', 'keine Pause nötig'] },
  { f: 'w_work', label: 'Kopfarbeit am Tag', levels: ['keine', 'unter 30 min', '30–60 min', '1–2 h', '2–4 h', '4–6 h', 'voller Arbeitstag'] },
  { f: 'w_stand', label: 'Stehen am Stück', levels: ['unter 2 min', '2–5 min', '5–10 min', '10–20 min', '20–60 min', 'über 60 min'] },
  { f: 'w_walk', label: 'Gehen draußen am Stück', levels: ['gar nicht', 'unter 10 min', '10–15 min', '15–30 min', '30–60 min', 'über 60 min'] },
  { f: 'w_stairs', label: 'Treppe', levels: ['geht nicht', 'eine Etage mit Pause', 'eine Etage ohne Pause', 'zwei Etagen ohne Pause', 'drei Etagen ohne Pause', 'wie vor der Erkrankung'] },
  { f: 'w_house', label: 'Haushalt am Tag', levels: ['nichts', 'eine kleine Sache', 'zwei bis drei kleine Sachen', 'eine größere, z. B. Einkauf', 'mehrere größere', 'wie vor der Erkrankung'] },
];
export const W_FIELDS = W_ITEMS.map((w) => w.f);
export const weekEntryId = (monday) => 'week-' + monday;
export const wText = (item, v) => (v === NA ? 'nicht vorgekommen' : Number.isInteger(v) ? item.levels[v] ?? '' : '');

// ------------------------------------------------------------------ Belastungsereignisse
export const EV_TYPES = { koerperlich: 'körperlich', geistig: 'geistig', emotional: 'emotional' };
export const EV_STRENGTH = ['', 'leicht', 'mittel', 'schwer'];
export const EV_WORSE = { offen: 'noch offen', nein: 'nein', ja: 'ja' };
export const EV_NUM_FIELDS = ['ev_duration_min', 'ev_strength'];
export const EV_FIELDS = ['ev_duration_min', 'ev_types', 'ev_strength', 'ev_worse', 'ev_worse_at', 'ev_recovered_at'];
export const evTypes = (e) => String(e.ev_types || '').split(';').map((s) => s.trim()).filter((s) => EV_TYPES[s]);
/** Folge noch nicht abgeschlossen eingetragen: Verschlechterung offen oder Erholung fehlt */
export const evOpen = (e) => e.ev_worse !== 'nein' && !(e.ev_worse === 'ja' && e.ev_recovered_at);

/** Eintragsarten neben Tag und „ohne Rohdaten“: eigene Listen, nie in Verlaufszeilen */
export const SURVEY_KINDS = ['event', 'week', 'act', 'plan'];
/** Benannte Abschnitte der Tageskurve: Beginn (datetime), Name, Dauer in Minuten, Stufe 1–3. Ohne Name: „weiß ich nicht mehr“ */
export const ACT_FIELDS = ['act_name', 'act_min', 'act_strength'];
export const actsOf = (entries) => entries.filter((e) => e.kind === 'act' && !e.deleted_at && e.act_min > 0 && Number.isFinite(Date.parse(e.datetime))).sort((a, b) => Date.parse(a.datetime) - Date.parse(b.datetime));
export const eventsOf = (entries) => entries.filter((e) => e.kind === 'event' && !e.deleted_at && Number.isFinite(Date.parse(e.datetime)))
  .sort((a, b) => Date.parse(a.datetime) - Date.parse(b.datetime));
export const weeksOf = (entries) => entries.filter((e) => e.kind === 'week' && !e.deleted_at && /^\d{4}-\d\d-\d\d$/.test(e.week_start || ''))
  .sort((a, b) => (a.week_start < b.week_start ? -1 : 1));

/** Spalten für summaries.csv (Backup) und das Einlesen */
export const SURVEY_COLS = [...Q_FIELDS, ...EV_FIELDS, 'week_start', 'answered_at', ...W_FIELDS, ...ACT_FIELDS, HEAD_F, 'plan_time'];
export const SURVEY_NUM_COLS = [...Q_NUM_FIELDS, ...EV_NUM_FIELDS, 'act_min', 'act_strength', HEAD_F];
/** Antwort des Wochenfragebogens aus Text: Stufe oder „nicht vorgekommen“ */
export const parseW = (v) => (v === NA ? NA : v === '' || v == null || !Number.isInteger(Number(v)) ? null : Number(v));
