// Aktivitäten, die schon aufgezeichnet sind, in der Tageskurve: selbst gemessene (Spaziergang, offene Messung) und auf der Garmin-Uhr gestartete.
// Jede wird ein Eintrag der Art „act“, auch frühere. Die Stufe bleibt leer, bis jemand sie antippt: Ohne Stufe zählt der Eintrag nicht als Belastung.
import { actsOf } from './survey.js';
import { timeAt } from './daycurve.js';

/** Kürzeres wird nicht eingetragen. OPEN_NAME, WATCH_NAME: aufgezeichnet, aber unbekannt, was es war */
export const REC_MIN = 5, OPEN_NAME = 'Offene Messung', WATCH_NAME = 'Aktivität laut Uhr';
const REC = 'act-messung-', WATCH = 'act-uhr-', NAMES = { spaziergang: 'Spaziergang', haushalt: 'Haushalt', arztbesuch: 'Arzttermin' };
const idOf = (e) => String(e?.entry_id);
export const isRecAct = (e) => idOf(e).startsWith(REC) || idOf(e).startsWith(WATCH);
/** Automatisch eingetragen und noch nicht bewertet */
export const isOpen = (e) => isRecAct(e) && !e.act_strength;
const unnamed = (n) => n === OPEN_NAME || n === WATCH_NAME;
/** Es fehlt auch, was es war */
export const isNameless = (e) => isOpen(e) && unnamed(e.act_name);
/** Garmins Art → Name im Tagebuch; null: keine Anstrengung (Atemübung, Meditation) */
export function watchName(type) {
  const t = String(type || '');
  if (/breath|meditation/.test(t)) return null;
  if (/walking|hiking/.test(t)) return 'Spaziergang';
  if (/driving/.test(t)) return 'Autofahren';
  return /running|cycling|biking|swimming|strength|yoga|pilates|cardio|elliptical|rowing|training|fitness|stair|climbing|skiing|skating/.test(t) ? 'Sport' : WATCH_NAME;
}
const shared = (x, y) => Math.min(x.b, y.b) - Math.max(x.a, y.a), len = (x) => x.b - x.a;
/** Derselbe Vorgang aus Uhr und Gurt: Der kürzere liegt mindestens zur Hälfte im anderen (selten zugleich gestartet und beendet) */
const twin = (x, y) => shared(x, y) >= Math.min(len(x), len(y)) / 2;
/** x schon eingetragen? Dieselbe Aktivität zur selben Zeit, bei Unbenanntem jede benannte; eine andere körperliche nur, wenn beide Zeiten sich mindestens zur Hälfte decken */
const entered = (x, o, body) => shared(x, o) > 0 && (unnamed(x.name) || o.name === x.name || (body(o.name) && shared(x, o) >= Math.max(len(x), len(o)) / 2));
/**
 * Abgleich mit den Einträgen → { add: neue Einträge, drop: Kennungen, die wegfallen }. metas: Messungen, days: Tage der Uhr (garmin.js) mit activities,
 * gone: gelöschte Kennungen, walkS(Kennung): Gehzeit in s aus der Auswertung, falls bekannt, body(Name): körperlich?
 * Vorrang: von Hand Eingetragenes und Bewertetes, dann die eigene Messung, dann die Uhr. Bewertetes bleibt immer, Unbewertetes fällt mit seiner Quelle weg.
 */
export function planRecActs({ metas = [], days = [], entries = [], gone = [], walkS = () => null, body = () => false }) {
  const acts = actsOf(entries), span = (e) => ({ id: e.entry_id, name: e.act_name, a: Date.parse(e.datetime), b: Date.parse(e.datetime) + e.act_min * 60000 });
  const own = acts.filter((e) => e.act_name && !isOpen(e)).map(span), skip = new Set(gone), want = new Map();
  const put = (x, source) => {
    if (skip.has(x.id) || own.some((o) => o.id !== x.id && entered(x, o, body))) return;
    want.set(x.id, { entry_id: x.id, kind: 'act', source, quality: 'automatisch', datetime: new Date(x.a).toISOString(), act_name: x.name, act_min: Math.round(len(x) / 60000), act_strength: null });
  };
  const long = (s) => s >= REC_MIN * 60 && s <= 86400, recs = [];
  for (const m of metas) {
    const walk = m.protocol === 'gehen', a = Date.parse(m.started);
    if (!(walk || m.protocol === 'aktivitaet') || m.deleted_at || m.status === 'recording' || m.demo || m.synthetic || !Number.isFinite(a)) continue;
    const s = (walk && (m.walkEnd || walkS(m.id))) || m.wallDuration || m.duration; // ohne das Stehen nach dem Gehen
    if (long(s)) recs.push({ id: REC + m.id, name: walk ? NAMES.spaziergang : NAMES[m.activity] || OPEN_NAME, a, b: a + s * 1000 });
  }
  for (const r of recs) put(r, 'EKG-Logger (Messung)');
  // Bewertete Einträge zählen auch mit geändertem Namen als dieselbe Messung; recs enthält auch Messungen, deren Eintrag jemand gelöscht hat
  const taken = [...recs, ...own.filter((o) => o.id.startsWith(REC))];
  for (const d of days) for (const x of d.activities || []) {
    const name = watchName(x.type);
    if (!name || !/^\d\d:\d\d$/.test(x.time) || !long(x.duration_s)) continue;
    const a = timeAt(d.date, Number(x.time.slice(0, 2)) * 60 + Number(x.time.slice(3))), w = { id: `${WATCH}${x.id ?? `${d.date}-${x.time}`}`, name, a, b: a + x.duration_s * 1000 };
    if (!taken.some((r) => twin(w, r))) put(w, 'Garmin (Uhr)');
  }
  const have = new Set(entries.map((e) => e.entry_id));
  return { add: [...want.values()].filter((e) => !have.has(e.entry_id)), drop: acts.filter((e) => isOpen(e) && !want.has(e.entry_id)).map((e) => e.entry_id) };
}
