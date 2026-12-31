// Testdaten zur Tageskurve in einer Datei, zum Prüfen der Schwellen in daycurve.js (IMPORT_FORMAT.md, „Testdaten zur Tageskurve“).
// Wie anonexport.js: nur Erlaubtes wird neu geschrieben. Tage zählen rückwärts ab heute, Uhrzeiten in Minuten; kein Datum, kein Freitext.
import { minuteOf, actFrom } from './daycurve.js';
import { addDays, dayOf } from './survey.js';
import { DIARY_ACTIVITIES } from './views.js';

export const CURVE_FORMAT = 'tageskurve-test', CURVE_NAME = 'tageskurve-testdaten.json', CURVE_DAYS = 30, STEP = 2;
const KNOWN = [...DIARY_ACTIVITIES, 'Telefonat', 'Duschen', 'Aufregung', 'Lärm und Reize'], CAT = { k: 'eigene (kognitiv)', p: 'eigene (körperlich)', b: 'eigene (beides)' };
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const minute = (ms, day) => (isNum(ms) && new Date(ms).toISOString().slice(0, 10) === day ? Math.floor((ms % 86400000) / 60000) : null); // Uhrzeit der Uhr, als wäre sie UTC
/** pulse: Map Tag → Garmins Pulsreihe, watch: Tageswerte der Uhr, rows: Verlaufszeilen, acts: benannte Aktivitäten, catOf(Name) → k/p/b/n */
export function curveExport({ today, version, pulse, watch, rows, acts, catOf = () => null }) {
  const days = [];
  for (let back = 0; back < CURVE_DAYS; back++) {
    const day = addDays(today, -back), values = pulse.get(day); if (!values) continue;
    const puls = Array(1440 / STEP).fill(null);
    for (const p of values) if (Array.isArray(p) && isNum(p[0]) && isNum(p[1]) && dayOf(p[0]) === day) puls[Math.floor(minuteOf(p[0]) / STEP)] = p[1];
    const w = watch.find((x) => x.date === day), next = watch.find((x) => x.date === addDays(day, 1)), row = rows.find((r) => r.kind === 'day' && r.datum === day);
    days.push({
      tag: 0 - back, aufgewacht_min: minute(w?.sleep_end, day), eingeschlafen_min: minute(next?.sleep_start, day),
      einbruch: row?.einbruch === 1, infekt: row?.infekt === 1,
      uhr: (w?.activities || []).filter((a) => /^\d\d:\d\d$/.test(a.time) && isNum(a.duration_s)).map((a) => ({ ab_min: Number(a.time.slice(0, 2)) * 60 + Number(a.time.slice(3)), dauer_min: Math.round(a.duration_s / 60), art: /^[a-z_]{1,40}$/.test(a.type) ? a.type : null })),
      benannt: acts.filter((e) => dayOf(Date.parse(e.datetime)) === day).map((e) => ({ ab_min: actFrom(e), dauer_min: Number(e.act_min), name: !e.act_name ? null : KNOWN.includes(e.act_name) ? e.act_name : CAT[catOf(e.act_name)] || 'eigene', stufe: [1, 2, 3].includes(e.act_strength) ? e.act_strength : null })),
      puls,
    });
  }
  return { format: CURVE_FORMAT, format_version: 1, app_version: version, schritt_min: STEP, tage: days };
}
