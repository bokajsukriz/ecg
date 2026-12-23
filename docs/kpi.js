// Ergebnis-Kacheln (Ruhe, Morgen, Stehtest): Wert, eigener Ø mit üblicher Schwankung und Verlauf der letzten Messungen.
// Bewusst ohne Pfeile und ohne „günstig“/„ungünstig“-Farben: bei einzelnen Messungen wären sie überwiegend Zufall.
// Ausnahme auf Wunsch: Der Stressindex zeigt seine festen Zonen (SI_ZONES) als Hintergrund der Verlaufslinie.
// Reines Markup ohne Inline-Styles (CSP style-src 'self'); Farben über Klassen in style.css bzw. im Bericht-CSS.
import { fmt, signed, esc } from './analysis/format.js';
import { recentValues } from './history.js';
import { POTS_HINT } from './analysis/auswertung.js';

const mean = (v, log) => (log ? Math.exp(v.reduce((s, x) => s + Math.log(x), 0) / v.length) : v.reduce((s, x) => s + x, 0) / v.length);
const sdOf = (v) => {
  if (v.length < 2) return 0;
  const mu = v.reduce((s, x) => s + x, 0) / v.length;
  return Math.sqrt(v.reduce((s, x) => s + (x - mu) ** 2, 0) / (v.length - 1));
};
/** Feste Zonen beim Stressindex: klassischer Ruhebereich nach Baevsky 80–150 (grün), darunter grau, darüber orange */
export const SI_ZONES = [{ from: -Infinity, to: 80, cls: 'z-lo' }, { from: 80, to: 150, cls: 'z-ok' }, { from: 150, to: Infinity, cls: 'z-hi' }];
const SI_TILE = { label: 'Stressindex (Baevsky)', zones: SI_ZONES, ext: [50, 220] };
/** Pulsanstieg im Stehen: nur der Bereich ab der Schwelle ist markiert; darunter keine Entwarnung in Grün */
export const riseZones = (limit = POTS_HINT) => [{ from: limit, to: Infinity, cls: 'z-hi' }];

/** 97,5-%-Punkte der t-Verteilung für n − 1 Freiheitsgrade, Index = n (n = 5 … 14) */
const T975 = [, , , , , 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.160];
export const MIN_PRIOR = 5;
/**
 * Übliche Schwankung: Bereich, in dem die nächste einzelne Messung mit etwa 95 % liegt, wenn sich nichts geändert hat
 * (Prognosebereich aus Mittel, SD und n). Unter 5 früheren Werten null. → [lo, hi]
 */
export function usualRange(prior, { log = false } = {}) {
  const p = prior.filter((x) => Number.isFinite(x) && (!log || x > 0)).map((x) => (log ? Math.log(x) : x)), n = p.length;
  if (n < MIN_PRIOR) return null;
  const m = mean(p), w = (T975[n] ?? 2.1) * sdOf(p) * Math.sqrt(1 + 1 / n);
  return log ? [Math.exp(m - w), Math.exp(m + w)] : [m - w, m + w];
}
/**
 * Vergleich mit den früheren Werten, ohne Wertung: Eine einzelne Messung sagt nicht, ob es besser oder schlechter geht
 * (doku/AUDIT_MEDIZIN.md, H4). word: „im Rahmen“ | „höher“ | „niedriger“, null unter 5 früheren Werten.
 * dec: Anzeige-Genauigkeit; ein Unterschied, der gerundet verschwindet, zählt nicht.
 * → { mean, delta, range, word } oder null ohne frühere Werte.
 */
export function compare(prior, v, { log = false, dec = 0 } = {}) {
  const p = prior.filter((x) => Number.isFinite(x) && (!log || x > 0));
  if (!p.length || !Number.isFinite(v)) return null;
  const range = usualRange(p, { log }), r = (x) => Number(x.toFixed(dec)), m = mean(p, log);
  return { mean: m, delta: v - m, range, word: !range ? null : r(v) > r(range[1]) ? 'höher' : r(v) < r(range[0]) ? 'niedriger' : 'im Rahmen' };
}

