import { PolarH10, DemoH10, ECG_FS } from './ble.js';
import * as store from './store.js';
import { recordingZipBytes, recordingFileMap, exportName, APP_VERSION, effectiveContext } from './recfiles.js';
import * as analyzer from './analyzer.js';
import * as importer from './importer.js';
import * as backup from './backup.js';
import { curveExport, CURVE_NAME, CURVE_DAYS } from './curveexport.js';
import { kiExport, KI_NAME } from './kiexport.js';
import { doctorData, doctorHtml, DOC_NAME } from './arzt.js';
import { shownPlans, heavyDay, planCard, planEntry, planError, planDay, plansOf, isOver, startOf } from './plan.js';
import { buildAnonExport, ANON_NAME } from './anonexport.js';
import { icon } from './icons.js';
import { buildRows, shortMarkdown, modeLabel, rowMode, MODES, referenceFor, setReferenceSettings, isRestProtocol, setActCats, actCat, parseLevels, levelsString } from './history.js';
import { resultHtml, listItem, historyTabHtml, trashHtml, diaryHtml, readDiary, DIARY_SYMPTOMS, DIARY_ACTIVITIES, standSymChips, estNote, backupLine } from './views.js';
import { setCompareFrom } from './start.js';
import { setStartMark } from './charts.js';
import { overviewDays, overviewCalc, compareStates, withWatch, withScores } from './overview.js';
import { overviewHtml, timelineSvg, timelineGeom, dayHtml, spanFor, defaultDay, homeTrend, HOME_TABS, homeTrendDay, homeTrendGeom, homeTrendSvg, homeTrendKey, homeTrendHtml } from './overviewview.js';
import { extraBeats, extraBeatsHtml } from './extrabeats.js';
import { followHtml, readState, morningHtml, readHead, eventsHtml, readEvent, eventDraft, weekFormHtml, readWeek } from './surveyview.js';
import { crashFollow, dayState, headAsk, HEAD_F, eveningDone, Q_FIELDS, qAnswered, eventsOf, weeksOf, actsOf, weekEntryId, W_FIELDS, mondayOf, addDays, weekLabel, estAfterEdit, withoutEst } from './survey.js';
import { fillAt, breathSetupHtml, paceHtml, paceNumber, clampPace, dotAt, waveLoop, SIGH, SLOW } from './breathview.js';
import * as bellySensor from './bellysensor.js';
import { bellyResult } from './analysis/belly.js';
import { bellyCard } from './bellyview.js';
import { BREATH, BREATH_WORD, RESONANCE, phaseAt as breathPhase, bowl, setCustomBreath, inhaleExhale, cycleS, wholeCycles } from './breath.js';
import { RES, resonancePlan, testState } from './resonance.js';
import { resonanceHtml } from './resonanceview.js';
import * as prefs from './prefs.js';
import { DAY_FIELDS, parseDayValues, planDayImport } from './dayvalues.js';
import { buildPrompt, parseNachtrag, planNachtrag, showFields, estimatedDays } from './nachtrag.js';
import * as garmin from './garmin.js';
import { nightGauges, morningGauge, hasNight, stripHtml, garminHistoryHtml, garminMoreHtml } from './garminview.js';
import * as daycurve from './daycurve.js';
import { dayLoad, dayScores, mindBook, offDays, CURVE_ACTS } from './dayload.js';
import { dayHtml as curveHtml, headHtml, sheetHtml, geom as curveGeom } from './dayview.js';
import * as screentime from './screentime.js';
import * as phonepulse from './phonepulse.js';
import * as calls from './calls.js';
import * as recacts from './recacts.js';
import { VALUES, valueHtml } from './detailview.js';
import { setAreas, areaWeek, withAreas } from './areas.js';
import { preCrash, withTalk } from './precrash.js';
import { areasHtml, preCrashHtml } from './precrashview.js';
import * as computertime from './computertime.js';
import { computerHtml, computerMoreHtml } from './computerview.js';
import { screenHistoryHtml, screenGauges, screenMoreHtml, pulseHtml, sitHtml } from './screenview.js';
import { buildReport, reportName } from './report.js';
import { liveVals, rmssdVals, livePast, pastText } from './kpi.js';
import { setChartWidth } from './charts.js';
import { ANALYSIS_VERSION, autoContext } from './analysis/auswertung.js';
import { fmtDur, esc, fmt } from './analysis/format.js';
import { LiveDash, CaptureBuffer, DASH, dashConfig, rmssdPoint } from './livedash.js';
import { limitAlertStep } from './live.js';
import { StandDetector, MotionMeter } from './motion.js';
import { BP_PLAN, BP_MIN, STAND_S, LIE_S } from './analysis/orthostase.js';
const BP_GRACE_S = 180; // so lange darf der Stehtest nach den 10 min für die letzte Blutdruck-Eingabe weiterlaufen
import { lineChartSvg, rmssdLines, dashHtml, thinPts, RANGES } from './liveview.js';
import { buzz, BUZZ } from './buzz.js';
import { BREATH_ART } from './pacerart.js';
import { dimSvg, waveRuns, DIM } from './dimview.js';
import { EkgScreen } from './ekglive.js';
import { EKG, SYMPTOM, spotLabel, ekgSignal } from './analysis/ekg.js';
import { parseRecordingFiles } from './analysis/parse.js';
import { ekgStrip } from './ekgchart.js';
import { ekgRow, sigRange, buildEkgReport } from './ekgresult.js';
import { PC, PulseTrace, pulseRange, pulseCurveSvg } from './pulsecurve.js';
/** Innenbreite einer Karte in CSS-Pixeln: Grafiken werden in dieser Breite gezeichnet */
const cardW = () => Math.max(260, Math.min(720, (document.querySelector('main')?.clientWidth || 400) - 56));

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
let dev = null, rec = null, wakeLock = null, audio = null, useChooser = false;
const DEFAULTS = { settle: 60, blind: true, autoBackup: true, chatN: 3, lastCtx: {},
  mode: 'morgen', morningStand: false, hrLimit: null, age: null,
  sound: true, histTab: 'ueberblick', ovSpan: 14, homeTrend: 'befinden', histLage: '', histSummaries: true, histRange: '91',
  customSymptoms: [], customActivities: [], actCat: {}, actArea: {}, diaryHidden: { act: [], sym: [] }, diaryRemoved: { act: [], sym: [] }, liveRange: 300, liveAlarm: false, liveLage: 'liegend', breathArt: 'monstera', breathStrap: true, breathBelly: false, breathDur: 10, actKind: 'spaziergang', ekgMin: 5, ekgPosture: 'liegend',
  breathPace: SLOW.start, breathSlow: null, resTest: null, resShow: null }; // Tempo der Atemübung ('seufzen' oder p + Atemzüge pro Minute); zuletzt gewähltes langsames Tempo; laufender Resonanztest; Test, dessen Ergebnis vorzeitig gezeigt wird
// Demo-Gurt nur für automatische Tests (Adresse mit ?demo), nicht in der Oberfläche
const DEMO = params.has('demo');
const APP_TITLE = document.title; // „EKG-Logger“, in der Android-App „PAISPace“ (native.js)
const RECOVERY_S = 125; // auf Wunsch „2 min stehen“ nach dem Gehen, danach automatisches Ende
/** Seit 3.0 fest statt wählbar. Nicht in DEFAULTS: früher gespeicherte Werte gelten damit nicht mehr */
const FIXED = { restPosture: 'liegend', restMin: 5, route: 'TT', recoveryPosture: 'stehend', breath: 'seufzen' };
const S = { ...DEFAULTS, ...FIXED };
let P = prefs.emptySettings(); // persönliche Einstellungen (settings.json)
const pv = (path) => prefs.eff(P, path);
const hrLimit = () => (Number(pv('walk.hr_limit_bpm')) > 0 ? Number(pv('walk.hr_limit_bpm')) : null);
const TRASH_DAYS = 30;

// ---------- Navigation
const VIEWS = ['welcome', 'home', 'live', 'measure', 'result', 'history', 'diary', 'import', 'more', 'trash', 'settings', 'dayvalues', 'nachtrag', 'practice', 'setup', 'week', 'manual', 'resonance', 'value'];
let routeSeq = 0; // spätere Ansichtswechsel (auch der Import) gewinnen gegen noch laufende Aufbauten
function show(view) { routeSeq++; showView(view); }
function showView(view) {
  for (const v of VIEWS) document.querySelector(`[data-view="${v}"]`).hidden = v !== view;
  for (const b of document.querySelectorAll('button.nav')) b.classList.toggle('active', b.dataset.go === (view === 'setup' || view === 'resonance' ? 'live' : view === 'value' ? 'home' : view));
  document.querySelector('header.menu').hidden = document.querySelector('nav').hidden = view === 'measure' || view === 'welcome' || view === 'practice';
  document.body.dataset.page = view; // Lage der Sonne und Platz für das Menü (style.css)
  window.scrollTo(0, 0); sideRun();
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
  await flushDiary().catch(showError); // Eingaben der letzten Sekunde, bevor das Formular verschwindet
  if (!starting) startMsg('');
  if (view !== 'practice' && practice) stopPractice();
  if (dc?.form && view && view !== 'home') { dc.form = null; sheetStep = false; drawSheet(); } // anderswohin gewechselt: Eintragen schließen
  switch (view) {
    case 'live': loadLivePast(); await renderMeasure(); return show('live');
    case 'history': await renderHistory(); return show('history');
    case 'more': await renderMore(); return show('more');
    case 'trash': await renderTrash(); return show('trash');
    case 'settings': await renderSettings(); return show('settings');
    case 'week': if (/^\d{4}-\d\d-\d\d$/.test(arg || '')) { await renderWeek(mondayOf(arg)); return show('week'); } break;
    case 'dayvalues': await renderDayValues(); return show('dayvalues');
    case 'nachtrag': await flushDiary(); await renderNachtrag(); return show('nachtrag');
    case 'manual': await renderManual(arg ? decodeURIComponent(arg) : null); return show('manual');
    case 'setup': if (SETUP[arg]) { if (arg === 'atemuebung') await loadResonance(); renderSetup(arg); return show('setup'); } break;
    case 'value': if (window.ekgNative && Object.hasOwn(VALUES, arg)) { await renderValue(arg); return show('value'); } break;
    case 'resonance': await loadResonance(); renderResonance(); return show('resonance');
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
window.addEventListener('popstate', () => {
  if (skipPop) { skipPop = false; return; }
  if (!$('dim').hidden) { dim(false); skipPop = true; history.forward(); return; } // Zurück beendet nur das Abdunkeln, die Übung läuft weiter
  if ($('stand-dialog').open) { $('stand-dialog').close(); skipPop = true; history.forward(); return; } // Zurück schließt nur das Fenster vor dem Stehtest
  if (sheetStep) { sheetStep = false; if (dc?.form) { dc.form = null; drawSheet(); return; } } // Zurück schließt nur das Eintragen
  route();
});
document.addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (!b) return; if (b.classList.contains('nav')) dcDay = null; go(b.dataset.go); }); // der Reiter „Tag“ beginnt bei heute

/** Fehler und Hinweise, auf die man reagieren muss: Einblendung bleibt bis zum Schließen */
function banner(msg, go = null) { // go: { text, fn } = Knopf daneben
  $('banner').hidden = !msg; $('banner-text').textContent = msg || ''; $('banner-go').hidden = !go; $('banner-go').textContent = go?.text || ''; $('banner-go').onclick = go && (() => { banner(''); go.fn(); });
  if (msg) hideToast(); dimNote(); }
$('banner-close').onclick = () => banner('');
/** Rückmeldung als Einblendung, verschwindet von selbst; stay = bleibt bis zur nächsten Meldung */
let toastTimer = null;
function hideToast() { clearTimeout(toastTimer); $('toast').hidden = true; }
function toast(msg, { stay = false } = {}) {
  clearTimeout(toastTimer);
  $('toast').textContent = msg; $('toast').hidden = false;
  if (!stay) toastTimer = setTimeout(hideToast, Math.min(10000, Math.max(4000, msg.length * 60))); // längere Texte bleiben länger lesbar
}
function log(msg) { banner(msg); console.warn(msg); }

// ---------- Geräte-Ereignisse
function alertMsg(msg) { const a = $('alert'); a.hidden = !msg; a.textContent = msg || ''; dimNote(); }
let stalled = null; // { hr, ecg }: Gurt verbunden, aber diese Datenströme schweigen
let noContact = false; // Gurt meldet fehlenden Hautkontakt (Anzeige neben dem Bluetooth-Symbol)
const handlers = {
  status: (t) => { $('status').textContent = t; $('lv-status').textContent = t; $('setup-msg').textContent = $('res-msg').textContent = t; $('lv-msg').textContent = t; $('lv-msg').hidden = t === 'Gurt verbinden'; },
  measuring: () => !!rec,
  battery: (b) => { $('lv-battery').textContent = ` · Akku ${b} %`; },
  connected: () => { stalled = null; setConnected(true); },
  // Verbunden, aber stumm: ble.js holt die Daten selbst zurück. Bis dahin sind die gezeigten Werte veraltet.
  stalled: ({ hr, ecg }) => {
    const first = !stalled, hrNew = hr && !stalled?.hr;
    stalled = { hr, ecg };
    setConnected(false); liveTick();
    if (hrNew) liveReconnected(); // Lücke in der RR-Achse
    if (!rec) return;
    // kein Verbindungsabbruch, daher nicht „ab RR-Index“ (rrGapCount ließe die Lücke sonst aus): Die Auswertung erkennt die RR-Lücke an der Ankunftszeit, die EKG-Lücke am Zeitstempel
    if (hrNew) rec.meta.warnings.push(`Kein Puls vom Gurt bei RR-Index ${rec.rrIndex} / EKG-Sample ${rec.seq}: RR-Zeitachse (t_ms) ab hier nicht lückenlos`);
    $('ms-reconnect').hidden = false;
    alertMsg(`${hr && ecg ? 'Keine Daten' : hr ? 'Kein Puls' : 'Kein EKG'} vom Gurt – wird neu gestartet …`);
    if (first) buzz([300, 100, 300]);
  },
  resumed: () => {
    stalled = null;
    setConnected(true); liveTick();
    if (rec) alertMsg('');
  },
  disconnected: () => {
    setConnected(false);
    if (rec) { rec.meta.disconnects++; alertMsg('Verbindung verloren – verbinde neu …'); $('ms-reconnect').hidden = false; buzz([300, 100, 300]); }
  },
  reconnected: () => {
    const marked = stalled?.hr; stalled = null; // Lücke schon beim Verstummen vermerkt
    setConnected(true);
    if (!marked) liveReconnected();
    if (!rec) return;
    alertMsg('');
    rec.meta.reconnects++;
    rec.meta.warnings.push(`Neu verbunden ab RR-Index ${rec.rrIndex} / EKG-Sample ${rec.seq}: RR-Zeitachse (t_ms) ab hier nicht lückenlos`);
  },
  error: (e) => log(e.message),
  ecg: (f, arrival) => { liveEcg(f, arrival); if (rec) recordEcg(f, arrival); },
  acc: (f) => { if (rec?.sw && !rec.sw.done) rec.sw.det.push(f.samples); liveAcc(f); },
  hr: (m, arrival) => {
    const lost = m.contactSupported && !m.contactDetected;
    if (!rec && lost !== noContact) { noContact = lost; handlers.status(lost ? 'Kein Hautkontakt' : DEMO ? 'Demo verbunden' : 'Verbunden'); }
    liveHr(m, arrival);
    if (rec) {
      recordHr(m, arrival);
      if (lost && !rec.contactLost) { rec.contactLost = true; alertMsg('Kein Hautkontakt – Gurt anfeuchten und fester anlegen'); buzz([200, 100, 200]); }
      else if (!lost && rec.contactLost) { rec.contactLost = false; alertMsg(''); }
    }
  },
};
function setConnected(on) {
  if (on) $('ms-reconnect').hidden = true;
  noContact = false; $('lv-strap').hidden = !on;
  for (const id of ['strap', 'lv-strap']) { $(id).classList.toggle('on', on); $(id).setAttribute('aria-label', on ? 'Gurt verbunden, antippen zum Trennen' : 'Gurt verbinden'); }
}

$('ms-reconnect').onclick = () => { alertMsg('Verbinde neu …'); dev?.retry?.(); };
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && rec && !$('ms-reconnect').hidden) dev?.retry?.(); });
let lastStrap = null; // zuletzt verbundener Gurt: nicht jeder Browser kann getDevices()
const knownStrap = async () => (await PolarH10.remembered()) ?? lastStrap;
/** Keine Daten: Gurt verstummt oder Verbindung verloren */
const strapSilent = () => !!stalled || (dev?.silentMs?.() ?? 0) > 10000;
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
    handlers.status('Gurt nicht erreichbar. Gurt anfeuchten, anlegen und erneut tippen, um ihn auszuwählen.');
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
    : e.name === 'NotFoundError' ? `<b>Kein Gurt ausgewählt.</b> Steht der Polar H10 nicht in der Liste?${tips}Dann erneut tippen.`
    : e.name === 'NotAllowedError' && window.ekgNative ? '<b>Die App darf keine Geräte in der Nähe nutzen.</b> In den Handy-Einstellungen unter Apps → PAISPace → Berechtigungen erlauben, dann erneut tippen.'
    : e.name === 'NotAllowedError' || e.name === 'SecurityError' ? '<b>Bluetooth ist für diese Seite gesperrt.</b> In Chrome: Schloss-Symbol neben der Adresse → Berechtigungen → Bluetooth erlauben, dann erneut tippen.'
    : `<b>Verbindung fehlgeschlagen.</b>${tips}<span class="small muted">Technische Meldung: ${esc(e.message)}</span>`;
  handlers.status(e.name === 'NotFoundError' ? 'Kein Gurt ausgewählt.' : 'Verbindung fehlgeschlagen.');
  let box = $('ble-help'); if (!box) { box = document.createElement('div'); box.id = 'ble-help'; box.className = 'ble-help'; box.setAttribute('role', 'alert'); }
  if (viewOpen('resonance')) $('res-msg').after(box); else $('nobt').before(box);
  box.innerHTML = msg; box.hidden = false;
}
function demoOptions() {
  const p = (params.get('demo') || '').split(',');
  const o = Object.fromEntries(['pac', 'pvc', 'slow', 'contact', 'drop', 'stall', 'bigem', 'run', 'pause', 'irreg'].map((k) => [k, p.includes(k)]));
  return {
    moveAt: params.has('moveAt') ? +params.get('moveAt') : null,
    standAfter: params.has('standAfter') ? +params.get('standAfter') : null,
    dropFrameEvery: +params.get('demoDrop') || 0, speed: Math.max(1, +params.get('speed') || 1),
    pac: !!o.pac, pvc: !!o.pvc, slowBreath: !!o.slow, contactLoss: o.contact ? 40 : null, disconnectAt: o.drop ? 50 : null, stall: !!o.stall, bigem: !!o.bigem, run: !!o.run, pause: !!o.pause, irreg: !!o.irreg,
  };
}
async function connectDemo() { dev = new DemoH10(handlers, demoOptions()); await dev.connect(); }

/** Bluetooth-Knopf: verbinden oder trennen. Er steht nur auf Messen und Live, nie in der laufenden Messung. */
const toggleStrap = () => once(async () => {
  if (!dev || strapSilent()) { unlockAudio(); await ensureStrap(); return; }
  await dev.disconnect(); dev = null; lastStrap = null; liveReset(); setConnected(false); handlers.status('Gurt verbinden');
});
$('strap').onclick = toggleStrap;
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
/** Solange der erste Tipp noch arbeitet, zählen weitere nicht: sonst entstünden Einträge doppelt */
function single(fn) { let busy = false; return async (...a) => { a[0]?.preventDefault?.(); if (busy) return; busy = true; try { return await fn(...a); } finally { busy = false; } }; }
/** Verbinden kann einige Sekunden dauern: weitere Tipps auf einen Startknopf solange ignorieren */
async function once(fn) {
  if (starting || rec) return;
  starting = true; let ok = true;
  if ($('ble-help')) $('ble-help').hidden = true;
  if (viewOpen('setup') || viewOpen('resonance')) startMsg('Gurt wird verbunden …');
  try { ok = await fn(); } catch (e) { ok = null; showError(e); } finally { starting = false; if (ok !== false) startMsg(''); } // false: Der Gurt ist nicht da, der Grund bleibt stehen
}
/** Zeile unter dem Startknopf: was gerade geschieht oder warum es nicht losging */
function startMsg(t) { for (const id of ['setup-msg', 'res-msg']) { $(id).textContent = t; $(id).hidden = !t; } }
/** Hat jemand die Seite verlassen, während der Gurt noch verbunden wurde? Dann startet nichts mehr */
function leaver() { const at = location.hash; return () => { const gone = location.hash !== at; if (gone) toast('Nicht gestartet, weil du die Seite verlassen hast.'); return gone; }; }
$('start').onclick = () => {
  if (S.mode === 'atemuebung' && !S.breathStrap) return startPractice().catch(showError);
  return begin();
};
/** Messung im gewählten Modus starten: Regeln vor dem Stehtest, Gurt verbinden, aufnehmen */
const begin = () => once(async () => {
  const left = leaver();
  standBefore = null;
  if (S.mode === 'morgen' && S.morningStand) {
    const r = await askStand(); if (!r) return;
    if (r === 'lie') { S.morningStand = false; await store.setSetting('morningStand', false); } else standBefore = readStandSym($('stand-before'), 'before');
  }
  unlockAudio();
  await ensureBackupPermission();
  if (left()) return;
  if (!(await ensureStrap())) return false;
  if (left()) return;
  await startRecording();
});


