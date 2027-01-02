// Darstellung der Tageskurve: Startseite „Tag“. Rechnung in daycurve.js. Markup ohne Inline-Styles (CSP), Nutzertexte immer über esc().
import { fmt, esc } from './analysis/format.js';
import { icon, actIcon } from './icons.js';
import { LEVELS } from './history.js';
import { typeName } from './garminview.js';
import { isNameless } from './recacts.js';
import { FEW, ENOUGH, RATED } from './dayload.js';
import { planSheet } from './plan.js';
import { SLOT, REF_MIN, clock, actFrom, viewSpan, fineStep, finePieces } from './daycurve.js';

const f1 = (x) => x.toFixed(1), L = 34, H = 236, TOP = 12, BASE = H - 74, LANE = BASE + 22;
export const DURATIONS = [15, 30, 60, 120], CHIPS = 8;
/** Zeitachse von from bis to in Minuten und Umrechnung, auch für das Antippen */
export const geom = (width, from, to) => { const k = (width - L - 8) / (to - from); return { k, x: (m) => L + (m - from) * k, min: (x) => from + (x - L) / k }; };

/** Felder des Rasters als zusammenhängende Stücke wie finePieces; ein leeres Feld trennt */
const slotPieces = (v) => v.reduce((o, p, i) => { if (p === null) o.push([]); else o.at(-1).push([(i + 0.5) * SLOT, p]); return o; }, [[]]);
/** now: Minute von jetzt beim laufenden Tag, sonst null; raw: Pulsreihe der Uhr für die feinere Linie */
function curve({ v, usual, asks, acts, awake, phone, width, day, now = null, raw }) {
  const { from, to } = viewSpan(awake, acts, now), { x, k } = geom(width, from, to), i0 = from / SLOT, i1 = to / SLOT, u = usual.own ? [] : usual.at.slice(i0, i1), step = now === null ? SLOT : fineStep(k);
  const pieces = (step < SLOT ? finePieces(raw, day, step) : slotPieces(v)).map((p) => p.filter(([m]) => m >= from && m <= to)).filter((p) => p.length);
  const all = [...pieces.flat().map((p) => p[1]), ...u.filter(Boolean).flatMap((b) => [b.lo, b.hi])]; if (!all.length) all.push(60, 90); const lo = Math.floor((Math.min(...all) - 4) / 10) * 10, hi = Math.ceil((Math.max(...all) + 6) / 10) * 10;
  const y = (p) => TOP + ((hi - p) * (BASE - TOP)) / (hi - lo), mid = (i) => x((i0 + i + 0.5) * SLOT), grid = hi - lo > 70 ? 40 : 20;
  const line = pieces.map((p) => 'M' + p.map(([m, b]) => `${f1(x(m))} ${f1(y(b))}`).join('L')).join('');
  const runs = []; u.forEach((b, i) => { if (!b) return; if (runs.at(-1)?.end === i - 1) { runs.at(-1).p.push([i, b]); runs.at(-1).end = i; } else runs.push({ p: [[i, b]], end: i }); });
  const band = runs.filter((r) => r.p.length > 1).map(({ p }) => `<path class="dc-band" d="M${p.map(([i, b]) => `${f1(mid(i))} ${f1(y(b.hi))}`).join('L')}L${p.map(([i, b]) => `${f1(mid(i))} ${f1(y(b.lo))}`).reverse().join('L')}Z"/>`).join('');
  const ticks = []; for (let p = Math.ceil(lo / grid) * grid; p <= hi; p += grid) ticks.push(p);
  const hours = now === null ? 3 : [1, 2, 3].find((h) => h * 60 * k >= 34) ?? 3, clocks = Array.from({ length: 25 }, (_, h) => h).filter((h) => h % hours === 0 && h * 60 >= from && h * 60 <= to);
  const named = acts.filter((e) => e.act_name).sort((a, b) => actFrom(a) - actFrom(b)), end = (e) => Math.min(to, actFrom(e) + e.act_min);
  const zone = (a, b, cls) => `<rect class="${cls}" x="${f1(x(Math.max(from, a)))}" width="${f1(Math.max(4, x(b) - x(Math.max(from, a))))}" y="${TOP}" height="${BASE - TOP}" rx="4"/>`;
  // Zeichen unter der Kurve: zur Mitte des Abschnitts, bei Gedränge nebeneinander
  const marks = [...named.map((e) => ({ m: (actFrom(e) + end(e)) / 2, e })), ...asks.map((s) => ({ m: (s.from + s.to) / 2, s }))].sort((a, b) => a.m - b.m), gap = Math.min(27, (width - L - 8 - 26) / Math.max(1, marks.length - 1));
  marks.forEach((k, i) => { k.x = Math.max(L + 13, x(k.m), i ? marks[i - 1].x + gap : 0); });
  for (let i = marks.length - 1, max = width - 21; i >= 0; i--, max = marks[i + 1].x - gap) marks[i].x = Math.min(marks[i].x, max);
  const sign = (k) => (k.e ? `<g data-dc-edit="${esc(k.e.entry_id)}"><circle class="dc-sign lv${k.e.act_strength || 0}" cx="${f1(k.x)}" cy="${LANE}" r="13"/><svg class="dc-ic" x="${f1(k.x - 10)}" y="${LANE - 10}" width="20" height="20"><use href="icons.svg#${actIcon(k.e.act_name)}"/></svg></g>`
    : `<g data-dc-ask="${k.s.from}"><circle class="dc-no" cx="${f1(k.x)}" cy="${LANE}" r="12"/><text class="dc-not" x="${f1(k.x)}" y="${LANE + 5.5}" text-anchor="middle">?</text></g>`);
  // Handyzeit, die mitzählt, als Streifen zwischen Zeichen und Uhrzeiten
  const phoneBar = (phone?.on || []).filter(([a, b]) => b > from && a < to).map(([a, b]) => { const p = x(Math.max(from, a)); return `<rect class="dc-phone" x="${f1(p)}" width="${f1(Math.max(1.5, x(Math.min(to, b)) - p))}" y="${BASE + 41}" height="9" rx="2"/>`; }).join('');
  const label = `Puls über den Tag${asks.length ? `, höher als sonst: ${asks.map((s) => `${clock(s.from)} bis ${clock(s.to)} im Mittel ${fmt(s.v)}`).join('; ')}` : ''}`;
  return `<svg class="vd-svg" id="dc-svg" data-from="${from}" data-to="${to}" viewBox="0 0 ${width} ${H}" role="img" aria-label="${esc(label)}">
    ${asks.map((s) => zone(s.from, s.to, 'dc-ask')).join('')}${named.map((e) => zone(actFrom(e), end(e), `dc-act lv${e.act_strength || 0}`)).join('')}${ticks.map((p) => `<line class="tc-grid" x1="${L}" x2="${width - 8}" y1="${f1(y(p))}" y2="${f1(y(p))}"/><text class="tc-tick" x="${L - 6}" y="${f1(y(p) + 4)}" text-anchor="end">${p}</text>`).join('')}
    ${band}<path class="vd-now dc-line" d="${line}"/>${marks.map(sign).join('')}${phoneBar}
    ${clocks.map((h) => `<text class="tc-tick" x="${f1(x(h * 60))}" y="${H - 5}" text-anchor="${x(h * 60) > width - 16 ? 'end' : h * 60 === from ? 'start' : 'middle'}">${h}</text>`).join('')}</svg>`;
}
const compare = (m, own) => (m.v === null ? '' : `Puls ${fmt(m.v)}${m.med === null ? '' : `, sonst ${own ? 'an dem Tag ' : ''}${fmt(m.med)}`}`);
const chip = (form) => (n) => `<button type="button" data-dc-name="${esc(n)}" aria-pressed="${form.name === n}">${icon(actIcon(n))}${esc(n)}</button>`;
/** Auswahl in zwei Gruppen; „beides“ steht beim Körper */
function names({ names: list, body }, form) {
  const cut = (l) => (form.all ? l : [...new Set([...l.filter((n) => n === form.name), ...l.slice(0, CHIPS)])].sort((a, b) => l.indexOf(a) - l.indexOf(b)));
  const more = form.all ? '' : '<button type="button" data-dc="all">Andere …</button>', group = (t, l, extra = '') => `<h3>${t}</h3><div class="chips dc-names">${cut(l).map(chip(form)).join('')}${extra}</div>`;
  return `${group('Körper', list.filter(body))}${group('Kopf und Gefühle', list.filter((n) => !body(n)), more)}
    ${form.all ? '<div class="add"><input id="dc-new" maxlength="30" placeholder="neue Aktivität" aria-label="neue Aktivität"><select id="dc-new-cat" aria-label="Art der Anstrengung"><option value="">Art …</option><option value="k">kognitiv</option><option value="p">körperlich</option><option value="b">beides</option></select><button type="button" class="small-btn" data-dc="new">Hinzufügen</button></div>' : ''}`;
}
const strength = (form) => `<h3>Wie viel Kraft?</h3><div class="dc-str" role="radiogroup" aria-label="Wie viel Kraft?">${[1, 2, 3].map((n) => `<button type="button" role="radio" class="lv${n}" data-dc-str="${n}" aria-checked="${form.strength === n}">${LEVELS[n]}</button>`).join('')}</div>`;
/** Automatisch eingetragen (Telefonat, gemessener Spaziergang): nur die Stufe fehlt, ein Tipp genügt */
function quickHtml(d, form) {
  const e = d.acts.find((x) => x.entry_id === form.id), m = compare(d.measure(actFrom(e), e.act_min), d.usual.own);
  return `<div class="dc-dim"></div><div class="dc-sheet" id="dc-form" role="dialog" aria-modal="true" aria-labelledby="dc-title">
    <div class="dc-sh"><h2 id="dc-title" tabindex="-1">${esc(e.act_name)}</h2><button type="button" class="sound" data-dc="cancel" aria-label="Schließen">${icon('x')}</button></div>
    <p class="small muted">${clock(actFrom(e))}, ${fmt(e.act_min)} min${m ? ` · ${m}` : ''}</p>${strength(form)}
    <p class="warn small" id="dc-err" role="alert" hidden></p><button type="button" class="link dc-un" data-dc="full">Ändern oder löschen</button></div>`;
}
/**
 * Eintragen, von unten über die Seite geschoben. form: { ask } (Frage zu einem Abschnitt, Name und Stufe genügen) oder { id?, start, min }, dazu name, strength, all
 */
