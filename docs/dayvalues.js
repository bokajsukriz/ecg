// Tageswerte (z. B. von der Garmin-Uhr) als Text einlesen und ins Tagebuch übernehmen.
// Eine Zeile je Tag: Datum und Wert, getrennt durch Leerzeichen, Tab, Semikolon oder Komma.
// Datum als 2026-12-20, 20.12.2026, 20.12.26, 20.12. oder „20. Dezember“ (ohne Jahr: das jüngste passende Datum bis heute).

/** Übernehmbare Tageswerte: Schlüssel im Tageseintrag, Bereich, Beschriftung */
export const DAY_FIELDS = {
  garmin_stress: { label: 'Stress (Garmin, Tagesdurchschnitt 0–100)', short: 'Stress', min: 0, max: 100, int: true },
  steps: { label: 'Schritte', short: 'Schritte', min: 0, max: 100000, int: true },
  garmin_night_hrv_ms: { label: 'Nacht-HRV (Garmin, ms)', short: 'Nacht-HRV', min: 5, max: 250, int: true },
};

const MONTHS = { jan: 1, januar: 1, jänner: 1, feb: 2, februar: 2, mär: 3, mrz: 3, märz: 3, maerz: 3, apr: 4, april: 4, mai: 5, jun: 6, juni: 6,
  jul: 7, juli: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, okt: 10, oktober: 10, nov: 11, november: 11, dez: 12, dezember: 12 };
const WEEKDAYS = /^(montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|mo|di|mi|do|fr|sa|so)\.?,?\s+/i;
const pad = (n) => String(n).padStart(2, '0');
const key = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const valid = (y, m, d) => { const t = new Date(y, m - 1, d); return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d; };
/** Jahr ergänzen: das jüngste Datum mit diesem Tag und Monat, das nicht nach heute liegt */
function withYear(m, d, today) {
  const ty = Number(today.slice(0, 4));
  for (const y of [ty, ty - 1]) if (valid(y, m, d) && key(y, m, d) <= today) return key(y, m, d);
  return null;
}

/** Datum am Zeilenanfang erkennen → { datum, rest } oder null */
function parseDate(s, today) {
  s = s.replace(WEEKDAYS, '');
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ]\S*)?[\s;,\t]+(.*)$/);
  if (m) { const [y, mo, d] = [+m[1], +m[2], +m[3]]; return valid(y, mo, d) ? { datum: key(y, mo, d), rest: m[4] } : null; }
  m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})?[\s;,\t]+(.*)$/);
  if (m) {
    const d = +m[1], mo = +m[2];
    if (!m[3]) { const k = withYear(mo, d, today); return k ? { datum: k, rest: m[4] } : null; }
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return valid(y, mo, d) ? { datum: key(y, mo, d), rest: m[4] } : null;
  }
  m = s.match(/^(\d{1,2})\.?\s+([a-zäöü]+)\.?(?:\s+(\d{4}))?[\s;,\t]+(.*)$/i);
  if (m && MONTHS[m[2].toLowerCase()]) {
    const d = +m[1], mo = MONTHS[m[2].toLowerCase()];
    if (!m[3]) { const k = withYear(mo, d, today); return k ? { datum: k, rest: m[4] } : null; }
    return valid(+m[3], mo, d) ? { datum: key(+m[3], mo, d), rest: m[4] } : null;
  }
  return null;
}

/**
 * Text → { items: [{ datum, v, line }], errors: [{ line, text, reason }] }.
 * Leere Zeilen, Kommentare (#) und eine Kopfzeile ohne Datum werden übersprungen. Doppelte Tage: die letzte Zeile gilt.
 */
export function parseDayValues(text, field, { today } = {}) {
  const F = DAY_FIELDS[field];
  if (!F) throw new Error('Unbekannter Wert: ' + field);
  today = today || key(new Date().getFullYear(), new Date().getMonth() + 1, new Date().getDate());
  const byDay = new Map(), errors = [];
  String(text || '').split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const p = parseDate(line, today);
    if (!p) { if (i === 0 && !/\d/.test(line)) return; errors.push({ line: i + 1, text: line, reason: 'Datum nicht erkannt' }); return; }
    if (p.datum > today) { errors.push({ line: i + 1, text: line, reason: 'Datum liegt in der Zukunft' }); return; }
    // Wert: erste Zahl im Rest; Tausenderpunkte (4.512) und Dezimalkomma erlaubt
    const num = p.rest.trim().match(/^(\d{1,3}(?:\.\d{3})+|\d+(?:[.,]\d+)?)/);
    if (!num) { errors.push({ line: i + 1, text: line, reason: 'Wert fehlt' }); return; }
    let v = /^\d{1,3}(\.\d{3})+$/.test(num[1]) ? Number(num[1].replace(/\./g, '')) : Number(num[1].replace(',', '.'));
    if (F.int) v = Math.round(v);
    if (!(v >= F.min && v <= F.max)) { errors.push({ line: i + 1, text: line, reason: `Wert außerhalb ${F.min}–${F.max}` }); return; }
    byDay.set(p.datum, { datum: p.datum, v, line: i + 1 });
  });
  return { items: [...byDay.values()].sort((a, b) => (a.datum < b.datum ? -1 : 1)), errors };
}

/**
 * Was passiert je Tag: neu (kein Tageseintrag), ergaenzen (Eintrag ohne diesen Wert), gleich, abweichend.
 * Abweichende Werte werden nur mit overwrite ersetzt; vorhandene Daten bleiben sonst unverändert.
 */
export function planDayImport(items, entriesByDate, field, { overwrite = false } = {}) {
  return items.map((it) => {
    const e = entriesByDate[it.datum], old = e && Number.isFinite(e[field]) ? e[field] : null;
    const status = !e ? 'neu' : old == null ? 'ergaenzen' : old === it.v ? 'gleich' : 'abweichend';
    return { ...it, old, status, write: status === 'neu' || status === 'ergaenzen' || (status === 'abweichend' && overwrite) };
  });
}
