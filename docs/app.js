import { PolarH10, DemoH10, ECG_FS } from './ble.js';
import * as store from './store.js';
import { recordingZipBytes, exportName, APP_VERSION, PATCH_KEYS, STAND_PATCH_KEYS, effectiveContext } from './recfiles.js';
import * as analyzer from './analyzer.js';
import * as importer from './importer.js';
import * as backup from './backup.js';
import { icon } from './icons.js';
import { buildRows, shortMarkdown, modeLabel, rowMode, MODES, ACTIVITIES, referenceFor, dayHintFor, setReferenceSettings, isRestProtocol, setActCats, actCat } from './history.js';
import { ctxForm, readCtx, resultHtml, listItem, historyTabHtml, trashHtml, diaryHtml, readDiary, DIARY_SYMPTOMS, DIARY_ACTIVITIES, standSymChips } from './views.js';
import { setCompareFrom } from './start.js';
import { setStartMark } from './charts.js';
import { overviewDays, overviewCalc } from './overview.js';
import { overviewHtml, timelineSvg, timelineGeom, dayHtml, spanFor, defaultDay } from './overviewview.js';
import { eventsHtml, readEvent, weekFormHtml, readWeek } from './surveyview.js';
import { Q_FIELDS, qAnswered, eventsOf, weeksOf, weekEntryId, W_FIELDS, mondayOf, addDays, weekLabel } from './survey.js';
import { BREATH, BREATH_WORD, phaseAt as breathPhase, perMin, bowl, setCustomBreath, inhaleExhale, cycleS } from './breath.js';
import * as prefs from './prefs.js';
import { DAY_FIELDS, parseDayValues, planDayImport } from './dayvalues.js';
import { buildReport, reportName } from './report.js';
import { liveKpis, livePast, pastText } from './kpi.js';
import { setChartWidth } from './charts.js';
import { ANALYSIS_VERSION, autoContext } from './analysis/auswertung.js';
import { fmtDur, esc, fmt } from './analysis/format.js';
import { LiveDash, CaptureBuffer, EcgRing, showPeaks, DASH, dashConfig } from './livedash.js';
import { limitAlertStep } from './live.js';
import { StandDetector } from './motion.js';
import { BP_PLAN, BP_MIN, STAND_S, LIE_S } from './analysis/orthostase.js';
const BP_GRACE_S = 180; // so lange darf der Stehtest nach den 10 min für die letzte Blutdruck-Eingabe weiterlaufen
import { lineChartSvg, ecgSvg, dashHtml } from './liveview.js';
/** Innenbreite einer Karte in CSS-Pixeln: Grafiken werden in dieser Breite gezeichnet */
const cardW = () => Math.max(260, Math.min(720, (document.querySelector('main')?.clientWidth || 400) - 56));

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
let dev = null, rec = null, wakeLock = null, audio = null, useChooser = false;
const DEFAULTS = { settle: 60, blind: true, autoBackup: true, chatN: 3, lastCtx: {},
  mode: 'morgen', morningStand: false, standMin: 10, restPosture: 'liegend', restMin: 5,
  activity: 'spaziergang', walkMin: 0, recoveryPosture: 'stehend', hrLimit: null, age: null, routes: [], route: '',
  breath: '4-6', breathMin: null, sound: true, breathVibrate: false, histTab: 'ueberblick', ovSpan: 14, histLage: '', histSummaries: true, histRange: '91', endSound: true,
  customSymptoms: [], customActivities: [], actCat: {}, diaryHidden: { act: [], sym: [] }, diaryRemoved: { act: [], sym: [] }, liveChart: 'hr', liveRange: 300, liveAlarm: false, liveLage: 'liegend' };
// Demo-Gurt nur für automatische Tests (Adresse mit ?demo), nicht in der Oberfläche
const DEMO = params.has('demo');
const RECOVERY_S = 125; // Erholung nach dem Stehenbleiben, danach automatisches Ende
const S = { ...DEFAULTS };
let P = prefs.emptySettings(); // persönliche Einstellungen (settings.json)
const pv = (path) => prefs.eff(P, path);
const hrLimit = () => (Number(pv('walk.hr_limit_bpm')) > 0 ? Number(pv('walk.hr_limit_bpm')) : null);
const breathMin = () => (S.breathMin ?? pv('breathing.duration_min'));
const TRASH_DAYS = 30;

// ---------- Navigation
const VIEWS = ['welcome', 'home', 'live', 'measure', 'result', 'history', 'diary', 'import', 'more', 'trash', 'settings', 'dayvalues', 'practice', 'week', 'manual'];
let routeSeq = 0; // spätere Ansichtswechsel (auch der Import) gewinnen gegen noch laufende Aufbauten
function show(view) { routeSeq++; showView(view); }
function showView(view) {
  for (const v of VIEWS) document.querySelector(`[data-view="${v}"]`).hidden = v !== view;
  for (const b of document.querySelectorAll('button.nav')) b.classList.toggle('active', b.dataset.go === view);
  document.querySelector('header.menu').hidden = document.querySelector('nav').hidden = view === 'measure' || view === 'welcome' || view === 'practice';
  document.body.dataset.page = view; // Lage der Sonne und Platz für das Menü (style.css)
  window.scrollTo(0, 0);
  drawJob();
}
async function go(view, arg) {
  if (rec && view !== 'measure') view = 'measure';
  const hash = arg ? `#${view}/${encodeURIComponent(arg)}` : `#${view}`;
  if (location.hash !== hash) history.pushState(null, '', hash);
  await route();
}
/** Ansicht wechseln; ein Fehler beim Aufbau wird sichtbar gemeldet statt still zu hängen */
async function route() {
  try { await routeInner(++routeSeq); } catch (e) { showError(e); }
}
function showError(e) {
  const msg = e?.message || String(e);
  banner(`Fehler: ${msg} (bitte diese Meldung weitergeben)`);
  console.error(e);
}
window.addEventListener('error', (e) => showError(e.error || e.message));
window.addEventListener('unhandledrejection', (e) => showError(e.reason));
async function routeInner(my) {
  const show = (v) => { if (my === routeSeq) showView(v); };
  const [view, arg] = location.hash.slice(1).split('/');
  if (rec) return show('measure');
  if (view !== 'practice' && practice) stopPractice();
  switch (view) {
    case 'live': loadLivePast(); renderLive(); return show('live');
    case 'history': await renderHistory(); return show('history');
    case 'more': await renderMore(); return show('more');
    case 'trash': await renderTrash(); return show('trash');
    case 'settings': await renderSettings(); return show('settings');
    case 'week': if (/^\d{4}-\d\d-\d\d$/.test(arg || '')) { await renderWeek(mondayOf(arg)); return show('week'); } break;
    case 'dayvalues': await renderDayValues(); return show('dayvalues');
    case 'manual': await renderManual(arg ? decodeURIComponent(arg) : null); return show('manual');
    case 'practice': if (practice) return show('practice'); break;
    case 'diary': diaryEdit = false; await renderDiary(arg ? decodeURIComponent(arg) : today()); return show('diary');
    case 'result': if (arg) { await openResult(decodeURIComponent(arg)); return show('result'); } break;
    case 'entry': if (arg) { await openEntry(decodeURIComponent(arg)); return show('result'); } break;
    case 'welcome': return show('welcome');
    case 'import': if (importSeq) return show('import'); break;
  }
  await renderHome();
  show('home');
}
window.addEventListener('popstate', () => route());
document.addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go); });

function banner(msg) { const b = $('banner'); b.hidden = !msg; b.textContent = msg || ''; }
function log(msg) { banner(msg); console.warn(msg); }

// ---------- Geräte-Ereignisse
function alertMsg(msg) { const a = $('alert'); a.hidden = !msg; a.textContent = msg || ''; }
const handlers = {
  status: (t) => { $('status').textContent = t; $('lv-status').textContent = t; },
  battery: (b) => { $('battery').textContent = `· Akku ${b} %`; $('lv-battery').textContent = `· Akku ${b} %`; },
  connected: () => setConnected(true),
  disconnected: () => {
    setConnected(false);
    if (rec) { rec.meta.disconnects++; alertMsg('Verbindung verloren – verbinde neu …'); navigator.vibrate?.([300, 100, 300]); }
  },
  reconnected: () => {
    setConnected(true);
    liveReconnected();
    if (!rec) return;
    alertMsg('');
    rec.meta.reconnects++;
    rec.meta.warnings.push(`Neu verbunden ab RR-Index ${rec.rrIndex} / EKG-Sample ${rec.seq}: RR-Zeitachse (t_ms) ab hier nicht lückenlos`);
  },
  error: (e) => log(e.message),
  ecg: (f, arrival) => { liveEcg(f, arrival); if (rec) recordEcg(f, arrival); },
  acc: (f) => { if (rec?.sw && !rec.sw.done) rec.sw.det.push(f.samples); },
  hr: (m, arrival) => {
    const lost = m.contactSupported && !m.contactDetected;
    $('contact').textContent = m.contactSupported ? (lost ? '· kein Hautkontakt!' : '· Hautkontakt ✓') : '';
    $('contact').className = lost ? 'warn' : '';
    $('lv-contact').textContent = $('contact').textContent; $('lv-contact').className = $('contact').className;
    liveHr(m, arrival);
    if (rec) {
      recordHr(m, arrival);
      if (lost && !rec.contactLost) { rec.contactLost = true; alertMsg('Kein Hautkontakt – Gurt anfeuchten und fester anlegen'); navigator.vibrate?.([200, 100, 200]); }
      else if (!lost && rec.contactLost) { rec.contactLost = false; alertMsg(''); }
    }
  },
};
function setConnected(on) { $('disconnect').hidden = !on; $('lv-disconnect').hidden = !on; }

let lastStrap = null; // zuletzt verbundener Gurt: nicht jeder Browser kann getDevices()
const knownStrap = async () => (await PolarH10.remembered()) ?? lastStrap;
/** Verbunden gemeldet, aber seit über 10 s keine Daten (oder Verbindung verloren) */
const strapSilent = () => (dev?.silentMs?.() ?? 0) > 10000;
/**
 * Vor jedem Start: Gurt verbunden UND liefert Daten? Sonst frisch verbinden. Nach einer Messung bleibt die App verbunden;
 * nutzt danach eine andere App (z. B. Elite HRV) den Gurt, ist diese Verbindung oft tot, ohne dass ein Abbruch gemeldet wird.
 */
async function ensureStrap() {
  if (DEMO) { if (!dev) await connectDemo(); return true; }
  if (dev) {
    if (await dev.delivering()) return true;
    setConnected(false);
  }
  const running = !!dash;
  if (!(await connectReal())) return false;
  if (running) liveReconnected(); // Lücke im Live-Bild vermerken
  return true;
}
async function connectReal() {
  const known = useChooser ? null : await knownStrap();
  if (known) {
    handlers.status(`Verbinde mit ${known.name} …`);
    // Android bricht den ersten Versuch nach fremder Nutzung manchmal sofort ab: dann einmal wiederholen
    for (let i = 0; i < 2; i++) {
      const d = new PolarH10(handlers), t = Date.now();
      try { await d.connect(known, 8000); strapReady(d); return true; } catch { if (Date.now() - t > 4000) break; }
      await new Promise((r) => setTimeout(r, 500));
    }
    useChooser = true;
    handlers.status('Gurt nicht erreichbar. Gurt anfeuchten, anlegen und erneut „Messung starten“ tippen, um ihn auszuwählen.');
    return false;
  }
  // Der Auswahldialog gilt nur für einen Tipp: Ist der Gurt noch mit einer anderen App verbunden, fehlt er in der Liste,
  // der direkte Weg über den bekannten Gurt klappt aber.
  useChooser = false;
  const d = new PolarH10(handlers);
  try { await d.connect(); strapReady(d); return true; }
  catch (e) { bleHelp(e); return false; }
}
function strapReady(d) { dev = d; lastStrap = d.device; useChooser = false; if ($('ble-help')) $('ble-help').hidden = true; }
/** Verständliche Hilfe bei Bluetooth-Fehlern statt Browsertext */
function bleHelp(e) {
  const tips = '<ul><li>Gurt anfeuchten und anlegen: Er sendet nur mit Hautkontakt.</li><li>Bluetooth und Standort am Handy einschalten.</li><li>Andere Apps, die den Gurt nutzen (z. B. Elite HRV, Polar Beat), schließen.</li></ul>';
  const msg = !navigator.bluetooth ? '<b>Dieser Browser kann kein Bluetooth.</b> Bitte die App in Chrome auf Android öffnen.'
    : e.name === 'NotFoundError' ? `<b>Kein Gurt ausgewählt.</b> Steht der Polar H10 nicht in der Liste?${tips}Dann erneut „Messung starten“ tippen.`
    : e.name === 'NotAllowedError' || e.name === 'SecurityError' ? '<b>Bluetooth ist für diese Seite gesperrt.</b> In Chrome: Schloss-Symbol neben der Adresse → Berechtigungen → Bluetooth erlauben, dann erneut tippen.'
    : `<b>Verbindung fehlgeschlagen.</b>${tips}<span class="small muted">Technische Meldung: ${esc(e.message)}</span>`;
  handlers.status(e.name === 'NotFoundError' ? 'Kein Gurt ausgewählt.' : 'Verbindung fehlgeschlagen.');
  let box = $('ble-help'); if (!box) { box = document.createElement('div'); box.id = 'ble-help'; box.className = 'ble-help'; box.setAttribute('role', 'alert'); $('status').closest('p').after(box); }
  box.innerHTML = msg; box.hidden = false;
}
function demoOptions() {
  const p = (params.get('demo') || '').split(',');
  const o = Object.fromEntries(['pac', 'pvc', 'slow', 'contact', 'drop', 'stall'].map((k) => [k, p.includes(k)]));
  return {
    standAfter: params.has('standAfter') ? +params.get('standAfter') : null,
    dropFrameEvery: +params.get('demoDrop') || 0, speed: Math.max(1, +params.get('speed') || 1),
    pac: !!o.pac, pvc: !!o.pvc, slowBreath: !!o.slow, contactLoss: o.contact ? 40 : null, disconnectAt: o.drop ? 50 : null, stall: !!o.stall,
  };
}
async function connectDemo() { dev = new DemoH10(handlers, demoOptions()); await dev.connect(); }

$('disconnect').onclick = async () => { await dev?.disconnect(); dev = null; lastStrap = null; liveReset(); setConnected(false); handlers.status('Getrennt'); };
/**
 * Backup-Ordner-Erlaubnis aus dem Start-Tipp holen: Nach einem App-Neustart braucht Chrome (Android) für den Ordner wieder
 * eine Erlaubnis, und die gibt es nur aus einem Tipp. Ohne sie konnte das Backup am Ende der Messung nicht schreiben.
 * Nur wenn danach kein Gurt-Auswahldialog nötig ist (der braucht den Tipp selbst). Ablehnen ändert nichts an der Messung.
 */
async function ensureBackupPermission() {
  if (!S.autoBackup) return;
  try {
    if (!(await backup.backupState()).due) return; // heute wird nichts geschrieben
    if ((await backup.dirState()) !== 'prompt') return;
    if ((!dev || strapSilent()) && !DEMO && (useChooser || !(await knownStrap()))) return;
    await backup.requestDir();
  } catch { /* Messung geht trotzdem */ }
}
/** Tippen auf Beschwerden: „keine“ schließt die anderen aus */
function toggleStandSym(e) {
  const b = e.target.closest('[data-stand-sym]'); if (!b) return;
  const on = b.getAttribute('aria-pressed') !== 'true', all = [...b.parentElement.querySelectorAll('[data-stand-sym]')];
  if (on) for (const x of all) if ((b.dataset.standSym === 'keine') !== (x.dataset.standSym === 'keine')) x.setAttribute('aria-pressed', 'false');
  b.setAttribute('aria-pressed', String(on));
}
const readStandSym = (el, when) => [...el.querySelectorAll(`[data-stand-when="${when}"] [aria-pressed="true"]`)].map((b) => b.dataset.standSym);
document.addEventListener('click', toggleStandSym);
/** Vor jedem Stehtest: Regeln zeigen und Beschwerden vorher erfragen. → 'stand' | 'lie' | null (abgebrochen) */
function askStand() {
  const d = $('stand-dialog');
  $('stand-before').innerHTML = standSymChips('before');
  return new Promise((res) => {
    let r = null;
    $('stand-go').onclick = () => { r = 'stand'; d.close(); }; $('stand-lie').onclick = () => { r = 'lie'; d.close(); }; $('stand-cancel').onclick = () => d.close();
    d.onclose = () => res(r);
    d.showModal();
  });
}
let standBefore = null, starting = false;
/** Verbinden kann einige Sekunden dauern: weitere Tipps auf einen Startknopf solange ignorieren */
async function once(fn) { if (starting || rec) return; starting = true; try { await fn(); } finally { starting = false; } }
$('start').onclick = () => once(async () => {
  standBefore = null;
  if (S.mode === 'morgen' && S.morningStand) {
    const r = await askStand(); if (!r) return;
    if (r === 'lie') { S.morningStand = false; await store.setSetting('morningStand', false); } else standBefore = readStandSym($('stand-before'), 'before');
  }
  unlockAudio();
  await ensureBackupPermission();
  if (!(await ensureStrap())) return;
  await startRecording();
});


