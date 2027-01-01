// Selbst gemessene Aktivitäten (Spaziergang, offene Messung) in der Tageskurve: Jede Messung wird ein Eintrag der Art „act“, auch frühere.
// Die Stufe bleibt leer, bis jemand sie antippt: Ohne Stufe zählt der Eintrag nicht als Belastung.
import { actsOf } from './survey.js';

/** Kürzere Messungen werden nicht eingetragen. OPEN_NAME: gemessen, aber unbekannt, was es war */
export const REC_MIN = 5, OPEN_NAME = 'Offene Messung';
const PRE = 'act-messung-', NAMES = { spaziergang: 'Spaziergang', haushalt: 'Haushalt', arztbesuch: 'Arzttermin' };
export const isRecAct = (e) => String(e?.entry_id).startsWith(PRE);
/** Automatisch eingetragen und noch nicht bewertet */
export const isOpen = (e) => isRecAct(e) && !e.act_strength;
/** Bei einer offenen Messung fehlt auch, was es war */
export const isNameless = (e) => isOpen(e) && e.act_name === OPEN_NAME;
/**
 * Abgleich der Messungen mit den Einträgen → { add: neue Einträge, drop: Kennungen, die wegfallen }. walkS(Kennung): Gehzeit in s aus der Auswertung, falls bekannt.
 * Ausgelassen wird, was jemand gelöscht hat (gone: Kennungen) und was schon von Hand eingetragen ist: dieselbe Aktivität zur selben Zeit,
 * bei einer offenen Messung jede benannte. Bewertete Einträge bleiben immer, unbewertete fallen mit ihrer Messung weg.
 */
export function planRecActs(metas, entries, gone = [], walkS = () => null) {
  const acts = actsOf(entries), own = acts.filter((e) => e.act_name && !isRecAct(e)).map((e) => ({ name: e.act_name, a: Date.parse(e.datetime), b: Date.parse(e.datetime) + e.act_min * 60000 }));
  const want = new Map(), skip = new Set(gone);
  for (const m of metas) {
    const walk = m.protocol === 'gehen', t = Date.parse(m.started), id = PRE + m.id;
    if (!(walk || m.protocol === 'aktivitaet') || m.deleted_at || m.status === 'recording' || m.demo || m.synthetic || !Number.isFinite(t) || skip.has(id)) continue;
    const s = (walk && (m.walkEnd || walkS(m.id))) || m.wallDuration || m.duration; // ohne das Stehen nach dem Gehen
    if (!(s >= REC_MIN * 60 && s <= 86400)) continue;
    const name = walk ? NAMES.spaziergang : NAMES[m.activity] || OPEN_NAME;
    if (own.some((o) => (name === OPEN_NAME || o.name === name) && o.a < t + s * 1000 && o.b > t)) continue;
    want.set(id, { entry_id: id, kind: 'act', source: 'EKG-Logger (Messung)', quality: 'automatisch', datetime: new Date(t).toISOString(), act_name: name, act_min: Math.round(s / 60), act_strength: null });
  }
  const have = new Set(entries.map((e) => e.entry_id));
  return { add: [...want.values()].filter((e) => !have.has(e.entry_id)), drop: acts.filter((e) => isOpen(e) && !want.has(e.entry_id)).map((e) => e.entry_id) };
}
