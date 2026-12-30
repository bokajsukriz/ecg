// Ergebnis einer EKG-Aufnahme: Ansicht in der App, Zeilen für das ganze EKG und Ausdruck für den Arzt.
import { fmt, fmtDur, esc } from './analysis/format.js';
import { EKG_NOTE, EKG_LIMITS, EKG } from './analysis/ekg.js';
import { ekgStrip, ekgTimeline, mmRange } from './ekgchart.js';
import { icon } from './icons.js';
import { APP, APP_VERSION } from './recfiles.js';

const LEVEL = { zeigen: 'ärztlich zeigen', wdh: 'wiederholen', info: '' };
const KEY = '<p class="small muted eg-key"><svg viewBox="0 0 4 4"><path class="eg-V" d="M.6,.6h2.8l-1.4,2.4z"/></svg>früh und breiter <svg viewBox="0 0 4 4"><path class="eg-S" d="M.6,.6h2.8l-1.4,2.4z"/></svg>früh <svg viewBox="0 0 4 4"><circle class="eg-U" cx="2" cy="2" r="1.2"/></svg>Form unklar</p>';
/** Gemeinsame Höhe aller Ausschnitte einer Aufnahme, damit sie vergleichbar bleiben */
const rangeOf = (a) => { const l = [...a.ekg.spots, ...a.ekg.felt].map((x) => mmRange(x.snip.v)); return l.length ? [Math.max(...l.map((r) => r[0])), Math.max(...l.map((r) => r[1]))] : null; };
const headline = (E) => {
  const n = E.findings.filter((f) => !['schnell', 'langsam'].includes(f.key)).length;
  return E.usable < EKG.usable && !n ? 'Zu viele Störungen' : !E.findings.length ? 'Nichts Auffälliges gefunden' : E.findings.some((f) => f.level === 'zeigen') ? 'Auffälliges gefunden, bitte ärztlich zeigen' : E.findings.some((f) => f.level === 'wdh') ? 'Auffälliges gefunden, bitte wiederholen' : 'Kleine Auffälligkeiten gefunden';
};
const spotFig = (s, range) => { const from = Math.max(0, s.snip.at / s.snip.fs - 2.5); return `<figure class="beat"><figcaption><button type="button" class="link" data-ekg-t="${s.t}"><b>${fmtDur(s.t)}</b> · ${esc(s.label)}</button></figcaption>${ekgStrip({ snip: s.snip, from, sec: 6, range, label: `bei ${fmtDur(s.t)}` })}</figure>`; };
const feltText = (m) => (m.with.length ? `dabei: ${m.with.slice(0, 2).join(', ')}` : m.noisy ? 'das EKG war dort gestört' : 'im EKG nichts Auffälliges dabei');