/** Verlaufslinie als SVG: frühere Werte und heute (Punkt rechts), Band oder Zonen, Ø gestrichelt */
export function sparkline({ prior, v, m, band = null, zones = null, ext = null, h = 44, w: W = 160, label = '' }) {
  const xs = [...prior, v].filter(Number.isFinite);
  if (xs.length < 2) return '';
  const lims = [...xs, ...(band || []), ...(ext || []), ...(Number.isFinite(m) ? [m] : [])];
  let lo = Math.min(...lims), hi = Math.max(...lims);
  if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
  const pad = ext ? 0 : (hi - lo) * 0.08; lo -= pad; hi += pad;
  const y = (x) => 3 + (1 - (Math.min(hi, Math.max(lo, x)) - lo) / (hi - lo)) * (h - 6);
  const X = (i) => 4 + i * (W - 12) / (xs.length - 1);
  const rect = (a, b, cls) => { const t = y(Math.min(b, hi)), bt = y(Math.max(a, lo)); return bt - t > 0.2 ? `<rect class="${cls}" x="0" y="${t.toFixed(1)}" width="${W}" height="${(bt - t).toFixed(1)}"/>` : ''; };
  let s = zones ? zones.map((z) => rect(z.from, z.to, `kpi-zone ${z.cls}`)).join('') : band ? rect(band[0], band[1], 'kpi-band') : '';
  if (Number.isFinite(m)) s += `<line class="kpi-mean" x1="0" x2="${W}" y1="${y(m).toFixed(1)}" y2="${y(m).toFixed(1)}"/>`;
  s += `<path class="kpi-line" d="${xs.map((x, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${y(x).toFixed(1)}`).join('')}"/>`;
  s += `<circle class="kpi-dot" cx="${X(xs.length - 1).toFixed(1)}" cy="${y(v).toFixed(1)}" r="4"/>`;
  return `<svg class="kpi-spark" viewBox="0 0 ${W} ${h}" role="img" aria-label="${esc(label)}">${s}</svg>`;
}

/**
 * Eine Kachel. spec: { label, v, text (angezeigter Wert), unit, dec (Nachkommastellen von Ø und Bereich), prior, zones, ext, log, big }
 * live: statt „im Rahmen/höher/niedriger“ nur die Differenz zum Ø der letzten Minuten
 */
export function kpiTile(spec) {
  const { label, v, text, unit = '', dec = 0, prior = [], zones = null, ext = null, log = false, big = false, wide = false, signedMean = false,
    live = false, vid = null, cls = '', chipTitle = 'gegenüber deiner üblichen Schwankung', meanLabel = 'Ø', foot = null, empty = 'noch kein Vergleich', what = 'Messungen', now = 'heute' } = spec;
  const c = compare(prior, v, { log, dec });
  const fm = (x) => (signedMean ? signed(x, dec) : fmt(x, dec));
  const word = live ? c && signed(c.delta, dec) : c?.word;
  const chip = word ? `<span class="kpi-d" title="${esc(chipTitle)}">${word}</span>` : '';
  const spark = c ? sparkline({ prior, v, m: c.mean, band: live ? null : c.range, zones, ext, h: big ? 52 : 36, w: wide ? 340 : 160,
    label: `${label}: Verlauf der letzten ${prior.length + 1} ${what}, ${now} ${text}, ${meanLabel} ${fm(c.mean)}` }) : '';
  const m = foot ?? (c ? `${meanLabel} ${fm(c.mean)}${live ? '' : c.range ? ` · Schwankung ${fm(c.range[0])} bis ${fm(c.range[1])}` : ` · erst ${prior.length} von ${MIN_PRIOR} Werten`}` : `<span class="muted">${esc(empty)}</span>`);
  return `<div class="kpi${big ? ' big' : ''}${cls ? ' ' + cls : ''}"><div class="kpi-h"><span class="kpi-k">${esc(label)}</span>${chip}</div>
    <div class="kpi-v"><b${vid ? ` id="${vid}"` : ''}>${text}</b>${unit ? ` <span>${esc(unit)}</span>` : ''}</div>${spark}
    <div class="kpi-m">${m}</div></div>`;
}

/**
 * Live-Kacheln im Stil der Ergebnisseite: Wert, Differenz zum Ø der letzten 5 min (ohne Wertung), Verlaufslinie der letzten 5 min.
 * D: LiveDash, kpis: welche Kacheln (hr, rmssd, alpha, si), p: Präfix der Kennungen, lastHr: Puls vor der ersten Auswertung.
 */
