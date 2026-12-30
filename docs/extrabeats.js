// Verlauf → Extraschläge: Zusammenfassung über alle Messungen. Oben nur Rechnung, darunter die Darstellung.
// Die Zählung je Messung kommt unverändert aus der Auswertung (analysis/beatcheck.js). Raten beziehen sich immer auf die Messzeit mit
// Pulssignal, weil lange Messungen sonst mehr Extraschläge zu haben scheinen. Keine Bewertung und keine Grenzwerte.
import { fmt, fmtDur, esc } from './analysis/format.js';
import { ecgStrip } from './charts.js';
import { MODES, rowMode, modeLabel } from './history.js';
import { addDays } from './survey.js';
import { ECTO_NOTE, HIST_RANGES } from './views.js';

export const PER_S = 600, RATE_MIN_S = 600; // Rate je 10 min; Mittelwerte erst ab 10 min Messzeit
const LATEST = 3, FIRST_ROWS = 10, MIN_DAYS = 14, MAX_BARS = 31;
const isOne = (v) => v === 1 || v === true;
const dayNo = (k) => Date.parse(k + 'T00:00:00Z') / 86400000;
const total = (list) => list.reduce((o, m) => ({ n: o.n + m.n, s: o.s + m.s, beats: o.beats + m.beats, count: o.count + 1 }), { n: 0, s: 0, beats: 0, count: 0 });
export const rate = (o, min = RATE_MIN_S) => (o.s > 0 && o.s >= min ? o.n / o.s * PER_S : null);

/** Ausgewertete Zeit und Schläge einer Aufnahme: Abstände der Pulsgrafik (ohne Signallücken und ohne die Zeit vor dem stabilen Start) */
export function signalOf(a) {
  let s = 0, beats = 0;
  for (const v of a.plot?.hr?.hr || []) if (v > 0) { s += 60 / v; beats++; }
  return { s, beats };
}

/** Säulen: Tage, bei langen Zeiträumen Wochen oder je 4 Wochen; die letzte Säule endet heute */
function binsOf(list, from, today) {
  const days = dayNo(today) - dayNo(from) + 1, step = [1, 7].find((x) => days / x <= MAX_BARS) || 28 * Math.ceil(days / 28 / MAX_BARS), n = Math.ceil(days / step);
  const parts = Array.from({ length: n }, () => []);
  for (const m of list) parts[n - 1 - Math.floor((dayNo(today) - dayNo(m.date)) / step)].push(m);
  return { step, bins: parts.map((p, i) => { const to = addDays(today, -(n - 1 - i) * step); return { from: addDays(to, 1 - step), to, ...total(p) }; }) };
}

/** rows: buildRows(); analyses: gespeicherte Auswertungen; range: Tage bis heute, '' = alles */
export function extraBeats(rows, analyses, { range = '91', today }) {
  const amap = new Map(analyses.map((a) => [a.id, a])), first = range ? addDays(today, 1 - Number(range)) : '';
  const recs = rows.filter((r) => r.kind === 'rec' && !r.demo && r.datum >= first && r.datum <= today);
  const list = [], skipped = { open: 0, irregular: 0 };
  for (const r of recs) {
    const a = amap.get(r.id);
    if (r.error || !a?.beats) { skipped.open++; continue; }
    if (isOne(r.rhythmus_unregelmaessig)) { skipped.irregular++; continue; } // Muster dort nicht sicher als Extraschläge zu werten
    const beats = a.ecto_rows || [], form = { kammer: 0, vorhof: 0, unklar: 0, ohne: 0 };
    for (const b of beats) form[b.kind || 'ohne']++;
    list.push({ id: r.id, row: r, date: r.datum, time: r.time, mode: rowMode(r), n: beats.length, form, unclear: a.beats.unclear?.length || 0, strips: beats, ...signalOf(a) });
  }
  const sum = total(list), form = { kammer: 0, vorhof: 0, unklar: 0, ohne: 0 };
  for (const m of list) for (const k of Object.keys(form)) form[k] += m.form[k];
  const start = list.reduce((k, m) => (m.date < k ? m.date : k), today), short = addDays(today, 1 - MIN_DAYS);
  return {
    list, skipped, form, ...sum, unclear: list.reduce((x, m) => x + m.unclear, 0),
    days: new Set(list.map((m) => m.date)).size, hitDays: new Set(list.filter((m) => m.n).map((m) => m.date)).size,
    modes: Object.keys(MODES).map((k) => ({ mode: k, ...total(list.filter((m) => m.mode === k)) })).filter((m) => m.count),
    ...binsOf(list, start < short ? start : short, today),
  };
}

