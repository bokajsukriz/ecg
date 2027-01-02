// Anzeige der Bildschirmzeit: Reiter „Bildschirm“ im Verlauf, Abschnitt unter „Mehr“. Rechnung in screentime.js. Kein Wert wird als gut oder schlecht bezeichnet.
import { fmt, esc } from './analysis/format.js';
import { trendChart } from './charts.js';
import { mean7 } from './history.js';
import { HIST_RANGES } from './views.js';
import { STATES, stateMarks, marksKey, gaugeTile } from './garminview.js';
import { STATE_MIN } from './overview.js';
import { perDay, byApp, isSkipped, withScreen, screenStates, eveningHrv, WARN_MINS, screenNow, screenOn, totalDone, eveDone, dayKey, EVE_MIN, EVE_FROM, EVE_TO } from './screentime.js';
import { MIN_DAYS, PAIRS, SIT } from './phonepulse.js';

const dmy = (k) => `${k.slice(8)}.${k.slice(5, 7)}.${k.slice(0, 4)}`;
/** Minuten als „2:05 h“ oder „35 min“ */
export const dur = (min) => { const m = Math.round(min); return m < 60 ? `${m} min` : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} h`; };
export const hmm = (min) => { const m = Math.round(min); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
const CHARTS = [
  ['total_h', 'Bildschirmzeit pro Tag', 'Stunden', totalDone, (r) => dur(r.total / 60), { decimals: 1, minSpan: 2 }],
  ['eve_m', 'Später Abend', `Minuten von ${EVE_FROM} bis ${EVE_TO} Uhr`, eveDone, (r) => dur(r.eve / 60), { minSpan: 30 }],
  ['long_m', 'Längste Phase ohne Pause', 'Minuten', eveDone, (r) => `${dur(r.long / 60)}${r.longs ? `, ${r.longs} ${r.longs === 1 ? 'Phase' : 'Phasen'} ab 30 min` : ''}`, { minSpan: 30 }],
];

/** Bereich als „20–45 min“, „0:40–1:50 h“ oder „bis 45 min“ */
export const span = ({ lo, hi }) => (Math.round(lo) < 1 ? `bis ${dur(hi)}` : Math.round(hi) < 60 ? `${Math.round(lo)}–${dur(hi)}` : `${hmm(lo)}–${hmm(hi)} h`);
/** Tachos für die Startseite: heute neben dem Stand normaler Tage zur selben Uhrzeit, frühere Tage neben ganzen Tagen und ohne Unterseite; ausgegraut, wo Werte fehlen */
export function screenGauges(data, diary, day = diary.at(-1)?.date) {
  const now = day === diary.at(-1)?.date, s = (now ? screenNow : screenOn)(data.days, diary, (p) => isSkipped(p, data.skip), day);
  const one = (k, x, base, key) => { const go = now ? key : ''; if (x == null) return gaugeTile({ k, v: '–', x: null, go }); const [v, u] = dur(x).split(' '); return gaugeTile({ k, v, u, x, base, range: base.lo == null ? '' : span(base), opt: { min: 5 }, less: 'weniger als üblich', go }); };
  return one('Bildschirm', s?.total, s?.base.total, 'scr') + one('Am Stück', s?.long, s?.base.long, 'scr_long');
}
function hrvHtml(days) {
  const e = eveningHrv(days), title = '<h2>Später Abend und Nacht-HRV</h2>';
  if (!e.ok) return `<div class="card" id="scr-hrv">${title}<p class="small">Der Vergleich erscheint, sobald ${2 * EVE_MIN} Abende mit Bildschirmzeit und der Nacht-HRV danach da sind und sich die Abende unterscheiden. Bisher: ${e.n}.</p></div>`;
  const tile = (k, p) => `<div class="tile"><div class="k">${k}</div><div class="v">${fmt(p.hrv)}</div><div class="u">ms, ${p.n} Nächte</div></div>`, d = Math.round(e.more.hrv) - Math.round(e.less.hrv);
  return `<div class="card" id="scr-hrv">${title}<div class="tiles">${tile(`mehr als ${dur(e.cut)}`, e.more)}${tile(`bis ${dur(e.cut)}`, e.less)}</div>
    <p class="small">Nach Abenden mit mehr Bildschirmzeit war die Nacht-HRV im Mittel ${d ? `${Math.abs(d)} ms ${d < 0 ? 'niedriger' : 'höher'}` : 'gleich'}. Geteilt ist an deinem mittleren Abend.</p>
    <p class="small muted">Ein Zusammenhang, keine Ursache: Wer schlecht schläft oder einen vollen Tag hatte, sitzt vielleicht auch länger am Handy. Kleine Unterschiede können Zufall sein. Abende mit Dip, Einbruch oder „tired &amp; wired“ zählen nicht mit.</p></div>`;
}
function statesHtml(days) {
  const all = screenStates(days), cols = [['calm', 'Normal'], ['before', 'Davor'], ['crash', 'Einbruch'], ['dip', 'Dip'], ['wired', 'W&amp;T']].filter(([c], i) => i < 3 || all.some((r) => r[c].n));
  if (!all.some((r) => cols.some(([c]) => r[c].n))) return '';
  return `<div class="card" id="scr-states"><h2>Je Art von Tag</h2><p class="small muted">Mittel in Stunden und Minuten, ab ${STATE_MIN} Tagen. Klein: Zahl der Tage. Davor: die 3 Tage vor einem Einbruch, sie zählen auch bei ihrer eigenen Art mit.${cols.some(([c]) => c === 'wired') ? ' W&amp;T: tired &amp; wired.' : ''} Tage ohne Angabe im Tagebuch zählen nicht mit.</p>
    <div class="scroll"><table class="ov-st"><tr><th></th>${cols.map(([, l]) => `<th scope="col">${l}</th>`).join('')}</tr>
    ${all.map((r) => `<tr><th scope="row">${r.name}</th>${cols.map(([c]) => `<td>${r[c].v === null ? '–' : hmm(r[c].v)}<small>${r[c].n}</small></td>`).join('')}</tr>`).join('')}</table></div>
    <p class="small muted">Im Einbruch kann die Zeit am Handy steigen, weil anderes nicht geht. Aussagekräftiger sind die Tage davor.</p></div>`;
}
const APPS_SHOWN = 8;
/** Zeit je App im gezeigten Zeitraum; der Haken nimmt eine App aus allen Werten heraus oder wieder hinein */
function appsHtml(rows, apps, out) {
  const list = byApp(rows, out).filter((a) => a.s >= 60 * Math.min(5, rows.length) || a.skip), n = rows.length, max = list[0]?.s || 1;
  if (!list.length) return '';
  const rest = list.length > APPS_SHOWN + 2 ? list.filter((a, i) => i >= APPS_SHOWN && !a.skip) : [], main = list.filter((a) => !rest.includes(a));
  const row = (a) => `<label class="check scr-app${a.skip ? ' off' : ''}"><input type="checkbox" data-screen-app="${esc(a.pkg)}"${a.skip ? '' : ' checked'}> <span class="scr-n">${esc(a.pkg ? apps[a.pkg] || a.pkg : 'Ohne App erfasst')}${a.skip ? '<small>zählt nicht mit</small>' : ''}<progress max="${max}" value="${a.s}" aria-hidden="true"></progress></span><b>${dur(a.s / 60 / n)}</b></label>`;
  return `<div class="card" id="scr-apps"><h2>Zeit pro App</h2><p class="small muted">Mittel pro Tag aus ${n} ${n === 1 ? 'Tag' : 'Tagen'} im gewählten Zeitraum. Ohne Haken zählt eine App nirgends mit, weder am Tag noch am Abend noch in den Phasen, auch rückwirkend. Gedacht für Apps, bei denen du nicht auf den Bildschirm schaust.</p>
    ${main.map(row).join('')}${rest.length ? `<details class="fold"><summary>${rest.length} weitere Apps</summary>${rest.map(row).join('')}</details>` : ''}</div>`;
}
/** Reiter „Bildschirm“; data: load() aus screentime.js, diary: Tage aus overviewDays */
export function screenHistoryHtml(data, { range = '91', width = 360, today = dayKey(Date.now()), diary = [], extra = '' } = {}) {
  const out = (p) => isSkipped(p, data.skip), screen = perDay(data.days, out);
  if (!screen.length) return { filter: '', body: '<div class="card"><p class="muted">Noch keine Bildschirmzeit. Unter „Mehr → Bildschirmzeit“ einschalten.</p></div>' };
  const filter = `<div class="card filter"><div class="seg" role="radiogroup" aria-label="Zeitraum">${HIST_RANGES.map(([v, l]) => `<button type="button" role="radio" data-hrange="${v}" aria-checked="${range === v}">${l}</button>`).join('')}</div></div>`;
  const at = (k) => new Date(k + 'T12:00:00').getTime(), t1 = at(today) + 43200000, t0 = range ? t1 - Number(range) * 86400000 : at(screen[0].date) - 43200000;
  const rows = screen.map((d) => ({ ...d, datum: d.date, time: at(d.date), total_h: d.total / 3600, eve_m: d.eve / 60, long_m: d.long / 60 }));
  const marks = stateMarks(diary, t0), note = new Map(marks.map((k) => [k.date, `, ${STATES[k.state]}${k.est ? ' (geschätzt)' : ''}`]));
  const chart = (title, unit, all, key, text, o) => {
    const points = all.filter((r) => r.time >= t0).map((r) => ({ time: r.time, v: r[key], title: `${dmy(r.datum)}: ${text(r)}${note.get(r.datum) || ''}` }));
    return points.length ? trendChart({ title, unit, points, mean7: mean7(all, key, { log: !!o.log }), t0, t1, w: width, marks, ...o }) : '';
  };
  const charts = CHARTS.map(([k, title, unit, done, text, o]) => chart(title, unit, rows.filter(done), k, text, o)).join('');
  // Zum Vergleich auf derselben Zeitachse, nur ab dem ersten Tag mit Bildschirmzeit
  const night = diary.filter((d) => d.night != null && d.date >= screen[0].date).map((d) => ({ datum: d.date, time: at(d.date), night: d.night }));
  const days = withScreen(diary, screen), now = rows.find((r) => r.date === today);
  return { filter, body: `<div class="card charts2"><h2>Bildschirmzeit</h2>${now ? `<p id="scr-today">Heute bisher ${dur(now.total / 60)}, längste Phase ${dur(now.long / 60)}.${now.skipped >= 60 ? ` Dazu ${dur(now.skipped / 60)} in Apps, die nicht mitzählen.` : ''}</p>` : ''}
    <div class="tc-legend" aria-hidden="true"><span><i class="k-dot"></i>Tageswert</span><span><i class="k-mean"></i>7-Tage-Mittel</span></div>${marksKey(marks)}${charts ? charts + chart('Nacht-HRV zum Vergleich', 'ms, Garmin', night, 'night', (r) => `${fmt(r.night)} ms`, { minSpan: 10, log: true }) : '<p class="muted">In diesem Zeitraum noch kein abgeschlossener Tag.</p>'}
    <p class="small muted">Gezählt wird, solange der Bildschirm an und entsperrt ist, auch bei Videos oder Navigation. PAISPace, Headspace und 7Mind zählen von Anfang an nicht mit, das änderst du unten. Eine Pause sind mindestens 5 Minuten ohne Bildschirm. Der späte Abend gehört zum Tag, an dem er beginnt.</p></div>${appsHtml(rows.filter((r) => r.time >= t0 && totalDone(r)), data.apps, out)}${extra}${hrvHtml(days)}${statesHtml(days)}` };
}

// ---------------------------------------------------------------- Puls am Handy
const num1 = (v, d = 1) => `${v < 0 ? '−' : v > 0 ? '+' : ''}${fmt(Math.abs(v), d)}`;
/** Punkte je Tag oder Vergleich auf einer Achse um „gleich“, dazu Mittel und Bereich */
function dots(values, { m, lo, hi }, width, label) {
  const top = Math.max(4, Math.ceil(Math.max(...[...values, lo, hi].map(Math.abs)) / 2) * 2), W = width - 32, X = (v) => 26 + ((v + top) * (W - 52)) / (2 * top), f = (v) => v.toFixed(1);
  const sorted = [...values].sort((a, b) => a - b).map((v, i) => `<circle class="pp-dot" r="4.5" cx="${f(X(v))}" cy="${13 + ((i * 17) % 38)}"/>`).join('');
  return `<svg class="vd-svg" viewBox="0 0 ${W} 94" role="img" aria-label="${esc(label)}"><rect class="pp-range" x="${f(X(lo))}" width="${f(X(hi) - X(lo))}" y="4" height="56" rx="6"/><line class="pp-zero" x1="${f(X(0))}" x2="${f(X(0))}" y1="2" y2="62"/><line class="pp-mean" x1="${f(X(m))}" x2="${f(X(m))}" y1="4" y2="60"/>${sorted}
    ${[-top, -top / 2, 0, top / 2, top].map((v) => `<text class="tc-tick" x="${f(X(v))}" y="76" text-anchor="middle">${v ? num1(v, 0) : 'gleich'}</text>`).join('')}<text class="tc-tick" x="2" y="91">← niedriger</text><text class="tc-tick" x="${W - 2}" y="91" text-anchor="end">höher am Handy →</text></svg>`;
}
const pair = (a, b) => `<div class="pp-two"><div><span>am Handy</span><b>${fmt(a)}</b><small>Schläge/min</small></div><div><span>ohne Handy</span><b>${fmt(b)}</b><small>Schläge/min</small></div></div>`;
const beats = (v) => { const n = Math.abs(v), t = n < 1 ? fmt(n, 1) : fmt(n); return `${t} ${t === '1' ? 'Schlag' : 'Schläge'}`; };
/** Karte „Puls am Handy“; p: phonePulse() */
export function pulseHtml(p, { width = 360 } = {}) {
  const head = '<div class="card" id="scr-pulse"><h2>Puls am Handy</h2>';
  if (p.n < MIN_DAYS) return `${head}<p class="small">Der Vergleich erscheint ab ${MIN_DAYS} Tagen im gewählten Zeitraum, an denen es Puls von der Garmin-Uhr und mindestens eine Handyphase ab 10 Minuten gibt. Bisher: ${p.n}.</p></div>`;
  const say = p.sure ? `Am Handy im Mittel ${beats(p.m)} ${p.m > 0 ? 'höher' : 'niedriger'}` : 'Kein klarer Unterschied';
  return `${head}${pair(p.on, p.ref)}<p class="pp-say">${say}</p>
    <p class="small">Wahrscheinlicher Bereich: ${num1(p.lo)} bis ${num1(p.hi)} Schläge. Aus ${p.n} Tagen mit ${p.phases} Handyphasen ab 10 Minuten.</p>
    ${dots(p.days.map((d) => d.diff), p, width, `Unterschied je Tag, im Mittel ${num1(p.m)} Schläge`)}
    <p class="small muted">Jeder Punkt ist ein Tag. Verglichen wird mit wachen Zeiten ohne Handy bis 90 Minuten davor oder danach. Körperliche Aktivitäten, Telefonate und Apps, die nicht mitzählen, bleiben auf beiden Seiten draußen.</p>
    <p class="small muted">Ein Zusammenhang, keine Ursache. Ob du sitzt oder stehst, weiß die App nicht: Sitzt du am Handy öfter, wirkt der Puls dort niedriger, auch wenn es dich anstrengt. Genauer ist der Vergleich im Sitzen.</p></div>`;
}
const ms = (r) => (r.rmssd === null ? '–' : fmt(r.rmssd));
/** Werte eines Vergleichs für die Ergebnisseite */
export function sitCard(r) {
  if (!r.valid) return `<p id="sit-result" class="warn">Dieser Vergleich zählt nicht: ${esc(r.why)}.</p>`;
  return `<div id="sit-result">${pair(r.handy.puls, r.ohne.puls)}<p class="small">RMSSD am Handy ${ms(r.handy)} ms, ohne Handy ${ms(r.ohne)} ms. Die ersten ${SIT.skip / 60} Minuten jedes Teils zählen nicht. Ein einzelner Vergleich sagt noch wenig, die Zusammenfassung steht unter „Verlauf → Bildschirm“.</p></div>`;
}
/** Karte „Vergleich im Sitzen“. list: [{ id, time, r, ok, why }], s: sitSummary(list) */
export function sitHtml(list, s) {
  const min = Math.round((SIT.lead + 2 * SIT.step) / 60), open = PAIRS - s.n;
  const sum = !s.ready ? (s.n ? `<p class="small" id="sit-open">${s.n} von ${PAIRS} Vergleichen. Die Zusammenfassung erscheint nach ${open === 1 ? 'einem weiteren' : `${open} weiteren`}.</p>` : '')
    : `${pair(s.puls.handy, s.puls.ohne)}<p class="pp-say">${s.puls.sure ? `Am Handy im Mittel ${beats(s.puls.m)} ${s.puls.m > 0 ? 'höher' : 'niedriger'}` : 'Puls: kein klarer Unterschied'}</p>
      <p class="small">Wahrscheinlicher Bereich: ${num1(s.puls.lo)} bis ${num1(s.puls.hi)} Schläge. Aus ${s.n} Vergleichen.</p>
      ${s.rmssd.lo === null ? '' : `<p class="small">RMSSD: ${s.rmssd.sure ? `am Handy im Mittel ${fmt(Math.abs(s.rmssd.m))} % ${s.rmssd.m > 0 ? 'höher' : 'niedriger'}` : 'kein klarer Unterschied'} (${num1(s.rmssd.lo, 0)} bis ${num1(s.rmssd.hi, 0)} %).</p>`}`;
  const day = (t) => new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }), rows = [...list].reverse().slice(0, 12).map((x) => `<li data-id="${esc(x.id)}" data-kind="rec"><button type="button" class="open">${day(x.time)} · ${x.ok ? `Puls ${fmt(x.r.handy.puls)} am Handy, ${fmt(x.r.ohne.puls)} ohne` : `<span class="muted">zählt nicht: ${esc(x.why)}</span>`}</button></li>`).join('');
  return `<div class="card" id="scr-sit"><h2>Vergleich im Sitzen</h2><p class="small">Mit Brustgurt auf demselben Platz: ${SIT.step / 60} Minuten mit Handy und ${SIT.step / 60} Minuten ohne, zusammen ${min} Minuten. So stören Aufstehen und Gehen den Vergleich nicht.</p>${sum}
    <button type="button" class="big" id="sit-start">Vergleich starten</button>
    <p class="small muted">Im Handyteil wechselst du einfach in eine andere App, die Messung läuft weiter. Ton oder Vibration sagt dir, wann gewechselt wird. Womit es beginnt, wechselt von Mal zu Mal. Nicht sprechen und nichts essen. Hör auf, wenn es dir zu viel wird.</p>${rows ? `<details class="fold"><summary>Bisherige Vergleiche</summary><ul class="list">${rows}</ul></details>` : ''}</div>`;
}

/** Warnung nach langer Handyzeit, unter der Bildschirmzeit */
function warnHtml({ on, min, notes, over }, btn) {
  const head = '<h3>Warnung bei langer Handyzeit</h3>';
  if (!on) return `${head}<p class="small">Nach ${min} Minuten am Stück empfiehlt PAISPace über den ganzen Bildschirm, das Handy wegzulegen, bis du es wegtippst. Das läuft auch, wenn PAISPace zu ist.</p><div class="btns">${btn('warn-on', 'Warnung einschalten')}</div>`;
  const full = over ? '' : `<p class="small"><b>Noch ist die Warnung nur ein kleiner Hinweis oben.</b> So überlagert sie den ganzen Bildschirm, bis du sie wegtippst:</p>
    <ol class="small"><li>„Einblenden erlauben“ antippen, wenn nötig PAISPace auswählen, und den Schalter einschalten.</li>
      <li>Meldet Android eine „eingeschränkte Einstellung“ oder ist der Schalter grau: „App-Info öffnen“, oben rechts auf die drei Punkte und „Eingeschränkte Einstellungen zulassen“. Danach Schritt 1 wiederholen.</li></ol>
    <div class="btns">${btn('warn-over', 'Einblenden erlauben')}${btn('info', 'App-Info öffnen', 'secondary')}</div>`;
  if (!over && !notes) return `${head}<p class="small"><b>PAISPace darf noch keine Benachrichtigungen zeigen.</b> Kommt beim Tippen auf „Erlauben“ keine Frage von Android: „Einstellungen öffnen“ und dort einschalten.</p>
    <div class="btns">${btn('warn-on', 'Erlauben')}${btn('warn-open', 'Einstellungen öffnen', 'secondary')}</div>${full}<div class="btns">${btn('warn-off', 'Warnung ausschalten', 'secondary')}</div>`;
  return `${head}${full}<label>Warnen nach <select id="warn-min">${WARN_MINS.map((m) => `<option value="${m}"${m === min ? ' selected' : ''}>${m} Minuten</option>`).join('')}</select></label>
    <p class="small">Liegt das Handy 5 Minuten weg, zählt es neu. Der Knopf zum Wegtippen reagiert erst nach einer halben Sekunde, damit es nicht aus Versehen passiert. Machst du weiter, kommt die Warnung alle ${min} Minuten wieder, ohne Ton und mit kurzem Vibrieren.</p>
    <p class="small muted">Telefonieren, Karten und Navigation, PAISPace und die Apps, die du bei „Zeit pro App“ ausgenommen hast, zählen nicht. Dort und bei Anrufen ist die Warnung auch nie im Weg. Android zeigt dafür dauerhaft „Handyzeit wird gezählt“. Diesen Hinweis kannst du lange drücken und ausschalten, die Warnung kommt trotzdem. Bleibt sie aus: in der App-Info unter „Akku“ „Nicht eingeschränkt“ wählen.</p>
    <div class="btns">${btn('warn-off', 'Warnung ausschalten', 'secondary')}${over ? btn('info', 'App-Info öffnen', 'secondary') : ''}</div>`;
}
/** Abschnitt unter „Mehr“. warn: { on, min, notes, over (Freigaben, siehe warnAllowed) } */
export function screenMoreHtml(on, st, days, warn) {
  const n = days.length, btn = (act, text, cls = '') => `<button type="button"${cls ? ` class="${cls}"` : ''} data-screen="${act}">${text}</button>`, wipe = n ? btn('wipe', 'Bildschirmzeit löschen', 'secondary') : '';
  const kept = n ? ` ${n} ${n === 1 ? 'Tag bleibt' : 'Tage bleiben'} gespeichert.` : '';
  if (!st.supported) return `<p class="small">Dafür braucht es Android 9 oder neuer.${kept}</p>${n ? `<div class="btns">${wipe}</div>` : ''}`;
  if (!on) return `<p class="small">Zeigt im Verlauf, wie lange du pro Tag und am späten Abend am Handy bist und wie lange am Stück, zusammen mit Einbrüchen und Nacht-HRV.</p>
    <p class="small">Android führt diese Daten ohnehin. PAISPace speichert, wann welche App vorn war, damit du Apps wie Headspace ausnehmen kannst. Was du darin tust, erfährt es nicht. Verschickt wird nichts.${kept}</p><div class="btns">${btn('on', 'Einschalten')}${wipe}</div>`;
  if (!st.granted) return `<p class="small"><b>Es fehlt noch der Nutzungsdatenzugriff.</b></p>
    <ol class="small"><li>„Zugriff erlauben“ antippen, wenn nötig PAISPace auswählen, und den Schalter einschalten.</li>
      <li>Meldet Android eine „eingeschränkte Einstellung“ oder ist der Schalter grau: hierher zurück und „App-Info öffnen“. Dort oben rechts auf die drei Punkte und „Eingeschränkte Einstellungen zulassen“. Danach Schritt 1 wiederholen.</li></ol>
    <p class="small muted">Die Sperre gilt für Apps, die nicht aus einem Store kommen. Die drei Punkte erscheinen oft erst, nachdem du Schritt 1 einmal versucht hast.</p>
    <div class="btns">${btn('access', 'Zugriff erlauben')}${btn('info', 'App-Info öffnen', 'secondary')}</div><div class="btns">${btn('off', 'Ausschalten', 'secondary')}${wipe}</div>`;
  return `<p class="small">Eingeschaltet. ${n ? `${n} ${n === 1 ? 'Tag' : 'Tage'} gespeichert, seit ${dmy(days[0].date)}.` : 'Noch kein Tag gespeichert, der erste vollständige folgt morgen.'}</p>
    <div class="btns">${btn('show', 'Verlauf ansehen')}${btn('off', 'Ausschalten', 'secondary')}${wipe}</div>
    <p class="small muted">Beim Öffnen holt die App neue Zeiten von selbst. Android hebt sie nur rund 10 Tage auf: Öffnest du PAISPace länger nicht, fehlen die Tage dazwischen. Zeiten und App-Namen sind im Vollbackup, damit sie ein neues Handy überstehen, aber weder im Chat-Paket noch im EKG-Export. Welche Apps mitzählen, wählst du im Verlauf unter „Zeit pro App“. Den Zugriff entziehst du in den Android-Einstellungen.</p>${warnHtml(warn, btn)}`;
}
