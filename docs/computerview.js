// Anzeige der Computerzeit: Karte im Reiter „Bildschirm“ und Abschnitt unter „Mehr“. Rechnung in computertime.js.
import { trendChart } from './charts.js';
import { mean7 } from './history.js';
import { dur } from './screenview.js';
import { complete, totalOf } from './computertime.js';

const dmy = (k) => `${k.slice(8)}.${k.slice(5, 7)}.${k.slice(0, 4)}`;
/** Karte mit der Zeit je Tag; list: gespeicherte Tage. Leer, solange es keinen vollständigen Tag gibt */
export function computerHtml(list, { range = '91', width = 360, today, marks = [] } = {}) {
  const rows = list.filter(complete).map((d) => ({ datum: d.date, time: new Date(d.date + 'T12:00:00').getTime(), h: totalOf(d) / 3600 }));
  if (!rows.length) return '';
  const t1 = new Date(today + 'T12:00:00').getTime() + 43200000, t0 = range ? t1 - Number(range) * 86400000 : rows[0].time - 43200000;
  const points = rows.filter((r) => r.time >= t0).map((r) => ({ time: r.time, v: r.h, title: `${dmy(r.datum)}: ${dur(r.h * 60)}` }));
  return `<div class="card charts2" id="pc-card"><h2>Zeit am Computer</h2>${points.length ? trendChart({ title: 'Computerzeit pro Tag', unit: 'Stunden', points, mean7: mean7(rows, 'h', {}), t0, t1, w: width, marks: marks.filter((m) => m.time >= t0), decimals: 1, minSpan: 2 }) : '<p class="muted">In diesem Zeitraum keine Computerzeit.</p>'}
    <p class="small muted">Aus ActivityWatch. Gezählt wird, solange Maus oder Tastatur benutzt werden. Videos und langes Lesen zählen nicht mit.</p></div>`;
}
/** Abschnitt unter „Mehr“ */
export function computerMoreHtml(list) {
  const n = list.length, last = list.at(-1), file = (text, cls = '') => `<label class="button${cls}">${text}<input type="file" id="pc-file" accept=".json,application/json" hidden></label>`;
  const how = `<ol class="small"><li>Am Computer ActivityWatch installieren (kostenlos, activitywatch.net). Es zeichnet nur auf dem Computer selbst auf.</li>
    <li>Ab und zu dort „Raw Data“ öffnen, auf „Export all buckets as JSON“ tippen und die Datei aufs Handy bringen.</li><li>Hier die Datei auswählen. Ältere Tage bleiben, doppelte zählen einmal.</li></ol>`;
  return `<p class="small">Nimmt die Zeit am Computer in die Auswertung auf. Übernommen werden nur Beginn und Dauer. Programme, Fenstertitel und Internetseiten werden beim Einlesen verworfen.</p>
    ${n ? `<p class="small" id="pc-state">${n} ${n === 1 ? 'Tag' : 'Tage'} gespeichert, bis ${dmy(last.date)}.</p><div class="btns">${file('Neue Datei einlesen')}<button type="button" class="secondary" data-pc="wipe">Löschen</button></div><details class="fold"><summary>So geht es</summary>${how}</details>` : `${how}<div class="btns">${file('Datei auswählen')}</div>`}
    <p class="small muted">Lösche die Datei danach vom Handy, denn sie enthält auch Fenstertitel. Der Tag der Datei und der allererste Tag sind unvollständig und zählen nicht mit.</p>`;
}