// ---------- Live-Dashboard (Puls, RMSSD, α1, Stressindex; Zwischenspeicher für Capture)
let dash = null, cbuf = null, liveSkip = true, lastHrBpm = null, liveStart = 0, alertTimer = null;
function ensureLive() {
  if (dash) return;
  dash = new LiveDash(liveOpts()); cbuf = new CaptureBuffer(); liveSkip = true; liveStart = Date.now(); lastHrBpm = null;
}
function liveOpts() { return { alarm: !!S.liveAlarm, hrLimit: hrLimit(), alphaThreshold: Number(pv('walk.alpha1_threshold')) || 0.75 }; }
const newView = () => ({ spots: [], n: 0, open: -1, done: -1, base: 0, on: false, screen: null, worker: null });
const newFlow = () => ({ seq: 0, lastTs: null, recent: [], moved: [] });
let flow = newFlow(), liveView = newView();
const curView = () => (rec ? rec.view : liveView);
function liveReset() { sideStop(liveView); liveView = newView(); flow = newFlow(); if (!rec) sideMount(); dash = null; cbuf = null; liveSkip = true; lastHrBpm = null; meter = new MotionMeter(); accAt = 0; moving = false; }
function liveReconnected() { if (!dash) return; dash.gap(); cbuf.reconnected(); liveSkip = true; }
let meter = new MotionMeter(), accAt = 0, moving = false; // accAt: letztes Paket des Beschleunigungssensors (Date.now())
function liveAcc(f) {
  if (!dash) return;
  accAt = Date.now();
  for (const m of meter.push(f.samples)) { moving = m; dash.motion(m); if (m) { sideMoved(); if (rec?.ekg) ekgMotion(); } }
}
const motionText = () => (Date.now() - accAt > 5000 ? 'ohne Bewegungssensor' : moving ? 'in Bewegung' : 'ruhig');
let lastLiveEcgTs = null;
function liveEcg(f, arrival) { if (f.ts === lastLiveEcgTs) return; lastLiveEcgTs = f.ts; ensureLive(); cbuf.addEcg(f, arrival); flowEcg(f); }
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
  if (e.type === 'pulse') { buzz(BUZZ.pulse); a.textContent = `Puls ${Math.round(e.value)}/min über der Pulsgrenze ${hrLimit()}/min`; }
  else { buzz(BUZZ.alpha); a.textContent = `DFA α1 ${f2(e.value)} unter der Schwelle ${f2(liveOpts().alphaThreshold)}`; }
  a.hidden = false; clearTimeout(alertTimer); alertTimer = setTimeout(() => { a.hidden = true; }, 20000);
}
const LIVE_CFG = dashConfig('live');
$('lv-dash').innerHTML = dashHtml('lv-', LIVE_CFG);
// „Messen“: ein Zeitraum für alle Kurven (gespeichert), eine Kachel kann groß sein; laufende Messung: große Kachel und Zeitraum (nur für diese Messung)
let msCfg = null, msSt = { chart: 'hr', range: 300 }, liveBig = null;
const dashSt = (p) => (p === 'lv-' ? { chart: liveBig, range: S.liveRange } : msSt);
const rangeOf = (st) => RANGES.find(([r]) => r === +st.range) || RANGES[0];
function syncDash(p) {
  const st = dashSt(p);
  for (const b of $(`${p}tiles`).querySelectorAll('.mt[data-c]')) {
    const on = b.dataset.c === st.chart;
    b.classList.toggle('big', on); b.setAttribute('aria-pressed', String(on));
    b.querySelector('.mt-r').textContent = on ? rangeOf(st)[1] : '';
    b.querySelector('.mt-c').innerHTML = '';
  }
}
function showAlarm() { const b = $('lv-alarm'); b.setAttribute('aria-checked', String(!!S.liveAlarm)); b.innerHTML = icon(S.liveAlarm ? 'bell' : 'bell-slash'); }
async function renderMeasure() {
  $('ble-slot').append($('ble-box')); showSound(); renderLive();
  const { metas, rows } = await loadRows(), last = rows.filter((r) => r.kind !== 'day').reverse().slice(0, 5);
  $('recent-card').hidden = !last.length;
  $('recent').innerHTML = last.map((r) => listItem(r, metas.find((m) => m.id === r.id))).join('');
}
function renderLive() {
  if ($('ekg-panel').parentElement.id !== 'lv-ekg-slot') sideMount();
  showAlarm();
  $('lv-lage').value = S.liveLage;
  syncDash('lv-');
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
const CURVE_SPAN = { hr: 10, rmssd: 10, alpha: 0.2, si: 20 };
/** Kacheln eines Live-Bildes (p = 'lv-' oder 'ms-') füllen; own: eigene Werte und Punkte der laufenden Messung statt der des Dashboards */
function paintDash(p, cfg, st, { hrLine = null, own = {} } = {}) {
  const D = dash, thr = liveOpts().alphaThreshold, box = $(`${p}tiles`), keys = cfg.tiles, range = rangeOf(st)[0];
  if (!box) return;
  const vals = liveVals(D, keys, { thr, lastHr: lastHrBpm, first: { alpha: DASH.alphaFirst, si: DASH.siFirst },
    past: p === 'ms-' && rec?.meta.standAt != null ? {} : past[p] }); // im Stehen kein Vergleich: Der Ø stammt aus dem Liegen
  // gemeinsame Zeitachse für alle Kurven auf „Messen“: Beginn beim ersten Wert überhaupt
  const t0All = cfg.all && D ? Math.min(D.T, ...keys.map((k) => D.points(k, range).find((x) => x[1] != null)?.[0] ?? D.T)) : 0;
  for (const k of keys) {
    const v = { ...vals[k], ...own[k] }, el = box.querySelector(`[data-c="${k}"]`), big = k === st.chart;
    el.querySelector('.mt-v b').textContent = v.text;
    el.querySelector('.mt-n').textContent = [v.note, big ? v.past : ''].filter(Boolean).join(' · ');
    // RMSSD: beide Werte sind getrennt grau, sonst die ganze Kachel
    const sub = el.querySelector('.mt-s'); if (sub) { sub.textContent = v.sub; sub.classList.toggle('stale', !!v.subStale); el.querySelector('.mt-v').classList.toggle('stale', !!v.stale); }
    el.classList.toggle('stale', !sub && !!v.stale); el.classList.toggle('over', !!v.over);
    if (!(big || cfg.all) || !D) continue;
    const pts = v.pts || D.points(k, range), T = v.pts ? pts.at(-1)?.[0] ?? 0 : D.T, first = cfg.all ? t0All : pts.find((x) => x[1] != null)?.[0] ?? T;
    const T0 = Math.max(T - range, Math.min(first, T - 30)), line = k === 'rmssd' ? rmssdLines(pts) : { pts };
    el.querySelector('.mt-c').innerHTML = lineChartSvg(line.pts, T0, T, { thin: line.thin, thr: k === 'alpha' ? thr : k === 'hr' ? hrLine : null, w: big ? cardW() - (cfg.all ? 12 : 0) : Math.floor((cardW() - 8) / 2) - 24, h: big ? 170 : 56, axis: big, span: CURVE_SPAN[k] });
  }
}
const gapText = (n) => (n ? `${n} ${n === 1 ? 'Lücke' : 'Lücken'}` : 'keine Lücken');
function liveTick() {
  if (!liveVisible()) return;
  const silent = strapSilent();
  $('lv-connect-box').hidden = !!dev && !silent; $('lv-main').hidden = $('lv-ekg').hidden = !dev; $('lv-main').classList.toggle('stale', silent);
  if (!dev) return;
  sideRun();
  if (!liveView.on) paintDash('lv-', LIVE_CFG, dashSt('lv-'));
  const D = dash; if (!D) return;
  const q = D.quality(), sec = cbuf.seconds(), few = sec < DASH.captureMinS;
  $('lv-q').textContent = `Vorläufige Werte${q.n ? ` · ${q.pct.toFixed(1).replace('.', ',')} % korrigiert` : ''} · ${motionText()} · ${gapText(D.gaps)} · seit ${fmtDur(Math.round((Date.now() - liveStart) / 1000))}`;
  $('lv-capture').disabled = few; $('lv-capture').textContent = few ? 'Sichern ab 1 min' : `${Math.floor(sec / 60)} min sichern`;
}
/** Bewegung im RMSSD-Fenster der laufenden Messung: rec.rmFrom = Startpunkt des Abschnitts auf der Zeitachse des Dashboards (läuft seit dem Verbinden) */
const rmssdMoved = () => !!dash?.moved('rmssd', dash.T, rec.rmFrom);
/** Live-Bild in der laufenden Messung (hinter „Werte anzeigen“; beim Gehen immer sichtbar) */
const msVisible = () => !!(rec && msCfg?.tiles.length && !$('live').hidden && !rec.view.on);
function msTick() {
  sideHr();
  if (!msVisible()) return;
  paintDash('ms-', msCfg, msSt, { hrLine: msCfg.hrLine ? rec.meta.hrLimit || hrLimit() : null, own: rec.walk?.own ?? { rmssd: { ...rmssdVals(rec.rm, { moved: rmssdMoved(), past: rec.meta.standAt != null ? [] : past['ms-'].rmssd }), pts: rec.rmPts } } });
}
function msSetup(protocol) {
  msCfg = dashConfig(protocol); msSt = { chart: 'hr', range: 300 };
  if ((protocol === 'gehen' || protocol === 'aktivitaet') && !pv('display.live_alpha1_walk')) msCfg.tiles = ['hr'];
  $('time-slot').append($('time-tile')); // aus dem alten Raster holen, bevor es ersetzt wird
  $('ms-dash').innerHTML = dashHtml('ms-', msCfg);
  if (msCfg.time) $('ms-tiles').prepend($('time-tile'));
  syncDash('ms-');
}
const showLiveBtn = () => { $('toggle-live').innerHTML = $('live').hidden ? `${icon('eye')} Werte anzeigen` : `${icon('eye-slash')} Werte ausblenden`; };
setInterval(liveTick, 1000);
setInterval(msTick, 1000);
document.addEventListener('click', async (e) => {
  const b = e.target.closest('.mt[data-c]'); if (!b) return;
  const p = b.parentElement.dataset.p, st = { ...dashSt(p) };
  // kleine Kachel: wird groß; große Kachel: nächster Zeitraum, auf „Messen“ nach dem letzten wieder klein
  const next = RANGES[(RANGES.indexOf(rangeOf(st)) + 1) % RANGES.length][0];
  if (st.chart !== b.dataset.c) st.chart = b.dataset.c; else { if (p === 'lv-' && next === RANGES[0][0]) st.chart = null; st.range = next; }
  if (p === 'lv-') {
    S.liveRange = st.range; liveBig = st.chart; renderLive();
    await store.setSetting('liveRange', S.liveRange);
  } else { msSt = st; syncDash('ms-'); msTick(); }
});
$('lv-alarm').onclick = async () => {
  S.liveAlarm = !S.liveAlarm; showAlarm(); dash?.set(liveOpts());
  const o = liveOpts();
  if (S.liveAlarm) { buzz(40); toast(`Alarm an: vibriert ${o.hrLimit ? `bei Puls über ${o.hrLimit}/min und ` : ''}bei α1 unter ${f2(o.alphaThreshold)}.${o.hrLimit ? '' : ' Eine Pulsgrenze ist nicht gesetzt.'}`); } else toast('Alarm aus');
  await store.setSetting('liveAlarm', S.liveAlarm);
};
$('lv-lage').onchange = async () => { S.liveLage = $('lv-lage').value; loadLivePast(); await store.setSetting('liveLage', S.liveLage); };
$('lv-connect').onclick = () => once(async () => {
  unlockAudio();
  if (!(await ensureStrap())) return false;
  renderLive();
});
$('lv-strap').onclick = async () => { await toggleStrap(); liveTick(); };
/** Offene Aufnahme „Ruhe (offen)“ direkt aus dem Live-Bild, ohne Einschwingphase (die Person schaut schon zu) */
$('lv-rec').onclick = () => once(async () => {
  if (!dev) return;
  const left = leaver();
  unlockAudio();
  await ensureBackupPermission();
  if (!(await ensureStrap())) return false;
  if (left()) return;
  const keep = { mode: S.mode, restMin: S.restMin, settle: S.settle, restPosture: S.restPosture };
  Object.assign(S, { mode: 'ruhe', restMin: 0, settle: 0, restPosture: S.liveLage });
  try { await startRecording(); } finally { Object.assign(S, keep); }
});
/** Die letzten Minuten aus dem Zwischenspeicher als normale Aufnahme sichern („Ruhe (offen)“, Lage nachträglich änderbar) */
$('lv-capture').onclick = single(async () => {
  if (rec || !cbuf) return;
  const snap = cbuf.snapshot();
  if (!snap || snap.seconds < DASH.captureMinS) return;
  await ensureBackupPermission();
  const now = new Date();
  const meta = {
    id: crypto.randomUUID(), started: new Date(now.getTime() - snap.seconds * 1000).toISOString(), planned: 0, status: 'completed',
    device: dev?.name || '', appVersion: APP_VERSION, note: '', samples: snap.samples, rrCount: snap.rr.length, gaps: snap.gaps,
    missingSamples: snap.missingSamples, duplicates: 0, disconnects: snap.reconnects, reconnects: snap.reconnects, markers: 0,
    duration: snap.seconds, wallDuration: snap.seconds, battery: $('lv-battery').textContent.replace(/^ · /, ''),
    warnings: [`Capture aus dem Live-Zwischenspeicher (${fmtDur(Math.round(snap.seconds))} min); keine Einschwingphase`, ...snap.warnings],
    protocol: 'frei', mode: 'ruhe', settle: 0, standAt: null, background: [], demo: !!dev?.isDemo, fsEst: snap.fsEst, capture: true,
    patch: { posture: S.liveLage, context: autoContext(now.getHours()) },
  };
  $('lv-capture').disabled = true;
  try {
    await store.putMeta(meta);
    await store.putChunk({ recId: meta.id, n: 0, frames: snap.frames, rr: snap.rr, markers: [] });
  } catch (err) { banner(`Sichern ist fehlgeschlagen: ${err.message}`); return; }
  buzz(60);
  await afterRecording(meta);
});

// ---------- Messmodi
const VERB = { liegend: 'liegen', sitzend: 'sitzen', stehend: 'stehen' };
/** Protokoll in study_meta (kompatibel zu kardio_report.py) */
function protocolOf(mode) {
  if (mode === 'morgen') return S.morningStand ? 'stehtest' : 'ruhe';
  if (mode === 'aktivitaet') return S.actKind === 'offen' ? 'aktivitaet' : 'gehen';
  if (mode === 'atemuebung') return 'uebung';
  if (mode === 'ekg') return 'ekg';
  if (sitRun) return 'handyvergleich';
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
      if (S.actKind === 'offen') return [{ key: 'activity', dur: 0, label: 'Läuft' }]; // bis „Fertig“, ohne Erholung
      return [{ key: 'walk', dur: 0, label: 'Gehen', walk: true },
        { key: 'recovery', dur: RECOVERY_S, label: 'Erholung – ruhig stehen' }];
    case 'atemuebung': {
      if (resRun) return [{ key: 'baseline', dur: RES.lead, label: 'Normal atmen' },
        ...resRun.paces.map((p, i) => ({ key: 'measure', dur: wholeCycles(`p${p}`, RES.step, Math.round), label: `Tempo ${i + 1} von ${resRun.paces.length}`, pacer: true, pace: p })),
        { key: 'tail', dur: RES.tail, label: 'Wieder normal atmen' }];
      const base = Math.round((Number(pv('breathing.baseline_min')) || 0) * 60);
      return [...(base ? [{ key: 'baseline', dur: base, label: 'Normal atmen – Ausgangswert' }] : []),
        { key: 'measure', dur: wholeCycles(S.breath, S.breathDur * 60), label: BREATH[S.breath].title, pacer: true }];
    }
    case 'ekg': return [{ key: 'measure', dur: (Number(S.ekgMin) || 0) * 60, label: `EKG läuft – ruhig ${VERB[S.ekgPosture] || 'liegen'}` }]; // ohne Einschwingen: Beschwerden sollen sofort aufgezeichnet werden
    default: if (sitRun) return [{ key: 'baseline', dur: phonepulse.SIT.lead, label: 'Ankommen: ruhig sitzen' }, ...sitRun.map((k) => ({ key: 'measure', dur: phonepulse.SIT.step, label: phonepulse.SIT_TEXT[k], sit: k }))];
      return [...settleP, { key: 'measure', dur: (Number(S.restMin) || 0) * 60, label: `Messung – ruhig ${VERB[posture] || 'liegen'}` }];
  }
}

// ---------- Aufnahme
const FLUSH_MS = 3000, TICK_MS = 200;
/*
 * Zeitbasis = Gurtzeit. Android zählt den Tiefschlaf in performance.now() nicht mit; die Daten des Gurts kommen danach
 * gesammelt an. Deshalb beruhen Messdauer, Abläufe und Markierungen auf den Daten selbst:
 *   strapS()   EKG-Sample-Index / geschätzte Abtastrate, ohne EKG die Summe der RR-Abstände
 *   strapNow() strapS() plus die seit dem letzten Datenpaket vergangene Zeit nach Date.now(), höchstens 3 s (nur für Abläufe)
 *   breathNow() ab dem Taktstart einer Atemübung: Uhr des Handys. Datenpakete kommen unregelmäßig an, nach strapNow() verrutschten die Gongs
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
/** Ablauf der Atemübung ab dem Taktstart (rec.breath.t0): gleichmäßig nach Date.now(), auch wenn Pakete spät kommen oder fehlen */
const breathNow = () => rec.breath.el0 + wallS(Date.now() - rec.breath.t0);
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
  try { await openRecording(); } catch (e) {
    // Halb gestartet: alles zurück, damit die nächste Messung wieder geht
    const r = rec; rec = null; resRun = sitRun = null;
    if (r?.belly) { bellySensor.stop(); dim(false); }
    clearInterval(r?.timer); clearTimeout(r?.breath?.timer); r?.live?.terminate(); r?.view?.screen?.stop(); r?.view?.worker?.terminate();
    document.body.classList.remove('recording'); wakeLock?.release().catch(() => {}); wakeLock = null; alertMsg('');
    if (r?.meta.compare) { window.ekgNative?.call('signal.set', { list: [] }).catch(() => {}); warnQuiet = 0; }
    if (r) await store.deleteRec(r.meta.id, { gone: false }).catch(() => {});
    await go('live');
    banner(`Die Messung konnte nicht starten: ${backup.errText(e)}. Es wurde nichts aufgezeichnet.`);
    console.error(e);
  }
}
async function openRecording() {
  if (garmin.isRunning()) garmin.stop(); // Messung geht vor, der Abruf macht später weiter
  if (rec) return;
  const mode = S.mode, protocol = protocolOf(mode);
  const phases = plan(mode);
  const planned = phases.every((p) => p.dur) ? phases.reduce((a, p) => a + p.dur, 0) : 0;
  const now = new Date();
  const ctx = {};
  const walk = protocol === 'gehen', activity = protocol === 'aktivitaet';
  if (mode === 'morgen') { ctx.posture = 'liegend'; ctx.context ||= 'morgens'; }
  else if (protocol === 'handyvergleich') ctx.posture = 'sitzend';
  else if (mode === 'ruhe' || mode === 'atemuebung') ctx.posture = S.restPosture;
  else if (mode === 'ekg') ctx.posture = S.ekgPosture;
  ctx.context ||= autoContext(now.getHours()); // Tageszeit immer speichern
  if (walk) { ctx.posture = 'gehend'; ctx.route = S.route; }
  else if (activity) ctx.posture = 'aktiv';
  // Der Stehtest ist kein Dauerprogramm: nach jedem Test wieder „nur liegend“
  if (protocol === 'stehtest') { if (standBefore?.length) ctx.stand_symptoms_before = standBefore; S.morningStand = false; await store.setSetting('morningStand', false); }
  standBefore = null;
  rec = {
    t0: performance.now(), wall0: Date.now(), fs: null, lastEcgWall: null, lastRrWall: null, hiddenSincePacket: false, speed: dev.speed || 1, seq: 0, lastTs: null, chunkN: 0, frames: [], rr: [], markers: [],
    rrIndex: 0, tCum: 0, lastRrArr: null, skipFirstRr: true, lastFlush: performance.now(), phases, phaseIdx: -1,
    reg: { n: 0, sx: 0, sy: 0, sxx: 0, sxy: 0, ts0: null },
    meta: {
      id: crypto.randomUUID(), started: now.toISOString(), planned, status: 'recording', device: dev.name, appVersion: APP_VERSION,
      note: '', samples: 0, rrCount: 0, gaps: 0, missingSamples: 0, duplicates: 0,
      disconnects: 0, reconnects: 0, markers: 0, duration: 0, battery: $('lv-battery').textContent.replace(/^ · /, ''), warnings: [],
      protocol, mode, settle: ['settle', 'baseline'].includes(phases[0]?.key) ? phases[0].dur : 0, standAt: null, background: [], patch: ctx, demo: !!dev.isDemo,
      ...(mode === 'aktivitaet' ? { activity: activity ? 'offen' : 'spaziergang', hrLimit: hrLimit() } : {}),
      ...(sitRun ? { compare: { steps: [] } } : {}),
      ...(resRun ? { breathing: RESONANCE, resonance: { test: resRun.test, block: resRun.block, steps: [] } } : mode === 'atemuebung' ? { breathing: S.breath, pacerInhale: inhaleExhale(S.breath).inhale, pacerExhale: inhaleExhale(S.breath).exhale, pacerStart: null } : {}),
      ...((walk || activity) && pv('display.live_alpha1_walk') ? { alpha1Threshold: Number(pv('walk.alpha1_threshold')), alpha1Alert: !!pv('walk.alpha1_alert') } : {}),
      ...(walk ? { walkEnd: null, recoveryPosture: null, plannedWalk: phases[0].dur || null } : {}),
    },
    walk: walk || activity ? { activity, endEl: null, lim: { since: null, last: -Infinity }, limOpts: { delayS: Number(pv('walk.hr_limit_delay_s')) || 0, gapS: 60 * (Number(pv('walk.hr_limit_gap_min')) || 1) }, recent: [], hrPts: [] } : null,
    breath: mode === 'atemuebung' ? { key: S.breath, last: null, t0: null, el0: 0, timer: null } : null,
    pulse: mode === 'atemuebung' && !resRun ? { trace: new PulseTrace({ speed: dev.speed || 1 }), range: null, last: 0, drawn: 0, raf: 0 } : null,
    bp: protocol === 'stehtest' ? bpSetup(phases) : null,
    belly: mode === 'atemuebung' && !resRun && bellyOn() ? [] : null, // Handy auf dem Bauch: noch nicht gespeicherte Messwerte
    ekg: mode === 'ekg',
    view: newView(), // laufende EKG-Kurve
    sw: protocol === 'stehtest' && dev.hasAcc ? swSetup(phases) : null,
  };
  sideStop(liveView);
  if (rec.bp) rec.bp.last = await lastBp();
  await store.putMeta(rec.meta);
  await requestWakeLock();
  document.body.classList.add('recording');
  const live = !!rec.walk;
  msSetup(protocol);
  loadPast('ms-', { id: rec.meta.id, modus: mode, protocol, lage: ctx.posture, atemuebung: rec.meta.breathing, time: Infinity });
  $('live').hidden = live ? false : S.blind || !!sitRun || !msCfg.tiles.length; showLiveBtn();
  $('toggle-live').hidden = live || !!sitRun || !msCfg.tiles.length; $('fg-hint').textContent = sitRun ? 'Andere Apps sind erlaubt' : 'App offen lassen';
  $('ms-title').textContent = sitRun ? 'Handy-Vergleich' : { morgen: 'Morgen', ruhe: 'Ruhe', aktivitaet: activity ? 'Offene Messung' : 'Spaziergang', atemuebung: resRun ? 'Resonanztest' : 'Atemübung', ekg: 'EKG' }[mode] || 'Messung';
  msTick();
  $('pacer').hidden = !rec.breath; showArt(); $('pacer-dot').className = 'pacer-dot'; $('pacer-txt').textContent = phases[0].key === 'baseline' ? 'normal atmen' : 'gleich geht es los';
  $('dim-on').hidden = !rec.pulse;
  startLive({ protocol, mode });
  startEkg(); $('mark').hidden = rec.ekg; // eigene Taste „Ich spüre was“
  $('sound-toggle').hidden = live; showSound();
  $('skip-settle').hidden = phases[0]?.key !== 'settle';
  $('walk-panel').hidden = !live; $('walk-stop').hidden = false; $('walk-stand').hidden = $('pocket-stand').hidden = !walk; $('stop').textContent = walk ? 'Abbrechen' : 'Beenden'; $('walk-pause').hidden = !live; $('pocket-pause').hidden = !live; $('pocket-ends').hidden = false;
  if (rec.walk) { rec.walk.paused = false; pauseUi(); }
  $('walk-stop').textContent = activity ? 'Fertig' : 'Beenden';
  $('pocket-stop-txt').textContent = `${activity ? 'Fertig' : 'Beenden'}: 2 s halten`;
  $('walk-limit').textContent = live ? (rec.meta.hrLimit ? `Pulsgrenze ${rec.meta.hrLimit}/min` : 'Keine Pulsgrenze eingestellt') + (ctx.route ? ` · ${ctx.route}` : '') : '';
  if (rec.walk) dev.notify?.('walk-start');
  alertMsg(''); $('ms-reconnect').hidden = true; $('stand-safe').hidden = true; $('stand-signal').hidden = true; $('stand-wait').hidden = true; $('bp-panel').hidden = !rec.bp; $('bp-entry').hidden = true; $('bp-list').innerHTML = ''; $('bp-open').hidden = !rec.bp;
  await go('measure');
  if (rec.ekg) rec.view.screen.start();
  if (rec.belly) startBelly();
  if (sitRun) sitSignals();
  resRun = sitRun = null;
  rec.timer = setInterval(tickRecording, TICK_MS);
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
  if (rec.ekg) { rec.view.screen.push(rec.seq, f.samples); rec.view.worker?.postMessage({ seq: rec.seq, s: f.samples }); }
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
  if (rec.pulse && m.rr.length) { rec.pulse.last = wallS(Date.now() - rec.wall0); rec.pulse.trace.push(m.rr.map((r) => r / 1.024), rec.pulse.last); }
  rec.meta.rrCount = rec.rrIndex;
}

