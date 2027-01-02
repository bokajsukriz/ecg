// Anzeige der Garmin-Werte: Karte „Letzte Nacht“, Reiter „Garmin“ im Verlauf, Abschnitt unter „Mehr“. Werte ohne Urteil: Die Uhr schätzt vieles nur.
import { fmt, esc } from './analysis/format.js';
import { trendChart, baseRef } from './charts.js';
import { mean7 } from './history.js';
import { HIST_RANGES } from './views.js';
import { dayLimit } from './garmin.js';
import { EST_PATTERN } from './overviewview.js';
import { BASE_MIN, BASE_SPAN, isOut, place } from './overview.js';

export const hm = (s) => `${Math.floor(Math.round(s / 60) / 60)}:${String(Math.round(s / 60) % 60).padStart(2, '0')}`;
const dmy = (k) => `${k.slice(8)}.${k.slice(5, 7)}.${k.slice(0, 4)}`, clock = (ms) => new Date(ms).toISOString().slice(11, 16); // Garmins „Local“ ist Ortszeit als UTC
const tile = (k, v, u = '') => `<div class="tile"><div class="k">${esc(k)}</div><div class="v">${v}</div>${u ? `<div class="u">${esc(u)}</div>` : ''}</div>`;
const SIGN = ['<path d="M6 11L.5 1h11z"/>', '<circle cx="6" cy="6" r="5"/>', '<path d="M6 1l5.5 10H.5z"/>'];
/** Zwei Zustände: im Bereich oder außerhalb (out). calm: Seite, die immer normal ist */
function judge(x, base, opt, less, more) {
  const p = place(x, base, opt), calm = less ? -1 : more ? 1 : 0, out = isOut(p, calm);
  return { p, calm, out, state: p && (!p.side ? 'im Bereich' : !out ? less || more : p.side < 0 ? 'darunter' : 'darüber') };
}
/**
 * Kachel mit Balken: Wert, Lage zum üblichen Bereich (Korridor aus normalen Tagen) in Worten, Zeichen und Farbe. range: Bereich als Text, opt: für place().
 * go: Schlüssel der Unterseite, less, more: Text, wenn weniger (Bildschirmzeit) oder mehr (Schlaf) als üblich normal ist; dann bleibt auch die Farbe ruhig
 */
export function rangeTile({ k, v, u = '', x, base, range, opt, less, more, note = '', go = '' }) {
  const { p, calm, out, state } = judge(x, base, opt, less, more), n = base?.n ?? 0;
  const el = go ? 'button' : 'div'; // go: Unterseite zum Wert (detailview.js)
  return `<${el}${go ? ` type="button" data-go="value/${go}"` : ''} class="tile rt${p ? (out ? ' rt-out' : '') : ' rt-none'}"><div class="k">${esc(k)}</div><div class="v">${v}${u ? ` <span class="rt-u">${esc(u)}</span>` : ''}</div>${note ? `<div class="u">${esc(note)}</div>` : ''}
    ${p ? `<svg class="rt-bar" aria-hidden="true"><rect class="rt-all" y="4" width="100%" height="8" rx="4"/><rect class="rt-ok" x="${calm < 0 ? 0 : 33.3}%" y="4" width="${calm ? 66.7 : 33.4}%" height="8" rx="4"/><circle cx="${(50 + Math.max(-2.8, Math.min(2.8, p.z)) * 50 / 3).toFixed(1)}%" cy="8" r="6.5"/></svg>
    <div class="rt-st"><svg viewBox="0 0 12 12" aria-hidden="true">${SIGN[p.side + 1]}</svg>${state}</div><div class="u">üblich ${base.prelim ? 'etwa ' : ''}${esc(range)}</div>` : `<div class="u">Dein Bereich entsteht noch: ${n} von ${BASE_MIN} normalen Tagen</div>`}</${el}>`;
}
/** Zonen einer Skala von -3 bis 3 SD in Prozent, Seite wie in place(): üblich bis ± 1 SD, sonst außerhalb */
const ZONES = [[0, 33.3, -1], [33.3, 66.7, 0], [66.7, 100, 1]];
/**
 * Tacho im Streifen der Startseite, Angaben wie rangeTile. Der Punkt zeigt die Lage zum üblichen Bereich, in Worten steht sie im aria-label
 * und auf der Unterseite. go leer: kein Knopf (vergangene Tage). x null: ausgegraut ohne Wert.
 */
