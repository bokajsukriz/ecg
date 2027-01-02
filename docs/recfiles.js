// Dateien einer Aufnahme im Einzelexport-Format (KardioAS-kompatibel, lesbar für kardio_report.py).
// Eigene Aufnahmen werden aus den gespeicherten Datenblöcken gebaut, importierte aus dem unveränderten
// Original-ZIP. Nachträgliche Angaben (meta.patch) werden nur in study_meta.json ergänzt bzw. ersetzt.
import * as store from './store.js';
import { ECG_FS } from './ble.js';
import { makeZipAsync, readZip } from './zip.js';

export const APP = 'EKG-Logger', APP_VERSION = '3.47.0';
/** Felder, die nachträglich änderbar sind (Schlüssel wie in study_meta.json) */
export const PATCH_KEYS = ['posture', 'context', 'note', 'wellbeing_0_10', 'garmin_night_hrv_ms', 'symptoms', 'meal_last_2h', 'caffeine', 'route',
  'stand_symptoms_before', 'stand_symptoms_during', 'stand_symptoms_after'];
/** eigene Karte beim Stehtest, nicht im allgemeinen Formular */
export const STAND_PATCH_KEYS = PATCH_KEYS.filter((k) => k.startsWith('stand_symptoms_'));

const csvq = (s) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
const enc = new TextEncoder(), dec = new TextDecoder();

/** Dateiname für den Einzelexport */
export function exportName(meta) {
  return `ekg_${String(meta.started).slice(0, 19).replace(/[:T]/g, '-')}_${String(meta.id).slice(0, 8)}.zip`;
}

function ownFiles(meta, chunks) {
  chunks.sort((a, b) => a.n - b.n);
  const ecg = ['time_s\tecg_uV'], pk = ['first_sequence,frame_samples,saved_samples,polar_timestamp_ns,missing_before,arrival_ms'];
  const rr = [`# ${APP} ${APP_VERSION}`, `# generated=${meta.started}`, `# planned_duration_s=${meta.planned || 'unbegrenzt'}`,
    'index,t_ms,rr_raw,rr_ms,hr_bpm,flags,contact_supported,contact_detected,arrival_ms'];
  const mk = ['t_ms,ecg_sample,ecg_time_s,label,uncertain'];
  const by = ['t_s,x,y,z'];
  let nS = 0, nRr = 0;
  for (const c of chunks) {
    for (const f of c.frames) {
      for (let i = 0; i < f.s.length; i++) ecg.push(`${((f.seq + i) / ECG_FS).toFixed(6)}\t${f.s[i]}`);
      pk.push(`${f.seq},${f.s.length},${f.s.length},${f.ts},${f.miss},${f.arr.toFixed(3)}`);
      nS += f.s.length;
    }
    for (const b of c.belly || []) by.push(b.join(','));
    for (const r of c.rr) { rr.push(r.join(',')); nRr++; }
    for (const m of c.markers) mk.push(`${m.t_ms},${m.ecg_sample},${(m.ecg_sample / (meta.fsEst || ECG_FS)).toFixed(3)},${csvq(m.label)},${m.uncertain ? 1 : 0}`);
  }
  const p = meta.patch || {};
  const study = {
    app: APP, app_version: meta.appVersion || APP_VERSION, study_id: meta.id, study_datetime: meta.started,
    planned_duration_seconds: meta.planned || null, actual_duration_seconds: Math.round(meta.duration),
    rr_count: nRr, ecg_sample_count: nS, ecg_sampling_rate_hz: ECG_FS, ecg_raw_path: 'ecg_raw.tsv',
    ble_ecg_sequence_gaps: meta.gaps, missing_ecg_samples: meta.missingSamples, duplicate_ecg_packets: meta.duplicates,
    recording_reason: meta.status, transport: 'Web Bluetooth LE', device_name: meta.device, device_battery: meta.battery,
    disconnects: meta.disconnects, reconnects: meta.reconnects, note: p.note ?? meta.note ?? '', markers: mk.length - 1,
    rr_source: 'Bluetooth Heart Rate Measurement (0x2A37)', ecg_source: 'PMD raw single-channel ECG',
    rr_processing: 'none; first RR notification excluded at recording boundary; t_ms cumulative RR, not synchronized to ECG',
    ecg_timing: 'nominal 130 Hz sequence with timestamp-derived gaps; original packet timestamps (ns since 2000-01-01, last sample of frame) in ecg_packets.csv',
    warnings: meta.warnings,
    // ab Version 2 (nur ergänzt)
    source: APP,
    ...(meta.protocol ? { protocol: meta.protocol } : {}),
    ...(meta.settle != null ? { settle_seconds: meta.settle } : {}),
    ...(meta.standAt != null ? { stand_at_seconds: meta.standAt } : {}),
    ...(meta.fsEst ? { ecg_sampling_rate_estimated_hz: meta.fsEst } : {}),
    ...(meta.background?.length ? { background_events: meta.background } : {}),
    ...(meta.protocol === 'gehen' ? {
      walk_end_seconds: meta.walkEnd ?? null, recovery_posture: meta.recoveryPosture || null,
      ...(meta.hrLimit ? { hr_limit_bpm: meta.hrLimit } : {}), ...(meta.plannedWalk ? { planned_walk_seconds: meta.plannedWalk } : {}),
    } : {}),
    ...(meta.protocol === 'aktivitaet' && meta.hrLimit ? { hr_limit_bpm: meta.hrLimit } : {}),
    // ab App 2.1 (nur ergänzt): Messmodus der App, Art der Aktivität, Atemmuster
    ...(meta.mode ? { mode: meta.mode } : {}),
    ...(meta.activity ? { activity: meta.activity } : {}),
    ...(meta.breathing ? { breathing_pattern: meta.breathing } : {}),
    ...(meta.settleSkipped ? { settle_skipped: true } : {}),
    ...(meta.standAbort ? { stand_abort: meta.standAbort } : {}),
    ...(meta.standMethod ? { stand_detection: meta.standMethod } : {}),
    ...(meta.bp?.length ? { orthostatic_bp: meta.bp.map((b) => ({ min: b.min, sys: b.sys, dia: b.dia, label: b.label, t_s: b.t })) } : {}),
    // ab App 2.2: Wanduhr-Dauer (actual_duration_seconds ist Gurtzeit: EKG-Samples / geschätzte Rate)
    ...(meta.wallDuration != null ? { wall_duration_seconds: Math.round(meta.wallDuration * 10) / 10, time_base: 'strap' } : {}),
    ...(meta.pacerInhale ? { pacer_inhale_s: meta.pacerInhale, pacer_exhale_s: meta.pacerExhale, pacer_start_seconds: meta.pacerStart ?? null } : {}),
    // ab App 3.8: Resonanztest, Tempi mit Beginn und Ende auf der RR-Achse
    ...(meta.resonance ? { resonance: meta.resonance } : {}),
    // ab App 3.42: Handy-Vergleich im Sitzen, Teile mit Beginn und Ende auf der RR-Achse
    ...(meta.compare ? { phone_compare: meta.compare } : {}),
    // ab App 3.48: Handy auf dem Bauch, Beginn und Ende des Takts auf der Uhr von belly.csv
    ...(meta.belly?.start_s != null ? { belly: meta.belly } : {}),
    ...(meta.alpha1Threshold ? { alpha1_threshold: meta.alpha1Threshold, alpha1_alert: !!meta.alpha1Alert } : {}),
    // ab App 3.25: EKG-Aufnahme, Sekunden mit Bewegung (Beschleunigungssensor) als [von, bis)
    ...(meta.motion?.length ? { motion_seconds: meta.motion } : {}),
    ...(meta.capture ? { capture_from_live_buffer: true } : {}),
    ...(meta.demo ? { synthetic: true, demo: true } : {}),
  };
  for (const k of PATCH_KEYS) if (k !== 'note' && p[k] !== undefined && p[k] !== null && p[k] !== '') study[k] = p[k];
  return [
    { name: 'ecg_raw.tsv', data: ecg.join('\n') + '\n' },
    { name: 'rr_raw.csv', data: rr.join('\n') + '\n' },
    { name: 'ecg_packets.csv', data: pk.join('\n') + '\n' },
    { name: 'markers.csv', data: mk.join('\n') + '\n' },
    ...(by.length > 1 ? [{ name: 'belly.csv', data: by.join('\n') + '\n' }] : []), // Handy auf dem Bauch: Beschleunigung in m/s², Zeit ab Aufnahmebeginn (Uhr des Handys)
    { name: 'study_meta.json', data: JSON.stringify(study, null, 2) },
  ];
}