// ---------- Live-Dashboard (Puls, RMSSD, α1, Stressindex, EKG; Zwischenspeicher für Capture)
let dash = null, cbuf = null, liveSkip = true, lastHrBpm = null, liveStart = 0, alertTimer = null;
const ecgRingLive = new EcgRing(8);
function ensureLive() {
  if (dash) return;
  dash = new LiveDash(liveOpts()); cbuf = new CaptureBuffer(); liveSkip = true; liveStart = Date.now(); lastHrBpm = null;
}
function liveOpts() { return { alarm: !!S.liveAlarm, hrLimit: hrLimit(), alphaThreshold: Number(pv('walk.alpha1_threshold')) || 0.75 }; }
function liveReset() { dash = null; cbuf = null; liveSkip = true; lastHrBpm = null; }
function liveReconnected() { if (!dash) return; dash.gap(); cbuf.reconnected(); liveSkip = true; }
let lastLiveEcgTs = null;
function liveEcg(f, arrival) { if (f.ts === lastLiveEcgTs) return; lastLiveEcgTs = f.ts; ensureLive(); ecgRingLive.push(f.samples); cbuf.addEcg(f, arrival); }
function liveHr(m, arrival) {
  ensureLive();
  cbuf.addRr(m, arrival);
  if (m.hr) lastHrBpm = m.hr;
  if (liveSkip) { liveSkip = false; return; }
  if (!m.rr.length) return;
  for (const e of dash.feed(m.rr.map((r) => r / 1.024))) liveAlarm(e);
}
function liveAlarm(e) {
  if (rec) return; // während einer Aufnahme gelten deren eigene Hinweise
  const a = $('lv-alert');
  if (e.type === 'pulse') { navigator.vibrate?.([250, 100, 250]); a.textContent = `Puls ${Math.round(e.value)}/min über der Pulsgrenze ${hrLimit()}/min`; }
  else { navigator.vibrate?.([90, 110, 90, 110, 90]); a.textContent = `DFA α1 ${f2(e.value)} unter der Schwelle ${f2(liveOpts().alphaThreshold)}`; }
  a.hidden = false; clearTimeout(alertTimer); alertTimer = setTimeout(() => { a.hidden = true; }, 20000);
}
const LV_DESC = { hr: 'Puls, 10-s-Mittel', rmssd: 'RMSSD, Fenster 60 s, alle 5 s', alpha: 'DFA α1, Fenster 2 min, alle 20 s', si: 'Stressindex nach Baevsky, Fenster 5 min, alle 10 s', ecg: 'Roh-EKG 130 Hz, letzte 8 s' };
const LV_UNIT = { hr: '/min', rmssd: 'ms', alpha: '', si: '' };
const fInt = (v) => (v == null || !Number.isFinite(v) ? '–' : String(Math.round(v)));
const LIVE_CFG = dashConfig('ruhe');
$('lv-dash').innerHTML = dashHtml('lv-', LIVE_CFG);
// Zustand der Verlaufsanzeigen: Reiter „Live“ (gespeichert) und laufende Messung (nur für diese Messung)
let msCfg = null, msSt = { chart: 'hr', range: 300 };
const dashSt = (p) => (p === 'lv-' ? { chart: S.liveChart, range: S.liveRange } : msSt);
function syncDash(p, cfg) {
  const st = dashSt(p);
  for (const b of document.querySelectorAll(`#${p}tabs button`)) b.classList.toggle('on', b.dataset.c === st.chart);
  for (const b of document.querySelectorAll(`#${p}range button`)) b.classList.toggle('on', +b.dataset.r === +st.range);
  $(`${p}range`).hidden = st.chart === 'ecg';
}
function renderLive() {
  const d = $('lv-alarm'); d.checked = !!S.liveAlarm;
  $('lv-lage').value = S.liveLage;
  const o = liveOpts();
  $('lv-alarm-info').textContent = (o.hrLimit ? `Pulsgrenze ${o.hrLimit}/min` : 'Pulsgrenze nicht gesetzt (Mehr → Persönliche Einstellungen)') + `, α1-Schwelle ${f2(o.alphaThreshold)}.`;
  syncDash('lv-', LIVE_CFG);
  liveTick();
}
// Frühere gleichartige Messungen für Ø und Plus/Minus im Live-Bild: 'lv-' wie Ruhe, 'ms-' nach der laufenden Messung
const past = { 'lv-': {}, 'ms-': {} };
async function loadPast(p, cur) {
  past[p] = {};
  try { const { rows } = await loadRows(); if (p === 'lv-' || rec?.meta.id === cur.id) past[p] = livePast(rows, cur); } catch { /* ohne Vergleich weiter messen */ }
}
const loadLivePast = () => loadPast('lv-', { id: null, modus: 'ruhe', lage: S.liveLage, time: Infinity });
const liveVisible = () => !document.querySelector('[data-view="live"]').hidden;
/** Kacheln und Verlauf eines Live-Bildes (p = 'lv-' oder 'ms-') aus den laufenden Werten füllen */
function paintDash(p, cfg, st, hrLine = null) {
  const D = dash, set = (id, t) => { const e = document.getElementById(p + id); if (e) e.textContent = t; };
  const cls = (id, c) => { const e = document.getElementById(p + id); if (e) e.className = c; };
  if (!D) { if (cfg.kpis.length && $(`${p}hero`)) $(`${p}hero`).innerHTML = liveKpis(null, cfg.kpis, { p, lastHr: lastHrBpm, past: past[p] }); return; }
  const T = D.T, thr = D.o.alphaThreshold;
  if (cfg.kpis.length && $(`${p}hero`)) $(`${p}hero`).innerHTML = liveKpis(D, cfg.kpis, { p, thr, lastHr: lastHrBpm, first: { rmssd: DASH.rmssdFirst, alpha: DASH.alphaFirst, si: DASH.siFirst, hr: DASH.hrFirst },
    past: p === 'ms-' && rec?.meta.standAt != null ? {} : past[p] }); // im Stehen kein Vergleich: Der Ø stammt aus dem Liegen
  if (st.chart === 'ecg') { ecgTick(p); set('leg-l', LV_DESC.ecg); set('leg-r', '25 mm/s'); return; }
  const k = st.chart, pts = D.points(k, st.range), first = D.s[k].find((x) => x[1] != null)?.[0] ?? T;
  const T0 = Math.max(T - st.range, Math.min(first, T - 30));
  $(`${p}chart`).innerHTML = lineChartSvg(pts, T0, T, { cls: k, thr: k === 'alpha' ? thr : k === 'hr' ? hrLine : null, w: cardW() });
  set('leg-l', LV_DESC[k] + (k === 'hr' && hrLine ? `, Pulsgrenze ${hrLine}` : ''));
  const r = D.range(k, st.range); set('leg-r', r ? `min ${k === 'alpha' ? f2(r.min) : fInt(r.min)} · max ${k === 'alpha' ? f2(r.max) : fInt(r.max)} ${LV_UNIT[k]}` : '');
}
function liveTick() {
  if (!liveVisible()) return;
  $('lv-connect-box').hidden = !!dev && !strapSilent(); $('lv-main').hidden = !dev;
  if (!dev) return;
  paintDash('lv-', LIVE_CFG, dashSt('lv-'));
  const D = dash; if (!D) return;
  const set = (id, t) => { $(id).textContent = t; };
  const q = D.quality(); set('lv-q1', q.n ? `${q.pct.toFixed(1).replace('.', ',')} %` : '–'); set('lv-q2', D.gaps); set('lv-q3', fmtDur(Math.round((Date.now() - liveStart) / 1000)));
  const sec = cbuf.seconds();
  set('lv-cap-min', fmtDur(Math.floor(sec))); set('lv-buf-txt', fmtDur(Math.floor(sec))); $('lv-bufbar').style.width = `${Math.min(100, (sec / DASH.bufferS) * 100)}%`;
  $('lv-capture').disabled = sec < DASH.captureMinS; $('lv-capture').title = sec < DASH.captureMinS ? 'Mindestens 1 min nötig' : '';
}
/** Live-Bild in der laufenden Messung (hinter „Live anzeigen“; beim Gehen immer sichtbar) */
const msVisible = () => !!(rec && msCfg && !$('live').hidden);
function msTick() { if (msVisible()) paintDash('ms-', msCfg, msSt, msCfg.hrLine ? rec.meta.hrLimit || hrLimit() : null); }
function msSetup(protocol) {
  msCfg = dashConfig(protocol); msSt = { chart: 'hr', range: 300 };
  $('ms-dash').innerHTML = dashHtml('ms-', msCfg, { flat: true });
  syncDash('ms-', msCfg);
}
function ecgTick(p = 'lv-') {
  const sig = ecgRingLive.snapshot();
  $(`${p}chart`).innerHTML = ecgSvg(sig, showPeaks(sig), { w: cardW(), sec: 8 });
}
setInterval(liveTick, 1000);
setInterval(msTick, 1000);
setInterval(() => {
  if (liveVisible() && S.liveChart === 'ecg' && dev) ecgTick('lv-');
  if (msVisible() && msSt.chart === 'ecg') ecgTick('ms-');
}, 250);
document.addEventListener('click', async (e) => {
  const t = e.target.closest('.lv-tabs button'), r = e.target.closest('.lv-range button');
  const b = t || r; if (!b) return;
  const p = b.parentElement.dataset.p;
  if (p === 'lv-') {
    if (t) { S.liveChart = t.dataset.c; await store.setSetting('liveChart', S.liveChart); }
    if (r) { S.liveRange = +r.dataset.r; await store.setSetting('liveRange', S.liveRange); }
    renderLive();
  } else {
    if (t) msSt.chart = t.dataset.c;
    if (r) msSt.range = +r.dataset.r;
    syncDash('ms-', msCfg); msTick();
  }
});
$('lv-alarm').onchange = async () => { S.liveAlarm = $('lv-alarm').checked; await store.setSetting('liveAlarm', S.liveAlarm); dash?.set(liveOpts()); if (S.liveAlarm) navigator.vibrate?.(40); };
$('lv-lage').onchange = async () => { S.liveLage = $('lv-lage').value; loadLivePast(); await store.setSetting('liveLage', S.liveLage); };
$('lv-connect').onclick = () => once(async () => {
  unlockAudio();
  if (await ensureStrap()) renderLive();
});
$('lv-disconnect').onclick = () => $('disconnect').onclick();
/** Offene Aufnahme „Ruhe (offen)“ direkt aus dem Live-Bild, ohne Einschwingphase (die Person schaut schon zu) */
$('lv-rec').onclick = () => once(async () => {
  if (!dev) return;
  unlockAudio();
  await ensureBackupPermission();
  if (!(await ensureStrap())) return;
  const keep = { mode: S.mode, restMin: S.restMin, settle: S.settle, restPosture: S.restPosture };
  Object.assign(S, { mode: 'ruhe', restMin: 0, settle: 0, restPosture: S.liveLage });
  try { await renderHome(); await startRecording(); } finally { Object.assign(S, keep); }
});
/** Die letzten Minuten aus dem Zwischenspeicher als normale Aufnahme sichern („Ruhe (offen)“, Lage nachträglich änderbar) */
$('lv-capture').onclick = async () => {
  if (rec || !cbuf) return;
  const snap = cbuf.snapshot();
  if (!snap || snap.seconds < DASH.captureMinS) return;
  await ensureBackupPermission();
  const now = new Date();
  const meta = {
    id: crypto.randomUUID(), started: new Date(now.getTime() - snap.seconds * 1000).toISOString(), planned: 0, status: 'completed',
    device: dev?.name || '', appVersion: APP_VERSION, note: '', samples: snap.samples, rrCount: snap.rr.length, gaps: snap.gaps,
    missingSamples: snap.missingSamples, duplicates: 0, disconnects: snap.reconnects, reconnects: snap.reconnects, markers: 0,
    duration: snap.seconds, wallDuration: snap.seconds, battery: $('battery').textContent.replace(/^· /, ''),
    warnings: [`Capture aus dem Live-Zwischenspeicher (${fmtDur(Math.round(snap.seconds))} min); keine Einschwingphase`, ...snap.warnings],
    protocol: 'frei', mode: 'ruhe', settle: 0, standAt: null, background: [], demo: !!dev?.isDemo, fsEst: snap.fsEst, capture: true,
    patch: { posture: S.liveLage, context: autoContext(now.getHours()) },
  };
  $('lv-capture').disabled = true;
  try {
    await store.putMeta(meta);
    await store.putChunk({ recId: meta.id, n: 0, frames: snap.frames, rr: snap.rr, markers: [] });
  } catch (err) { banner(`Capture konnte nicht gespeichert werden: ${err.message}`); return; }
  navigator.vibrate?.(60);
  await afterRecording(meta);
};

// ---------- Messmodi
const VERB = { liegend: 'liegen', sitzend: 'sitzen', stehend: 'stehen' };
/** Protokoll in study_meta (kompatibel zu kardio_report.py) */
function protocolOf(mode) {
  if (mode === 'morgen') return S.morningStand ? 'stehtest' : 'ruhe';
  if (mode === 'aktivitaet') return S.activity === 'spaziergang' ? 'gehen' : 'aktivitaet';
  if (mode === 'atemuebung') return 'uebung';
  return Number(S.restMin) ? 'ruhe' : 'frei'; // Ruhe ohne feste Dauer = früheres „Frei“: nicht im Ruhe-Verlauf
}
function plan(mode) {
  const settle = Math.max(0, Math.min(120, Number(S.settle) || 0));
  const posture = mode === 'morgen' ? 'liegend' : S.restPosture;
  const settleP = settle ? [{ key: 'settle', dur: settle, label: `Einschwingen – ruhig ${VERB[posture] || 'liegen'}, normal atmen` }] : [];
  switch (mode) {
    case 'morgen': return [...settleP, { key: 'lie', dur: LIE_S, label: 'Liegend messen' },
      ...(S.morningStand ? [{ key: 'stand', dur: STAND_S, label: 'Ruhig stehen, an die Wand lehnen', stand: true }] : [])];
    case 'aktivitaet':
      if (S.activity === 'spaziergang') return [{ key: 'walk', dur: (Number(S.walkMin) || 0) * 60, label: 'Gehen', walk: true },
        { key: 'recovery', dur: RECOVERY_S, label: `Erholung – ruhig ${S.recoveryPosture === 'sitzend' ? 'sitzen' : 'stehen'}` }];
      return [{ key: 'activity', dur: 0, label: ACTIVITIES[S.activity] || 'Aktivität', activity: true }];
    case 'atemuebung': {
      const base = Math.round((Number(pv('breathing.baseline_min')) || 0) * 60);
      return [...(base ? [{ key: 'baseline', dur: base, label: 'Normal atmen – Ausgangswert' }] : []),
        { key: 'measure', dur: (Number(breathMin()) || 0) * 60, label: BREATH[S.breath].title, pacer: true }];
    }
    default: return [...settleP, { key: 'measure', dur: (Number(S.restMin) || 0) * 60, label: `Messung – ruhig ${VERB[posture] || 'liegen'}` }];
  }
}
function planText(mode) {
  const p = plan(mode), total = p.reduce((a, x) => a + x.dur, 0);
  if (mode === 'aktivitaet' && S.activity === 'spaziergang') return `Gehen ${p[0].dur ? fmtDur(p[0].dur) + ' min' : 'bis „Stehen bleiben“'} + Erholung 2 min · sofort losgehen`;
  if (mode === 'aktivitaet') return 'Läuft bis „Fertig“ · Puls sichtbar, Pulsgrenze und Taschenmodus wie beim Spaziergang';
  if (mode === 'atemuebung') {
    const m = p.at(-1), b = p.length > 1 ? `${fmtDur(p[0].dur)} min normal atmen, dann ` : '';
    return `${b}${BREATH[S.breath].title} (${perMin(S.breath).toFixed(1).replace('.', ',')} Atemzüge/min) · ${m.dur ? fmtDur(m.dur) + ' min' : 'offen'}${S.sound ? ' · mit Klangschale' : ''} · nicht in den Ruhe-Trends`;
  }
  const parts = p.map((x) => `${x.key === 'settle' ? 'Einschwingen' : x.key === 'lie' ? 'liegend' : x.key === 'stand' ? 'stehend' : 'Messung'} ${x.dur ? fmtDur(x.dur) : 'offen'}`);
  return `${parts.join(' + ')}${total && p.length > 1 && p.every((x) => x.dur) ? ` = ${fmtDur(total)} min` : ''}${mode === 'morgen' ? ' · liegend, morgens' : ''}`;
}

// ---------- Aufnahme
const FLUSH_MS = 3000;
/*
 * Zeitbasis = Gurtzeit. Android zählt den Tiefschlaf in performance.now() nicht mit; die Daten des Gurts kommen danach
 * gesammelt an. Deshalb beruhen Messdauer, Abläufe und Markierungen auf den Daten selbst:
 *   strapS()   EKG-Sample-Index / geschätzte Abtastrate, ohne EKG die Summe der RR-Abstände
 *   strapNow() strapS() plus die seit dem letzten Datenpaket vergangene Zeit nach Date.now(), höchstens 3 s (nur für Abläufe)
 * performance.now() nur für kurze Abstände in der Oberfläche; Wanduhr Date.now() zusätzlich als wall_duration_seconds.
 */
const MAX_EXTRAP_S = 3;
const wallS = (ms) => ms * (rec.speed || 1) / 1000; // Demo-Zeitraffer
function strapS() {
  if (rec.seq > 0) return rec.seq / (rec.fs || ECG_FS);
  return rec.tCum / 1000;
}
const lastPacketWall = () => Math.max(rec.lastEcgWall ?? 0, rec.lastRrWall ?? 0) || rec.wall0;
function strapNow() {
  const v = strapS() + Math.min(MAX_EXTRAP_S, wallS(Date.now() - lastPacketWall()));
  rec.lastNow = Math.max(rec.lastNow || 0, v);
  return rec.lastNow;
}
/** Position für eine Markierung: RR-Achse (t_ms) und EKG-Sample, je letzter Wert plus höchstens 3 s */
function markPos(label) {
  const now = Date.now();
  const dtRr = rec.lastRrWall != null ? wallS(now - rec.lastRrWall) : wallS(now - rec.wall0);
  const dtEcg = rec.lastEcgWall != null ? wallS(now - rec.lastEcgWall) : dtRr;
  const uncertain = rec.hiddenSincePacket || dtRr > MAX_EXTRAP_S || (rec.seq > 0 && dtEcg > MAX_EXTRAP_S) ? 1 : 0;
  return {
    t_ms: Math.round(rec.tCum + 1000 * Math.min(MAX_EXTRAP_S, dtRr)),
    ecg_sample: Math.round(rec.seq + (rec.fs || ECG_FS) * Math.min(MAX_EXTRAP_S, dtEcg)), label, uncertain,
  };
}
function addMarker(label) { const m = markPos(label); rec.markers.push(m); rec.meta.markers++; return m; }

async function startRecording() {
  if (rec) return;
  const mode = S.mode, protocol = protocolOf(mode);
  const phases = plan(mode);
  const planned = phases.every((p) => p.dur) ? phases.reduce((a, p) => a + p.dur, 0) : 0;
  const now = new Date();
  const ctx = readCtx($('ctx-form'), 'home');
  const walk = protocol === 'gehen', activity = protocol === 'aktivitaet';
  if (mode === 'morgen') { ctx.posture = 'liegend'; ctx.context ||= 'morgens'; }
  else if (mode === 'ruhe' || mode === 'atemuebung') ctx.posture = S.restPosture;
  else if (activity) ctx.posture = 'aktiv';
  ctx.context ||= autoContext(now.getHours()); // Tageszeit immer speichern
  if (walk) {
    ctx.posture = 'gehend';
    const route = ($('route')?.value ?? S.route ?? '').trim();
    if (route) ctx.route = route;
    S.route = route;
    S.routes = [route, ...S.routes.filter((r) => r !== route)].filter(Boolean).slice(0, 6);
    await store.setSetting('routes', S.routes); await store.setSetting('route', S.route);
  }
  // Der Stehtest ist kein Dauerprogramm: nach jedem Test wieder „nur liegend“
  if (protocol === 'stehtest') { if (standBefore?.length) ctx.stand_symptoms_before = standBefore; S.morningStand = false; await store.setSetting('morningStand', false); }
  standBefore = null;
  rec = {
    t0: performance.now(), wall0: Date.now(), fs: null, lastEcgWall: null, lastRrWall: null, hiddenSincePacket: false, speed: dev.speed || 1, seq: 0, lastTs: null, chunkN: 0, frames: [], rr: [], markers: [],
    rrIndex: 0, tCum: 0, lastRrArr: null, skipFirstRr: true, lastFlush: performance.now(), phases, phaseIdx: -1,
    reg: { n: 0, sx: 0, sy: 0, sxx: 0, sxy: 0, ts0: null },
    meta: {
      id: crypto.randomUUID(), started: now.toISOString(), planned, status: 'recording', device: dev.name, appVersion: APP_VERSION,
      note: ctx.note || '', samples: 0, rrCount: 0, gaps: 0, missingSamples: 0, duplicates: 0,
      disconnects: 0, reconnects: 0, markers: 0, duration: 0, battery: $('battery').textContent.replace(/^· /, ''), warnings: [],
      protocol, mode, settle: ['settle', 'baseline'].includes(phases[0]?.key) ? phases[0].dur : 0, standAt: null, background: [], patch: ctx, demo: !!dev.isDemo,
      ...(mode === 'aktivitaet' ? { activity: S.activity, hrLimit: hrLimit() } : {}),
      ...(mode === 'atemuebung' ? { breathing: S.breath, pacerInhale: inhaleExhale(S.breath).inhale, pacerExhale: inhaleExhale(S.breath).exhale, pacerStart: null } : {}),
      ...((walk || activity) && pv('display.live_alpha1_walk') ? { alpha1Threshold: Number(pv('walk.alpha1_threshold')), alpha1Alert: !!pv('walk.alpha1_alert') } : {}),
      ...(walk ? { walkEnd: null, recoveryPosture: S.recoveryPosture, plannedWalk: phases[0].dur || null } : {}),
    },
    walk: walk || activity ? { endEl: null, lim: { since: null, last: -Infinity }, limOpts: { delayS: Number(pv('walk.hr_limit_delay_s')) || 0, gapS: 60 * (Number(pv('walk.hr_limit_gap_min')) || 1) }, recent: [], activity } : null,
    breath: mode === 'atemuebung' ? { key: S.breath, last: null } : null,
    bp: protocol === 'stehtest' ? bpSetup(phases) : null,
    sw: protocol === 'stehtest' && dev.hasAcc ? swSetup(phases) : null,
  };
  if (rec.bp) rec.bp.last = await lastBp();
  await store.putMeta(rec.meta);
  $('ctx-form').dataset.ready = ''; // nach der Messung leer mit gemerkter Lage neu aufbauen
  await requestWakeLock();
  document.body.classList.add('recording');
  const live = !!rec.walk;
  msSetup(protocol);
  $('walk-past').hidden = true;
  loadPast('ms-', { id: rec.meta.id, modus: mode, protocol, lage: ctx.posture, atemuebung: rec.meta.breathing, time: Infinity });
  $('live').hidden = live ? false : S.blind; $('toggle-live').textContent = $('live').hidden ? 'Live anzeigen' : 'Live ausblenden';
  $('toggle-live').hidden = live;
  msTick();
  $('pacer').hidden = !rec.breath; $('pacer-dot').className = 'pacer-dot'; $('pacer-txt').textContent = phases[0].key === 'baseline' ? 'normal atmen' : 'gleich geht es los';
  $('breath-hint').hidden = !rec.breath;
  startLive({ protocol, mode });
  $('sound-toggle').hidden = !rec.breath; $('sound-toggle').textContent = S.sound ? 'Klang aus' : 'Klang an';
  $('skip-settle').hidden = phases[0]?.key !== 'settle';
  $('walk-panel').hidden = !live; $('walk-stop').hidden = false; $('walk-pause').hidden = !live; $('pocket-pause').hidden = !live;
  if (rec.walk) { rec.walk.paused = false; pauseUi(); } $('walk-hr').textContent = '–'; $('walk-hr').classList.remove('over');
  $('walk-stop').textContent = activity ? 'Fertig' : 'Stehen bleiben';
  $('pocket-stop-txt').textContent = `${activity ? 'Fertig' : 'Stehen bleiben'}: 2 s halten`;
  $('walk-limit').textContent = live ? (rec.meta.hrLimit ? `Pulsgrenze ${rec.meta.hrLimit}/min` : 'Keine Pulsgrenze eingestellt') + (ctx.route ? ` · ${ctx.route}` : '') : '';
  if (walk || activity) dev.notify?.('walk-start');
  alertMsg(''); $('stand-safe').hidden = true; $('stand-signal').hidden = true; $('stand-wait').hidden = true; $('bp-panel').hidden = !rec.bp; $('bp-entry').hidden = true; $('bp-list').innerHTML = ''; $('bp-open').hidden = !rec.bp;
  await go('measure');
  rec.timer = setInterval(tickRecording, 200);
}