export function gaugeTile({ k, v, u = '', x, base, range, opt, less, more, go = '' }) {
  const { p, calm, out, state } = judge(x, base, opt, less, more);
  const at = (q, r = 28) => { const a = ((200 - 2.2 * q) * Math.PI) / 180; return [36 + r * Math.cos(a), 33 - r * Math.sin(a)].map((n) => n.toFixed(2)); };
  const arc = (a, b, cls) => `<path class="gz-z ${cls}" d="M${at(a)}A28 28 0 0 1 ${at(b)}"/>`;
  const none = x == null, words = none ? 'keine Werte' : p ? `${state}, üblich ${base.prelim ? 'etwa ' : ''}${range}` : `dein Bereich entsteht noch, ${base?.n ?? 0} von ${BASE_MIN} normalen Tagen`;
  const el = go ? 'button' : 'div', dot = p && at(50 + Math.max(-3, Math.min(3, p.z)) * 50 / 3);
  return `<${el}${go ? ` type="button" data-go="value/${go}"` : ' role="img"'} class="gz${none ? ' gz-none' : out ? ' gz-out' : ''}" aria-label="${esc(`${k} ${v}${u ? ` ${u}` : ''}, ${words}`)}"><span>${esc(k)}</span><svg viewBox="0 0 72 48" aria-hidden="true">
    ${p ? ZONES.map(([a, b, z]) => arc(a + (a ? 1 : 0), b - (b < 100 ? 1 : 0), isOut({ side: z }, calm) ? 'z-out' : 'z-ok')).join('') : arc(0, 100, 'z-')}${dot ? `<circle class="gz-p" cx="${dot[0]}" cy="${dot[1]}" r="6.5"/>` : ''}
    <text class="gz-v" x="36" y="36" text-anchor="middle">${v}</text>${u ? `<text class="gz-u" x="36" y="46" text-anchor="middle">${esc(u)}</text>` : ''}</svg></${el}>`;
}
/** Woraus der übliche Bereich entsteht */
export const RANGE_NOTE = 'Üblich: deine normalen Tage der letzten 90 Tage, ohne Einbruch, die 3 Tage danach, Dip und „tired &amp; wired“.';

/** Schlaf ist nach oben offen: Mehr als üblich ist nie auffällig */
export const SLEEP_MORE = 'mehr als üblich';
/** Tacho der HRV aus der eigenen Morgenmessung mit dem Gurt (RMSSD). days: overviewDays, der letzte Tag ist heute. Ohne Messung an diesem Tag ausgegraut, ohne eine in den letzten 90 Tagen leer */
export function morningGauge(days, day, base, link = true) {
  if (!days.slice(-BASE_SPAN).some((d) => d.rmssd !== null)) return '';
  const x = days.find((d) => d.date === day)?.rmssd ?? null;
  return gaugeTile({ k: 'Morgen-HRV', v: x === null ? '–' : fmt(x), u: x === null ? '' : 'ms', x, base, range: `${fmt(base?.lo)}–${fmt(base?.hi)}`, opt: { min: 2 }, go: link ? 'rmssd' : '' });
}
export const hasNight = (d) => !!d && (d.sleep_s != null || d.hrv != null || d.sleep_hr != null);
/** Tachos der Nacht für die Startseite, ohne Schlafdauer und Body Battery: Die stehen unter „Verlauf → Garmin“ (base: Baseline und Korridor je Wert); ohne Nachtwerte für den Tag nur morning. link: Unterseiten öffnen, morning: Tacho der eigenen Morgenmessung, steht neben der Nacht-HRV */
export function nightGauges(d, base = {}, link = true, morning = '') {
  if (!hasNight(d)) return morning;
  const go = (key) => (link ? key : ''), always = ['sleep_hr', 'rhr']; // beide Pulswerte stehen immer da, ohne Wert ausgegraut
  const num = (k, key, u) => (d[key] == null && !always.includes(key) ? '' : gaugeTile({ k, v: d[key] == null ? '–' : fmt(d[key]), u: d[key] == null ? '' : u, x: d[key], base: base[key], range: `${fmt(base[key]?.lo)}–${fmt(base[key]?.hi)}`, opt: { min: 2 }, go: go(key === 'hrv' ? 'night' : key) }));
  return [num('Nacht-HRV', 'hrv', 'ms'), morning, num('Nachtpuls', 'sleep_hr', '/min'), num('Ruhepuls', 'rhr', '/min'), num('Schlafwert', 'sleep_score', '')].join('');
}
/** Streifen auf der Startseite: night und screen sind Tachos oder leer. Ohne Überschrift, die Tachos sind beschriftet. short: Zahl der normalen Tage, solange der Bereich noch entsteht */
export function stripHtml(night, screen, { short = null } = {}) {
  if (!night && !screen) return '';
  return `<div class="gzs" role="group" aria-label="${[night && 'Nacht', screen && 'Bildschirm'].filter(Boolean).join(' und ')}">${night}${screen}</div>${short === null ? '' : `<p class="small muted">Dein üblicher Bereich entsteht noch: ${short} von ${BASE_MIN} normalen Tagen.</p>`}`;
}

