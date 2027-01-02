// Eine Seite für den Arzttermin: die letzten 4 Wochen aus Tagebuch, Wochenfragebogen, Stehtests und Uhr. Eigenständige HTML-Datei, A4 hoch.
// Nur Selbstbeobachtung: keine Diagnose, keine Deutung, keine HRV-Werte und keine Body Battery. Fehlendes wird genannt und nie zu 0.
import { fmt, esc } from './analysis/format.js';
import { Q_ITEMS, W_ITEMS, addDays, dayOf, eventsOf, evTypes, EV_TYPES, EV_STRENGTH, weeksOf, wText } from './survey.js';
import { overviewDays, episodes } from './overview.js';
import { actCat, LEVELS } from './history.js';
import { APP, APP_VERSION } from './recfiles.js';

export const DOC_NAME = 'arzttermin-uebersicht.html', SPAN = 28;
const STAND_SPAN = 90, STANDS = 3, EPS = 3, WATCH_MIN = 7;
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length, num = (v) => Number.isFinite(v);
const dm = (k) => `${+k.slice(8)}.${+k.slice(5, 7)}.`, dmy = (k) => dm(k) + k.slice(0, 4), cnt = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const apart = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

/** data: { rows, entries, watch }, own: { since, symptoms, questions } → Inhalt der Seite; empty: im Zeitraum ist nichts gespeichert */
export function doctorData({ rows, entries = [], watch = [] }, { today, since = null, symptoms = '', questions = '' }) {
  rows = rows.filter((r) => !r.demo);
  const from = addDays(today, 1 - SPAN), inSpan = (k) => k >= from && k <= today, all = overviewDays(rows, today), by = new Map(all.map((d) => [d.date, d])), events = eventsOf(entries);
  const days = all.filter((d) => inSpan(d.date)), known = days.filter((d) => d.state !== null);
  const items = Q_ITEMS.map((q, i) => { const v = days.map((d) => d.q?.[i]).filter(num); return v.length ? { label: q.label, n: v.length, mean: mean(v), min: Math.min(...v), max: Math.max(...v) } : null; }).filter(Boolean);
  const weeks = weeksOf(entries).filter((w) => w.week_start >= addDays(today, -SPAN - 6) && w.week_start <= today), week = weeks.at(-1) || null;
  const alltag = week ? W_ITEMS.map((it) => [it.label, wText(it, week[it.f])]).filter(([, t]) => t && t !== 'nicht vorgekommen') : [];
  // Ein Einbruch zählt, wenn mindestens einer seiner Tage im Zeitraum liegt
  const ep = episodes(all), crashes = ep.map((i, n) => {
    const stop = ep[n + 1] ?? all.length, bad = []; for (let j = i; j < stop; j++) if (all[j].crash === 1 || all[j].state === 'wired') bad.push(all[j].date); else if (all[j].crash === 0) break;
    const before = [1, 2, 3].map((x) => addDays(all[i].date, -x)).map((k) => {
      const a = Object.entries(by.get(k)?.acts || {}).filter(([name, v]) => v >= 2 && actCat(name) !== 'n').map(([name, v]) => `${name} (${LEVELS[v]})`);
      const e = events.filter((x) => dayOf(Date.parse(x.datetime)) === k && Number(x.ev_strength) >= 2).map((x) => `${evTypes(x).map((t) => EV_TYPES[t]).join(' und ')} ${x.ev_duration_min ?? '?'} min (${EV_STRENGTH[x.ev_strength]})`);
      return { k, list: [...a, ...e] };
    }).filter((x) => x.list.length);
    return { from: all[i].date, to: bad.at(-1), n: apart(all[i].date, bad.at(-1)) + 1, open: bad.at(-1) >= addDays(today, -1), infection: [0, 1, 2, 3].some((x) => by.get(addDays(all[i].date, -x))?.infection), before };
  }).filter((c) => inSpan(c.to)).reverse();
  const stand = rows.filter((r) => r.protocol === 'stehtest' && !r.error && r.datum > addDays(today, -STAND_SPAN) && r.datum <= today && num(r.anstieg_stehtest)).sort((a, b) => b.time - a.time).slice(0, STANDS)
    .map((r) => ({ date: r.datum, time: r.uhrzeit, lying: r.puls_liegend, rise: r.anstieg_stehtest, after: r.anstieg_nach_min, bp: r.blutdruck || '', felt: [...new Set([r.stehtest_beschwerden, r.stehtest_beschwerden_danach].flatMap((s) => String(s || '').split(/;\s*/)))].filter((s) => s && s !== 'keine'), abort: r.stehtest_abbruch === 'beschwerden' }));
  const w = watch.filter((d) => inSpan(d.date) && d.date !== today), avg = (f) => { const v = w.map(f).filter(num); return v.length >= WATCH_MIN ? { v: mean(v), n: v.length } : null; };
  return { today, from, since: /^\d{4}-\d\d-\d\d$/.test(since || '') && since <= today ? since : null, symptoms: symptoms.trim(), questions: questions.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 3),
    items, answered: known.length, est: days.filter((d) => d.est?.size).length, dips: days.filter((d) => d.state === 'dip').length, crashDays: days.filter((d) => d.crash === 1).length, infections: days.filter((d) => d.infection).length, crashes, week, alltag, stand,
    watch: { rhr: avg((d) => d.rhr), sleep_hr: avg((d) => d.sleep_hr), sleep: avg((d) => (num(d.sleep_s) ? d.sleep_s / 3600 : null)), steps: avg((d) => d.steps) },
    empty: !known.length && !items.length && !alltag.length && !stand.length };
}