// ------------------------------------------------------------------ Darstellung
const num = (n, one, many) => `${n === 1 ? one[0] : fmt(n)} ${n === 1 ? one[1] : many}`;
const beatsTxt = (n) => num(n, ['1', 'Extraschlag'], 'Extraschläge');
const measTxt = (n) => num(n, ['1', 'Messung'], 'Messungen');
const dShort = (k) => `${Number(k.slice(8))}.${Number(k.slice(5, 7))}.`;
/** Messzeit in Worten: „13 min“, „2 h 5 min“ */
export function timeTxt(s) { const m = Math.round(s / 60); return s > 0 && m < 1 ? 'unter 1 min' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; }
const rateTxt = (v) => (v !== null && v > 0 && v < 0.05 ? 'unter 0,1' : fmt(v, 1));
const pctTxt = (o) => { const p = o.beats ? o.n / o.beats * 100 : null; return p !== null && p > 0 && p < 0.01 ? 'unter 0,01' : fmt(p, p === 0 ? 0 : 2); };

export function extraBars({ bins, step }, w = 360) {
  const h = 170, L = 34, R = 6, T = 10, B = 24, bw = (w - L - R) / bins.length, X = (i) => L + (i + 0.5) * bw;
  const max = Math.max(...bins.map((b) => rate(b, 0) || 0)), tick = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200].find((t) => max / t <= 4) || Math.ceil(max / 4);
  const top = Math.max(1, Math.ceil(max / tick - 1e-9)) * tick, Y = (v) => h - B - v / top * (h - T - B), bar = Math.min(26, Math.max(2, bw * 0.7)), tip = [];
  let s = '';
  for (let v = 0; v <= top + 1e-9; v += tick) s += `<line class="tc-grid" x1="${L}" x2="${w - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text class="tc-tick" x="${L - 5}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${fmt(v, tick < 1 ? 1 : 0)}</text>`;
  const every = Math.ceil(46 / bw);
  bins.forEach((b, i) => {
    const x = X(i), v = rate(b, 0), when = step === 1 ? dShort(b.to) : `${dShort(b.from)} bis ${dShort(b.to)}`;
    if ((bins.length - 1 - i) % every === 0 && x > L + 8) s += `<text class="tc-tick" x="${Math.min(x, w - R - 14).toFixed(1)}" y="${h - 7}" text-anchor="middle">${dShort(b.to)}</text>`;
    tip.push([Math.round(x), v === null ? `${when}: nicht gemessen` : `${when}: ${b.n} in ${timeTxt(b.s)}`]);
    if (v === null) return;
    s += v ? `<rect class="eb-bar" x="${(x - bar / 2).toFixed(1)}" y="${Y(v).toFixed(1)}" width="${bar.toFixed(1)}" height="${(h - B - Y(v)).toFixed(1)}" rx="${Math.min(4, bar / 3).toFixed(1)}"/>`
      : `<circle class="eb-zero" cx="${x.toFixed(1)}" cy="${h - B}" r="${Math.min(3.5, Math.max(2, bw / 3)).toFixed(1)}"/>`;
  });
  const unit = step === 1 ? 'je Tag' : step === 7 ? 'je Woche' : `je ${step / 7} Wochen`;
  return `<figure class="tc"><figcaption><b>Im Zeitverlauf</b> <span class="tc-unit">pro 10 min Messzeit, ${unit}</span></figcaption>
    <svg class="chart tc-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Extraschläge pro 10 Minuten Messzeit, ${unit}" data-tc="${esc(JSON.stringify(tip))}">${s}</svg></figure>
    <div class="tc-legend" aria-hidden="true"><span><i class="k-eb"></i>Extraschläge</span><span><i class="k-eb0"></i>gemessen, keine</span><span>leer: nicht gemessen</span></div>`;
}