function patchStudyMeta(bytes, patch) {
  const m = JSON.parse(dec.decode(bytes).replace(/^﻿/, ''));
  for (const [k, v] of Object.entries(patch || {})) if (PATCH_KEYS.includes(k)) m[k] = v;
  return enc.encode(JSON.stringify(m, null, 1));
}
const hasPatch = (meta) => meta.patch && Object.keys(meta.patch).length > 0;

/** [{ name, data: string|Uint8Array }] */
export async function recordingFiles(meta) {
  if (meta.kind === 'import') {
    const b = await store.getBlob(meta.id);
    if (!b) throw new Error('Rohdaten der importierten Aufnahme fehlen');
    const z = await readZip(b.zip);
    const out = [];
    for (const [name, f] of z) {
      let data = await f.read();
      if (name.split('/').pop() === 'study_meta.json' && hasPatch(meta)) data = patchStudyMeta(data, meta.patch);
      out.push({ name, data });
    }
    return out;
  }
  return ownFiles(meta, await store.getChunks(meta.id));
}

/** ZIP-Bytes der Einzelaufnahme; importierte ohne Änderungen bytegleich zum Original */
export async function recordingZipBytes(meta) {
  if (meta.kind === 'import' && !hasPatch(meta)) return (await store.getBlob(meta.id)).zip;
  const files = await recordingFiles(meta);
  return new Uint8Array(await (await makeZipAsync(files)).arrayBuffer());
}

/** Dateien als Map für den Worker (Bytes) */
export async function recordingFileMap(meta) {
  const files = await recordingFiles(meta);
  return Object.fromEntries(files.map((f) => [f.name, typeof f.data === 'string' ? enc.encode(f.data) : f.data]));
}

/** Aktuell gültige Angaben (study_meta.json inkl. Änderungen) für das Formular */
export async function effectiveContext(meta) {
  if (meta.kind !== 'import') return { note: meta.note || '', ...(meta.patch || {}) };
  const files = await recordingFiles(meta);
  const f = files.find((x) => x.name.split('/').pop() === 'study_meta.json');
  const m = JSON.parse((typeof f.data === 'string' ? f.data : dec.decode(f.data)).replace(/^﻿/, ''));
  return Object.fromEntries(PATCH_KEYS.map((k) => [k, m[k] ?? null]));
}