export function sheetHtml(d, form) {
  if (!form) return '';
  if (form.plan) return planSheet(form, names(d, form), d.today);
  if (form.quick) return quickHtml(d, form);
  const s = form.ask !== undefined && d.asks.find((x) => x.from === form.ask);
  const time = s ? '' : `<h3>Wann?</h3><div class="ctx"><label>Beginn<input id="dc-start" type="time" value="${esc(form.start)}"></label><label>Dauer (min)<input id="dc-min" type="number" inputmode="numeric" min="5" max="1440" value="${esc(form.min)}"></label></div>
    <div class="chips">${DURATIONS.map((n) => `<button type="button" data-dc-min="${n}" aria-pressed="${Number(form.min) === n}">${n < 60 ? `${n} min` : `${n / 60} h`}</button>`).join('')}</div>`;
  return `<div class="dc-dim"></div><div class="dc-sheet" id="dc-form" role="dialog" aria-modal="true" aria-labelledby="dc-title">
    <div class="dc-sh"><h2 id="dc-title" tabindex="-1">${s ? 'Was war da?' : form.nameless ? 'Was hast du gemacht?' : form.id ? 'Eintrag ändern' : 'Was hat Kraft gekostet?'}</h2><button type="button" class="sound" data-dc="cancel" aria-label="Schließen">${icon('x')}</button></div>
    ${s ? `<p class="small muted">${clock(s.from)}–${clock(s.to)} · ${compare(s, d.usual.own)}${watchNote(s, d.watch)}</p>` : ''}${names(d, form)}${time}${strength(form)}
    <p class="warn small" id="dc-err" role="alert" hidden></p>
    ${s ? '<button type="button" class="link dc-un" data-dc="unknown">Weiß ich nicht mehr</button>' : `<div class="dc-end"><button type="button" class="big" data-dc="save">Speichern</button>${form.id ? '<button type="button" class="big secondary" data-dc="del">Löschen</button>' : ''}</div>`}</div>`;
}
const watchNote = (s, watch) => { const own = watch.find((a) => a.from < s.to && a.from + a.min > s.from); return own ? ` · Uhr: ${esc(typeName(own.type))}` : ''; };
const askHtml = (s, d) => `<button type="button" class="dc-row" data-dc-ask="${s.from}"><i aria-hidden="true">?</i><span><b>Was war da?</b><small>${clock(s.from)}–${clock(s.to)} · Puls ${fmt(s.v)}${watchNote(s, d.watch)}</small></span><u>Eintragen</u></button>`;
/** Gesamtbelastung (dayload.js): eine Zahl aus Puls und geistiger Anstrengung, Balken mit beiden Teilen und dem Üblichen. mind: eingetragene Minuten des Tages */
function loadHtml(l, mind, { isToday, last }) {
  const own = mind?.min ? mindText(mind) : '', title = isToday ? 'Gesamtbelastung bisher' : 'Gesamtbelastung';
  if (!l) return own && `<div class="dl" id="day-load"><p class="dl-k">${title}</p><p class="small">Kopf und Gefühle: ${own}.</p><p class="small muted">Für die Zahl fehlt der Puls der Uhr.</p></div>`;
  const at = isToday ? new Date(last).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : '', m = l.mind;
  if (l.score === null) return `<div class="dl" id="day-load"><p class="dl-k">${title}</p>${own && `<p class="small">Kopf und Gefühle: ${own}.</p>`}<p class="small muted">Die Zahl kommt ab ${FEW} Tagen mit Puls ohne Einbruch oder Infekt und nicht kurz danach, bisher ${l.n}.</p></div>`;
  const W = 330, x = (v) => f1((v * W) / 100), pulse = l.score - l.head;
  const head = m.from === null ? `Noch zählt nur der Puls. Kopf und Gefühle kommen dazu, sobald es an ${RATED} anderen Tagen bewertete Einträge dazu gibt, bisher ${m.n}.`
    : m.from === 'own' ? '' : `${own ? 'Das liegt unter deinem üblichen Wert' : 'Zu Kopf und Gefühlen ist nichts eingetragen'}. Gerechnet wird mit dem üblichen Wert${isToday ? ' bis jetzt' : ''}, weil Einträge fehlen können.`;
  const notes = [head, l.gaps && 'Die Uhr hat nicht durchgehend gemessen, die Zahl ist eher zu niedrig.', l.prelim && `Vorläufig. Der Vergleich kommt ab ${ENOUGH} Tagen ohne Einbruch oder Infekt und nicht kurz danach, bisher ${l.n}.`, 'Ein niedriger Wert heißt nicht, dass mehr geht.'].filter(Boolean);
  const range = l.lo === null ? '' : `<rect class="dl-u" x="${x(l.lo)}" width="${f1(Math.max(6, ((l.hi - l.lo) * W) / 100))}" y="1" height="24" rx="6"/><text class="tc-tick" x="${f1(Math.max(36, Math.min(W - 36, ((l.lo + l.hi) / 2 / 100) * W)))}" y="40" text-anchor="middle">${isToday ? 'sonst bis jetzt' : 'sonst'}</text>`;
  const fill = `<clipPath id="dl-clip"><rect width="${x(l.score)}" height="18" y="4" rx="${Math.min(9, l.score)}"/></clipPath><g clip-path="url(#dl-clip)"><rect class="dl-p" width="${x(pulse)}" height="18" y="4"/>${l.head ? `<rect class="dl-f" x="${x(pulse)}" width="${x(l.head)}" height="18" y="4"/>` : ''}</g>`;
  return `<div class="dl" id="day-load"><p class="dl-k">${title}</p><p class="dl-n"><b>${l.score}</b><small>von 100</small>${l.word ? `<span>${l.word}</span>` : ''}</p>
    <svg class="dl-bar" viewBox="0 0 ${W} ${range ? 44 : 26}" role="img" aria-label="${title}: ${l.score} von 100${l.head ? `, davon Puls ${pulse}, Kopf und Gefühle ${l.head}` : ''}${l.word ? `, ${l.word}` : ''}${at ? `, Stand ${at} Uhr` : ''}"><rect class="dl-t" width="${W}" height="18" y="4" rx="9"/>${fill}${range}</svg>
    ${m.from === null ? '' : `<p class="small dl-s"><span><i></i>Puls ${pulse}</span><span><i class="f"></i>Kopf und Gefühle ${l.head}</span></p>`}${own && `<p class="small">Eingetragen für Kopf und Gefühle: ${own}.</p>`}
    <p class="small muted">50 = üblicher Tag. ${notes.join(' ')}</p></div>`;
}
/** Eingetragene Minuten mit geistiger Anstrengung, nach Stufe */
function mindText(m) {
  const t = (n) => (n < 60 ? `${fmt(n)} min` : `${Math.floor(n / 60)} h${Math.round(n % 60) ? ` ${Math.round(n % 60)} min` : ''}`);
  return [3, 2, 1, 0].filter((s) => m.by[s]).map((s) => `${t(m.by[s])} ${LEVELS[s] || 'ohne Bewertung'}`).join(', ');
}
/** Kopf der Startseite: Tag mit Blättern */
export function headHtml(d) {
  const date = new Date(d.day + 'T12:00:00'), ago = Math.round((new Date(d.today + 'T12:00:00') - date) / 86400000), long = (o) => date.toLocaleDateString('de-DE', o), word = ['Heute', 'Gestern'][ago];
  return `<div class="day-head"><div class="day-title"><h1 class="page">${word || long({ weekday: 'long' })}</h1><p>${long(word ? { weekday: 'long', day: 'numeric', month: 'long' } : { day: 'numeric', month: 'long', year: 'numeric' })}</p>${d.crash ? `<p class="day-crash">${icon('battery-low')}Einbruchstag</p>` : ''}</div>
    <button type="button" class="sound" data-dc="prev" aria-label="Vortag">‹</button><button type="button" class="sound" data-dc="next" aria-label="Folgetag"${ago <= 0 ? ' disabled' : ''}>›</button></div>`;
}
/**
 * d: { day, today, v, last, usual, sections (alle), asks (offen), acts, awake, names, body(name): körperlich, watch: [{ from, min, type }], days: gespeicherte Tage mit Puls }.
 * native: Pulsverlauf der Uhr gibt es nur in der Android-App
 */
