// Ergebnisseite der Atemübung: eine Aussage, ein Tipp, zwei Werte; alles andere eingeklappt. Nur HTML, ohne Zustand (CSP: keine style-Attribute).
import { fmt, esc } from './analysis/format.js';
import { icon } from './icons.js';
import { BREATH_MIN, SIGH } from './breathview.js';

const num = (v) => fmt(v, Number.isInteger(Math.round(v * 10) / 10) ? 0 : 1);
const CALM = 'Bequem atmen, nicht extra tief.';
const BAD = {
  short: ['Die Übung war zu kurz für eine Auswertung.', 'Ab etwa 3 Minuten gibt es hier eine Rückmeldung.'],
  link: ['Die Verbindung zum Gurt war unterbrochen. Über deine Atmung sagt das nichts.', 'Handy nah am Gurt liegen lassen.'],
  extra: ['Es gab zu viele Extraschläge für diese Auswertung. Über deine Atmung sagt das nichts.', CALM],
  signal: ['Das Signal vom Gurt war zu oft gestört. Über deine Atmung sagt das nichts.', 'Gurt anfeuchten und etwas fester anlegen.'],
};
/** Aussage und Tipp in Worten. f, v aus paced.js; minutes = Dauer der Übung im Takt */
export function verdictWords(f, v, { minutes, sigh = false }) {
  const of = `<b>${f.hit} von ${f.n}</b> Atemzügen`;
  switch (v.kind) {
    case 'bad': return { head: 'Diesmal nicht auswertbar', text: BAD[v.why][0], tip: BAD[v.why][1] };
    case 'good': return { head: 'Gut im Takt', text: `Bei ${of} ging dein Puls im Takt mit.`, tip: 'Genau so weitermachen.' };
    case 'weak': return { head: 'Takt nicht erkennbar', text: 'Dein Puls schwingt heute nur wenig mit. Ob du im Takt warst, lässt sich daran nicht ablesen.', tip: CALM };
    case 'part': {
      const d = BREATH_MIN.filter((m) => m <= v.minutes).at(-1) ?? BREATH_MIN[0];
      return { head: `Die ersten ${v.minutes} Minuten liefen gut`, text: `Danach folgte dein Puls dem Takt seltener. Insgesamt bei ${of}.`, tip: d < Math.round(minutes) ? `Probier ${d} Minuten. ${CALM}` : CALM };
    }
    case 'mixed': return { head: 'Teilweise im Takt', text: `Bei ${of} ging dein Puls im Takt mit.`, tip: `Folge locker dem Takt. ${CALM}` };
    case 'fast': return { head: 'Schneller als der Takt', text: `Du hast etwas schneller geatmet als vorgegeben. Im Takt war dein Puls bei ${of}.`, tip: sigh ? CALM : 'War es dir zu langsam? Dann stell ein etwas schnelleres Tempo ein.' };
    default: return { head: 'Selten im Takt', text: `Dein Puls folgte dem Takt nur bei ${of}. Warum, zeigt die Messung nicht.`, tip: `Folge locker dem Takt. ${CALM}` };
  }
}

/** Ein Punkt je Atemzug, eine Spalte je Minute */
export function dotsSvg(cycles, cycleS) {
  const cols = []; cycles.forEach((c, i) => (cols[Math.floor(i * cycleS / 60 + 1e-6)] ??= []).push(c));
  const n = cols.length, W = 326, step = Math.min(32.4, (W - 12) / n), rows = Math.max(...cols.map((c) => c.length)), h = rows * 15 + 20, x = (m) => 7 + m * step;
  const dots = cols.map((c, m) => c.map((v, r) => `<circle cx="${x(m).toFixed(1)}" cy="${9 + r * 15}" r="${v == null ? 2 : 5.2}" class="${v == null ? 'na' : v ? 'on' : 'off'}"/>`).join('')).join('');
  const ticks = [1, ...[5, 10, 15, 20].filter((m) => m <= n)].map((m, i, a) => `<text x="${(i ? x(m - 1) + 6 : 1).toFixed(1)}" y="${h - 3}"${i ? ' text-anchor="end"' : ''}>${m}${i === a.length - 1 ? ' min' : ''}</text>`).join('');
  return `<svg class="br-dots" viewBox="0 0 ${W} ${h}" role="img" aria-label="Ein Punkt je Atemzug, eine Spalte je Minute: ${cycles.filter((c) => c === 1).length} im Takt, ${cycles.filter((c) => c === 0).length} nicht">${dots}${ticks}</svg>
    <p class="br-key"><span><i class="on"></i>Puls folgt dem Takt</span><span><i class="off"></i>folgt nicht</span>${cycles.includes(null) ? '<span><i class="na"></i>nicht messbar</span>' : ''}</p>`;
}
/** Mittlere Pulswelle eines Atemzugs, gemessen; Einatmen hinterlegt */
function shapeSvg(shape, inhale, cycleS) {
  const lo = Math.min(...shape), hi = Math.max(...shape), W = 146, x = (i) => 8 + (i + 0.5) / shape.length * W, y = (v) => 60 - (v - lo) / (hi - lo || 1) * 50, xi = W * inhale / cycleS;
  return `<svg class="br-wave" viewBox="0 0 162 84" role="img" aria-label="Dein Puls während eines Atemzugs, Durchschnitt dieser Übung"><rect x="8" y="2" width="${xi.toFixed(1)}" height="66" rx="6"/><path d="M${shape.map((v, i) => `${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('L')}"/><text x="${(8 + xi / 2).toFixed(1)}" y="81">ein</text><text x="${(8 + (xi + W) / 2).toFixed(1)}" y="81">aus</text></svg>`;
}
/** Üblicher Bereich: 10. bis 90. Perzentil der früheren Übungen, ab 5 */
export function usualText(past) {
  const s = past.filter(Number.isFinite).sort((a, b) => a - b); if (s.length < 5) return '';
  const q = (p) => { const i = p * (s.length - 1), k = Math.floor(i); return s[k] + (i - k) * ((s[k + 1] ?? s[k]) - s[k]); }, lo = fmt(q(0.1)), hi = fmt(q(0.9));
  return `Bei dir sonst meist ${lo === hi ? lo : `${lo} bis ${hi}`}. `;
}
function pulseCard(f) {
  const a = Math.round(f.hr_before), b = Math.round(f.hr_during), d = b - a;
  if (!f.hr_during) return '';
  const both = f.hr_before != null;
  const txt = !both ? '' : Math.abs(d) <= 2 ? 'Etwa gleich. Das ist völlig in Ordnung.' : `${Math.abs(d)} ${d < 0 ? 'weniger' : 'mehr'}. ${Math.abs(d) < 6 ? 'Kleine Unterschiede sind normal.' : 'Das kommt vor.'}`;
  return `<div class="card br-pulse"><h2>Dein Puls</h2><div class="br-pp">${both ? `<div><small>vorher</small><b>${a}</b></div><i aria-hidden="true">→</i>` : ''}<div><small>während</small><b>${b}</b></div>${txt ? `<p>${txt}</p>` : ''}</div></div>`;
}
const row = (name, value, text) => `<div class="br-row"><p><b>${name}</b><b>${value}</b></p><p>${text}</p></div>`;

