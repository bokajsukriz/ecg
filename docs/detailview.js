// Unterseite zu einem Wert der Startseite: heute, Verlauf (7 Tage, Monat, alles), „Was auffällt“, Vergleich mit Einbrüchen. Rechnung in detail.js.
import { fmt, esc } from './analysis/format.js';
import { trendChart, baseRef } from './charts.js';
import { mean7 } from './history.js';
import { icon } from './icons.js';
import { compareStates, isOut, place, withWatch, STATE_MIN } from './overview.js';
import { hm, rangeTile, SLEEP_MORE, stateMarks, marksKey, RANGE_NOTE } from './garminview.js';
import { perDay, isSkipped, withScreen, screenNow, dayCurve, phases, screenStates, eveningHrv, eveDone, totalDone } from './screentime.js';
import { dur, hmm, span } from './screenview.js';
import { periodStats, rank, kinds, around, recovery, BACK_RUN, streak, within, AROUND } from './detail.js';

const whole = (u) => ({ text: (v) => `${fmt(v)}${u ? ` ${u}` : ''}`, unit: u, num: (v) => fmt(v), range: (b) => `${fmt(b.lo)}–${fmt(b.hi)}`, opt: { min: 2 } });
const hours = { text: (v) => `${hm(v * 3600)} h`, unit: 'h', num: (v) => hm(v * 3600), range: (b) => `${hm(b.lo * 3600)}–${hm(b.hi * 3600)}`, opt: { step: 1 / 60, min: 0.25 }, chart: { decimals: 1, minSpan: 2 } };
const mins = { text: dur, unit: 'min', num: (v) => dur(v).split(' ')[0], range: span, opt: { min: 5 }, screen: true, calm: -1 };
/** Je Wert: Titel, Name im Satz mit Artikel, Wörter für mehr und weniger, raw: Feld in den Garmin-Daten, diary: Wert von heute notfalls aus overviewDays, calm: Seite, die nie auffällt, Anzeige, Erklärung */
export const VALUES = {
  sleep_h: { title: 'Schlaf', name: 'der Schlaf', more: 'länger', less: 'kürzer', now: 'letzte Nacht', raw: (g) => (Number.isFinite(g.sleep_s) ? g.sleep_s / 3600 : null), ...hours, calm: 1,
    about: 'Schlafdauer, wie die Uhr sie aus Bewegung und Puls schätzt. Ruhiges Wachliegen zählt sie leicht als Schlaf mit. Länger heißt nicht automatisch erholter.' },
  night: { title: 'Nacht-HRV', name: 'die Nacht-HRV', more: 'höher', less: 'niedriger', now: 'letzte Nacht', raw: (g) => g.hrv, diary: true, ...whole('ms'), chart: { minSpan: 10, log: true },
    about: 'Wie stark die Abstände zwischen den Herzschlägen im Schlaf schwanken, im Mittel der Nacht. Das steuert vor allem der Vagus. Infekte, Alkohol, Hitze und Belastung können den Wert senken. Er schwankt von Nacht zu Nacht, aussagekräftiger sind mehrere Nächte im Vergleich mit dir selbst.' },
  rmssd: { title: 'Morgen-HRV', name: 'die Morgen-HRV', more: 'höher', less: 'niedriger', now: 'heute', raw: () => null, diary: true, ...whole('ms'), chart: { minSpan: 10, log: true },
    about: 'RMSSD aus deiner Messung mit dem Gurt am Morgen: wie stark die Abstände zwischen den Herzschlägen in Ruhe schwanken. Es zählt je Tag die erste Messung in der Lage, in der du meistens misst. Unsichere Messungen und solche nach Essen oder Koffein zählen nicht. Der Wert lässt sich nicht mit der Nacht-HRV der Uhr vergleichen, weil Gerät, Dauer und Zeitpunkt andere sind. Ein einzelner Morgen sagt wenig.' },
  sleep_hr: { title: 'Nachtpuls', name: 'der Nachtpuls', more: 'höher', less: 'niedriger', now: 'letzte Nacht', raw: (g) => g.sleep_hr, ...whole('/min'), chart: { minSpan: 8 },
    about: 'Mittlerer Puls im Schlaf, gemessen am Handgelenk. Nennt Garmin ihn nicht, rechnet die App ihn aus dem Pulsverlauf der Nacht. Infekte, Alkohol, Hitze, spätes Essen und Belastung können ihn erhöhen.' },
  rhr: { title: 'Ruhepuls', name: 'der Ruhepuls', more: 'höher', less: 'niedriger', now: 'heute', raw: (g) => g.rhr, ...whole('/min'), chart: { minSpan: 8 },
    about: 'Der Ruhepuls, wie die Uhr ihn für den Tag bestimmt. Er ist nicht dasselbe wie der Puls deiner Morgenmessung mit dem Gurt.' },
  bb_max: { title: 'Body Battery', name: 'die Body Battery', more: 'höher', less: 'niedriger', now: 'Höchstwert heute', raw: (g) => g.bb_max, ...whole(''), chart: { minSpan: 20 },
    about: 'Schätzung von Garmin aus HRV, Stress, Schlaf und Bewegung, 5 bis 100. Hier steht der Höchstwert des Tages, meist kurz nach dem Aufwachen. Wie Garmin genau rechnet, ist nicht veröffentlicht.' },
  sleep_score: { title: 'Schlafwert', name: 'der Schlafwert', more: 'höher', less: 'niedriger', now: 'letzte Nacht, von 100', raw: (g) => g.sleep_score, ...whole(''), chart: { minSpan: 20 },
    about: 'Punktzahl von Garmin aus Dauer, Schlafphasen, Unruhe und Stress in der Nacht, 0 bis 100. Die Schlafphasen sind am Handgelenk nur grob zu schätzen.' },
  scr: { title: 'Bildschirmzeit', name: 'die Bildschirmzeit', more: 'höher', less: 'niedriger', ...mins,
    about: 'Gezählt wird, solange der Bildschirm an und entsperrt ist. Welche Apps mitzählen, wählst du unter „Verlauf → Bildschirm“.' },
  scr_long: { title: 'Am Stück', name: 'die längste Zeit am Stück', more: 'länger', less: 'kürzer', ...mins,
    about: 'Die längste Phase am Bildschirm ohne eine Pause von mindestens 5 Minuten. Kürzere Unterbrechungen beenden sie nicht, zählen aber auch nicht mit. Welche Apps mitzählen, wählst du unter „Verlauf → Bildschirm“.' },
};
export const RANGES = [['7', '7 Tage'], ['30', 'Monat'], ['', 'Alles']];
const dm = (k) => `${+k.slice(8)}.${+k.slice(5, 7)}.`, dmy = (k) => `${dm(k)}${k.slice(0, 4)}`, days = (n) => `${n} ${n === 1 ? 'Tag' : 'Tage'}`, daysD = (n) => `${n} ${n === 1 ? 'Tag' : 'Tagen'}`;
const cap = (s) => s[0].toUpperCase() + s.slice(1), f1 = (x) => x.toFixed(1), card = (title, body) => `<div class="card"><h2>${title}</h2>${body}</div>`;
const FEW = 'Aus wenigen Einbrüchen, noch kein verlässliches Muster';
const bar = (w, cls) => `<svg aria-hidden="true"><rect width="${f1(Math.max(2, w))}%" height="12" rx="6" class="${cls}"/></svg>`;
const at = (k) => new Date(k + 'T12:00:00').getTime();