export function liveKpis(D, kpis, { p = 'lv-', thr = 0.75, lastHr = null, first = {} } = {}) {
  const WIN = 300, i0 = (x) => fmt(x, 0), f2 = (x) => fmt(x, 2);
  const series = (k) => (D ? D.s[k].filter(([t, x]) => x != null && t > D.T - WIN).map(([, x]) => x) : []);
  const wait = (k) => `sammelt … noch ${Math.max(0, Math.ceil((first[k] ?? 0) - (D ? D.T : 0)))} s`;
  const live = { live: true, chipTitle: 'gegenüber dem Ø der letzten 5 min', meanLabel: 'Ø 5 min', what: 'Werte (5 min)', now: 'jetzt' };
  // Mindestspanne der Verlaufslinie um den Ø, damit kleine Schwankungen nicht wie große aussehen
  const span = (s, f) => { if (s.length < 2) return null; const m = s.reduce((a, b) => a + b, 0) / s.length; return f(m); };
  const tile = (k, spec) => {
    const s = series(k), v = s.at(-1);
    return kpiTile({ ...live, ...spec, ext: spec.ext ?? (spec.span ? span(s, spec.span) : null), vid: p + spec.id, v, prior: s.slice(0, -1), text: Number.isFinite(v) ? spec.f(v) : (spec.fallback ?? '–'),
      empty: Number.isFinite(v) ? 'noch kein Vergleich' : spec.waitText ?? wait(k) });
  };
  const out = [];
  if (kpis.includes('hr')) {
    const hm = D?.range('hr', WIN);
    out.push(tile('hr', { id: 'hr', label: 'Puls', unit: '/min', f: i0, big: true, span: (m) => [m - 5, m + 5], fallback: lastHr ?? '–', waitText: 'sammelt …',
      foot: hm && series('hr').length > 1 ? `Ø 5 min ${i0(D.avg('hr', WIN))} · ${i0(hm.min)}–${i0(hm.max)}` : null }));
  }
  if (kpis.includes('rmssd')) out.push(tile('rmssd', { id: 'rm', label: 'RMSSD', unit: 'ms', f: i0, log: true, big: true, span: (m) => [m * 0.8, m * 1.2] }));
  if (kpis.includes('alpha')) {
    const al = D?.s.alpha.at(-1), ok = al && al[1] != null;
    out.push(tile('alpha', { id: 'al', label: 'DFA α1', f: f2, dec: 2, big: true,
      cls: [kpis.includes('si') ? '' : 'span2', ok && al[1] < thr ? 'below' : ''].filter(Boolean).join(' '), waitText: al && al[1] == null ? 'ungültig (Störungen)' : undefined,
      foot: ok ? `${al[1] < thr ? 'unter' : 'über'} der Schwelle ${f2(thr)}` : null }));
  }
  if (kpis.includes('si')) {
    const unsure = D?.isUnsure('si');
    out.push(tile('si', { ...SI_TILE, label: 'Baevsky', id: 'si', f: i0, big: true, cls: unsure ? 'unsure' : '', foot: unsure && series('si').length ? 'unsicher (Störungen)' : null }));
  }
  return out.join('');
}

/** Erster vorhandener Anstieg im Stehtest (10, 5, 3, 1 min) → [Minuten, Wert] oder null */
export function standRise(stand) {
  if (!stand) return null;
  return [10, 5, 3, 1].map((m) => [m, stand[`anstieg_${m}min`]]).find(([, x]) => Number.isFinite(x)) || null;
}

/**
 * Kacheln einer Ruhe-/Morgenmessung. main: Puls, RMSSD und Stressindex mit Farbzonen; more: übrige Kennzahlen für die eingeklappten „Weiteren Werte“
 * (Stressindex und PNS-Index sind größtenteils dieselbe Information wie Puls und RMSSD, siehe MORE_NOTE);
 * stand: Kachel „Anstieg im Stehtest“ (oder '').
 */
