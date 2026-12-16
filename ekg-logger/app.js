import { PolarH10, DemoH10, ECG_FS } from './ble.js';
import * as store from './store.js';
import { makeZip } from './zip.js';

const APP = 'EKG-Logger', APP_VERSION = '1.0.0';
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
let dev = null, rec = null, wakeLock = null;

// ---------- Live-Anzeige ----------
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
  if (!dirty) return; dirty = false;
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
    const gap = ((i - wpos + ring.length) % ring.length) < 8; // Lücke vor dem Schreibcursor
    const v = ring[i];
    if (gap || Number.isNaN(v)) { pen = false; continue; }
    const x = (i / ring.length) * w, y = Y(Math.max(ymin, Math.min(ymax, v)));
    pen ? g.lineTo(x, y) : g.moveTo(x, y); pen = true;
  }
  g.stroke();
}
requestAnimationFrame(draw);

// ---------- Geräte-Ereignisse ----------
const handlers = {
  status: (t) => { $('status').textContent = t; },
  battery: (b) => { $('battery').textContent = `Akku ${b} %`; },
  connected: () => setConnected(true),
  disconnected: () => { setConnected(false); if (rec) rec.meta.disconnects++; },
  reconnected: () => {
    if (!rec) return;
    rec.meta.reconnects++;
    rec.meta.warnings.push(`Neu verbunden ab RR-Index ${rec.rrIndex} / EKG-Sample ${rec.seq}: RR-Zeitachse (t_ms) ab hier nicht lückenlos`);
  },
  error: (e) => log(e.message),
  ecg: (f, arrival) => { pushLive(f.samples); if (rec) recordEcg(f, arrival); },
  hr: (m, arrival) => {
    $('hr').textContent = m.hr || '–';
    if (m.rr.length) $('rr').textContent = `${(m.rr.at(-1) / 1.024).toFixed(0)} ms`;
    const c = $('contact');
    c.textContent = m.contactSupported ? (m.contactDetected ? 'Hautkontakt ✓' : 'kein Hautkontakt!') : '';
    c.className = m.contactSupported && !m.contactDetected ? 'warn' : '';
    if (rec) recordHr(m, arrival);
  },
};

function setConnected(on) {
  $('connect').hidden = on; $('demo').hidden = on; $('disconnect').hidden = !on;
  $('start').disabled = !on || !!rec;
}

$('connect').onclick = async () => {
  try { dev = new PolarH10(handlers); await dev.connect(); }
  catch (e) { handlers.status(e.name === 'NotFoundError' ? 'Keine Auswahl getroffen.' : `Fehler: ${e.message}`); dev = null; }
};
$('demo').onclick = async () => { dev = new DemoH10(handlers, { dropFrameEvery: +params.get('demoDrop') || 0 }); await dev.connect(); };
$('disconnect').onclick = async () => { if (rec) await stopRecording('stopped'); await dev?.disconnect(); dev = null; setConnected(false); };

// ---------- Aufnahme ----------
const FLUSH_MS = 3000;
async function startRecording() {
  const planned = +$('duration').value;
  const now = new Date();
  rec = {
    t0: performance.now(), seq: 0, lastTs: null, chunkN: 0, frames: [], rr: [], markers: [],
    rrIndex: 0, tCum: 0, skipFirstRr: true, lastFlush: performance.now(),
    meta: {
      id: crypto.randomUUID(), started: now.toISOString(), planned, status: 'recording', device: dev.name,
      note: $('note').value.trim(), samples: 0, rrCount: 0, gaps: 0, missingSamples: 0, duplicates: 0,
      disconnects: 0, reconnects: 0, markers: 0, duration: 0, battery: $('battery').textContent, warnings: [],
    },
  };
  await store.putMeta(rec.meta);
  await requestWakeLock();
  $('start').disabled = true; $('stop').disabled = false; $('mark').disabled = false;
  rec.timer = setInterval(tickRecording, 250);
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
  rec.frames.push({ seq: rec.seq, ts: f.ts.toString(), miss, arr: +(arrival - rec.t0).toFixed(1), s: f.samples });
  rec.seq += n; rec.meta.samples += n;
}