/** Verlauf mit Zeitraum und Kennzahlen */
function historyCard(key, V, { series, base, range, width, today, diary }) {
  const list = within(series, range, today).filter((d) => Number.isFinite(d.v)), t1 = at(today) + 43200000, t0 = range ? t1 - Number(range) * 86400000 : at(series.find((d) => Number.isFinite(d.v))?.date || today) - 43200000;
  const seg = `<div class="seg" role="radiogroup" aria-label="Zeitraum">${RANGES.map(([v, l]) => `<button type="button" role="radio" data-vrange="${v}" aria-checked="${range === v}">${l}</button>`).join('')}</div>`;
  if (!list.length) return `<div class="card">${seg}<p class="muted">In diesem Zeitraum keine Werte.</p></div>`;
  const marks = stateMarks(diary, t0), k = key === 'scr' ? 1 / 60 : 1, log = !!V.chart?.log; // Achse der Bildschirmzeit in Stunden
  const rows = series.filter((d) => Number.isFinite(d.v)).map((d) => ({ datum: d.date, time: at(d.date), v: d.v * k })), b = base?.v == null ? base : { ...base, v: base.v * k, lo: base.lo == null ? null : base.lo * k, hi: base.lo == null ? null : base.hi * k };
  const o = key === 'scr' ? { decimals: 1, minSpan: 2 } : key === 'scr_long' ? { minSpan: 30 } : V.chart;
  const chart = trendChart({ title: V.title, unit: key === 'scr' ? 'Stunden' : V.unit === 'h' ? 'Stunden' : V.unit, points: list.map((d) => ({ time: at(d.date), v: d.v * k, out: isOut(place(d.v, base, V.opt), V.calm), title: `${dmy(d.date)}: ${V.text(d.v)}` })), mean7: mean7(rows, 'v', { log }), t0, t1, w: width, h: 190, marks, ...baseRef(b, o.decimals), ...o });
  const s = periodStats(series, { key, range, today, base, opt: V.opt, calm: V.calm }), same = V.text(Math.abs(s.diff ?? 0)) === V.text(0), before = range === '7' ? 'in den 7 Tagen davor' : 'in den 30 Tagen davor';
  const stats = `<div class="vd-stats"><div>${s.inside === null ? `<b>${days(s.n)}</b>mit Werten` : `<b>${s.inside} von ${s.n}</b>Tagen im Bereich${V.calm ? ` oder ${V.calm < 0 ? 'darunter' : 'darüber'}` : ''}`}</div>
    <div><b>${V.text(s.mean)}</b>im Mittel${s.diff === null ? '' : same ? `, wie ${before}` : `, ${V.text(Math.abs(s.diff))} ${s.diff > 0 ? 'mehr' : 'weniger'} als ${before}`}</div>
    <div><b>${V.text(s.max.v)}</b>höchster Wert, am ${range ? dm(s.max.date) : dmy(s.max.date)}</div><div><b>${V.text(s.min.v)}</b>niedrigster Wert, am ${range ? dm(s.min.date) : dmy(s.min.date)}</div></div>`;
  return `<div class="card" id="value-hist">${seg}${chart}<div class="tc-legend" aria-hidden="true"><span><i class="k-mean"></i>7-Tage-Mittel</span></div>${marksKey(marks)}${stats}${V.screen ? '<p class="small muted">Ohne heute, denn der Tag läuft noch.</p>' : ''}</div>`;
}
/** Sätze zu heute, zur Reihe der letzten Tage und zu Einbrüchen; nur was die Werte hergeben */
function insights(key, V, { list, base, value, part, screenDays }) {
  const out = [], add = (ic, text, small = '') => out.push(`<li>${icon(ic)}<div>${text}${small ? `<small>${small}</small>` : ''}</div></li>`);
  const r = rank(part || list, key, value, V.opt);
  if (r && (r.higher || r.lower)) {
    const up = r.higher >= r.lower, n = up ? r.higher : r.lower;
    add(up ? 'trend-down' : 'chart-line-up', `An ${n} von ${r.n} normalen Tagen war ${V.name} ${up ? V.more : V.less} als heute${part ? ' um diese Uhrzeit' : ''}.`);
  }
  const s = V.screen ? null : streak(list, key, base, V.opt, V.calm);
  if (s) add('calendar-dots', `${cap(V.name)} liegt seit ${s.n} Tagen in Folge ${s.side < 0 ? 'unter' : 'über'} deinem üblichen Bereich.`);
  const c = kinds(list, key);
  if (c?.crash.v != null && c.calm.v != null) add('battery-low', `Bei Einbrüchen lag ${V.name} im Mittel bei ${V.text(c.crash.v)}, an normalen Tagen bei ${V.text(c.calm.v)}.`, c.few ? FEW : '');
  const back = V.screen ? null : recovery(list, key, base, V.opt, V.calm);
  if (back) add('plant', back.days ? `Nach dem letzten Einbruchstag (${dm(back.date)}) hat es ${days(back.days)} gedauert, bis ${V.name} ${BACK_RUN === 3 ? 'drei' : BACK_RUN} ${V.now === 'heute' || V.now === 'Höchstwert heute' ? 'Tage' : 'Nächte'} in Folge wieder im Bereich war.` : `Seit dem letzten Einbruchstag (${dm(back.date)}) war ${V.name} noch nicht ${BACK_RUN === 3 ? 'drei' : BACK_RUN} ${V.now === 'heute' || V.now === 'Höchstwert heute' ? 'Tage' : 'Nächte'} in Folge wieder im Bereich.`, 'Auch danach heißt das nicht, dass du wieder mehr verträgst.');
  if (V.screen) {
    const p = screenStates(screenDays).find((x) => x.key === key), e = key === 'scr' ? eveningHrv(screenDays) : null;
    if (p.before.v !== null && p.calm.v !== null) add('trend-down', `An den 3 Tagen vor einem Einbruch lag ${V.name} im Mittel bei ${V.text(p.before.v)}, an normalen Tagen bei ${V.text(p.calm.v)}.`, c?.few !== false ? FEW : '');
    if (e?.ok) { const d = Math.round(e.more.hrv) - Math.round(e.less.hrv); add('moon-stars', `Nach Abenden mit mehr Bildschirmzeit war die Nacht-HRV im Mittel ${d ? `${Math.abs(d)} ms ${d < 0 ? 'niedriger' : 'höher'}` : 'gleich'}.`, 'Ein Zusammenhang, keine Ursache. Kleine Unterschiede können Zufall sein'); }
  }
  return out.length ? card('Was auffällt', `<ul class="vd-ins">${out.join('')}</ul>`) : '';
}
function kindsCard(key, V, list) {
  const c = kinds(list, key); if (!c) return '';
  const rows = [['Normal', c.calm, 'vd-0'], ['Tag davor', c.before, 'vd-1'], ['Einbruch', c.crash, 'vd-2']], max = Math.max(...rows.map(([, x]) => x.v ?? 0)) || 1;
  return card('Normale Tage und Einbrüche', `${rows.map(([l, x, cls]) => `<div class="vd-row"><span>${l}</span>${x.v === null ? '<span class="small muted">noch zu wenige Tage</span>' : bar((100 * x.v) / max, cls)}<b>${x.v === null ? '–' : V.text(x.v)}</b></div>`).join('')}
    <p class="small muted">Mittel der letzten 12 Monate aus ${daysD(c.calm.n)} ohne und ${daysD(c.crash.n)} mit Einbruch, jeweils ab ${STATE_MIN}.${c.few ? ` ${FEW}.` : ''}</p>`);
}
const KEYLINE = (cls) => `<svg aria-hidden="true"><line x1="0" x2="16" y1="5" y2="5" class="${cls}"/></svg>`;
function aroundCard(key, V, list, base, width) {
  const eps = around(list, key); if (!eps.length) return '';
  const h = 150, l = 40, all = eps.flatMap((e) => e.v.filter((x) => x !== null)).concat(base?.lo != null ? [base.lo, base.hi] : []), lo = Math.min(...all), hi = Math.max(...all), pad = (hi - lo) * 0.08 || 1;
  const X = (o) => l + ((o + 3) * (width - l - 16)) / 9, Y = (v) => 8 + ((hi + pad - v) / (hi - lo + 2 * pad)) * (h - 34);
  const line = (e, i) => { let pen = 'M', d = ''; e.v.forEach((v, j) => { if (v === null) { pen = 'M'; return; } d += `${pen}${f1(X(AROUND[j]))} ${f1(Y(v))}`; pen = 'L'; }); return `<path class="vd-l${i}" d="${d}"/>`; };
  const label = (o) => (o ? `${o > 0 ? '+' : '−'}${Math.abs(o)}` : 'Beginn'), tick = (v) => `<text class="tc-tick" x="${l - 6}" y="${f1(Y(v) + 4)}" text-anchor="end">${key === 'scr' ? hmm(v) : V.num(v)}</text>`;
  const aria = eps.map((e) => `Einbruch ab ${dmy(e.date)}: ${e.v.map((v, j) => (v === null ? '' : `${label(AROUND[j])} ${V.text(v)}`)).filter(Boolean).join(', ')}`).join('. ');
  return card('Rund um deine Einbrüche', `<svg class="vd-svg" viewBox="0 0 ${width} ${h}" role="img" aria-label="${esc(aria)}">${base?.lo != null ? `<rect class="vd-band" x="${l}" width="${width - l - 6}" y="${f1(Y(base.hi))}" height="${f1(Y(base.lo) - Y(base.hi))}"/>` : ''}<line class="vd-start" x1="${f1(X(0))}" x2="${f1(X(0))}" y1="4" y2="${h - 22}"/>${eps.map(line).join('')}${tick(lo)}${tick(hi)}${[-3, 0, 3, 6].map((o) => `<text class="tc-tick" x="${f1(X(o))}" y="${h - 5}" text-anchor="middle">${label(o)}</text>`).join('')}</svg>
    <div class="vd-key">${eps.map((e, i) => `<span>${KEYLINE(`vd-l${i}`)}ab ${dmy(e.date)}</span>`).join('')}</div><p class="small muted">Tage vor und nach dem Beginn, die letzten ${eps.length === 1 ? 'Werte' : `${eps.length} Einbrüche`}.</p>`);
}
/** Heute über den Tag gegen normale Tage */
function curveCard(c, total, full, width) {
  const h = 180, l = 40, hs = [...c.today, ...(c.band || []).map((b) => ({ h: b.h, v: b.hi }))], from = Math.min(6, Math.max(0, Math.floor((hs.filter((x) => x.v >= 1).sort((a, b) => a.h - b.h)[0]?.h ?? 7) - 1)));
  const max = Math.max(60, ...hs.map((x) => x.v)), step = [30, 60, 120, 180, 240].find((s) => max / s <= 4) || 360, X = (t) => l + ((t - from) * (width - l - 12)) / (24 - from), Y = (v) => 8 + ((max * 1.05 - v) / (max * 1.05)) * (h - 34);
  const pts = c.today.filter((x) => x.h >= from), end = pts.at(-1) || c.today.at(-1), b = c.band?.filter((x) => x.h >= from), ticks = Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => i * step);
  const rest = full.total.lo == null ? '' : total < full.total.hi ? `Bis zum oberen Ende eines üblichen ganzen Tages (${dur(full.total.hi)}) bleiben ${dur(full.total.hi - total)}.` : `Heute ist es schon mehr als an einem üblichen ganzen Tag (bis ${dur(full.total.hi)}).`;
  return card('Heute über den Tag', `<svg class="vd-svg" viewBox="0 0 ${width} ${h}" role="img" aria-label="Bildschirmzeit seit Mitternacht, heute ${esc(dur(total))}${b ? `; an normalen Tagen am Ende ${esc(span(b.at(-1)))}` : ''}">${b ? `<path class="vd-band" d="M${b.map((x) => `${f1(X(x.h))} ${f1(Y(x.hi))}`).join('L')}L${b.map((x) => `${f1(X(x.h))} ${f1(Y(x.lo))}`).reverse().join('L')}Z"/>` : ''}
    ${ticks.map((v) => `<line class="tc-grid" x1="${l}" x2="${width - 6}" y1="${f1(Y(v))}" y2="${f1(Y(v))}"/><text class="tc-tick" x="${l - 6}" y="${f1(Y(v) + 4)}" text-anchor="end">${hmm(v)}</text>`).join('')}${pts.length > 1 ? `<path class="vd-now" d="M${pts.map((x) => `${f1(X(x.h))} ${f1(Y(x.v))}`).join('L')}"/>` : ''}<circle class="vd-dot" cx="${f1(X(Math.max(from, end.h)))}" cy="${f1(Y(end.v))}" r="6"/>
    ${[6, 12, 18, 24].map((t) => `<text class="tc-tick" x="${f1(X(t))}" y="${h - 5}" text-anchor="${t === 24 ? 'end' : 'middle'}">${t} Uhr</text>`).join('')}</svg>
    <div class="vd-key"><span>${KEYLINE('vd-now')}heute</span>${b ? '<span><svg aria-hidden="true"><rect width="16" height="10" rx="3" class="vd-band"/></svg>normale Tage</span>' : ''}</div>${rest ? `<p class="small">${rest}</p>` : ''}`);
}
function appsCard(day, names) {
  const list = Object.entries(day.apps).filter(([, s]) => s >= 60).sort((a, b) => b[1] - a[1]), top = list.slice(0, 5), rest = list.slice(5).reduce((s, x) => s + x[1], 0);
  if (!top.length) return '';
  const rows = [...top.map(([p, s]) => [p ? names[p] || p : 'Ohne App erfasst', s]), ...(rest ? [['Übrige', rest]] : [])], max = Math.max(...rows.map((r) => r[1]));
  return card('Heute nach App', rows.map(([n, s]) => `<div class="vd-row"><span>${esc(n)}</span>${bar((100 * s) / max, 'vd-app')}<b>${dur(s / 60)}</b></div>`).join(''));
}
function phasesCard(list) {
  const clock = (s) => `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}`, max = Math.max(...list.map((p) => p.s));
  const top = [...list].sort((a, b) => b.s - a.s).slice(0, 8).sort((a, b) => a.from - b.from);
  return card('Heute am Stück', list.length ? `${top.map((p) => `<div class="vd-row"><span>ab ${clock(p.from)} Uhr</span>${bar((100 * p.s) / max, 'vd-app')}<b>${dur(p.s / 60)}</b></div>`).join('')}<p class="small muted">Phasen ab 10 Minuten ohne eine Pause von mindestens 5 Minuten${list.length > 8 ? ', die 8 längsten' : ''}.</p>` : '<p class="small">Heute noch keine Phase ab 10 Minuten.</p>');
}

