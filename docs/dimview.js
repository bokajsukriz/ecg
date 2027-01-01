// Abgedunkelte Atemübung: auf Schwarz nur eine gedämpfte Linie, mit Gurt der Pulsverlauf, ohne Gurt die Atemkurve.
// Der Punkt am Ende wird beim Einatmen größer und beim Ausatmen kleiner. Nur Anzeige, ohne Browser-Bezug; keine style-Attribute wegen der strengen CSP.
import { PC } from './pulsecurve.js';
import { fillAt } from './breathview.js';

export const DIM = { ahead: 4, wave: 24, r: 4, grow: 5 }; // Sekunden rechts vom Punkt, Sekunden der Atemkurve, kleinster Radius und Zuwachs (px)
const f = (v) => v.toFixed(1);

/** Weiche Linie: Kurven durch die Mitten zwischen den Punkten, Anfang und Ende genau */
export function softPath(P) {
  let d = `M${f(P[0][0])} ${f(P[0][1])}`;
  for (let i = 1; i < P.length - 1; i++) d += `Q${f(P[i][0])} ${f(P[i][1])} ${f((P[i][0] + P[i + 1][0]) / 2)} ${f((P[i][1] + P[i + 1][1]) / 2)}`;
  return P.length > 1 ? `${d}L${f(P.at(-1)[0])} ${f(P.at(-1)[1])}` : d;
}
/** Atemkurve wie ein Puls-Stück: [[[t, Füllung], …]], t = Sekunden seit Beginn des Takts */
export function waveRuns(key, t) {
  const from = Math.max(0, t - DIM.wave), n = Math.max(1, Math.ceil((t - from) / 0.25)), run = [];
  for (let i = 0; i <= n; i++) { const x = from + (t - from) * i / n; run.push([x, fillAt(key, x)]); }
  return [run];
}
/** runs und now in Sekunden, range = { lo, hi } oder null, fill = Füllung der Lunge (0 bis 1) oder null ohne Takt; w, h in px */
export function dimSvg({ runs, range, now, fill = null, past = PC.past, w, h }) {
  const svg = (s) => `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">${s}</svg>`;
  if (!range || !runs.length) return svg('');
  const pad = DIM.r + DIM.grow + 2, X = (t) => ((t - now + past) / (past + DIM.ahead)) * w;
  const Y = (v) => h - pad - ((Math.min(range.hi, Math.max(range.lo, v)) - range.lo) / (range.hi - range.lo)) * (h - 2 * pad);
  const [t, v] = runs.at(-1).at(-1);
  return svg(`<defs><linearGradient id="dim-g" gradientUnits="userSpaceOnUse" x1="0" x2="${w}" y1="0" y2="0"><stop class="dim-s" offset="0" stop-opacity="0"/><stop class="dim-s" offset=".45" stop-opacity="1"/></linearGradient></defs>`
    + `<path class="dim-l" stroke="url(#dim-g)" d="${runs.map((r) => softPath(r.map(([a, b]) => [X(a), Y(b)]))).join('')}"/>`
    + `<circle class="dim-d" cx="${f(X(t))}" cy="${f(Y(v))}" r="${f(DIM.r + DIM.grow * (fill ?? 0))}"/>`);
}
