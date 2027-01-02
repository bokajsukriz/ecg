// Darstellung der Fragen: Abendabfrage, Belastungsereignisse und Wochenfragebogen im Tagebuch, „Woche für Woche“ im Verlauf.
// Markup ohne Inline-Styles (CSP style-src 'self'); Nutzertexte immer über esc(). Keine Farben für gut oder schlecht.
import { icon, Q_ICON } from './icons.js';
import { esc, fmt } from './analysis/format.js';
import { HEAD_F, HEAD_LEVELS, Q_STATE, STATE_LABEL, STATE_HELP, dayState, stateFields, stateOptions, Q_ITEMS, Q_YESNO, LOADS, Q_NUM_FIELDS, W_ITEMS, W_QUESTION, W_NOTE, NA, EV_TYPES, EV_STRENGTH, EV_WORSE, evTypes, evOpen, weekLabel, wText, addDays, dayOf } from './survey.js';
import { compareFrom, startNote } from './start.js';
import { compareStart, weekSeries, lastWeek, compareWeeks, trendWeeks, surveyChanges, evalEvents, eventSummary, ONSET } from './weekly.js';

// ------------------------------------------------------------------ Abendabfrage
const pick = (attr, f, opts, cur) => opts.map(([v, l]) => `<button type="button" data-${attr}="${f}" data-v="${v}" role="radio" aria-checked="${cur != null && String(cur) === String(v)}">${esc(l)}</button>`).join('');
/** Frage nach dem Tageszustand: normal „nein / Dip / Einbruch“, während eines Einbruchs nach dessen Verlauf. follow: aus crashFollow() */
export function stateHtml(e, follow) {
  const cur = dayState(e), opts = stateOptions(follow);
  if (cur && !opts.some(([k]) => k === cur)) opts.push([cur, STATE_LABEL[cur]]); // schon Eingetragenes bleibt sichtbar, auch wenn sich der Vortag geändert hat
  return `<div class="seg" role="radiogroup" aria-labelledby="ql-state"${e?.q_crash != null && e.q_dip == null ? ' data-nodip' : ''}>${pick('q', 'state', opts, cur)}</div>`;
}
export const followTitle = (f, day) => `Einbruch Tag ${Math.round((Date.parse(day) - Date.parse(f.since)) / 86400000) + 1}`;
/** Gewählter Zustand als Felder. Einträge von vor 3.17 wurden nie nach einem Dip gefragt: das bleibt unbekannt */
export function readState(el) {
  const b = el.querySelector('[data-q="state"][aria-checked="true"]'), s = b?.dataset.v ?? null, out = stateFields(s);
  return b?.closest('[data-nodip]') && (s === 'none' || s === 'crash') ? { ...out, q_dip: null, q_wired: null } : out;
}
/** Nachfrage auf der Startseite: bewusst ohne Erklärtext */
export const followHtml = (e, follow, day) => `<h2 id="ql-state" class="ih">${icon(Q_ICON.q_crash)}<span>${followTitle(follow, day)}</span></h2>${stateHtml(e, follow)}`;
/** Kopf am Morgen, auf der Startseite und im Tagebuch */
export const headSeg = (e) => `<div class="seg" role="radiogroup" aria-labelledby="ql-head">${pick('q', HEAD_F, HEAD_LEVELS, e?.[HEAD_F])}</div>`;
export const morningHtml = (e) => `<h2 id="ql-head" class="ih">${icon('brain')}<span>Kopf heute Morgen</span></h2>${headSeg(e)}`;
export const readHead = (el) => { const v = el.querySelector(`[data-q="${HEAD_F}"][aria-checked="true"]`)?.dataset.v; return { [HEAD_F]: v ? Number(v) : null }; };
/** e: Tageseintrag oder null. Nichts ist vorausgefüllt; ein zweiter Tipp nimmt die Antwort zurück */
export function eveningHtml(e, { follow = null, day = dayOf(Date.now()) } = {}) {
  const short = Number(e?.q_short) === 1;
  return `<div class="q-block${short ? ' short' : ''}" id="q-block">
    <p class="small muted">Am besten jeden Abend zur gleichen Zeit, z. B. um 19 Uhr. 0 = gar nicht, 10 = so stark wie vorstellbar. Nochmal tippen löscht die Antwort.</p>
    <button type="button" id="q-short" class="secondary small-btn" aria-pressed="${short}">Schlechter Tag: nur Erschöpfung</button>
    ${Q_ITEMS.map((q, i) => `<div class="q-row${i ? ' q-more' : ''}"><span class="q-l" id="ql-${q.f}">${icon(Q_ICON[q.f])}${q.label}</span>
      <div class="seg wb" role="radiogroup" aria-labelledby="ql-${q.f}">${pick('q', q.f, Array.from({ length: 11 }, (_, n) => [n, String(n)]), e?.[q.f])}</div></div>`).join('')}
    <div class="q-row${follow ? '' : ' q-more'}"><span class="q-l" id="ql-state">${icon(Q_ICON.q_crash)}${follow ? followTitle(follow, day) : `Dip oder Einbruch heute? <span class="muted">${STATE_HELP}</span>`}</span>
      ${stateHtml(e, follow)}</div>
    ${Q_YESNO.filter((q) => q.f !== 'q_crash').map((q) => `<div class="q-row q-more"><span class="q-l" id="ql-${q.f}">${icon(Q_ICON[q.f])}${q.label}${q.help ? ` <span class="muted">${q.help}</span>` : ''}</span>
      <div class="seg" role="radiogroup" aria-labelledby="ql-${q.f}">${pick('q', q.f, [[0, 'nein'], [1, 'ja']], e?.[q.f])}</div></div>`).join('')}
    <div class="q-row q-more"><span class="q-l" id="ql-load">${icon(Q_ICON.q_load)}Belastung heute?</span>
      <div class="seg" role="radiogroup" aria-labelledby="ql-load">${pick('q', 'q_load', Object.entries(LOADS), e?.q_load)}</div></div></div>`;
}
/** Antworten der Abendabfrage aus dem Dokument (ohne q_time, das setzt die App bei einer Änderung) */
export function readEvening(el) {
  const get = (f) => el.querySelector(`[data-q="${f}"][aria-checked="true"]`)?.dataset.v ?? null;
  const out = Object.fromEntries(Q_NUM_FIELDS.filter((f) => f !== 'q_short' && f !== 'q_crash' && !Q_STATE.some((q) => q.f === f)).map((f) => [f, get(f) === null ? null : Number(get(f))]));
  return { ...out, ...readState(el), q_load: get('q_load'), q_short: el.querySelector('#q-short')?.getAttribute('aria-pressed') === 'true' ? 1 : null };
}

