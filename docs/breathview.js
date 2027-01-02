// Auswahlseite der Atemübung: Übung, Tempo mit Atemkurve, Dauer, Gurt und Ton. Nur HTML und Geometrie, ohne Zustand.
// Keine style-Attribute wegen der strengen CSP.
import { BREATH, cycleS, inhaleExhale } from './breath.js';
import { icon } from './icons.js';
import { placeHtml } from './bellyview.js';

export const SIGH = 'seufzen';
/** Tempi beim langsamen Atmen: 4 bis 7 Atemzüge pro Minute in halben Schritten */
export const SLOW = { min: 4, max: 7, step: 0.5, start: 'p6' };
/** Minuten der Atemübung */
export const BREATH_MIN = [5, 10, 15, 20];
const WIN = 30, W = 334; // Atemkurve: Sekunden und Breite
const num = (v) => String(Math.round(v * 10) / 10).replace('.', ',');
export const clampPace = (v) => Math.min(SLOW.max, Math.max(SLOW.min, Math.round(v / SLOW.step) * SLOW.step));

/** Füllung der Lunge (0 bis 1) zum Zeitpunkt t; beim Seufzen kommt das Nachatmen oben drauf */
export function fillAt(key, t) {
  const P = BREATH[key].phases, top = P.some((p) => p.kind === 'top');
  let x = t % cycleS(key), from = 0;
  for (const p of P) {
    const to = p.kind === 'out' ? 0 : p.kind === 'in' && top ? 0.72 : 1;
    if (x <= p.s) return from + (to - from) * (1 - Math.cos(Math.PI * x / p.s)) / 2;
    x -= p.s; from = to;
  }
  return 0;
}
const height = (key) => (key === SIGH ? 128 : 66);
/** Punkt der Atemkurve zum Zeitpunkt t (s) */
export function wavePoint(key, t) { const h = height(key); return [t / WIN * W, h - 6 - fillAt(key, t) * (h - 14)]; }
/** Der Punkt läuft nur über ganze Atemzüge, damit er beim Neubeginn nicht mitten im Atemzug springt */
export const waveLoop = (key) => Math.floor(WIN / cycleS(key) + 1e-6) * cycleS(key);
function path(key, a, b) {
  const n = Math.max(1, Math.ceil((b - a) / 0.15)), out = [];
  for (let i = 0; i <= n; i++) out.push(wavePoint(key, a + (b - a) * i / n).map((v) => v.toFixed(1)).join(' '));
  return 'M' + out.join('L');
}
export const dotAt = (key, t) => `translate(${wavePoint(key, t).map((v) => v.toFixed(1)).join(' ')})`;

/** Teil der Tempo-Karte, der sich mit dem Regler ändert */
export function paceHtml(key) {
  const c = cycleS(key), { inhale } = inhaleExhale(key), h = height(key), line = path(key, 0, WIN);
  let rise = ''; for (let t = 0; t < WIN - 1e-6; t += c) rise += path(key, t, Math.min(WIN, t + inhale));
  const words = { in: 'ein', top: 'nachatmen', out: 'aus' };
  return `<svg class="bw" viewBox="0 0 ${W} ${h}" aria-hidden="true"><path class="bw-a" d="${line}L${W} ${h}L0 ${h}Z"/><path class="bw-l" d="${line}"/><path class="bw-r" d="${rise}"/><circle class="bw-d" id="bw-dot" r="9" transform="${dotAt(key, 0)}"/></svg>
    <div class="bw-k">${BREATH[key].phases.map((p) => `<span class="k-${p.kind}">${num(p.s)} s ${words[p.kind]}</span>`).join('')}</div>`;
}
export const paceNumber = (key) => num(60 / cycleS(key));

/** test: { text, label } für den Knopf zum Resonanztest; belly: Handy auf dem Bauch ja/nein, null = gibt es hier nicht */
export function breathSetupHtml({ key, slowKey, dur, strap, belly = null, test }) {
  const slow = key !== SIGH, pace = Number(slowKey.slice(1));
  const radio = (set, val, on, body, cls = '') => `<button type="button" role="radio" data-set="${set}" data-val="${val}" aria-checked="${on}"${cls && ` class="${cls}"`}>${body}</button>`;
  const seg = (ic, label, set, opts, cur) => `<div class="iseg">${icon(ic)}<div class="seg" role="radiogroup" aria-label="${label}">${opts.map(([v, l]) => radio(set, v, v === cur, l)).join('')}</div></div>`;
  return `<div class="btiles" role="radiogroup" aria-label="Übung">${radio('breathPace', slowKey, slow, `<span>${icon('flower-lotus')}</span>Langsam atmen`)}${radio('breathPace', SIGH, !slow, `<span>${icon('wind')}</span>Zyklisch seufzen`)}</div>
  <div class="bpace"><div class="bpace-h"><b id="bp-num">${paceNumber(key)}</b><span>Atemzüge<br>pro Minute</span>${slow ? `<button type="button" id="res-open" data-go="resonance" aria-label="${test.label}">${icon('target')}${test.text}</button>` : ''}</div>
    <div id="bp-wave">${paceHtml(key)}</div>
    ${slow ? `<div class="bpace-s"><button type="button" data-pace-step="-1" aria-label="Langsamer">${icon('feather')}</button><input type="range" id="bp-range" min="${SLOW.min}" max="${SLOW.max}" step="${SLOW.step}" value="${pace}" aria-label="Atemzüge pro Minute"><button type="button" data-pace-step="1" aria-label="Schneller">${icon('rabbit')}</button></div>` : ''}</div>
  ${seg('timer', 'Dauer', 'breathDur', BREATH_MIN.map((m) => [m, `${m} min`]), dur)}
  <div class="ctl bstrap">${seg('heartbeat', 'Gurt', 'breathStrap', [[true, 'Mit Gurt'], [false, 'Ohne Gurt']], strap)}<button type="button" id="setup-sound" class="sound" role="switch" aria-label="Ton"></button></div>${belly == null ? '' : seg('device-mobile', 'Handy', 'breathBelly', [[false, 'In der Hand'], [true, 'Auf dem Bauch']], belly) + (belly ? placeHtml() : '')}`;
}