function recordEcg(f, arrival) {
  const n = f.samples.length;
  let miss = 0;
  if (rec.lastTs !== null) {
    if (f.ts === rec.lastTs) { rec.meta.duplicates++; return; }
    const dt = Number(f.ts - rec.lastTs);
    if (dt < 0) rec.meta.warnings.push(`Zeitstempel springt zurück bei Sample ${rec.seq}`);
    else {
      const m = Math.round(dt * ECG_FS / 1e9) - n; // nominal 130 Hz; ±2 Samples Drift toleriert
      if (m > 2) { miss = m; rec.meta.gaps++; rec.meta.missingSamples += m; }
    }
  }
  rec.lastTs = f.ts;
  rec.seq += miss;
  // Abtastrate schätzen: Regression Polar-Zeitstempel (letztes Sample) über Sample-Index
  const g = rec.reg;
  if (g.ts0 === null) g.ts0 = f.ts;
  const x = rec.seq + n - 1, y = Number(f.ts - g.ts0) / 1e9;
  if (y >= 0) { g.n++; g.sx += x; g.sy += y; g.sxx += x * x; g.sxy += x * y; }
  rec.frames.push({ seq: rec.seq, ts: f.ts.toString(), miss, arr: +(arrival - rec.t0).toFixed(1), s: f.samples });
  rec.seq += n; rec.meta.samples += n;
  rec.lastEcgWall = Date.now(); rec.hiddenSincePacket = false;
  if (g.n % 20 === 0) rec.fs = estimateFs(g) || rec.fs;
}
export function estimateFs(g) {
  if (!g || g.n < 20) return null;
  const slope = (g.n * g.sxy - g.sx * g.sy) / (g.n * g.sxx - g.sx * g.sx);
  const fs = 1 / slope;
  return Number.isFinite(fs) && fs > 120 && fs < 140 ? Math.round(fs * 1000) / 1000 : null;
}

function recordHr(m, arrival) {
  if (rec.skipFirstRr) { rec.skipFirstRr = false; return; } // erste Notification kann RR von vor dem Start enthalten
  for (const raw of m.rr) {
    const ms = raw / 1.024; rec.tCum += ms;
    if (rec.walk) { rec.walk.recent.push([rec.tCum, 60000 / ms]); if (rec.walk.recent.length > 60) rec.walk.recent.shift(); }
    rec.rr.push([rec.rrIndex++, Math.round(rec.tCum), raw, ms.toFixed(2), m.hr, '0x' + m.flags.toString(16).padStart(2, '0'),
      m.contactSupported, m.contactDetected, (arrival - rec.t0).toFixed(1)]);
  }
  if (m.rr.length) { rec.lastRrArr = arrival; rec.lastRrWall = Date.now(); rec.hiddenSincePacket = false; rec.live?.postMessage({ type: 'rr', rr: m.rr.map((r) => r / 1.024) }); }
  rec.meta.rrCount = rec.rrIndex;
}

async function flush() {
  const r = rec;
  if (!r || (!r.frames.length && !r.rr.length && !r.markers.length)) return;
  const c = { recId: r.meta.id, n: r.chunkN, frames: r.frames, rr: r.rr, markers: r.markers };
  r.frames = []; r.rr = []; r.markers = [];
  r.meta.fsEst = estimateFs(r.reg);
  r.fs = r.meta.fsEst || r.fs;
  r.meta.duration = strapS();
  r.meta.wallDuration = wallS(Date.now() - r.wall0);
  try {
    await store.putChunk(c);
    r.chunkN++;
  } catch (e) {
    // nichts verwerfen: Daten zurücklegen, beim nächsten Versuch mit derselben Nummer speichern
    r.frames = c.frames.concat(r.frames); r.rr = c.rr.concat(r.rr); r.markers = c.markers.concat(r.markers);
    storageProblem(e);
    throw e;
  }
  await store.putMeta(r.meta);
  if (r.storeError) { r.storeError = null; alertMsg(''); }
}
/** Speichern schlägt fehl (z. B. Speicher voll): deutlich melden, Messung läuft weiter, Daten bleiben im Arbeitsspeicher */
function storageProblem(e) {
  if (!rec) return;
  rec.storeError = e;
  const full = e?.name === 'QuotaExceededError' || /quota|space|voll/i.test(e?.message || '');
  alertMsg(full ? 'Speicher voll: Die Messung kann gerade nicht gespeichert werden. Bitte Platz schaffen (alte Aufnahmen sichern und löschen) und die Messung bald beenden; die App versucht es weiter.'
    : `Speichern fehlgeschlagen (${e?.message || e}). Die App versucht es weiter; bitte die Messung bald beenden.`);
  navigator.vibrate?.([300, 100, 300]);
}

function phaseAt(el) {
  let acc = 0;
  for (let i = 0; i < rec.phases.length; i++) {
    const p = rec.phases[i];
    if (!p.dur || el < acc + p.dur) return { i, p, start: acc, left: p.dur ? acc + p.dur - el : null };
    acc += p.dur;
  }
  return null;
}

/** Sekunde ab Aufnahmebeginn auf der RR-Zeitachse t_ms: letzter Schlag + seitdem vergangene Zeit */
function rrAxisNow() {
  return Math.round(markPos('').t_ms / 100) / 10;
}
/** Mittel des Pulses über die letzten 10 s (RR-Zeitachse) */
function hr10() {
  const r = rec.walk.recent; if (!r.length) return null;
  const tEnd = r[r.length - 1][0], sel = r.filter(([t]) => t > tEnd - 10000);
  return sel.reduce((a, [, h]) => a + h, 0) / sel.length;
}
async function tickWalk(el) {
  const w = rec.walk, walkDur = rec.phases[0].dur;
  let label, left;
  if (w.activity) { label = rec.phases[0].label; left = null; }
  else if (w.endEl == null) {
    if (walkDur && strapS() >= walkDur) { walkStop(true); return; }
    label = 'Gehen'; left = walkDur ? walkDur - el : null;
  } else {
    left = Math.max(0, RECOVERY_S - (el - w.endEl));
    if (strapS() - w.endEl >= RECOVERY_S) { endSignal(); await stopRecording('completed'); return; }
    label = rec.phases[1].label;
  }
  if ($('phase').textContent !== label) $('phase').textContent = label;
  if (w.paused && w.endEl == null) label = 'Pause';
  const cd = left != null ? fmtDur(Math.ceil(left)) : fmtDur(el);
  $('countdown').textContent = cd;
  $('pocket-info').textContent = `${label} · ${cd}${w.strap ? ' · Gurt prüfen' : ''}`;
  const total = walkDur ? walkDur + RECOVERY_S : (w.endEl != null ? w.endEl + RECOVERY_S : 0);
  $('progress').value = total ? Math.min(1, el / total) : 0; $('progress').hidden = !total;
  const h = hr10(), lim = rec.meta.hrLimit;
  $('walk-hr').textContent = h ? Math.round(h) : '–';
  const ph = past['ms-'].hr, pa = past['ms-'].alpha, wp = $('walk-past');
  wp.hidden = !ph?.length || w.endEl != null; // in der Erholung passt der Ø des Gehens nicht
  if (!wp.hidden) { const mean = (x) => x.reduce((s, y) => s + y, 0) / x.length; wp.textContent = (h ? `Puls ${pastText(ph, h)}` : '') + (pa?.length && pv('display.live_alpha1_walk') ? `${h ? ' · ' : ''}DFA α1 Ø ${f2(mean(pa))}` : ''); }
  const over = !!(lim && h && h > lim && w.endEl == null);
  $('walk-hr').classList.toggle('over', over);
  if (limitAlertStep(w.lim, el, over, w.limOpts)) { navigator.vibrate?.(250); addMarker('alarm_puls'); }
}
/** Pause unterwegs: Marker pause_start / pause_end; gesetzte Pausen haben in der Auswertung Vorrang vor der automatischen Erkennung */
function walkPause(force = null) {
  const w = rec?.walk;
  if (!w || w.endEl != null) return;
  const on = force ?? !w.paused;
  if (on === !!w.paused) return;
  w.paused = on;
  addMarker(on ? 'pause_start' : 'pause_end');
  if (force == null) navigator.vibrate?.(on ? 60 : [60, 80, 60]);
  pauseUi();
}
function pauseUi() {
  const p = !!rec?.walk?.paused;
  $('walk-pause').textContent = p ? 'Weiter' : 'Pause';
  $('walk-pause').classList.toggle('active', p);
  $('pocket-pause-txt').textContent = `${p ? 'Weiter' : 'Pause'}: 2 s halten`;
}
function walkStop(auto) {
  if (!rec?.walk || rec.walk.endEl != null) return;
  walkPause(false); // eine laufende Pause endet mit dem Stehenbleiben bzw. „Fertig“
  if (rec.walk.activity) { navigator.vibrate?.(150); stopRecording('completed'); return; }
  rec.walk.endEl = strapNow();
  rec.meta.walkEnd = rrAxisNow();
  addMarker('Stehen bleiben');
  rec.live?.postMessage({ type: 'set', opts: { walkEnd: rec.meta.walkEnd } });
  dev?.notify?.('walk-stop');
  navigator.vibrate?.(auto ? [500, 200, 500, 200, 500] : 150);
  if (auto) beep();
  $('walk-stop').hidden = true; $('walk-pause').hidden = true; $('pocket-pause').hidden = true;
  $('walk-hr').classList.remove('over');
}

async function tickRecording() {
  if (!rec) return;
  const el = strapNow();
  if (rec.walk) {
    await tickWalk(el);
    if (!rec) return;
    $('recinfo').textContent = `${fmtDur(el)} · ${rec.meta.rrCount} Herzschläge · Lücken ${rec.meta.gaps}`;
    return flushIfDue();
  }
  if (rec.sw && !rec.sw.done && standWait(el)) return flushIfDue();
  // feste Dauer endet, wenn die Gurtzeit (ohne Hochrechnung) sie erreicht
  if (rec.meta.planned && strapS() >= rec.meta.planned) {
    // Blutdruck, der gerade gemessen oder eingetragen wird (z. B. „nach 10 min“ bei 9:30), nicht abschneiden: kurz weiterlaufen lassen
    const b = rec.bp, pl = rec.meta.planned;
    if (b && strapS() < pl + BP_GRACE_S && (b.open?.measured || b.open?.min >= 10 || b.items.some((x) => x.state === 'wait' && x.due <= pl))) {
      if (!rec.endHold) { rec.endHold = true; endSignal(); $('phase').textContent = 'Test fertig – Blutdruck noch eintragen'; $('progress').value = 1; }
      $('countdown').textContent = '0:00';
      $('recinfo').textContent = `${fmtDur(el)} · ${rec.meta.rrCount} Herzschläge · Lücken ${rec.meta.gaps}`;
      bpTick(el);
      return flushIfDue();
    }
    if (!rec.endHold) endSignal();
    await stopRecording('completed'); return;
  }
  const ph = phaseAt(Math.min(el, rec.meta.planned ? rec.meta.planned - 0.01 : el));
  if (!ph) { endSignal(); await stopRecording('completed'); return; }
  if (ph.i !== rec.phaseIdx) {
    rec.phaseIdx = ph.i;
    $('phase').textContent = ph.p.label;
    if (ph.p.stand) { $('stand-safe').hidden = false; standSignal(); }
    if (ph.i > 0) navigator.vibrate?.(120);
  }
  $('countdown').textContent = ph.left != null ? fmtDur(Math.ceil(ph.left)) : fmtDur(el);
  $('progress').value = rec.meta.planned ? Math.min(1, el / rec.meta.planned) : 0; $('progress').hidden = !rec.meta.planned;
  $('recinfo').textContent = `${fmtDur(el)}${rec.meta.planned ? ' / ' + fmtDur(rec.meta.planned) : ''} · ${rec.meta.rrCount} Herzschläge · Lücken ${rec.meta.gaps}`;
  $('skip-settle').hidden = ph.p.key !== 'settle';
  if (ph.p.pacer) pacer(el - ph.start);
  if (rec.bp) bpTick(el);
  return flushIfDue();
}
async function flushIfDue() {
  if (performance.now() - rec.lastFlush > FLUSH_MS && !rec.flushing) {
    rec.lastFlush = performance.now(); rec.flushing = true;
    try { await flush(); } catch (e) { log('Speichern fehlgeschlagen: ' + e.message); } finally { if (rec) rec.flushing = false; }
  }
}

// ---------- Version und Update prüfen (Service Worker)
/** Name des aktuellen App-Caches („v54“), nach der höchsten Nummer */
async function swCacheName() {
  try {
    const ks = (await caches.keys()).filter((k) => k.startsWith('ekg-logger-v'));
    return ks.sort((a, b) => Number(a.slice(12)) - Number(b.slice(12))).pop()?.slice(11) ?? null;
  } catch { return null; }
}
const canSw = 'serviceWorker' in navigator && location.protocol !== 'file:';
let swError = null; // letzter Grund, warum das Einrichten gescheitert ist
if (canSw) {
  navigator.serviceWorker.addEventListener('message', (e) => { if (e.data?.swError) swError = e.data.swError; });
  navigator.serviceWorker.startMessages?.();
}
/** Service Worker einrichten; true, sobald er läuft. Unabhängig vom Rest des Starts, damit ein Fehler dort Updates nicht verhindert. */
async function setupSw() {
  swError = null;
  try {
    const reg = await navigator.serviceWorker.register('sw.js');
    const w = reg.installing || reg.waiting;
    if (w && !reg.active) await new Promise((res) => {
      const t = setTimeout(res, 30000), check = () => { if (w.state === 'activated' || w.state === 'redundant') { clearTimeout(t); res(); } };
      w.addEventListener('statechange', check); check();
    });
    if (reg.active) return true;
    // die Meldung des Service Workers kommt oft erst kurz nach dem Verwerfen an
    for (let i = 0; i < 15 && !swError; i++) await new Promise((res) => setTimeout(res, 200));
    if (!swError && w?.state !== 'redundant') swError = { name: 'Zeit', message: 'dauert ungewöhnlich lange' };
    if (!swError) await caches.open('ekg-logger-probe').then((c) => c.put('probe', new Response(new Uint8Array(1200000)))).catch((e) => { swError = { name: e.name, message: e.message }; });
    await caches.delete('ekg-logger-probe').catch(() => {});
  } catch (e) { swError ??= { name: e.name, message: e.message }; }
  return false;
}
function swErrorText() {
  const e = swError || { message: 'kein Grund gemeldet' }, all = `${e.name} ${e.message}`;
  if (/quota/i.test(all)) return 'Der Speicher reicht nicht. Bitte auf dem Handy Platz schaffen und noch einmal prüfen.';
  if (e.bad?.length) return `Diese Dateien kamen nicht an: ${e.bad.slice(0, 5).join(', ')}. Häufige Ursache: Werbeblocker, privates DNS oder schlechte Verbindung.`;
  if (e.name === 'SecurityError' || e.name === 'NotSupportedError') return `Der Browser erlaubt es hier nicht. Bitte in Chrome (nicht im Inkognito-Tab) öffnen und Cookies für diese Seite erlauben. (${e.message})`;
  return `${navigator.onLine ? '' : 'Keine Internetverbindung. '}Grund: ${e.message}`;
}
async function checkUpdate() {
  const st = $('update-status'), btn = $('update-check');
  const say = (t) => { st.textContent = t; };
  if (!canSw) return say('Kein Service Worker in dieser Umgebung: keine Update-Prüfung möglich.');
  btn.disabled = true; say('Prüfe …');
  try {
    let reg = await navigator.serviceWorker.getRegistration();
    if (!reg?.active) {
      say('Offline-Version wird eingerichtet …');
      if (!(await setupSw())) return say(`Die Offline-Version ließ sich nicht einrichten. ${swErrorText()} Mit Internet läuft die App trotzdem in der neuesten Version (hier ${APP_VERSION}); deine Daten sind davon nicht betroffen.`);
      reg = await navigator.serviceWorker.getRegistration();
    }
    const before = await swCacheName();
    await reg.update();
    const w = reg.installing || reg.waiting;
    if (w && w.state !== 'activated') {
      await new Promise((res) => {
        const t = setTimeout(res, 20000);
        w.addEventListener('statechange', () => { if (w.state === 'activated' || w.state === 'redundant') { clearTimeout(t); res(); } });
      });
    }
    const after = await swCacheName(), time = new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    $('ver-cache').textContent = after || '–';
    if (before && after && after !== before) {
      say(`Neue Version geladen (${after}, vorher ${before}). Zum Übernehmen neu laden${rec ? ' – erst nach der laufenden Messung' : ''}.`);
      $('update-reload').hidden = false; $('update-reload').disabled = !!rec;
    } else say(`Aktuell: Version ${APP_VERSION}, Stand ${after || '–'} (geprüft ${time}).`);
  } catch { say('Keine Verbindung: Update konnte nicht geprüft werden.'); } finally { btn.disabled = false; }
}
$('update-check').onclick = () => checkUpdate();
$('update-reload').onclick = () => { if (!rec) location.reload(); };

// ---------- Stehtest: Start beim Aufstehen (Bewegungssensor), wenn die Liegezeit um ist
function swSetup(phases) {
  const lieIdx = phases.findIndex((p) => p.key === 'lie'), lieStart = phases.slice(0, lieIdx).reduce((a, p) => a + p.dur, 0);
  return { lieIdx, lieStart, lieEnd: lieStart + phases[lieIdx].dur, det: new StandDetector(), waiting: false, done: false, auto: false, manual: false, waitSince: 0 };
}
/** true: noch liegend, auf das Aufstehen warten. Nach der Liegezeit wird die Liegephase so lange verlängert, bis der Gurt Bewegung meldet. */
function standWait(el) {
  const sw = rec.sw;
  if (el < sw.lieEnd) return false;
  if (!sw.waiting) {
    sw.det.arm();
    if (!sw.det.armed) return true; // erst Daten abwarten
    sw.waiting = true; sw.waitSince = el; rec.meta.planned = 0;
    $('stand-safe').hidden = false; $('stand-wait').hidden = false; $('stand-wait-warn').hidden = true; $('progress').hidden = true;
    $('phase').textContent = 'Liegen – warte auf das Aufstehen';
    navigator.vibrate?.([120, 80, 120]);
  }
  if (!sw.det.triggered && !sw.manual) {
    $('countdown').textContent = fmtDur(el);
    $('stand-wait-warn').hidden = !(el - sw.waitSince > 8 && sw.det.n < 50);
    $('recinfo').textContent = `${fmtDur(el)} · ${rec.meta.rrCount} Herzschläge · Lücken ${rec.meta.gaps}`;
    if (rec.bp) bpTick(el);
    return true;
  }
  // Aufstehen erkannt: der Stehtest beginnt mit der Bewegung (nicht vor Ende der Liegezeit)
  const ago = sw.manual ? 0 : sw.det.onsetAgo(), onsetEl = Math.max(sw.lieEnd, el - ago);
  sw.done = true; sw.auto = !sw.manual; sw.ago = el - onsetEl; sw.onsetAxis = rrAxisNow() - sw.ago;
  rec.phases[sw.lieIdx].dur = onsetEl - sw.lieStart;
  rec.meta.planned = rec.phases.reduce((a, p) => a + p.dur, 0);
  if (rec.bp) for (const it of rec.bp.items) if (it.from === 'stand' && it.state === 'wait') it.due = onsetEl + it.lead;
  if (onsetEl - sw.lieStart > 330) rec.meta.warnings.push(`Liegephase ${fmtDur(Math.round(onsetEl - sw.lieStart))} min statt 5 min: Stehtest erst nach ${sw.manual ? 'Tippen' : 'erkannter Bewegung'} gestartet`);
  $('stand-wait').hidden = true;
  return false;
}
$('stand-now').onclick = () => { if (rec?.sw && rec.sw.waiting) rec.sw.manual = true; };

