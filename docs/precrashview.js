// Karten im Überblick: „Denken, Kontakt, Aufregung“ und „Die zwei Tage davor“. Rechnung in areas.js und precrash.js. Keine Farben für gut oder schlecht.
import { fmt } from './analysis/format.js';
import { AREA_LABEL } from './areas.js';
import { ENOUGH, EARLY } from './precrash.js';

const day = (k) => new Date(k + 'T12:00:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'long' });
const hm = (v) => { const m = Math.round(Math.abs(v)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} h`; };
const show = { pt: (v) => fmt(v, 1), q: (v) => fmt(v, 1), n: (v) => fmt(Math.round(v)), min: hm, head: (v) => ['', 'klar', 'mittel', 'schlecht'][Math.round(v)] };
const signed = (unit, v) => { const t = unit === 'head' ? fmt(Math.abs(v), 1) : show[unit](Math.abs(v)); return /^0(,0)?( min)?$/.test(t) ? t : (v < 0 ? '−' : '+') + t; };
const table = (head, rows) => `<div class="scroll"><table class="ov-st"><tr><th></th>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr>${rows.join('')}</table></div>`;
const row = (name, cells) => `<tr><th scope="row">${name}</th>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`;

/** w: areaWeek() */
export function areasHtml(w) {
  if (!w) return '';
  return `<div class="card" id="ov-areas"><h2>Denken, Kontakt, Aufregung</h2><p class="small muted">Geistige Anstrengung getrennt: Summe der Stufen je Tag, nur Tage mit eingetragenen Aktivitäten.</p>
    ${table(['Letzte 7 Tage', 'Die 4 Wochen davor'], w.rows.map((r) => row(AREA_LABEL[r.k], [fmt(r.now, 1), r.before === null ? '–' : fmt(r.before, 1)])))}
    <p class="small muted">Leicht zählt 1, mittel 2, schwer 3. Kontakt sind Gespräche, Besuche und Termine, Aufregung auch Lärm und Reize, alles andere Geistige ist Denken. Für jede Aktivität änderst du das im Tagebuch über den Stift.</p></div>`;
}
const note = '<p class="small muted">Ein Zusammenhang, keine Ursache. Warst du davor schon erschöpfter als sonst, kann der Einbruch bereits begonnen haben.</p>';
/** r: preCrash() */
export function preCrashHtml(r) {
  const eps = r.eps.filter((e) => Object.keys(e.vals).length), n = eps.length, head = '<div class="card" id="ov-pre"><h2>Die zwei Tage davor</h2>';
  if (!n) return r.eps.length || r.ill ? `${head}<p class="small">Sobald es zu einem Einbruch Angaben aus den zwei Tagen davor und normale Tage in den 4 Wochen davor oder danach gibt, steht hier der Vergleich.</p></div>` : '';
  const how = `<p class="small muted">Mittel der zwei Tage vor dem Einbruch gegen bis zu 4 normale Tage im Abstand von höchstens 4 Wochen, möglichst am selben Wochentag. Denken, Kontakt, Aufregung und Körper als Summe der Stufen je Tag, Erschöpfung von 0 bis 10. Die Stufen hängen auch davon ab, wie vollständig du einträgst. Geschätztes zählt nicht mit.${r.ill ? ` ${r.ill === 1 ? 'Ein Einbruch' : `${r.ill} Einbrüche`} mit Infekt ${r.ill === 1 ? 'fehlt' : 'fehlen'} hier.` : ''}</p>`;
  const one = (e) => `<h3>Einbruch ab ${day(e.date)}</h3>${table(['Davor', 'Normal'], r.sum.filter((s) => e.vals[s.key]).map((s) => row(s.name, [show[s.unit](e.vals[s.key].pre), show[s.unit](e.vals[s.key].ref)])))}`, list = [...eps].reverse();
  const many = r.sum.filter((s) => s.n >= EARLY), singles = `${one(list[0])}${n > 1 ? `<details class="fold"><summary>${n === 2 ? 'Ein früherer Einbruch' : `${n - 1} frühere Einbrüche`}</summary>${list.slice(1, 12).map(one).join('')}</details>` : ''}`;
  if (!many.length) return `${head}<p>${n === 1 ? 'Bisher ein Einbruch' : `Bisher ${n} Einbrüche`} mit Vergleich. Für eine Aussage ist das zu wenig, deshalb steht hier jeder einzeln.</p>${singles}${how}${note}</div>`;
  const sure = many.filter((s) => s.n >= ENOUGH && s.sure), words = (up) => sure.filter((s) => s.m > 0 === up).map((s) => (s.key === 'head' ? 'Nebel im Kopf am Morgen' : s.name)).join(', ');
  const say = many.some((s) => s.n >= ENOUGH) ? (sure.length ? `${[words(true) && `Davor höher als sonst: ${words(true)}.`, words(false) && `Davor niedriger: ${words(false)}.`].filter(Boolean).join(' ')} Beim Rest ist kein klarer Unterschied zu sehen.` : 'Kein klarer Unterschied zu normalen Tagen.') : `Vorläufig. Belastbar wird es ab etwa ${ENOUGH} Einbrüchen.`;
  return `${head}<p>${say}</p>${table(['Davor', 'Normal', 'Unterschied'], many.map((s) => row(s.name, [show[s.unit](s.pre), show[s.unit](s.ref), `${signed(s.unit, s.m)}<small>${signed(s.unit, s.lo)} bis ${signed(s.unit, s.hi)}</small>`])))}
    <p class="small muted">Klein: wahrscheinlicher Bereich des Unterschieds, aus ${[...new Set([Math.min(...many.map((s) => s.n)), Math.max(...many.map((s) => s.n))])].join(' bis ')} Einbrüchen. Wer viele Werte vergleicht, findet manchmal auch einen zufälligen Unterschied.</p>
    <details class="fold"><summary>Einzelne Einbrüche</summary>${singles}</details>${how}${note}</div>`;
}
