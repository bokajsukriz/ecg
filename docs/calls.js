// Telefonate in der Android-App: Beginn und Dauer aus der Anrufliste (Calls.java) werden Aktivitäten der Tageskurve (Einträge der Art „act“).
// Nummern und Namen kommen hier nie an. Die Stufe bleibt leer, bis jemand sie antippt: Ein Telefonat ohne Stufe zählt nicht als Belastung.
import { actsOf } from './survey.js';

/** Kürzere Gespräche werden nicht eingetragen */
export const CALL_MIN = 5, CALL_NAME = 'Telefonat';
const PRE = 'act-anruf-';
export const isCall = (e) => String(e?.entry_id).startsWith(PRE);
/** Automatisch eingetragen und noch nicht bewertet */
export const isOpen = (e) => isCall(e) && !e.act_strength;
/**
 * Neue Einträge zu calls: [[Beginn in ms, Dauer in s], …]. Ausgelassen wird, was schon da ist, was jemand gelöscht hat (gone: Kennungen)
 * und was sich mit einem von Hand eingetragenen Telefonat überschneidet.
 */
export function planCalls(calls, entries, gone = [], now = Date.now()) {
  const have = new Set([...entries.map((e) => e.entry_id), ...gone]), own = actsOf(entries).filter((e) => e.act_name === CALL_NAME && !isCall(e)).map((e) => [Date.parse(e.datetime), e.act_min * 60000]);
  const out = [];
  for (const [t, s] of calls) {
    const id = PRE + t;
    if (!(t > 0 && t <= now && s >= CALL_MIN * 60 && s <= 86400) || have.has(id) || own.some(([a, d]) => a < t + s * 1000 && a + d > t)) continue;
    have.add(id);
    out.push({ entry_id: id, kind: 'act', source: 'Android (Anrufliste)', quality: 'automatisch', datetime: new Date(t).toISOString(), act_name: CALL_NAME, act_min: Math.round(s / 60), act_strength: null });
  }
  return out;
}

const N = () => globalThis.ekgNative;
export const granted = () => N().call('calls.status');
/** Fragt Android um Erlaubnis → erlaubt? Nach zweimal „Nicht zulassen“ antwortet Android ohne Rückfrage mit nein */
export const ask = () => N().call('calls.ask');
export const fetchCalls = () => N().call('calls.get', { min: CALL_MIN * 60 });

/** Abschnitt unter „Mehr“. n: eingetragene Telefonate, open: davon ohne Stufe */
export function callsMoreHtml(on, ok, n, open) {
  const btn = (act, text, cls = '') => `<button type="button"${cls ? ` class="${cls}"` : ''} data-calls="${act}">${text}</button>`, wipe = open ? btn('wipe', 'Unbewertete löschen', 'secondary') : '';
  const count = n ? ` ${n} ${n === 1 ? 'Telefonat ist' : 'Telefonate sind'} eingetragen${open ? `, ${open === n ? 'noch ohne Stufe' : `${open} noch ohne Stufe`}` : ''}.` : '';
  if (!on) return `<p class="small">Trägt Telefonate ab ${CALL_MIN} Minuten von selbst unter der Pulskurve und als Aktivität ein, auch frühere, soweit sie noch in der Anrufliste stehen.</p>
    <p class="small">Gespeichert werden nur Beginn und Dauer, keine Namen oder Nummern. Verschickt wird nichts.${count}</p><div class="btns">${btn('on', 'Einschalten')}${wipe}</div>`;
  if (!ok) return `<p class="small"><b>Es fehlt noch die Erlaubnis für die Anrufliste.</b> Kommt beim Tippen auf „Erlauben“ keine Frage von Android: „App-Info öffnen“, dann „Berechtigungen“, „Anruflisten“ und „Zulassen“.</p>
    <p class="small muted">Ist das gesperrt: in der App-Info oben rechts auf die drei Punkte und „Eingeschränkte Einstellungen zulassen“.</p>
    <div class="btns">${btn('on', 'Erlauben')}${btn('info', 'App-Info öffnen', 'secondary')}</div><div class="btns">${btn('off', 'Ausschalten', 'secondary')}${wipe}</div>`;
  return `<p class="small">Eingeschaltet.${count || ` Noch kein Telefonat ab ${CALL_MIN} Minuten gefunden.`}</p><div class="btns">${btn('off', 'Ausschalten', 'secondary')}${wipe}</div>
    <p class="small muted">Beim Öffnen holt die App neue Telefonate von selbst. Wie viel Kraft eins gekostet hat, tippst du auf der Startseite an. Erst dann zählt es im Tagebuch als Belastung. Anrufe über WhatsApp und Ähnliches stehen meist nicht in der Anrufliste.</p>`;
}