/**
 * a = Auswertung mit a.paced { follow, verdict }, past = frühere Puls-Hübe; info, warn, notes (fertiger Text, hier maskiert);
 * middle = weitere Karte vor „Dein Puls“, details, share = fertiges HTML
 */
export function breathResultHtml({ a, info, past, warn = [], notes = [], middle = '', details, share }) {
  const { follow: f, verdict: v } = a.paced, h = a.hub, r = a.row, L = h.inhale_s + h.exhale_s;
  const w = verdictWords(f, v, { minutes: f.cycles.length * L / 60, sigh: r.atemuebung === SIGH }), bad = v.kind === 'bad', dots = !bad && v.kind !== 'weak';
  const fold = (title, body, id = '') => `<details class="fold"${id && ` id="${id}"`}><summary><b>${title}</b></summary>${body}</details>`;
  const hub = !['bad', 'low', 'fast'].includes(v.kind) && h.during != null;
  return `<div class="br-head"><h1>Atemübung</h1><p>${info}</p></div>
  <div class="br-say${bad ? ' na' : ''}" id="br-say"><h2>${w.head}</h2><p>${w.text}</p>${dots ? dotsSvg(f.cycles, L) : ''}
    <div class="br-tip">${icon('flag')}<p><small>Nächstes Mal</small><b>${w.tip}</b></p></div></div>
  ${warn.map((m) => `<p class="warn">${esc(m)}</p>`).join('')}
  ${middle}${bad ? '' : pulseCard(f)}
  ${hub ? `<div class="card br-hub"><h2>So stark schwingt dein Puls mit</h2><div><p><b>${fmt(h.during)}</b><small>Schläge auf und ab<br>je Atemzug</small></p>${f.shape ? shapeSvg(f.shape, h.inhale_s, L) : ''}</div><p class="small muted">${usualText(past)}Mehr ist nicht automatisch besser.</p></div>` : ''}
  <div class="card br-more">${fold('Alle Werte, einfach erklärt', `
      ${Number.isFinite(r.atmung_min) ? row('Atemtempo', `${fmt(r.atmung_min, 1)} pro Minute`, `Aus dem EKG geschätzt, am ungenauesten bei langen Atemzügen. Vorgabe war ${num(60 / L)}.`) : ''}
      ${row('Puls', `${fmt(a.td.puls)} pro Minute`, 'Durchschnitt der ganzen Messung.')}
      ${h.during != null ? row('Puls-Hub', `${fmt(h.during, 1)} pro Minute`, 'So weit geht dein Puls je Atemzug auf und ab. Allein zeigt er nicht, ob du im Takt warst.') : ''}
      ${row('RMSSD', `${fmt(a.td.rmssd)} ms`, 'Unterschied von Herzschlag zu Herzschlag. Steigt beim langsamen Atmen von selbst und sagt hier nichts über Erholung. Nicht mit Ruhewerten vergleichen.')}
      ${Number.isFinite(r.kohaerenz) ? row('Kopplung', fmt(r.kohaerenz, 2), 'Wie gleichmäßig Puls und Atem zusammen schwingen. 1 ist das Höchste.') : ''}
      ${row('Extraschläge', String(r.extraschlaege), 'Einzelne kommen auch bei Gesunden häufig vor.')}
      ${notes.length ? `<h3>Hinweise zur Messung</h3><ul class="msgs">${notes.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>` : ''}`, 'br-values')}
    ${fold('Pulskurve und EKG', details)}
    ${fold('Teilen, sichern, löschen', share, 'br-share')}</div>`;
}
