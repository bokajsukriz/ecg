import { PolarH10, DemoH10, ECG_FS } from './ble.js';
import * as store from './store.js';
import { recordingZipBytes, exportName, APP_VERSION, PATCH_KEYS, effectiveContext } from './recfiles.js';
import * as analyzer from './analyzer.js';
import * as importer from './importer.js';
import * as backup from './backup.js';
import { buildRows, filterRows, shortMarkdown, PROTOCOLS } from './history.js';
import { ctxForm, readCtx, resultHtml, listItem, historyHtml, trashHtml } from './views.js';
import { buildReport, reportName } from './report.js';
import { ANALYSIS_VERSION } from './analysis/auswertung.js';
import { fmtDur, esc, fmt } from './analysis/format.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
let dev = null, rec = null, wakeLock = null, audio = null, useChooser = false;
const DEFAULTS = { settle: 60, blind: true, autoBackup: true, protocol: 'ruhe', standMin: 10, freeDuration: 300, chatN: 3, lastCtx: {}, demoOpts: {},
  walkMin: 0, recoveryPosture: 'stehend', hrLimit: null, age: null, routes: [], route: '' };
const RECOVERY_S = 125; // Erholung nach dem Stehenbleiben, danach automatisches Ende
const S = { ...DEFAULTS };
const TRASH_DAYS = 30;

// ---------- Navigation
const VIEWS = ['welcome', 'home', 'measure', 'result', 'history', 'day', 'import', 'more', 'trash'];
function show(view) {
  for (const v of VIEWS) document.querySelector(`[data-view="${v}"]`).hidden = v !== view;
  for (const b of document.querySelectorAll('button.nav')) b.classList.toggle('active', b.dataset.go === view);
  document.querySelector('nav').hidden = view === 'measure' || view === 'welcome';
  window.scrollTo(0, 0);
}
async function go(view, arg) {
  if (rec && view !== 'measure') view = 'measure';
  const hash = arg ? `#${view}/${encodeURIComponent(arg)}` : `#${view}`;
  if (location.hash !== hash) history.pushState(null, '', hash);
  await route();
}
/** Ansicht wechseln; ein Fehler beim Aufbau wird sichtbar gemeldet statt still zu hängen */
async function route() {
  try { await routeInner(); } catch (e) { showError(e); }
}
function showError(e) {
  const msg = e?.message || String(e);
  banner(`Fehler: ${msg} (bitte diese Meldung weitergeben)`);
  console.error(e);
}
window.addEventListener('error', (e) => showError(e.error || e.message));
window.addEventListener('unhandledrejection', (e) => showError(e.reason));
async function routeInner() {
  const [view, arg] = location.hash.slice(1).split('/');
  if (rec) return show('measure');
  switch (view) {
    case 'history': await renderHistory(); return show('history');
    case 'more': await renderMore(); return show('more');
    case 'trash': await renderTrash(); return show('trash');
    case 'day': renderDay(); return show('day');
    case 'result': if (arg) { await openResult(decodeURIComponent(arg)); return show('result'); } break;
    case 'entry': if (arg) { await openEntry(decodeURIComponent(arg)); return show('result'); } break;
    case 'welcome': return show('welcome');
  }
  await renderHome();
  show('home');
}
window.addEventListener('popstate', () => route());
document.addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) go(b.dataset.go); });

function banner(msg) { const b = $('banner'); b.hidden = !msg; b.textContent = msg || ''; }
function log(msg) { banner(msg); console.warn(msg); }