// ---------- Blutdruck im Stehtest
/** Walze: Werte lo…hi untereinander, Einrasten in der Mitte; Wert = Eintrag in der Mitte (auch als data-value, für Tests) */
const WH = 44;
function wheelInit(id, lo, hi) {
  const el = $(id); el.dataset.lo = lo; el.dataset.hi = hi;
  el.innerHTML = '<div class="pad"></div>' + Array.from({ length: hi - lo + 1 }, (_, i) => `<div>${lo + i}</div>`).join('') + '<div class="pad"></div>';
  el.addEventListener('scroll', () => { el.dataset.value = wheelGet(id); });
  el.addEventListener('keydown', (e) => { const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0; if (d) { e.preventDefault(); wheelSet(id, wheelGet(id) + d); } });
}
const wheelGet = (id) => { const el = $(id); return Math.max(+el.dataset.lo, Math.min(+el.dataset.hi, +el.dataset.lo + Math.round(el.scrollTop / WH))); };
const wheelSet = (id, v) => { const el = $(id); v = Math.max(+el.dataset.lo, Math.min(+el.dataset.hi, v)); el.scrollTop = (v - +el.dataset.lo) * WH; el.dataset.value = v; };
wheelInit('bp-sys', BP_MIN.sys, BP_MIN.sysMax); wheelInit('bp-dia', BP_MIN.dia, BP_MIN.diaMax);
/** Zeitplan: Abfragezeit in Gurtsekunden; liegend relativ zum Beginn der Liegephase, sonst zum Aufstehen */
function bpSetup(phases) {
  const lie = phases.findIndex((p) => p.key === 'lie'), lieStart = phases.slice(0, lie).reduce((a, p) => a + p.dur, 0);
  const standStart = phases.slice(0, phases.findIndex((p) => p.stand)).reduce((a, p) => a + p.dur, 0);
  return { items: BP_PLAN.map((b) => ({ ...b, due: (b.from === 'lie' ? lieStart : standStart) + b.lead, state: 'wait' })), open: null, last: null };
}
/** letzter eingetragener Wert (jüngste Messung mit Blutdruck), sonst 120/80 */
async function lastBp() {
  try {
    const m = (await store.allMeta()).filter((x) => x.bp?.length && !x.deleted_at).sort((a, b) => String(b.started).localeCompare(String(a.started)))[0];
    const v = m?.bp.at(-1); if (v) return { sys: v.sys, dia: v.dia };
  } catch { /* ohne Vorgabe */ }
  return { sys: 120, dia: 80 };
}
/** Liste aller Empfehlungen: offen / jetzt / Wert / ausgelassen; der aktuelle Eintrag ist hervorgehoben und darunter geöffnet */
function bpRender() {
  const b = rec?.bp; if (!b) return;
  $('bp-list').innerHTML = b.items.map((x) => {
    const v = (rec.meta.bp || []).find((r) => r.label === x.label && r.min === x.min);
    const st = x.state === 'open' ? ['now', 'jetzt messen'] : x.state === 'done' ? ['done', v ? `${v.sys}/${v.dia} mmHg` : 'gespeichert'] : x.state === 'skipped' ? ['skipped', 'ausgelassen'] : ['', 'offen'];
    return `<li class="${st[0]}"><span>${esc(x.label)}</span><span>${st[1]}</span></li>`;
  }).join('');
}
/** Empfehlung zeigen (Schritt 1): erst nach „Gemessen“ (Marker) kommt die Eingabe (Schritt 2) */
function bpOpen(item) {
  const b = rec.bp; b.open = item; item.state = 'open'; item.measured = false;
  $('bp-label').textContent = item.label; $('bp-step1').hidden = false; $('bp-step2').hidden = true; $('bp-entry').hidden = false;
  bpRender();
  navigator.vibrate?.([400, 150, 400]); beep(); // von selbst: Ton und Vibration
  $('bp-panel').scrollIntoView?.({ block: 'nearest' });
}
function bpMeasured() {
  const b = rec?.bp, it = b?.open; if (!it || it.measured) return;
  it.measured = true; it.t = Math.round(strapS());
  addMarker(`Blutdruck ${it.label}`);
  const v = b.last || { sys: 120, dia: 80 };
  $('bp-step1').hidden = true; $('bp-step2').hidden = false;
  wheelSet('bp-sys', v.sys); wheelSet('bp-dia', v.dia); // erst nach dem Einblenden, sonst bleibt die Walze oben
  navigator.vibrate?.(40);
}
/** Nächste fällige Empfehlung öffnen; Hinweiszeile mit Countdown */
function bpTick(el) {
  const b = rec.bp, waiting = rec.sw && !rec.sw.done;
  $('bp-panel').hidden = false;
  const pend = b.items.filter((x) => x.state === 'wait' && !(waiting && x.from === 'stand')), due = pend.find((x) => el >= x.due);
  if (!b.open) {
    const nx = pend[0];
    $('bp-next').textContent = nx ? `Nächste Empfehlung: ${nx.label}, in ${fmtDur(Math.max(0, Math.ceil(nx.due - el)))}` : waiting ? 'Weitere Empfehlungen kommen nach dem Aufstehen.' : 'Keine weitere Empfehlung.';
  } else $('bp-next').textContent = '';
  if (!b.rendered) { b.rendered = true; bpRender(); }
  if (!due) return;
  if (b.open?.measured) return; // Wert wird gerade eingetragen: die nächste Empfehlung kommt danach
  if (b.open) { b.open.state = 'skipped'; b.open = null; } // nicht gemessen und die nächste ist fällig: gilt als ausgelassen
  bpOpen(due);
}
async function bpClose(save) {
  const b = rec?.bp; if (!b?.open) return;
  const it = b.open;
  if (save) {
    const sys = wheelGet('bp-sys'), dia = wheelGet('bp-dia');
    if (!(sys > dia)) { banner('Systolisch muss größer sein als diastolisch.'); return; }
    banner('');
    it.state = 'done'; b.last = { sys, dia };
    rec.meta.bp ??= []; rec.meta.bp.push({ min: it.min, label: it.label, sys, dia, t: it.t ?? Math.round(strapS()) });
    try { await store.putMeta(rec.meta); } catch (e) { log('Blutdruck konnte nicht gespeichert werden: ' + e.message); }
  } else it.state = 'skipped';
  b.open = null; $('bp-entry').hidden = true; bpRender();
}
$('bp-done').onclick = bpMeasured;
$('bp-save').onclick = () => bpClose(true);
$('bp-skip').onclick = () => bpClose(false);
$('bp-drop').onclick = () => bpClose(false);
/** manuell: nächste offene Abfrage jetzt, sonst zusätzlicher Wert */
$('bp-open').onclick = () => {
  const b = rec?.bp; if (!b || b.open) return;
  const next = b.items.find((x) => x.state === 'wait');
  if (next) return bpOpen(next);
  const sinceStand = rec.meta.standAt != null ? strapS() - rec.meta.standAt : null;
  const extra = { min: sinceStand != null ? Math.max(0, Math.round(sinceStand / 60)) : 0, label: sinceStand != null ? `zusätzlich bei ${fmtDur(Math.round(sinceStand))} Stehen` : 'zusätzlich', state: 'wait' };
  b.items.push(extra); bpOpen(extra);
};

// ---------- Live-Werte (Worker live-worker.js, nur Anzeige)
function startLive({ protocol }) {
  const rmssd = (protocol === 'frei' && !!pv('display.live_rmssd_free')) || (protocol === 'uebung' && !!pv('display.live_rmssd_exercise'));
  const alpha = (protocol === 'gehen' || protocol === 'aktivitaet') && !!pv('display.live_alpha1_walk');
  const breathing = protocol === 'uebung';
  $('live-vals').hidden = !rmssd && !breathing; $('lv-rmssd-box').hidden = !rmssd; $('lv-hub-box').hidden = !breathing;
  $('lv-alpha').hidden = !alpha;
  $('lv-alpha-val').textContent = '–'; $('lv-alpha-state').textContent = alpha ? 'sammelt …' : ''; $('lv-alpha').classList.remove('below', 'stale');
  $('lv-alpha-thr').textContent = alpha ? `Schwelle ${f2(Number(pv('walk.alpha1_threshold')))}` : '';
  $('lv-rmssd').textContent = '–'; $('lv-rmssd').classList.remove('stale'); $('lv-note').textContent = rmssd ? 'sammelt …' : '';
  $('lv-first').textContent = ''; $('lv-spark').innerHTML = ''; $('lv-hub').textContent = '–'; $('lv-hub-base').textContent = '';
  // Gehen und Aktivität: Gurtkontakt immer prüfen (Hinweis „Gurt prüfen“), auch ohne Live-α1
  const strap = protocol === 'gehen' || protocol === 'aktivitaet';
  $('walk-strap').hidden = true;
  if (!rmssd && !alpha && !breathing && !strap) return;
  const w = new Worker(new URL('./live-worker.js', import.meta.url), { type: 'module' });
  rec.live = w; rec.liveR = [];
  w.onmessage = (e) => onLive(e.data);
  w.postMessage({ type: 'start', opts: { rmssd, alpha, strap, alphaThreshold: Number(pv('walk.alpha1_threshold')), alphaAlert: !!pv('walk.alpha1_alert'), walkEnd: null, pacer: null } });
}
const f1 = (v) => (v == null || !Number.isFinite(v) ? '–' : v.toFixed(1).replace('.', ','));
const f2 = (v) => (v == null || !Number.isFinite(v) ? '–' : v.toFixed(2).replace('.', ','));
function onLive(d) {
  if (!rec) return;
  if (d.type === 'baseline') { rec.hubBase = d.value; $('lv-hub-base').textContent = d.value != null ? `vorher ${f1(d.value)}` : ''; return; }
  for (const e of d.events) {
    if (e.type === 'collect') {
      if (e.what === 'rmssd') $('lv-note').textContent = `sammelt … noch ${e.left} s`;
      else $('lv-alpha-state').textContent = `sammelt … noch ${e.left} s`;
    } else if (e.type === 'rmssd') {
      $('lv-rmssd').textContent = e.value != null ? Math.round(e.value) : '–';
      $('lv-rmssd').classList.toggle('stale', !e.valid);
      $('lv-note').textContent = e.checkStrap ? 'Gurt prüfen (anfeuchten, Sitz)' : e.valid ? '' : 'zu viele Störungen in dieser Minute';
      if (e.first) $('lv-first').textContent = `zu Beginn ${Math.round(e.first.value)} ms`;
      rec.liveR.push({ T: e.T, v: e.valid ? e.value : null });
      $('lv-spark').innerHTML = sparkline(rec.liveR.filter((x) => x.T > e.T - 300));
    } else if (e.type === 'alpha') {
      const el = $('lv-alpha');
      $('lv-alpha-val').textContent = f2(e.value);
      $('lv-alpha-state').textContent = !e.valid ? 'ungültig (Störungen)' : e.below ? 'unter der Schwelle' : 'über der Schwelle – keine Entwarnung';
      el.classList.toggle('stale', !e.valid); el.classList.toggle('below', !!e.below);
      if (e.alert) { navigator.vibrate?.([90, 110, 90, 110, 90]); addMarker('alarm_alpha1'); }
    } else if (e.type === 'strap') {
      if (rec.walk) rec.walk.strap = e.checkStrap;
      $('walk-strap').hidden = !e.checkStrap;
    } else if (e.type === 'hub') {
      if (e.mean3 != null) $('lv-hub').textContent = f1(e.mean3);
    }
  }
}
/** kleiner Verlauf der letzten 5 Minuten, ohne Farbe für gut oder schlecht */
function sparkline(pts) {
  const v = pts.filter((p) => p.v != null);
  if (v.length < 2) return '';
  const w = 160, h = 36, t0 = pts[0].T, t1 = Math.max(pts.at(-1).T, t0 + 60);
  const lo = Math.min(...v.map((p) => p.v)), hi = Math.max(...v.map((p) => p.v)), span = Math.max(hi - lo, 20);
  const X = (t) => ((t - t0) / (t1 - t0)) * (w - 4) + 2, Y = (x) => h - 3 - ((x - lo) / span) * (h - 6);
  const d = v.map((p, i) => `${i ? 'L' : 'M'}${X(p.T).toFixed(1)},${Y(p.v).toFixed(1)}`).join('');
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-label="RMSSD der letzten 5 Minuten"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>`;
}

/** Atem-Taktgeber: Kreis wächst beim Einatmen, schrumpft beim Ausatmen; Klangschale bei jedem Wechsel */
function pacer(t) {
  const b = rec.breath;
  if (rec.meta.pacerStart == null) {
    // Taktgeber startet: Gurtzeit auf der RR-Achse, Marker takt_start, Live-Puls-Hub ab hier
    const m = addMarker('takt_start');
    rec.meta.pacerStart = Math.round(m.t_ms) / 1000;
    rec.live?.postMessage({ type: 'set', opts: { pacer: { start_s: rec.meta.pacerStart, cycle_s: cycleS(b.key) } } });
    if (rec.meta.settle) rec.live?.postMessage({ type: 'baseline', from: Math.max(0, rec.meta.pacerStart - rec.meta.settle), to: rec.meta.pacerStart });
    dev?.notify?.({ type: 'pacer', cycle_s: cycleS(b.key) });
  }
  const ph = breathPhase(b.key, t), id = `${ph.cycle}-${ph.i}`;
  if (id === b.last) return;
  b.last = id;
  if (S.breathVibrate) navigator.vibrate?.(30);
  const dot = $('pacer-dot');
  dot.style.transitionDuration = `${ph.dur / (rec.speed || 1)}s`;
  dot.className = `pacer-dot ${ph.kind}`;
  $('pacer-txt').textContent = BREATH_WORD[ph.kind];
  if (S.sound) bowl(audio, ph.kind);
}
$('sound-toggle').onclick = async () => {
  S.sound = !S.sound; $('sound-toggle').textContent = S.sound ? 'Klang aus' : 'Klang an';
  await store.setSetting('sound', S.sound);
};
/** Einschwingen überspringen: Phase endet jetzt, das Auswertefenster beginnt ab hier */
$('skip-settle').onclick = () => {
  if (!rec || rec.phases[0]?.key !== 'settle') return;
  const el = strapNow();
  if (el >= rec.phases[0].dur) return;
  const shift = rec.phases[0].dur - Math.max(1, Math.floor(el)); // alle späteren Zeitpunkte rücken um so viel vor
  rec.phases[0].dur -= shift;
  if (rec.bp) for (const it of rec.bp.items) if (it.state === 'wait') it.due -= shift;
  if (rec.sw) { rec.sw.lieStart -= shift; rec.sw.lieEnd -= shift; }
  rec.meta.settle = rec.phases[0].dur;
  rec.meta.settleSkipped = true;
  if (rec.meta.planned) rec.meta.planned = rec.phases.reduce((a, p) => a + p.dur, 0);
  addMarker('Einschwingen übersprungen');
  $('skip-settle').hidden = true;
  navigator.vibrate?.(60);
};

function standSignal() {
  // Aufstehzeitpunkt auf der RR-Zeitachse t_ms: letzter Schlag + seitdem vergangene Zeit; mit Bewegungssensor der Beginn der Bewegung
  const sw = rec.sw, onset = sw?.done ? sw.onsetAxis : null;
  rec.meta.standAt = onset ?? rrAxisNow();
  const m = addMarker('Aufstehen');
  if (onset != null) { m.t_ms = Math.round(onset * 1000); m.ecg_sample = Math.max(0, m.ecg_sample - Math.round(sw.ago * (rec.fs || ECG_FS))); }
  rec.meta.standMethod = !sw ? 'timer' : sw.auto ? 'motion' : 'manual';
  dev?.notify?.('stand');
  const s = $('stand-signal');
  // Nur beim Zeitgeber ein kurzes Signal zum Aufstehen; mit Bewegungssensor oder „Jetzt aufstehen“ weiß man es schon
  if (!sw) { navigator.vibrate?.([500, 200, 500, 200, 500]); beep(); s.hidden = false; s.textContent = 'Jetzt aufstehen'; setTimeout(() => { s.hidden = true; }, 8000); }
}
function unlockAudio() {
  try { audio ??= new AudioContext(); audio.resume?.(); } catch { /* ohne Ton */ }
}
function beep() {
  if (!audio) return;
  try {
    for (let k = 0; k < 3; k++) {
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + k * 0.45;
      o.frequency.value = 880; g.gain.setValueAtTime(0.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.36);
    }
  } catch { /* egal */ }
}

/** Ende einer Messung mit fester Dauer: drei aufsteigende Töne (anders als das Aufsteh-Signal) und Vibration */
function endSignal() {
  navigator.vibrate?.([200, 100, 200, 100, 400]);
  if (!S.endSound || !audio) return;
  try {
    audio.resume?.();
    [523.25, 659.25, 783.99].forEach((f, k) => {
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + 0.05 + k * 0.28;
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + (k === 2 ? 0.9 : 0.26));
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + (k === 2 ? 0.92 : 0.28));
    });
  } catch { /* ohne Ton */ }
}

async function stopRecording(reason, { discard = false } = {}) {
  if (!rec) return;
  closeStop();
  const r = rec; clearInterval(r.timer);
  r.live?.terminate(); r.live = null;
  if (r.walk && !r.walk.activity && r.walk.endEl == null) r.meta.walkEnd = rrAxisNow(); // vorzeitig beendet: Gehen endet hier, keine Erholung
  pocket(false);
  while (r.flushing) await new Promise((res) => setTimeout(res, 50));
  r.meta.fsEst = estimateFs(r.reg); r.fs = r.meta.fsEst || r.fs;
  r.meta.duration = strapS();
  r.meta.wallDuration = wallS(Date.now() - r.wall0);
  r.meta.status = reason;
  if (r.hiddenAt) noteVisible();
  let saveError = null;
  try { await flush(); await store.putMeta(r.meta); } catch (e) { saveError = e; }
  if (saveError) {
    // zweiter Versuch, danach die Aufnahme trotzdem beenden (nicht bei 0:01 hängen bleiben)
    await new Promise((res) => setTimeout(res, 1000));
    try { await flush(); await store.putMeta(r.meta); saveError = null; } catch (e) { saveError = e; }
  }
  rec = null;
  document.body.classList.remove('recording');
  wakeLock?.release().catch(() => {}); wakeLock = null;
  if (saveError) {
    const lost = r.rr.length;
    alertMsg('');
    banner(`Die letzten Daten (${lost} Herzschläge) konnten nicht gespeichert werden: ${saveError.message}. Der bereits gespeicherte Teil bleibt erhalten.`);
  }
  if (discard) {
    // Verwerfen: in den Papierkorb (30 Tage), keine Auswertung, kein Backup
    r.meta.deleted_at = new Date().toISOString();
    try { await store.putMeta(r.meta); } catch (e) { showError(e); }
    await go('home');
    banner('Messung verworfen. Sie liegt 30 Tage im Papierkorb (Mehr → Papierkorb).');
    return;
  }
  await afterRecording(r.meta);
}

async function afterRecording(meta) {
  history.replaceState(null, '', `#result/${encodeURIComponent(meta.id)}`);
  $('result').innerHTML = '<div class="card"><p>Auswertung läuft …</p></div>';
  show('result');
  try { await analyzer.analyse(meta); } catch (e) { log('Auswertung fehlgeschlagen: ' + e.message); }
  if (S.autoBackup) await backup.noteChange().catch(() => {});
  const plan = S.autoBackup ? await backup.backupState() : null;
  await openResult(meta.id, { fresh: true, backupInfo: !plan ? null : plan.due ? { text: 'Vollbackup wird aktualisiert …' } : { ok: true, text: nextBackupText(plan) } });
  if (plan && !plan.due) await planBackup();
  else if (plan) {
    backupPending = false; clearTimeout(backupTimer); // das Backup nach der Messung erledigt ein ausstehendes mit
    let b;
    try { b = await backup.autoBackup(); } catch (e) { b = { ok: false, state: 'prompt', text: 'Automatisches Backup fehlgeschlagen: ' + e.message }; }
    if (!b.ok) banner(b.text);
    if (location.hash.startsWith('#result/' + encodeURIComponent(meta.id))) await openResult(meta.id, { fresh: true, backupInfo: b });
  }
}

/** Beenden: speichern (wie bisher) oder verwerfen (Papierkorb, 30 Tage); bei fester Dauer mit Hinweis „vorzeitig“ */
$('stop').onclick = () => {
  if (!rec) return;
  const pl = rec.meta.planned, el = strapS(), early = pl && el < pl;
  $('stop-title').textContent = early ? 'Messung vorzeitig beenden?' : 'Messung beenden?';
  $('stop-info').textContent = early ? `${fmtDur(Math.floor(el))} von ${fmtDur(pl)} min gemessen. Gespeichert wird sie als „vorzeitig beendet“ ausgewertet.`
    : `${fmtDur(Math.floor(el))} min gemessen.`;
  $('stop-dialog').showModal?.() ?? ($('stop-dialog').open = true);
};
const closeStop = () => { if ($('stop-dialog').open) $('stop-dialog').close(); };
$('stop-save').onclick = () => { closeStop(); if (rec) stopRecording('stopped'); };
$('stop-discard').onclick = () => { closeStop(); if (rec) stopRecording('stopped', { discard: true }); };
$('stop-cancel').onclick = closeStop;
/** Abbruch wegen Beschwerden: ohne Rückfrage beenden, Grund speichern, danach sagen, was zu tun ist */
$('stand-abort').onclick = async () => {
  if (!rec || rec.stopping) return;
  rec.stopping = true;
  rec.meta.standAbort = 'beschwerden'; addMarker('Abbruch wegen Beschwerden');
  $('lie-advice').hidden = false; // eigenes Feld: Meldungen zum Backup oder zur Auswertung dürfen es nicht verdrängen
  await stopRecording('stopped');
};
$('lie-ok').onclick = () => { $('lie-advice').hidden = true; };
$('mark').onclick = () => {
  if (!rec) return;
  addMarker('Markierung');
  navigator.vibrate?.(60);
};
$('walk-stop').onclick = () => walkStop(false);
$('walk-pause').onclick = () => walkPause();

// Taschenmodus: schwarzer Vollbild-Overlay, Bedienung nur per 2-s-Druck
function pocket(on) { $('pocket').hidden = !on; }
$('pocket-on').onclick = () => pocket(true);
function holdZone(el, action) {
  let timer = null;
  const cancel = () => { clearTimeout(timer); timer = null; el.classList.remove('hold'); };
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); cancel(); el.classList.add('hold'); timer = setTimeout(() => { cancel(); navigator.vibrate?.(80); action(); }, 2000); });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(ev, cancel);
}
holdZone($('pocket-unlock'), () => pocket(false));
holdZone($('pocket-stop'), () => walkStop(false));
holdZone($('pocket-pause'), () => walkPause());
$('pocket').addEventListener('contextmenu', (e) => e.preventDefault());
$('pocket').addEventListener('click', (e) => e.preventDefault());