async function flush() {
  const r = rec;
  if (!r || (!r.frames.length && !r.rr.length && !r.markers.length && !r.belly?.length)) return;
  const c = { recId: r.meta.id, n: r.chunkN, frames: r.frames, rr: r.rr, markers: r.markers, ...(r.belly?.length ? { belly: r.belly } : {}) };
  r.frames = []; r.rr = []; r.markers = []; if (r.belly) r.belly = [];
  r.meta.fsEst = estimateFs(r.reg);
  r.fs = r.meta.fsEst || r.fs;
  r.meta.duration = strapS();
  r.meta.wallDuration = wallS(Date.now() - r.wall0);
  try {
    await store.putChunk(c);
    r.chunkN++;
  } catch (e) {
    // nichts verwerfen: Daten zurücklegen, beim nächsten Versuch mit derselben Nummer speichern
    r.frames = c.frames.concat(r.frames); r.rr = c.rr.concat(r.rr); r.markers = c.markers.concat(r.markers); if (c.belly) r.belly = c.belly.concat(r.belly);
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
  buzz([300, 100, 300]);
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
  const w = rec.walk;
  let label, left;
  if (w.endEl == null) {
    label = rec.phases[0].label; left = null;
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
  const total = w.endEl != null ? w.endEl + RECOVERY_S : 0;
  $('progress').value = total ? Math.min(1, el / total) : 0; $('progress').hidden = !total;
  const h = hr10(), lim = rec.meta.hrLimit;
  const over = !!(lim && h && h > lim && w.endEl == null);
  // Puls und α1 beim Gehen kommen aus der Aufnahme selbst (α1 endet mit dem Stehenbleiben); in der Erholung passt der Ø des Gehens nicht
  const ph = past['ms-'].hr;
  w.own = { hr: { text: h ? String(Math.round(h)) : '–', over, note: over ? 'über der Pulsgrenze' : '', past: h && ph?.length && w.endEl == null ? pastText(ph, h) : '' }, alpha: w.alpha };
  // Pulsverlauf der ganzen Aufnahme für den Taschenmodus: alle 2 s ein Punkt, ohne Gurtdaten eine Lücke
  const silent = strapSilent(), lastPt = w.hrPts.at(-1);
  if (silent) { if (lastPt?.[1] != null) w.hrPts.push([el, null]); } else if (h && (!lastPt || lastPt[1] == null || el - lastPt[0] >= 2)) w.hrPts.push([el, h]);
  paintPocket(el, { h, over, silent });
  if (limitAlertStep(w.lim, el, over, w.limOpts)) { buzz(BUZZ.pulse); addMarker('alarm_puls'); }
}
/** Pause unterwegs: Marker pause_start / pause_end; gesetzte Pausen haben in der Auswertung Vorrang vor der automatischen Erkennung */
function walkPause(force = null) {
  const w = rec?.walk;
  if (!w || w.endEl != null) return;
  const on = force ?? !w.paused;
  if (on === !!w.paused) return;
  w.paused = on;
  addMarker(on ? 'pause_start' : 'pause_end');
  if (force == null) buzz(on ? 60 : [60, 80, 60]);
  pauseUi();
}
function pauseUi() {
  const p = !!rec?.walk?.paused;
  $('walk-pause').textContent = p ? 'Weiter' : 'Pause';
  $('walk-pause').classList.toggle('active', p);
  $('pocket-pause-txt').textContent = `${p ? 'Weiter' : 'Pause'}: 2 s halten`;
}
/** Ende des Gehens: sofort auswerten oder (stand) vorher noch RECOVERY_S ruhig stehen */
function walkStop(stand = false) {
  if (!rec?.walk || rec.walk.endEl != null || rec.stopping) return;
  walkPause(false); // eine laufende Pause endet mit dem Stehenbleiben bzw. „Fertig“
  if (rec.walk.activity || !stand) { rec.stopping = true; buzz(150); stopRecording('completed').catch(showError); return; }
  rec.walk.endEl = strapNow();
  rec.meta.walkEnd = rrAxisNow(); rec.meta.recoveryPosture = S.recoveryPosture;
  addMarker('Stehen bleiben');
  rec.live?.postMessage({ type: 'set', opts: { walkEnd: rec.meta.walkEnd } });
  dev?.notify?.('walk-stop');
  buzz(150);
  $('walk-stop').hidden = $('walk-stand').hidden = $('pocket-ends').hidden = true; $('stop').textContent = 'Beenden'; $('walk-pause').hidden = true; $('pocket-pause').hidden = true;
}

const showRecInfo = () => { $('recinfo').textContent = ` · ${rec.meta.rrCount} Herzschläge · ${gapText(rec.meta.gaps)}`; };
async function tickRecording() {
  if (!rec) return;
  const paced = rec.breath?.t0 != null, el = paced ? breathNow() : strapNow();
  if (rec.walk) {
    await tickWalk(el);
    if (!rec) return;
    showRecInfo();
    return flushIfDue();
  }
  if (rec.sw && !rec.sw.done && standWait(el)) return flushIfDue();
  if (paced && el >= rec.meta.planned) {
    // Takt zu Ende: Schlusstöne sofort, dann höchstens 10 s auf die letzten Datenpakete des Gurts warten
    if (!rec.endHold) { rec.endHold = Date.now(); endSignal(); $('countdown').textContent = '0:00'; $('progress').value = 1; $('pacer-dot').className = 'pacer-dot'; $('pacer-txt').textContent = 'normal atmen'; }
    if (strapS() < rec.meta.planned - 1 && wallS(Date.now() - rec.endHold) < 10) return flushIfDue();
    await stopRecording('completed'); return;
  }
  // feste Dauer endet, wenn die Gurtzeit (ohne Hochrechnung) sie erreicht
  if (!paced && rec.meta.planned && strapS() >= rec.meta.planned) {
    // Blutdruck, der gerade gemessen oder eingetragen wird (z. B. „nach 10 min“ bei 9:30), nicht abschneiden: kurz weiterlaufen lassen
    const b = rec.bp, pl = rec.meta.planned;
    if (b && strapS() < pl + BP_GRACE_S && (b.open?.measured || b.open?.min >= 10 || b.items.some((x) => x.state === 'wait' && x.due <= pl))) {
      if (!rec.endHold) { rec.endHold = true; endSignal(); $('phase').textContent = 'Test fertig – Blutdruck noch eintragen'; $('progress').value = 1; }
      $('countdown').textContent = '0:00';
      showRecInfo();
      bpTick(el);
      return flushIfDue();
    }
    if (!rec.endHold) endSignal();
    await stopRecording('completed'); return;
  }
  if (rec.ekg && !rec.meta.planned && strapS() >= EKG.maxS) { endSignal(); await stopRecording('completed'); return; }
  const ph = phaseAt(Math.min(el, rec.meta.planned ? rec.meta.planned - 0.01 : el));
  if (!ph) { endSignal(); await stopRecording('completed'); return; }
  if (ph.i !== rec.phaseIdx) {
    rec.phaseIdx = ph.i;
    $('phase').textContent = ph.p.label;
    if (ph.p.stand) { $('stand-safe').hidden = false; standSignal(); }
    if (ph.i > 0) buzz(120);
    if (rec.meta.resonance) resStep(ph.p);
    if (ph.p.sit) sitStep(ph.p, el - ph.start);
  }
  $('countdown').textContent = ph.left != null ? fmtDur(Math.ceil(ph.left)) : fmtDur(el);
  $('progress').value = rec.meta.planned ? Math.min(1, el / rec.meta.planned) : 0; $('progress').hidden = !rec.meta.planned;
  showRecInfo();
  $('skip-settle').hidden = ph.p.key !== 'settle';
  if (ph.p.pacer) {
    if (!paced) { rec.breath.t0 = Date.now(); rec.breath.el0 = ph.start; }
    pacer(breathNow() - ph.start);
  }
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
    buzz([120, 80, 120]);
  }
  if (!sw.det.triggered && !sw.manual) {
    $('countdown').textContent = fmtDur(el);
    $('stand-wait-warn').hidden = !(el - sw.waitSince > 8 && sw.det.n < 50);
    showRecInfo();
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
  buzz([400, 150, 400]); beep(); // von selbst: Ton und Vibration
  $('bp-panel').scrollIntoView?.({ block: 'nearest' });
}
function bpMeasured() {
  const b = rec?.bp, it = b?.open; if (!it || it.measured) return;
  it.measured = true; it.t = Math.round(strapS());
  addMarker(`Blutdruck ${it.label}`);
  const v = b.last || { sys: 120, dia: 80 };
  $('bp-step1').hidden = true; $('bp-step2').hidden = false;
  wheelSet('bp-sys', v.sys); wheelSet('bp-dia', v.dia); // erst nach dem Einblenden, sonst bleibt die Walze oben
  buzz(40);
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
    it.state = 'done'; b.last = { sys, dia }; b.open = null; // sofort, damit ein zweiter Tipp den Wert nicht doppelt speichert
    rec.meta.bp ??= []; rec.meta.bp.push({ min: it.min, label: it.label, sys, dia, t: it.t ?? Math.round(strapS()) });
    try { await store.putMeta(rec.meta); } catch (e) { log('Blutdruck konnte nicht gespeichert werden: ' + e.message); }
  } else it.state = 'skipped';
  if (b.open === it) b.open = null;
  if (!b.open) $('bp-entry').hidden = true;
  bpRender();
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
/** Startpunkte t0 der Live-RMSSD (Gurtzeit): Atemübung ab 0 und ab Taktstart, sonst nach dem Einschwingen, im Stehtest neu ab dem Aufstehen */
function rmssdSections() {
  const m = rec.meta;
  return (m.protocol === 'uebung' ? [0, m.pacerStart] : [m.settle, m.standAt]).filter((x) => x != null);
}
const sendSections = () => rec.live?.postMessage({ type: 'set', opts: { sections: rmssdSections() } });
function startLive({ protocol }) {
  rec.rm = null; rec.rmPts = []; rec.rmFrom = undefined;
  if (rec.meta.resonance) { $('live-vals').hidden = true; $('walk-strap').hidden = true; return; } // Zwischenwerte würden das Atmen beeinflussen
  const box = (protocol === 'frei' && !!pv('display.live_rmssd_free')) || (protocol === 'uebung' && !!pv('display.live_rmssd_exercise'));
  const alpha = (protocol === 'gehen' || protocol === 'aktivitaet') && !!pv('display.live_alpha1_walk');
  const breathing = protocol === 'uebung';
  $('live-vals').hidden = !box && !breathing; $('lv-rmssd-box').hidden = !box; $('lv-hub-box').hidden = !breathing; $('live-vals').classList.toggle('c1', !breathing);
  if (rec.walk) rec.walk.alpha = { text: '–', note: 'sammelt …', past: '', pts: [] };
  const rmssd = box || msCfg.tiles.includes('rmssd');
  paintRmssdBox();
  $('lv-hub').textContent = '–'; $('lv-hub-base').textContent = '';
  // Gehen und Aktivität: Gurtkontakt immer prüfen (Hinweis „Gurt prüfen“), auch ohne Live-α1
  const strap = protocol === 'gehen' || protocol === 'aktivitaet';
  $('walk-strap').hidden = true;
  if (!rmssd && !alpha && !breathing && !strap) return;
  const w = new Worker(new URL('./live-worker.js', import.meta.url), { type: 'module' });
  rec.live = w;
  w.onmessage = (e) => onLive(e.data);
  w.postMessage({ type: 'start', opts: { rmssd, sections: rmssdSections(), alpha, strap, alphaThreshold: Number(pv('walk.alpha1_threshold')), alphaAlert: !!pv('walk.alpha1_alert'), walkEnd: null, pacer: null } });
}
const f1 = (v) => (v == null || !Number.isFinite(v) ? '–' : v.toFixed(1).replace('.', ','));
const f2 = (v) => (v == null || !Number.isFinite(v) ? '–' : v.toFixed(2).replace('.', ','));
/** Kachel RMSSD bei Atemübung und Ruhe ohne feste Dauer: groß die Sitzung, klein die letzten 60 s mit Verlauf beider Werte */
function paintRmssdBox() {
  const e = rec.rm, v = rmssdVals(e), uebung = rec.meta.protocol === 'uebung', P = rec.rmPts, box = $('lv-rmssd-box');
  if (box.hidden) return;
  $('lv-rmssd').textContent = v.text; $('lv-rmssd').classList.toggle('stale', v.stale);
  $('lv-rmssd60').textContent = v.sub; $('lv-rmssd60').classList.toggle('stale', v.subStale);
  $('lv-note').textContent = e?.checkStrap ? 'Gurt prüfen (anfeuchten, Sitz)' : v.note;
  $('lv-first').textContent = e?.before ? `· vorher ${Math.round(e.before.value)}` : !uebung && e?.first ? `· zu Beginn ${Math.round(e.first.value)}` : '';
  const T = P.at(-1)?.[0] ?? 0, line = rmssdLines(P);
  $('lv-rmssd-c').innerHTML = P.length ? lineChartSvg(line.pts, Math.min(P[0][0], T - 30), T, { thin: line.thin, w: Math.max(120, box.clientWidth - 32), h: 70, axis: false, span: CURVE_SPAN.rmssd }) : '';
}
function onLive(d) {
  if (!rec) return;
  if (d.type === 'baseline') { rec.hubBase = d.value; $('lv-hub-base').textContent = d.value != null ? `vorher ${f1(d.value)}` : ''; return; }
  for (const e of d.events) {
    if (e.type === 'rmssd' || e.what === 'rmssd') {
      const P = rec.rmPts;
      if (dash) rec.rmFrom = dash.T - (e.T - e.t0);
      if (e.type === 'rmssd') P.push(rmssdPoint(e, rmssdMoved()));
      else if (P.length && P.at(-1)[1] != null) P.push([e.T, null]); // neuer Abschnitt: Kurve unterbrechen
      rec.rm = e; paintRmssdBox();
    } else if (e.type === 'collect') {
      if (rec.walk) rec.walk.alpha.note = `noch ${e.left} s`;
    } else if (e.type === 'alpha') {
      const thr = f2(Number(pv('walk.alpha1_threshold'))), pa = past['ms-'].alpha, a = rec.walk?.alpha;
      if (a) {
        a.pts.push([e.T, e.valid ? e.value : null]);
        Object.assign(a, { text: f2(e.value), stale: !e.valid, over: !!e.below, note: !e.valid ? 'ungültig (Störungen)' : e.below ? `unter der Schwelle ${thr}` : `über ${thr}, keine Entwarnung`,
          past: e.valid && pa?.length ? pastText(pa, e.value, { dec: 2 }) : '' });
      }
      if (e.alert) { buzz(BUZZ.alpha); addMarker('alarm_alpha1'); }
    } else if (e.type === 'strap') {
      if (rec.walk) rec.walk.strap = e.checkStrap;
      $('walk-strap').hidden = !e.checkStrap;
    } else if (e.type === 'hub') {
      if (e.mean3 != null) $('lv-hub').textContent = f1(e.mean3);
    }
  }
}
/**
 * Atembilder: Monstera, Panda und mit Gurt die Pulskurve; Antippen oder Wischen wechselt. Ohne Gurt gibt es keinen Puls, und im
 * Resonanztest würde er das Atmen beeinflussen: Dort fehlt die Kurve, die gespeicherte Wahl bleibt trotzdem.
 */
const artList = () => (rec?.pulse ? ['monstera', 'panda', 'puls'] : ['monstera', 'panda']);
const artNow = () => (artList().includes(S.breathArt) ? S.breathArt : 'monstera');
function showArt() {
  const list = artList(), art = artNow();
  for (const id of ['pacer-dot', 'pr-dot']) $(id).innerHTML = BREATH_ART[art] || '';
  for (const id of ['pacer', 'pr-pacer']) $(id).querySelector('.art-dots').innerHTML = list.map((k) => `<i${k === art ? ' class="on"' : ''}></i>`).join('');
  if (art === 'puls') { rec.pulse.range = null; rec.pulse.drawn = 0; cancelAnimationFrame(rec.pulse.raf); drawPulse(); }
}
async function flipArt(dir = 1) {
  const list = artList();
  S.breathArt = list[(list.indexOf(artNow()) + dir + list.length) % list.length];
  showArt(); await store.setSetting('breathArt', S.breathArt);
}
for (const id of ['pacer', 'pr-pacer']) { $(id).onclick = () => flipArt(); onSwipe($(id), (dir) => flipArt(-dir)); }
/** Pulskurve zeichnen, etwa 15 Bilder pro Sekunde; hört auf, sobald ein anderes Bild gewählt oder die Messung zu Ende ist */
function drawPulse(at = performance.now()) {
  const p = rec?.pulse; if (!p || artNow() !== 'puls' || !$('dim').hidden) return;
  p.raf = requestAnimationFrame(drawPulse);
  if (at - p.drawn < 60) return;
  p.drawn = at;
  const now = wallS(Date.now() - rec.wall0), runs = p.trace.runs(now - PC.past), b = rec.breath;
  p.range = pulseRange(runs, p.range, 0.08);
  const from = b.t0 != null ? wallS(b.t0 - rec.wall0) : null;
  $('pacer-dot').innerHTML = pulseCurveSvg({ runs, range: p.range, now, silent: now - p.last > 5 * (rec.speed || 1),
    breath: from != null ? { key: b.key, from, to: from + rec.meta.planned - b.el0 } : null });
}
/**
 * Abgedunkelt: schwarzer Bildschirm mit Pulsverlauf (ohne Gurt: Atemkurve) und einem X. Übung, Ton und Vibration laufen unverändert weiter.
 * Warnungen stehen gedämpft unter der Kurve. Am Ende bleibt es dunkel, bis man das X antippt. Im Resonanztest fehlt der Knopf wie die Pulskurve.
 */
let dimRaf = 0, dimDrawn = 0, dimRange = null;
const dimRuns = () => !!rec || !!(practice && !practice.done);
function dim(on) {
  $('dim').hidden = !on; cancelAnimationFrame(dimRaf); dimRange = null; dimDrawn = 0;
  window.ekgNative?.call('full', { on }).catch(() => {});
  if (on) { dimNote(); drawDim(); $('dim-off').focus({ preventScroll: true }); } else { $('dim-curve').innerHTML = ''; if (rec?.pulse) showArt(); }
}
function dimNote() { if (!$('dim').hidden) $('dim-note').textContent = dimRuns() ? $('alert').textContent || $('banner-text').textContent || bellyNote() : 'Fertig'; } // Meldungen nach dem Ende warten unter dem Schwarz
function drawDim(at = performance.now()) {
  if ($('dim').hidden) return;
  if (!dimRuns()) { $('dim-curve').innerHTML = ''; return dimNote(); }
  dimRaf = requestAnimationFrame(drawDim);
  if (dimDrawn && at - dimDrawn < 60) return;
  dimDrawn = at;
  const box = $('dim-curve'), size = { w: box.clientWidth, h: box.clientHeight };
  if (!rec) { // ohne Gurt
    const t = Math.max(0, (performance.now() - practice.t0) / 1000);
    box.innerHTML = dimSvg({ runs: waveRuns(practice.key, t), range: { lo: 0, hi: 1 }, now: t, fill: fillAt(practice.key, t), past: DIM.wave, ...size });
    return;
  }
  const b = rec.breath, now = wallS(Date.now() - rec.wall0), runs = rec.pulse.trace.runs(now - PC.past), t = b.t0 != null ? now - wallS(b.t0 - rec.wall0) : -1;
  dimRange = pulseRange(runs, dimRange, 0.08);
  box.innerHTML = dimSvg({ runs, range: dimRange, now, fill: t >= 0 && t < rec.meta.planned - b.el0 ? fillAt(b.key, t) : null, ...size });
}
$('dim-on').onclick = $('pr-dim').onclick = () => dim(true);
$('dim-off').onclick = () => dim(false);
/** Dauer und Richtung der Bewegung an das Atembild geben */
function movePacer(dot, kind, s) { dot.style.transitionDuration = dot.style.animationDuration = `${s}s`; dot.className = `pacer-dot ${kind}`; }
/** Atem-Taktgeber: Das Atembild wächst beim Einatmen und wird beim Ausatmen kleiner; Klangschale bei jedem Wechsel */
function pacer(t) {
  const b = rec.breath;
  if (!rec.meta.resonance && rec.meta.pacerStart == null) {
    // Taktgeber startet: Gurtzeit auf der RR-Achse, Marker takt_start, Live-Puls-Hub ab hier
    const m = addMarker('takt_start');
    rec.meta.pacerStart = Math.round(m.t_ms) / 1000;
    rec.live?.postMessage({ type: 'set', opts: { pacer: { start_s: rec.meta.pacerStart, cycle_s: cycleS(b.key) } } });
    sendSections();
    if (rec.meta.settle) rec.live?.postMessage({ type: 'baseline', from: Math.max(0, rec.meta.pacerStart - rec.meta.settle), to: rec.meta.pacerStart });
    dev?.notify?.({ type: 'pacer', cycle_s: cycleS(b.key) });
  }
  if (b.last == null && rec.belly) dimNote();
  const ph = breathPhase(b.key, t), id = `${ph.cycle}-${ph.i}`, ms = 1000 * ph.left / (rec.speed || 1);
  // der nächste Wechsel liegt vor dem nächsten regulären Durchlauf: genau dann nachsehen
  if (ms < TICK_MS) { clearTimeout(b.timer); b.timer = setTimeout(tickRecording, Math.ceil(ms)); }
  if (id === b.last) return;
  b.last = id;
  movePacer($('pacer-dot'), ph.kind, Math.max(0.3, ph.left) / (rec.speed || 1));
  $('pacer-txt').textContent = BREATH_WORD[ph.kind];
  breathCue(ph.kind);
}
/** Resonanztest: Wechsel zum nächsten Tempo (oder zum normalen Atmen am Ende) auf der RR-Achse festhalten */
function resStep(p) {
  const steps = rec.meta.resonance.steps, t = addMarker(p.pace ? `resonanz_${p.pace}` : 'resonanz_normal').t_ms / 1000, prev = steps.at(-1);
  if (prev && prev.end_s == null) prev.end_s = t;
  if (!p.pace) { $('pacer-dot').className = 'pacer-dot'; $('pacer-txt').textContent = 'normal atmen'; return; }
  steps.push({ per_min: p.pace, start_s: t, end_s: null });
  rec.breath.key = `p${p.pace}`; rec.breath.last = null;
  dev?.notify?.({ type: 'pacer', cycle_s: 60 / p.pace });
}
$('sound-toggle').onclick = toggleSound;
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
  sendSections();
  if (rec.meta.planned) rec.meta.planned = rec.phases.reduce((a, p) => a + p.dur, 0);
  addMarker('Einschwingen übersprungen');
  $('skip-settle').hidden = true;
  buzz(60);
};

function standSignal() {
  // Aufstehzeitpunkt auf der RR-Zeitachse t_ms: letzter Schlag + seitdem vergangene Zeit; mit Bewegungssensor der Beginn der Bewegung
  const sw = rec.sw, onset = sw?.done ? sw.onsetAxis : null;
  rec.meta.standAt = onset ?? rrAxisNow();
  sendSections();
  const m = addMarker('Aufstehen');
  if (onset != null) { m.t_ms = Math.round(onset * 1000); m.ecg_sample = Math.max(0, m.ecg_sample - Math.round(sw.ago * (rec.fs || ECG_FS))); }
  rec.meta.standMethod = !sw ? 'timer' : sw.auto ? 'motion' : 'manual';
  dev?.notify?.('stand');
  const s = $('stand-signal');
  // Nur beim Zeitgeber ein kurzes Signal zum Aufstehen; mit Bewegungssensor oder „Jetzt aufstehen“ weiß man es schon
  if (!sw) { buzz([500, 200, 500, 200, 500]); beep(); s.hidden = false; s.textContent = 'Jetzt aufstehen'; setTimeout(() => { s.hidden = true; }, 8000); }
}
function unlockAudio() {
  try { audio ??= new AudioContext(); audio.resume?.(); } catch { /* ohne Ton */ }
}
function beep() {
  if (!S.sound || !audio) return;
  try {
    for (let k = 0; k < 3; k++) {
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + k * 0.45;
      o.frequency.value = 880; g.gain.setValueAtTime(0.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.36);
    }
  } catch { /* egal */ }
}

/** Atemwechsel: mit Ton die Klangschale, ohne Ton Vibration (ein: lang, weiter ein: kurz, aus: zweimal) */
const BREATH_BUZZ = { in: 180, top: 60, out: [70, 90, 70] };
function breathCue(kind) { if (S.sound) bowl(audio, kind); else buzz(BREATH_BUZZ[kind]); }
/** Ton an/aus gilt überall (Messen, laufende Messung, Üben) */
async function toggleSound() { S.sound = !S.sound; showSound(); await store.setSetting('sound', S.sound); }
function showSound() {
  for (const id of ['sound-toggle', 'pr-sound', 'sound-main', 'sound-setup', 'setup-sound']) {
    const b = $(id); if (!b) continue; // setup-sound steht nur auf der Seite der Atemübung
    b.setAttribute('aria-checked', String(S.sound)); b.setAttribute('aria-label', 'Ton');
    b.innerHTML = icon(S.sound ? 'speaker-high' : 'speaker-slash');
  }
}
$('sound-main').onclick = $('sound-setup').onclick = toggleSound;

/** Ende einer Messung mit fester Dauer: drei aufsteigende Töne (anders als das Aufsteh-Signal) und Vibration */
function endSignal() {
  buzz([200, 100, 200, 100, 400]);
  if (!S.sound || !audio) return;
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
  const r = rec; clearInterval(r.timer); clearTimeout(r.breath?.timer);
  if (r.belly) await endBelly(r);
  if (r.meta.compare) { window.ekgNative?.call('signal.set', { list: [] }).catch(() => {}); warnQuiet = 0; syncWarn().catch((e) => console.warn(e)); }
  r.live?.terminate(); r.live = null; r.view.screen?.stop(); r.view.worker?.terminate(); r.view.on = false; r.view.worker = null;
  if (r.walk && !r.walk.activity && r.walk.endEl == null) r.meta.walkEnd = rrAxisNow(); // „Beenden“ oder Abbruch: Gehen endet hier, ohne Stehen danach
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
    alertMsg('');
    if (!discard) { unsaved.push(r); showUnsaved(saveError); }
  }
  if (discard) {
    // Verwerfen: in den Papierkorb (30 Tage), keine Auswertung, kein Backup
    r.meta.deleted_at = new Date().toISOString();
    try { await store.putMeta(r.meta); } catch (e) { showError(e); }
    await go('live');
    toast('Messung verworfen. Sie liegt 30 Tage im Papierkorb (Mehr → Speicher → Papierkorb).');
    return;
  }
  await afterRecording(r.meta);
}