// ---------- Live-Anzeige (nur wenn nicht im Blindmodus)
const WIN_S = 6, ring = new Float32Array(WIN_S * ECG_FS).fill(NaN);
let wpos = 0, hpX = 0, hpY = 0, dirty = false;
function pushLive(samples) {
  for (const v of samples) {
    const y = 0.976 * (hpY + v - hpX); hpX = v; hpY = y; // Hochpass ≈ 0,5 Hz, nur Anzeige
    ring[wpos] = y / 1000; wpos = (wpos + 1) % ring.length;
  }
  dirty = true;
}
function draw() {
  requestAnimationFrame(draw);
  if (!dirty || $('live').hidden) return; dirty = false;
  const c = $('ecg'), dpr = devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight;
  if (c.width !== w * dpr) { c.width = w * dpr; c.height = h * dpr; }
  const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  const ymin = -1.5, ymax = 2.5, Y = (mv) => h - ((mv - ymin) / (ymax - ymin)) * h;
  g.strokeStyle = '#f3d0d0'; g.lineWidth = 1;
  for (let s = 0; s <= WIN_S * 5; s++) { const x = (s / (WIN_S * 5)) * w; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
  for (let mv = -1.5; mv <= 2.5; mv += 0.5) { g.beginPath(); g.moveTo(0, Y(mv)); g.lineTo(w, Y(mv)); g.stroke(); }
  g.strokeStyle = '#111'; g.lineWidth = 1.4; g.beginPath();
  let pen = false;
  for (let i = 0; i < ring.length; i++) {
    const gap = ((i - wpos + ring.length) % ring.length) < 8;
    const v = ring[i];
    if (gap || Number.isNaN(v)) { pen = false; continue; }
    const x = (i / ring.length) * w, y = Y(Math.max(ymin, Math.min(ymax, v)));
    pen ? g.lineTo(x, y) : g.moveTo(x, y); pen = true;
  }
  g.stroke();
}
requestAnimationFrame(draw);

// ---------- Geräte-Ereignisse
function alertMsg(msg) { const a = $('alert'); a.hidden = !msg; a.textContent = msg || ''; }
const handlers = {
  status: (t) => { $('status').textContent = t; },
  battery: (b) => { $('battery').textContent = `· Akku ${b} %`; },
  connected: () => setConnected(true),
  disconnected: () => {
    setConnected(false);
    if (rec) { rec.meta.disconnects++; alertMsg('Verbindung verloren – verbinde neu …'); navigator.vibrate?.([300, 100, 300]); }
  },
  reconnected: () => {
    setConnected(true);
    if (!rec) return;
    alertMsg('');
    rec.meta.reconnects++;
    rec.meta.warnings.push(`Neu verbunden ab RR-Index ${rec.rrIndex} / EKG-Sample ${rec.seq}: RR-Zeitachse (t_ms) ab hier nicht lückenlos`);
  },
  error: (e) => log(e.message),
  ecg: (f, arrival) => { pushLive(f.samples); if (rec) recordEcg(f, arrival); },
  hr: (m, arrival) => {
    $('hr').textContent = m.hr || '–';
    if (m.rr.length) $('rr').textContent = `${(m.rr.at(-1) / 1.024).toFixed(0)} ms`;
    const lost = m.contactSupported && !m.contactDetected;
    $('contact').textContent = m.contactSupported ? (lost ? '· kein Hautkontakt!' : '· Hautkontakt ✓') : '';
    $('contact').className = lost ? 'warn' : '';
    if (rec) {
      recordHr(m, arrival);
      if (lost && !rec.contactLost) { rec.contactLost = true; alertMsg('Kein Hautkontakt – Gurt anfeuchten und fester anlegen'); navigator.vibrate?.([200, 100, 200]); }
      else if (!lost && rec.contactLost) { rec.contactLost = false; alertMsg(''); }
    }
  },
};
function setConnected(on) {
  $('demo').hidden = on; $('disconnect').hidden = !on;
}

async function connectReal() {
  const d = new PolarH10(handlers);
  if (!useChooser) {
    const known = await PolarH10.remembered();
    if (known) {
      handlers.status(`Verbinde mit ${known.name} …`);
      try {
        await Promise.race([d.connect(known), new Promise((_, rej) => setTimeout(() => rej(new Error('Zeitüberschreitung')), 8000))]);
        dev = d; return true;
      } catch {
        useChooser = true;
        handlers.status('Gurt nicht erreichbar. Gurt anfeuchten, anlegen und erneut „Messung starten“ tippen, um ihn auszuwählen.');
        return false;
      }
    }
  }
  try { await d.connect(); dev = d; useChooser = false; return true; }
  catch (e) { handlers.status(e.name === 'NotFoundError' ? 'Keine Auswahl getroffen.' : `Fehler: ${e.message}`); return false; }
}
function demoOptions() {
  const o = { ...S.demoOpts };
  const p = (params.get('demo') || '').split(',');
  for (const k of ['pac', 'pvc', 'slow', 'contact', 'drop']) if (p.includes(k)) o[k] = true;
  return {
    dropFrameEvery: +params.get('demoDrop') || 0, speed: Math.max(1, +params.get('speed') || 1),
    pac: !!o.pac, pvc: !!o.pvc, slowBreath: !!o.slow, contactLoss: o.contact ? 40 : null, disconnectAt: o.drop ? 50 : null,
  };
}
async function connectDemo() { dev = new DemoH10(handlers, demoOptions()); await dev.connect(); }

$('demo').onclick = () => connectDemo();
$('disconnect').onclick = async () => { await dev?.disconnect(); dev = null; setConnected(false); handlers.status('Getrennt'); };
$('start').onclick = async () => {
  unlockAudio();
  if (!dev) { const ok = await connectReal(); if (!ok) return; }
  await startRecording();
};

// ---------- Messprotokolle
function plan(protocol) {
  const settle = Math.max(0, Math.min(120, Number(S.settle) || 0));
  const settleP = settle ? [{ key: 'settle', dur: settle, label: 'Einschwingen – ruhig liegen, normal atmen' }] : [];
  switch (protocol) {
    case 'stehtest': return [...settleP, { key: 'lie', dur: 300, label: 'Liegend messen' }, { key: 'stand', dur: (Number(S.standMin) || 10) * 60, label: 'Ruhig stehen', stand: true }];
    case 'frei': return [{ key: 'measure', dur: Number(S.freeDuration) || 0, label: 'Aufnahme' }];
    case 'uebung': return [{ key: 'measure', dur: 600, label: 'Resonanzatmung: 4 s ein, 6 s aus', pacer: true }];
    case 'gehen': return [{ key: 'walk', dur: (Number(S.walkMin) || 0) * 60, label: 'Gehen', walk: true },
      { key: 'recovery', dur: RECOVERY_S, label: `Erholung – ruhig ${S.recoveryPosture === 'sitzend' ? 'sitzen' : 'stehen'}` }];
    default: return [...settleP, { key: 'measure', dur: 300, label: 'Messung – ruhig liegen' }];
  }
}
function planText(protocol) {
  const p = plan(protocol), total = p.reduce((a, x) => a + x.dur, 0);
  if (protocol === 'gehen') return `Gehen ${p[0].dur ? fmtDur(p[0].dur) + ' min' : 'bis „Stehen bleiben“'} + Erholung 2 min · keine Einschwingphase`;
  const parts = p.map((x) => `${x.key === 'settle' ? 'Einschwingen' : x.key === 'lie' ? 'liegend' : x.key === 'stand' ? 'stehend' : 'Messung'} ${x.dur ? fmtDur(x.dur) : 'unbegrenzt'}`);
  return `${parts.join(' + ')}${total && p.length > 1 ? ` = ${fmtDur(total)} min` : ''}`;
}

// ---------- Aufnahme
const FLUSH_MS = 3000;
const elapsedS = () => (performance.now() - rec.t0) * (rec.speed || 1) / 1000;

async function startRecording() {
  if (rec) return;
  const protocol = S.protocol;
  const phases = plan(protocol);
  const planned = phases.every((p) => p.dur) ? phases.reduce((a, p) => a + p.dur, 0) : 0;
  const now = new Date();
  const ctx = readCtx($('ctx-form'), 'home');
  const walk = protocol === 'gehen';
  if (walk) {
    ctx.posture = 'gehend';
    const route = $('route').value.trim();
    if (route) ctx.route = route;
    S.route = route;
    S.routes = [route, ...S.routes.filter((r) => r !== route)].filter(Boolean).slice(0, 6);
    await store.setSetting('routes', S.routes); await store.setSetting('route', S.route);
  }
  rec = {
    t0: performance.now(), speed: dev.speed || 1, seq: 0, lastTs: null, chunkN: 0, frames: [], rr: [], markers: [],
    rrIndex: 0, tCum: 0, lastRrArr: null, skipFirstRr: true, lastFlush: performance.now(), phases, phaseIdx: -1,
    reg: { n: 0, sx: 0, sy: 0, sxx: 0, sxy: 0, ts0: null },
    meta: {
      id: crypto.randomUUID(), started: now.toISOString(), planned, status: 'recording', device: dev.name, appVersion: APP_VERSION,
      note: ctx.note || '', samples: 0, rrCount: 0, gaps: 0, missingSamples: 0, duplicates: 0,
      disconnects: 0, reconnects: 0, markers: 0, duration: 0, battery: $('battery').textContent.replace(/^· /, ''), warnings: [],
      protocol, settle: phases[0]?.key === 'settle' ? phases[0].dur : 0, standAt: null, background: [], patch: ctx, demo: !!dev.isDemo,
      ...(walk ? { walkEnd: null, hrLimit: Number(S.hrLimit) > 0 ? Number(S.hrLimit) : null, recoveryPosture: S.recoveryPosture,
        plannedWalk: phases[0].dur || null } : {}),
    },
    walk: walk ? { endEl: null, lastVib: -Infinity, recent: [] } : null,
  };
  if (!walk) S.lastCtx = { posture: ctx.posture || S.lastCtx.posture };
  await store.setSetting('lastCtx', S.lastCtx);
  await store.putMeta(rec.meta);
  $('ctx-form').dataset.ready = ''; // nach der Messung leer mit gemerkter Lage neu aufbauen
  await requestWakeLock();
  document.body.classList.add('recording');
  $('live').hidden = S.blind || walk; $('toggle-live').textContent = $('live').hidden ? 'Live anzeigen' : 'Live ausblenden';
  $('toggle-live').hidden = walk;
  $('pacer').hidden = !phases.some((p) => p.pacer);
  $('walk-panel').hidden = !walk; $('walk-stop').hidden = false; $('walk-hr').textContent = '–'; $('walk-hr').classList.remove('over');
  $('walk-limit').textContent = walk ? (rec.meta.hrLimit ? `Pulsgrenze ${rec.meta.hrLimit}/min` : 'Keine Pulsgrenze eingestellt') + (ctx.route ? ` · ${ctx.route}` : '') : '';
  if (walk) dev.notify?.('walk-start');
  alertMsg(''); $('stand-signal').hidden = true;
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
  if (m.rr.length) rec.lastRrArr = arrival;
  rec.meta.rrCount = rec.rrIndex;
}

async function flush() {
  if (!rec || (!rec.frames.length && !rec.rr.length && !rec.markers.length)) return;
  const c = { recId: rec.meta.id, n: rec.chunkN++, frames: rec.frames, rr: rec.rr, markers: rec.markers };
  rec.frames = []; rec.rr = []; rec.markers = [];
  rec.meta.duration = elapsedS();
  rec.meta.fsEst = estimateFs(rec.reg);
  await store.putChunk(c); await store.putMeta(rec.meta);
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
  const since = rec.lastRrArr != null ? (performance.now() - rec.lastRrArr) * (rec.speed || 1) : 0;
  return Math.round((rec.tCum + since) / 100) / 10;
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
  if (w.endEl == null) {
    if (walkDur && el >= walkDur) { walkStop(true); return; }
    label = 'Gehen'; left = walkDur ? walkDur - el : null;
  } else {
    left = RECOVERY_S - (el - w.endEl);
    if (left <= 0) { await stopRecording('completed'); return; }
    label = rec.phases[1].label;
  }
  if ($('phase').textContent !== label) $('phase').textContent = label;
  const cd = left != null ? fmtDur(Math.ceil(left)) : fmtDur(el);
  $('countdown').textContent = cd;
  $('pocket-info').textContent = `${label} · ${cd}`;
  const total = walkDur ? walkDur + RECOVERY_S : (w.endEl != null ? w.endEl + RECOVERY_S : 0);
  $('progress').value = total ? Math.min(1, el / total) : 0;
  const h = hr10(), lim = rec.meta.hrLimit;
  $('walk-hr').textContent = h ? Math.round(h) : '–';
  const over = !!(lim && h && h > lim && w.endEl == null);
  $('walk-hr').classList.toggle('over', over);
  if (over && el - w.lastVib >= 60) { w.lastVib = el; navigator.vibrate?.(250); }
}
function walkStop(auto) {
  if (!rec?.walk || rec.walk.endEl != null) return;
  rec.walk.endEl = elapsedS();
  rec.meta.walkEnd = rrAxisNow();
  rec.markers.push({ t_ms: Math.round(performance.now() - rec.t0), ecg_sample: rec.seq, label: 'Stehen bleiben' });
  rec.meta.markers++;
  dev?.notify?.('walk-stop');
  navigator.vibrate?.(auto ? [500, 200, 500, 200, 500] : 150);
  if (auto) beep();
  $('walk-stop').hidden = true;
  $('walk-hr').classList.remove('over');
}

async function tickRecording() {
  if (!rec) return;
  const el = elapsedS();
  if (rec.walk) {
    await tickWalk(el);
    if (!rec) return;
    $('recinfo').textContent = `${fmtDur(el)} · ${rec.meta.rrCount} Herzschläge · Lücken ${rec.meta.gaps}`;
    return flushIfDue();
  }
  const ph = phaseAt(el);
  if (!ph) { await stopRecording('completed'); return; }
  if (ph.i !== rec.phaseIdx) {
    rec.phaseIdx = ph.i;
    $('phase').textContent = ph.p.label;
    if (ph.p.stand) standSignal();
    if (ph.i > 0) navigator.vibrate?.(120);
  }
  $('countdown').textContent = ph.left != null ? fmtDur(Math.ceil(ph.left)) : fmtDur(el);
  $('progress').value = rec.meta.planned ? Math.min(1, el / rec.meta.planned) : 0;
  $('recinfo').textContent = `${fmtDur(el)}${rec.meta.planned ? ' / ' + fmtDur(rec.meta.planned) : ''} · ${rec.meta.rrCount} Herzschläge · Lücken ${rec.meta.gaps}`;
  if (ph.p.pacer) pacer(el - ph.start);
  return flushIfDue();
}
async function flushIfDue() {
  if (performance.now() - rec.lastFlush > FLUSH_MS && !rec.flushing) {
    rec.lastFlush = performance.now(); rec.flushing = true;
    try { await flush(); } catch (e) { log('Speichern fehlgeschlagen: ' + e.message); } finally { if (rec) rec.flushing = false; }
  }
}

function pacer(t) {
  const c = t % 10, inhale = c < 4;
  const p = $('pacer');
  p.classList.toggle('in', inhale); p.classList.toggle('out', !inhale);
  $('pacer-txt').textContent = inhale ? 'einatmen' : 'ausatmen';
}

function standSignal() {
  // Aufstehzeitpunkt auf der RR-Zeitachse t_ms: letzter Schlag + seitdem vergangene Zeit
  rec.meta.standAt = rrAxisNow();
  rec.markers.push({ t_ms: Math.round(performance.now() - rec.t0), ecg_sample: rec.seq, label: 'Aufstehen' });
  rec.meta.markers++;
  dev?.notify?.('stand');
  navigator.vibrate?.([500, 200, 500, 200, 500]);
  beep();
  const s = $('stand-signal');
  s.hidden = false; s.textContent = 'Jetzt aufstehen';
  setTimeout(() => { if (rec) s.textContent = 'Ruhig stehen bleiben'; }, 8000);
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

async function stopRecording(reason) {
  if (!rec) return;
  const r = rec; clearInterval(r.timer);
  if (r.walk && r.walk.endEl == null) r.meta.walkEnd = rrAxisNow(); // vorzeitig beendet: Gehen endet hier, keine Erholung
  pocket(false);
  while (r.flushing) await new Promise((res) => setTimeout(res, 50));
  r.meta.duration = elapsedS();
  r.meta.status = reason;
  r.meta.fsEst = estimateFs(r.reg);
  if (r.hiddenAt) noteVisible();
  await flush(); await store.putMeta(r.meta);
  rec = null;
  document.body.classList.remove('recording');
  wakeLock?.release().catch(() => {}); wakeLock = null;
  await afterRecording(r.meta);
}

async function afterRecording(meta) {
  history.replaceState(null, '', `#result/${encodeURIComponent(meta.id)}`);
  $('result').innerHTML = '<div class="card"><p>Auswertung läuft …</p></div>';
  show('result');
  try { await analyzer.analyse(meta); } catch (e) { log('Auswertung fehlgeschlagen: ' + e.message); }
  await openResult(meta.id, { fresh: true, backupInfo: S.autoBackup ? 'Backup wird erstellt …' : '' });
  if (S.autoBackup) {
    try {
      const b = await backup.autoBackup(meta);
      await openResult(meta.id, { fresh: true, backupInfo: `Backup ${b.how}: ${b.name}. Mit „Backup teilen“ z. B. nach Google Drive.` });
    } catch (e) { await openResult(meta.id, { fresh: true, backupInfo: 'Automatisches Backup fehlgeschlagen: ' + e.message }); }
  }
}

$('stop').onclick = () => { if (rec && confirm('Messung beenden? Die bisher aufgezeichneten Daten bleiben gespeichert.')) stopRecording('stopped'); };
$('mark').onclick = () => {
  if (!rec) return;
  rec.markers.push({ t_ms: Math.round(performance.now() - rec.t0), ecg_sample: rec.seq, label: 'Markierung' });
  rec.meta.markers++;
  navigator.vibrate?.(60);
};
$('walk-stop').onclick = () => walkStop(false);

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
$('pocket').addEventListener('contextmenu', (e) => e.preventDefault());
$('pocket').addEventListener('click', (e) => e.preventDefault());

$('toggle-live').onclick = () => { const l = $('live'); l.hidden = !l.hidden; $('toggle-live').textContent = l.hidden ? 'Live anzeigen' : 'Live ausblenden'; };

// App muss im Vordergrund bleiben
function noteVisible() {
  const dur = (Date.now() - rec.hiddenAt) / 1000;
  rec.meta.background.push({ at_s: Math.round(rec.hiddenEl * 10) / 10, duration_s: Math.round(dur * 10) / 10 });
  rec.meta.warnings.push(`App ${dur.toFixed(0)} s im Hintergrund (ab ${rec.hiddenEl.toFixed(0)} s)`);
  rec.hiddenAt = null;
  return dur;
}
document.addEventListener('visibilitychange', () => {
  if (!rec) return;
  if (document.visibilityState === 'hidden') { rec.hiddenAt = Date.now(); rec.hiddenEl = elapsedS(); }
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

// ---------- Startseite
async function renderHome() {
  for (const b of document.querySelectorAll('[data-protocol]')) b.setAttribute('aria-checked', String(b.dataset.protocol === S.protocol));
  $('protocol-info').textContent = planText(S.protocol) + (S.protocol === 'uebung' ? ' · wird nicht in Trends eingerechnet' : '');
  $('stand-opts').hidden = S.protocol !== 'stehtest';
  $('free-opts').hidden = S.protocol !== 'frei';
  $('walk-opts').hidden = S.protocol !== 'gehen';
  $('ctx-form').classList.toggle('walk', S.protocol === 'gehen');
  $('walk-min').value = String(S.walkMin); $('recovery-posture').value = S.recoveryPosture;
  if (document.activeElement !== $('route')) $('route').value = S.route || '';
  $('route-chips').innerHTML = S.routes.map((r) => `<button type="button" data-route="${esc(r)}" aria-pressed="${r === $('route').value}">${esc(r)}</button>`).join('');
  $('walk-info').textContent = (Number(S.hrLimit) > 0 ? `Pulsgrenze ${S.hrLimit}/min` : 'Keine Pulsgrenze') + ' (unter „Mehr“ einstellbar). Puls ist beim Gehen sichtbar; Taschenmodus während der Messung.';
  $('stand-min').value = String(S.standMin); $('duration').value = String(S.freeDuration);
  if (!$('ctx-form').dataset.ready) { ctxForm($('ctx-form'), 'home', { posture: S.lastCtx.posture }); $('ctx-form').dataset.ready = '1'; }
  const [metas, analyses, entries] = await Promise.all([store.allMeta(), store.allAnalyses(), store.allEntries()]);
  const rows = buildRows(metas, analyses, entries).reverse().slice(0, 5);
  $('recent-card').hidden = !rows.length;
  $('recent').innerHTML = rows.map((r) => listItem(r, metas.find((m) => m.id === r.id))).join('');
  const last = await store.getSetting('lastFullBackup');
  const days = last ? (Date.now() - Date.parse(last)) / 86400000 : Infinity;
  const hasData = metas.length + entries.length > 0;
  $('backup-hint').hidden = !(hasData && days > 7);
  $('backup-hint').textContent = last ? `Letztes Vollbackup vor ${Math.floor(days)} Tagen. Unter „Mehr“ sichern.` : 'Noch kein Vollbackup. Unter „Mehr“ sichern.';
}
document.querySelector('#protocols').onclick = async (e) => {
  const b = e.target.closest('[data-protocol]'); if (!b) return;
  S.protocol = b.dataset.protocol; await store.setSetting('protocol', S.protocol); renderHome();
};
$('walk-min').onchange = async () => { S.walkMin = +$('walk-min').value; await store.setSetting('walkMin', S.walkMin); renderHome(); };
$('recovery-posture').onchange = async () => { S.recoveryPosture = $('recovery-posture').value; await store.setSetting('recoveryPosture', S.recoveryPosture); };
$('route-chips').onclick = async (e) => {
  const b = e.target.closest('[data-route]'); if (!b) return;
  $('route').value = $('route').value === b.dataset.route ? '' : b.dataset.route;
  S.route = $('route').value; await store.setSetting('route', S.route); renderHome();
};
$('route').onchange = async () => { S.route = $('route').value.trim(); await store.setSetting('route', S.route); renderHome(); };
$('stand-min').onchange = async () => { S.standMin = +$('stand-min').value; await store.setSetting('standMin', S.standMin); renderHome(); };
$('duration').onchange = async () => { S.freeDuration = +$('duration').value; await store.setSetting('freeDuration', S.freeDuration); renderHome(); };
function openFromList(e) {
  const li = e.target.closest('[data-id]'); if (!li) return;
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
  if ((!a || a.analysis_version !== ANALYSIS_VERSION) && meta.status !== 'recording') a = await analyzer.analyse(meta).catch(() => a);
  const { rows } = await loadRows();
  $('result').innerHTML = resultHtml({ a, meta, rows, fresh, backupInfo });
  const ctxEl = $('result-ctx');
  const eff = await effectiveContext(meta).catch(() => ({}));
  ctxForm(ctxEl, 'res', eff);
  $('result').onclick = async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act; if (!act) return;
    try {
      if (act === 'report' || act === 'report-dl') {
        const html = buildReport(await store.getAnalysis(id), (await loadRows()).rows, meta);
        const blob = new Blob([html], { type: 'text/html' });
        if (act === 'report') await offerShare(blob, reportName(a)); else backup.download(blob, reportName(a));
      } else if (act === 'backup') {
        const { blob } = await backup.buildBackup({ ids: [id] });
        await offerShare(blob, backup.recBackupName(meta));
      } else if (act === 'zip') {
        backup.download(new Blob([await recordingZipBytes(meta)], { type: 'application/zip' }), exportName(meta));
      } else if (act === 'delete') {
        if (!confirm('Aufnahme in den Papierkorb verschieben? Sie bleibt dort 30 Tage.')) return;
        meta.deleted_at = new Date().toISOString(); await store.putMeta(meta); await go('home');
      } else if (act === 'save-ctx') {
        const form = readCtx(ctxEl, 'res');
        // Formularwert übernehmen; ein geleertes Feld hebt eine frühere Angabe auf (null)
        const next = { ...(meta.patch || {}) };
        for (const k of PATCH_KEYS) {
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
  const f = (k, l, u = '') => (e[k] !== null && e[k] !== undefined && e[k] !== '' ? `<tr><td>${l}</td><td>${esc(String(e[k]))}${u}</td></tr>` : '');
  $('result').innerHTML = `<div class="card"><h2>${e.kind === 'day' ? 'Tageseintrag' : 'Eintrag ohne Rohdaten'} · ${esc(new Date(e.datetime).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }))}</h2>
    <table>${f('source', 'Herkunft')}${f('quality', 'Qualität')}${f('protocol', 'Protokoll')}${f('posture', 'Lage')}${f('context', 'Kontext')}${f('hr_bpm', 'Puls', ' /min')}${f('rmssd_ms', 'RMSSD', ' ms')}${f('sdnn_ms', 'SDNN', ' ms')}
    ${f('lf_ms2', 'LF', ' ms²')}${f('hf_ms2', 'HF', ' ms²')}${f('lf_hf', 'LF/HF')}${f('stressindex', 'Stressindex')}${f('extra_beats', 'Extraschläge')}${f('stand_rise_bpm', 'Anstieg im Stehtest', ' /min')}${f('garmin_night_hrv_ms', 'Garmin-Nacht-HRV', ' ms')}${f('wellbeing_0_10', 'Befinden')}${f('note', 'Notiz')}</table>
    <p class="small muted">Einträge ohne Rohdaten werden im Verlauf hohl dargestellt und standardmäßig nicht in den persönlichen Normalbereich eingerechnet.</p>
    <div class="btns"><button data-act="delete" class="secondary">Löschen</button></div></div>`;
  $('result').onclick = async (ev) => {
    if (ev.target.closest('[data-act]')?.dataset.act !== 'delete') return;
    if (!confirm('Eintrag in den Papierkorb verschieben?')) return;
    e.deleted_at = new Date().toISOString(); await store.putEntry(e); await go('home');
  };
}

// ---------- Tageseintrag
function renderDay() { for (const id of ['day-garmin', 'day-wellbeing', 'day-note']) $(id).value = ''; }
$('day-entry').onclick = () => go('day');
$('day-save').onclick = async () => {
  const num = (v) => (v === '' ? null : Number(v));
  const e = {
    entry_id: 'day-' + crypto.randomUUID(), datetime: new Date().toISOString(), source: 'EKG-Logger (Tageseintrag)', quality: 'eigene Angabe', kind: 'day',
    protocol: null, posture: null, context: null, hr_bpm: null, rmssd_ms: null, sdnn_ms: null, lf_ms2: null, hf_ms2: null, lf_hf: null, stressindex: null,
    extra_beats: null, stand_rise_bpm: null, garmin_night_hrv_ms: num($('day-garmin').value), wellbeing_0_10: num($('day-wellbeing').value), note: $('day-note').value.trim() || null,
  };
  if (e.garmin_night_hrv_ms === null && e.wellbeing_0_10 === null && !e.note) { banner('Bitte mindestens einen Wert eintragen.'); return; }
  await store.putEntry(e);
  banner('Tageseintrag gespeichert.');
  await go('home');
};

// ---------- Verlauf
async function renderHistory() {
  const { rows } = await loadRows();
  const pr = $('f-protocol').value;
  const sel = pr === 'tag' ? rows.filter((r) => r.kind === 'day') : filterRows(rows, { protocol: pr, lage: $('f-lage').value, kontext: $('f-kontext').value, withSummaries: $('f-summaries').checked });
  $('history').innerHTML = historyHtml(sel, { includeSummaries: $('f-summaries').checked });
}
for (const id of ['f-protocol', 'f-lage', 'f-kontext', 'f-summaries']) $(id).onchange = renderHistory;

// ---------- Import
async function startImport(files, { firstStart = false } = {}) {
  if (!files?.length) return;
  show('import');
  const body = $('import-body'), prog = $('import-progress');
  body.innerHTML = '<p>Dateien werden geprüft …</p>'; prog.hidden = false; prog.value = 0;
  let pv;
  try { pv = await importer.inspect([...files], (i, n) => { prog.value = i / n; }); }
  catch (e) { body.innerHTML = `<p class="warn">${esc(e.message)}</p><button data-go="home">Zurück</button>`; prog.hidden = true; return; }
  prog.hidden = true;
  const range = pv.range ? `${pv.range[0].toLocaleDateString('de-DE')} bis ${pv.range[1].toLocaleDateString('de-DE')}` : '–';
  const dupR = pv.recordings.length - pv.newRecordings.length, dupE = pv.entries.length - pv.newEntries.length;
  body.innerHTML = `<table>
    <tr><td>Aufnahmen mit Rohdaten</td><td class=n>${pv.recordings.length}</td><td>davon neu ${pv.newRecordings.length}${dupR ? `, ${dupR} schon vorhanden (werden übersprungen)` : ''}</td></tr>
    <tr><td>Einträge ohne Rohdaten</td><td class=n>${pv.entries.length}</td><td>davon neu ${pv.newEntries.length}${dupE ? `, ${dupE} schon vorhanden` : ''}</td></tr>
    <tr><td>Zeitraum</td><td colspan=2>${range}</td></tr></table>
    ${pv.errors.length ? `<p class="warn">Probleme (diese Teile werden nicht übernommen):</p><ul class="small">${pv.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}
    <p class="small muted">Bestehende Daten werden nie überschrieben. Nach dem Import werden alle neuen Aufnahmen ausgewertet.</p>
    <div class="btns"><button id="import-go"${pv.newRecordings.length + pv.newEntries.length ? '' : ' disabled'}>Importieren</button><button id="import-cancel" class="secondary">Abbrechen</button></div>`;
  $('import-cancel').onclick = () => go(firstStart ? 'welcome' : 'more');
  $('import-go').onclick = async () => {
    $('import-go').disabled = true;
    const res = await importer.apply(pv, { applySettings: firstStart });
    await store.setSetting('welcomed', true);
    await loadSettings();
    body.innerHTML = `<p>${res.recordings} Aufnahmen und ${res.entries} Einträge übernommen. Auswertung läuft …</p><p id="import-ana" class="small"></p>`;
    prog.hidden = false; prog.value = 0;
    await analyzer.ensureAll((d, n) => { prog.value = n ? d / n : 1; $('import-ana').textContent = `${d} von ${n} ausgewertet`; });
    prog.hidden = true;
    body.innerHTML += '<div class="btns"><button data-go="history">Zum Verlauf</button><button data-go="home" class="secondary">Zur Startseite</button></div>';
  };
}
$('welcome-file').onchange = (e) => startImport(e.target.files, { firstStart: true });
$('import-file').onchange = (e) => startImport(e.target.files);
$('welcome-empty').onclick = async () => { await store.setSetting('welcomed', true); go('home'); };

// ---------- Mehr
async function renderMore() {
  $('set-settle').value = S.settle; $('set-blind').checked = !!S.blind; $('set-autobackup').checked = !!S.autoBackup;
  $('chat-n').value = String(S.chatN);
  $('set-hrlimit').value = S.hrLimit ?? ''; $('set-age').value = S.age ?? '';
  await renderHrRules();
  $('app-version').textContent = APP_VERSION; $('analysis-version').textContent = ANALYSIS_VERSION;
  for (const k of ['pac', 'pvc', 'slow', 'contact', 'drop']) $('demo-' + k).checked = !!S.demoOpts[k];
  $('backup-dir').hidden = !('showDirectoryPicker' in window);
  const last = await store.getSetting('lastFullBackup'), auto = await store.getSetting('lastAutoBackup');
  $('backup-status').textContent = `Letztes Vollbackup: ${last ? new Date(last).toLocaleString('de-DE') : 'noch keins'}. ` +
    (auto ? `Letztes automatisches Backup: ${new Date(auto.at).toLocaleString('de-DE')} (${auto.how}).` : '') +
    ((await store.getSetting('backupDir')) ? ' Backup-Ordner gewählt.' : '');
  let st = '';
  try {
    const persisted = await navigator.storage?.persisted?.();
    const est = await navigator.storage?.estimate?.();
    st = `Dauerhafte Speicherung: ${persisted ? 'gewährt' : 'nicht gewährt (der Browser darf bei Platzmangel löschen; App installieren hilft)'}.`;
    if (est) st += ` Belegt: ${(est.usage / 1048576).toFixed(1)} MB von etwa ${(est.quota / 1073741824).toFixed(1)} GB.`;
  } catch { /* egal */ }
  const metas = await store.allMeta(), entries = await store.allEntries();
  st += ` ${metas.filter((m) => !m.deleted_at).length} Aufnahmen, ${entries.filter((e) => !e.deleted_at).length} Einträge ohne Rohdaten.`;
  $('storage-info').textContent = st;
}
$('set-settle').onchange = async () => { S.settle = Math.max(0, Math.min(120, Math.round(+$('set-settle').value || 0))); $('set-settle').value = S.settle; await store.setSetting('settle', S.settle); };
$('set-blind').onchange = async () => { S.blind = $('set-blind').checked; await store.setSetting('blind', S.blind); };
/** Zwei Faustregeln als Hilfe, keine davon vorgewählt */
async function renderHrRules() {
  const { rows } = await loadRows();
  const rest = rows.filter((r) => r.kind === 'rec' && r.protocol === 'ruhe' && r.lage === 'liegend' && Number.isFinite(r.puls)).slice(-5);
  const rhr = rest.length ? rest.reduce((a, r) => a + r.puls, 0) / rest.length : null;
  const age = Number(S.age) > 0 ? Number(S.age) : null;
  const a = rhr ? Math.round(rhr + 15) : null, b = age ? Math.round(0.55 * (220 - age)) : null;
  $('hrlimit-rules').innerHTML = 'Faustregeln zur Orientierung: ' +
    (a ? `Ruhepuls + 15 = <b>${a}</b> (Ruhepuls ${fmt(rhr)} aus ${rest.length} liegenden Ruhemessungen) <button type="button" class="secondary small-btn" data-hr="${a}">übernehmen</button>` : 'Ruhepuls + 15 (noch keine liegende Ruhemessung)') +
    ' · ' + (b ? `55 % von (220 − Alter) = <b>${b}</b> <button type="button" class="secondary small-btn" data-hr="${b}">übernehmen</button>` : '55 % von (220 − Alter) (Alter eintragen)');
}
async function setHrLimit(v) {
  const n = Math.round(Number(v));
  S.hrLimit = n >= 60 && n <= 200 ? n : null; $('set-hrlimit').value = S.hrLimit ?? '';
  await store.setSetting('hrLimit', S.hrLimit);
}
$('set-hrlimit').onchange = () => setHrLimit($('set-hrlimit').value);
$('hrlimit-rules').onclick = (e) => { const b = e.target.closest('[data-hr]'); if (b) setHrLimit(b.dataset.hr); };
$('set-age').onchange = async () => { const n = Math.round(+$('set-age').value); S.age = n >= 10 && n <= 110 ? n : null; $('set-age').value = S.age ?? ''; await store.setSetting('age', S.age); renderHrRules(); };
$('set-autobackup').onchange = async () => { S.autoBackup = $('set-autobackup').checked; await store.setSetting('autoBackup', S.autoBackup); };
$('chat-n').onchange = async () => { S.chatN = +$('chat-n').value; await store.setSetting('chatN', S.chatN); };
for (const k of ['pac', 'pvc', 'slow', 'contact', 'drop']) $('demo-' + k).onchange = async () => { S.demoOpts = { ...S.demoOpts, [k]: $('demo-' + k).checked }; await store.setSetting('demoOpts', S.demoOpts); };

async function fullBackup(share) {
  banner('Vollbackup wird erstellt …');
  const { blob, count, entries } = await backup.buildBackup();
  const name = backup.fullBackupName();
  if (share) await offerShare(blob, name); else backup.download(blob, name);
  await store.setSetting('lastFullBackup', new Date().toISOString());
  banner(`Vollbackup mit ${count} Aufnahmen und ${entries} Einträgen (${(blob.size / 1048576).toFixed(1)} MB) erstellt.`);
  renderMore();
}
$('full-backup').onclick = () => fullBackup(true).catch((e) => log(e.message));
$('full-backup-dl').onclick = () => fullBackup(false).catch((e) => log(e.message));
$('backup-dir').onclick = async () => {
  try { const h = await window.showDirectoryPicker({ id: 'hrv-backup', mode: 'readwrite' }); await store.setSetting('backupDir', h); renderMore(); }
  catch (e) { if (e.name !== 'AbortError') log(e.message); }
};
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
  const md = shortMarkdown(rows.filter((r) => r.protocol !== 'uebung'));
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

// ---------- Papierkorb
async function renderTrash() {
  const metas = (await store.allMeta()).filter((m) => m.deleted_at);
  const entries = (await store.allEntries()).filter((e) => e.deleted_at);
  const items = [...metas.map((m) => ({ id: m.id, kind: 'rec', time: Date.parse(m.started), label: PROTOCOLS[m.protocol] || 'Aufnahme', deleted_at: m.deleted_at })),
    ...entries.map((e) => ({ id: e.entry_id, kind: 'entry', time: Date.parse(e.datetime), label: e.kind === 'day' ? 'Tageseintrag' : 'Eintrag ohne Rohdaten', deleted_at: e.deleted_at }))]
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
async function loadSettings() { Object.assign(S, DEFAULTS, Object.fromEntries(Object.entries(await store.allSettings()).filter(([k]) => k in DEFAULTS))); }
store.onNotice((m) => banner(m));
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
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js');
  // fehlende oder veraltete Auswertungen im Hintergrund nachholen
  analyzer.ensureAll((d, n) => { if (n) banner(d < n ? `Werte Aufnahmen aus (Auswertung ${ANALYSIS_VERSION}): ${d} von ${n} …` : ''); })
    .catch((e) => console.warn(e));
})();

window.__ekg = { get rec() { return rec; }, get dev() { return dev; }, stopRecording, store, recordingZipBytes, analyzer, backup, importer, estimateFs, fmt };
window.__ekgReady = true; // Startprüfung (boot-check.js): Programm vollständig geladen
