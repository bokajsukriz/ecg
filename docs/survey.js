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
  { f: 'q_crash', col: 'einbruch', label: 'Einbruch heute?', help: 'deutlich schlechter als sonst, der Alltag ging nicht wie üblich' },
  { f: 'q_infection', col: 'infekt', label: 'Infekt oder Fieber?', help: '' },
];
export const LOADS = { weniger: 'weniger', ueblich: 'wie üblich', mehr: 'mehr' };
export const Q_NUM_FIELDS = [...Q_ITEMS.map((q) => q.f), ...Q_YESNO.map((q) => q.f), 'q_short'];
export const Q_FIELDS = [...Q_NUM_FIELDS, 'q_load', 'q_time'];
export const Q_COLS = [...Q_ITEMS.map((q) => q.col), ...Q_YESNO.map((q) => q.col), 'belastung_gefuehl', 'schlechter_tag', 'abfrage_zeit'];
/** wurde an diesem Tag etwas in der Abendabfrage beantwortet? */
export const qAnswered = (e) => !!e && (Q_NUM_FIELDS.some((f) => f !== 'q_short' && e[f] != null) || e.q_load != null);
/** Tageseintrag → Spalten; fehlende Antworten bleiben null und werden nie zu 0 */
export function qRow(e) {
  const n = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  return {
    ...Object.fromEntries([...Q_ITEMS, ...Q_YESNO].map((q) => [q.col, n(e[q.f])])),
    belastung_gefuehl: e.q_load || null, schlechter_tag: n(e.q_short), abfrage_zeit: e.q_time || null,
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
export const SURVEY_KINDS = ['event', 'week'];
export const eventsOf = (entries) => entries.filter((e) => e.kind === 'event' && !e.deleted_at && Number.isFinite(Date.parse(e.datetime)))
  .sort((a, b) => Date.parse(a.datetime) - Date.parse(b.datetime));
export const weeksOf = (entries) => entries.filter((e) => e.kind === 'week' && !e.deleted_at && /^\d{4}-\d\d-\d\d$/.test(e.week_start || ''))
  .sort((a, b) => (a.week_start < b.week_start ? -1 : 1));

/** Spalten für summaries.csv (Backup) und das Einlesen */
export const SURVEY_COLS = [...Q_FIELDS, ...EV_FIELDS, 'week_start', 'answered_at', ...W_FIELDS];
export const SURVEY_NUM_COLS = [...Q_NUM_FIELDS, ...EV_NUM_FIELDS];
/** Antwort des Wochenfragebogens aus Text: Stufe oder „nicht vorgekommen“ */
export const parseW = (v) => (v === NA ? NA : v === '' || v == null || !Number.isInteger(Number(v)) ? null : Number(v));