/** Aufnahmen, deren letzter Teil noch nicht gespeichert ist: bleiben im Arbeitsspeicher, bis „Erneut speichern“ klappt */
const unsaved = [];
function showUnsaved(e) {
  const n = unsaved.reduce((a, r) => a + r.rr.length, 0);
  $('unsaved').hidden = !unsaved.length;
  $('unsaved-text').textContent = unsaved.length ? `Die letzten Daten der Messung (${n} ${n === 1 ? 'Herzschlag' : 'Herzschläge'}) sind noch nicht gespeichert (${/quota|space|voll/i.test(`${e?.name} ${e?.message}`) ? 'Speicher voll' : backup.errText(e)}). Bitte Platz auf dem Handy schaffen, die App so lange nicht schließen und dann erneut speichern.` : '';
}
$('unsaved-go').onclick = single(async () => {
  while (unsaved.length) {
    const r = unsaved[0];
    try {
      if (r.frames.length || r.rr.length || r.markers.length || r.belly?.length) { await store.putChunk({ recId: r.meta.id, n: r.chunkN, frames: r.frames, rr: r.rr, markers: r.markers, ...(r.belly?.length ? { belly: r.belly } : {}) }); r.chunkN++; r.frames = []; r.rr = []; r.markers = []; if (r.belly) r.belly = []; }
      const now = await store.getMeta(r.meta.id); // Lage, Notiz und Papierkorb können sich inzwischen geändert haben
      await store.putMeta({ ...now, ...r.meta, ...(now ? { patch: now.patch, note: now.note, ...(now.deleted_at ? { deleted_at: now.deleted_at } : {}) } : {}) });
    } catch (e) { showUnsaved(e); return; }
    unsaved.shift();
    await analyzer.analyse(r.meta).catch((e) => console.warn(e));
    if (onResult(r.meta.id)) await openResult(r.meta.id, { fresh: true });
  }
  showUnsaved(); scheduleBackup(); toast('Messung vollständig gespeichert');
});
/** Ist die Seite dieser Messung noch offen? Späte Ergebnisse dürfen keine andere Messung verdrängen */
const onResult = (id) => location.hash === `#result/${encodeURIComponent(id)}`;
async function afterRecording(meta) {
  history.replaceState(null, '', `#result/${encodeURIComponent(meta.id)}`);
  $('result').innerHTML = '<div class="card"><p>Auswertung läuft …</p></div>';
  show('result');
  try { await analyzer.analyse(meta); } catch (e) { log('Auswertung fehlgeschlagen: ' + e.message); }
  await backup.noteChange().catch(() => {});
  const plan = S.autoBackup ? await backup.backupState() : null;
  await openResult(meta.id, { fresh: true, backupInfo: !plan ? null : plan.due ? { text: 'Vollbackup wird aktualisiert …' } : { ok: true, text: nextBackupText(plan) } });
  if (plan && !plan.due) await planBackup();
  else if (plan) {
    backupPending = false; clearTimeout(backupTimer); // das Backup nach der Messung erledigt ein ausstehendes mit
    let b;
    try { b = await backup.autoBackup(); } catch (e) { b = { ok: false, state: 'prompt', text: 'Automatisches Backup fehlgeschlagen: ' + e.message }; }
    if (!b.ok || b.missing) banner(b.missing ? `Backup erstellt, aber nicht vollständig. ${b.missing}` : b.text); else if (!measuring()) toast('Backup erstellt');
    // nur diese Zeile erneuern: Was inzwischen angetippt wurde (Beschwerden im Stehen, Notiz), bleibt
    const line = onResult(meta.id) && $('result').querySelector('.backup-line'); if (line) line.outerHTML = backupLine(b);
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
// ---------- EKG-Aufnahme: laufende Kurve, Markierungen aus dem Worker (nur Anzeige) und „Ich spüre was“
function startEkg() {
  sideMount();
  if (rec.ekg) { rec.view.screen = new EkgScreen($('ek-grid'), $('ek-cv'), { speed: rec.speed }); ekgWorker(); } else rec.view.base = flow.seq;
}
function ekgWorker() {
  const v = curView(), w = v.worker = new Worker(new URL('./ekg-worker.js', import.meta.url), { type: 'module' });
  w.onmessage = (m) => { if (curView() === v && v.worker === w) onEkg(m.data); };
}
const FELT = 'Ich spüre was', FAST_MSG = 'Dein Puls ist gerade sehr schnell. Geht es dir schlecht: hinlegen, im Notfall 112.';
function onEkg(d) {
  const e = curView(); e.screen.addMarks(d.beats); if (d.beats.length) e.done = d.beats.at(-1)[0];
  if (rec?.ekg) $('ek-hr').textContent = d.hr ? fmt(d.hr) : '–';
  $('ek-state').textContent = d.moved && !rec?.ekg ? (d.quality === 'gut' ? 'In Bewegung, lesbar' : 'Bewegung stört das EKG') : d.quality === 'gut' ? 'Signal gut' : rec?.walk ? 'Signal unruhig' : 'Signal unruhig, bitte still halten';
  if (rec && !rec.walk && d.veryFast !== !!e.fast) { e.fast = d.veryFast; if (d.veryFast) alertMsg(FAST_MSG); else if ($('alert').textContent === FAST_MSG) alertMsg(''); }
  if (!d.spots.length) return;
  for (const s of d.spots) {
    const last = e.spots.at(-1); // wächst eine Stelle (ein früher Schlag, dann ein zweiter), ersetzt sie den Eintrag davor
    if (last && s.p <= last.p1 && s.p1 >= last.p) e.spots[e.spots.length - 1] = s; else { e.spots.push(s); e.n++; if (e.spots.length > 50) { e.spots.shift(); e.open = Math.max(-1, e.open - 1); } }
  }
  paintSpots();
}
function paintSpots() {
  const e = curView(), from = Math.max(0, e.spots.length - 3);
  $('ek-spots').hidden = false; $('ek-n').textContent = `${e.n} auffällige ${e.n === 1 ? 'Stelle' : 'Stellen'}.`;
  $('ek-list').innerHTML = e.spots.slice(from).map((s, k) => `<button type="button" data-spot="${from + k}" aria-pressed="${from + k === e.open}">${fmtDur((s.p - e.base) / (rec?.fs || ECG_FS))} ${esc(spotLabel(s))}${s.move ? ', in Bewegung' : ''}</button>`).reverse().join('');
}
$('ek-list').onclick = (ev) => {
  const b = ev.target.closest('[data-spot]'), e = curView(); if (!b) return;
  const i = +b.dataset.spot, s = e.spots[i]; e.open = e.open === i ? -1 : i; paintSpots();
  $('ek-strip').innerHTML = e.open < 0 || !s ? '' : ekgStrip({ snip: s.snip, sec: 4, label: spotLabel(s) });
};
$('ek-screen').onclick = () => { const s = curView().screen; if (s) $('ek-speed').textContent = `${fmt(s.toggleSpeed(), s.mmS % 1 ? 1 : 0)} mm/s`; };
let feltTimer = null;
$('ek-felt').onclick = () => {
  if (!rec?.ekg) return;
  rec.view.screen.felt.push(addMarker(SYMPTOM).ecg_sample); buzz(60);
  $('ek-felt').textContent = 'Gemerkt'; clearTimeout(feltTimer); feltTimer = setTimeout(() => { $('ek-felt').textContent = FELT; }, 1500);
};
/** Sekunden mit Bewegung für die Auswertung merken: [[von, bis), …] ab Aufnahmebeginn */
function ekgMotion() {
  const s = Math.floor(strapS()), l = rec.meta.motion ??= [], last = l.at(-1);
  if (last && s <= last[1]) last[1] = s + 1; else l.push([s, s + 1]);
  rec.view.worker?.postMessage({ moving: true });
}

// ---------- EKG-Ansicht in „Live“ und in den anderen Messungen: nur Anzeige, Aufnahme und Ablauf laufen unverändert weiter. Gerechnet und gezeichnet wird nur, solange sie zu sehen ist
$('toggle-ekg').onclick = $('lv-ekg').onclick = () => { if (!rec?.ekg) sideShow(!curView().on); };
/** Feld (es gibt nur eines) an den Platz der laufenden Messung oder in „Live“ setzen und auf Anfang stellen */
function sideMount() {
  const v = curView(), own = !!rec?.ekg;
  $(rec ? 'ekg-slot' : 'lv-ekg-slot').append($('ekg-panel'));
  $('ek-hr-box').hidden = !!rec?.meta.resonance; $('ek-hr-box').classList.remove('over'); // Resonanztest: Die Pulszahl würde das Atmen beeinflussen
  $('ek-felt').hidden = !own;
  $('ek-hr').textContent = '–'; $('ek-state').textContent = 'lernt deinen normalen Schlag …'; $('ek-speed').textContent = '25 mm/s'; $('ek-felt').textContent = FELT;
  $('ek-spots').hidden = true; $('ek-list').innerHTML = $('ek-strip').innerHTML = ''; v.open = -1;
  sideDom(); $('ekg-panel').hidden = !own && !v.on; $('toggle-ekg').hidden = own;
  if (v.spots.length) paintSpots();
}
function sideDom() {
  const on = curView().on, t = on ? 'EKG ausblenden' : 'EKG zeigen';
  $('ekg-panel').hidden = !on; $(rec ? 'ms-box' : 'lv-main').classList.toggle('ekg-on', on); // blendet die Wertekacheln aus (style.css)
  $('toggle-ekg').innerHTML = `${icon('pulse')} ${t}`; $('lv-ekg').setAttribute('aria-label', t);
  for (const id of ['toggle-ekg', 'lv-ekg']) $(id).setAttribute('aria-pressed', String(on));
}
function sideShow(on) {
  const v = curView(); v.on = on; sideDom();
  if (rec && msCfg.time) { if (on) $('time-slot').append($('time-tile')); else $('ms-tiles').prepend($('time-tile')); }
  if (!on && $('alert').textContent === FAST_MSG) { v.fast = false; alertMsg(''); }
  sideRun(); if (rec && !on) paintRmssdBox(); msTick(); if (!rec) liveTick();
}
const sideStop = (v) => { if (!v.worker) return; v.screen.stop(); v.worker.terminate(); v.worker = null; };
/** Kurve und Rechnung an- oder abschalten: nicht im Taschenmodus, nicht im Hintergrund, nicht in anderen Reitern. Beim Einschalten stehen die letzten Sekunden sofort da */
function sideRun() {
  if (rec?.ekg) return;
  const v = curView(), on = v.on && !!dev && $('pocket').hidden && document.visibilityState === 'visible' && (!!rec || liveVisible());
  if (on === !!v.worker) return;
  if (!on) { sideStop(v); return; }
  const packets = flow.recent.filter(([q]) => q >= v.base);
  v.screen ??= new EkgScreen($('ek-grid'), $('ek-cv'), { speed: dev.speed || 1 });
  for (const [seq, s] of packets) if (seq >= v.screen.end) v.screen.push(seq, s);
  ekgWorker(); v.worker.postMessage({ fill: { packets, moved: flow.moved, after: v.done }, opts: { quiet: true } });
  v.screen.start();
}
/** EKG-Strom seit dem Verbinden: laufende Nummer, die letzten 32 s und bewegte Sekunden, damit die Ansicht jederzeit sofort aufgehen kann */
function flowEcg(f) {
  const n = f.samples.length;
  if (flow.lastTs != null) { const m = Math.round(Number(f.ts - flow.lastTs) * ECG_FS / 1e9) - n; if (m > 2) flow.seq += Math.min(m, 40 * ECG_FS); }
  flow.lastTs = f.ts; flow.recent.push([flow.seq, f.samples]); while (flow.recent[0][0] < flow.seq - 32 * ECG_FS) flow.recent.shift();
  if (rec?.walk && Date.now() - accAt > 5000) sideMoved(); // unterwegs ohne Bewegungssensor: gilt als bewegt
  const v = curView(); if (!rec?.ekg && v.worker) { v.screen.push(flow.seq, f.samples); v.worker.postMessage({ seq: flow.seq, s: f.samples }); }
  flow.seq += n;
}
/** Diese Sekunde war Bewegung: Dort markiert die EKG-Ansicht strenger */
function sideMoved() {
  const k = Math.floor(flow.seq / ECG_FS); if (flow.moved.at(-1) === k) return;
  flow.moved.push(k); if (flow.moved.length > 40) flow.moved.shift();
  if (!rec?.ekg) curView().worker?.postMessage({ moving: true });
}
/** Puls in der EKG-Ansicht: vom Gurt, denn aus dem EKG ist er in Bewegung unsicher */
function sideHr() {
  if (rec?.ekg || !curView().on) return;
  const h = rec?.walk ? rec.walk.own?.hr : { text: lastHrBpm ? String(lastHrBpm) : '–' }, silent = strapSilent();
  $('ek-hr').textContent = silent ? '–' : h?.text ?? '–'; $('ek-hr-box').classList.toggle('over', !silent && !!h?.over);
  if (silent) $('ek-state').textContent = 'Keine Daten vom Gurt';
}
$('mark').onclick = () => {
  if (!rec) return;
  addMarker('Markierung');
  buzz(60);
};
$('walk-stop').onclick = () => walkStop();
$('walk-stand').onclick = () => walkStop(true);
$('walk-pause').onclick = () => walkPause();

// Taschenmodus: schwarzer Vollbild-Overlay, Bedienung nur per 2-s-Druck
function pocket(on) { $('pocket').hidden = !on; pocketDrawn = 0; sideRun(); }
let pocketDrawn = 0; // wann die Kurve zuletzt gezeichnet wurde: alle 2 s genügt und spart Akku
/** Puls und Pulsverlauf im Taschenmodus, ablesbar ohne Entsperren. Ohne Gurtdaten steht dort kein alter Wert */
function paintPocket(el, { h, over, silent }) {
  if ($('pocket').hidden) return;
  const lim = rec.meta.hrLimit;
  $('pocket-hr').textContent = h && !silent ? String(Math.round(h)) : '–';
  $('pocket-pulse').classList.toggle('over', over && !silent);
  $('pocket-note').textContent = silent ? 'Kein Puls vom Gurt' : over ? `über der Pulsgrenze ${lim}` : lim ? `Pulsgrenze ${lim}` : '';
  if (Date.now() - pocketDrawn < 2000) return;
  pocketDrawn = Date.now();
  const box = $('pocket-chart');
  box.innerHTML = lineChartSvg(thinPts(rec.walk.hrPts, 240), 0, Math.max(el, 30), { thr: lim || null, w: Math.max(260, box.clientWidth), h: Math.max(110, box.clientHeight), span: CURVE_SPAN.hr });
}
$('pocket-on').onclick = () => pocket(true);
function holdZone(el, action) {
  let timer = null;
  const cancel = () => { clearTimeout(timer); timer = null; el.classList.remove('hold'); };
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); cancel(); el.classList.add('hold'); timer = setTimeout(() => { cancel(); buzz(80); action(); }, 2000); });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(ev, cancel);
}
holdZone($('pocket-unlock'), () => pocket(false));
holdZone($('pocket-stop'), () => walkStop());
holdZone($('pocket-stand'), () => walkStop(true));
holdZone($('pocket-pause'), () => walkPause());
$('pocket').addEventListener('contextmenu', (e) => e.preventDefault());
$('pocket').addEventListener('click', (e) => e.preventDefault());

$('toggle-live').onclick = () => { const l = $('live'); l.hidden = !l.hidden; showLiveBtn(); msTick(); };

// App muss im Vordergrund bleiben
function noteVisible() {
  const dur = wallS(Date.now() - rec.hiddenAt);
  rec.meta.background.push({ at_s: Math.round(rec.hiddenEl * 10) / 10, duration_s: Math.round(dur * 10) / 10 });
  if (!rec.meta.compare) rec.meta.warnings.push(`App ${dur.toFixed(0)} s im Hintergrund (ab ${rec.hiddenEl.toFixed(0)} s)`);
  rec.hiddenAt = null;
  return dur;
}
document.addEventListener('visibilitychange', () => {
  sideRun();
  if (practice && !practice.done && document.visibilityState === 'visible' && !wakeLock) requestWakeLock();
  if (!rec) return;
  if (document.visibilityState === 'hidden') { rec.hiddenAt = Date.now(); rec.hiddenEl = strapS(); rec.hiddenSincePacket = true; }
  else {
    if (rec.hiddenAt) { const d = noteVisible(); if (!rec.meta.compare) alertMsg(`Die App war ${d.toFixed(0)} s im Hintergrund. Android drosselt dann Bluetooth – bitte im Vordergrund lassen.`); }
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
// ---------- Handy auf dem Bauch: Der Ton führt, der Bildschirm ist dunkel; ausgewertet wird erst am Ende
const BELLY_LEAD = 10; // Sekunden zum Hinlegen ohne Gurt (mit Gurt ist dafür der Ausgangswert da)
const bellyOn = () => S.breathBelly && bellySensor.available();
function bellyNote() {
  if (!(rec ? rec.belly : practice?.belly)) return '';
  return (rec ? rec.breath.t0 == null : performance.now() < practice.t0) ? 'Leg das Handy auf den Bauch' : S.sound ? 'Der Ton führt dich' : 'Die Vibration führt dich';
}
/** Mit Gurt: Messwerte auf der Uhr der Aufnahme (Sekunden ab wall0) */
function startBelly() {
  const r = rec, sp = r.speed || 1;
  bellySensor.start((list) => { if (rec === r) for (const [ms, x, y, z] of list) { const t = (ms - r.wall0) * sp / 1000; if (t >= 0) r.belly.push([+t.toFixed(2), +x.toFixed(3), +y.toFixed(3), +z.toFixed(3)]); } },
    { speed: sp, fill: (ms) => (r.breath.t0 != null && ms >= r.breath.t0 ? fillAt(r.breath.key, (ms - r.breath.t0) * sp / 1000) : 0.5) })
    .then(() => { if (rec !== r) bellySensor.stop(); }, (e) => { log('Handy auf dem Bauch: ' + e.message); if (rec === r) { r.belly = null; dim(false); banner(`${e.message}. Die Übung läuft ohne Bauchmessung weiter.`); } });
  dim(true);
}
async function endBelly(r) {
  if (r.breath.t0 == null) { await bellySensor.stop(); return; }
  const a = (r.breath.t0 - r.wall0) * (r.speed || 1) / 1000;
  r.meta.belly = { start_s: +a.toFixed(2), end_s: +(a + Math.min(wallS(Date.now() - r.breath.t0), r.meta.planned - r.breath.el0)).toFixed(2) };
  await bellySensor.stop();
}
async function startPractice() {
  unlockAudio(); requestWakeLock();
  const key = S.breath, dur = wholeCycles(key, S.breathDur * 60);
  const belly = bellyOn() ? { t: [], x: [], y: [], z: [] } : null, lead = belly ? BELLY_LEAD * 1000 : 0;
  const p = practice = { key, dur, t0: performance.now() + lead, last: null, timer: null, done: false, belly };
  $('pr-title').textContent = BREATH[key].title; showArt();
  $('pr-run').hidden = false; $('pr-end').hidden = true;
  $('pr-progress').hidden = !dur; $('pr-progress').value = 0;
  $('pr-dot').className = 'pacer-dot'; $('pr-txt').textContent = 'gleich geht es los';
  showSound();
  practice.timer = setInterval(practiceTick, 100);
  practiceTick();
  $('pr-belly').innerHTML = '';
  await go('practice');
  if (!belly || practice !== p) return;
  const at0 = Date.now() + p.t0 - performance.now();
  dim(true);
  try {
    await bellySensor.start((list) => { for (const [ms, x, y, z] of list) { belly.t.push((ms - at0) / 1000); belly.x.push(x); belly.y.push(y); belly.z.push(z); } }, { speed: 1, fill: (ms) => (ms < at0 ? 0.5 : fillAt(key, (ms - at0) / 1000)) });
    if (practice !== p || p.done) bellySensor.stop();
  } catch (e) { log('Handy auf dem Bauch: ' + e.message); p.belly = null; dim(false); banner(`${e.message}. Die Übung läuft ohne Bauchmessung weiter.`); }
}
function practiceTick() {
  const p = practice;
  if (!p || p.done) return;
  const t = (performance.now() - p.t0) / 1000;
  if (t < 0) { $('pr-time').textContent = fmtDur(p.dur); return; } // Zeit zum Hinlegen
  if (p.last == null && p.belly) dimNote();
  if (p.dur && t >= p.dur) { finishPractice(true); return; }
  $('pr-time').textContent = fmtDur(p.dur ? p.dur - t : t);
  if (p.dur) $('pr-progress').value = t / p.dur;
  const ph = breathPhase(p.key, t), id = `${ph.cycle}-${ph.i}`;
  if (id === p.last) return;
  p.last = id;
  movePacer($('pr-dot'), ph.kind, Math.max(0.3, ph.left));
  $('pr-txt').textContent = BREATH_WORD[ph.kind];
  breathCue(ph.kind);
}
function finishPractice(auto) {
  const p = practice;
  if (!p || p.done) return;
  clearInterval(p.timer); p.done = true;
  const t = Math.max(0, Math.min((performance.now() - p.t0) / 1000, p.dur || Infinity)), n = Math.floor(t / cycleS(p.key) + 1e-6);
  if (auto) endSignal();
  if (!rec) { wakeLock?.release().catch(() => {}); wakeLock = null; }
  $('pr-run').hidden = true; $('pr-end').hidden = false;
  $('pr-summary').textContent = `${fmtDur(t)} min geübt, ${n} ${n === 1 ? 'Atemzug' : 'Atemzüge'}. Nichts gespeichert.`;
  if (p.belly) bellySensor.stop().then(() => { if (practice === p) $('pr-belly').innerHTML = bellyCard(bellyResult(p.belly, { start: 0, end: t, ...inhaleExhale(p.key) }), { standalone: true }); });
}
function stopPractice() {
  if (!practice) return;
  clearInterval(practice.timer); if (practice.belly && !practice.done) { bellySensor.stop(); dim(false); }
  if (!practice.done && !rec) { wakeLock?.release().catch(() => {}); wakeLock = null; }
  practice = null;
}
$('pr-stop').onclick = () => finishPractice(false);
$('pr-again').onclick = () => { stopPractice(); startPractice().catch(showError); };
$('pr-back').onclick = () => { stopPractice(); go('live'); };
$('pr-sound').onclick = toggleSound;

// ---------- Startseite
/** Auswahlknöpfe statt Dropdowns: data-set = Einstellung, data-val = Wert */
const segBtns = (key, opts, cur) => `<div class="seg" role="radiogroup">${opts.map(([v, l]) =>
  `<button type="button" role="radio" data-set="${key}" data-val="${esc(String(v))}" aria-checked="${String(cur) === String(v)}">${esc(l)}</button>`).join('')}</div>`;
/** Zwischenansicht vor Morgen, Aktivität und Atemübung: ein oder zwei Fragen, darunter der Startknopf */
const SETUP = {
  morgen: { title: 'Morgen', asks: [['morningStand', [[false, 'Nur liegen'], [true, 'Mit Stehtest']]]] },
  aktivitaet: { title: 'Aktivität', asks: [['actKind', [['spaziergang', 'Spaziergang'], ['offen', 'Offene Messung']]]] },
  atemuebung: { title: 'Atemübung' },
  ekg: { title: 'EKG', asks: [['ekgMin', [[1, '1 min'], [5, '5 min'], [0, 'Offen']]], ['ekgPosture', [['liegend', 'Liegend'], ['sitzend', 'Sitzend'], ['stehend', 'Stehend']]]],
    note: 'Ruhig halten und nicht sprechen, dann stört nichts das EKG. Offen endet nach 30 Minuten von selbst.' },
};
function renderSetup(mode) {
  const o = SETUP[mode]; S.mode = mode;
  $('setup-title').textContent = o.title;
  const breath = mode === 'atemuebung';
  $('opts').innerHTML = breath ? breathSetupHtml({ key: S.breath, slowKey: slowKey(), dur: S.breathDur, strap: S.breathStrap, belly: bellySensor.available() ? S.breathBelly : null, test: testLabel() })
    : o.asks.map(([key, opts]) => segBtns(key, opts, S[key])).join('') + (o.note ? `<p class="small muted">${o.note}</p>` : '');
  // Atemübung: kein Knopf zum Verbinden, das macht „Starten“; der Ton steht neben der Gurt-Auswahl
  $('ctl').append($('ble-box')); $('ctl').classList.toggle('bare', breath); $('ctl').hidden = breath && !S.breathStrap;
  showSound(); if (breath) startWave();
}
/** Langsames Tempo: zuletzt gewählt, sonst das Ergebnis des Resonanztests, sonst 6 pro Minute */
const slowKey = () => (S.breath !== SIGH ? S.breath : BREATH[S.breathSlow]?.phases ? S.breathSlow : resState?.result ? `p${resState.result.pace}` : SLOW.start);
const testLabel = () => (resState?.result ? { text: 'Testergebnis', label: 'Ergebnis des Resonanztests' }
  : resState?.next ? { text: `Test: ${resState.next} von ${resState.total}`, label: `Resonanztest fortsetzen (${resState.next} von ${resState.total} Blöcken)` }
    : { text: 'Tempo testen', label: 'Mein bestes Atemtempo finden' });
/** Punkt auf der Atemkurve im echten Tempo, nur solange die Seite offen ist; bei reduzierter Bewegung steht er still */
let waveRaf = 0, waveT0 = 0;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
function startWave() { cancelAnimationFrame(waveRaf); waveT0 = performance.now(); waveRaf = requestAnimationFrame(waveTick); }
function waveTick() {
  const dot = $('bw-dot');
  if (!dot || S.mode !== 'atemuebung' || (document.querySelector('[data-view="setup"]').hidden && performance.now() - waveT0 > 1000)) return;
  dot.setAttribute('transform', dotAt(S.breath, calm.matches ? 2 : ((performance.now() - waveT0) / 1000) % waveLoop(S.breath)));
  if (!calm.matches) waveRaf = requestAnimationFrame(waveTick);
}
/** Regler: nur Zahl und Kurve neu zeichnen, damit das Ziehen nicht abbricht */
function movePace(v) {
  S.breathPace = `p${clampPace(v)}`; setPace();
  $('bp-num').textContent = paceNumber(S.breath); $('bp-wave').innerHTML = paceHtml(S.breath); $('bp-range').value = clampPace(v);
  document.querySelector('.btiles [data-set]').dataset.val = S.breathPace;
  startWave();
}
/** Tempo speichern; das langsame Tempo bleibt gemerkt, auch wenn danach das Seufzen gewählt wird */
async function savePace() {
  await store.setSetting('breathPace', S.breathPace);
  if (S.breathPace !== SIGH) { S.breathSlow = S.breathPace; await store.setSetting('breathSlow', S.breathSlow); }
}
$('opts').addEventListener('input', (e) => { if (e.target.id === 'bp-range') movePace(Number(e.target.value)); });
$('opts').addEventListener('change', (e) => { if (e.target.id === 'bp-range') savePace(); });
// ---------- Handy-Vergleich im Sitzen: ein Teil mit, ein Teil ohne Handy in einer Aufnahme (Rechnung in phonepulse.js)
let sitRun = null; // Reihenfolge der Teile, nur zwischen Start und Beginn der Aufnahme
/** Alle Vergleiche mit Urteil, ob sie zählen; ob das Handy wie gedacht benutzt wurde, sagt die Bildschirmzeit */
function sitList(metas, analyses, screen) {
  const by = new Map(analyses.map((a) => [a.id, a])), days = new Map(screen.days.map((d) => [d.date, d])), out = (p) => screentime.isSkipped(p, screen.skip);
  return metas.filter((m) => !m.deleted_at && !m.demo && by.get(m.id)?.vergleich).sort((a, b) => Date.parse(a.started) - Date.parse(b.started)).map((m) => {
    const r = by.get(m.id).vergleich, t0 = Date.parse(m.started), d = days.get(dateKey(new Date(t0))), known = r.valid && d && d.at >= t0 + 1000 * Math.max(...r.steps.map((s) => s.end_s));
    const why = r.why || (known ? phonepulse.sitUse(r.steps, t0, phonepulse.splitDay(d, out).on.map(([x, y]) => [x, y].map((s) => daycurve.timeAt(d.date, 0) + s * 1000))) : null);
    return { id: m.id, time: t0, first: r.first, r, ok: !why, why };
  });
}
const startSit = single(async () => {
  if (starting || rec) return;
  const left = leaver(), [metas, analyses, screen] = await Promise.all([store.allMeta(), store.allAnalyses(), screentime.load()]), order = phonepulse.sitOrder(sitList(metas, analyses, screen));
  await window.ekgNative?.call('pause.ask').catch(() => {}); // Benachrichtigungen: so kommt das Zeichen zum Wechsel auch an, wenn eine andere App offen ist
  if (left()) return;
  S.mode = 'ruhe'; sitRun = order;
  try { await begin(); } finally { sitRun = null; }
});
/** Beginn eines Teils auf der RR-Achse. late: so viele Sekunden nach dem geplanten Wechsel bemerkt (im Hintergrund laufen Zeitgeber seltener) */
function sitStep(p, late) {
  const steps = rec.meta.compare.steps, t = rrAxisNow() - late, prev = steps.at(-1);
  addMarker(`vergleich_${p.sit}`);
  if (prev) prev.end_s = t;
  steps.push({ key: p.sit, start_s: t, end_s: t + p.dur });
}
/** Zeichen zum Wechsel und zum Ende stellt Android: Es kommt auch bei ausgeschaltetem Bildschirm pünktlich */
function sitSignals() {
  let at = 0; const list = [];
  for (const p of rec.phases) { if (p.sit) list.push({ ms: at * 1000, text: p.label }); at += p.dur; }
  list.push({ ms: at * 1000, text: 'Fertig. Der Vergleich ist gespeichert, sobald du PAISPace öffnest.' });
  window.ekgNative?.call('signal.set', { list }).catch((e) => log('Zeichen zum Wechsel fehlt: ' + e.message));
  warnQuiet = Date.now() + at * 1000 + 60000; syncWarn().catch((e) => console.warn(e)); // sonst käme mitten im Teil mit Handy die Warnung
}
// ---------- Resonanztest: der Stand ergibt sich aus den Aufnahmen und übersteht damit Backup und Wiederherstellen
let resState = null, resRun = null; // resRun: { test, block, paces } nur zwischen Start und Beginn der Aufnahme
async function loadResonance() {
  const [metas, analyses] = await Promise.all([store.allMeta(), store.allAnalyses()]), by = new Map(analyses.map((a) => [a.id, a]));
  const recs = metas.filter((m) => !m.deleted_at && by.get(m.id)?.resonanz).map((m) => ({ time: Date.parse(m.started), day: dateKey(new Date(m.started)), r: by.get(m.id).resonanz }));
  resState = testState(recs, { test: S.resTest, today: today(), shown: S.resShow });
}
const setPace = () => { S.breath = BREATH[S.breathPace]?.phases ? S.breathPace : SLOW.start; };
function renderResonance() {
  $('res-body').innerHTML = resonanceHtml(resState, { width: Math.min(560, cardW()), pace: S.breath === SIGH ? null : Number(S.breath.slice(1)) });
}
$('res-close').onclick = () => go('setup', 'atemuebung');
$('res-body').onclick = async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'res-start') return startResonance();
  if (b.id === 'res-use') { S.breathPace = `p${b.dataset.pace}`; setPace(); await savePace(); return renderResonance(); }
  if (b.id === 'res-show') { S.resShow = resState.test; await store.setSetting('resShow', S.resShow); }
  else if (b.id === 'res-more') { S.resShow = null; await store.setSetting('resShow', null); }
  else if (b.id === 'res-new') {
    if (!confirm('Test neu beginnen? Die bisherigen Blöcke zählen dann nicht mehr. Die Aufnahmen bleiben erhalten.')) return;
    S.resTest = crypto.randomUUID(); await store.setSetting('resTest', S.resTest);
  } else return;
  await loadResonance(); renderResonance();
};
const startResonance = single(async () => {
  if (starting || rec) return;
  const test = resState.test || crypto.randomUUID();
  if (S.resTest !== test) { S.resTest = test; await store.setSetting('resTest', test); }
  S.mode = 'atemuebung'; resRun = { test, block: resState.next, paces: resonancePlan(test)[resState.next] };
  try { await begin(); } finally { resRun = null; }
});
async function renderHome() {
  const { metas, entries, rows: all } = await syncRecActs(await loadRows());
  htData = { days: await scoredDays(overviewDays(all, today()), all, entries), rows: all }; drawHomeTrend();
  if (await loadCurve(all, entries)) drawCurve();
  await drawNight(all);
  await drawPlans(entries);
  await drawAsks(metas, entries);
  await drawBackupHint(metas.length + entries.length > 0);
}
/** Vorgemerktes und der Hinweis nach einem schweren Tag */
async function drawPlans(entries) {
  const now = Date.now(), t = today(), heavy = heavyDay(htData?.days || [], eventsOf(entries), t), html = planCard(shownPlans(entries, now), { now, heavy: heavy && (await store.getSetting('afterHide')) !== heavy ? heavy : null });
  $('plan-card').hidden = !html; $('plan-card').innerHTML = html;
}
/** Startseite: abends an die Abendabfrage, von Sonntag bis Dienstag an den Wochenfragebogen erinnern (nur hier, ohne Benachrichtigung) */
async function drawAsks(metas, entries) {
  const now = new Date(), td = today(), asks = [], wk = surveyWeek(td);
  const te = await dayEntry(td), follow = crashFollow(entries, td); // nach einem Einbruch jeden Tag nach dem Verlauf fragen, bis „Ende“ gewählt ist
  $('head-ask').hidden = !headAsk(te, now.getHours()) || !(metas.length + entries.length); $('head-ask').innerHTML = $('head-ask').hidden ? '' : morningHtml(te);
  $('crash-follow').hidden = !follow || dayState(te) !== null; $('crash-follow').innerHTML = $('crash-follow').hidden ? '' : followHtml(te, follow, td);
  if (now.getHours() >= 17 && !eveningDone(te)) asks.push(`<button type="button" class="link" data-go="diary">Abendabfrage ausfüllen</button>`);
  if ([0, 1, 2].includes(now.getDay()) && entries.some((e) => e.kind === 'day' && !e.deleted_at && qAnswered(e)) && !weeksOf(entries).some((w) => w.week_start === wk)) asks.push(`<button type="button" class="link" data-week="${wk}">Wochenfragebogen ausfüllen</button>`);
  $('ask-hint').hidden = !asks.length || !(metas.length + entries.length); $('ask-hint').innerHTML = `${icon('pencil-simple-line')}<span>Noch offen: ${asks.join(' · ')}</span>`;
}
/** Startseite: Hinweis, wenn das automatische Sichern nicht läuft, zuletzt nicht geklappt hat oder etwas fehlt */
async function drawBackupHint(hasData = true) {
  const st = S.autoBackup ? await backup.dirState() : 'off', plan = await backup.backupState();
  const [last, tried] = st === 'granted' ? await Promise.all([store.getSetting('lastAutoBackup'), store.getSetting('lastAutoBackupTry')]) : [];
  const failed = tried && !tried.ok && (!last?.at || tried.at > last.at) ? tried.text : null;
  if (hasData && (failed || last?.incomplete)) {
    $('backup-hint').hidden = false;
    $('backup-hint').textContent = failed ? `Das letzte Backup hat nicht geklappt: ${failed}` : `Das letzte Backup ist nicht vollständig. ${last.incomplete}`;
    return;
  }
  $('backup-hint').hidden = !hasData || st === 'granted' || (st === 'prompt' && plan.calm && !(plan.due && plan.pending));
  $('backup-hint').textContent = st === 'none' ? 'Noch kein Backup-Ordner: unter „Mehr → Sichern“ einmal wählen, dann sichert die App automatisch.'
    : st === 'prompt' ? 'Der Backup-Ordner braucht wieder deine Erlaubnis: unter „Mehr → Sichern“ auf „Jetzt sichern“ tippen.' : 'Automatisches Sichern ist aus.';
}
// Kopf am Morgen: ein Tipp, ein zweiter nimmt ihn zurück. Die Karte bleibt bis zum nächsten Öffnen der Startseite stehen
$('head-ask').addEventListener('click', async (ev) => {
  const b = ev.target.closest('[data-q]'); if (!b) return;
  const on = b.getAttribute('aria-checked') !== 'true', td = today();
  for (const x of b.parentElement.children) x.setAttribute('aria-checked', String(x === b && on));
  try { await putDay(td, await dayEntry(td), readHead($('head-ask'))); scheduleBackup(); } catch (err) { showError(err); }
});
$('crash-follow').addEventListener('click', async (ev) => {
  const b = ev.target.closest('[data-q]'); if (!b) return;
  const on = b.getAttribute('aria-checked') !== 'true', td = today(); // zweiter Tipp nimmt die Antwort zurück
  for (const x of b.parentElement.children) x.setAttribute('aria-checked', String(x === b && on));
  try {
    const st = readState($('crash-follow')), prev = await dayEntry(td), v = { ...st, q_time: new Date().toISOString() };
    await putDay(td, prev, v); scheduleBackup();
    const follow = crashFollow(await store.allEntries(), td), e = await dayEntry(td);
    if (follow) { $('crash-follow').innerHTML = followHtml(e, follow, td); $('crash-follow').querySelector(`[data-v="${b.dataset.v}"]`)?.focus({ preventScroll: true }); }
    const { rows, entries } = await loadRows(); htData = { days: await scoredDays(overviewDays(rows, td), rows, entries), rows }; drawHomeTrend();
  } catch (err) { showError(err); }
});
// Graph auf der Startseite (Befinden oder HRV, die Wahl bleibt gespeichert): Wischen wechselt, Antippen oder Pfeiltasten wählen den Tag
/** Belastung je Tag als Zahl von 0 bis 100; ohne genug Puls der Uhr bleiben die Punkte. all: alle Tage statt der letzten 4 Wochen */
async function scoredDays(days, rows, entries, all = false) {
  if (!days.length) return days;
  const td = today(), from = all ? days[0].date : addDays(td, -27);
  try {
    const [pulse, watch] = await Promise.all([garmin.pulseDays(addDays(from, -daycurve.REACH), td), garmin.allDays()]); if (!pulse.size) return days;
    return withScores(days, dayScores({ pulse, watch, bad: offDays(rows), today: td, from, book: mindNow(entries) }));
  } catch (e) { console.warn(e); return days; }
}
let ht = null, htData = null; // { t, sel, width }; { days, rows }
function drawHomeTrend() {
  const all = HOME_TABS.map(([k]) => homeTrend(k, htData.days, htData.rows, today())), t = all.find((x) => x.kind === S.homeTrend) || all[0];
  $('home-trend').hidden = !all.some((x) => x.A.length);
  ht = { t, sel: homeTrendDay(t), width: cardW() };
  $('home-trend').innerHTML = $('home-trend').hidden ? '' : homeTrendHtml(t, ht);
}
function pickTrendDay(i) {
  const sel = Math.max(0, Math.min(ht.t.A.length - 1, i)); if (sel === ht.sel) return;
  ht.sel = sel; $('ht-svg').innerHTML = homeTrendSvg(ht.t, ht); $('ht-key').innerHTML = homeTrendKey(ht.t, sel);
}
function pickTrendAt(e) {
  const svg = e.target.closest?.('#ht-svg'); if (!svg || !ht) return;
  const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) * (ht.width / r.width);
  pickTrendDay(Math.floor(x / homeTrendGeom(ht.width, ht.t.A.length).bw));
}
/** Zum anderen Graphen; dir: -1 = nach links gewischt, 1 = nach rechts, 0 = ohne Bewegung (Taste, Screenreader) */
async function flipTrend(dir) {
  S.homeTrend = HOME_TABS[(HOME_TABS.findIndex(([k]) => k === ht.t.kind) + 1) % HOME_TABS.length][0]; drawHomeTrend();
  $('ht-box').className = dir ? (dir < 0 ? 'from-r' : 'from-l') : '';
  if (!dir) $('ht-flip').focus({ preventScroll: true });
  await store.setSetting('homeTrend', S.homeTrend);
}
$('home-trend').addEventListener('click', (e) => (e.target.closest('#ht-flip') ? flipTrend(0) : pickTrendAt(e)));
$('home-trend').addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') pickTrendAt(e); });
onSwipe($('home-trend'), flipTrend);
$('home-trend').addEventListener('keydown', (e) => {
  const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (d && ht && e.target.id === 'ht-svg') { e.preventDefault(); pickTrendDay(ht.sel + d); }
});
addEventListener('resize', () => { if (ht && !document.querySelector('[data-view="home"]').hidden && cardW() !== ht.width) { drawHomeTrend(); if (dc) drawCurve(); } });
document.querySelector('#protocols').onclick = async (e) => {
  const b = e.target.closest('[data-mode]'); if (!b) return;
  if (starting || rec) return; // Gurt wird gerade verbunden
  if (SETUP[b.dataset.mode]) return go('setup', b.dataset.mode);
  S.mode = b.dataset.mode; await begin(); // Ruhe startet sofort
};
$('opts').onclick = async (e) => {
  if (e.target.closest('#setup-sound')) return toggleSound();
  const st = e.target.closest('[data-pace-step]');
  if (st) { movePace(Number(S.breath.slice(1)) + st.dataset.paceStep * SLOW.step); return savePace(); }
  const b = e.target.closest('[data-set]'); if (!b) return;
  S[b.dataset.set] = ['breathPace', 'actKind', 'ekgPosture'].includes(b.dataset.set) ? b.dataset.val : JSON.parse(b.dataset.val); setPace(); renderSetup(S.mode);
  if (b.dataset.set === 'breathPace') return savePace();
  await store.setSetting(b.dataset.set, S[b.dataset.set]);
};
function openFromList(e) {
  const li = e.target.closest('[data-id]'); if (!li) return;
  if (li.dataset.kind === 'day') return go('diary', li.dataset.date);
  go(li.dataset.kind === 'rec' ? 'result' : 'entry', li.dataset.id);
}
$('recent').onclick = openFromList;
$('history').onclick = (e) => (e.target.closest('#to-sit') ? $('scr-sit')?.scrollIntoView({ block: 'start', behavior: 'smooth' }) : e.target.closest('#sit-start') ? startSit().catch(showError) : openFromList(e));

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
  if (!onResult(id)) return; // inzwischen ist etwas anderes offen
  $('result').innerHTML = resultHtml({ a, meta: { ...meta, standSym: eff }, rows, fresh, backupInfo });
  const sigOf = a?.kind === 'ekg' ? fullEkg(meta, a) : null;
  $('result').onclick = async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act; if (!act) return;
    try {
      if (act === 'report' || act === 'report-dl') {
        const html = sigOf ? buildEkgReport(a, meta, await sigOf()) : buildReport(await store.getAnalysis(id), (await loadRows()).rows, meta);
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
        meta.deleted_at = new Date().toISOString(); await store.putMeta(meta); scheduleBackup(); await go('live');
      } else if (act === 'save-stand') {
        const next = { ...(meta.patch || {}) };
        for (const w of ['during', 'after']) next[`stand_symptoms_${w}`] = readStandSym($('result'), w);
        meta.patch = next; await store.putMeta(meta); await analyzer.analyse(meta); scheduleBackup();
        await openResult(id, { fresh, backupInfo: 'Beschwerden gespeichert, Einordnung aktualisiert.' });
      }
    } catch (err) { log(err.message); }
  };
}