export function restKpis({ a, rows, cur }) {
  const td = a.td, r = a.row;
  // unregelmäßige Herzschlagfolge: kein Vergleich, weil die HRV nicht deutbar ist (analysis/rhythm.js)
  const irr = !!a.rhythm?.irregular, prior = (key) => (irr ? [] : recentValues(rows, cur, key)), no = irr ? { empty: 'nicht deutbar: Folge unregelmäßig' } : {};
  const main = [
    kpiTile({ label: 'Puls', v: td.puls, text: fmt(td.puls), unit: '/min', prior: prior('puls'), big: true, ...(irr ? { empty: 'kein Vergleich' } : {}) }),
    kpiTile({ label: 'RMSSD', v: td.rmssd, text: fmt(td.rmssd), unit: 'ms', prior: prior('rmssd'), log: true, big: true, ...no }),
    kpiTile({ ...SI_TILE, v: a.bv.si, text: fmt(a.bv.si), prior: prior('stressindex'), big: true, wide: true, cls: 'span2', ...no }),
  ];
  const more = [
    kpiTile({ label: 'Atmung', v: r.atmung_min, text: fmt(r.atmung_min, 1), unit: '/min', prior: prior('atmung_min'), dec: 1 }),
    kpiTile({ label: 'DFA α1', v: a.dfa, text: fmt(a.dfa, 2), prior: prior('dfa_a1'), dec: 2, ...no }),
    kpiTile({ label: 'PNS-Index', v: a.pns, text: signed(a.pns, 1), prior: prior('pns_index'), dec: 1, signedMean: true, ...no }),
  ];
  const rise = standRise(a.stand);
  const stand = rise ? kpiTile({ label: 'Anstieg im Stehtest', v: rise[1], text: signed(rise[1], 0), unit: `/min nach ${rise[0]} min Stehen`,
    prior: prior(`anstieg_${rise[0]}min`), zones: riseZones(a.lean?.limit ?? POTS_HINT), ext: [0, 40], signedMean: true, wide: true }) : '';
  return { main, more, stand };
}
export const USUAL_NOTE = '„Schwankung“: Darin liegen etwa 19 von 20 einzelnen Messungen, wenn sich nichts geändert hat (ab 5 früheren Werten). „Höher“ und „niedriger“ sind keine Wertung: Ob es bergauf geht, zeigt nur der Verlauf über Wochen.';
export const SI_NOTE = 'Farben beim Stressindex: grün = klassischer Ruhebereich nach Baevsky (80–150), orange = darüber, grau = darunter. Ein grober Anhalt, keine Diagnose: Feste Normwerte für moderne Messungen gibt es nicht.';
export const MORE_NOTE = 'Stressindex und PNS-Index werden fast nur aus Puls und Herzschlag-Schwankung berechnet. Zeigen sie in dieselbe Richtung wie Puls und RMSSD, ist das keine zusätzliche Bestätigung.';

/** CSS der Kacheln für den eigenständigen Bericht (die App nutzt style.css) */
export const KPI_CSS = `.kpis{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:12px 0}.kpis.one{grid-template-columns:1fr}
.kpi{border:1px solid #e6e6e6;border-radius:14px;padding:10px 12px 8px;display:flex;flex-direction:column;gap:3px}
.kpi-h{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:2px 6px}.kpi-k{font-size:13px;color:#555;font-weight:600}
.kpi-d{padding:1px 8px;border-radius:999px;font-size:12px;font-weight:700;white-space:nowrap;font-variant-numeric:tabular-nums}
.kpi-d{background:#efefef;color:#444}
.kpi-v b{font-size:24px;font-variant-numeric:tabular-nums}.kpi.big .kpi-v b{font-size:32px}.kpi-v span{font-size:12px;color:#666}
.kpi-m{font-size:11px;text-align:right;font-weight:600;font-variant-numeric:tabular-nums}.kpi-m .muted{color:#666;font-weight:400}
svg.kpi-spark{width:100%;height:auto;margin:2px 0;overflow:visible}.kpi-band{fill:#e7eff8}.kpi-zone.z-ok{fill:#dcebd9}.kpi-zone.z-hi{fill:#fbe3cc}.kpi-zone.z-lo{fill:#ececec}.kpi.span2{grid-column:1/-1}
.kpi-mean{stroke:#1b1b1b;stroke-width:1;stroke-dasharray:3 3}.kpi-line{fill:none;stroke:#8a948c;stroke-width:1.5}
.kpi-dot{stroke:#fff;stroke-width:2;fill:#3f4640}`;
