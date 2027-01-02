// Handy auf dem Bauch: Zeichnung für die Auswahlseite und Karte „Dein Bauch“ im Ergebnis. Markup ohne Inline-Styles (CSP). Rechnung in analysis/belly.js.
import { esc, fmt } from './analysis/format.js';

/** Liegende Person, eigene Zeichnung */
export const placeHtml = () => `<div class="card belly-place" id="belly-place"><svg viewBox="0 12 340 104" role="img" aria-label="Liegende Person mit dem Handy auf dem Bauch">
  <path class="bl" d="M6 112H334"/><rect class="bl bp-pil" x="10" y="96" width="74" height="15" rx="7.5"/>
  <path class="bl bp-skin" d="M62 86L80 88C90 76 104 68 120 69C134 70 140 78 150 77C160 74 184 73 196 79C202 82 206 84 211 83L248 53Q256 48 263 55L300 95L307 86Q314 81 317 89L323 111H293L255 74L222 105Q214 111 204 111H92C83 111 80 104 72 102L62 101Z"/>
  <circle class="bl bp-skin" cx="53" cy="80" r="20"/><path class="bl bp-skin" d="M58 61Q64 54 66.5 62.5"/><path class="bl bp-hair" d="M51 60.1A20 20 0 0 0 42 96.7Q50 92 45 83Q54 74 51 60Z"/><path class="bl" d="M59 70q4 3 8 0"/>
  <path class="bl bp-arm" d="M104 93L150 101L198 104"/><path class="bp-arm2" d="M104 93L150 101L198 104"/><rect class="bl bp-phone" x="150" y="64.5" width="46" height="9" rx="4"/>
  <path class="bp-move" d="M172 22V52M163 31L172 22L181 31M163 43L172 52L181 43"/></svg>
  <p>Leg das Handy längs zwischen Rippen und Nabel, Bildschirm nach oben.</p></div>`;

const W = 320, H = 120;
/** Vorgabe dünn, Bauch kräftig; Lücken unterbrechen die Linie */
function curveSvg({ pts }) {
  const T = pts.at(-1)[0] || 1, X = (t) => (3 + t / T * (W - 6)).toFixed(1), Y = (v) => (H - 6 - v * (H - 12)).toFixed(1);
  const line = (k) => { let d = '', pen = false; for (const p of pts) { if (p[k] == null) { pen = false; continue; } d += `${pen ? 'L' : 'M'}${X(p[0])} ${Y(p[k])}`; pen = true; } return d; };
  return `<svg class="belly-c" viewBox="0 0 ${W} ${H}" role="img" aria-label="Bewegung deines Bauchs und Vorgabe über ${Math.round(T)} Sekunden"><path class="aim" d="${line(2)}"/><path class="own" d="${line(1)}"/></svg>`;
}
const sec = (v) => fmt(v, 1).replace(/,0$/, '');
/** b = Ergebnis von bellyResult(); standalone: ohne Gurt, dann steht die Takt-Zahl hier statt oben auf der Seite */
export function bellyCard(b, { standalone = false } = {}) {
  if (!b) return '';
  const head = '<h2>Dein Bauch</h2>';
  if (!b.ok) return `<div class="card belly" id="belly-card">${head}<p>${esc(b.why)} Zu deiner Atmung lässt sich so nichts sagen.</p></div>`;
  const rows = [
    ...(standalone ? [['Atemzüge im Takt', `${b.on} von ${b.n}`]] : []),
    ...(b.inhale_s != null ? [['Einatmen', `${sec(b.inhale_s)} statt ${sec(b.target.in)} s`], ['Ausatmen', `${sec(b.exhale_s)} statt ${sec(b.target.out)} s`]] : []),
    ...(b.even != null ? [['Bauchbewegung', b.even ? 'gleichmäßig' : 'mal mehr, mal weniger']] : []),
  ];
  return `<div class="card belly" id="belly-card">${head}${b.curve ? `${curveSvg(b.curve)}<p class="belly-k"><span class="aim">Vorgabe</span><span class="own">Dein Bauch</span></p>` : ''}
    <dl>${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    ${standalone && b.tip ? `<p><b>Nächstes Mal:</b> ${esc(b.tip)}</p>` : ''}
    <p class="small muted">Versuch: Die Zeiten können um etwa eine halbe Sekunde abweichen. Wie tief du atmest, misst das Handy nicht.</p></div>`;
}