/** Ganzes EKG im Ergebnis: Rohdaten erst beim Aufklappen laden, Zeilen erst zeichnen, wenn sie in Sicht kommen */
function fullEkg(meta, a) {
  const E = a.ekg, box = $('ekg-full'), rows = $('ekg-rows'), SEC = 6; let sig = null, ready = null;
  const load = () => (sig ??= recordingFileMap(meta).then((f) => ekgSignal(parseRecordingFiles(f))));
  const build = () => (ready ??= load().then((s) => {
    const range = sigRange(s, a), n = Math.ceil(E.dur / SEC); rows.innerHTML = Array.from({ length: n }, (_, k) => `<div class="ekg-row" data-row="${k}"><svg class="eg" viewBox="0 0 ${SEC * 25} ${range[0] + range[1]}"></svg></div>`).join('');
    const io = new IntersectionObserver((l) => { for (const x of l) if (x.isIntersecting) { io.unobserve(x.target); x.target.innerHTML = ekgRow(s, E, x.target.dataset.row * SEC, SEC, { range }); } }, { rootMargin: '400px' });
    for (const r of rows.children) io.observe(r);
  }));
  const fail = (e) => { rows.innerHTML = `<p class="warn">Das EKG lässt sich nicht laden: ${esc(e.message)}</p>`; };
  box.ontoggle = () => { if (box.open) build().catch(fail); };
  const jump = async (t) => {
    box.open = true; try { await build(); } catch (e) { return fail(e); }
    const r = rows.children[Math.min(rows.children.length - 1, Math.max(0, Math.floor(t / SEC)))]; for (const x of rows.children) x.classList.toggle('sel', x === r);
    r.scrollIntoView({ block: 'center' });
  };
  $('ekg-line').onclick = (e) => { const r = $('ekg-line').getBoundingClientRect(), { dur, l, r: q } = $('ekg-line').dataset; jump(Math.max(0, Math.min(dur - 0.01, ((e.clientX - r.left) / r.width - l) / (q - l) * dur))); };
  for (const b of $('result').querySelectorAll('[data-ekg-t]')) b.onclick = () => jump(+b.dataset.ekgT);
  return load;
}

