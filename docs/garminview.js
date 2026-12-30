// Anzeige der Garmin-Werte: Karte „Letzte Nacht“, Reiter „Garmin“ im Verlauf, Abschnitt unter „Mehr“. Werte ohne Urteil: Die Uhr schätzt vieles nur.
import { fmt, esc } from './analysis/format.js';
import { trendChart, baseRef } from './charts.js';
import { mean7 } from './history.js';
import { HIST_RANGES } from './views.js';
import { icon } from './icons.js';
import { EST_PATTERN } from './overviewview.js';

export const hm = (s) => `${Math.floor(Math.round(s / 60) / 60)}:${String(Math.round(s / 60) % 60).padStart(2, '0')}`;
const dmy = (k) => `${k.slice(8)}.${k.slice(5, 7)}.${k.slice(0, 4)}`, clock = (ms) => new Date(ms).toISOString().slice(11, 16); // Garmins „Local“ ist Ortszeit als UTC
const tile = (k, v, u = '') => `<div class="tile"><div class="k">${esc(k)}</div><div class="v">${v}</div>${u ? `<div class="u">${esc(u)}</div>` : ''}</div>`;
const withBase = (unit, b) => (b?.v == null ? unit : `${unit}, Baseline ${fmt(b.v)}`);

/** Karte auf der Startseite (base: Baseline je Wert); leer, solange es für heute keine Nachtwerte gibt */
export function nightHtml(d, base = {}) {
  if (!d || (d.sleep_s == null && d.hrv == null)) return '';
  const t = [
    d.sleep_s != null ? tile('Schlaf', hm(d.sleep_s), d.sleep_start && d.sleep_end ? `${clock(d.sleep_start)} bis ${clock(d.sleep_end)}` : 'Stunden') : '',
    d.hrv != null ? tile('Nacht-HRV', fmt(d.hrv), withBase('ms', base.hrv)) : '',
    d.sleep_hr != null ? tile('Nachtpuls', fmt(d.sleep_hr), withBase('/min', base.sleep_hr)) : '',
    d.rhr != null ? tile('Ruhepuls', fmt(d.rhr), withBase('/min', base.rhr)) : '',
    d.bb_max != null ? tile('Body Battery', fmt(d.bb_max), 'Höchstwert heute') : '',
    d.sleep_score != null ? tile('Schlafwert', fmt(d.sleep_score), 'von 100') : '',
    d.resp != null || d.sleep_resp != null ? tile('Atmung', fmt(d.sleep_resp ?? d.resp), '/min') : '',
  ];
  return `<h2 class="ih">${icon('moon-stars')}Letzte Nacht</h2><div class="tiles">${t.join('')}</div><p class="small muted">Von der Garmin-Uhr. <button type="button" class="link" data-garmin-tab>Verlauf ansehen</button></p>`;
}

const TYPES = { walking: 'Gehen', running: 'Laufen', cycling: 'Radfahren', indoor_cycling: 'Radfahren drinnen', hiking: 'Wandern', strength_training: 'Krafttraining', yoga: 'Yoga', breathwork: 'Atemübung', lap_swimming: 'Schwimmen', open_water_swimming: 'Schwimmen', treadmill_running: 'Laufband', indoor_walking: 'Gehen drinnen', casual_walking: 'Gehen', speed_walking: 'Gehen', cardio_training: 'Cardio', pilates: 'Pilates', elliptical: 'Crosstrainer' };
const typeName = (t) => TYPES[t] || (t ? t.replace(/_/g, ' ') : 'Aktivität');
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
    <p id="garmin-status" class="small" role="status"></p>
    <div class="btns"><button type="button" data-garmin="sync">${busy ? 'Anhalten' : 'Jetzt abrufen'}</button><button type="button" class="secondary" data-garmin="key">Neuen Schlüssel eingeben</button></div>
    <div class="btns"><button type="button" class="secondary" data-garmin="forget">Verbindung trennen</button><button type="button" class="secondary" data-garmin="wipe">Garmin-Daten löschen</button></div>
    <details><summary>Test: Verläufe über den Tag</summary><p class="small">Prüft, ob Garmin Stress und Puls minutengenau herausgibt. Der Bericht enthält nur Anzahl und Abstand der Punkte, keine Messwerte.</p>
      <div class="btns"><button type="button" class="secondary" data-garmin="probe">Test starten</button></div><pre id="garmin-probe" class="small"></pre></details>
    <p class="small muted">Beim Öffnen holt die App neue Werte von selbst, höchstens alle 5 Stunden. Schritte, Stress und Nacht-HRV kommen ins Tagebuch; was du dort selbst eingetragen hast, bleibt. Ort und Kontodaten werden schon beim Abruf entfernt. Alle geladenen Werte sind im Vollbackup, der Schlüssel nicht: Auf einem neuen Handy gibst du ihn neu ein.</p>`;
}
