// Darstellung der Tageskurve: Reiter „Tag“ im Verlauf. Rechnung in daycurve.js. Markup ohne Inline-Styles (CSP), Nutzertexte immer über esc().
import { fmt, esc } from './analysis/format.js';
import { icon, actIcon } from './icons.js';
import { LEVELS } from './history.js';
import { typeName } from './garminview.js';
import { SLOT, REF_MIN, clock, actFrom } from './daycurve.js';

const f1 = (x) => x.toFixed(1), L = 34, H = 210, TOP = 12, BASE = H - 38;
export const DURATIONS = [15, 30, 60, 120], CHIPS = 6;
/** Zeitachse: Beginn in Stunden und Umrechnung, auch für das Antippen */
export const geom = (width, from) => ({ x: (m) => L + ((m - from * 60) * (width - L - 8)) / (1440 - from * 60), min: (x) => from * 60 + ((x - L) * (1440 - from * 60)) / (width - L - 8) });
export const firstHour = (awake, acts) => Math.max(0, Math.min(8, Math.floor(Math.min(awake.from, ...acts.map(actFrom)) / 60)));

function curve({ v, usual, asks, acts, awake, width }) {
  const from = firstHour(awake, acts), { x } = geom(width, from), i0 = (from * 60) / SLOT, shown = v.slice(i0), u = usual.own ? [] : usual.at.slice(i0);
  const all = [...shown.filter((y) => y !== null), ...u.filter(Boolean).flatMap((b) => [b.lo, b.hi])], lo = Math.floor((Math.min(...all) - 4) / 10) * 10, hi = Math.ceil((Math.max(...all) + 6) / 10) * 10;
  const y = (p) => TOP + ((hi - p) * (BASE - TOP)) / (hi - lo), mid = (i) => x((i0 + i + 0.5) * SLOT), step = hi - lo > 70 ? 40 : 20;
  let pen = 'M', line = ''; shown.forEach((p, i) => { if (p === null) { pen = 'M'; return; } line += `${pen}${f1(mid(i))} ${f1(y(p))}`; pen = 'L'; });
  const runs = []; u.forEach((b, i) => { if (!b) return; if (runs.at(-1)?.end === i - 1) { runs.at(-1).p.push([i, b]); runs.at(-1).end = i; } else runs.push({ p: [[i, b]], end: i }); });
  const band = runs.filter((r) => r.p.length > 1).map(({ p }) => `<path class="dc-band" d="M${p.map(([i, b]) => `${f1(mid(i))} ${f1(y(b.hi))}`).join('L')}L${p.map(([i, b]) => `${f1(mid(i))} ${f1(y(b.lo))}`).reverse().join('L')}Z"/>`).join('');
  const ticks = []; for (let p = Math.ceil(lo / step) * step; p <= hi; p += step) ticks.push(p);
  const bar = (e) => { const a = x(Math.max(from * 60, actFrom(e))), b = x(Math.min(1440, actFrom(e) + e.act_min)); return `<rect class="dc-act lv${e.act_strength || 0}" x="${f1(a)}" width="${f1(Math.max(4, b - a))}" y="${BASE + 4}" height="10" rx="5"/>`; };
  const label = `Puls über den Tag${asks.length ? `, höher als sonst: ${asks.map((s) => `${clock(s.from)} bis ${clock(s.to)} im Mittel ${fmt(s.v)}`).join('; ')}` : ''}`;
  return `<svg class="vd-svg" id="dc-svg" data-from="${from}" viewBox="0 0 ${width} ${H}" role="img" aria-label="${esc(label)}">
    ${asks.map((s) => `<rect class="dc-ask" x="${f1(x(s.from))}" width="${f1(x(s.to) - x(s.from))}" y="${TOP}" height="${BASE - TOP}" rx="4"/>`).join('')}${ticks.map((p) => `<line class="tc-grid" x1="${L}" x2="${width - 8}" y1="${f1(y(p))}" y2="${f1(y(p))}"/><text class="tc-tick" x="${L - 6}" y="${f1(y(p) + 4)}" text-anchor="end">${p}</text>`).join('')}
    ${band}<path class="vd-now dc-line" d="${line}"/>${acts.filter((e) => e.act_name).map(bar).join('')}
    ${asks.map((s, i) => { const c = (x(s.from) + x(s.to)) / 2; return `<circle class="dc-no" cx="${f1(c)}" cy="${TOP + 10}" r="10"/><text class="dc-not" x="${f1(c)}" y="${TOP + 14.5}" text-anchor="middle">${i + 1}</text>`; }).join('')}
    ${[0, 6, 9, 12, 15, 18, 21, 24].filter((h) => h >= from).map((h) => `<text class="tc-tick" x="${f1(x(h * 60))}" y="${H - 5}" text-anchor="${h === 24 ? 'end' : h === from ? 'start' : 'middle'}">${h}</text>`).join('')}</svg>`;
}
const compare = (m, own) => (m.v === null ? '' : `Puls ${fmt(m.v)}${m.med === null ? '' : `, sonst ${own ? 'an dem Tag ' : ''}${fmt(m.med)}`}`);
function names(list, form) {
  const top = form.all ? list : [...new Set([...(form.name ? [form.name] : []), ...list.slice(0, CHIPS)])];
  return `<div class="chips dc-names">${top.map((n) => `<button type="button" data-dc-name="${esc(n)}" aria-pressed="${form.name === n}">${icon(actIcon(n))}${esc(n)}</button>`).join('')}${form.all ? '' : '<button type="button" data-dc="all">Andere …</button>'}</div>
    ${form.all ? '<div class="add"><input id="dc-new" maxlength="30" placeholder="neue Aktivität" aria-label="neue Aktivität"><select id="dc-new-cat" aria-label="Art der Anstrengung"><option value="">Art …</option><option value="k">kognitiv</option><option value="p">körperlich</option><option value="b">beides</option></select><button type="button" class="small-btn" data-dc="new">Hinzufügen</button></div>' : ''}`;
}
const strength = (form) => `<div class="seg dc-str" role="radiogroup" aria-label="Wie anstrengend?">${[1, 2, 3].map((n) => `<button type="button" role="radio" data-dc-str="${n}" aria-checked="${form.strength === n}">${LEVELS[n]}</button>`).join('')}</div>`;
/** Formular für einen freien oder schon benannten Abschnitt; Fragen zu auffälligen Abschnitten kommen ohne Zeitangabe aus */
function formHtml(list, form) {
  return `<div class="card" id="dc-form"><h2>${form.id ? 'Aktivität ändern' : 'Was war anstrengend?'}</h2>${names(list, form)}
    <div class="ctx"><label>Beginn<input id="dc-start" type="time" value="${esc(form.start)}"></label><label>Dauer (min)<input id="dc-min" type="number" inputmode="numeric" min="5" max="1440" value="${esc(form.min)}"></label></div>
    <div class="chips">${DURATIONS.map((n) => `<button type="button" data-dc-min="${n}" aria-pressed="${Number(form.min) === n}">${n < 60 ? `${n} min` : `${n / 60} h`}</button>`).join('')}</div>${strength(form)}
    <p class="warn small" id="dc-err" role="alert" hidden></p>
    <div class="btns"><button type="button" data-dc="save">Speichern</button><button type="button" class="secondary" data-dc="cancel">Abbrechen</button>${form.id ? '<button type="button" class="secondary" data-dc="del">Löschen</button>' : ''}</div></div>`;
}
function askHtml(s, i, list, form, watch, day) {
  const open = form?.ask === s.from, own = watch.find((a) => a.from < s.to && a.from + a.min > s.from);
  return `<div class="dc-q" data-dc-sec="${s.from}"><button type="button" class="dc-qh" data-dc-ask="${s.from}" aria-expanded="${open}"><i>${i + 1}</i><span><b>${clock(s.from)}–${clock(s.to)}</b><small>${compare(s, day)}${own ? ` · Uhr: ${esc(typeName(own.type))}` : ''}</small></span></button>
    ${open ? `${names(list, form)}${strength(form)}<button type="button" class="link" data-dc="unknown">Weiß ich nicht mehr</button>` : ''}</div>`;
}
/**
 * d: { day, today, v, last, usual, sections (alle), asks (offen), acts, awake, names, watch: [{ from, min, type }], days: gespeicherte Tage mit Puls }.
 * form: null | { ask } (Frage zu einem Abschnitt) | { id?, start, min } mit name, strength, all
 */