const TYPES = { walking: 'Gehen', running: 'Laufen', cycling: 'Radfahren', indoor_cycling: 'Radfahren drinnen', hiking: 'Wandern', strength_training: 'Krafttraining', yoga: 'Yoga', breathwork: 'Atemübung', lap_swimming: 'Schwimmen', open_water_swimming: 'Schwimmen', treadmill_running: 'Laufband', indoor_walking: 'Gehen drinnen', casual_walking: 'Gehen', speed_walking: 'Gehen', cardio_training: 'Cardio', pilates: 'Pilates', elliptical: 'Crosstrainer' };
export const typeName = (t) => TYPES[t] || (t ? t.replace(/_/g, ' ') : 'Aktivität');
const CHARTS = [
  ['sleep_h', 'Schlaf', 'Stunden', { decimals: 1, minSpan: 2 }], ['sleep_score', 'Schlafwert', '0–100', { minSpan: 20 }], ['hrv', 'Nacht-HRV', 'ms', { minSpan: 10, log: true }],
  ['sleep_hr', 'Nachtpuls', '/min im Schlaf', { minSpan: 8 }], ['rhr', 'Ruhepuls', '/min', { minSpan: 8 }], ['bb_max', 'Body Battery', 'Höchstwert des Tages', { minSpan: 20 }], ['stress', 'Stress', 'Tagesdurchschnitt 0–100', { minSpan: 10 }],
  ['steps', 'Schritte', 'pro Tag', { minSpan: 2000 }], ['resp', 'Atmung', '/min', { decimals: 1, minSpan: 3 }], ['spo2', 'Sauerstoff', '% im Mittel', { minSpan: 4 }],
  ['vo2max', 'VO₂max', 'Schätzung der Uhr', { decimals: 1, minSpan: 4 }], ['weight_kg', 'Gewicht', 'kg', { decimals: 1, minSpan: 3 }],
];
const FROM_DIARY = { hrv: 'night', stress: 'stress', steps: 'steps' };
export const STATES = { crash: 'Einbruch', dip: 'Dip', wired: 'Tired & wired' };
/** Fehlt ein Wert in den abgerufenen Garmin-Daten, gilt der aus dem Tagebuch (früher von Hand eingetragen oder importiert). diary: Tage aus overviewDays; r.own nennt solche Werte */
export function withDiary(days, diary) {
  const by = new Map(days.map((d) => [d.date, { ...d }]));
  for (const d of diary) for (const [k, from] of Object.entries(FROM_DIARY)) {
    if (d[from] == null || by.get(d.date)?.[k] != null) continue;
    const r = by.get(d.date) || { date: d.date }; r[k] = d[from]; (r.own ??= []).push(k); by.set(d.date, r);
  }
  return [...by.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}
/** Tage mit Dip, Einbruch, „tired & wired“ ab t0 für trendChart */
export const stateMarks = (diary, t0) => diary.filter((d) => STATES[d.state]).map((d) => ({ date: d.date, time: new Date(d.date + 'T12:00:00').getTime(), state: d.state, est: !!d.est?.has('einbruch') })).filter((k) => k.time >= t0);
/** Legende dazu, samt Muster für Geschätztes */
export const marksKey = (marks) => (marks.length ? `<div class="ov-key">${Object.entries(STATES).filter(([s]) => marks.some((k) => k.state === s)).map(([s, l]) => `<span><i class="${s}"></i>${esc(l)}</span>`).join('')}${marks.some((k) => k.est) ? '<span><i class="est"></i>nachgetragen, geschätzt</span>' : ''}</div><svg width="0" height="0" class="tc-defs" aria-hidden="true">${EST_PATTERN}</svg>` : '');
/** Reiter „Garmin“ im Verlauf; diary: Tage aus overviewDays (Dip, Einbruch, „tired & wired“ und Uhrwerte aus dem Tagebuch) */
export function garminHistoryHtml(watch, { range = '91', width = 360, today, base = {}, diary = [] } = {}) {
  const days = watch.length ? withDiary(watch, diary) : [];
  const filter = `<div class="card filter"><div class="seg" role="radiogroup" aria-label="Zeitraum">${HIST_RANGES.map(([v, l]) => `<button type="button" role="radio" data-hrange="${v}" aria-checked="${range === v}">${l}</button>`).join('')}</div></div>`;
  if (!days.length) return { filter: '', body: '<div class="card"><p class="muted">Noch keine Garmin-Daten. Unter „Mehr → Garmin“ verbinden und abrufen.</p></div>' };
  const at = (k) => new Date(k + 'T12:00:00').getTime(), t1 = at(today) + 43200000, t0 = range ? t1 - Number(range) * 86400000 : at(days[0].date) - 43200000;
  const rows = days.map((d) => ({ ...d, datum: d.date, time: at(d.date), sleep_h: d.sleep_s != null ? d.sleep_s / 3600 : null }));
  const marks = stateMarks(diary, t0);
  const note = new Map(marks.map((k) => [k.date, `, ${STATES[k.state]}${k.est ? ' (geschätzt)' : ''}`]));
  // Der laufende Tag ist bei Stress und Schritten noch nicht zu Ende
  const has = (k) => rows.filter((r) => Number.isFinite(r[k]) && !(r.date === today && (k === 'stress' || k === 'steps')));
  const charts = CHARTS.map(([k, title, unit, o]) => {
    const all = has(k), points = all.filter((r) => r.time >= t0).map((r) => ({ time: r.time, v: r[k], title: `${dmy(r.date)}: ${k === 'sleep_h' ? hm(r.sleep_s) : fmt(r[k], o.decimals || 0)}${r.own?.includes(k) ? ' (Tagebuch)' : ''}${note.get(r.date) || ''}` }));
    return points.length ? trendChart({ title, unit, points, mean7: k === 'vo2max' || k === 'weight_kg' ? [] : mean7(all, k, { log: !!o.log }), t0, t1, w: width, marks, ...baseRef(base[k], o.decimals), ...o }) : '';
  }).join('');
  const key = marksKey(marks);
  const acts = rows.filter((r) => r.time >= t0).flatMap((r) => (r.activities || []).map((a) => ({ ...a, date: r.date }))).reverse();
  return { filter, body: `<div class="card charts2"><h2>Garmin-Uhr</h2><div class="tc-legend" aria-hidden="true"><span><i class="k-dot"></i>Tageswert</span><span><i class="k-mean"></i>7-Tage-Mittel</span></div>${key}${charts || '<p class="muted">In diesem Zeitraum keine Werte.</p>'}
    <p class="small muted">Schätzungen der Uhr am Handgelenk. Sie gehen nicht in deinen üblichen Bereich aus den Gurt-Messungen ein. Fehlen Nacht-HRV, Stress oder Schritte in den Garmin-Daten, stehen hier die Werte aus deinem Tagebuch.</p></div>${acts.length ? `<div class="card"><h2>Aktivitäten</h2><div class="scroll"><table><tr><th>Datum</th><th>Art</th><th>Dauer</th><th>km</th><th>Ø Puls</th><th>max. Puls</th></tr>
    ${acts.slice(0, 60).map((a) => `<tr><td>${dmy(a.date)} ${esc(a.time)}</td><td>${esc(typeName(a.type))}</td><td class=n>${a.duration_s != null ? hm(a.duration_s) : '–'}</td><td class=n>${a.distance_m ? fmt(a.distance_m / 1000, 1) : ''}</td><td class=n>${fmt(a.hr)}</td><td class=n>${fmt(a.hr_max)}</td></tr>`).join('')}</table></div></div>` : ''}` };
}

const when = (ms) => new Date(ms).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
/** Abschnitt unter „Mehr“ */
export function garminMoreHtml({ key, since }, info, days, busy) {
  if (!key) return `<p class="small">Holt Schlaf, Nacht-HRV, Nachtpuls, Ruhepuls, Body Battery, Stress, Schritte, Aktivitäten und mehr von Garmin Connect auf dieses Handy.</p>
    <p class="small">Du brauchst einen persönlichen Schlüssel aus Garmin Connect. Er wird verschlüsselt auf dem Handy gespeichert und nur an Garmin geschickt.${days ? ` ${days} schon geladene Tage bleiben ohne Verbindung erhalten.` : ''}</p>
    <div class="btns"><button type="button" data-garmin="key">Mit Garmin verbinden</button>${days ? '<button type="button" class="secondary" data-garmin="wipe">Garmin-Daten löschen</button>' : ''}</div><p id="garmin-status" class="small" role="status"></p>`;
  const last = info.last && !info.last.ok ? `<p class="small warn">Letzter Versuch ${when(info.tried)}: ${esc(info.last.text)}</p>` : '';
  return `<p class="small">Verbunden${since ? ` seit ${new Date(since).toLocaleDateString('de-DE')}` : ''}. ${info.at ? `Zuletzt abgerufen: ${when(info.at)}.` : 'Noch nicht vollständig abgerufen.'} ${days} Tage gespeichert.${!busy && info.last?.later ? ' Ältere Tage folgen in den nächsten Tagen von selbst, weil Garmin nur eine begrenzte Zahl von Abfragen am Tag erlaubt.' : ''}</p>${busy ? '' : last}
    ${info.cap ? `<p class="small">Garmin hat am ${new Date(info.cap.day + 'T12:00:00').toLocaleDateString('de-DE')} nach ${info.cap.n} Abfragen gesperrt. Die App hört jetzt bei ${dayLimit(info)} am Tag auf. <button type="button" class="link" data-garmin="unlimit">Vergessen</button></p>` : ''}
    <p id="garmin-status" class="small" role="status"></p>
    <div class="btns"><button type="button" data-garmin="sync">${busy ? 'Anhalten' : 'Jetzt abrufen'}</button><button type="button" class="secondary" data-garmin="key">Neuen Schlüssel eingeben</button></div>
    <p class="small">${info.auto === false ? 'Der Puls wird nur bei geöffneter App geholt.' : 'Der Puls des Tages kommt im Hintergrund, tagsüber etwa alle 30 Minuten, von 23 bis 9 Uhr alle 2 bis 3 Stunden. Liegt das Handy lange unbenutzt, verschiebt Android das.'} <button type="button" class="link" data-garmin="auto">${info.auto === false ? 'Im Hintergrund holen' : 'Ausschalten'}</button></p>
    <div class="btns"><button type="button" class="secondary" data-garmin="forget">Verbindung trennen</button><button type="button" class="secondary" data-garmin="wipe">Garmin-Daten löschen</button></div>
    <details><summary>Test: Verläufe über den Tag</summary><p class="small">Prüft, ob Garmin Stress und Puls minutengenau herausgibt. Der Bericht enthält nur Anzahl und Abstand der Punkte, keine Messwerte.</p>
      <div class="btns"><button type="button" class="secondary" data-garmin="probe">Test starten</button></div><pre id="garmin-probe" class="small"></pre></details>
    <p class="small muted">Beim Öffnen holt die App neue Werte von selbst, höchstens alle 5 Stunden, den Puls des Tages alle 15 Minuten, solange sie offen ist. Schritte, Stress und Nacht-HRV kommen ins Tagebuch; was du dort selbst eingetragen hast, bleibt. Ort und Kontodaten werden schon beim Abruf entfernt. Alle geladenen Werte sind im Vollbackup, der Schlüssel nicht: Auf einem neuen Handy gibst du ihn neu ein.</p>`;
}