const formTxt = (f) => [[f.kammer, 'eher Kammer'], [f.vorhof, 'eher Vorhof'], [f.unklar, 'Form unklar'], [f.ohne, 'ohne EKG']].filter(([n]) => n).map(([n, t]) => `${n} ${t}`).join(', ');
const when = (r) => `${r.datum.slice(8)}.${r.datum.slice(5, 7)}.`;

function modesHtml(d) {
  return `<div class="card" id="eb-modes"><h2>Je Messart</h2><table class="eb-table"><thead><tr><th scope="col">Messart</th><th scope="col" class="n">Messzeit</th><th scope="col" class="n">Extra&shy;schläge</th><th scope="col" class="n">pro 10 min</th></tr></thead><tbody>
    ${d.modes.map((m) => `<tr><th scope="row">${MODES[m.mode]}<br><span class="small muted">${measTxt(m.count)}</span></th><td class="n">${timeTxt(m.s)}</td><td class="n">${m.n}</td><td class="n">${rateTxt(rate(m))}</td></tr>`).join('')}</tbody></table>
    <p class="small muted">${d.modes.some((m) => rate(m) === null) ? '„–“: unter 10 min Messzeit, zu wenig für einen Mittelwert. ' : ''}Unterschiede können Zufall sein, vor allem bei wenig Messzeit.</p></div>`;
}
function latestHtml(d, width) {
  const all = [...d.list].reverse().flatMap((m) => [...m.strips].reverse().filter((b) => b.snip).map((b) => ({ m, b }))).slice(0, LATEST);
  return all.length ? `<div class="card" id="eb-latest"><h2>Zuletzt im EKG</h2>
    ${all.map(({ m, b }) => `<figure class="beat"><figcaption><b>${when(m.row)}</b> ${esc(modeLabel(m.row))}, bei ${fmtDur(b.t)} · ${esc(b.form)}</figcaption>${ecgStrip({ snip: b.snip, label: `vom ${when(m.row)} bei ${fmtDur(b.t)}`, w: width })}</figure>`).join('')}
    <p class="small muted">„Eher Kammer“ und „eher Vorhof“ beschreiben nur die Form in einem einzelnen Brustgurt-Kanal, keine Diagnose.</p></div>` : '';
}
function listHtml(d) {
  const hit = d.list.filter((m) => m.n).reverse();
  return hit.length ? `<div class="card" id="eb-list"><h2>Messungen mit Extraschlägen</h2><p class="small muted">Antippen öffnet die Messung mit allen EKG-Ausschnitten.</p>
    <table class="eb-table"><thead><tr><th scope="col">Messung</th><th scope="col" class="n">Messzeit</th><th scope="col" class="n">Extra&shy;schläge</th></tr></thead><tbody>
    ${hit.map((m, i) => `<tr data-id="${esc(m.id)}" data-kind="rec"${i >= FIRST_ROWS ? ' data-more hidden' : ''}><th scope="row"><button type="button" class="eb-open">${when(m.row)} ${esc(m.row.uhrzeit)}</button><br><span class="small muted">${esc(modeLabel(m.row))} · ${formTxt(m.form)}</span></th><td class="n">${timeTxt(m.s)}</td><td class="n"><b>${m.n}</b></td></tr>`).join('')}</tbody></table>
    ${hit.length > FIRST_ROWS ? `<button type="button" class="secondary small-btn" data-act="more-rows">Alle ${hit.length} Messungen zeigen</button>` : ''}</div>` : '';
}
const howHtml = `<details class="fold"><summary>So wird gezählt</summary>
  <p class="small"><b>Extraschlag:</b> ein früher Schlag, den die App im rohen EKG gefunden hat. Fehlt das EKG, zählt das Muster der Abstände (zu früh, danach Pause); das steht als „ohne EKG“ dabei.</p>
  <p class="small"><b>Pro 10 min:</b> Extraschläge geteilt durch die Messzeit mit Pulssignal. So lassen sich kurze und lange Messungen vergleichen. Bei einer Messung von 5 min macht ein einzelner Extraschlag schon 2 pro 10 min.</p>
  <p class="small"><b>Nicht dabei:</b> Einträge ohne Aufnahme und Messungen mit auffällig unregelmäßiger Herzschlagfolge, weil sich Extraschläge dort nicht sicher erkennen lassen.</p>
  <p class="small"><b>EKG-Aufnahmen:</b> Sie werden oft wegen Beschwerden gestartet und enthalten dann mehr Extraschläge als andere Messungen. Unter „Je Messart“ stehen sie getrennt.</p>
  <p class="small"><b>Grenzen:</b> Die App sieht nur, was während einer Messung passiert. Über den ganzen Tag sagt das wenig; dafür gibt es das Langzeit-EKG.</p></details>`;