export function dayHtml(d, { width = 360, busy = false, canSync = false, native = true } = {}) {
  const isToday = d.day === d.today, own = d.last !== null, few = d.usual.own, ready = d.usual.at.some(Boolean);
  const refresh = isToday && canSync ? `<button type="button" class="link" data-dc="sync"${busy ? ' disabled' : ''}>${busy ? 'Lädt …' : 'Puls aktualisieren'}</button>` : '';
  const at = own && isToday ? `<span>Stand ${new Date(d.last).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}</span>` : '';
  const chart = own ? `${curve({ ...d, width })}<div class="vd-key"><span><svg aria-hidden="true"><line x1="0" x2="16" y1="5" y2="5" class="vd-now"/></svg>Puls</span>${few ? '' : '<span><svg aria-hidden="true"><rect width="16" height="10" rx="3" class="dc-band"/></svg>sonst um diese Zeit</span>'}${d.phone?.on.length ? '<span><svg aria-hidden="true"><rect width="16" height="10" rx="3" class="dc-phone"/></svg>am Handy</span>' : ''}${at}${refresh}</div>
      ${few ? `<p class="small muted">${ready ? 'Vorläufig mit dem Rest des Tages verglichen. ' : ''}Der Vergleich mit anderen Tagen kommt ab ${REF_MIN} Tagen ohne Einbruch, bisher ${d.usual.n}.</p>` : ''}`
    : native ? `<p class="muted">${d.days ? 'Für diesen Tag ist kein Pulsverlauf gespeichert.' : 'Noch kein Pulsverlauf. Unter „Mehr → Garmin“ verbinden und abrufen.'}</p>${refresh}` : '';
  const calm = own && ready && !d.sections.length ? '<p class="small muted">Kein Abschnitt mit deutlich höherem Puls als sonst.</p>' : '';
  const add = `<button type="button" class="big dc-add" data-dc="add">${icon('pencil-simple-line')}Was hat Kraft gekostet?</button>${isToday ? '<button type="button" class="link dc-plan" data-dc="plan">Anstrengendes vormerken</button>' : ''}`;
  const asks = d.asks.length ? `<div class="card" id="dc-asks">${d.asks.map((s) => askHtml(s, d)).join('')}</div>` : '';
  const list = d.acts.filter((e) => e.act_name).sort((a, b) => actFrom(a) - actFrom(b)).map((e) => ({ e, m: d.measure(actFrom(e), e.act_min) }));
  const sum = [1, 2, 3, null].map((n) => [list.filter(({ e }) => (e.act_strength || null) === n).length, n ? LEVELS[n] : 'offen']).filter(([n]) => n).map(([n, l]) => `${n} ${l}`).join(' · ');
  const done = list.length ? `<div class="card" id="dc-list"><div class="dc-h"><h2>Kraft gekostet</h2><span class="small muted">${sum}</span></div>${list.map(({ e, m }) => `<button type="button" class="dc-row" data-dc-edit="${esc(e.entry_id)}">${icon(actIcon(e.act_name))}<span><b>${esc(e.act_name)}</b><small>${clock(actFrom(e))}, ${fmt(e.act_min)} min${m.v === null ? '' : ` · ${compare(m, d.usual.own)}`}</small></span>${e.act_strength ? `<em class="lv${e.act_strength}">${LEVELS[e.act_strength]}</em>` : `<u>${isNameless(e) ? 'Benennen' : 'Bewerten'}</u>`}</button>`).join('')}</div>` : '';
  const load = loadHtml(d.load, d.mind, { isToday, last: d.last });
  return `<div class="card" id="dc-card">${load}${chart}${calm}${add}</div>${asks}${done}`;
}