function recordHr(m, arrival) {
  if (rec.skipFirstRr) { rec.skipFirstRr = false; return; } // erste Notification kann RR von vor dem Start enthalten
  for (const raw of m.rr) {
    const ms = raw / 1.024; rec.tCum += ms;
    rec.rr.push([rec.rrIndex++, Math.round(rec.tCum), raw, ms.toFixed(2), m.hr, '0x' + m.flags.toString(16).padStart(2, '0'),
      m.contactSupported, m.contactDetected, (arrival - rec.t0).toFixed(1)]);
  }
  rec.meta.rrCount = rec.rrIndex;
}

async function flush() {
  if (!rec || (!rec.frames.length && !rec.rr.length && !rec.markers.length)) return;
  const c = { recId: rec.meta.id, n: rec.chunkN++, frames: rec.frames, rr: rec.rr, markers: rec.markers };
  rec.frames = []; rec.rr = []; rec.markers = [];
  rec.meta.duration = (performance.now() - rec.t0) / 1000;
  await store.putChunk(c); await store.putMeta(rec.meta);
}

async function tickRecording() {
  const el = (performance.now() - rec.t0) / 1000, p = rec.meta.planned;
  $('elapsed').textContent = fmtDur(el) + (p ? ` / ${fmtDur(p)}` : '');
  $('progress').value = p ? Math.min(1, el / p) : 0;
  $('recinfo').textContent = `${rec.meta.samples} EKG-Samples · ${rec.meta.rrCount} RR · Lücken ${rec.meta.gaps} · Markierungen ${rec.meta.markers}`;
  if (performance.now() - rec.lastFlush > FLUSH_MS && !rec.flushing) {
    rec.lastFlush = performance.now(); rec.flushing = true;
    try { await flush(); } catch (e) { log('Speichern fehlgeschlagen: ' + e.message); } finally { if (rec) rec.flushing = false; }
  }
  if (p && el >= p) await stopRecording('completed');
}

async function stopRecording(reason) {
  if (!rec) return;
  const r = rec; clearInterval(r.timer);
  while (r.flushing) await new Promise((res) => setTimeout(res, 50));
  r.meta.duration = (performance.now() - r.t0) / 1000;
  r.meta.status = reason;
  await flush(); await store.putMeta(r.meta);
  rec = null;
  wakeLock?.release().catch(() => {}); wakeLock = null;
  $('stop').disabled = true; $('mark').disabled = true; $('start').disabled = !dev;
  $('elapsed').textContent = 'Aufnahme gespeichert'; $('progress').value = 0;
  await renderList();
}

$('start').onclick = startRecording;
$('stop').onclick = () => stopRecording('stopped');
$('mark').onclick = () => {
  if (!rec) return;
  const label = $('marklabel').value.trim() || 'Markierung';
  rec.markers.push({ t_ms: Math.round(performance.now() - rec.t0), ecg_sample: rec.seq, label });
  rec.meta.markers++; $('marklabel').value = '';
  navigator.vibrate?.(60);
};