$('toggle-live').onclick = () => { const l = $('live'); l.hidden = !l.hidden; $('toggle-live').textContent = l.hidden ? 'Live anzeigen' : 'Live ausblenden'; msTick(); };

// App muss im Vordergrund bleiben
function noteVisible() {
  const dur = wallS(Date.now() - rec.hiddenAt);
  rec.meta.background.push({ at_s: Math.round(rec.hiddenEl * 10) / 10, duration_s: Math.round(dur * 10) / 10 });
  rec.meta.warnings.push(`App ${dur.toFixed(0)} s im Hintergrund (ab ${rec.hiddenEl.toFixed(0)} s)`);
  rec.hiddenAt = null;
  return dur;
}
document.addEventListener('visibilitychange', () => {
  if (practice && !practice.done && document.visibilityState === 'visible' && !wakeLock) requestWakeLock();
  if (!rec) return;
  if (document.visibilityState === 'hidden') { rec.hiddenAt = Date.now(); rec.hiddenEl = strapS(); rec.hiddenSincePacket = true; }
  else {
    if (rec.hiddenAt) { const d = noteVisible(); alertMsg(`Die App war ${d.toFixed(0)} s im Hintergrund. Android drosselt dann Bluetooth – bitte im Vordergrund lassen.`); }
    if (!wakeLock) requestWakeLock();
  }
});
async function requestWakeLock() {
  try {
    wakeLock = (await navigator.wakeLock?.request('screen')) ?? null;
    wakeLock?.addEventListener('release', () => { wakeLock = null; });
  } catch { /* optional, z. B. Energiesparmodus */ }
}
window.addEventListener('beforeunload', (e) => { if (rec) { e.preventDefault(); e.returnValue = ''; } });

// ---------- Atemübung ohne Gurt: nur Taktgeber nach der Uhr des Handys, kein Bluetooth, nichts wird gespeichert
let practice = null;
function startPractice() {
  unlockAudio(); requestWakeLock();
  const key = S.breath, dur = (Number(breathMin()) || 0) * 60;
  practice = { key, dur, t0: performance.now(), last: null, timer: null, done: false };
  $('pr-title').textContent = `${BREATH[key].title} · ${perMin(key).toFixed(1).replace('.', ',')} Atemzüge/min · ${dur ? fmtDur(dur) + ' min' : 'offen'}`;
  $('pr-run').hidden = false; $('pr-end').hidden = true;
  $('pr-progress').hidden = !dur; $('pr-progress').value = 0;
  $('pr-dot').className = 'pacer-dot'; $('pr-txt').textContent = 'gleich geht es los';
  $('pr-sound').textContent = S.sound ? 'Klang aus' : 'Klang an';
  practice.timer = setInterval(practiceTick, 100);
  practiceTick();
  return go('practice');
}
function practiceTick() {
  const p = practice;
  if (!p || p.done) return;
  const t = (performance.now() - p.t0) / 1000;
  if (p.dur && t >= p.dur) { finishPractice(true); return; }
  $('pr-time').textContent = fmtDur(p.dur ? p.dur - t : t);
  if (p.dur) $('pr-progress').value = t / p.dur;
  const ph = breathPhase(p.key, t), id = `${ph.cycle}-${ph.i}`;
  if (id === p.last) return;
  p.last = id;
  if (S.breathVibrate) navigator.vibrate?.(30);
  const dot = $('pr-dot');
  dot.style.transitionDuration = `${Math.max(0.3, ph.left)}s`;
  dot.className = `pacer-dot ${ph.kind}`;
  $('pr-txt').textContent = BREATH_WORD[ph.kind];
  if (S.sound) bowl(audio, ph.kind);
}
function finishPractice(auto) {
  const p = practice;
  if (!p || p.done) return;
  clearInterval(p.timer); p.done = true;
  const t = Math.min((performance.now() - p.t0) / 1000, p.dur || Infinity), n = Math.floor(t / cycleS(p.key));
  if (auto) endSignal();
  if (!rec) { wakeLock?.release().catch(() => {}); wakeLock = null; }
  $('pr-run').hidden = true; $('pr-end').hidden = false;
  $('pr-summary').textContent = `${fmtDur(t)} min geübt, ${n} ${n === 1 ? 'Atemzug' : 'Atemzüge'}. Nichts gespeichert.`;
}
function stopPractice() {
  if (!practice) return;
  clearInterval(practice.timer);
  if (!practice.done && !rec) { wakeLock?.release().catch(() => {}); wakeLock = null; }
  practice = null;
}
$('practice-start').onclick = () => startPractice().catch(showError);
$('pr-stop').onclick = () => finishPractice(false);
$('pr-again').onclick = () => { stopPractice(); startPractice().catch(showError); };
$('pr-back').onclick = () => { stopPractice(); go('home'); };
$('pr-sound').onclick = async () => {
  S.sound = !S.sound; $('pr-sound').textContent = S.sound ? 'Klang aus' : 'Klang an';
  await store.setSetting('sound', S.sound);
};

// ---------- Startseite
/** Auswahlknöpfe statt Dropdowns: data-set = Einstellung, data-val = Wert */
const segBtns = (key, opts, cur) => `<div class="seg" role="radiogroup">${opts.map(([v, l]) =>
  `<button type="button" role="radio" data-set="${key}" data-val="${esc(String(v))}" aria-checked="${String(cur) === String(v)}">${esc(l)}</button>`).join('')}</div>`;
const optRow = (label, html) => `<div class="opt"><span class="small muted">${label}</span>${html}</div>`;
const NUM_KEYS = new Set(['standMin', 'restMin', 'walkMin', 'breathMin']), BOOL_KEYS = new Set(['morningStand', 'sound', 'breathVibrate', 'endSound']);
function renderOpts() {
  const m = S.mode;
  let h = '';
  if (m === 'morgen') {
    h += optRow('Aufstehen', segBtns('morningStand', [[false, 'nur liegend'], [true, 'mit Stehtest']], S.morningStand));
    if (S.morningStand) h += `<p class="small muted">Stehtest: nur zur Abklärung, nicht regelmäßig. 5 min liegend, dann immer 10 min Stehen (Schulterblätter an die Wand lehnen). Nach den 5 min startet das Stehen, sobald der Gurt Bewegung meldet; leg die Blutdruckmanschette schon vor dem Hinlegen an und lass sie dran, sonst steigt der Liegepuls durchs Hantieren. Blutdruck wird empfohlen: liegend zu Beginn und am Ende, im Stehen nach 1, 3, 5, 7 und 10 min. Nach dem Messen „Gemessen“ tippen (setzt einen Marker), dann den Wert eintragen; alles kann ausgelassen werden.</p>`;
  } else if (m === 'ruhe') {
    h += optRow('Lage', segBtns('restPosture', [['liegend', 'liegend'], ['sitzend', 'sitzend'], ['stehend', 'stehend']], S.restPosture));
    h += optRow('Dauer', segBtns('restMin', [[3, '3'], [5, '5'], [10, '10'], [15, '15'], [0, 'offen']], S.restMin));
  } else if (m === 'aktivitaet') {
    h += optRow('Art', segBtns('activity', Object.entries(ACTIVITIES), S.activity));
    if (S.activity === 'spaziergang') {
      h += optRow('Gehdauer', segBtns('walkMin', [[0, 'offen'], [5, '5'], [10, '10'], [15, '15'], [20, '20']], S.walkMin));
      h += optRow('Erholung danach', segBtns('recoveryPosture', [['stehend', 'stehend'], ['sitzend', 'sitzend']], S.recoveryPosture));
      h += `<div class="opt"><span class="small muted">Strecke (optional)</span><input id="route" type="text" maxlength="40" placeholder="z. B. Runde A" autocomplete="off" value="${esc(S.route || '')}">
        <div id="route-chips" class="chips">${S.routes.map((r) => `<button type="button" data-route="${esc(r)}" aria-pressed="${r === S.route}">${esc(r)}</button>`).join('')}</div></div>`;
    }
    h += `<p class="small muted">${hrLimit() ? `Pulsgrenze ${hrLimit()}/min` : 'Keine Pulsgrenze'} (unter „Mehr → Einstellungen“). Puls ist sichtbar; Taschenmodus während der Messung.</p>
      <p class="small muted">Mach nur, was du ohnehin vorhattest. Aufhören bei Brustschmerz, starker Atemnot, Schwindel oder Schwarzwerden. Brustschmerz, Ohnmacht, starke Atemnot: 112.</p>`;
  } else {
    h += optRow('Übung', segBtns('breath', Object.entries(BREATH).map(([k, b]) => [k, k === 'eigen' ? 'Eigen ' + b.label : b.label]), S.breath));
    h += optRow('Minuten', segBtns('breathMin', [[3, '3'], [5, '5'], [10, '10'], [15, '15'], [20, '20'], [0, 'offen']], breathMin()));
    h += optRow('Lage', segBtns('restPosture', [['liegend', 'liegend'], ['sitzend', 'sitzend']], S.restPosture === 'stehend' ? 'sitzend' : S.restPosture));
    h += optRow('Klangschale', segBtns('sound', [[true, 'an'], [false, 'aus']], S.sound));
    h += optRow('Vibration', segBtns('breathVibrate', [[true, 'an'], [false, 'aus']], S.breathVibrate));
  }
  // Ton am Ende nur, wenn die Messung von selbst endet (feste Dauer bzw. Erholung nach dem Gehen)
  const endsByItself = m === 'morgen' || (m === 'ruhe' && S.restMin > 0) || (m === 'aktivitaet' && S.activity === 'spaziergang') || (m === 'atemuebung' && breathMin() > 0);
  if (endsByItself) h += optRow('Ton am Ende', segBtns('endSound', [[true, 'an'], [false, 'aus']], S.endSound));
  $('opts').innerHTML = h;
}
/** Gruß nach Tageszeit (nur Uhrzeit des Handys) */
const greeting = (h) => (h < 5 ? 'Gute Nacht' : h < 11 ? 'Guten Morgen' : h < 18 ? 'Guten Tag' : 'Guten Abend');
async function renderHome() {
  $('greeting').textContent = greeting(new Date().getHours());
  for (const b of document.querySelectorAll('[data-mode]')) b.setAttribute('aria-checked', String(b.dataset.mode === S.mode));
  renderOpts();
  $('protocol-info').textContent = planText(S.mode);
  $('practice-start').hidden = $('practice-info').hidden = S.mode !== 'atemuebung';
  if (!$('ctx-form').dataset.ready) { ctxForm($('ctx-form'), 'home', {}, { posture: false }); $('ctx-form').dataset.ready = '1'; }
  const [metas, analyses, entries] = await Promise.all([store.allMeta(), store.allAnalyses(), store.allEntries()]);
  const all = buildRows(metas, analyses, entries);
  const rows = all.filter((r) => r.kind !== 'day').reverse().slice(0, 5);
  $('recent-card').hidden = !rows.length;
  // Tageshinweis der letzten Ruhemessung (Morgen/Ruhe), ruhig dargestellt, mit Datum
  let hint = null;
  for (let i = all.length - 1; i >= 0 && !hint; i--) if (!all[i].error) hint = dayHintFor(all, all[i]);
  $('day-hint').hidden = !hint;
  if (hint) {
    const [y, mo, d] = hint.datum.split('-');
    $('day-hint').innerHTML = `<h2 class="ih">${icon('plant')}Tageshinweis vom ${d}.${mo}.${y}</h2><p>${esc(hint.text)}</p><p class="small">Kein Medizinprodukt, keine Diagnose.</p>`;
  }
  $('recent').innerHTML = rows.map((r) => listItem(r, metas.find((m) => m.id === r.id))).join('');
  // abends an die Abendabfrage, von Sonntag bis Dienstag an den Wochenfragebogen erinnern (nur auf der Startseite, ohne Benachrichtigung)
  const now = new Date(), td = today(), asks = [], wk = surveyWeek(td);
  if (now.getHours() >= 17 && !qAnswered(entries.find((e) => e.kind === 'day' && !e.deleted_at && dateKey(new Date(e.datetime)) === td))) asks.push(`<button type="button" class="link" data-go="diary">Abendabfrage ausfüllen</button>`);
  if ([0, 1, 2].includes(now.getDay()) && entries.some((e) => e.kind === 'day' && !e.deleted_at && qAnswered(e)) && !weeksOf(entries).some((w) => w.week_start === wk)) asks.push(`<button type="button" class="link" data-week="${wk}">Wochenfragebogen ausfüllen</button>`);
  $('ask-hint').hidden = !asks.length || !(metas.length + entries.length); $('ask-hint').innerHTML = `${icon('pencil-simple-line')}<span>Noch offen: ${asks.join(' · ')}</span>`;
  const st = S.autoBackup ? await backup.dirState() : 'off';
  const hasData = metas.length + entries.length > 0, plan = await backup.backupState();
  $('backup-hint').hidden = !hasData || st === 'granted' || (st === 'prompt' && plan.calm && !(plan.due && plan.pending));
  $('backup-hint').textContent = st === 'none' ? 'Noch kein Backup-Ordner: unter „Mehr → Sichern“ einmal wählen, dann sichert die App automatisch.'
    : st === 'prompt' ? 'Der Backup-Ordner braucht wieder deine Erlaubnis: unter „Mehr → Sichern“ auf „Jetzt sichern“ tippen.' : 'Automatisches Sichern ist aus.';
}
document.querySelector('#protocols').onclick = async (e) => {
  const b = e.target.closest('[data-mode]'); if (!b) return;
  S.mode = b.dataset.mode; await store.setSetting('mode', S.mode); renderHome();
};
$('opts').onclick = async (e) => {
  const r = e.target.closest('[data-route]');
  if (r) { S.route = S.route === r.dataset.route ? '' : r.dataset.route; await store.setSetting('route', S.route); return renderHome(); }
  const b = e.target.closest('[data-set]'); if (!b) return;
  const k = b.dataset.set, v = b.dataset.val;
  S[k] = NUM_KEYS.has(k) ? Number(v) : BOOL_KEYS.has(k) ? v === 'true' : v;
  await store.setSetting(k, S[k]);
  renderHome();
};
// Getipptes sofort merken: ein Neuzeichnen der Startseite darf es nicht löschen
$('opts').addEventListener('input', (e) => { if (e.target.id === 'route') S.route = e.target.value.trim(); });
$('opts').onchange = async (e) => {
  if (e.target.id !== 'route') return;
  S.route = e.target.value.trim(); await store.setSetting('route', S.route); renderHome();
};
function openFromList(e) {
  const li = e.target.closest('[data-id]'); if (!li) return;
  if (li.dataset.kind === 'day') return go('diary', li.dataset.date);
  go(li.dataset.kind === 'rec' ? 'result' : 'entry', li.dataset.id);
}
$('recent').onclick = openFromList;
$('history').onclick = openFromList;

// ---------- Ergebnis / Einzelansicht
async function loadRows() {
  const [metas, analyses, entries] = await Promise.all([store.allMeta(), store.allAnalyses(), store.allEntries()]);
  return { metas, analyses, entries, rows: buildRows(metas, analyses, entries) };
}
async function openResult(id, { fresh = false, backupInfo = '' } = {}) {
  const meta = await store.getMeta(id);
  if (!meta) { $('result').innerHTML = '<div class="card"><p>Aufnahme nicht gefunden.</p></div>'; return; }
  let a = await store.getAnalysis(id);
  // noch nicht (oder mit alter Version) ausgewertet: jetzt auswerten
  if (analyzer.stale(a) && meta.status !== 'recording') a = await analyzer.analyse(meta).catch((e) => a || { error: e.message });
  const { rows } = await loadRows();
  setChartWidth(cardW());
  const eff = await effectiveContext(meta).catch(() => ({}));
  $('result').innerHTML = resultHtml({ a, meta: { ...meta, standSym: eff }, rows, fresh, backupInfo });
  const ctxEl = $('result-ctx');
  ctxForm(ctxEl, 'res', eff);
  $('result').onclick = async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act; if (!act) return;
    try {
      if (act === 'report' || act === 'report-dl') {
        const html = buildReport(await store.getAnalysis(id), (await loadRows()).rows, meta);
        const blob = new Blob([html], { type: 'text/html' });
        if (act === 'report') await offerShare(blob, reportName(a)); else backup.download(blob, reportName(a));
      } else if (act === 'backup-now') {
        await backupNow();
        await openResult(id, { fresh, backupInfo: await lastBackupInfo() });
      } else if (act === 'backup') {
        const { blob } = await backup.buildBackup({ ids: [id] });
        await offerShare(blob, backup.recBackupName(meta));
      } else if (act === 'zip') {
        backup.download(new Blob([await recordingZipBytes(meta)], { type: 'application/zip' }), exportName(meta));
      } else if (act === 'delete') {
        if (!confirm('Aufnahme in den Papierkorb verschieben? Sie bleibt dort 30 Tage.')) return;
        meta.deleted_at = new Date().toISOString(); await store.putMeta(meta); await go('home');
      } else if (act === 'save-stand') {
        const next = { ...(meta.patch || {}) };
        for (const w of ['during', 'after']) next[`stand_symptoms_${w}`] = readStandSym($('result'), w);
        meta.patch = next; await store.putMeta(meta); await analyzer.analyse(meta); scheduleBackup();
        await openResult(id, { fresh, backupInfo: 'Beschwerden gespeichert, Einordnung aktualisiert.' });
      } else if (act === 'save-ctx') {
        const form = readCtx(ctxEl, 'res');
        // Formularwert übernehmen; ein geleertes Feld hebt eine frühere Angabe auf (null)
        const next = { ...(meta.patch || {}) };
        for (const k of PATCH_KEYS) {
          if (STAND_PATCH_KEYS.includes(k)) continue; // eigene Karte, hier nicht im Formular
          if (form[k] !== undefined) next[k] = form[k];
          else if (eff[k] !== undefined && eff[k] !== null && eff[k] !== '') next[k] = null;
        }
        meta.patch = next;
        if (meta.kind !== 'import') meta.note = next.note || '';
        await store.putMeta(meta);
        await analyzer.analyse(meta);
        await openResult(id, { fresh, backupInfo: 'Angaben gespeichert, Auswertung aktualisiert.' });
      }
    } catch (err) { log(err.message); }
  };
}

async function offerShare(blob, name) {
  const res = await backup.shareOrDownload(blob, name);
  if (res === 'heruntergeladen') banner(`„${name}“ wurde heruntergeladen.`);
}

async function openEntry(id) {
  const e = await store.getEntry(id);
  if (!e) { $('result').innerHTML = '<div class="card"><p>Eintrag nicht gefunden.</p></div>'; return; }
  if (e.kind === 'day') { history.replaceState(null, '', `#diary/${dateKey(new Date(e.datetime))}`); return route(); }
  const f = (k, l, u = '') => (e[k] !== null && e[k] !== undefined && e[k] !== '' ? `<tr><td>${l}</td><td>${esc(String(e[k]))}${u}</td></tr>` : '');
  $('result').innerHTML = `<div class="card"><h2>${e.kind === 'day' ? 'Tageseintrag' : e.counts ? 'Nachgetragene Messung' : 'Eintrag ohne Rohdaten'} · ${esc(new Date(e.datetime).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }))}</h2>
    <table>${f('source', 'Herkunft')}${f('quality', 'Qualität')}${f('protocol', 'Protokoll')}${f('posture', 'Lage')}${f('context', 'Kontext')}${f('hr_bpm', 'Puls', ' /min')}${f('rmssd_ms', 'RMSSD', ' ms')}${f('sdnn_ms', 'SDNN', ' ms')}
    ${f('lf_ms2', 'LF', ' ms²')}${f('hf_ms2', 'HF', ' ms²')}${f('lf_hf', 'LF/HF')}${f('stressindex', 'Stressindex')}${f('extra_beats', 'Extraschläge')}${f('stand_rise_bpm', 'Anstieg im Stehtest', ' /min')}${f('garmin_night_hrv_ms', 'Garmin-Nacht-HRV', ' ms')}${f('steps', 'Schritte')}${f('garmin_stress', 'Stress (Garmin)')}${f('wellbeing_0_10', 'Befinden')}${f('note', 'Notiz')}</table>
    <p class="small muted">${e.counts ? 'Zählt wie eine eigene Messung: üblicher Bereich, 7-Tage-Mittel und Tageshinweis.' : 'Dieser Eintrag ist im Verlauf ein hohler Punkt und zählt nicht für üblichen Bereich, 7-Tage-Mittel und Tageshinweis.'}</p>
    <div class="btns">${id.startsWith(MANUAL) ? '<button data-act="edit">Ändern</button>' : ''}<button data-act="delete" class="secondary">Löschen</button></div></div>`;
  $('result').onclick = async (ev) => {
    const act = ev.target.closest('[data-act]')?.dataset.act;
    if (act === 'edit') return go('manual', id);
    if (act !== 'delete') return;
    if (!confirm('Eintrag in den Papierkorb verschieben?')) return;
    e.deleted_at = new Date().toISOString(); await store.putEntry(e); await go('home');
  };
}