const CSS = `:root{color-scheme:light}body{font-family:-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#191919;background:#fff;margin:0 auto;padding:14px;max-width:186mm;line-height:1.35;font-size:13px}
h1{font-size:19px;margin:0}h2{font-size:14px;margin:12px 0 3px;border-top:1px solid #ccc;padding-top:7px}p{margin:3px 0}.small{font-size:11.5px;color:#444}ul{margin:3px 0;padding-left:17px}
table{border-collapse:collapse;width:100%}td,th{padding:2px 8px 2px 0;text-align:left;vertical-align:top;border-bottom:1px solid #e4e4e4}th{font-weight:600;color:#444;font-size:11.5px}.n{white-space:nowrap}p.fill{border-bottom:1px solid #888;min-height:28px;margin:5px 0}
.two{display:grid;align-items:start;grid-template-columns:1fr 1fr;gap:0 16px}h2,tr,li{break-inside:avoid}h2{break-after:avoid}@media (max-width:560px){.two{grid-template-columns:1fr}}@page{size:A4 portrait;margin:9mm 11mm}@media print{body{padding:0;max-width:none;font-size:11.5px;line-height:1.24}h2{margin:6px 0 2px;padding-top:4px}td,th{padding-top:1px;padding-bottom:1px}.small,th{font-size:10.5px}p,ul,ol{margin:2px 0}.two{grid-template-columns:1fr 1fr}}`;
const sgn = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + fmt(Math.abs(v)), hm = (h) => `${Math.floor(Math.round(h * 60) / 60)}:${String(Math.round(h * 60) % 60).padStart(2, '0')} h`;
export function doctorHtml(d) {
  const sick = d.since ? apart(d.since, d.today) : null, miss = SPAN - d.answered, W = d.watch;
  const values = [W.rhr && `Ruhepuls ${fmt(W.rhr.v)}/min`, W.sleep_hr && `Puls im Schlaf ${fmt(W.sleep_hr.v)}/min`, W.sleep && `Schlaf ${hm(W.sleep.v)}`, W.steps && `${fmt(Math.round(W.steps.v / 100) * 100)} Schritte am Tag`].filter(Boolean);
  const crash = (c) => `<li><b>${dm(c.from)}${c.n > 1 ? ` bis ${dm(c.to)}` : ''}</b>, ${cnt(c.n, 'Tag', 'Tage')}${c.open ? ', dauert womöglich noch an' : ''}${c.infection ? ', Infekt in der Zeit davor' : ''}. Davor: ${c.before.length ? c.before.map((b) => `${dm(b.k)} ${esc(b.list.join(', '))}`).join('; ') : 'nichts Mittleres oder Schweres eingetragen'}.</li>`;
  return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Übersicht für den Arzttermin ${dmy(d.today)}</title><style>${CSS}</style></head><body>
<h1>Übersicht für den Arzttermin</h1>
<p>${dmy(d.from)} bis ${dmy(d.today)} · Name: ______________________________</p>
<p class="small">Selbstbeobachtung aus Tagebuch, Uhr und Brustgurt, keine Diagnose. Vermutete Ursachen sind nicht gesichert, andere sind offen.</p>
<h2>Beschwerden</h2>
${d.since ? `<p><b>Beginn:</b> ${dmy(d.since)}${sick >= 14 ? `, vor ${fmt(Math.floor(sick / 7))} Wochen` : ''}</p>` : ''}${d.symptoms ? `<p>${esc(d.symptoms).replace(/\n+/g, '<br>')}</p>` : ''}
${d.items.length ? `<p class="small">Abends eingetragen, 0 = gar nicht, 10 = so stark wie vorstellbar</p><div class="two">${[0, 1].map((h) => d.items.filter((_, i) => i % 2 === h)).filter((l) => l.length).map((l) => `<table><tr><th></th><th>Mittel</th><th>von bis</th><th>Tage</th></tr>${l.map((x) => `<tr><td>${x.label}</td><td class="n">${fmt(x.mean, 1)}</td><td class="n">${x.min} bis ${x.max}</td><td class="n">${x.n}</td></tr>`).join('')}</table>`).join('')}</div>` : '<p>Keine Werte aus der Abendabfrage.</p>'}
<h2>Was im Alltag geht</h2>
${d.alltag.length ? `<p class="small">Meistens möglich, ohne dass es danach deutlich schlechter wurde (Woche ab ${dm(d.week.week_start)}, eigener Fragebogen, nicht wissenschaftlich geprüft)</p><div class="two">${[0, 1].map((h) => `<table>${d.alltag.filter((_, i) => i % 2 === h).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</table>`).join('')}</div>` : '<p>Kein Wochenfragebogen ausgefüllt.</p>'}
<h2>Einbrüche</h2>
<p class="small">Einbruch: deutlich schlechter als sonst, der Alltag ging nicht wie üblich. Davor: eingetragene mittlere und schwere Anstrengung der 3 Tage vorher. Ob sie die Ursache war, ist offen.</p>
${d.crashes.length ? `<ul>${d.crashes.slice(0, EPS).map(crash).join('')}</ul>${d.crashes.length > EPS ? `<p>Dazu ${cnt(d.crashes.length - EPS, 'früherer Einbruch', 'frühere Einbrüche')} im Zeitraum.</p>` : ''}` : '<p>Keiner eingetragen.</p>'}
<p>${[cnt(d.crashDays, 'Einbruchstag', 'Einbruchstage'), `${cnt(d.dips, 'Tag', 'Tage')} mit kurzem Tief`, d.infections && `${cnt(d.infections, 'Tag', 'Tage')} mit Infekt oder Fieber`].filter(Boolean).join(', ')}. ${miss > 0 ? `<b>An ${miss} von ${SPAN} Tagen fehlt die Angabe.</b>` : 'Alle Tage sind ausgefüllt.'}${d.est ? ` ${cnt(d.est, 'Tag ist', 'Tage sind')} nachgetragen und geschätzt.` : ''}</p>
<h2>Stehtest zu Hause</h2>
${d.stand.length ? `<table><tr><th>Datum</th><th>Puls liegend</th><th>Anstieg im Stehen</th><th>Blutdruck</th><th>Beschwerden</th></tr>${d.stand.map((s) => `<tr><td class="n">${dm(s.date)} ${esc(s.time || '')}</td><td class="n">${num(s.lying) ? `${fmt(s.lying)}/min` : '–'}</td><td>${sgn(s.rise)}/min${s.after ? ` nach ${s.after} min` : ''}${s.abort ? ', wegen Beschwerden abgebrochen' : ''}</td><td>${esc(s.bp) || 'nicht gemessen'}</td><td>${esc(s.felt.join(', ')) || 'keine angegeben'}</td></tr>`).join('')}</table>` : `<p>Keiner in den letzten ${STAND_SPAN} Tagen.</p>`}
${values.length ? `<h2>Mittelwerte der Uhr</h2><p>${values.join(' · ')}</p>` : ''}
<h2>Bitte von Hand ergänzen</h2>
<p class="fill">Medikamente und Dosis:</p><p class="fill">Bisherige Untersuchungen:</p>
${d.questions.length ? `<h2>Meine Fragen</h2><ol>${d.questions.map((q) => `<li>${esc(q)}</li>`).join('')}</ol>` : ''}
<p class="small">Erstellt mit ${APP} ${APP_VERSION}, kein Medizinprodukt.</p></body></html>`;
}