export function ekgResultHtml({ a, meta, head, backup, actions }) {
  const E = a.ekg, r = rangeOf(a), rest = a.msgs.filter((m) => !E.findings.some((f) => m.startsWith(f.title + ':')));
  const tile = (k, v, u) => `<div class="tile"><div class="k">${k}</div><div class="v">${v}</div><div class="u">${u}</div></div>`;
  const find = (f) => { const l = E.spots.filter((s) => s.key === f.key); return `<div class="card ekg-find"><h2>${esc(f.title)}${LEVEL[f.level] ? ` <span class="tag ${f.level}">${LEVEL[f.level]}</span>` : ''}</h2><p>${esc(f.text)}</p>
    ${l.length && !['schnell', 'langsam'].includes(f.key) ? spotFig(l[0], r) + (l.length > 1 ? `<details class="fold"><summary>${l.length - 1} ${l.length === 2 ? 'weiteres Beispiel' : 'weitere Beispiele'}</summary>${l.slice(1).map((s) => spotFig(s, r)).join('')}</details>` : '') : ''}</div>`; };
  return `${head}
    <p class="ekg-head"><b>${headline(E)}</b></p>
    <div class="tiles">${tile('Puls', fmt(E.hr), `${fmt(E.hr_min)} bis ${fmt(E.hr_max)} /min`)}${tile('Extraschläge', fmt(a.row.extraschlaege), `von ${fmt(E.n)} Schlägen`)}${tile('Auswertbar', `${fmt(E.usable)}<small> %</small>`, 'des EKG')}</div>
    ${rest.length ? `<ul class="small">${rest.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>` : ''}
    <p class="small warn-soft">${EKG_NOTE}</p>
    ${backup}
    <div class="btns"><button data-act="report">${icon('stethoscope')} EKG für den Arzt</button><button data-act="report-dl" class="secondary">Speichern</button></div></div>
    <div class="card"><h2>Zeitleiste</h2>${ekgTimeline(a)}
      <ol class="ekg-lanes small muted"><li>frühe Schläge</li><li>Pausen, unregelmäßig, andere Form</li><li>Störung</li><li>gespürt</li></ol><p class="small muted">Antippen zeigt das EKG an dieser Stelle.</p></div>
    ${E.felt.length ? `<div class="card"><h2>Gespürt</h2><p class="small muted">Der Strich ist der Moment des Tippens. Gezeigt sind die Sekunden davor.</p>${E.felt.map((m) => `<figure class="beat"><figcaption><button type="button" class="link" data-ekg-t="${m.t}"><b>${fmtDur(m.t)}</b> · ${esc(feltText(m))}</button></figcaption>${ekgStrip({ snip: m.snip, from: Math.max(0, m.snip.at / m.snip.fs - 5), sec: 6, range: r, felt: m.snip.at / m.snip.fs, label: `bei ${fmtDur(m.t)}` })}</figure>`).join('')}</div>` : ''}
    ${E.findings.map(find).join('')}
    <div class="card"><details class="fold" id="ekg-full"><summary><b>Ganzes EKG ansehen</b></summary>${KEY}<div id="ekg-rows"><p class="small muted">Wird geladen …</p></div></details></div>
    <div class="card"><details class="fold"><summary>Was die App nicht erkennen kann</summary><p class="small">${EKG_LIMITS}</p></details>${actions}</div>`;
}

/** Eine Zeile des ganzen EKG (sec Sekunden ab from); sig: { fs, n, xm } aus ekgSignal, E: a.ekg */
export function ekgRow(sig, E, from, sec, { range, print = false, grid1 = print } = {}) {
  const k0 = Math.round(from * sig.fs), k1 = Math.min(sig.n, Math.round((from + sec) * sig.fs) + 1), marks = []; for (let i = 0; i < E.p.length; i++) if (E.c[i] !== 'N' && E.p[i] >= k0 && E.p[i] < k1) marks.push([E.p[i] - k0, E.c[i]]);
  const v = Array.from(sig.xm.subarray(k0, k1), (x) => (Number.isFinite(x) ? x : null)); while (v.length < sec * sig.fs && k0 + v.length < sig.n) v.push(null);
  const f = E.felt.find((m) => m.t >= from && m.t < from + sec);
  return ekgStrip({ snip: { fs: sig.fs, v, t0: from, marks }, sec, range, print, grid1, felt: f ? f.t - from : null, label: `ab ${fmtDur(from)}` });
}
/** Höhe für alle Zeilen; die Ausschnitte zählen mit, weil seltene breite Schläge im ganzen Signal kaum ins Gewicht fallen */
export const sigRange = (sig, a) => { const v = []; for (let k = 0; k < sig.n; k += 3) if (Number.isFinite(sig.xm[k])) v.push(sig.xm[k]); const p = mmRange(v), q = rangeOf(a) || p; return [Math.max(p[0], q[0]), Math.max(p[1], q[1])]; };

const PRINT_CSS = `:root{color-scheme:light}body{font-family:-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#191919;background:#fff;margin:0 auto;padding:12px;max-width:262mm;line-height:1.4;font-size:14px}
h1{font-size:20px;margin:0}h2{font-size:15px;margin:16px 0 4px}p{margin:4px 0}.small{font-size:12px;color:#444}table{border-collapse:collapse;font-size:13px}td{padding:2px 14px 2px 0;vertical-align:top}ul{margin:4px 0;padding-left:18px}
.row{break-inside:avoid;margin:0 0 3mm;overflow-x:auto}.cap{font-size:12px;margin:0 0 1px}.ruler{display:block}
.eg{display:block;max-width:none}.eg-g1{stroke:#f6cfcf;stroke-width:.1;fill:none}.eg-g5{stroke:#eaa3a3;stroke-width:.2;fill:none}.eg-l{stroke:#111;stroke-width:.3;fill:none;stroke-linejoin:round}.eg-V{fill:#111}.eg-S,.eg-U{fill:none;stroke:#111;stroke-width:.25}.eg-felt{stroke:#1f68b4;stroke-width:.5;stroke-dasharray:1.5 1}.eg-gap{fill:#e4e4e4}.eg-t{font-size:2.6px;fill:#444}
@page{size:A4 landscape;margin:12mm}@media print{body{padding:0;max-width:none}.noprint{display:none}}`;
/** Ganzes EKG im Ausdruck nur bis zu dieser Länge (s); längere Aufnahmen zeigen Beispiele und ruhige Ausschnitte */
export const FULL_PRINT_S = 330;
/** Eigenständige HTML-Datei, A4 quer, 25 mm/s und 10 mm/mV in echten Millimetern. sig: ganzes gefiltertes Signal */
export function buildEkgReport(a, meta, sig) {
  const E = a.ekg, row = a.row, [y, m, d] = row.datum.split('-'), range = sigRange(sig, a), full = E.dur <= FULL_PRINT_S, step = 10;
  const strip = (from, cap) => `<div class="row"><p class="cap">${cap}</p>${ekgRow(sig, E, Math.max(0, from), step, { range, print: true })}</div>`;
  // ruhiger Ausschnitt: 30 s mit den wenigsten Störungen und Markierungen
  let quiet = 0, best = Infinity; for (let s = 0; s + 30 <= E.dur; s += 10) { const n = 5 * E.mask.reduce((p, x) => p + Math.max(0, Math.min(x.b, s + 30) - Math.max(x.a, s)), 0) + E.events.filter((e) => e.t0 < s + 30 && e.t1 > s && !['schnell', 'langsam'].includes(e.type)).length; if (n < best) { best = n; quiet = s; } }
  const rows = []; for (let s = 0; s < E.dur - 0.5; s += step) rows.push(`<div class="row">${ekgRow(sig, E, s, step, { range, print: true })}</div>`);
  const ticks = Array.from({ length: 6 }, (_, k) => `<path d="M${10 * k + 0.2},0V4" stroke="#111" stroke-width=".3"/>`).join('');
  return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>EKG ${d}.${m}.${y} ${row.uhrzeit}</title><style>${PRINT_CSS}</style></head><body>
<h1>EKG-Aufzeichnung, 1 Kanal (Brustgurt)</h1>
<p>${d}.${m}.${y}, ${row.uhrzeit} Uhr · Dauer ${fmtDur(E.dur)} min · ${esc(row.lage || '')}${meta?.demo ? ' · <b>Demo, erfundene Daten</b>' : ''} · Name: ______________________________</p>
<p class="small">Gerät: ${esc(meta?.device || 'Polar H10')}, Brustgurt, eine Ableitung (keine Standardableitung), 130 Hz. Darstellung 25 mm/s, 10 mm/mV, Filter 0,5–35 Hz. <b>Nicht geeignet für ST-Strecke und QT-Zeit.</b> Automatische Auswertung ohne ärztliche Prüfung, kein Medizinprodukt, keine Diagnose.</p>
<table><tr><td>Puls</td><td>Mittel ${fmt(E.hr)}, ${fmt(E.hr_min)} bis ${fmt(E.hr_max)}/min (Mittel über je 10 Schläge)</td><td>Auswertbar</td><td>${fmt(E.usable)} %</td></tr>
<tr><td>Extraschläge</td><td>${fmt(row.extraschlaege)} von ${fmt(E.n)} Schlägen, davon ${fmt(row.extraschlaege_kammer)} breiter als normal</td><td>Gespürt</td><td>${E.felt.length ? E.felt.map((f) => `${fmtDur(f.t)} (${esc(feltText(f))})`).join('; ') : 'nichts markiert'}</td></tr></table>
<h2>Automatisch gefunden</h2><ul>${a.msgs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
<p class="small">Zeichen über den Schlägen: ▼ früh und breiter als normal, ▽ früh mit normaler Form, ○ Form unklar. Blauer Strich: „Ich spüre was“ getippt. Grau: keine Daten.</p>
<p class="small noprint">Zum Drucken in den Druckeinstellungen „100 %“ oder „Tatsächliche Größe“ und Querformat wählen.</p>
<p class="small">Kontrolle: Diese Linie ist 5 cm lang, wenn der Maßstab stimmt.</p><svg class="ruler" width="51mm" height="4mm" viewBox="0 0 51 4"><path d="M.2,2H50.2" stroke="#111" stroke-width=".3"/>${ticks}</svg>
${E.spots.length ? `<h2>Beispiele</h2>${E.spots.map((s) => strip(s.t - step / 2, `${fmtDur(s.t)} · ${esc(s.label)}`)).join('')}` : ''}
${E.felt.length ? `<h2>Gespürt</h2>${E.felt.slice(0, 12).map((f) => strip(f.t - 8, `${fmtDur(f.t)} · ${esc(feltText(f))}`)).join('')}` : ''}
${full ? `<h2>Ganze Aufnahme</h2>${rows.join('')}` : `<h2>Ruhiger Abschnitt</h2>${[0, 10, 20].map((s) => strip(quiet + s, fmtDur(quiet + s))).join('')}<p class="small">Die ganze Aufnahme ist länger als 5 Minuten und liegt als Rohdatei vor.</p>`}
<p class="small">Erstellt mit ${APP} ${APP_VERSION}. Studie ${esc(a.id || a.study_id)}.</p></body></html>`;
}