// ---------- Ruhemessung ohne Aufnahme nachtragen: Eintrag ohne Rohdaten
const MANUAL = 'manuell-';
let manualEdit = null;
async function renderManual(id) {
  const e = manualEdit = (id && await store.getEntry(id)) || null, d = e ? new Date(e.datetime) : new Date();
  $('mn-title').textContent = e ? 'Nachgetragene Messung ändern' : 'Ruhemessung nachtragen';
  $('mn-date').value = dateKey(d); $('mn-date').max = today();
  $('mn-time').value = e ? `${pad2(d.getHours())}:${pad2(d.getMinutes())}` : '';
  $('mn-hr').value = e?.hr_bpm ?? ''; $('mn-rmssd').value = e?.rmssd_ms ?? ''; $('mn-note').value = e?.note ?? '';
  $('mn-posture').value = e?.posture || S.restPosture; $('mn-mode').value = e?.mode || (['morgen', 'ueberblick'].includes(S.histTab) ? 'morgen' : 'ruhe');
  $('mn-source').value = e?.source || 'Elite HRV'; $('mn-counts').checked = e ? !!e.counts : true; $('mn-status').textContent = '';
}
$('mn-form').onsubmit = async (ev) => {
  ev.preventDefault();
  const n = (i) => (i.value === '' ? null : Number(i.value)), hr = n($('mn-hr')), rmssd = n($('mn-rmssd')), when = new Date(`${$('mn-date').value}T${$('mn-time').value}`);
  const problem = hr === null && rmssd === null ? 'Bitte Puls oder RMSSD eintragen.' : !(when <= Date.now()) ? 'Der Zeitpunkt liegt in der Zukunft.' : '';
  $('mn-status').textContent = problem; if (problem) return;
  const counts = $('mn-counts').checked, id = manualEdit?.entry_id || MANUAL + crypto.randomUUID();
  try {
    await store.putEntry({ ...(manualEdit || {}), entry_id: id, kind: 'summary', datetime: when.toISOString(), source: $('mn-source').value.trim() || 'nachgetragen', quality: `von Hand eingetragen, nicht nachgerechnet${counts ? '; zählt mit' : ''}`, protocol: 'ruhe',
      mode: $('mn-mode').value, counts: counts ? 1 : 0,
      posture: $('mn-posture').value, context: autoContext(when.getHours()), hr_bpm: hr, rmssd_ms: rmssd, note: $('mn-note').value.trim() || null });
    if (!S.histSummaries) { S.histSummaries = true; await store.setSetting('histSummaries', true); } // sonst wäre der Eintrag im Verlauf nicht zu sehen
    scheduleBackup();
    await go('entry', id);
  } catch (e) { showError(e); }
};

// ---------- Tagebuch: ein Eintrag je Tag (Aktivitäten, Symptome, Befinden, Notiz), durch die Tage wischen
const pad2 = (n) => String(n).padStart(2, '0');
const dateKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const today = () => dateKey(new Date());
const shiftDay = (key, n) => { const [y, m, d] = key.split('-').map(Number); return dateKey(new Date(y, m - 1, d + n)); };
let diaryDate = null, diarySaveTimer = null, backupTimer = null, diaryEdit = false, evEdit = null;
/** Woche, nach der gefragt wird: bis zu ihrem Sonntag, sonst die davor abgeschlossene */
const surveyWeek = (day) => { const m = mondayOf(day), t = today(); return addDays(m, 6) <= t ? m : addDays(m, -7); };
const lst = (o, k) => (Array.isArray(o?.[k]) ? o[k] : []);
async function dayEntry(key) {
  const all = (await store.allEntries()).filter((e) => e.kind === 'day' && !e.deleted_at && dateKey(new Date(e.datetime)) === key);
  return all.find((e) => e.entry_id === 'day-' + key) || all[0] || null;
}
async function renderDiary(key, { copyFrom = null } = {}) {
  if (key > today()) key = today();
  if (key !== diaryDate) evEdit = null;
  diaryDate = key;
  const [y, m, d] = key.split('-').map(Number), dt = new Date(y, m - 1, d);
  const e = await dayEntry(key);
  // Nur Aktivitäten lassen sich vom Vortag übernehmen. Befinden und Beschwerden nie: kopierte Werte täuschen Gleichstand vor
  const prev = e?.activities ? null : await dayEntry(shiftDay(key, -1));
  const canCopyPrev = !copyFrom && !!prev?.activities;
  const shown = copyFrom ? { ...(e || {}), activities: copyFrom.activities || null } : e;
  const { rows, metas, entries } = await loadRows(), monday = surveyWeek(key);
  const recs = rows.filter((r) => r.kind === 'rec' && r.datum === key);
  // Datum erst zusammen mit dem Formular wechseln: sonst steht schon der neue Tag da, während noch das alte Formular Eingaben annimmt
  $('day-title').textContent = dt.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
  const diff = Math.round((new Date(today()) - new Date(key)) / 86400000);
  $('day-sub').textContent = diff === 0 ? 'heute' : diff === 1 ? 'gestern' : `vor ${diff} Tagen`;
  $('day-next').disabled = key >= today();
  $('diary').innerHTML = diaryHtml(shown, {
    custom: { symptoms: S.customSymptoms, activities: S.customActivities },
    hidden: { act: lst(S.diaryHidden, 'act'), sym: lst(S.diaryHidden, 'sym') },
    removed: { act: lst(S.diaryRemoved, 'act'), sym: lst(S.diaryRemoved, 'sym') },
  }, recs.map((r) => listItem(r, metas.find((x) => x.id === r.id))).join(''), {
    canCopyPrev, edit: diaryEdit, day: key, events: eventsOf(entries), evEdit, week: { monday, entry: weeksOf(entries).find((w) => w.week_start === monday) || null } });
  history.replaceState(null, '', `#diary/${key}`);
}
async function saveDiary() {
  clearTimeout(diarySaveTimer); diarySaveTimer = null;
  const key = diaryDate, v = readDiary($('diary'));
  const prev = await dayEntry(key);
  // Uhrzeit der Abendabfrage: letzte Änderung an ihren Antworten, unberührt von anderen Feldern
  const changed = Q_FIELDS.some((f) => f !== 'q_time' && (prev?.[f] ?? null) !== (v[f] ?? null));
  v.q_time = !qAnswered(v) ? null : changed || !prev?.q_time ? new Date().toISOString() : prev.q_time;
  const empty = !qAnswered(v) && !v.q_short && v.wellbeing_0_10 === null && v.garmin_night_hrv_ms === null && v.steps === null && v.garmin_stress === null && !v.note && !v.symptoms && !v.activities;
  if (empty) { if (prev) await store.deleteEntryForever(prev.entry_id); }
  else {
    const [y, m, d] = key.split('-').map(Number);
    await store.putEntry({
      ...(prev || {}),
      entry_id: prev?.entry_id || 'day-' + key, datetime: prev?.datetime || new Date(y, m - 1, d, 12).toISOString(),
      source: 'EKG-Logger (Tagebuch)', quality: 'eigene Angabe', kind: 'day',
      protocol: null, posture: null, context: null, hr_bpm: null, rmssd_ms: null, sdnn_ms: null, lf_ms2: null, hf_ms2: null, lf_hf: null, stressindex: null,
      extra_beats: null, stand_rise_bpm: null, ...v,
    });
  }
  $('diary-saved').textContent = 'gespeichert';
  scheduleBackup();
}
const queueDiarySave = () => { $('diary-saved').textContent = '…'; clearTimeout(diarySaveTimer); diarySaveTimer = setTimeout(() => saveDiary().catch(showError), 600); };
$('diary').addEventListener('click', async (e) => {
  if (e.target.closest('#diary-copy-prev')) {
    const prev = await dayEntry(shiftDay(diaryDate, -1));
    if (prev) { await flushDiary(); await renderDiary(diaryDate, { copyFrom: prev }); await saveDiary(); }
    return;
  }
  const q = e.target.closest('[data-q]');
  if (q) { const was = q.getAttribute('aria-checked') === 'true'; for (const b of q.parentElement.children) b.setAttribute('aria-checked', String(b === q && !was)); queueDiarySave(); return; }
  if (e.target.closest('#q-short')) { const b = $('q-short'), on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(on)); $('q-block').classList.toggle('short', on); queueDiarySave(); return; }
  if (await eventClick(e)) return;
  const lv = e.target.closest('[data-level]');
  if (lv) {
    const n = (Number(lv.dataset.level) + 1) % 4, t = ['nicht dabei', 'leicht', 'mittel', 'schwer'][n];
    lv.dataset.level = n; lv.setAttribute('aria-pressed', String(n > 0)); lv.title = t; lv.setAttribute('aria-label', `${lv.dataset.name}: ${t}`);
    queueDiarySave(); return;
  }
  if (e.target.closest('[data-edit]')) {
    await flushDiary(); diaryEdit = !diaryEdit; await renderDiary(diaryDate);
    $('diary').querySelector('.dsec.editing, .ed-toggle')?.scrollIntoView({ block: 'nearest' }); return;
  }
  const hide = e.target.closest('[data-hide-kind]');
  if (hide) {
    const kind = hide.dataset.hideKind, name = hide.dataset.name, cur = lst(S.diaryHidden, kind);
    await setDiaryList('diaryHidden', kind, cur.includes(name) ? cur.filter((n) => n !== name) : [...cur, name]); return;
  }
  const del = e.target.closest('[data-del-kind]');
  if (del) {
    const kind = del.dataset.delKind, name = del.dataset.name, word = kind === 'act' ? 'Aktivität' : 'Symptom';
    if (!confirm(`${word} „${name}“ aus der Liste löschen?\nFrühere Tagebuch-Einträge behalten sie.`)) return;
    const key = kind === 'sym' ? 'customSymptoms' : 'customActivities';
    if (S[key].includes(name)) { S[key] = S[key].filter((n) => n !== name); await store.setSetting(key, S[key]); }
    else await setDiaryList('diaryRemoved', kind, [...lst(S.diaryRemoved, kind), name], false);
    await setDiaryList('diaryHidden', kind, lst(S.diaryHidden, kind).filter((n) => n !== name)); return;
  }
  const restore = e.target.closest('[data-restore]');
  if (restore) { await setDiaryList('diaryRemoved', restore.dataset.restore, []); return; }
  const wb = e.target.closest('[data-wb]');
  if (wb) { for (const b of $('diary').querySelectorAll('[data-wb]')) b.setAttribute('aria-checked', String(b === wb && wb.getAttribute('aria-checked') !== 'true')); queueDiarySave(); return; }
  const add = e.target.closest('[data-add]');
  if (add) {
    const kind = add.dataset.add, inp = $('diary').querySelector(`[data-new="${kind}"]`), name = inp.value.trim();
    if (!name) return;
    const catSel = $('diary').querySelector('[data-new-cat]');
    if (kind === 'act' && !catSel.value) { banner('Bitte die Art der Anstrengung wählen (kognitiv, körperlich, beides oder keine).'); catSel.focus(); return; }
    banner('');
    if (kind === 'act') { S.actCat = { ...S.actCat, [name]: catSel.value }; setActCats(S.actCat); await store.setSetting('actCat', S.actCat); }
    const key = kind === 'sym' ? 'customSymptoms' : 'customActivities', base = kind === 'sym' ? DIARY_SYMPTOMS : DIARY_ACTIVITIES;
    if (!base.includes(name)) { S[key] = [...new Set([...S[key], name])]; await store.setSetting(key, S[key]); }
    await setDiaryList('diaryRemoved', kind, lst(S.diaryRemoved, kind).filter((n) => n !== name), false);
    await setDiaryList('diaryHidden', kind, lst(S.diaryHidden, kind).filter((n) => n !== name));
    return;
  }
  const li = e.target.closest('li[data-id]');
  if (li) { await flushDiary(); go('result', li.dataset.id); }
});
$('diary').addEventListener('input', (e) => { const d = e.target.dataset; if (!e.target.closest('#ev-form') && !d.new && d.newCat === undefined && d.catSel === undefined) queueDiarySave(); });
$('diary').addEventListener('change', async (e) => {
  const name = e.target.dataset.catSel;
  if (name === undefined || !e.target.value) return;
  S.actCat = { ...S.actCat, [name]: e.target.value }; setActCats(S.actCat); await store.setSetting('actCat', S.actCat);
  await flushDiary(); await renderDiary(diaryDate);
});
/** Ausgeblendete/gelöschte Namen speichern; Tagebuch vorher sichern und neu zeichnen (render=false: nur speichern) */
async function setDiaryList(setting, kind, names, render = true) {
  S[setting] = { act: lst(S[setting], 'act'), sym: lst(S[setting], 'sym'), [kind]: [...new Set(names)] };
  await store.setSetting(setting, S[setting]);
  if (render) { await flushDiary(); await renderDiary(diaryDate); }
}
/** Belastungsereignisse im Tagebuch: anlegen, bearbeiten, „wieder wie vorher“ */
async function drawEvents() { $('ev-box').innerHTML = eventsHtml(eventsOf(await store.allEntries()), diaryDate, evEdit); }
async function eventClick(e) {
  const t = e.target, box = $('ev-box'); if (!box.contains(t)) return false;
  const ty = t.closest('[data-ev-type]'), pick = t.closest('[data-evs]'), open = t.closest('[data-ev]'), ok = t.closest('[data-ev-ok]');
  if (ty) ty.setAttribute('aria-pressed', String(ty.getAttribute('aria-pressed') !== 'true'));
  else if (pick) {
    for (const b of pick.parentElement.children) b.setAttribute('aria-checked', String(b === pick));
    if (pick.dataset.evs === 'ev_worse') $('ev-after').hidden = pick.dataset.v !== 'ja';
  } else if (t.closest('#ev-new')) { evEdit = {}; await drawEvents(); }
  else if (t.closest('#ev-cancel')) { evEdit = null; await drawEvents(); }
  else if (open) { evEdit = await store.getEntry(open.dataset.ev); await drawEvents(); }
  else if (ok) {
    const x = await store.getEntry(ok.dataset.evOk);
    if (x) { await store.putEntry({ ...x, ev_recovered_at: new Date().toISOString() }); scheduleBackup(); }
    await drawEvents();
  } else if (t.closest('#ev-del')) {
    if (evEdit?.entry_id && confirm('Diese Belastung endgültig löschen?')) { await store.deleteEntryForever(evEdit.entry_id); evEdit = null; scheduleBackup(); await drawEvents(); }
  } else if (t.closest('#ev-save')) {
    const r = readEvent($('ev-form'));
    if (r.error) { $('ev-err').textContent = r.error; $('ev-err').hidden = false; return true; }
    await store.putEntry({ ...(evEdit || {}), entry_id: evEdit?.entry_id || 'event-' + crypto.randomUUID(), kind: 'event', source: 'EKG-Logger (Tagebuch)', quality: 'eigene Angabe', ...r.fields });
    evEdit = null; scheduleBackup(); await drawEvents();
  } else return false;
  return true;
}

// ---------- Wochenfragebogen
document.addEventListener('click', (e) => { const b = e.target.closest('[data-week]'); if (b) flushDiary().then(() => go('week', b.dataset.week)).catch(showError); });
async function renderWeek(monday) {
  if (monday > surveyWeek(today())) monday = surveyWeek(today()); // laufende Woche erst ab Sonntag
  const id = weekEntryId(monday), entry = await store.getEntry(id), el = $('week-form'), back = () => go('diary', addDays(monday, 6) > today() ? today() : addDays(monday, 6));
  el.innerHTML = weekFormHtml(monday, entry && !entry.deleted_at ? entry : null);
  $('week-back').onclick = back;
  $('week-save').onclick = async () => {
    const v = readWeek(el), n = W_FIELDS.filter((f) => v[f] !== null).length;
    if (!n) { $('week-status').textContent = 'Noch keine Antwort gewählt.'; return; }
    if (n < W_FIELDS.length && !el.dataset.partial) { el.dataset.partial = '1'; $('week-status').textContent = `${W_FIELDS.length - n} von ${W_FIELDS.length} Zeilen sind noch offen. Nochmal „Speichern“ tippen, um sie leer zu lassen.`; return; }
    await store.putEntry({ entry_id: id, kind: 'week', datetime: new Date(monday + 'T12:00:00').toISOString(), source: 'EKG-Logger (Wochenfragebogen)', quality: 'eigene Angabe', week_start: monday, answered_at: new Date().toISOString(), ...v });
    scheduleBackup(); await back(); banner(''); $('diary-saved').textContent = `Wochenfragebogen ${weekLabel(monday)} gespeichert`;
  };
  delete el.dataset.partial;
}
async function flushDiary() { if (diarySaveTimer) await saveDiary(); }
async function goDay(n) { await flushDiary(); const k = shiftDay(diaryDate, n); if (k > today()) return; await renderDiary(k); }
$('day-prev').onclick = () => goDay(-1);
$('day-next').onclick = () => goDay(1);
// Wischen: nach rechts = Vortag, nach links = Folgetag
{
  let x0 = null, y0 = null;
  const card = $('diary-card');
  card.addEventListener('touchstart', (e) => { if (e.target.closest('input, textarea')) { x0 = null; return; } x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  card.addEventListener('touchend', (e) => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
    if (Math.abs(dx) > 70 && Math.abs(dx) > 1.5 * Math.abs(dy)) goDay(dx > 0 ? -1 : 1);
  }, { passive: true });
}
/** Laufendes Vollbackup nach Änderungen: entprellt, im geschützten Speicher höchstens alle 3 Tage, sonst alle 10 min (still, nur mit erlaubtem Backup-Ordner) */
let backupPending = false, backupDueAt = 0;
const measuring = () => !!rec || !!(practice && !practice.done);
async function scheduleBackup() {
  if (!S.autoBackup) return;
  await backup.noteChange().catch(() => {});
  await planBackup();
}
/** Ausstehendes Backup einplanen; auch beim Start, falls die App vorher geschlossen wurde */
async function planBackup() {
  if (!S.autoBackup) return;
  const b = await backup.backupState();
  if (!b.pending) return;
  backupPending = true; backupDueAt = b.dueAt;
  clearTimeout(backupTimer);
  backupTimer = setTimeout(runPendingBackup, b.delay);
}
function cancelBackup() { clearTimeout(backupTimer); backupPending = false; }
/** Ausstehendes Backup starten, sobald es fällig ist; nie während einer Messung (dann in 1 min erneut versuchen) */
function runPendingBackup() {
  if (!backupPending || !S.autoBackup || Date.now() < backupDueAt) return; // noch nicht fällig: der Zeitgeber bleibt gestellt
  clearTimeout(backupTimer);
  if (measuring()) { backupTimer = setTimeout(runPendingBackup, 60000); return; }
  backupPending = false;
  backup.autoBackup().catch(() => {});
}
// Seite geht in den Hintergrund oder wird geschlossen: ausstehendes Backup sofort starten (best effort)
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') runPendingBackup(); });
addEventListener('pagehide', runPendingBackup);

// ---------- Verlauf
async function renderHistory() {
  const { rows, entries } = await loadRows();
  for (const b of document.querySelectorAll('[data-tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === S.histTab));
  const width = cardW();
  if (S.histTab === 'ueberblick') { renderOverview(rows, entries, width); return; }
  const out = historyTabHtml(S.histTab, rows, { lage: S.histLage, includeSummaries: S.histSummaries, range: S.histRange ?? '91', width, weeks: weeksOf(entries), events: eventsOf(entries) });
  $('hist-filter').innerHTML = out.filter;
  $('history').innerHTML = out.body;
}
// Überblick: gewählter Tag und Zeitraum; Antippen oder Pfeiltasten wechseln den Tag, ohne die Seite neu aufzubauen
let ov = null; // { days, calc, sel, width, date }
function renderOverview(rows, entries, width) {
  const days = overviewDays(rows, today(), { events: eventsOf(entries) }), calc = overviewCalc(days, { heavy: pv('overview.load_threshold') });
  const old = ov?.date ? days.findIndex((d) => d.date === ov.date) : -1;
  ov = { days, calc, width, date: ov?.date ?? null, sel: old >= 0 ? old : defaultDay(days) };
  if (days.length) ov.sel = Math.max(days.length - ovSpan(), ov.sel);
  $('hist-filter').innerHTML = '';
  $('history').innerHTML = overviewHtml(days, calc, { width, span: S.ovSpan, sel: ov.sel });
}
const ovSpan = () => spanFor(ov.days, S.ovSpan).n;
function pickDay(i, focus) {
  const n = ov.days.length, sel = Math.max(n - ovSpan(), Math.min(n - 1, i));
  if (sel !== ov.sel) {
    ov.sel = sel; ov.date = ov.days[sel].date;
    $('ov-big').innerHTML = timelineSvg(ov.days, ov.calc, { width: ov.width, span: ovSpan(), sel }).inner;
    $('ov-day').innerHTML = dayHtml(ov.days, sel, ovSpan());
  }
  if (focus) ($(focus).disabled ? $('ov-big') : $(focus)).focus({ preventScroll: true });
}
function pickAt(e) {
  const svg = e.target.closest?.('#ov-big'); if (!svg) return;
  const { left, bw } = timelineGeom(ov.width, ovSpan()), r = svg.getBoundingClientRect(), x = (e.clientX - r.left) * (ov.width / r.width);
  if (x >= left - 4) pickDay(ov.days.length - ovSpan() + Math.floor((x - left) / bw));
}
$('history').addEventListener('click', async (e) => {
  const sp = e.target.closest('[data-ovspan]');
  if (sp) { S.ovSpan = Number(sp.dataset.ovspan); await store.setSetting('ovSpan', S.ovSpan); await renderHistory(); return document.querySelector(`[data-ovspan="${S.ovSpan}"]`)?.focus({ preventScroll: true }); }
  if (e.target.closest('#ov-prev')) return pickDay(ov.sel - 1, 'ov-prev');
  if (e.target.closest('#ov-next')) return pickDay(ov.sel + 1, 'ov-next');
  pickAt(e);
});
$('history').addEventListener('pointermove', (e) => { if (e.buttons) pickAt(e); });
$('history').addEventListener('keydown', (e) => {
  const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (d && e.target.id === 'ov-big') { e.preventDefault(); pickDay(ov.sel + d); }
});
// Handy gedreht oder Fenster geändert: Grafik in der neuen Breite zeichnen
addEventListener('resize', () => { if ($('ov-big') && !document.querySelector('[data-view="history"]').hidden && cardW() !== ov.width) renderHistory(); });
$('hist-tabs').onclick = async (e) => {
  const b = e.target.closest('[data-tab]'); if (!b) return;
  S.histTab = b.dataset.tab; await store.setSetting('histTab', S.histTab); renderHistory();
};
$('hist-filter').onclick = async (e) => {
  const b = e.target.closest('[data-hlage]');
  if (b) { S.histLage = b.dataset.hlage; await store.setSetting('histLage', S.histLage); return renderHistory(); }
  const rg = e.target.closest('[data-hrange]');
  if (rg) { S.histRange = rg.dataset.hrange; await store.setSetting('histRange', S.histRange); return renderHistory(); }
};
$('history').addEventListener('click', (e) => {
  if (e.target.closest('[data-act="more-rows"]')) { for (const tr of $('history').querySelectorAll('tr[data-more]')) tr.hidden = false; e.target.remove(); }
});
// Touch: Wert unter dem Finger zeigen
function chartTip(ev) {
  const svg = ev.target.closest?.('svg[data-tc]'); if (!svg) return;
  const fig = svg.parentElement, pts = JSON.parse(svg.dataset.tc || '[]'); if (!pts.length) return;
  const r = svg.getBoundingClientRect(), x = (ev.clientX - r.left) * (svg.viewBox.baseVal.width / r.width);
  let best = pts[0]; for (const p of pts) if (Math.abs(p[0] - x) < Math.abs(best[0] - x)) best = p;
  let tip = fig.querySelector('.tc-tip'); if (!tip) { tip = document.createElement('div'); tip.className = 'tc-tip'; tip.setAttribute('role', 'status'); fig.append(tip); }
  let line = svg.querySelector('.tc-cross'); if (!line) { line = document.createElementNS('http://www.w3.org/2000/svg', 'line'); line.setAttribute('class', 'tc-cross'); svg.append(line); }
  const vb = svg.viewBox.baseVal; line.setAttribute('x1', best[0]); line.setAttribute('x2', best[0]); line.setAttribute('y1', 10); line.setAttribute('y2', vb.height - 24);
  tip.style.top = (r.top - fig.getBoundingClientRect().top + 4) + 'px'; tip.textContent = best[1]; tip.style.left = Math.min(Math.max(0, best[0] * r.width / vb.width - 60), r.width - 150) + 'px';
}
$('history').addEventListener('pointerdown', chartTip);
$('history').addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'mouse') chartTip(e); });
$('hist-filter').onchange = async (e) => {
  if (e.target.id === 'f-summaries') { S.histSummaries = e.target.checked; await store.setSetting('histSummaries', S.histSummaries); renderHistory(); }
};