export function dayHtml(d, form, { width = 360, busy = false, canSync = false } = {}) {
  const date = new Date(d.day + 'T12:00:00'), isToday = d.day === d.today, own = d.last !== null;
  const nav = `<div class="day-nav"><button type="button" class="secondary small-btn" data-dc="prev" aria-label="Vortag">‹</button><div class="day-title"><b>${date.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}</b>
    <span class="small muted">${own && isToday ? `heute, Stand ${new Date(d.last).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr` : isToday ? 'heute' : ''}</span></div><button type="button" class="secondary small-btn" data-dc="next" aria-label="Folgetag"${isToday ? ' disabled' : ''}>›</button></div>`;
  const refresh = isToday && canSync ? `<button type="button" class="link" data-dc="sync"${busy ? ' disabled' : ''}>${busy ? 'Lädt …' : 'Puls aktualisieren'}</button>` : '';
  const few = d.usual.own, ready = d.usual.at.some(Boolean);
  const chart = own ? `${curve({ ...d, width })}<div class="vd-key"><span><svg aria-hidden="true"><line x1="0" x2="16" y1="5" y2="5" class="vd-now"/></svg>Puls</span>${few ? '' : '<span><svg aria-hidden="true"><rect width="16" height="10" rx="3" class="dc-band"/></svg>sonst um diese Zeit</span>'}${refresh}</div>
      ${few ? `<p class="small muted">${ready ? 'Vorläufig mit dem Rest des Tages verglichen. ' : ''}Der Vergleich mit anderen Tagen kommt ab ${REF_MIN} Tagen ohne Einbruch, bisher ${d.usual.n}.</p>` : ''}`
    : `<p class="muted">${d.days ? 'Für diesen Tag ist kein Pulsverlauf gespeichert.' : 'Noch kein Pulsverlauf. Unter „Mehr → Garmin“ verbinden und abrufen.'}</p>${refresh}`;
  const asks = d.asks.length ? `<div class="card" id="dc-asks"><h2>Was war da?</h2>${d.asks.map((s, i) => askHtml(s, i, d.names, form, d.watch, d.usual.own)).join('')}</div>`
    : own && ready && !d.sections.length ? '<div class="card"><p>Kein Abschnitt mit deutlich höherem Puls als sonst.</p></div>' : '';
  const add = form && form.ask === undefined ? formHtml(d.names, form) : `<div class="card" id="dc-more"><h2>Fehlt etwas Anstrengendes?</h2><p class="small muted">Kopfarbeit und Gespräche sieht man am Puls oft nicht.</p><div class="btns"><button type="button" class="secondary" data-dc="add">Eintragen</button></div></div>`;
  const list = d.acts.filter((e) => e.act_name).map((e) => ({ e, m: d.measure(actFrom(e), e.act_min) }));
  const done = list.length ? `<div class="card" id="dc-list"><h2>An diesem Tag</h2>${list.map(({ e, m }) => `<button type="button" class="dc-row" data-dc-edit="${esc(e.entry_id)}">${icon(actIcon(e.act_name))}<span><b>${esc(e.act_name)}</b><small>${clock(actFrom(e))}, ${fmt(e.act_min)} min${m.v === null ? '' : ` · ${compare(m, d.usual.own)}`}</small></span><em class="lv${e.act_strength}">${LEVELS[e.act_strength] || ''}</em></button>`).join('')}</div>` : '';
  return `<div class="card" id="dc-card">${nav}${chart}</div>${asks}${add}${done}`;
}