export function extraBeatsHtml(d, { range = '91', width = 360 } = {}) {
  const filter = `<div class="card filter"><div class="seg" role="radiogroup" aria-label="Zeitraum">${HIST_RANGES.map(([v, l]) => `<button type="button" role="radio" data-hrange="${v}" aria-checked="${range === v}">${l}</button>`).join('')}</div></div>`;
  const { irregular, open } = d.skipped;
  const skip = [irregular ? `${measTxt(irregular)} mit unregelmäßiger Herzschlagfolge` : '', open ? `${measTxt(open)} ohne fertige Auswertung` : ''].filter(Boolean).join(' und ');
  const skipP = skip ? `<p class="small" id="eb-skip">Nicht mitgezählt: ${skip}.</p>` : '';
  if (!d.count) return { filter, body: `<div class="card"><p class="muted">${range ? 'In diesem Zeitraum gibt es keine ausgewertete Messung.' : 'Noch keine ausgewertete Messung. Die Seite füllt sich mit jeder Messung mit Gurt.'}</p>${skipP}</div>` };
  const tile = (k, v, u) => `<div class="tile"><div class="k">${k}</div><div class="v">${v}</div><div class="u">${u}</div></div>`, r = rate(d);
  const body = `<div class="card" id="eb-head"><h2>${d.n ? beatsTxt(d.n) : 'Keine Extraschläge'} in ${measTxt(d.count)}</h2>
      <p>${d.n ? `An ${d.hitDays} von ${d.days} ${d.days === 1 ? 'Messtag' : 'Messtagen'}, bei` : 'Bei'} zusammen ${timeTxt(d.s)} Messzeit.</p>
      ${d.n ? `<div class="tiles">${tile('Pro 10 min', rateTxt(r), r === null ? 'erst ab 10 min Messzeit' : 'im Mittel')}${tile('Anteil', `${pctTxt(d)} %`, 'aller Schläge')}${tile('Eher Kammer', d.form.kammer, 'breiter als normal')}${tile('Eher Vorhof', d.form.vorhof, 'Form wie normal')}</div>` : ''}
      ${d.form.unklar || d.form.ohne ? `<p class="small">Dazu ${formTxt({ ...d.form, kammer: 0, vorhof: 0 })}.</p>` : ''}
      ${d.unclear ? `<p class="small" id="eb-unclear">${d.unclear === 1 ? '1 unklarer Abstand zählt' : `${d.unclear} unklare Abstände zählen`} nicht mit: Dort lässt sich nicht sagen, ob es Extraschläge oder Messfehler waren.</p>` : ''}${skipP}
      ${extraBars(d, width)}
      ${d.n ? `<p class="small ecto-note">${esc(ECTO_NOTE)} Bei Brustschmerz, Ohnmacht oder starker Atemnot: 112.</p>` : ''}</div>
    ${modesHtml(d)}${latestHtml(d, width)}${listHtml(d)}<div class="card">${howHtml}</div>`;
  return { filter, body };
}