// Schwebende Fortschrittsanzeige: läuft Import oder Auswertung, ist sie auf jeder Seite zu sehen; ein Tipp führt zurück
const jobs = { import: null, ana: null }; // { text, part (0–1 oder null), go, busy }
let jobLock = null, anaSeq = 0;
function setJob(kind, job) { jobs[kind] = job; drawJob(); keepAwake(); }
function drawJob() {
  const el = $('job'), j = jobs.import ?? jobs.ana, pct = j?.part != null ? Math.floor(100 * j.part) : null;
  document.title = j?.busy && pct != null ? `${pct} % · EKG-Logger` : 'EKG-Logger'; // auch in der Tab-Übersicht von Chrome zu sehen
  el.hidden = !j || !document.querySelector('[data-view="measure"]').hidden || (j.go === 'import' && !document.querySelector('[data-view="import"]').hidden);
  if (!j) return;
  $('job-ring').style.strokeDashoffset = String(100 - 100 * (j.part ?? 1));
  el.classList.toggle('waiting', j.busy && j.part == null);
  $('job-pct').textContent = j.busy ? (pct != null ? `${pct}` : '') : '✓';
  $('job-text').textContent = j.text;
}
$('job').onclick = () => { const j = jobs.import ?? jobs.ana; if (!j) return; if (!j.busy && j.done) setJob(jobs.import ? 'import' : 'ana', null); go(j.go); };
/** Solange etwas läuft, den Bildschirm anlassen: Android hält Seiten bei dunklem Bildschirm an */
async function keepAwake() {
  const want = !!(jobs.import?.busy || jobs.ana?.busy);
  if (!want) { const l = jobLock; jobLock = null; (await l)?.release?.().catch(() => {}); return; }
  if (!jobLock && document.visibilityState === 'visible') {
    const mine = jobLock = navigator.wakeLock?.request('screen').catch(() => null) ?? null;
    (await mine)?.addEventListener('release', () => { if (jobLock === mine) jobLock = null; });
  }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') keepAwake(); });

/** Fehlende oder veraltete Auswertungen nachholen. Läuft unabhängig von der offenen Seite, danach Verlauf auffrischen */
async function analyseMissing(progress = () => {}, target = 'history') {
  const my = ++anaSeq, mine = (job) => { if (my === anaSeq) setJob('ana', job); };
  let n = 0;
  try {
    n = await analyzer.ensureAll((d, all) => {
      if (all) mine({ text: `Auswertung ${d} von ${all}`, part: d / all, go: target, busy: true });
      progress(d, all);
    });
  } catch (e) { mine(null); throw e; }
  const ready = n ? { text: 'Auswertung fertig', part: 1, go: target, busy: false, done: true } : null;
  mine(ready);
  if (ready) setTimeout(() => { if (jobs.ana === ready) setJob('ana', null); }, 6000);
  if (n && !document.querySelector('[data-view="history"]').hidden) await renderHistory();
}

// ---------- Import
/** Vorschau: was sich an schon Vorhandenem ändert, je Angabe bisher → neu */
function mergeBox(merges) {
  if (!merges.length) return '';
  const kind = { rec: 'Messung', event: 'Belastung', week: 'Wochenfragebogen', summary: 'Eintrag' }, n = merges.reduce((a, m) => a + m.changes.length, 0);
  const when = (m) => new Date(m.datetime).toLocaleString('de-DE', m.kind === 'day' || m.kind === 'week' ? { dateStyle: 'short' } : { dateStyle: 'short', timeStyle: 'short' });
  return `<details class="merge"${n <= 15 ? ' open' : ''}><summary>${n} ${n === 1 ? 'Angabe ist' : 'Angaben sind'} im Backup anders (bisher → neu)</summary>
    <ul class="small">${merges.map((m) => `<li><b>${when(m)}${kind[m.kind] ? ` · ${kind[m.kind]}` : ''}</b>${m.changes.map((c) => `<br>${esc(c.label)}: ${esc(c.from)} → ${esc(c.to)}`).join('')}</li>`).join('')}</ul></details>
    <label class="check"><input id="import-overwrite" type="checkbox" checked> <span>Vorhandene Angaben mit denen aus dem Backup überschreiben. Ohne Häkchen wird nur ergänzt, was bisher leer ist.</span></label>`;
}

let importSeq = 0; // ein neuer Import übernimmt die Importseite; ein noch laufender rechnet weiter, schreibt aber nichts mehr hinein
async function startImport(files, { firstStart = false } = {}) {
  if (!files?.length) return;
  const my = ++importSeq, current = () => my === importSeq;
  go('import');
  const body = $('import-body'), prog = $('import-progress');
  body.innerHTML = '<p>Dateien werden geprüft …</p>'; prog.hidden = false; prog.value = 0;
  let pv;
  const step = (text, part = null) => { if (current()) setJob('import', text ? { text, part, go: 'import', busy: true } : null); };
  step('Backup prüfen', 0);
  try { pv = await importer.inspect([...files], (i, n) => { if (current()) { prog.value = i / n; step('Backup prüfen', i / n); } }); }
  catch (e) { if (current()) { step(null); body.innerHTML = `<p class="warn">${esc(e.message)}</p><button data-go="home">Zurück</button>`; prog.hidden = true; } return; }
  if (!current()) return;
  prog.hidden = true;
  const range = pv.range ? `${pv.range[0].toLocaleDateString('de-DE')} bis ${pv.range[1].toLocaleDateString('de-DE')}` : '–';
  const dupR = pv.recordings.length - pv.newRecordings.length, dupE = pv.entries.length - pv.newEntries.length;
  let replaceBox = '', lost = '';
  if (!firstStart && pv.containers) {
    const ids = new Set(pv.recordings.map((r) => r.study_id)), eids = new Set(pv.entries.map((e) => e.entry_id));
    const [metas, entries] = await Promise.all([store.allMeta(), store.allEntries()]);
    if (!current()) return;
    const lr = metas.filter((m) => !m.deleted_at && !ids.has(String(m.id))).length, le = entries.filter((e) => !e.deleted_at && !eids.has(e.entry_id)).length;
    lost = lr + le ? `Nicht in diesem Backup und danach weg: ${lr} Aufnahmen, ${le} Einträge.` : 'Alle Aufnahmen und Einträge der App sind in diesem Backup enthalten.';
    replaceBox = `<h3>Neu aufsetzen</h3>
    <p class="small">Löscht alles in der App und stellt genau den Stand dieses Backups wieder her, auch die Einstellungen. Änderungen seit diesem Backup gehen verloren.</p>
    ${importer.canReplace(pv) ? `<p class="small${lr + le ? ' warn' : ' muted'}">${lost}</p><div class="btns"><button id="import-replace" class="secondary">Alles löschen und neu aufsetzen</button></div>`
      : '<p class="small warn">Mit dieser Datei nicht möglich: Sie ist leer oder nicht vollständig lesbar.</p>'}`;
  }
  body.innerHTML = `<table>
    <tr><td>Aufnahmen mit Rohdaten</td><td class=n>${pv.recordings.length}</td><td>davon neu ${pv.newRecordings.length}${dupR ? `, ${dupR} schon vorhanden` : ''}</td></tr>
    <tr><td>Einträge ohne Rohdaten</td><td class=n>${pv.entries.length}</td><td>davon neu ${pv.newEntries.length}${dupE ? `, ${dupE} schon vorhanden` : ''}</td></tr>
    <tr><td>Zeitraum</td><td colspan=2>${range}</td></tr></table>
    ${pv.errors.length ? `<p class="warn">Probleme (diese Teile werden nicht übernommen):</p><ul class="small">${pv.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}
    ${mergeBox(pv.merges)}
    <p class="small muted">${pv.merges.length ? 'Alles andere bleibt, wie es ist.' : 'Vorhandenes bleibt, wie es ist.'} Nach dem Import werden alle neuen Aufnahmen ausgewertet.</p>
    <div class="btns"><button id="import-go"${pv.newRecordings.length + pv.newEntries.length + pv.merges.length ? '' : ' disabled'}>Aufnahmen und Einträge importieren</button><button id="import-cancel" class="secondary">Abbrechen</button></div>
    ${replaceBox}
    <div id="import-prefs"></div>`;
  // auf einer anderen Seite: Anzeige führt zurück zur Vorschau
  setJob('import', { text: 'Backup geprüft – weiter', part: 1, go: 'import', busy: false });
  $('import-cancel').onclick = () => { step(null); go(firstStart ? 'welcome' : 'more'); };
  // Einstellungen getrennt bestätigen: Unterschiede alt → neu
  if (pv.prefs) {
    const cur = await prefs.load(), next = prefs.mergeSettings(cur, pv.prefs), d = prefs.diffSettings(cur, next);
    if (!current()) return;
    const sv = (v) => (v == null ? 'leer' : typeof v === 'boolean' ? (v ? 'an' : 'aus') : esc(String(v)));
    $('import-prefs').innerHTML = `<h3>Persönliche Einstellungen</h3>${d.length
      ? `<table><tr><th>Einstellung</th><th>bisher</th><th>neu</th></tr>${d.map((x) => `<tr><td>${esc(x.label)}</td><td>${sv(x.from)}</td><td>${sv(x.to)}</td></tr>`).join('')}</table>
        <div class="btns"><button id="import-prefs-go" class="secondary">Einstellungen übernehmen</button></div>`
      : '<p class="small muted">Gleich wie die aktuellen Einstellungen.</p>'}`;
    if (d.length) $('import-prefs-go').onclick = async () => {
      P = await prefs.save(next); applyPrefs(); scheduleBackup();
      $('import-prefs').innerHTML = '<p class="small">Einstellungen übernommen.</p>';
    };
  }
  $('import-go').onclick = async () => {
    const overwrite = $('import-overwrite')?.checked ?? true;
    for (const b of body.querySelectorAll('button')) b.disabled = true;
    step('Wird eingespielt');
    let res;
    try { res = await importer.apply(pv, { applySettings: firstStart, overwrite }); } catch (e) { return failed('Nicht eingespielt, es wurde nichts verändert.', e); }
    await finish(res);
  };
  if ($('import-replace')) $('import-replace').onclick = async () => {
    if (!confirm(`Alle Daten in der App löschen und dieses Backup neu einspielen?\n\n${lost}\n\nDas lässt sich nicht rückgängig machen.`)) return;
    for (const b of body.querySelectorAll('button')) b.disabled = true;
    cancelBackup(); analyzer.cancel();
    step('Wird neu aufgesetzt');
    let res;
    try { res = await importer.replaceAll(pv); } catch (e) {
      failed('Nicht neu aufgesetzt, deine bisherigen Daten sind unverändert.', e);
      return analyseMissing();
    }
    await finish(res);
  };
  function failed(what, e) {
    if (!current()) { banner(`${what} ${backup.errText(e)}`); return; }
    step(null);
    body.innerHTML = `<p class="warn">${what}</p><p class="small">${esc(backup.errText(e))}${/quota/i.test(e?.name + e?.message) ? ' – Der Speicher reicht nicht. Bitte auf dem Handy Platz schaffen und nochmal versuchen.' : ''}</p><div class="btns"><button data-go="${firstStart ? 'welcome' : 'more'}">Zurück</button></div>`;
    if (document.querySelector('[data-view="import"]').hidden) banner(what);
  }
  async function finish(res) {
    await loadSettings();
    const done = `<p>${res.recordings} Aufnahmen und ${res.entries} Einträge übernommen${res.merged ? `, ${res.merged} schon vorhandene abgeglichen` : ''}.`;
    if (current()) {
      step(null);
      body.innerHTML = `${done} Auswertung läuft …</p><p class="small muted">Du kannst die App währenddessen weiter benutzen; der Fortschritt bleibt unten rechts zu sehen. Wird die App geschlossen, geht es beim nächsten Öffnen von selbst weiter.</p>`;
      prog.hidden = false; prog.value = 0;
    }
    await analyseMissing((d, n) => { if (current()) prog.value = n ? d / n : 1; }, 'import');
    if (!current()) return;
    prog.hidden = true;
    body.innerHTML = `${done} Auswertung fertig.</p><div class="btns"><button data-go="history">Zum Verlauf</button><button data-go="home" class="secondary">Zur Startseite</button></div>`;
  }
}
$('welcome-file').onchange = (e) => startImport(e.target.files, { firstStart: true });
$('import-file').onchange = (e) => startImport(e.target.files);
$('welcome-empty').onclick = async () => { await store.setSetting('welcomed', true); go('home'); };

// ---------- Mehr
async function renderMore() {
  $('set-settle').value = S.settle; $('set-blind').checked = !!S.blind; $('set-autobackup').checked = !!S.autoBackup;
  const ds = await backup.dirState();
  $('backup-dir').hidden = !('showDirectoryPicker' in window);
  $('backup-dir').textContent = ds === 'none' ? 'Backup-Ordner wählen' : 'Anderen Ordner wählen';
  $('backup-dir').className = ds === 'none' ? '' : 'secondary';
  $('backup-now').hidden = ds === 'none';
  $('chat-n').value = String(S.chatN);
  $('ver-app').textContent = APP_VERSION; $('ver-analysis').textContent = ANALYSIS_VERSION; swCacheName().then((n) => { $('ver-cache').textContent = n || 'ohne Service Worker'; });
  $('app-version').textContent = APP_VERSION; $('analysis-version').textContent = ANALYSIS_VERSION;
  const auto = await store.getSetting('lastAutoBackup');
  $('backup-status').textContent = (ds === 'none' ? 'Noch kein Backup-Ordner gewählt. ' : `Backup-Ordner: ${(await store.getSetting('backupDir'))?.name || 'gewählt'}${ds === 'granted' ? '' : ' (Erlaubnis nötig: „Jetzt sichern“)'}. `) +
    (auto?.at ? `Zuletzt gesichert: ${new Date(auto.at).toLocaleString('de-DE')}${auto.size ? `, ${(auto.size / 1048576).toFixed(1)} MB` : ''}.` : 'Noch nicht gesichert.');
  const plan = await backup.backupState();
  if (ds !== 'none' && S.autoBackup && auto?.at && plan.calm) $('backup-status').textContent += ` ${nextBackupText(plan)}`;
  const tryInfo = await store.getSetting('lastAutoBackupTry');
  if (tryInfo && !tryInfo.ok && (!auto?.at || tryInfo.at > auto.at)) $('backup-status').textContent += ` Letzter Versuch ${new Date(tryInfo.at).toLocaleString('de-DE')} ohne Erfolg: ${tryInfo.text}`;
  let st = '';
  try {
    const { home, supported, problem, persisted, estimate: est } = await store.storageState();
    const why = { zusage: 'Chrome hat ihn noch nicht zugesagt. App auf dem Startbildschirm installieren und ein paar Mal benutzen, dann klappt es von selbst.',
      fenster: 'Die App ist noch in einem anderen Fenster oder Tab offen. Dort schließen und neu öffnen.', voll: 'Der Platz auf dem Handy reicht nicht für den Umzug.' }[problem] || 'Der Umzug hat nicht geklappt.';
    st = home === 'bucket' ? 'Geschützter Speicher: an. Chrome lässt die Daten auch bei vollem Handy stehen. Gegen ein verlorenes Handy oder gelöschte Website-Daten hilft nur ein Backup.'
      : supported ? `Geschützter Speicher: noch nicht. ${why} Deine Daten sind unverändert da, wo sie waren.`
      : `Geschützter Speicher: in diesem Browser nicht möglich (Chrome ab Version 122). Dauerhafte Speicherung: ${persisted ? 'gewährt' : 'nicht gewährt (der Browser darf bei Platzmangel löschen; App installieren hilft)'}.`;
    $('move-retry').hidden = home === 'bucket' || !supported;
    if (est) st += ` Belegt: ${(est.usage / 1048576).toFixed(1)} MB von etwa ${(est.quota / 1073741824).toFixed(1)} GB.`;
  } catch { /* egal */ }
  const metas = await store.allMeta(), entries = await store.allEntries();
  st += ` ${metas.filter((m) => !m.deleted_at).length} Aufnahmen, ${entries.filter((e) => !e.deleted_at).length} Einträge ohne Rohdaten.`;
  $('storage-info').textContent = st;
}
$('set-settle').onchange = async () => { S.settle = Math.max(0, Math.min(120, Math.round(+$('set-settle').value || 0))); $('set-settle').value = S.settle; await store.setSetting('settle', S.settle); };
$('set-blind').onchange = async () => { S.blind = $('set-blind').checked; await store.setSetting('blind', S.blind); };
/** Eine Faustregel als Hilfe, nicht vorgewählt. Die 55-%-Regel entfiel: Sie traf die gemessene Schwelle bei ME/CFS nicht (doku/AUDIT_MEDIZIN.md, M9) */
async function renderHrRules() {
  const { rows } = await loadRows();
  const rest = rows.filter((r) => r.kind === 'rec' && ['morgen', 'ruhe'].includes(rowMode(r)) && isRestProtocol(r) && r.lage === 'liegend' && Number.isFinite(r.puls)).slice(-5);
  const rhr = rest.length ? rest.reduce((a, r) => a + r.puls, 0) / rest.length : null;
  const a = rhr ? Math.round(rhr + 15) : null;
  // Puls beim ruhigen Stehen: liegt er schon darüber, taugt die Grenze nicht
  const st = rows.filter((r) => r.kind === 'rec' && Number.isFinite(r.puls_stehen_letzte3 ?? (r.lage === 'stehend' && isRestProtocol(r) ? r.puls : null))).slice(-3).map((r) => r.puls_stehen_letzte3 ?? r.puls);
  const standHr = st.length ? st.reduce((x, y) => x + y, 0) / st.length : null, useless = a && standHr && standHr >= a;
  $('hrlimit-rules').innerHTML = 'Grobe Faustregel für die Pulsgrenze (für Menschen nach Virusinfekten nicht gesichert): ' +
    (a ? `Ruhepuls + 15 = <b>${a}</b> (Ruhepuls ${fmt(rhr)} aus ${rest.length} liegenden Ruhemessungen)${useless ? `. <b>Bei dir unbrauchbar:</b> Schon beim ruhigen Stehen liegt dein Puls bei etwa ${fmt(standHr)}/min.` : ` <button type="button" class="secondary small-btn" data-hr="${a}">übernehmen</button>.`}` : 'Ruhepuls + 15 (noch keine liegende Ruhemessung).') +
    ' Nicht geeignet bei Betablockern. Liegt dein Puls schon beim ruhigen Stehen darüber, ist die Grenze unbrauchbar.';
}
$('hrlimit-rules').onclick = async (e) => { const b = e.target.closest('[data-hr]'); if (b) { P = await prefs.setField('walk.hr_limit_bpm', b.dataset.hr); renderSettings(); } };

// ---------- Persönliche Einstellungen (settings.json)
const GROUPS = { person: 'Person', walk: 'Aktivität und Gehen', breathing: 'Atemübung', rest_reference: 'Startwert für den Vergleich (Ruhe)', night_hrv_reference: 'Nacht-HRV', overview: 'Überblick', compare: 'Vergleich mit deinem Start', display: 'Live-Anzeigen' };
const showVal = (f, v) => (v == null ? 'leer' : f.type === 'bool' ? (v ? 'an' : 'aus') : String(v).replace('.', ','));
async function renderSettings() {
  P = await prefs.load();
  let h = '', grp = '';
  for (const f of prefs.FIELDS) {
    const g = f.path.split('.')[0];
    if (g !== grp) { grp = g; h += `<h3>${GROUPS[g]}</h3>`; }
    const v = prefs.raw(P, f.path), id = 'pf-' + f.path.replace('.', '-');
    let input;
    if (f.type === 'bool') input = `<select id="${id}" data-path="${f.path}"><option value=""${v == null ? ' selected' : ''}>Voreinstellung (${showVal(f, f.def)})</option><option value="true"${v === true ? ' selected' : ''}>an</option><option value="false"${v === false ? ' selected' : ''}>aus</option></select>`;
    else if (f.type === 'enum') input = `<select id="${id}" data-path="${f.path}"><option value="">–</option>${f.options.map((o) => `<option${v === o ? ' selected' : ''}>${o}</option>`).join('')}</select>`;
    else if (f.type === 'date') input = `<input id="${id}" data-path="${f.path}" type="date" value="${esc(v ?? '')}">`;
    else if (f.type === 'text') input = `<input id="${id}" data-path="${f.path}" type="text" maxlength="200" value="${esc(v ?? '')}">`;
    else input = `<input id="${id}" data-path="${f.path}" type="number" inputmode="decimal" min="${f.min}" max="${f.max}" step="${f.step || 1}" value="${v ?? ''}" placeholder="${f.def ?? ''}">`;
    h += `<div class="setting"><label for="${id}">${esc(f.label)}</label><div class="line">${input}<button type="button" class="secondary small-btn" data-reset="${f.path}" title="Zurück auf Voreinstellung"${v == null ? ' disabled' : ''}>Voreinstellung</button></div>
      <span class="def">${f.help ? esc(f.help) + ' ' : ''}Voreinstellung: ${showVal(f, f.def)}</span></div>`;
  }
  $('settings-form').innerHTML = h;
  await renderSettingsInfo();
}
/** Alles außer den Eingabefeldern */
async function renderSettingsInfo() {
  $('settings-status').textContent = P.updated ? `Zuletzt geändert: ${new Date(P.updated).toLocaleString('de-DE')}` : 'Noch nichts geändert.';
  await renderRefInfo();
  await renderHrRules();
}
// ---------- Tageswerte (z. B. Garmin-Stress) für viele Tage auf einmal ins Tagebuch
let dvPlan = null;
async function renderDayValues() {
  const sel = $('dv-field');
  if (!sel.options.length) sel.innerHTML = Object.entries(DAY_FIELDS).map(([k, f]) => `<option value="${k}">${esc(f.label)}</option>`).join('');
  dvPlan = null; $('dv-apply').disabled = true; $('dv-preview').innerHTML = ''; $('dv-status').textContent = '';
}
async function dayEntriesByDate() {
  const out = {};
  for (const e of await store.allEntries()) if (e.kind === 'day' && !e.deleted_at) { const k = dateKey(new Date(e.datetime)); if (!out[k] || e.entry_id === 'day-' + k) out[k] = e; }
  return out;
}
const DV_WORD = { neu: 'neuer Tag', ergaenzen: 'ergänzen', gleich: 'schon vorhanden', abweichend: 'abweichend' };
async function checkDayValues() {
  const field = $('dv-field').value, F = DAY_FIELDS[field];
  const { items, errors } = parseDayValues($('dv-text').value, field, { today: today() });
  dvPlan = { field, rows: planDayImport(items, await dayEntriesByDate(), field, { overwrite: $('dv-overwrite').checked }) };
  const n = dvPlan.rows.filter((r) => r.write).length;
  const keep = dvPlan.rows.filter((r) => r.status === 'abweichend' && !r.write).length;
  $('dv-apply').disabled = !n;
  $('dv-status').textContent = items.length
    ? `${items.length} Tage erkannt: ${n} werden übernommen${keep ? `, ${keep} abweichende bleiben unverändert` : ''}${errors.length ? `, ${errors.length} Zeilen nicht lesbar` : ''}.`
    : errors.length ? `Keine Zeile lesbar (${errors.length}).` : 'Bitte Daten einfügen.';
  $('dv-preview').innerHTML = (dvPlan.rows.length ? `<div class="scroll"><table><tr><th>Datum</th><th>${esc(F.short)}</th><th>bisher</th><th></th></tr>${[...dvPlan.rows].reverse().map((r) =>
    `<tr class="dv-${r.status}"><td>${r.datum.slice(8)}.${r.datum.slice(5, 7)}.${r.datum.slice(0, 4)}</td><td class=n>${fmt(r.v)}</td><td class=n>${r.old == null ? '' : fmt(r.old)}</td><td>${DV_WORD[r.status]}${r.status === 'abweichend' ? (r.write ? ' → ersetzen' : ' → bleibt') : ''}</td></tr>`).join('')}</table></div>` : '')
    + (errors.length ? `<p class="small warn">Nicht gelesen:</p><ul class="small">${errors.map((e) => `<li>Zeile ${e.line}: ${esc(e.text)} (${esc(e.reason)})</li>`).join('')}</ul>` : '');
}
async function applyDayValues() {
  if (!dvPlan) return;
  const { field, rows } = dvPlan, byDate = await dayEntriesByDate();
  let n = 0;
  for (const r of rows.filter((x) => x.write)) {
    const prev = byDate[r.datum];
    const [y, m, d] = r.datum.split('-').map(Number);
    await store.putEntry(prev ? { ...prev, [field]: r.v } : {
      entry_id: 'day-' + r.datum, datetime: new Date(y, m - 1, d, 12).toISOString(), source: 'EKG-Logger (Tagebuch)', quality: 'eigene Angabe', kind: 'day',
      protocol: null, posture: null, context: null, hr_bpm: null, rmssd_ms: null, sdnn_ms: null, lf_ms2: null, hf_ms2: null, lf_hf: null, stressindex: null,
      extra_beats: null, stand_rise_bpm: null, wellbeing_0_10: null, garmin_night_hrv_ms: null, steps: null, garmin_stress: null, note: null, symptoms: null, activities: null,
      [field]: r.v,
    });
    n++;
  }
  scheduleBackup();
  await checkDayValues();
  $('dv-status').textContent = `${n} ${n === 1 ? 'Tag' : 'Tage'} übernommen (${DAY_FIELDS[field].short}). ` + $('dv-status').textContent;
}
$('dv-check').onclick = () => checkDayValues().catch(showError);
$('dv-apply').onclick = () => applyDayValues().catch(showError);
for (const id of ['dv-field', 'dv-overwrite']) $(id).addEventListener('change', () => { if (dvPlan) checkDayValues().catch(showError); });
$('dv-text').addEventListener('input', () => { dvPlan = null; $('dv-apply').disabled = true; });

/** Welcher Bezug gilt gerade, je Lage (Tageszeit von jetzt) */
async function renderRefInfo() {
  const { rows } = await loadRows();
  const kontext = autoContext(new Date().getHours());
  const parts = ['liegend', 'sitzend', 'stehend'].map((lage) => {
    const R = referenceFor(rows, { id: '__jetzt__', time: Date.now(), lage, kontext });
    const t = R.kind === 'lage_tageszeit' ? `eigene Messungen (${R.label})` : R.kind === 'lage' ? `eigene Messungen (${R.label})`
      : R.kind === 'settings' ? `Startwert aus den Einstellungen${R.source ? ' – ' + R.source : ''}` : 'kein Vergleich (weniger als 5 Tage mit Messung, kein passender Startwert)';
    return `<b>${lage}</b>: ${esc(t)}`;
  });
  $('ref-info').innerHTML = `Bezug für den Vergleich jetzt (${kontext === 'tagsueber' ? 'tagsüber' : kontext}):<br>${parts.join('<br>')}`;
}
$('settings-form').onchange = async (e) => {
  const el = e.target.closest('[data-path]'); if (!el) return;
  const typed = el.value;
  P = await prefs.setField(el.dataset.path, typed);
  applyPrefs();
  const f = prefs.FIELDS.find((x) => x.path === el.dataset.path);
  if (typed !== '' && prefs.raw(P, f.path) == null) banner(`${f.label}: Wert außerhalb des erlaubten Bereichs, Voreinstellung gilt.`);
  // nur dieses Feld aktualisieren: Neuzeichnen würde löschen, was inzwischen im nächsten Feld getippt wird
  const v = prefs.raw(P, f.path); if (el.value === typed) el.value = v ?? '';
  el.closest('.setting').querySelector('[data-reset]').disabled = v == null;
  await renderSettingsInfo();
  scheduleBackup();
};
$('settings-form').onclick = async (e) => {
  const b = e.target.closest('[data-reset]'); if (!b) return;
  P = await prefs.setField(b.dataset.reset, null); applyPrefs(); await renderSettings(); scheduleBackup();
};
$('settings-export').onclick = () => backup.download(new Blob([prefs.settingsJson(P)], { type: 'application/json' }), prefs.SETTINGS_FILE);
$('settings-file').onchange = async (e) => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  try {
    const incoming = prefs.parseSettings(await file.text());
    const next = prefs.mergeSettings(P, incoming);
    const d = prefs.diffSettings(P, next);
    if (!d.length) { $('settings-status').textContent = 'Die Datei enthält dieselben Einstellungen.'; return; }
    if (!confirm('Einstellungen übernehmen?\n\n' + d.map((x) => `${x.label}: ${x.from ?? 'leer'} → ${x.to ?? 'leer'}`).join('\n'))) return;
    P = await prefs.save(next); applyPrefs(); await renderSettings(); scheduleBackup();
  } catch (err) { $('settings-status').textContent = 'Nicht übernommen: ' + err.message; }
};
$('set-autobackup').onchange = async () => { S.autoBackup = $('set-autobackup').checked; await store.setSetting('autoBackup', S.autoBackup); };
$('chat-n').onchange = async () => { S.chatN = +$('chat-n').value; await store.setSetting('chatN', S.chatN); };

async function fullBackup(share) {
  banner('Vollbackup wird erstellt …');
  const { blob, count, entries } = await backup.buildBackup();
  const name = backup.fullBackupName();
  if (share) await offerShare(blob, name); else backup.download(blob, name);
  banner(`Vollbackup mit ${count} Aufnahmen und ${entries} Einträgen (${(blob.size / 1048576).toFixed(1)} MB) erstellt.`);
  renderMore();
}
$('full-backup').onclick = () => fullBackup(true).catch((e) => log(e.message));
$('backup-dir').onclick = async () => {
  try {
    const h = await window.showDirectoryPicker({ id: 'hrv-backup', mode: 'readwrite' });
    const old = await store.getSetting('backupDir');
    if (!(await old?.isSameEntry?.(h))) await store.setSetting('lastAutoBackup', null); // anderer Ordner: ein dort vorhandenes Backup aufheben
    await store.setSetting('backupDir', h);
    await backupNow();
  } catch (e) { if (e.name !== 'AbortError') log(e.message); }
  renderMore();
};
/** Vollbackup jetzt in den Ordner schreiben (aus einem Tipp: fragt bei Bedarf die Erlaubnis neu an) */
async function backupNow() {
  // Sofort (frischer Tipp) die Erlaubnis erfragen: bei bereits erteilter Erlaubnis kommt keine Abfrage. Danach mit demselben Handle schreiben
  // und den echten Fehler zeigen, statt vorab per queryPermission zu urteilen (das meldete trotz Zusage „Erlaubnis fehlt“).
  const dir = await backup.requestDir();
  if (!dir) { banner('Ohne Erlaubnis kann die App nicht in den Ordner schreiben. Unter „Mehr → Sichern“ den Ordner neu wählen.'); return; }
  banner('Vollbackup wird geschrieben …');
  const b = await backup.autoBackup({ dir, force: true });
  banner(b.text);
}
$('backup-now').onclick = () => backupNow().then(renderMore).catch((e) => log(e.message));
/** „Nächstes automatisches Backup ab 26. Dezember.“ */
function nextBackupText({ dueAt, due }) {
  return due ? 'Nächstes automatisches Backup: nach der nächsten Änderung.' : `Nächstes automatisches Backup ab ${new Date(dueAt).toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })}.`;
}
async function lastBackupInfo() {
  const st = await backup.dirState(), auto = await store.getSetting('lastAutoBackup');
  if (st === 'granted' && auto?.at) return { ok: true, text: `Vollbackup aktualisiert: ${auto.name} (${new Date(auto.at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}).` };
  return { ok: false, state: st, text: st === 'none' ? 'Kein Backup-Ordner gewählt.' : 'Backup-Ordner braucht Erlaubnis.' };
}
async function chatPack(share) {
  $('chat-status').textContent = 'Chat-Paket wird erstellt …';
  const p = await backup.buildChatPackage(S.chatN);
  const mb = p.blob.size / 1048576;
  $('chat-status').textContent = `${p.rows} Zeilen, ${p.raw} Rohdaten-Aufnahmen, ${mb.toFixed(1)} MB${mb > 5 ? ' – größer als 5 MB: weniger Rohdaten wählen' : ''}.`;
  if (share) await offerShare(p.blob, p.name); else backup.download(p.blob, p.name);
}
$('chat-pack').onclick = () => chatPack(true).catch((e) => log(e.message));
$('chat-pack-dl').onclick = () => chatPack(false).catch((e) => log(e.message));
$('copy-short').onclick = async () => {
  const { rows } = await loadRows();
  const md = shortMarkdown(rows.filter((r) => rowMode(r) !== 'atemuebung'));
  try { await navigator.clipboard.writeText(md); $('chat-status').textContent = 'Kurzfassung (letzte 14 Tage) in die Zwischenablage kopiert.'; }
  catch { $('chat-status').textContent = 'Kopieren nicht möglich. Text unten markieren und kopieren.'; const pre = document.createElement('textarea'); pre.value = md; pre.rows = 8; pre.className = 'grow'; $('chat-status').after(pre); }
};
$('trash-open').onclick = () => go('trash');
$('reanalyse').onclick = async () => {
  const p = $('reanalyse-progress'); p.hidden = false;
  const metas = (await store.allMeta()).filter((m) => !m.deleted_at && m.status !== 'recording');
  let i = 0;
  for (const m of metas) { await analyzer.analyse(m).catch(() => {}); p.value = ++i / metas.length; }
  p.hidden = true; banner(`${metas.length} Aufnahmen neu ausgewertet.`);
};

$('move-retry').onclick = () => { store.retryMove(); location.reload(); }; // der Umzug läuft beim Start, bevor etwas anderes schreibt
$('wipe').onclick = async () => {
  const [metas, entries, last] = await Promise.all([store.allMeta(), store.allEntries(), store.getSetting('lastFullBackup')]);
  if (!confirm(`Alle Daten in der App löschen?\n\n${metas.length} Aufnahmen, ${entries.length} Einträge und alle Einstellungen werden gelöscht, auch der Papierkorb.\n\n` +
    `Letztes Backup im Backup-Ordner: ${last ? new Date(last).toLocaleString('de-DE') : 'keines bekannt'}. Backup-Dateien bleiben erhalten.`)) return;
  if (!confirm('Wirklich endgültig löschen? Ohne Backup sind die Messungen verloren.')) return;
  cancelBackup(); analyzer.cancel();
  try { await store.wipeAll(); } catch (e) { banner('Nicht gelöscht: ' + backup.errText(e)); return; }
  location.replace(location.pathname + location.search); // frisch starten, nichts Altes bleibt im Speicher der Seite
};

// ---------- Papierkorb
async function renderTrash() {
  const metas = (await store.allMeta()).filter((m) => m.deleted_at);
  const entries = (await store.allEntries()).filter((e) => e.deleted_at);
  const items = [...metas.map((m) => ({ id: m.id, kind: 'rec', time: Date.parse(m.started), label: modeLabel({ modus: m.mode, protocol: m.protocol, aktivitaet: m.activity, atemuebung: m.breathing }), deleted_at: m.deleted_at })),
    ...entries.map((e) => ({ id: e.entry_id, kind: 'entry', time: Date.parse(e.datetime), label: e.kind === 'day' ? 'Tagebuch' : 'Eintrag ohne Rohdaten', deleted_at: e.deleted_at }))]
    .sort((a, b) => b.time - a.time);
  $('trash').innerHTML = trashHtml(items);
}
$('trash').onclick = async (e) => {
  const act = e.target.closest('[data-act]')?.dataset.act, li = e.target.closest('[data-id]');
  if (!act || !li) return;
  const { id, kind } = li.dataset;
  if (act === 'restore') {
    if (kind === 'rec') { const m = await store.getMeta(id); delete m.deleted_at; await store.putMeta(m); }
    else { const en = await store.getEntry(id); delete en.deleted_at; await store.putEntry(en); }
  } else if (act === 'purge') {
    if (!confirm('Endgültig löschen? Das lässt sich nicht rückgängig machen.')) return;
    if (kind === 'rec') await store.deleteRec(id); else await store.deleteEntryForever(id);
  }
  renderTrash();
};
async function purgeTrash() {
  const limit = Date.now() - TRASH_DAYS * 86400000;
  for (const m of await store.allMeta()) if (m.deleted_at && Date.parse(m.deleted_at) < limit) await store.deleteRec(m.id);
  for (const e of await store.allEntries()) if (e.deleted_at && Date.parse(e.deleted_at) < limit) await store.deleteEntryForever(e.entry_id);
}

// ---------- Start
async function loadSettings() {
  Object.assign(S, DEFAULTS, Object.fromEntries(Object.entries(await store.allSettings()).filter(([k]) => k in DEFAULTS)));
  setActCats(S.actCat);
  await loadPrefs();
}
async function loadPrefs() {
  prefs.resetCache();
  P = await prefs.load();
  applyPrefs();
}
function applyPrefs() {
  setCustomBreath(Number(pv('breathing.inhale_s')), Number(pv('breathing.exhale_s')));
  setCompareFrom(P.compare?.start_date || null, P.compare?.start_reason || '');
  setStartMark(P.compare?.start_date || null);
  analyzer.setAge(P.person?.age_years ?? null);
  setReferenceSettings({ rest: P.rest_reference || null, nightLow: Number.isFinite(P.night_hrv_reference?.low_ms) ? P.night_hrv_reference.low_ms : null });
}
store.onNotice((m) => banner(m));
if (canSw) setupSw().then((ok) => { if (!ok) console.warn('Service Worker', swError); });
(async () => {
  if (!navigator.bluetooth) $('nobt').hidden = false;
  try { await store.isEmpty(); } catch (e) { banner('Datenbank nicht verfügbar: ' + e.message); show('home'); return; }
  for (const m of await store.allMeta()) if (m.status === 'recording') { m.status = 'interrupted'; m.warnings = [...(m.warnings || []), 'Seite wurde während der Aufnahme geschlossen']; await store.putMeta(m); }
  await loadSettings();
  navigator.storage?.persist?.().catch(() => {});
  await purgeTrash();
  if ((await store.isEmpty()) && !(await store.getSetting('welcomed'))) show('welcome');
  else await route();
  // gemerkten Gurt erst danach abfragen: getDevices() kann auf manchen Geräten lange dauern
  PolarH10.remembered().then((known) => { if (known) handlers.status(`Gurt bekannt: ${known.name}. „Messung starten“ verbindet direkt.`); });
  analyseMissing().catch((e) => console.warn(e));
  planBackup().catch((e) => console.warn(e));
})();

window.__ekg = { get rec() { return rec; }, get practice() { return practice; }, get dev() { return dev; }, stopRecording, store, recordingZipBytes, analyzer, backup, importer, estimateFs, fmt };
window.__ekgReady = true; // Startprüfung (boot-check.js): Programm vollständig geladen