/** Inhalt der Unterseite. diary: Tage aus overviewDays (der letzte ist heute), watch: Garmin-Tage, screen: load() aus screentime.js */
export function valueHtml(key, { diary, watch = [], screen = { days: [], apps: {}, skip: {} }, range = '30', width = 330, today }) {
  const V = VALUES[key], ctx = { range, width, today, diary };
  if (V.screen) {
    const out = (p) => isSkipped(p, screen.skip), rows = perDay(screen.days, out), list = withScreen(diary, rows), base0 = compareStates(list, key).base, base = base0.lo == null ? base0 : { ...base0, lo: Math.max(0, base0.lo) };
    const series = rows.map((r) => ({ date: r.date, v: r.date === today ? null : key === 'scr' ? (totalDone(r) ? r.total / 60 : null) : eveDone(r) ? r.long / 60 : null })), s = screenNow(screen.days, diary, out);
    const value = s ? (key === 'scr' ? s.total : s.long) : null, b = s && (key === 'scr' ? s.base.total : s.base.long), clock = s && new Date(s.at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }), [v, u] = s ? dur(value).split(' ') : ['–', ''];
    const now = `<div class="card">${s ? rangeTile({ k: `heute bis ${clock} Uhr`, v, u, x: value, base: b, range: b.lo == null ? '' : span(b), opt: V.opt, less: 'weniger als üblich' }) : '<p class="muted">Für heute noch keine Werte.</p>'}</div>`;
    const day = !s ? '' : key === 'scr' ? curveCard(dayCurve(screen.days, diary, out), value, s.full, width) + appsCard({ apps: Object.fromEntries(Object.entries(rows.at(-1).apps).filter(([p]) => !out(p))) }, screen.apps) : phasesCard(phases(screen.days.at(-1), out));
    return now + day + historyCard(key, V, { ...ctx, series, base }) + insights(key, V, { list, base, value, part: s?.part, screenDays: list }) + kindsCard(key, V, list) + aboutCard(V, 'Heute verglichen mit normalen Tagen bis zur selben Uhrzeit, im Verlauf mit ganzen Tagen. ');
  }
  const by = new Map(watch.map((g) => [g.date, V.raw(g)])), g = by.get(today), value = Number.isFinite(g) ? g : (V.diary ? diary.at(-1)?.[key] : null) ?? null;
  // Body Battery von heute steht erst am Abend fest und fehlt deshalb in withWatch; für die Anzeige von heute gilt der Stand der Uhr
  const list = withWatch(diary, watch).map((d) => (d.date === today ? { ...d, [key]: value } : d)), base = compareStates(list, key).base, all = new Map(by);
  for (const d of list) if (Number.isFinite(d[key])) all.set(d.date, d[key]);
  const series = [...all].map(([date, v]) => ({ date, v: Number.isFinite(v) ? v : null })).filter((d) => d.date <= today).sort((a, b) => (a.date < b.date ? -1 : 1));
  const now = `<div class="card">${value === null ? '<p class="muted">Für heute noch kein Wert.</p>' : rangeTile({ k: V.now, v: V.num(value), u: V.unit, x: value, base, range: base.lo == null ? '' : V.range(base), opt: V.opt, more: V.calm > 0 ? SLEEP_MORE : '' })}</div>`;
  return now + historyCard(key, V, { ...ctx, series, base }) + insights(key, V, { list, base, value }) + kindsCard(key, V, list) + aroundCard(key, V, list, base, width) + aboutCard(V);
}
const aboutCard = (V, extra = '') => `<details class="card"><summary>Was sagt der Wert?</summary><p class="small">${V.about}</p><p class="small muted">${extra}${RANGE_NOTE}</p></details>`;
