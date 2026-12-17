// Zahlformate wie fmt()/signed() im Referenzskript (Komma, echtes Minuszeichen, „–“ für fehlende Werte).

/**
 * Wie Python f"{x:.{n}f}": toFixed rundet exakte Hälften (z. B. 2.5, 0.25) vom Betrag weg, Python zur geraden Ziffer.
 * Alle anderen Werte runden beide gleich (beide rechnen mit dem exakten Binärwert).
 */
export function toFixedPy(x, n = 0) {
  const r = x.toFixed(n), a = Math.abs(x);
  if (!(a < 1e15)) return r;
  const s = a.toFixed(n + 25), tail = s.slice(-25);
  if (!/^50*$/.test(tail)) return r;
  let d = s.slice(0, -25);
  if (d.endsWith('.')) d = d.slice(0, -1);
  if (Number(d[d.length - 1]) % 2 !== 0) return r;
  return (x < 0 ? '-' : '') + d;
}
export function fmt(x, n = 0, unit = '') {
  if (x === null || x === undefined || (typeof x === 'number' && !Number.isFinite(x))) return '–';
  return `${toFixedPy(Number(x), n)}${unit}`.replaceAll('.', ',').replaceAll('-', '−');
}
export function signed(v, n = 1) {
  if (!Number.isFinite(v)) return '–';
  if (Number(toFixedPy(Math.abs(v), n)) === 0) return fmt(0.0, n);
  return (v > 0 ? '+' : '−') + fmt(Math.abs(v), n);
}
/** Python f0(): f"{v:.0f}" (ohne deutsches Komma, mit Bindestrich), "–" für fehlende Werte */
export const f0 = (v) => (Number.isFinite(v) ? toFixedPy(v, 0) : '–');
export function zword(z) {
  const a = Math.abs(z);
  if (a < 1) return 'im Mittelfeld';
  if (a < 2) return z > 0 ? 'etwas über dem Mittel' : 'etwas unter dem Mittel';
  return z > 0 ? 'deutlich über dem Mittel' : 'deutlich unter dem Mittel';
}
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function fmtDur(s) { s = Math.round(s); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