// ---------- Export ----------
const csvq = (s) => /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
async function exportRec(meta) {
  const chunks = (await store.getChunks(meta.id)).sort((a, b) => a.n - b.n);
  const ecg = ['time_s\tecg_uV'], pk = ['first_sequence,frame_samples,saved_samples,polar_timestamp_ns,missing_before,arrival_ms'];
  const rr = [`# ${APP} ${APP_VERSION}`, `# generated=${meta.started}`, `# planned_duration_s=${meta.planned || 'unbegrenzt'}`,
    'index,t_ms,rr_raw,rr_ms,hr_bpm,flags,contact_supported,contact_detected,arrival_ms'];
  const mk = ['t_ms,ecg_sample,ecg_time_s,label'];
  let nS = 0;
  for (const c of chunks) {
    for (const f of c.frames) {
      for (let i = 0; i < f.s.length; i++) ecg.push(`${((f.seq + i) / ECG_FS).toFixed(6)}\t${f.s[i]}`);
      pk.push(`${f.seq},${f.s.length},${f.s.length},${f.ts},${f.miss},${f.arr.toFixed(3)}`);
      nS += f.s.length;
    }
    for (const r of c.rr) rr.push(r.join(','));
    for (const m of c.markers) mk.push(`${m.t_ms},${m.ecg_sample},${(m.ecg_sample / ECG_FS).toFixed(3)},${csvq(m.label)}`);
  }
  const study = {
    app: APP, app_version: APP_VERSION, study_id: meta.id, study_datetime: meta.started,
    planned_duration_seconds: meta.planned || null, actual_duration_seconds: Math.round(meta.duration),
    rr_count: rr.length - 4, ecg_sample_count: nS, ecg_sampling_rate_hz: ECG_FS, ecg_raw_path: 'ecg_raw.tsv',
    ble_ecg_sequence_gaps: meta.gaps, missing_ecg_samples: meta.missingSamples, duplicate_ecg_packets: meta.duplicates,
    recording_reason: meta.status, transport: 'Web Bluetooth LE', device_name: meta.device, device_battery: meta.battery,
    disconnects: meta.disconnects, reconnects: meta.reconnects, note: meta.note, markers: mk.length - 1,
    rr_source: 'Bluetooth Heart Rate Measurement (0x2A37)', ecg_source: 'PMD raw single-channel ECG',
    rr_processing: 'none; first RR notification excluded at recording boundary; t_ms cumulative RR, not synchronized to ECG',
    ecg_timing: 'nominal 130 Hz sequence with timestamp-derived gaps; original packet timestamps (ns since 2000-01-01, last sample of frame) in ecg_packets.csv',
    warnings: meta.warnings,
  };
  const zip = makeZip([
    { name: 'ecg_raw.tsv', data: ecg.join('\n') + '\n' },
    { name: 'rr_raw.csv', data: rr.join('\n') + '\n' },
    { name: 'ecg_packets.csv', data: pk.join('\n') + '\n' },
    { name: 'markers.csv', data: mk.join('\n') + '\n' },
    { name: 'study_meta.json', data: JSON.stringify(study, null, 2) },
  ]);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(zip);
  a.download = `ekg_${meta.started.slice(0, 19).replace(/[:T]/g, '-')}_${meta.id.slice(0, 8)}.zip`;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

// ---------- Liste ----------
const STATUS = { completed: 'vollständig', stopped: 'manuell beendet', interrupted: 'unterbrochen', recording: 'läuft' };
function fmtDur(s) { s = Math.round(s); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
async function renderList() {
  const list = (await store.allMeta()).sort((a, b) => b.started.localeCompare(a.started));
  const ul = $('list'); ul.replaceChildren();
  if (!list.length) { ul.innerHTML = '<li class="muted">Noch keine Aufnahmen.</li>'; return; }
  for (const m of list) {
    const li = document.createElement('li');
    const d = new Date(m.started);
    li.innerHTML = `<div><b>${d.toLocaleDateString('de-DE')} ${d.toLocaleTimeString('de-DE')}</b> · ${fmtDur(m.duration)} · ${STATUS[m.status] ?? m.status}
      <div class="muted small">${m.samples} Samples · ${m.rrCount} RR · Lücken ${m.gaps} · Markierungen ${m.markers}${m.note ? ' · ' : ''}<span class="note"></span></div></div>
      <div class="btns"><button class="exp">ZIP</button><button class="del secondary">Löschen</button></div>`;
    li.querySelector('.note').textContent = m.note || '';
    li.querySelector('.exp').onclick = () => exportRec(m).catch((e) => log('Export fehlgeschlagen: ' + e.message));
    li.querySelector('.exp').disabled = m.status === 'recording';
    li.querySelector('.del').onclick = async () => { if (confirm('Aufnahme endgültig löschen?')) { await store.deleteRec(m.id); renderList(); } };
    ul.append(li);
  }
}

function log(msg) { const p = $('log'); p.hidden = false; p.textContent = msg; console.warn(msg); }

// ---------- Start ----------
(async () => {
  if (!navigator.bluetooth) {
    $('connect').disabled = true;
    $('nobt').hidden = false;
  }
  for (const m of await store.allMeta()) if (m.status === 'recording') { m.status = 'interrupted'; m.warnings.push('Seite wurde während der Aufnahme geschlossen'); await store.putMeta(m); }
  navigator.storage?.persist?.();
  await renderList();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js');
})();
async function requestWakeLock() {
  try {
    wakeLock = (await navigator.wakeLock?.request('screen')) ?? null;
    wakeLock?.addEventListener('release', () => { wakeLock = null; });
  } catch { /* optional, z. B. Energiesparmodus */ }
}
// Wake Lock fällt beim Verlassen der Seite weg → bei Rückkehr erneut anfordern
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && rec && !wakeLock) requestWakeLock(); });
window.addEventListener('beforeunload', (e) => { if (rec) { e.preventDefault(); e.returnValue = ''; } });
window.__ekg = { get rec() { return rec; }, stopRecording, exportRec, store };
