// Zahlformate wie fmt()/signed() im Referenzskript (Komma, echtes Minuszeichen, „–“ für fehlende Werte).
export function fmt(x, n = 0, unit = '') {
  if (x === null || x === undefined || (typeof x === 'number' && !Number.isFinite(x))) return '–';
  return `${Number(x).toFixed(n)}${unit}`.replaceAll('.', ',').replaceAll('-', '−');
}
export function signed(v, n = 1) {
  if (!Number.isFinite(v)) return '–';
  if (Math.abs(Number(Math.abs(v).toFixed(n))) === 0) return fmt(0.0, n);
  return (v > 0 ? '+' : '−') + fmt(Math.abs(v), n);
}
/** Python f0(): f"{v:.0f}" (ohne deutsches Komma, mit Bindestrich), "–" für fehlende Werte */
export const f0 = (v) => (Number.isFinite(v) ? v.toFixed(0) : '–');
export function zword(z) {
  const a = Math.abs(z);
  if (a < 1) return 'im Mittelfeld';
  if (a < 2) return z > 0 ? 'etwas über dem Mittel' : 'etwas unter dem Mittel';
  return z > 0 ? 'deutlich über dem Mittel' : 'deutlich unter dem Mittel';
}
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function fmtDur(s) { s = Math.round(s); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
