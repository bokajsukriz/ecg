// Anstrengendes vormerken und der Hinweis danach (Startseite „Tag“). Vorgemerktes ist eine eigene Eintragsart und zählt nirgends als Belastung.
// Bewusst keine Prognose, keine Wahrscheinlichkeit, kein Countdown und keine Entwarnung: Ob etwas folgt, weiß die App nicht.
import { esc } from './analysis/format.js';
import { icon, actIcon } from './icons.js';
import { actCat } from './history.js';
import { addDays, dayOf } from './survey.js';

/** So viele Tage danach stehen die Frage und der Hinweis da */
export const BEHIND = 3;
const pad = (n) => String(n).padStart(2, '0');
export const plansOf = (entries) => entries.filter((e) => e.kind === 'plan' && !e.deleted_at && e.act_name && Number.isFinite(Date.parse(e.datetime)))
  .sort((a, b) => Date.parse(a.datetime) - Date.parse(b.datetime) || (a.entry_id < b.entry_id ? -1 : 1));
/** Ohne Uhrzeit steht der Eintrag auf 12 Uhr und plan_time bleibt leer */
export const planEntry = (id, day, time, name) => ({ entry_id: id || 'plan-' + crypto.randomUUID(), kind: 'plan', source: 'EKG-Logger (vorgemerkt)', quality: 'eigene Angabe',
  datetime: new Date(`${day}T${time || '12:00'}:00`).toISOString(), plan_time: time || null, act_name: name });
export const planDay = (e) => dayOf(Date.parse(e.datetime));
/** Vorbei: an einem früheren Tag oder heute mit verstrichener Uhrzeit */
export const isOver = (e, now) => planDay(e) < dayOf(now) || (!!e.plan_time && Date.parse(e.datetime) <= now);
export const shownPlans = (entries, now) => plansOf(entries).filter((e) => planDay(e) >= addDays(dayOf(now), -BEHIND));
/**
 * Letzter Tag mit „schwer“ Bewertetem unter den BEHIND Tagen vor heute, sonst null. days: overviewDays(), events: Belastungsereignisse.
 * Ist seitdem ein Einbruch, Dip oder „tired & wired“ eingetragen, sind die Folgen schon da: kein Hinweis
 */
export function heavyDay(days, events, today) {
  const by = new Map(days.map((d) => [d.date, d])), bad = (k) => ['crash', 'wired', 'dip'].includes(by.get(k)?.state);
  for (let n = 1; n <= BEHIND; n++) {
    if (bad(addDays(today, 1 - n))) return null;
    const k = addDays(today, -n), acts = Object.entries(by.get(k)?.acts || {});
    if (acts.some(([name, v]) => v >= 3 && actCat(name) !== 'n') || events.some((e) => Number(e.ev_strength) >= 3 && dayOf(Date.parse(e.datetime)) === k)) return k;
  }
  return null;
}
const apart = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
export function dayWord(day, today) {
  const n = apart(today, day), w = { '-2': 'Vorgestern', '-1': 'Gestern', 0: 'Heute', 1: 'Morgen', 2: 'Übermorgen' }[n];
  return w || (n < 0 ? `Vor ${-n} Tagen` : new Date(day + 'T12:00:00').toLocaleDateString('de-DE', n < 7 ? { weekday: 'long' } : { weekday: 'short', day: 'numeric', month: 'numeric' }));
}
/** Karte auf der Startseite: Hinweis nach einem schweren Tag und Vorgemerktes; leer, wenn es beides nicht gibt */
export function planCard(plans, { now, heavy = null }) {
  const t = dayOf(now);
  const hint = heavy ? `<div class="pl-after" id="plan-after"><p><b>${dayWord(heavy, t)} war viel.</b> Folgen können noch kommen.</p><button type="button" class="sound" data-dc="after-hide" aria-label="Hinweis ausblenden">${icon('x')}</button></div>` : '';
  return hint + plans.map((e) => {
    const k = planDay(e), over = isOver(e, now), at = e.plan_time ? `${e.plan_time} Uhr` : '';
    const text = over ? 'Hat es Kraft gekostet?' : k === t ? 'Davor und danach Ruhe einplanen, anderes verschieben?' : 'Davor und danach Ruhe einplanen';
    return `<button type="button" class="dc-row" data-dc-plan="${esc(e.entry_id)}">${icon(actIcon(e.act_name))}<span><b>${dayWord(k, t)}: ${esc(e.act_name)}</b><small>${[at, text].filter(Boolean).join(' · ')}</small></span><u>${over ? 'Eintragen' : 'Ändern'}</u></button>`;
  }).join('');
}
/** Formular von unten. form: { plan: true, id?, day, time, name, all }, names: fertige Auswahl der Aktivitäten */
export function planSheet(form, names, today) {
  const quick = [0, 1, 2].map((n) => addDays(today, n));
  return `<div class="dc-dim"></div><div class="dc-sheet" id="dc-form" role="dialog" aria-modal="true" aria-labelledby="dc-title">
    <div class="dc-sh"><h2 id="dc-title" tabindex="-1">${form.id ? 'Vorgemerkt' : 'Was steht an?'}</h2><button type="button" class="sound" data-dc="cancel" aria-label="Schließen">${icon('x')}</button></div>
    <h3>Wann?</h3><div class="chips">${quick.map((k) => `<button type="button" data-dc-planday="${k}" aria-pressed="${form.day === k}">${dayWord(k, today)}</button>`).join('')}</div>
    <div class="ctx"><label>Tag<input id="plan-day" type="date" min="${today}" value="${esc(form.day)}"></label><label>Uhrzeit (freiwillig)<input id="plan-time" type="time" value="${esc(form.time || '')}"></label></div>
    ${names}
    <p class="warn small" id="dc-err" role="alert" hidden></p>
    ${form.id && form.day <= today ? '<button type="button" class="link dc-un" data-dc="plan-done">Schon vorbei, jetzt eintragen</button>' : ''}
    <div class="dc-end"><button type="button" class="big" data-dc="save">Vormerken</button>${form.id ? '<button type="button" class="big secondary" data-dc="del">Löschen</button>' : ''}</div></div>`;
}
export const planError = (f, today) => (!/^\d{4}-\d\d-\d\d$/.test(f.day || '') ? 'Bitte den Tag angeben.' : f.day < today ? 'Der Tag liegt in der Vergangenheit.' : f.time && !/^\d\d:\d\d$/.test(f.time) ? 'Bitte die Uhrzeit prüfen.' : !f.name ? 'Bitte eine Aktivität wählen.' : '');
/** Beginn als Vorschlag fürs Eintragen; heute ohne Uhrzeit oder früher als geplant: die vorige volle Stunde */
export const startOf = (e, now) => (e.plan_time && Date.parse(e.datetime) <= now ? e.plan_time : planDay(e) < dayOf(now) ? '12:00' : `${pad(Math.max(0, new Date(now).getHours() - 1))}:00`);