async function offerShare(blob, name) {
  const res = await backup.shareOrDownload(blob, name);
  if (res === 'heruntergeladen') toast(`„${name}“ wurde heruntergeladen.`);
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
    e.deleted_at = new Date().toISOString(); await store.putEntry(e); scheduleBackup(); await go('live');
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
$('mn-form').onsubmit = single(async () => {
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
});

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
let diarySeq = 0, diarySaving = Promise.resolve(), diaryToday = null; // diaryToday: welcher Tag beim Zeichnen heute war
async function renderDiary(key, { copyFrom = null } = {}) {
  const my = ++diarySeq;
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
  if (my !== diarySeq) return; // inzwischen wird ein anderer Tag gezeichnet
  if (diarySaveTimer) { await flushDiary(); return my === diarySeq ? renderDiary(key, { copyFrom }) : undefined; } // während des Ladens noch etwas angetippt: erst sichern
  keepEvent(); diaryToday = today();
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
    canCopyPrev, edit: diaryEdit, day: key, follow: crashFollow(entries, key), events: eventsOf(entries), evEdit, week: { monday, entry: weeksOf(entries).find((w) => w.week_start === monday) || null } });
  $('diary').dataset.day = key;
  history.replaceState(null, '', `#diary/${key}`);
}
/** Tageseintrag anlegen oder ergänzen; bleibt danach keine Angabe übrig, verschwindet er */
async function putDay(key, prev, v) {
  const e = { ...(prev || {}), ...v }, has = (x) => x !== null && x !== undefined && x !== '';
  if (!qAnswered(e)) e.q_time = null;
  const empty = !qAnswered(e) && !e.q_short && ![HEAD_F, 'wellbeing_0_10', 'garmin_night_hrv_ms', 'steps', 'garmin_stress', 'note', 'symptoms', 'activities'].some((f) => has(e[f]));
  if (empty) { if (prev) await store.deleteEntryForever(prev.entry_id); return; }
  const [y, m, d] = key.split('-').map(Number);
  await store.putEntry({
    ...e, entry_id: prev?.entry_id || 'day-' + key, datetime: prev?.datetime || new Date(y, m - 1, d, 12).toISOString(),
    source: 'EKG-Logger (Tagebuch)', ...estAfterEdit(prev, v), kind: 'day',
    protocol: null, posture: null, context: null, hr_bpm: null, rmssd_ms: null, sdnn_ms: null, lf_ms2: null, hf_ms2: null, lf_hf: null, stressindex: null,
    extra_beats: null, stand_rise_bpm: null,
  });
}
/** Tageseinträge in einem Zug ersetzen; null löscht */
async function writeDays(old, now) {
  await store.addAll({ metas: [], blobs: [], entries: now.filter(Boolean), dropEntries: old.filter((_, i) => !now[i]).map((e) => e.entry_id) });
  scheduleBackup();
}
/** Gespeichert wird an dem Tag, zu dem das Formular gehört, auch wenn inzwischen ein anderer Tag begonnen hat oder geladen wird */
function saveDiary() {
  clearTimeout(diarySaveTimer); diarySaveTimer = null;
  const key = $('diary').dataset.day || diaryDate, v = readDiary($('diary'));
  // misslungen: als offen merken, damit es beim nächsten Wechsel noch einmal versucht wird
  return (diarySaving = diarySaving.catch(() => {}).then(() => storeDiary(key, v)).catch((e) => { diarySaveTimer ||= -1; throw e; }));
}
async function storeDiary(key, v) {
  const prev = await dayEntry(key);
  // Uhrzeit der Abendabfrage: letzte Änderung an ihren Antworten, unberührt von anderen Feldern
  const changed = Q_FIELDS.some((f) => f !== 'q_time' && (prev?.[f] ?? null) !== (v[f] ?? null));
  v.q_time = !qAnswered(v) ? null : changed || !prev?.q_time ? new Date().toISOString() : prev.q_time;
  await putDay(key, prev, v);
  if (!diarySaveTimer) $('diary-saved').textContent = 'gespeichert';
  if ($('diary-est') && $('diary').dataset.day === key) $('diary-est').outerHTML = estNote(await dayEntry(key)) || '<span hidden></span>';
  scheduleBackup();
}
const queueDiarySave = () => { $('diary-saved').textContent = '…'; clearTimeout(diarySaveTimer); diarySaveTimer = setTimeout(() => saveDiary().catch(showError), 600); };
$('diary').addEventListener('click', async (e) => {
  if (e.target.closest('#diary-copy-prev')) {
    await flushDiary();
    const day = diaryDate, [prev, own] = await Promise.all([dayEntry(shiftDay(day, -1)), dayEntry(day)]);
    // ergänzen, nicht ersetzen: Was heute schon gewählt ist, behält seine Stufe
    if (prev && day === diaryDate) { await renderDiary(day, { copyFrom: { activities: levelsString({ ...parseLevels(prev.activities), ...parseLevels(own?.activities) }) } }); if (day === diaryDate) await saveDiary(); }
    return;
  }
  if (e.target.closest('#diary-est-del')) {
    await flushDiary(); const x = await dayEntry(diaryDate);
    if (!x || !confirm('Alles entfernen, was an diesem Tag nachgetragen wurde? Eigene Angaben und Uhrwerte bleiben.')) return;
    await writeDays([x], [withoutEst(x)]); await renderDiary(diaryDate); toast('Nachgetragenes entfernt'); return;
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
$('diary').addEventListener('input', (e) => { const d = e.target.dataset; if (!e.target.closest('#ev-form') && !d.new && d.newCat === undefined && d.catSel === undefined && d.areaSel === undefined) queueDiarySave(); });
$('diary').addEventListener('change', async (e) => {
  const area = e.target.dataset.areaSel;
  if (area !== undefined) { S.actArea = { ...S.actArea, [area]: e.target.value }; setAreas(S.actArea); await store.setSetting('actArea', S.actArea); scheduleBackup(); return; }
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
/** Angefangene Belastung behalten, wenn das Tagebuch neu gezeichnet wird */
const keepEvent = () => { if (evEdit && $('ev-form') && $('ev-form').dataset.id === (evEdit.entry_id || '')) evEdit = { ...evEdit, ...eventDraft($('ev-form')) }; };
/** Belastungsereignisse im Tagebuch: anlegen, bearbeiten, „wieder wie vorher“ */
async function drawEvents() { $('ev-box').innerHTML = eventsHtml(eventsOf(await store.allEntries()), diaryDate, evEdit); }
let evSaving = false;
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
    keepEvent();
    await drawEvents();
  } else if (t.closest('#ev-del')) {
    if (evEdit?.entry_id && confirm('Diese Belastung endgültig löschen?')) { await store.deleteEntryForever(evEdit.entry_id, { gone: true }); evEdit = null; scheduleBackup(); await drawEvents(); }
  } else if (t.closest('#ev-save')) {
    if (evSaving) return true;
    const r = readEvent($('ev-form'));
    if (r.error) { $('ev-err').textContent = r.error; $('ev-err').hidden = false; return true; }
    evSaving = true;
    try { await store.putEntry({ ...(evEdit || {}), entry_id: evEdit?.entry_id || 'event-' + crypto.randomUUID(), kind: 'event', source: 'EKG-Logger (Tagebuch)', quality: 'eigene Angabe', ...r.fields }); } finally { evSaving = false; }
    evEdit = null; scheduleBackup(); await drawEvents();
  } else return false;
  return true;
}

// ---------- Wochenfragebogen
document.addEventListener('click', (e) => { const b = e.target.closest('[data-week]'); if (b) flushDiary().then(() => go('week', b.dataset.week)).catch(showError); });
let weekDraft = null; // nicht gespeicherte Antworten überstehen „Zurück“
async function renderWeek(monday) {
  if (monday > surveyWeek(today())) monday = surveyWeek(today()); // laufende Woche erst ab Sonntag
  const id = weekEntryId(monday), entry = await store.getEntry(id), el = $('week-form'), back = () => go('diary', addDays(monday, 6) > today() ? today() : addDays(monday, 6));
  const draft = weekDraft?.monday === monday ? weekDraft.v : null;
  el.innerHTML = weekFormHtml(monday, draft || (entry && !entry.deleted_at ? entry : null));
  if (draft) $('week-status').textContent = 'Deine Antworten sind noch da, aber noch nicht gespeichert.';
  el.onchange = () => { weekDraft = { monday, v: readWeek(el) }; };
  $('week-back').onclick = back;
  $('week-save').onclick = async () => {
    const v = readWeek(el), n = W_FIELDS.filter((f) => v[f] !== null).length;
    if (!n) { $('week-status').textContent = 'Noch keine Antwort gewählt.'; return; }
    if (n < W_FIELDS.length && !el.dataset.partial) { el.dataset.partial = '1'; $('week-status').textContent = `${W_FIELDS.length - n} von ${W_FIELDS.length} Zeilen sind noch offen. Nochmal „Speichern“ tippen, um sie leer zu lassen.`; return; }
    await store.putEntry({ entry_id: id, kind: 'week', datetime: new Date(monday + 'T12:00:00').toISOString(), source: 'EKG-Logger (Wochenfragebogen)', quality: 'eigene Angabe', week_start: monday, answered_at: new Date().toISOString(), ...v });
    weekDraft = null;
    scheduleBackup(); await back(); banner(''); toast(`Wochenfragebogen ${weekLabel(monday)} gespeichert`);
  };
  delete el.dataset.partial;
}
async function flushDiary() { if (diarySaveTimer) return saveDiary(); await diarySaving; }
async function goDay(n) { await flushDiary(); const k = shiftDay(diaryDate, n); if (k > today()) return; await renderDiary(k); }
$('day-prev').onclick = () => goDay(-1);
$('day-next').onclick = () => goDay(1);
/** Waagerecht wischen: fn(-1) nach links, fn(1) nach rechts; nicht aus Eingabefeldern heraus */
function onSwipe(el, fn) {
  let x0 = null, y0 = null;
  el.addEventListener('touchstart', (e) => { if (e.target.closest('input, textarea')) { x0 = null; return; } x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
    if (Math.abs(dx) > 70 && Math.abs(dx) > 1.5 * Math.abs(dy)) fn(dx > 0 ? 1 : -1);
  }, { passive: true });
}
onSwipe($('diary-card'), (dir) => goDay(-dir)); // nach rechts = Vortag, nach links = Folgetag
/** Laufendes Vollbackup nach Änderungen: entprellt, im geschützten Speicher höchstens alle 3 Tage, sonst alle 10 min (still, nur mit erlaubtem Backup-Ordner) */
let backupPending = false, backupDueAt = 0;
const measuring = () => !!rec || !!(practice && !practice.done);
async function scheduleBackup() { // gemerkt wird auch bei ausgeschaltetem Sichern, damit es nach dem Einschalten nachgeholt wird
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
  backup.autoBackup().then((b) => { if (viewOpen('home')) drawBackupHint().catch(() => {}); if (b.ok && !b.missing && !measuring() && document.visibilityState === 'visible') toast('Backup erstellt'); }).catch(() => {});
}
// Seite geht in den Hintergrund oder wird geschlossen: ausstehendes Backup sofort starten (best effort)
const leaving = () => { flushDiary().catch((e) => console.warn(e)).then(runPendingBackup); };
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') leaving(); });
addEventListener('pagehide', leaving);
// Jede geänderte Einstellung gehört ins nächste Backup, nicht aber, was nur die Ansicht betrifft
store.onSetting((k) => { if (k === 'prefs' || !(importer.SKIP_SETTINGS.has(k) || importer.VIEW_SETTINGS.has(k))) scheduleBackup().catch((e) => console.warn(e)); });

// ---------- Verlauf
async function renderHistory() {
  if (S.histTab === 'tag') S.histTab = 'ueberblick'; // bis 3.37 gab es hier den Reiter „Tag“, jetzt die Startseite
  const { rows, entries, analyses, metas } = await loadRows();
  for (const b of document.querySelectorAll('[data-tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === S.histTab));
  const width = cardW();
  if (S.histTab === 'garmin' && window.ekgNative) { const watch = await garmin.allDays(), o = garminHistoryHtml(watch, { range: S.histRange ?? '91', width, today: today(), base: watchBase(rows, watch), diary: overviewDays(rows, today()) }); $('hist-filter').innerHTML = o.filter; $('history').innerHTML = o.body; return; }
  if (S.histTab === 'bildschirm' && window.ekgNative) {
    const screen = await screentime.load(), range = S.histRange ?? '91', from = range ? addDays(today(), 1 - Number(range)) : '', sit = sitList(metas, analyses, screen);
    const extra = screen.days.length ? pulseHtml(phonepulse.phonePulse((await phoneDays(screen, entries)).filter((d) => d.date >= from)), { width }) + sitHtml(sit, phonepulse.sitSummary(sit)) : '';
    const o = screenHistoryHtml(screen, { range, width, today: today(), diary: overviewDays(rows, today()), extra }), pc = computerHtml(await computertime.load(), { range, width, today: today() }); $('hist-filter').innerHTML = o.filter; $('history').innerHTML = o.body + pc; return;
  }
  if (S.histTab === 'ueberblick') { const watch = await garmin.allDays().catch(() => []); renderOverview(await scoredDays(overviewDays(rows, today(), { events: eventsOf(entries) }), rows, entries, true), width, watch, await preHtml(rows, entries)); return; }
  const range = S.histRange ?? '91';
  const out = S.histTab === 'extraschlaege' ? extraBeatsHtml(extraBeats(rows, analyses, { range, today: today() }), { range, width }) : historyTabHtml(S.histTab, rows, { lage: S.histLage, includeSummaries: S.histSummaries, range, width, weeks: weeksOf(entries), events: eventsOf(entries) });
  $('hist-filter').innerHTML = out.filter;
  $('history').innerHTML = out.body;
}
/** Karten „Denken, Kontakt, Aufregung“ und „Die zwei Tage davor“ */
async function preHtml(rows, entries) {
  const days = overviewDays(rows, today()); if (!days.length) return '';
  const [screen, pc] = await Promise.all([screentime.load().catch(() => null), computertime.load().catch(() => [])]);
  const talk = actsOf(entries).filter((e) => e.act_name === calls.CALL_NAME).map((e) => ({ date: dateKey(new Date(e.datetime)), min: e.act_min }));
  let d = withTalk(computertime.withComputer(withAreas(days), pc), talk);
  if (screen?.days.length) d = screentime.withScreen(d, screentime.perDay(screen.days, (p) => screentime.isSkipped(p, screen.skip)));
  return areasHtml(areaWeek(days)) + preCrashHtml(preCrash(d.map((x) => ({ ...x, tired: x.est?.has('erschoepfung') ? null : x.q?.[0] ?? null }))));
}
// Überblick: gewählter Tag und Zeitraum; Antippen oder Pfeiltasten wechseln den Tag, ohne die Seite neu aufzubauen
let ov = null; // { days, calc, sel, width, date }
function renderOverview(list, width, watch, extra) {
  const days = withWatch(list, watch), calc = overviewCalc(days, { heavy: pv('overview.load_threshold') });
  const old = ov?.date ? days.findIndex((d) => d.date === ov.date) : -1;
  ov = { days, calc, width, date: ov?.date ?? null, sel: old >= 0 ? old : defaultDay(days) };
  if (days.length) ov.sel = Math.max(days.length - ovSpan(), ov.sel);
  $('hist-filter').innerHTML = '';
  $('history').innerHTML = overviewHtml(days, calc, { width, span: S.ovSpan, sel: ov.sel, extra });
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
for (const id of ['history', 'value']) $(id).addEventListener('pointerdown', chartTip);
for (const id of ['history', 'value']) $(id).addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'mouse') chartTip(e); });
$('hist-filter').onchange = async (e) => {
  if (e.target.id === 'f-summaries') { S.histSummaries = e.target.checked; await store.setSetting('histSummaries', S.histSummaries); renderHistory(); }
};

// Schwebende Fortschrittsanzeige: läuft Import oder Auswertung, ist sie auf jeder Seite zu sehen; ein Tipp führt zurück
const jobs = { import: null, ana: null }; // { text, part (0–1 oder null), go, busy }
let jobLock = null, anaSeq = 0;
function setJob(kind, job) { jobs[kind] = job; drawJob(); keepAwake(); }
function drawJob() {
  const el = $('job'), j = jobs.import ?? jobs.ana, pct = j?.part != null ? Math.floor(100 * j.part) : null;
  document.title = j?.busy && pct != null ? `${pct} % · ${APP_TITLE}` : APP_TITLE; // auch in der Tab-Übersicht von Chrome zu sehen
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
  const kind = { rec: 'Messung', event: 'Belastung', act: 'Aktivität', week: 'Wochenfragebogen', summary: 'Eintrag' }, n = merges.reduce((a, m) => a + m.changes.length, 0);
  const when = (m) => new Date(m.datetime).toLocaleString('de-DE', m.kind === 'day' || m.kind === 'week' ? { dateStyle: 'short' } : { dateStyle: 'short', timeStyle: 'short' });
  return `<details class="merge"${n <= 15 ? ' open' : ''}><summary>${n} ${n === 1 ? 'Angabe ist' : 'Angaben sind'} im Backup anders (bisher → neu)</summary>
    <ul class="small">${merges.map((m) => `<li><b>${when(m)}${kind[m.kind] ? ` · ${kind[m.kind]}` : ''}</b>${m.changes.map((c) => `<br>${esc(c.label)}: ${esc(c.from)} → ${esc(c.to)}`).join('')}</li>`).join('')}</ul></details>
    <label class="check"><input id="import-overwrite" type="checkbox" checked> <span>Vorhandene Angaben mit denen aus dem Backup überschreiben. Ohne Häkchen wird nur ergänzt, was bisher leer ist.</span></label>`;
}

/** Was ein Import an Einstellungen ergänzt, in Worten */
function fillText(fill) {
  const n = (k, one, many) => { const x = (fill[k]?.length || 0) - (S[k]?.length || 0); return x > 0 ? [`${x} ${x === 1 ? one : many}`] : []; };
  const parts = [...n('customSymptoms', 'eigenes Symptom', 'eigene Symptome'), ...n('customActivities', 'eigene Aktivität', 'eigene Aktivitäten')], rest = Object.keys(fill).filter((k) => !['customSymptoms', 'customActivities'].includes(k)).length;
  return `${[...parts, ...(rest ? [`${rest} weitere ${rest === 1 ? 'Angabe' : 'Angaben'}`] : [])].join(', ')} ${parts.length + (rest ? 1 : 0) === 1 && (rest === 1 || parts[0]?.startsWith('1 ')) ? 'kommt' : 'kommen'} dazu`;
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
  const gDays = new Set(pv.garmin.flatMap((g) => g.days.map((d) => d.date))).size;
  const sDays = new Set(pv.screen.flatMap((s) => s.days.map((d) => d.date))).size;
  const pDays = new Set(pv.computer.flat().map((d) => d.date)).size;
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
    <tr><td>Zeitraum</td><td colspan=2>${range}</td></tr>
    ${gDays ? `<tr><td>Garmin-Daten</td><td class=n>${gDays}</td><td>Tage${window.ekgNative ? '' : ', hier nur aufbewahrt'}</td></tr>` : ''}
    ${sDays ? `<tr><td>Bildschirmzeit</td><td class=n>${sDays}</td><td>Tage${window.ekgNative ? '' : ', hier nur aufbewahrt'}</td></tr>` : ''}
    ${pDays ? `<tr><td>Computerzeit</td><td class=n>${pDays}</td><td>Tage</td></tr>` : ''}</table>
    ${pv.errors.length ? `<p class="warn">Probleme (diese Teile werden nicht übernommen):</p><ul class="small">${pv.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}
    ${mergeBox(pv.merges)}
    ${!firstStart && Object.keys(pv.fill).length ? `<p class="small">Einstellungen der App: ${fillText(pv.fill)}. Was hier schon eingestellt ist, bleibt.</p>` : ''}
    ${pv.gone.length ? `<label class="check"><input id="import-back" type="checkbox"> <span>${pv.gone.length === 1 ? 'Ein Eintrag wurde' : `${pv.gone.length} Einträge wurden`} hier endgültig gelöscht und ${pv.gone.length === 1 ? 'bleibt' : 'bleiben'} weg. Mit Häkchen zurückholen.</span></label>` : ''}
    <p class="small muted">${pv.merges.length ? 'Alles andere bleibt, wie es ist.' : 'Vorhandenes bleibt, wie es ist.'} Nach dem Import werden alle neuen Aufnahmen ausgewertet.</p>
    <div class="btns"><button id="import-go"${pv.newRecordings.length + pv.newEntries.length + pv.merges.length + pv.garmin.length + pv.screen.length + pv.computer.length + pv.gone.length + Object.keys(pv.fill).length ? '' : ' disabled'}>${pv.garmin.length || pv.screen.length || pv.computer.length ? 'Alles importieren' : 'Aufnahmen und Einträge importieren'}</button><button id="import-cancel" class="secondary">Abbrechen</button></div>
    ${replaceBox}
    <div id="import-prefs"></div>`;
  // auf einer anderen Seite: Anzeige führt zurück zur Vorschau
  setJob('import', { text: 'Backup geprüft – weiter', part: 1, go: 'import', busy: false });
  $('import-cancel').onclick = () => { step(null); go(firstStart ? 'welcome' : 'more'); };
  // Einstellungen getrennt bestätigen: Unterschiede alt → neu
  const drawPrefs = async () => {
    if (!pv.prefs || !$('import-prefs')) return;
    const cur = await prefs.load(), next = prefs.mergeSettings(cur, pv.prefs), d = prefs.diffSettings(cur, next);
    if (!current()) return;
    const sv = (v) => (v == null ? 'leer' : typeof v === 'boolean' ? (v ? 'an' : 'aus') : esc(String(v)));
    if (!$('import-prefs')) return;
    $('import-prefs').innerHTML = `<h3>Persönliche Einstellungen</h3>${firstStart ? '<p class="small">Pulsgrenze, Alter und die übrigen persönlichen Einstellungen werden mit eingespielt.</p>' : d.length
      ? `<table><tr><th>Einstellung</th><th>bisher</th><th>neu</th></tr>${d.map((x) => `<tr><td>${esc(x.label)}</td><td>${sv(x.from)}</td><td>${sv(x.to)}</td></tr>`).join('')}</table>
        <div class="btns"><button id="import-prefs-go" class="secondary">Einstellungen übernehmen</button></div>`
      : '<p class="small muted">Gleich wie die aktuellen Einstellungen.</p>'}`;
    if ($('import-prefs-go')) $('import-prefs-go').onclick = async () => {
      P = await prefs.save(next); applyPrefs(); scheduleBackup();
      $('import-prefs').innerHTML = '<p class="small">Einstellungen übernommen.</p>';
    };
  };
  await drawPrefs();
  $('import-go').onclick = async () => {
    const overwrite = $('import-overwrite')?.checked ?? true, bringBack = !!$('import-back')?.checked;
    for (const b of body.querySelectorAll('button')) b.disabled = true;
    step('Wird eingespielt');
    let res;
    try { res = await importer.apply(pv, { applySettings: firstStart, overwrite, bringBack }); } catch (e) { return failed('Nicht eingespielt, es wurde nichts verändert.', e); }
    await finish(res, !firstStart);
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
  /** again: persönliche Einstellungen noch einmal anbieten, falls sie sich unterscheiden */
  async function finish(res, again = false) {
    await loadSettings(); scheduleBackup();
    if (window.ekgNative) syncWarn().catch((e) => console.warn(e));
    const ask = again && pv.prefs && prefs.diffSettings(P, prefs.mergeSettings(P, pv.prefs)).length ? '<div id="import-prefs"></div>' : '';
    const done = `<p>${res.recordings} Aufnahmen und ${res.entries} Einträge übernommen${res.merged ? `, ${res.merged} schon vorhandene abgeglichen` : ''}.${res.garminError ? ` <span class="warn">Garmin-Daten nicht übernommen: ${esc(res.garminError)}</span>` : ''}${res.screenError ? ` <span class="warn">Bildschirmzeit nicht übernommen: ${esc(res.screenError)}</span>` : ''}${res.computerError ? ` <span class="warn">Computerzeit nicht übernommen: ${esc(res.computerError)}</span>` : ''}`;
    if (current()) {
      step(null);
      body.innerHTML = `${done} Auswertung läuft …</p><p class="small muted">Du kannst die App währenddessen weiter benutzen; der Fortschritt bleibt unten rechts zu sehen. Wird die App geschlossen, geht es beim nächsten Öffnen von selbst weiter.</p>${ask}`;
      if (ask) await drawPrefs();
      prog.hidden = false; prog.value = 0;
    }
    await analyseMissing((d, n) => { if (current()) prog.value = n ? d / n : 1; }, 'import');
    if (!current()) return;
    prog.hidden = true;
    body.innerHTML = `${done} Auswertung fertig.</p><div class="btns"><button data-go="history">Zum Verlauf</button><button data-go="home" class="secondary">Zur Startseite</button></div>${$('import-prefs') ? ask : ''}`;
    if (ask) await drawPrefs();
  }
}
$('welcome-file').onchange = (e) => startImport(e.target.files, { firstStart: true });
$('import-file').onchange = (e) => startImport(e.target.files);
$('welcome-empty').onclick = async () => { await store.setSetting('welcomed', true); go('home'); };

// ---------- Mehr
/** Hinweis auf der zugeklappten Karte, wenn darin etwas zu tun ist; leer = nichts zu tun */
const todo = (id, text) => { const el = $('todo-' + id); el.textContent = text || ''; el.hidden = !text; };
async function renderMore() {
  drawGarmin().catch(showError);
  drawScreen().catch(showError);
  drawCalls().catch(showError);
  drawComputer().catch(showError);
  showTheme();
  $('set-settle').value = S.settle; $('set-blind').checked = !!S.blind; $('set-autobackup').checked = !!S.autoBackup;
  const ds = await backup.dirState();
  $('backup-dir').hidden = !('showDirectoryPicker' in window);
  $('backup-dir').textContent = ds === 'none' ? 'Backup-Ordner wählen' : 'Anderen Ordner wählen';
  $('backup-dir').className = ds === 'none' ? '' : 'secondary';
  $('backup-now').hidden = ds === 'none';
  $('chat-n').value = String(S.chatN);
  if (!['ki-about', 'ki-since'].includes(document.activeElement?.id)) { const k = await store.getSetting('kiAbout'); $('ki-about').value = k?.text || ''; $('ki-since').value = k?.since || ''; }
  if (!$('doc-export').contains(document.activeElement)) { const k = await store.getSetting('doctor'); $('doc-symptoms').value = k?.symptoms || ''; $('doc-questions').value = k?.questions || ''; $('doc-since').value = (await store.getSetting('kiAbout'))?.since || ''; }
  $('ver-app').textContent = APP_VERSION; swCacheName().then((n) => { $('ver-cache').textContent = n || 'ohne Service Worker'; });
  $('app-version').textContent = APP_VERSION; $('analysis-version').textContent = ANALYSIS_VERSION;
  const auto = await store.getSetting('lastAutoBackup');
  $('backup-status').textContent = (ds === 'none' ? 'Noch kein Backup-Ordner gewählt. ' : `Backup-Ordner: ${(await store.getSetting('backupDir'))?.name || 'gewählt'}${ds === 'granted' ? '' : ' (Erlaubnis nötig: „Jetzt sichern“)'}. `) +
    (auto?.at ? `Zuletzt gesichert: ${new Date(auto.at).toLocaleString('de-DE')}${auto.size ? `, ${(auto.size / 1048576).toFixed(1)} MB` : ''}.` : 'Noch nicht gesichert.');
  const plan = await backup.backupState();
  if (ds !== 'none' && S.autoBackup && auto?.at && plan.calm) $('backup-status').textContent += ` ${nextBackupText(plan)}`;
  const tryInfo = await store.getSetting('lastAutoBackupTry');
  if (tryInfo && !tryInfo.ok && (!auto?.at || tryInfo.at > auto.at)) $('backup-status').textContent += ` Letzter Versuch ${new Date(tryInfo.at).toLocaleString('de-DE')} ohne Erfolg: ${tryInfo.text}`;
  todo('backup', ds === 'prompt' && S.autoBackup ? 'Erlaubnis nötig' : ds !== 'none' && tryInfo && !tryInfo.ok && (!auto?.at || tryInfo.at > auto.at) ? 'Nicht gesichert' : ds === 'none' && S.autoBackup && !$('backup-dir').hidden ? 'Ordner fehlt' : '');
  let st = '';
  try {
    const { native, home, supported, problem, persisted, estimate: est } = await store.storageState();
    const why = { zusage: 'Chrome hat ihn noch nicht zugesagt. App auf dem Startbildschirm installieren und ein paar Mal benutzen, dann klappt es von selbst.',
      fenster: 'Die App ist noch in einem anderen Fenster oder Tab offen. Dort schließen und neu öffnen.', voll: 'Der Platz auf dem Handy reicht nicht für den Umzug.' }[problem] || 'Der Umzug hat nicht geklappt.';
    st = native ? 'Die Daten liegen im eigenen, verschlüsselten Speicher der App. Gegen ein verlorenes Handy oder das Deinstallieren hilft nur ein Backup.'
      : home === 'bucket' ? 'Geschützter Speicher: an. Chrome lässt die Daten auch bei vollem Handy stehen. Gegen ein verlorenes Handy oder gelöschte Website-Daten hilft nur ein Backup.'
      : supported ? `Geschützter Speicher: noch nicht. ${why} Deine Daten sind unverändert da, wo sie waren.`
      : `Geschützter Speicher: in diesem Browser nicht möglich (Chrome ab Version 122). Dauerhafte Speicherung: ${persisted ? 'gewährt' : 'nicht gewährt (der Browser darf bei Platzmangel löschen; App installieren hilft)'}.`;
    $('move-retry').hidden = native || home === 'bucket' || !supported;
    todo('storage', !$('move-retry').hidden && problem && problem !== 'zusage' ? 'Bitte ansehen' : ''); // auf die Zusage von Chrome kann man nur warten
    if (est) st += ` Belegt: ${(est.usage / 1048576).toFixed(1)} MB von etwa ${(est.quota / 1073741824).toFixed(1)} GB.`;
  } catch { /* egal */ }
  const metas = await store.allMeta(), entries = await store.allEntries();
  st += ` ${metas.filter((m) => !m.deleted_at).length} Aufnahmen, ${entries.filter((e) => !e.deleted_at).length} Einträge ohne Rohdaten.`;
  $('storage-info').textContent = st;
}
$('set-settle').onchange = async () => { S.settle = Math.max(0, Math.min(120, Math.round(+$('set-settle').value || 0))); $('set-settle').value = S.settle; await store.setSetting('settle', S.settle); };
const showTheme = () => { for (const b of $('theme').children) b.setAttribute('aria-checked', String(b.dataset.themeVal === window.ekgTheme.get())); };
$('theme').onclick = (e) => { const b = e.target.closest('[data-theme-val]'); if (b) { window.ekgTheme.set(b.dataset.themeVal); showTheme(); } };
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
$('buzz-test').onclick = () => {
  const ok = buzz(BUZZ.pulse);
  $('buzz-info').textContent = `${ok ? 'Zweimal lang gespürt? Dann funktioniert es.' : 'Dieser Browser lässt keine Vibration zu.'}${ok ? ' Wenn nicht: Lautlos-Modus und Energiesparmodus ausschalten und in den Handy-Einstellungen die Vibration einschalten. In diesen Fällen unterdrückt das Handy sie, die App kann das nicht umgehen.' : ''}${hrLimit() ? '' : ' Es ist keine Pulsgrenze eingetragen, deshalb gibt es unterwegs keinen Puls-Hinweis.'}`;
};
$('hrlimit-rules').onclick = async (e) => { const b = e.target.closest('[data-hr]'); if (b) { P = await prefs.setField('walk.hr_limit_bpm', b.dataset.hr); renderSettings(); } };

// ---------- Persönliche Einstellungen (settings.json)
const GROUPS = { person: 'Person', walk: 'Aktivität und Gehen', breathing: 'Atemübung', rest_reference: 'Startwert für den Vergleich (Ruhe)', night_hrv_reference: 'Nacht-HRV', overview: 'Überblick', compare: 'Vergleich mit deinem Start', display: 'Live-Anzeigen' };
const showVal = (f, v) => (v == null ? 'leer' : f.type === 'bool' ? (v ? 'an' : 'aus') : String(v).replace('.', ','));
async function renderSettings() {
  P = await prefs.load();
  let h = '', grp = '';
  for (const f of prefs.FIELDS) {
    if (f.retired) continue;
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
// ---------- Garmin (nur in der Android-App)
/** Baseline und Korridor aus normalen Tagen für die Werte der Uhr, benannt wie in den Garmin-Daten */
function watchBase(rows, watch) {
  const days = withWatch(overviewDays(rows, today()), watch), b = (k) => compareStates(days, k).base;
  return { hrv: b('night'), sleep_hr: b('sleep_hr'), rhr: b('rhr'), bb_max: b('bb_max'), stress: b('stress'), resp: b('resp'), sleep_h: b('sleep_h'), sleep_score: b('sleep_score') };
}
/** Streifen mit Tachos zum gezeigten Tag; Bildschirmzeit nur für heute, und nur heute führt ein Tipp zur Unterseite */
let filled = null;
/** Einmal je Start: fehlenden Ruhe- und Nachtpuls aus schon geladenen Tagesverläufen ergänzen */
const fillPulse = () => (filled ??= garmin.fillPulse().catch((e) => console.warn(e)));
async function drawNight(rows) {
  let html = '';
  if (window.ekgNative) {
    await fillPulse();
    const day = dc?.day ?? today(), now = day === today(), [watch, on] = await Promise.all([garmin.allDays(), store.getSetting('screenTime', false)]), d = watch.find((x) => x.date === day);
    rows ||= (await loadRows()).rows;
    const base = watchBase(rows, watch), diary = overviewDays(rows, today()), am = compareStates(diary, 'rmssd').base, night = nightGauges(d, base, now, morningGauge(diary, day, am, now));
    const open = hasNight(d) ? [base.sleep_hr, base.hrv] : [am]; // solange keiner davon einen Bereich hat, steht darunter, wie viele Tage noch fehlen
    html = stripHtml(night, on ? screenGauges(await screentime.load(), diary, day) : '', { short: night && open.every((b) => b?.lo == null) ? Math.max(...open.map((b) => b?.n ?? 0)) : null });
  }
  $('garmin-night').hidden = !html; $('garmin-night').innerHTML = html;
}
// Unterseite zu einem Wert: Zeitraum gilt für alle, bis die App neu startet
let valueRange = '30', valueKey = null;
async function renderValue(key) {
  valueKey = key;
  const [watch, screen, { rows }] = await Promise.all([garmin.allDays(), screentime.load(), loadRows()]);
  $('value-title').textContent = VALUES[key].title;
  $('value').innerHTML = valueHtml(key, { diary: overviewDays(rows, today()), watch, screen, range: valueRange, width: cardW(), today: today() });
}
$('value').addEventListener('click', async (e) => {
  const r = e.target.closest('[data-vrange]')?.dataset.vrange; if (r === undefined) return;
  try { valueRange = r; await renderValue(valueKey); $('value').querySelector(`[data-vrange="${r}"]`)?.focus({ preventScroll: true }); } catch (x) { showError(x); }
});
// ---------- Startseite „Tag“: Pulskurve (nur in der Android-App) und was Kraft gekostet hat
let dc = null, dcDay = null; // dc: Daten des gezeigten Tages und offenes Formular; dcDay: gewählter Tag, null = heute
/** Geistige Anstrengung aus den Einträgen für die Gesamtbelastung, heute bis jetzt */
const mindNow = (entries) => mindBook({ entries: actsOf(entries), today: today(), now: daycurve.minuteOf(Date.now()) });
const curveBody = (n) => ['p', 'b'].includes(actCat(n) ?? CURVE_ACTS[n]);
let curveSeq = 0;
/** Minute von jetzt, wenn der Tag heute ist: So weit wächst die Kurve mit (viewSpan) */
const nowMin = (day) => (day === today() ? daycurve.minuteOf(Date.now()) : null);
/** → false, wenn inzwischen ein anderer Tag geladen wird */
async function loadCurve(rows, entries) {
  const my = ++curveSeq;
  const day = dcDay && dcDay <= today() ? dcDay : today(), same = dc?.day === day;
  const [raw, watch] = await Promise.all([garmin.pulseDays(...daycurve.loadSpan(day)), garmin.allDays()]);
  const days = new Map([...raw].map(([k, v]) => [k, daycurve.slotsOf(v, k)])), bad = offDays(rows), normal = (k) => k !== today() && !bad.has(k);
  const own = days.get(day) || daycurve.slotsOf([], day), byDay = new Map(watch.map((w) => [w.date, w])), at = (k) => byDay.get(k), awakeAt = (k) => daycurve.awakeOf(k, at(k), at(addDays(k, 1)));
  const awake = awakeAt(day), ref = daycurve.usualOf(days, day, (k) => !normal(k), awakeAt), usual = ref.n < daycurve.REF_MIN ? daycurve.ownUsual(own.v, awake, ref.n) : ref, all = actsOf(entries), acts = all.filter((e) => dateKey(new Date(e.datetime)) === day), sections = daycurve.sections(own.v, usual, awake);
  const gone = [...lst(S.diaryHidden, 'act'), ...lst(S.diaryRemoved, 'act')], base = [...new Set([...DIARY_ACTIVITIES, ...S.customActivities, ...Object.keys(CURVE_ACTS)])].filter((n) => !gone.includes(n) && actCat(n) !== 'n');
  const book = mindNow(all);
  const next = { day, today: today(), now: nowMin(day), raw: raw.get(day), v: own.v, last: own.last, usual, awake, acts, sections, asks: daycurve.openSections(sections, acts), names: daycurve.rankNames(base, all.filter((e) => e.act_strength), rows.filter((r) => r.kind === 'day')), body: curveBody, days: raw.size,
    watch: (at(day)?.activities || []).filter((a) => /^\d\d:\d\d/.test(a.time)).map((a) => ({ from: Number(a.time.slice(0, 2)) * 60 + Number(a.time.slice(3)), min: (a.duration_s || 0) / 60, type: a.type })),
    phone: await phoneStrip(day),
    load: dayLoad(new Map([...days].map(([k, s]) => [k, { ...s, awake: awakeAt(k) }])), day, { normal, end: day === today() && own.last !== null ? Math.floor(daycurve.minuteOf(own.last) / daycurve.SLOT) + 1 : undefined, book }),
    mind: book.of(day),
    measure: (from, min) => daycurve.measure(own.v, usual, from, min), canSync: !!window.ekgNative && !!(await garmin.status()).key, };
  if (my !== curveSeq) return false;
  dc = { ...next, form: same ? dc.form : null };
  if (dc.form?.ask !== undefined && !dc.asks.some((s) => s.from === dc.form.ask)) dc.form = null;
  return true;
}
/** Handyzeit eines Tages für den Streifen unter der Kurve, in Minuten; null, wenn die Bildschirmzeit aus ist oder fehlt */
async function phoneStrip(day) {
  if (!window.ekgNative || !(await store.getSetting('screenTime', false))) return null;
  const s = await screentime.load(), d = s.days.find((x) => x.date === day); if (!d) return null;
  return { on: phonepulse.splitDay(d, (p) => screentime.isSkipped(p, s.skip)).on.map(([a, b]) => [a / 60, b / 60]) }; // nur, was mitzählt
}
/** Je Tag der Puls am Handy und ohne. Ausgenommen werden körperliche Aktivitäten, Telefonate und Aufgezeichnetes, nicht Aufregung oder Kopfarbeit: Die kann gerade vom Handy kommen */
async function phoneDays(screen, entries) {
  const list = screen.days; if (!list.length) return [];
  const watch = new Map((await garmin.allDays()).map((w) => [w.date, w])), pulse = await garmin.pulseDays(list[0].date, list.at(-1).date), out = (p) => screentime.isSkipped(p, screen.skip);
  const acts = actsOf(entries).filter((e) => e.act_name && (curveBody(e.act_name) || e.act_name === calls.CALL_NAME || recacts.isRecAct(e))).map((e) => [Date.parse(e.datetime), Date.parse(e.datetime) + e.act_min * 60000]);
  return list.map((d) => {
    const w = watch.get(d.date), t0 = daycurve.timeAt(d.date, 0), ms = (l) => l.map(([a, b]) => [t0 + a * 1000, t0 + b * 1000]), { on, calm } = phonepulse.splitDay(d, out), awake = daycurve.awakeOf(d.date, w, watch.get(addDays(d.date, 1)));
    const own = (w?.activities || []).filter((a) => /^\d\d:\d\d/.test(a.time) && a.duration_s > 0 && recacts.watchName(a.type)).map((a) => { const t = daycurve.timeAt(d.date, Number(a.time.slice(0, 2)) * 60 + Number(a.time.slice(3, 5))); return [t, t + a.duration_s * 1000]; });
    const r = phonepulse.dayDiff({ pulse: pulse.get(d.date) || [], on: ms(on), calm: ms(calm), acts: [...acts, ...own], from: daycurve.timeAt(d.date, awake.from), to: Math.min(d.at, daycurve.timeAt(d.date, awake.to)) });
    return r && { date: d.date, ...r };
  }).filter(Boolean);
}
function drawCurve() {
  dc.width = cardW(); $('home-today').hidden = dc.day !== dc.today;
  dc.crash = htData?.days.find((d) => d.date === dc.day)?.crash === 1;
  $('day-head').innerHTML = headHtml(dc); $('day').innerHTML = curveHtml(dc, { width: dc.width, busy: dc.busy, canSync: dc.canSync, native: !!window.ekgNative });
  if (!dc.form && $('dc-form')) drawSheet(); // der gefragte Abschnitt ist inzwischen beantwortet
}
// Eintragen von unten: Zurück am Handy schließt es, dafür ein eigener Schritt im Verlauf des Browsers
let sheetStep = false, skipPop = false;
function drawSheet() {
  const top = $('dc-form')?.scrollTop ?? 0, was = !!$('dc-form');
  $('day-sheet').innerHTML = sheetHtml(dc, dc.form); $('day-sheet').classList.toggle('in', !!dc.form && !was);
  if (dc.form && !sheetStep) { history.pushState(null, '', location.hash || '#home'); sheetStep = true; }
  if (!dc.form && sheetStep) { sheetStep = false; skipPop = true; history.back(); }
  if (!dc.form) return;
  $('dc-form').scrollTop = top; if (!was) $('dc-title').focus({ preventScroll: true });
}
/** Eigene Messungen und Aktivitäten der Uhr in die Tageskurve übernehmen, unbewertete ohne Quelle entfernen → Daten mit den neuen Einträgen */
async function syncRecActs(d) {
  const walk = new Map(d.analyses.map((a) => [a.id, a.row?.gehen_dauer_s])), { add, drop } = recacts.planRecActs({ metas: d.metas, days: await garmin.allDays(), entries: d.entries, gone: await store.getSetting('recActsGone', []), walkS: (id) => walk.get(id), body: curveBody });
  if (!add.length && !drop.length) return d;
  for (const e of add) await store.putEntry(e);
  for (const id of drop) await store.deleteEntryForever(id);
  scheduleBackup();
  return loadRows();
}
/** Startseite zum gewählten Tag neu aufbauen; ein offenes Formular bleibt, wie es ist */
async function renderDay() { const { rows, entries } = await syncRecActs(await loadRows()); htData = { days: await scoredDays(overviewDays(rows, today()), rows, entries), rows }; drawHomeTrend(); if (!(await loadCurve(rows, entries))) return; drawCurve(); await drawPlans(entries); await drawNight(rows); }
/** Neuer Name kommt in die Auswahl des Tagebuchs */
async function keepName(name) {
  if (!name || DIARY_ACTIVITIES.includes(name) || S.customActivities.includes(name)) return;
  if (actCat(name) == null && CURVE_ACTS[name]) { S.actCat = { ...S.actCat, [name]: CURVE_ACTS[name] }; setActCats(S.actCat); await store.setSetting('actCat', S.actCat); }
  S.customActivities = [...S.customActivities, name]; await store.setSetting('customActivities', S.customActivities);
}
/** Vorgemerktes speichern (e) oder löschen (null) */
async function putPlan(id, e) {
  dc.form = null;
  if (e) { await store.putEntry(e); await keepName(e.act_name); } else await store.deleteEntryForever(id, { gone: true });
  scheduleBackup(); drawSheet(); await renderDay();
}
/** Aus Vorgemerktem den Eintrag machen: Tag, Name und Uhrzeit stehen schon da */
async function planToAct(p) {
  const day = planDay(p); dc.form = null;
  if (day !== dc.day) { dcDay = day === today() ? null : day; await renderDay(); }
  if (dc.day === day) { dc.form = { start: startOf(p, Date.now()), min: 60, name: p.act_name, planId: p.entry_id }; drawSheet(); }
}
/** Aktivität speichern (e) oder löschen (null) und die Stufe im Tagebuch nachführen. planId: war vorgemerkt */
async function putAct(id, e, planId = null) {
  dc.form = null; // sofort, damit ein zweiter Tipp nicht doppelt speichert
  const day = dc.day, before = dc.acts, after = [...before.filter((x) => x.entry_id !== id), ...(e ? [e] : [])], prev = await dayEntry(day);
  if (!e && calls.isCall({ entry_id: id })) await store.setSetting('callsGone', [...await store.getSetting('callsGone', []), id]); // sonst käme es beim nächsten Abruf wieder
  if (!e && recacts.isRecAct({ entry_id: id })) await store.setSetting('recActsGone', [...await store.getSetting('recActsGone', []), id]);
  if (e) await store.putEntry(e); else await store.deleteEntryForever(id, { gone: true });
  if (planId) await store.deleteEntryForever(planId, { gone: true }); // aus dem Vorgemerkten ist der Eintrag geworden
  await keepName(e?.act_name);
  const old = prev?.activities || null, now = levelsString(daycurve.diaryLevels(parseLevels(old), before, after));
  if (now !== levelsString(parseLevels(old))) await putDay(day, prev, { activities: now });
  scheduleBackup();
  drawSheet(); await renderDay();
}
const newAct = (from, min, name, strength, id) => ({ ...(dc.acts.find((x) => x.entry_id === id) || {}), entry_id: id || 'act-' + crypto.randomUUID(), kind: 'act', source: 'EKG-Logger (Tageskurve)', quality: 'eigene Angabe', datetime: new Date(daycurve.timeAt(dc.day, from)).toISOString(), act_name: name, act_min: min, act_strength: strength });
/** Eingetippte Zeiten übernehmen, bevor neu gezeichnet wird */
const keepTimes = () => { if (dc.form?.plan && $('plan-day')) { dc.form.day = $('plan-day').value; dc.form.time = $('plan-time').value; } else if (dc.form && $('dc-start')) { dc.form.start = $('dc-start').value; dc.form.min = $('dc-min').value; } };
async function saveForm() {
  if (dc.form.plan) {
    const p = dc.form, err = planError(p, today());
    if (err) { $('dc-err').textContent = err; $('dc-err').hidden = false; return; }
    return putPlan(p.id, planEntry(p.id, p.day, p.time, p.name));
  }
  const f = dc.form, [h, m] = f.start.split(':').map(Number), from = h * 60 + m, min = Math.round(Number(f.min));
  const err = !f.name ? 'Bitte eine Aktivität wählen.' : !Number.isFinite(from) ? 'Bitte den Beginn angeben.' : daycurve.timeAt(dc.day, from) > Date.now() ? 'Der Beginn liegt in der Zukunft.' : !(min >= 5 && min <= 1440) ? 'Bitte die Dauer in Minuten angeben (5–1440).' : !f.strength ? 'Bitte wählen, wie anstrengend es war.' : '';
  if (err) { $('dc-err').textContent = err; $('dc-err').hidden = false; return; }
  await putAct(f.id, newAct(from, min, f.name, f.strength, f.id), f.planId);
}
async function curveClick(e) {
  const t = e.target, on = (a) => t.closest(`[data-dc-${a}]`), act = t.closest('[data-dc]')?.dataset.dc, f = dc.form, redraw = (sel) => { drawSheet(); if (sel) document.querySelector(`[data-view="home"] ${sel}`)?.focus({ preventScroll: true }); };
  const add = (min, len = 30) => { dc.form = { start: daycurve.clock(min), min: len }; redraw(); };
  /** Frage zu einem Abschnitt: Name und Stufe genügen */
  const answer = async () => { const s = dc.asks.find((x) => x.from === f.ask); if (s && f.name && f.strength) { await putAct(null, newAct(s.from, s.to - s.from, f.name, f.strength)); return true; } return false; };
  keepTimes();
  if (!f && (on('name') || on('planday') || on('str') || on('min') || ['all', 'new', 'unknown', 'save', 'del', 'full'].includes(act))) return;
  if (on('name')) { const n = on('name').dataset.dcName; f.name = n; if (!(f.ask !== undefined && await answer())) redraw(`[data-dc-name="${CSS.escape(n)}"]`); }
  else if (on('str')) { f.strength = Number(on('str').dataset.dcStr); if (f.quick) await saveForm(); else if (!(f.ask !== undefined && await answer())) redraw(`[data-dc-str="${f.strength}"]`); }
  else if (on('min')) { f.min = Number(on('min').dataset.dcMin); redraw(`[data-dc-min="${f.min}"]`); }
  else if (on('planday')) { f.day = on('planday').dataset.dcPlanday; redraw(`[data-dc-planday="${f.day}"]`); }
  else if (on('plan')) {
    const p = plansOf(await store.allEntries()).find((x) => x.entry_id === on('plan').dataset.dcPlan); if (!p) return;
    if (isOver(p, Date.now())) await planToAct(p); else { dc.form = { plan: true, id: p.entry_id, day: planDay(p), time: p.plan_time || '', name: p.act_name }; redraw(); }
  }
  else if (act === 'plan') { dc.form = { plan: true, day: addDays(today(), 1), time: '' }; redraw(); }
  else if (act === 'plan-done') { const p = f && plansOf(await store.allEntries()).find((x) => x.entry_id === f.id); if (p) await planToAct(p); }
  else if (act === 'after-hide') { await store.setSetting('afterHide', heavyDay(htData.days, eventsOf(await store.allEntries()), today())); await drawPlans(await store.allEntries()); }
  else if (on('ask')) { const a = Number(on('ask').dataset.dcAsk); dc.form = { ask: a }; redraw(); }
  else if (on('edit')) { const x = dc.acts.find((y) => y.entry_id === on('edit').dataset.dcEdit); const nameless = recacts.isNameless(x); dc.form = { id: x.entry_id, start: daycurve.clock(daycurve.actFrom(x)), min: x.act_min, name: nameless ? null : x.act_name, strength: x.act_strength, nameless, quick: !nameless && (calls.isOpen(x) || recacts.isOpen(x)) }; redraw(); }
  else if (act === 'full') { f.quick = false; redraw('#dc-title'); }
  else if (act === 'prev' || act === 'next') { const to = addDays(dcDay ?? dc.day, act === 'prev' ? -1 : 1); if (to > today()) return; dcDay = to; await renderDay(); $('day-head').querySelector(`[data-dc="${act}"]`)?.focus({ preventScroll: true }); }
  else if (act === 'all') { f.all = true; redraw('#dc-new'); }
  else if (act === 'new') {
    const n = $('dc-new').value.trim(), c = $('dc-new-cat').value; if (!n) return;
    if (!dc.names.includes(n)) { if (!c) { banner('Bitte die Art der Anstrengung wählen (kognitiv, körperlich oder beides).'); $('dc-new-cat').focus(); return; } S.actCat = { ...S.actCat, [n]: c }; setActCats(S.actCat); await store.setSetting('actCat', S.actCat); dc.names.push(n); }
    banner(''); f.name = n; f.all = false; if (!(f.ask !== undefined && await answer())) redraw(`[data-dc-name="${CSS.escape(n)}"]`);
  } else if (act === 'unknown') { const s = dc.asks.find((x) => x.from === f.ask); await putAct(null, newAct(s.from, s.to - s.from, null, null)); }
  else if (act === 'add') add(Math.max(0, Math.floor((dc.day === today() ? daycurve.minuteOf(Date.now()) : 780) / 60) * 60 - 60));
  else if (act === 'cancel') { dc.form = null; redraw('[data-dc="add"]'); }
  else if (act === 'save') await saveForm();
  else if (act === 'del' && f.plan) { if (confirm('Vorgemerktes löschen?')) await putPlan(f.id, null); }
  else if (act === 'del') { if (confirm('Diese Aktivität löschen?')) await putAct(f.id, null); }
  else if (act === 'sync') {
    dc.busy = true; drawCurve();
    if (garmin.isRunning()) await garmin.stop(); // der große Abruf dauert Minuten und macht später von selbst weiter
    const r = await garmin.sync(today(), () => {}, undefined, 'puls-tag');
    if (r.ok && !r.later) await garmin.sync(today(), () => {}, undefined, 'aktivitaeten'); // eben auf der Uhr Beendetes; klappt es nicht, holt es der große Abruf
    if (r.done) { filled = null; scheduleBackup(); }
    if (!r.ok || r.rejected.length || r.later) toast(r.text || (r.limit === 'app' ? 'Tageslimit der App erreicht, damit Garmin nicht sperrt. Ab Mitternacht geht es weiter.' : r.limit ? 'Garmin hat Abfragen für heute gesperrt. Morgen geht es weiter.' : 'Garmin gibt den Puls gerade nicht heraus.'));
    dc.busy = false; if (viewOpen('home')) await renderDay();
  } else if (t.closest('#dc-svg')) { // freie Stelle der Kurve: dort eintragen; markierter Abschnitt: dessen Frage öffnen
    const svg = $('dc-svg'), r = svg.getBoundingClientRect(), m = curveGeom(cardW(), Number(svg.dataset.from), Number(svg.dataset.to)).min((e.clientX - r.left) * (svg.viewBox.baseVal.width / r.width));
    if (m < 0 || m > 1440 || daycurve.timeAt(dc.day, m) > Date.now()) return;
    const s = dc.asks.find((x) => m >= x.from && m <= x.to);
    if (s) { dc.form = { ask: s.from }; redraw(); } else add(Math.min(1430, Math.floor(m / 10) * 10));
  }
}
for (const id of ['day-head', 'day', 'day-sheet', 'plan-card']) $(id).addEventListener('click', (e) => { if (dc) curveClick(e).catch(showError); });
$('day-sheet').addEventListener('keydown', (e) => { if (e.key === 'Escape' && dc?.form) { dc.form = null; drawSheet(); $('day').querySelector('[data-dc="add"]')?.focus({ preventScroll: true }); } });
$('day-curve').onclick = async () => { await flushDiary(); dcDay = diaryDate; await go('home'); };
// App über Mitternacht offen: „Heute“ soll heute sein
// Ebenso das Tagebuch: erst sichern, dann den neuen Tag zeigen. Abends kommt der Hinweis auf die Abendabfrage auch ohne Seitenwechsel
async function checkClock(back) {
  if (document.visibilityState !== 'visible' || rec) return;
  if (viewOpen('home')) { if (dc && !dc.form && dc.today !== today()) await route(); else if (dc && !dc.form) { if (dc.now !== null && nowMin(dc.day) - dc.now >= daycurve.SLOT) { dc.now = nowMin(dc.day); drawCurve(); } const d = await loadRows(); if (viewOpen('home')) { await drawPlans(d.entries); await drawAsks(d.metas, d.entries); await drawBackupHint(d.metas.length + d.entries.length > 0); } } }
  else if (viewOpen('diary') && diaryToday && diaryToday !== today() && !evEdit && (back || !$('diary').contains(document.activeElement))) { await flushDiary(); await renderDiary(diaryDate === diaryToday ? today() : diaryDate); }
}
document.addEventListener('visibilitychange', () => checkClock(true).catch(showError));
setInterval(() => checkClock(false).catch((e) => console.warn(e)), 60000);
async function drawGarmin() {
  if (!window.ekgNative) return;
  const [st, info, days] = await Promise.all([garmin.status(), garmin.info(), garmin.allDays()]);
  $('garmin-more').innerHTML = garminMoreHtml(st, info, days.length, garmin.isRunning());
  todo('garmin', st.key && info.last?.code === 'schluessel' ? 'Neuer Schlüssel nötig' : '');
}
/** Schritte, Stress und Nacht-HRV ins Tagebuch. Wird dort gerade getippt, bleibt der offene Tag bis zum nächsten Mal unberührt. */
async function garminToDiary() {
  const open = !document.querySelector('[data-view="diary"]').hidden, typing = open && $('diary').contains(document.activeElement);
  if (open && !typing) await flushDiary();
  const all = await store.allEntries(), trashed = new Set(all.filter((e) => e.kind === 'day' && e.deleted_at).map((e) => e.entry_id.replace(/^day-/, '')));
  const { write } = garmin.planDiary(await garmin.allDays(), await dayEntriesByDate(), trashed, today(), typing ? diaryDate : null);
  for (const w of write) await store.putEntry({ ...(w.entry || newDay(w.date)), ...w.set });
  if (!write.length) return;
  scheduleBackup();
  if (open && !typing && write.some((w) => w.date === diaryDate)) await renderDiary(diaryDate);
}
const viewOpen = (v) => !document.querySelector(`[data-view="${v}"]`).hidden;
async function syncGarmin() {
  const work = garmin.sync(today(), (i, n) => { const s = $('garmin-status'); if (s) s.textContent = `Lade von Garmin … ${Math.round((100 * i) / n)} %. Du kannst die App dabei weiter benutzen.`; });
  if (viewOpen('more')) await drawGarmin();
  const r = await work; filled = null;
  await garminToDiary();
  if (r.done) await scheduleBackup();
  if (viewOpen('more')) await drawGarmin();
  if (viewOpen('home')) { if (dc?.form) await drawNight(); else await renderDay(); } // Eingaben im offenen Formular nicht verlieren
  if (viewOpen('history') && S.histTab === 'garmin') await renderHistory();
  if (r.code === 'schluessel') banner('Garmin nimmt den Schlüssel nicht mehr an, vermutlich ist er abgelaufen. Unter „Mehr → Garmin“ einen neuen eingeben. Alle geladenen Daten bleiben.');
  return r;
}
/** Beim Öffnen, nie während einer Messung */
async function autoGarmin() {
  if (rec || practice || garmin.isRunning() || !(await garmin.status()).key || !garmin.due(await garmin.info())) return;
  await syncGarmin();
}
/** Der Puls des Tages kommt von selbst: was der Hintergrund geholt hat, sofort; danach frisch von Garmin, solange die App offen ist alle 15 min. back: gerade geöffnet */
let pulseTried = 0, pulseRest = 0; // letzter eigener Versuch; Ruhe nach gescheiterter Anmeldung, damit Garmin nicht sperrt
const showPulse = async () => { if (viewOpen('home') && dc && !dc.form && dc.day === today()) await renderDay(); };
async function autoPulse(back) {
  if (rec || practice || garmin.isRunning() || document.visibilityState !== 'visible') return;
  const now = Date.now(); if (now < pulseRest || (now - pulseTried >= 0 && now - pulseTried < (back ? 120000 : garmin.PULSE_MS))) return;
  if (!(await garmin.status()).key || !(await garmin.pulseDue(today())) || garmin.isRunning() || rec || practice) return;
  pulseTried = now;
  const r = await garmin.sync(today(), () => {}, undefined, 'puls-tag');
  if (r.code === 'pause') pulseRest = Date.now() + garmin.AUTO_MS;
  if (r.done) await showPulse();
}
async function openGarmin() {
  if (!garmin.isRunning() && await garmin.collect(today())) await showPulse();
  await autoGarmin(); await autoPulse(true); await garmin.arm(today());
}
if (window.ekgNative) {
  document.addEventListener('visibilitychange', () => (document.visibilityState === 'visible' ? openGarmin() : garmin.arm(today())).catch((e) => console.warn(e)));
  setInterval(() => autoPulse(false).catch((e) => console.warn(e)), 60000);
}
$('garmin-more').addEventListener('click', async (e) => {
  const act = e.target.closest('[data-garmin]')?.dataset.garmin; if (!act) return;
  try {
    if (act === 'key') { $('garmin-status').textContent = ''; await garmin.enterKey(); await garmin.clearError(); toast('Mit Garmin verbunden. Die Daten werden geladen.'); await syncGarmin(); }
    if (act === 'sync') { if (garmin.isRunning()) await garmin.stop(); else await syncGarmin(); }
    if (act === 'probe') {
      const out = $('garmin-probe'); out.textContent = 'Läuft …';
      try { out.textContent = await garmin.probe(today()); await navigator.clipboard.writeText(out.textContent); toast('Bericht in die Zwischenablage kopiert.'); } catch (x) { out.textContent = x.message; }
      return;
    }
    if (act === 'auto') { await garmin.setAuto((await garmin.info()).auto === false); await garmin.arm(today()); }
    if (act === 'unlimit') { if (!confirm('Gemerktes Limit vergessen? Die App fragt dann wieder bis zu 150-mal am Tag, bis Garmin sperrt.')) return; await garmin.forgetLimit(); }
    if (act === 'forget') { if (!confirm('Verbindung zu Garmin trennen? Der Schlüssel wird von diesem Handy gelöscht. Geladene Daten bleiben.\n\nWiderrufen kannst du ihn zusätzlich in Garmin Connect.')) return; await garmin.stop(); await garmin.forget(); }
    if (act === 'wipe') { if (!confirm('Alle geladenen Garmin-Daten von diesem Handy löschen? Was schon im Tagebuch steht, bleibt.')) return; await garmin.wipe(); }
    await drawGarmin();
  } catch (x) {
    if (x.name === 'AbortError') return;
    await drawGarmin(); $('garmin-status').textContent = x.message;
  }
});

// ---------- Updates der Android-App (Updater.java): suchen von selbst, installieren nur auf Tippen
let updateAsked = false, updateFailed = 0; // updateAsked: seit dem Start gesucht, erst dann weiß Android, was zu laden ist
async function findUpdate() {
  const u = await window.ekgNative.call('update.check');
  updateAsked = true;
  await store.setSetting('updateTried', Date.now()); // nur eine gelungene Suche zählt
  await store.setSetting('updateFound', u ? { version: u.version, notes: u.notes } : null);
  showUpdate(u); return u;
}
function showUpdate(u) {
  $('app-update').hidden = !u;
  if (u) { $('app-update-v').textContent = u.version; $('app-update-notes').textContent = u.notes.slice(0, 800); $('app-update-status').textContent = 'Deine Daten bleiben erhalten.'; }
}
const verNum = (v) => String(v).split('.').reduce((a, x) => a * 1000 + (parseInt(x, 10) || 0), 0);
/** Höchstens einmal am Tag, nie während einer Messung; ohne Netz still */
async function autoUpdate() {
  const found = await store.getSetting('updateFound'); // beim letzten Mal gefunden und noch nicht installiert: nicht bis morgen warten
  if (found && !updateAsked) { if (verNum(found.version) > verNum(APP_VERSION)) showUpdate(found); else await store.setSetting('updateFound', null); }
  const ago = Date.now() - ((await store.getSetting('updateTried')) || 0);
  if (rec || practice || (ago >= 0 && ago < 20 * 3600000) || Date.now() - updateFailed < 15 * 60000) return;
  await findUpdate().catch(() => { updateFailed = Date.now(); });
}
if (window.ekgNative) document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') autoUpdate().catch((e) => console.warn(e)); });
$('native-update').onclick = async () => {
  const st = $('update-status'); st.textContent = 'Suche …';
  try { const u = await findUpdate(); st.textContent = u ? '' : 'Du hast die neueste Version.'; if (u) await go('home'); } catch (e) { st.textContent = e.message; }
};
$('app-update-later').onclick = () => { $('app-update').hidden = true; };
$('app-update-go').onclick = async () => {
  const st = $('app-update-status'), b = $('app-update-go');
  if (rec || practice) { st.textContent = 'Bitte erst die Messung beenden.'; return; }
  b.disabled = true; st.textContent = 'Wird geladen und installiert. PAISPace schließt sich dabei, danach bitte wieder öffnen.';
  try { if (!updateAsked) await findUpdate(); await garmin.stop(); await window.ekgNative.call('update.install'); } catch (e) { st.textContent = e.name === 'AbortError' ? 'Nicht installiert.' : e.message; }
  b.disabled = false;
};

// ---------- Bildschirmzeit (nur in der Android-App, nur wenn eingeschaltet)
async function drawScreen() {
  if (!window.ekgNative) return;
  const [on, st, days, warn, min, may] = await Promise.all([store.getSetting('screenTime', false), screentime.status(), screentime.load(), store.getSetting('warn', false), store.getSetting('warnMin', screentime.WARN_MIN), screentime.warnAllowed()]);
  $('screen-more').innerHTML = screenMoreHtml(on, st, days.days, { on: warn, min, ...may });
  todo('screen', on && st.supported && (!st.granted || (warn && !may.over)) ? 'Freigabe fehlt' : '');
}
/** Warnung nach langer Handyzeit: Android den gewünschten Stand sagen. Auch beim Öffnen und Zurückkehren, falls Android sie beendet hat */
let warnQuiet = 0; // während des Handy-Vergleichs: bis wann sie schweigt (ms)
async function syncWarn() {
  if (!window.ekgNative) return;
  const [screen, warn, min, talks] = await Promise.all([store.getSetting('screenTime', false), store.getSetting('warn', false), store.getSetting('warnMin', screentime.WARN_MIN), store.getSetting('calls', false)]);
  await screentime.warnSet(screen && warn, min, warnQuiet, talks);
}
/** Neue Zeiten holen: beim Öffnen und Zurückkehren, nie während einer Messung */
let screenBusy = false;
async function autoScreen() {
  if (screenBusy || rec || practice || !(await store.getSetting('screenTime', false))) return;
  screenBusy = true;
  try {
    if ((await screentime.status()).granted && await screentime.sync()) scheduleBackup();
    if (viewOpen('more')) await drawScreen();
    if (viewOpen('home')) await drawNight();
    if (viewOpen('value')) await renderValue(valueKey);
    if (viewOpen('history') && S.histTab === 'bildschirm') await renderHistory();
  } finally { screenBusy = false; }
}
if (window.ekgNative) document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { autoScreen().catch((e) => console.warn(e)); syncWarn().catch((e) => console.warn(e)); } });
$('screen-more').addEventListener('click', async (e) => {
  const act = e.target.closest('[data-screen]')?.dataset.screen; if (!act) return;
  try {
    if (act === 'on') { await store.setSetting('screenTime', true); if ((await screentime.status()).granted) await autoScreen(); }
    if (act === 'off') await store.setSetting('screenTime', false);
    if (act === 'access' || act === 'info') { await screentime.openAccess(act === 'info'); return; }
    if (act === 'warn-open') { await screentime.warnSettings(); return; }
    if (act === 'warn-over') { await screentime.warnOver(); return; }
    if (act === 'warn-on') { await store.setSetting('warn', true); await screentime.warnAsk(); }
    if (act === 'warn-off') await store.setSetting('warn', false);
    if (act === 'show') { S.histTab = 'bildschirm'; await store.setSetting('histTab', S.histTab); await go('history'); return; }
    if (act === 'wipe') {
      if (!confirm('Gespeicherte Bildschirmzeit samt App-Namen und Auswahl löschen und ausschalten?\n\nWas Android selbst aufzeichnet, bleibt davon unberührt.')) return;
      await store.setSetting('screenTime', false); await screentime.wipe(); scheduleBackup();
    }
    await syncWarn(); await drawScreen();
  } catch (x) { showError(x); }
});
$('screen-more').addEventListener('change', async (e) => {
  if (e.target.id !== 'warn-min') return;
  try { await store.setSetting('warnMin', Number(e.target.value)); await syncWarn(); await drawScreen(); $('warn-min').focus({ preventScroll: true }); } catch (x) { showError(x); }
});

// ---------- Telefonate aus der Anrufliste (nur in der Android-App, nur wenn eingeschaltet)
async function drawCalls() {
  if (!window.ekgNative) return;
  const [on, ok, all, talks] = await Promise.all([store.getSetting('calls', false), calls.granted(), store.allEntries(), calls.fetchTalks()]), own = actsOf(all).filter(calls.isCall);
  $('calls-more').innerHTML = calls.callsMoreHtml(on, ok, own.length, own.filter(calls.isOpen).length, talks.alone);
  todo('calls', on && !ok ? 'Freigabe fehlt' : '');
}
/** Neue Telefonate eintragen: beim Öffnen und Zurückkehren, nie während einer Messung → Zahl der neuen */
let callsBusy = false;
async function autoCalls() {
  if (callsBusy || rec || practice || !(await store.getSetting('calls', false))) return 0;
  callsBusy = true;
  try {
    let n = 0;
    const put = async (plan, list) => { const add = plan(list, await store.allEntries(), await store.getSetting('callsGone', [])); for (const e of add) await store.putEntry(e); n += add.length; };
    if (await calls.granted()) await put(calls.planCalls, await calls.fetchCalls());
    await put(calls.planTalks, (await calls.fetchTalks()).list); // danach: Was in der Anrufliste steht, geht vor
    if (n) { scheduleBackup(); if (viewOpen('home') && !dc?.form) await renderDay(); } // Eingaben im offenen Formular nicht verlieren
    if (viewOpen('more')) await drawCalls();
    return n;
  } finally { callsBusy = false; }
}
if (window.ekgNative) document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') autoCalls().catch((e) => console.warn(e)); });
$('calls-more').addEventListener('click', async (e) => {
  const act = e.target.closest('[data-calls]')?.dataset.calls; if (!act) return;
  try {
    if (act === 'on') { await store.setSetting('calls', true); await syncWarn(); await calls.ask(); const n = await autoCalls(); if (n) toast(`${n} ${n === 1 ? 'Telefonat' : 'Telefonate'} eingetragen.`); }
    if (act === 'off') { await store.setSetting('calls', false); await syncWarn(); }
    if (act === 'info') { await screentime.openAccess(true); return; }
    if (act === 'wipe') {
      if (!confirm('Automatisch eingetragene Telefonate ohne Stufe löschen und ausschalten?\n\nBewertete Telefonate bleiben, ebenso die Anrufliste von Android.')) return;
      await store.setSetting('calls', false); await syncWarn(); await calls.forgetTalks();
      for (const x of actsOf(await store.allEntries()).filter(calls.isOpen)) await store.deleteEntryForever(x.entry_id);
      scheduleBackup();
    }
    await drawCalls();
  } catch (x) { showError(x); }
});

// ---------- Computerzeit: Datei aus ActivityWatch, von Hand ausgewählt
async function drawComputer() { $('computer-more').innerHTML = computerMoreHtml(await computertime.load()); }
$('computer-more').addEventListener('change', async (e) => {
  const file = e.target.id === 'pc-file' && e.target.files[0]; if (!file) return;
  const st = $('computer-status'); st.textContent = 'Datei wird gelesen …';
  try { const days = computertime.parseActivityWatch(await file.text()); await computertime.merge(days); scheduleBackup(); await drawComputer(); st.textContent = `${days.length} ${days.length === 1 ? 'Tag' : 'Tage'} eingelesen.`; } catch (x) { st.textContent = `Nicht eingelesen: ${x.message}`; } finally { e.target.value = ''; }
});
$('computer-more').addEventListener('click', async (e) => {
  if (!e.target.closest('[data-pc="wipe"]') || !confirm('Gespeicherte Computerzeit löschen?\n\nWas ActivityWatch auf dem Computer aufzeichnet, bleibt davon unberührt.')) return;
  try { await computertime.wipe(); scheduleBackup(); await drawComputer(); $('computer-status').textContent = 'Gelöscht.'; } catch (x) { showError(x); }
});

// Apps an- und abwählen: wirkt sofort und auf alle gespeicherten Tage
$('history').addEventListener('change', async (e) => {
  const pkg = e.target.dataset?.screenApp; if (pkg === undefined) return;
  try { await screentime.setSkip(pkg, !e.target.checked); await syncWarn(); scheduleBackup(); await renderHistory(); [...document.querySelectorAll('[data-screen-app]')].find((x) => x.dataset.screenApp === pkg)?.focus({ preventScroll: true }); } catch (x) { showError(x); }
});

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
const newDay = (key) => { const [y, m, d] = key.split('-').map(Number); return {
  entry_id: 'day-' + key, datetime: new Date(y, m - 1, d, 12).toISOString(), source: 'EKG-Logger (Tagebuch)', quality: 'eigene Angabe', kind: 'day',
  protocol: null, posture: null, context: null, hr_bpm: null, rmssd_ms: null, sdnn_ms: null, lf_ms2: null, hf_ms2: null, lf_hf: null, stressindex: null,
  extra_beats: null, stand_rise_bpm: null, wellbeing_0_10: null, garmin_night_hrv_ms: null, steps: null, garmin_stress: null, note: null, symptoms: null, activities: null }; };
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
    await store.putEntry({ ...(prev || newDay(r.datum)), [field]: r.v });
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

// ---------- Tagebuch aus einer Patientenakte nachtragen: Auftrag samt App-Stand kopieren, Antwort des Chats prüfen und übernehmen
let ntPlan = null, ntUndo = null;
const ntNames = () => { // zur Auswahl angeboten: ohne Ausgeblendetes und Gelöschtes; beim Einlesen gilt jeder bekannte Name
  const sym = [...new Set([...DIARY_SYMPTOMS, ...S.customSymptoms])], act = [...new Set([...DIARY_ACTIVITIES, ...S.customActivities])];
  const shown = (l, k) => l.filter((n) => !lst(S.diaryHidden, k).includes(n) && !lst(S.diaryRemoved, k).includes(n));
  return { all: { symptoms: sym, activities: act }, offer: { symptoms: shown(sym, 'sym'), activities: shown(act, 'act') } };
};
function ntReset() { ntPlan = null; $('nt-apply').disabled = true; $('nt-preview').innerHTML = ''; }
function renderNachtrag() {
  const y = addDays(today(), -1);
  $('nt-from').value = addDays(y, -20); $('nt-to').value = y; $('nt-from').max = $('nt-to').max = today();
  $('nt-text').value = ''; $('nt-copied').textContent = ''; $('nt-status').textContent = ''; $('nt-est-status').textContent = ''; $('nt-prompt-box').hidden = true;
  ntUndo = null; $('nt-undo').hidden = true; ntReset(); return drawEstimated();
}
/** Liste dessen, was nachgetragen ist, zum Entfernen */
const ntDay = (k) => new Date(k + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
const ntValues = (f) => { const v = showFields(f); return v.length ? `<br><span class="small">${v.map(([k, x]) => `${esc(k)}: ${esc(x)}`).join(' · ')}</span>` : ''; };
async function drawEstimated() {
  const l = estimatedDays(await dayEntriesByDate());
  $('nt-est').hidden = !l.length && !ntUndo; $('nt-est-n').textContent = `${l.length} ${l.length === 1 ? 'Tag' : 'Tage'}`;
  $('nt-est-list').innerHTML = `<ul class="list nt-list">${l.map((d) => `<li><label class="check"><input type="checkbox" data-est="${d.datum}"${d.unclear ? ' disabled' : ''}>
    <span><b>${ntDay(d.datum)}</b>${d.unclear ? ' <span class="small muted">Eigenes und Nachgetragenes nicht mehr trennbar, bitte im Tagebuch ändern</span>' : d.rest ? ' <span class="small muted">deine eigenen Angaben bleiben</span>' : ''}${ntValues(d.fields)}</span></label></li>`).join('')}</ul>`;
  estCount();
}
function estCount() {
  const all = [...$('nt-est-list').querySelectorAll('[data-est]:not(:disabled)')], n = all.filter((b) => b.checked).length;
  $('nt-est-del').disabled = !n; $('nt-est-del').textContent = n ? `Bei ${n} ${n === 1 ? 'Tag' : 'Tagen'} entfernen` : 'Entfernen';
  $('nt-est-all').textContent = n && n === all.length ? 'Auswahl aufheben' : 'Alle auswählen';
}
async function removeEstimated() {
  const on = [...$('nt-est-list').querySelectorAll('[data-est]:checked')].map((b) => b.dataset.est), byDate = await dayEntriesByDate(), old = on.map((k) => byDate[k]).filter(Boolean);
  await writeDays(old, old.map(withoutEst));
  ntUndo = old.map((e) => ({ id: e.entry_id, prev: e })); $('nt-est-status').after($('nt-undo')); $('nt-undo').hidden = false;
  await drawEstimated(); $('nt-est-status').textContent = `Bei ${old.length} ${old.length === 1 ? 'Tag' : 'Tagen'} entfernt. Mit „Rückgängig“ kommt es zurück, solange du auf dieser Seite bleibst.`;
}
async function copyNachtrag() {
  const from = $('nt-from').value, to = $('nt-to').value;
  if (!from || !to || from > to || to > today()) { $('nt-copied').textContent = 'Bitte einen gültigen Zeitraum bis höchstens heute wählen.'; return; }
  const text = buildPrompt({ from, to, today: today(), byDate: await dayEntriesByDate(), ...ntNames().offer });
  $('nt-prompt').value = text; $('nt-prompt-box').hidden = false;
  try { await navigator.clipboard.writeText(text); $('nt-copied').textContent = 'Kopiert. Jetzt in den Chat einfügen und die Akte dahinter setzen.'; }
  catch { $('nt-copied').textContent = 'Kopieren ging nicht. Bitte den Text darunter von Hand markieren und kopieren.'; }
}
const NT_WORD = { neu: '', luecken: 'schon ausgefüllt: ergänzt nur, was fehlt', geschaetzt: 'ersetzt früher Nachgetragenes', gleich: 'nichts zu ergänzen' };
function ntCount() {
  const n = $('nt-preview').querySelectorAll('[data-nt]:checked').length;
  $('nt-apply').disabled = !n; $('nt-apply').textContent = n ? `${n} ${n === 1 ? 'Tag' : 'Tage'} übernehmen` : 'Übernehmen';
}
async function checkNachtrag() {
  ntReset(); ntUndo = null; $('nt-undo').hidden = true;
  const { days, notes, error } = parseNachtrag($('nt-text').value, { today: today(), names: ntNames().all });
  ntPlan = planNachtrag(days, await dayEntriesByDate());
  $('nt-status').textContent = error || `${days.length} ${days.length === 1 ? 'Tag' : 'Tage'} erkannt. Bitte kurz durchsehen, gespeichert ist noch nichts.`;
  $('nt-preview').innerHTML = (ntPlan.length ? `<ul class="list nt-list">${ntPlan.map((p) => `<li><label class="check"><input type="checkbox" data-nt="${p.datum}"${p.on ? ' checked' : ''}${p.status === 'gleich' ? ' disabled' : ''}>
      <span><b>${ntDay(p.datum)}</b>${NT_WORD[p.status] ? ` <span class="small muted">${NT_WORD[p.status]}</span>` : ''}${ntValues(p.set)}</span></label></li>`).join('')}</ul>` : '')
    + (notes.length ? `<p class="small warn">Nicht übernommen oder auffällig:</p><ul class="small">${notes.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : '');
  ntCount();
}
async function applyNachtrag() {
  if (!ntPlan) return;
  const on = new Set([...$('nt-preview').querySelectorAll('[data-nt]:checked')].map((b) => b.dataset.nt));
  // Neu planen: seit der Vorschau kann etwas dazugekommen sein (z. B. von Garmin), Eigenes bleibt immer stehen
  const byDate = await dayEntriesByDate(), { days } = parseNachtrag($('nt-text').value, { today: today(), names: ntNames().all });
  const write = planNachtrag(days, byDate).filter((p) => on.has(p.datum) && p.status !== 'gleich');
  ntReset();
  ntUndo = await Promise.all(write.map(async (p) => { const id = byDate[p.datum]?.entry_id || 'day-' + p.datum; return { id, prev: (await store.getEntry(id)) || null }; }));
  await store.addAll({ metas: [], blobs: [], entries: write.map((p) => ({ ...(byDate[p.datum] || newDay(p.datum)), ...p.set, ...p.mark })) });
  scheduleBackup(); await drawEstimated();
  $('nt-text').value = ''; $('nt-status').after($('nt-undo')); $('nt-undo').hidden = false; $('nt-est-status').textContent = ''; ntCount();
  $('nt-status').textContent = `${write.length} ${write.length === 1 ? 'Tag' : 'Tage'} nachgetragen. In den Verläufen sind sie als geschätzt markiert. Entfernen kannst du sie auch später, hier unten oder im Tagebuch.`;
}
async function undoNachtrag() {
  if (!ntUndo) return;
  const u = ntUndo; ntUndo = null; $('nt-undo').hidden = true;
  await store.addAll({ metas: [], blobs: [], entries: u.filter((x) => x.prev).map((x) => x.prev), dropEntries: u.filter((x) => !x.prev).map((x) => x.id) });
  scheduleBackup(); await drawEstimated(); $('nt-est-status').textContent = ''; $('nt-status').textContent = ''; toast('Rückgängig gemacht');
}
$('nt-copy').onclick = () => copyNachtrag().catch(showError);
$('nt-check').onclick = () => checkNachtrag().catch(showError);
$('nt-apply').onclick = () => applyNachtrag().catch(showError);
$('nt-undo').onclick = () => undoNachtrag().catch(showError);
$('nt-preview').addEventListener('change', ntCount);
$('nt-est-list').addEventListener('change', estCount);
$('nt-est-all').onclick = () => { const all = [...$('nt-est-list').querySelectorAll('[data-est]:not(:disabled)')], on = all.some((b) => !b.checked); for (const b of all) b.checked = on; estCount(); };
$('nt-est-del').onclick = () => removeEstimated().catch(showError);
$('nt-text').addEventListener('input', () => { ntReset(); $('nt-status').textContent = ''; ntCount(); });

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
    P = await prefs.save(next); applyPrefs(); await renderSettings(); scheduleBackup(); toast('Einstellungen übernommen');
  } catch (err) { $('settings-status').textContent = 'Nicht übernommen: ' + err.message; }
};
$('set-autobackup').onchange = async () => { S.autoBackup = $('set-autobackup').checked; await store.setSetting('autoBackup', S.autoBackup); if (S.autoBackup) await planBackup(); else cancelBackup(); };
$('chat-n').onchange = async () => { S.chatN = +$('chat-n').value; await store.setSetting('chatN', S.chatN); };

const fullBackup = single(async (share) => {
  banner(''); toast('Vollbackup wird erstellt …', { stay: true });
  const { blob, count, entries, garminText, missing } = await backup.buildBackup();
  const name = backup.fullBackupName();
  if (share) await offerShare(blob, name); else backup.download(blob, name);
  (missing ? banner : toast)(`Vollbackup mit ${count} Aufnahmen und ${entries} Einträgen (${(blob.size / 1048576).toFixed(1)} MB) erstellt.${garminText}`);
  renderMore();
});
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
  banner(''); toast('Vollbackup wird geschrieben …', { stay: true });
  const b = await backup.autoBackup({ dir, force: true });
  (b.ok && !b.missing ? toast : banner)(b.text);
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
async function anonExport(share) {
  const st = $('anon-status'), btns = [$('anon-share'), $('anon-save')];
  for (const b of btns) b.disabled = true;
  try {
    const { blob, count, without, failed } = await buildAnonExport((i, n) => { st.textContent = `EKG ${i} von ${n} wird vorbereitet …`; });
    const rest = `${without ? ` ${without} ${without === 1 ? 'Messung' : 'Messungen'} ohne EKG ausgelassen.` : ''}${failed ? ` ${failed} ${failed === 1 ? 'Aufnahme war' : 'Aufnahmen waren'} nicht lesbar und ${failed === 1 ? 'fehlt' : 'fehlen'}.` : ''}`;
    if (!count) { st.textContent = `Keine EKGs zum Exportieren gefunden.${rest}`; return; }
    st.textContent = `${count} ${count === 1 ? 'EKG' : 'EKGs'}, ${fmt(blob.size / 1048576, 1)} MB.${rest}`;
    if (share) await offerShare(blob, ANON_NAME); else backup.download(blob, ANON_NAME);
  } catch (e) { st.textContent = `Export fehlgeschlagen: ${e.message}`; console.warn(e); } finally { for (const b of btns) b.disabled = false; }
}
$('anon-share').onclick = () => anonExport(true);
$('anon-save').onclick = () => anonExport(false);
async function curveData(share) {
  const st = $('curve-status'), [{ rows, entries }, pulse, watch] = await Promise.all([loadRows(), garmin.pulseDays(addDays(today(), 1 - CURVE_DAYS), today()), garmin.allDays()]);
  const o = curveExport({ today: today(), version: APP_VERSION, pulse, watch, rows, acts: actsOf(entries), catOf: actCat }), n = o.tage.length;
  if (!n) { st.textContent = 'Noch kein Pulsverlauf gespeichert.'; return; }
  const blob = new Blob([JSON.stringify(o)], { type: 'application/json' });
  st.textContent = `${n} ${n === 1 ? 'Tag' : 'Tage'}, ${fmt(blob.size / 1024)} KB.`;
  if (share) await offerShare(blob, CURVE_NAME); else backup.download(blob, CURVE_NAME);
}
/** Alles Gesammelte als eine Textdatei für einen Chat ohne Vorwissen; Notizen, eigene Namen, App-Namen und Datum nur auf Wahl, die nicht gespeichert wird */
async function kiData(share) {
  const st = $('ki-status'), btns = [$('ki-save'), $('ki-share')], on = (id) => $(id).checked; for (const b of btns) b.disabled = true;
  try {
    st.textContent = 'Datei wird erstellt …';
    const days = +$('ki-days').value, [{ rows, entries }, watch, screen, pulse, computer] = await Promise.all([loadRows(), garmin.allDays(), screentime.load(), garmin.pulseDays(addDays(today(), -days - daycurve.REACH), today()), computertime.load()]);
    const r = kiExport({ rows, entries, watch, screen, pulse, computer, phone: await phoneDays(screen, entries) }, { today: today(), days, notes: on('ki-notes'), names: on('ki-names'), apps: on('ki-apps'), dates: on('ki-dates'), about: $('ki-about').value, since: $('ki-since').value });
    if (!r.days) { st.textContent = 'In diesem Zeitraum ist noch nichts gespeichert.'; return; }
    const blob = new Blob([r.text], { type: 'text/plain' });
    st.textContent = `${r.days} ${r.days === 1 ? 'Tag' : 'Tage'}, ${fmt(blob.size / 1024)} KB.${r.tooBig ? ' Das ist für einen Chat vielleicht zu lang: Wähle dann einen kürzeren Zeitraum.' : ''}`;
    if (share) await offerShare(blob, KI_NAME); else backup.download(blob, KI_NAME);
  } catch (e) { st.textContent = `Export fehlgeschlagen: ${e.message}`; console.warn(e); } finally { for (const b of btns) b.disabled = false; }
}
for (const id of ['ki-about', 'ki-since']) $(id).onchange = async () => { await store.setSetting('kiAbout', { text: $('ki-about').value.trim(), since: $('ki-since').value || null }); scheduleBackup(); };
/** Eine Seite für den Arzttermin. „Krank seit“ ist dieselbe Angabe wie bei der KI-Datei */
async function doctorPage(share) {
  const st = $('doc-status'), [{ rows, entries }, watch] = await Promise.all([loadRows(), garmin.allDays()]);
  const d = doctorData({ rows, entries, watch }, { today: today(), since: $('doc-since').value, symptoms: $('doc-symptoms').value, questions: $('doc-questions').value });
  if (d.empty) { st.textContent = 'In den letzten 4 Wochen ist noch nichts eingetragen.'; return; }
  const blob = new Blob([doctorHtml(d)], { type: 'text/html' }); st.textContent = 'Zum Drucken öffnen und Hochformat wählen.';
  if (share) await offerShare(blob, DOC_NAME); else backup.download(blob, DOC_NAME);
}
for (const id of ['doc-symptoms', 'doc-questions']) $(id).onchange = async () => { await store.setSetting('doctor', { symptoms: $('doc-symptoms').value.trim(), questions: $('doc-questions').value.trim() }); scheduleBackup(); };
$('doc-since').onchange = async () => { const since = $('doc-since').value || null; await store.setSetting('kiAbout', { text: '', ...(await store.getSetting('kiAbout')), since }); $('ki-since').value = since || ''; scheduleBackup(); };
$('doc-share').onclick = () => doctorPage(true).catch(showError);
$('doc-save').onclick = () => doctorPage(false).catch(showError);
$('ki-save').onclick = () => kiData(false);
$('ki-share').onclick = () => kiData(true);
$('curve-share').onclick = () => curveData(true).catch(showError);
$('curve-save').onclick = () => curveData(false).catch(showError);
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
  p.hidden = true; toast(`${metas.length} Aufnahmen neu ausgewertet.`);
};

$('move-retry').onclick = () => { store.retryMove(); location.reload(); }; // der Umzug läuft beim Start, bevor etwas anderes schreibt
$('wipe').onclick = async () => {
  const [metas, entries, last] = await Promise.all([store.allMeta(), store.allEntries(), store.getSetting('lastFullBackup')]);
  if (!confirm(`Alle Daten in der App löschen?\n\n${metas.length} Aufnahmen, ${entries.length} Einträge und alle Einstellungen werden gelöscht, auch der Papierkorb.\n\n` +
    `Letztes Backup im Backup-Ordner: ${last ? new Date(last).toLocaleString('de-DE') : 'keines bekannt'}. Backup-Dateien bleiben erhalten.`)) return;
  if (!confirm('Wirklich endgültig löschen? Ohne Backup sind die Messungen verloren.')) return;
  cancelBackup(); analyzer.cancel();
  try { await store.wipeAll(); await garmin.wipe(); await screentime.wipe(); await computertime.wipe(); if (window.ekgNative) { await garmin.forget(); await calls.forgetTalks(); await syncWarn(); } } catch (e) { banner('Nicht gelöscht: ' + backup.errText(e)); return; }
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
    if (kind === 'rec') await store.deleteRec(id); else await store.deleteEntryForever(id, { gone: true });
  }
  scheduleBackup();
  renderTrash();
};
async function purgeTrash() {
  const limit = Date.now() - TRASH_DAYS * 86400000, old = (x) => x.deleted_at && Date.parse(x.deleted_at) < limit;
  if ([...await store.allMeta(), ...await store.allEntries()].some(old)) await backup.noteChange();
  for (const m of await store.allMeta()) if (old(m)) await store.deleteRec(m.id);
  for (const e of await store.allEntries()) if (old(e)) await store.deleteEntryForever(e.entry_id, { gone: true });
}

// ---------- Start
async function loadSettings() {
  Object.assign(S, DEFAULTS, Object.fromEntries(Object.entries(await store.allSettings()).filter(([k]) => k in DEFAULTS)));
  setActCats(S.actCat); setAreas(S.actArea); setPace();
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
  const cut = [];
  for (const m of await store.allMeta()) if (m.status === 'recording') { cut.push(m); m.status = 'interrupted'; m.warnings = [...(m.warnings || []), 'Seite wurde während der Aufnahme geschlossen']; await store.putMeta(m); }
  await loadSettings();
  navigator.storage?.persist?.().catch(() => {});
  await purgeTrash();
  if (window.ekgNative) await garmin.collect(today()).catch((e) => console.warn(e)); // vor dem ersten Zeichnen
  if ((await store.isEmpty()) && !(await store.getSetting('welcomed'))) show('welcome');
  else await route();
  if (cut.length) {
    await backup.noteChange().catch(() => {});
    const m = cut.at(-1), s = m.duration || 0, at = new Date(m.started).toLocaleString('de-DE', { ...(dateKey(new Date(m.started)) === today() ? {} : { day: 'numeric', month: 'long' }), hour: '2-digit', minute: '2-digit' });
    banner(`Die Messung von ${at} Uhr wurde unterbrochen. ${s >= 60 ? `${Math.floor(s / 60)} ${s < 120 ? 'Minute ist' : 'Minuten sind'} gespeichert.` : s ? `${Math.round(s)} Sekunden sind gespeichert.` : 'Es war noch nichts gespeichert.'}`, s ? { text: 'Ansehen', fn: () => go('result', m.id) } : null);
  }
  analyseMissing().catch((e) => console.warn(e));
  planBackup().catch((e) => console.warn(e));
  if (window.ekgNative) { autoUpdate().catch((e) => console.warn(e)); await autoScreen().catch((e) => console.warn(e)); await syncWarn().catch((e) => console.warn(e)); await autoCalls().catch((e) => console.warn(e)); await garminToDiary(); await openGarmin(); }
})().catch(showError);

window.__ekg = { get rec() { return rec; }, get practice() { return practice; }, get dev() { return dev; }, stopRecording, store, recordingZipBytes, analyzer, backup, importer, estimateFs, fmt };
window.__ekgReady = true; // Startprüfung (boot-check.js): Programm vollständig geladen