// ------------------------------------------------------------------ Belastungsereignisse
const pad = (n) => String(n).padStart(2, '0');
/** Zeitpunkt als Wert für <input type="datetime-local"> (Ortszeit) */
export const localInput = (t) => { const d = new Date(t); return `${dayOf(t)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const when = (iso, day) => { const t = Date.parse(iso); if (!Number.isFinite(t)) return ''; const hm = localInput(t).slice(11); return dayOf(t) === day ? `${hm} Uhr` : `${dayOf(t).slice(8)}.${dayOf(t).slice(5, 7)}. ${hm} Uhr`; };
function eventLine(e, day) {
  const types = evTypes(e).map((k) => EV_TYPES[k]).join(', ');
  const after = e.ev_worse === 'nein' ? 'keine Verschlechterung' : e.ev_worse === 'ja' ? `schlechter ab ${when(e.ev_worse_at, day)}${e.ev_recovered_at ? `, wieder wie vorher ab ${when(e.ev_recovered_at, day)}` : ', noch nicht wieder wie vorher'}` : 'Folge noch offen';
  return `<li><button type="button" class="open" data-ev="${esc(e.entry_id)}"><b>${when(e.datetime, day)}</b> · ${e.ev_duration_min ?? '–'} min · ${esc([types, EV_STRENGTH[e.ev_strength]].filter(Boolean).join(', '))}${e.note ? ` · ${esc(e.note)}` : ''}<br><span class="small muted">${after}</span></button>
    ${e.ev_worse === 'ja' && !e.ev_recovered_at ? `<button type="button" class="secondary small-btn" data-ev-ok="${esc(e.entry_id)}">wieder wie vorher</button>` : ''}</li>`;
}
/** events: alle Ereignisse. Gezeigt werden die des Tages und noch offene der 14 Tage davor. edit: Eintrag im Formular ({} = neu) oder null */
export function eventsHtml(events, day, edit = null) {
  const own = events.filter((e) => dayOf(e.datetime) === day), open = events.filter((e) => evOpen(e) && dayOf(e.datetime) < day && dayOf(e.datetime) >= addDays(day, -14));
  const list = [...open, ...own];
  return `<p class="small muted">Nur eintragen, was ohnehin anstand und fordernd war. Nichts extra zum Testen machen.</p>
    ${list.length ? `<ul class="list ev-list">${list.map((e) => eventLine(e, day)).join('')}</ul>` : ''}
    ${edit ? eventForm(edit, day) : '<button type="button" id="ev-new" class="secondary small-btn">Belastung eintragen</button>'}`;
}
function eventForm(e, day) {
  const start = e.datetime ? localInput(e.datetime) : `${day}T${day === dayOf(Date.now()) ? localInput(Date.now()).slice(11) : '12:00'}`, types = evTypes(e), worse = e.ev_worse || 'offen';
  return `<div class="ev-form" id="ev-form" data-id="${esc(e.entry_id || '')}">
    <div class="ctx"><label>Beginn<input id="ev-start" type="datetime-local" value="${start}"></label>
      <label>Dauer (min)<input id="ev-dur" type="number" inputmode="numeric" min="1" max="1440" value="${esc(e.ev_duration_min ?? '')}"></label></div>
    <div class="q-row"><span class="q-l">Art (mehrere möglich)</span><div class="chips">${Object.entries(EV_TYPES).map(([k, l]) => `<button type="button" data-ev-type="${k}" aria-pressed="${types.includes(k)}">${l}</button>`).join('')}</div></div>
    <div class="q-row"><span class="q-l">Stärke</span><div class="seg" role="radiogroup" aria-label="Stärke">${pick('evs', 'ev_strength', [1, 2, 3].map((n) => [n, EV_STRENGTH[n]]), e.ev_strength)}</div></div>
    <div class="q-row"><span class="q-l">Danach deutlich schlechter?</span><div class="seg" role="radiogroup" aria-label="Danach deutlich schlechter?">${pick('evs', 'ev_worse', Object.entries(EV_WORSE), worse)}</div></div>
    <div class="ctx" id="ev-after"${worse === 'ja' ? '' : ' hidden'}><label>Schlechter ab<input id="ev-worse-at" type="datetime-local" value="${e.ev_worse_at ? localInput(e.ev_worse_at) : ''}"></label>
      <label>Wieder wie vorher ab (sonst leer)<input id="ev-rec-at" type="datetime-local" value="${e.ev_recovered_at ? localInput(e.ev_recovered_at) : ''}"></label></div>
    <label>Notiz<input id="ev-note" maxlength="200" value="${esc(e.note ?? '')}"></label>
    <p class="warn small" id="ev-err" role="alert" hidden></p>
    <div class="btns"><button type="button" id="ev-save">Speichern</button><button type="button" id="ev-cancel" class="secondary">Abbrechen</button>${e.entry_id ? '<button type="button" id="ev-del" class="secondary">Löschen</button>' : ''}</div></div>`;
}
/** Was gerade im Formular steht, auch unvollständig: zum Weiterschreiben nach dem Neuzeichnen */
export function eventDraft(el) {
  const v = (id) => el.querySelector('#' + id).value, sel = (f) => el.querySelector(`[data-evs="${f}"][aria-checked="true"]`)?.dataset.v ?? null, iso = (s) => (Number.isFinite(Date.parse(s)) ? new Date(s).toISOString() : null);
  return { datetime: iso(v('ev-start')), ev_duration_min: v('ev-dur') || null, ev_types: [...el.querySelectorAll('[data-ev-type][aria-pressed="true"]')].map((b) => b.dataset.evType).join('; '), ev_strength: Number(sel('ev_strength')) || null,
    ev_worse: sel('ev_worse') || 'offen', ev_worse_at: iso(v('ev-worse-at')), ev_recovered_at: iso(v('ev-rec-at')), note: v('ev-note') };
}
/** Formular lesen → { error } oder { fields } */
export function readEvent(el) {
  const v = (id) => el.querySelector('#' + id).value, sel = (f) => el.querySelector(`[data-evs="${f}"][aria-checked="true"]`)?.dataset.v ?? null;
  const t = (s) => { const x = Date.parse(s); return s && Number.isFinite(x) ? x : null; };
  const start = t(v('ev-start')), dur = Math.round(Number(v('ev-dur'))), types = [...el.querySelectorAll('[data-ev-type][aria-pressed="true"]')].map((b) => b.dataset.evType);
  const worse = sel('ev_worse') || 'offen', wAt = worse === 'ja' ? t(v('ev-worse-at')) : null, rAt = worse === 'ja' ? t(v('ev-rec-at')) : null, now = Date.now() + 60000;
  const error = start == null ? 'Bitte den Beginn angeben.' : start > now ? 'Der Beginn liegt in der Zukunft.' : !(dur >= 1 && dur <= 1440) ? 'Bitte die Dauer in Minuten angeben (1–1440).'
    : !types.length ? 'Bitte mindestens eine Art wählen.' : !sel('ev_strength') ? 'Bitte die Stärke wählen.' : worse === 'ja' && wAt == null ? 'Bitte angeben, ab wann es schlechter wurde.'
      : wAt != null && wAt < start ? '„Schlechter ab“ liegt vor dem Beginn.' : wAt > now || rAt > now ? 'Der Zeitpunkt liegt in der Zukunft.' : rAt != null && rAt < wAt ? '„Wieder wie vorher“ liegt vor „schlechter ab“.' : null;
  if (error) return { error };
  const iso = (x) => (x == null ? null : new Date(x).toISOString());
  return { fields: { datetime: iso(start), ev_duration_min: dur, ev_types: types.join('; '), ev_strength: Number(sel('ev_strength')), ev_worse: worse, ev_worse_at: iso(wAt), ev_recovered_at: iso(rAt), note: v('ev-note').trim() || null } };
}

// ------------------------------------------------------------------ Wochenfragebogen
/** Zeile im Tagebuch: Woche und Zustand */
export const weekLinkHtml = (monday, entry) => `<div class="week-link"><span>Woche ${weekLabel(monday)}<br><span class="small muted">${entry ? 'ausgefüllt' : 'noch nicht ausgefüllt, etwa 1 Minute'}</span></span>
  <button type="button" class="${entry ? 'secondary ' : ''}small-btn" data-week="${monday}">${entry ? 'Ansehen' : 'Ausfüllen'}</button></div>`;
/** Antworten früherer Wochen werden bewusst nicht gezeigt, damit sie die neuen nicht beeinflussen */
export function weekFormHtml(monday, entry) {
  return `<h2>Wochenfragebogen ${weekLabel(monday)}</h2><p>${W_QUESTION}</p><p class="small muted">Eine Antwort je Zeile. ${W_NOTE}</p>
    ${W_ITEMS.map((it) => `<fieldset class="w-item"><legend>${it.label}</legend>${[...it.levels.map((l, i) => [i, l]), [NA, 'diese Woche nicht vorgekommen']].map(([v, l]) =>
      `<label class="${v === NA ? 'na' : ''}"><input type="radio" name="${it.f}" value="${v}"${entry && entry[it.f] === v ? ' checked' : ''}> <span>${esc(l)}</span></label>`).join('')}</fieldset>`).join('')}
    <p class="small" id="week-status" role="status"></p>
    <div class="btns"><button type="button" id="week-save">Speichern</button><button type="button" id="week-back" class="secondary">Zurück</button></div>`;
}
export function readWeek(el) {
  return Object.fromEntries(W_ITEMS.map((it) => { const v = el.querySelector(`input[name="${it.f}"]:checked`)?.value; return [it.f, v === undefined ? null : v === NA ? NA : Number(v)]; }));
}

// ------------------------------------------------------------------ Verlauf: Woche für Woche
const cell = (s, d = 0) => (s.n ? `<td class="n">${fmt(s.mean, d)} <span class="muted">(${s.n})</span></td>` : '<td class="n muted">–</td>');
const pts = (v) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${fmt(Math.abs(v), 1)}`;
export function weeklyHtml(rows, weeks, events, today) {
  const series = weekSeries(rows, today, 60); if (!series.length) return '';
  const lw = lastWeek(rows, today), c = compareWeeks(series, lw), t = trendWeeks(series, lw), shown = series.slice(-12).reverse();
  const name = (w) => `<th scope="row">${weekLabel(w.monday)}${w.est ? ' *' : ''}${w.monday > lw ? '<br><span class="small muted">läuft</span>' : ''}</th>`;
  const diffs = c.items.filter((x) => x.diff != null), asked = shown.some((w) => Q_ITEMS.some((q) => w.q[q.col].n));
  const LOAD_TXT = { weniger: 'weniger', ueblich: 'wie üblich', mehr: 'mehr' };
  const cur = series.find((w) => w.monday === lw), felt = cur ? Object.entries(cur.load).filter(([, n]) => n) : [];
  const verdict = `<p class="wk-verdict"><b>Woche ${weekLabel(lw)} gegen die Vorwoche:</b> ${esc(c.text)}</p>${c.notes.map((n) => `<p class="small">${esc(n)}</p>`).join('')}
    ${diffs.length ? `<p class="small muted">${diffs.map((x) => `${x.label} ${pts(x.diff)}`).join(' · ')} Punkte. Als Unterschied zählt bei Erschöpfung erst ein Abstand ab ${fmt(diffs[0].limit, 1)} ${diffs[0].own ? '(aus deiner eigenen Schwankung)' : '(fester Startwert, bis 4 ausgefüllte Wochen vorliegen)'}.</p>` : ''}
    ${felt.length ? `<p class="small muted">Belastung nach eigener Einschätzung: ${felt.map(([k, n]) => `${n}× ${LOAD_TXT[k]}`).join(', ')}. Schritte erfassen nur das Gehen, nicht die Kopfarbeit.</p>` : ''}
    <p class="wk-verdict"><b>Trend:</b> ${esc(t.text)}</p>${t.notes.map((n) => `<p class="small">${esc(n)}</p>`).join('')}
    <p class="wk-verdict" id="wk-start"><b>Seit deinem Start:</b> ${esc(compareStart(weekSeries(rows, today, Infinity), lw, compareFrom()).text)}${startNote() ? ` ${esc(startNote())}` : ''}</p>`;
  const main = asked ? `<div class="scroll"><table class="sticky1 wk"><thead><tr><th>Woche</th>${Q_ITEMS.map((q) => `<th>${q.label.replace('Muskel', 'Muskel-<wbr>')}</th>`).join('')}<th>Einbruchs-<wbr>tage</th><th>Tired &amp; wired</th><th>Dips</th></tr></thead><tbody>
    ${shown.map((w) => `<tr>${name(w)}${Q_ITEMS.map((q) => cell(w.q[q.col], 1)).join('')}<td class="n">${w.q.erschoepfung.n ? w.crash : '–'}</td><td class="n">${w.asked ? w.wired : '–'}</td><td class="n">${w.asked ? w.dip : '–'}</td></tr>`).join('')}</tbody></table></div>` : '';
  const vals = `<details class="fold"><summary><b>Schritte und Messwerte je Woche</b></summary><div class="scroll"><table class="sticky1 wk"><thead><tr><th>Woche</th><th>Schritte</th><th>Morgenpuls</th><th>RMSSD morgens</th></tr></thead><tbody>
    ${shown.map((w) => `<tr>${name(w)}${cell(w.steps)}${cell(w.pulse)}${cell(w.rmssd)}</tr>`).join('')}</tbody></table></div>
    <p class="small muted">Diese Werte schwanken auch ohne Grund: der Morgenpuls im Wochenmittel um etwa 3–5/min, der RMSSD um 20–45 %. Sie sagen allein nichts über Besserung. Eine Messung am Morgen genügt.</p></details>`;
  const ev = evalEvents(events, rows), bad = ev.filter((x) => !x.usable);
  const evCard = ev.length ? `<div class="card"><h2>Nach Belastung</h2><p>${esc(eventSummary(ev).text)}</p>
    <details class="fold"><summary><b>Alle Belastungen</b> <span class="small muted">${ev.length}</span></summary><ul class="list">${[...ev].reverse().map((x) => `<li><span>${new Date(x.e.datetime).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · ${x.e.ev_duration_min ?? '–'} min · ${esc(x.types.map((k) => EV_TYPES[k]).join(', '))}<br>
      <span class="small muted">${esc(x.onset ? ONSET[x.onset] : 'Folge offen')}${Number.isFinite(x.recovery_h) ? ` · Erholung nach ${fmt(x.recovery_h, x.recovery_h < 10 ? 1 : 0)} h` : ''}${x.why && x.onset ? ` · nicht auswertbar: ${esc(x.why)}` : ''}</span></span></li>`).join('')}</ul>
      ${bad.length ? '<p class="small muted">Nicht auswertbare Einträge bleiben erhalten, zählen aber nicht.</p>' : ''}</details></div>` : '';
  return `<div class="card"><h2>Woche für Woche</h2>${verdict}${main}<p class="small muted">Montag bis Sonntag, in Klammern die Zahl der Tage. ${shown.some((w) => w.est) ? '* enthält nachgetragene, geschätzte Tage; Vergleiche mit diesen Wochen sind unsicher. ' : ''}Eine Woche zählt ab 5 ausgefüllten Tagen. Über das Urteil entscheiden Erschöpfung und Denkprobleme. Keine Diagnose.</p>${vals}</div>
    ${surveyCard(weeks)}${evCard}`;
}
function surveyCard(weeks) {
  if (!weeks.length) return '';
  const last = weeks.slice(-6).reverse(), ch = surveyChanges(weeks);
  return `<div class="card"><h2>Was im Alltag geht</h2>
    ${ch.length ? `<ul class="msgs">${ch.map((x) => `<li>${x.label}: seit zwei Wochen ${x.dir} („${esc(x.from)}“ → „${esc(x.to)}“)</li>`).join('')}</ul>` : `<p class="small">${weeks.length < 3 ? 'Änderungen werden erst gemeldet, wenn sie zwei Wochen hintereinander bestehen.' : 'Keine Änderung, die zwei Wochen hintereinander besteht.'}</p>`}
    <div class="scroll"><table class="sticky1 wk txt"><thead><tr><th>Bereich</th>${last.map((w) => `<th>${weekLabel(w.week_start)}</th>`).join('')}</tr></thead><tbody>
      ${W_ITEMS.map((it) => `<tr><th scope="row">${it.label}</th>${last.map((w) => `<td>${esc(wText(it, w[it.f]) || '–')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <p class="small muted">${W_NOTE} Keine Gesamtsumme, weil die Bereiche verschieden sind.</p></div>`;
}
