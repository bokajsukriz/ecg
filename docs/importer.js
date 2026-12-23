// Import: Backup-Container (IMPORT_FORMAT.md), einzelne Aufnahme-ZIPs (KardioAS/EKG-Logger) und eigene Vollbackups.
// Ablauf: inspect() erstellt eine Vorschau (nichts wird geschrieben), apply() übernimmt nur Neues.
import * as store from './store.js';
import { readZip, findByBase, sha256Hex } from './zip.js';
import { parseCsv } from './analysis/parse.js';
import { SETTINGS_FORMAT, parseSettings, mergeSettings, emptySettings } from './prefs.js';
import { SURVEY_COLS, SURVEY_NUM_COLS, SURVEY_KINDS, W_FIELDS, parseW } from './survey.js';

const dec = new TextDecoder();
const text = (u8) => dec.decode(u8).replace(/^﻿/, '');
export const SUMMARY_COLS = ['entry_id', 'datetime', 'source', 'quality', 'protocol', 'posture', 'context', 'hr_bpm',
  'rmssd_ms', 'sdnn_ms', 'lf_ms2', 'hf_ms2', 'lf_hf', 'stressindex', 'extra_beats', 'stand_rise_bpm', 'garmin_night_hrv_ms',
  'wellbeing_0_10', 'note', 'walk_hr_steady_bpm', 'walk_hrr60_bpm', 'route', 'symptoms', 'activities', 'steps', 'garmin_stress',
  ...SURVEY_COLS];
const NUM_COLS = new Set(['hr_bpm', 'rmssd_ms', 'sdnn_ms', 'lf_ms2', 'hf_ms2', 'lf_hf', 'stressindex', 'extra_beats', 'stand_rise_bpm', 'garmin_night_hrv_ms', 'wellbeing_0_10', 'walk_hr_steady_bpm', 'walk_hrr60_bpm', 'steps', 'garmin_stress', ...SURVEY_NUM_COLS]);
const W_SET = new Set(W_FIELDS);

/** summaries.csv → Einträge */
export function parseSummaries(u8) {
  const t = parseCsv(text(u8), { comment: null });
  return t.rows.map((r) => {
    const e = {};
    t.header.forEach((h, j) => {
      const v = (r[j] ?? '').trim();
      e[h] = v === '' ? null : W_SET.has(h) ? parseW(v) : NUM_COLS.has(h) ? Number(v) : v;
    });
    e.kind = e.entry_kind === 'day' || SURVEY_KINDS.includes(e.entry_kind) ? e.entry_kind : 'summary';
    delete e.entry_kind;
    return e;
  }).filter((e) => e.entry_id);
}

async function inspectRecordingZip(bytes, label, expectSha) {
  const z = await readZip(bytes);
  const mf = findByBase(z, 'study_meta.json');
  if (!mf) throw new Error(`${label}: study_meta.json fehlt`);
  if (!findByBase(z, 'rr_raw.csv')) throw new Error(`${label}: rr_raw.csv fehlt`);
  const meta = JSON.parse(text(await mf.read()));
  if (!meta.study_id) throw new Error(`${label}: study_id fehlt`);
  if (!meta.study_datetime) throw new Error(`${label}: study_datetime fehlt`);
  if (expectSha) {
    const sha = await sha256Hex(bytes);
    if (sha !== expectSha) throw new Error(`${label}: Prüfsumme stimmt nicht`);
  }
  // alle Dateien einmal lesen: prüft CRC und Lesbarkeit
  for (const [, f] of z) await f.read();
  return { study_id: String(meta.study_id), datetime: meta.study_datetime, source: meta.source || meta.app || 'KardioAS', meta, bytes };
}

/**
 * Vorschau für ausgewählte Dateien (File/Blob mit .name).
 * → { recordings: [...], entries: [...], settings, errors: [], duplicates: {recordings, entries}, range: [von, bis] }
 */
export async function inspect(files, onProgress = () => {}) {
  const out = { recordings: [], entries: [], settings: null, prefs: null, errors: [], containers: 0, singles: 0, settingsOnly: 0 };
  let i = 0;
  for (const file of files) {
    onProgress(i++, files.length, file.name);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (/\.json$/i.test(file.name)) { out.prefs = parseSettings(text(bytes)); out.settingsOnly++; continue; }
      const z = await readZip(bytes);
      const man = z.get('manifest.json');
      if (man) {
        const m = JSON.parse(text(await man.read()));
        if (m.format !== 'hrv-backup') throw new Error(`${file.name}: unbekanntes Format ${m.format}`);
        if (m.format_version > 1) out.errors.push(`${file.name}: Formatversion ${m.format_version} ist neuer als diese App; unbekannte Teile werden übersprungen.`);
        out.containers++;
        let k = 0;
        for (const r of m.recordings || []) {
          onProgress(i - 1 + k++ / m.recordings.length, files.length, file.name);
          const f = z.get(r.file);
          if (!f) { out.errors.push(`${file.name}: ${r.file} fehlt`); continue; }
          try {
            const rec = await inspectRecordingZip(await f.read(), `${file.name}: ${r.file}`, r.sha256);
            if (r.study_id && String(r.study_id) !== rec.study_id) throw new Error(`${r.file}: study_id passt nicht zum Manifest`);
            out.recordings.push({ ...rec, source: r.source || rec.source });
          } catch (e) { out.errors.push(e.message); }
        }
        const sf = z.get(m.summaries || 'summaries.csv');
        if (sf) out.entries.push(...parseSummaries(await sf.read()));
        // settings.json: ab App 2.2 persönliche Einstellungen (hrv-settings); in älteren Backups der Bedienzustand der App
        const st = z.get(m.settings || 'settings.json');
        if (st) {
          try {
            const o = JSON.parse(text(await st.read()));
            if (o.format === SETTINGS_FORMAT) out.prefs = parseSettings(JSON.stringify(o)); else out.settings = o;
          } catch (e) { out.errors.push(`${file.name}: settings.json nicht lesbar (${e.message})`); }
        }
        const ap = z.get(m.app_settings || 'app_settings.json');
        if (ap) { try { out.settings = JSON.parse(text(await ap.read())); } catch { out.errors.push(`${file.name}: app_settings.json nicht lesbar`); } }
      } else if (findByBase(z, 'study_meta.json')) {
        out.singles++;
        out.recordings.push(await inspectRecordingZip(bytes, file.name));
      } else if (/\.csv$/i.test(file.name)) {
        out.entries.push(...parseSummaries(bytes));
      } else throw new Error(`${file.name}: weder Backup noch Aufnahme`);
    } catch (e) {
      if (/\.csv$/i.test(file.name) && /ZIP/.test(e.message)) {
        try { out.entries.push(...parseSummaries(new Uint8Array(await file.arrayBuffer()))); continue; } catch { /* unten melden */ }
      }
      out.errors.push(e.message);
    }
  }
  // Duplikate gegen Bestand und innerhalb der Auswahl
  const [metas, entries] = await Promise.all([store.allMeta(), store.allEntries()]);
  const haveR = new Set(metas.map((m) => String(m.id))), haveE = new Set(entries.map((e) => e.entry_id));
  for (const r of out.recordings) { r.duplicate = haveR.has(r.study_id); haveR.add(r.study_id); }
  for (const e of out.entries) { e.duplicate = haveE.has(e.entry_id); haveE.add(e.entry_id); }
  const dates = [...out.recordings.map((r) => r.datetime), ...out.entries.map((e) => e.datetime)].filter(Boolean).map((d) => new Date(d)).filter((d) => !isNaN(d));
  out.range = dates.length ? [new Date(Math.min(...dates)), new Date(Math.max(...dates))] : null;
  out.newRecordings = out.recordings.filter((r) => !r.duplicate);
  out.newEntries = out.entries.filter((e) => !e.duplicate);
  return out;
}

/** Datensätze einer Aufnahme aus der Vorschau: unverändertes Original-ZIP und Metadaten */
async function toRecords(r) {
  const m = r.meta;
  return {
    blob: { id: r.study_id, zip: r.bytes, sha256: await sha256Hex(r.bytes) },
    meta: {
      id: r.study_id, kind: 'import', source: r.source, started: new Date(r.datetime).toISOString(), status: m.recording_reason || 'completed',
      duration: Number(m.actual_duration_seconds) || 0, planned: Number(m.planned_duration_seconds) || 0, note: m.note || '',
      protocol: m.protocol || null, mode: m.mode || undefined, activity: m.activity || undefined, breathing: m.breathing_pattern || undefined, device: m.device_name || '', synthetic: m.synthetic === true, imported: new Date().toISOString(),
      gaps: m.ble_ecg_sequence_gaps || 0, rrCount: m.rr_count ?? null, samples: m.ecg_sample_count ?? null, warnings: m.warnings || [],
      patch: {},
    },
  };
}
const toEntry = ({ duplicate, ...clean }) => ({ ...clean, imported: new Date().toISOString() });

/** Übernimmt nur neue Aufnahmen und Einträge, ganz oder gar nicht; bestehende Daten werden nie überschrieben. */
export async function apply(preview, { applySettings = false } = {}) {
  const metas = [], blobs = [], entries = [];
  for (const r of preview.newRecordings) {
    if (await store.getMeta(r.study_id)) continue;
    const { blob, meta } = await toRecords(r);
    blobs.push(blob); metas.push(meta);
  }
  for (const e of preview.newEntries) if (!(await store.getEntry(e.entry_id))) entries.push(toEntry(e));
  await store.addAll({ metas, blobs, entries, settings: { ...(applySettings ? preview.settings : {}), welcomed: true } });
  return { recordings: preview.newRecordings.length, entries: preview.newEntries.length };
}

/** Nur ein vollständig lesbarer Backup-Container darf alles ersetzen */
export const canReplace = (preview) => preview.containers > 0 && !preview.errors.length && preview.recordings.length + preview.entries.length > 0;

/** Neu aufsetzen: löscht alle Messungen und Einträge und übernimmt den Stand des Backups samt Einstellungen – ganz oder gar nicht */
export async function replaceAll(preview) {
  if (!canReplace(preview)) throw new Error('Das Backup ist nicht vollständig lesbar.');
  const recs = new Map(), entries = new Map();
  for (const r of preview.recordings) if (!recs.has(r.study_id)) recs.set(r.study_id, await toRecords(r));
  for (const e of preview.entries) if (!entries.has(e.entry_id)) entries.set(e.entry_id, toEntry(e));
  await store.replaceAll({
    metas: [...recs.values()].map((x) => x.meta), blobs: [...recs.values()].map((x) => x.blob), entries: [...entries.values()],
    settings: { ...preview.settings, welcomed: true, ...(preview.prefs ? { prefs: mergeSettings(emptySettings(), preview.prefs) } : {}) },
    // ohne „zuletzt gesichert“ hebt das nächste automatische Backup die Datei im Backup-Ordner auf (backup.keepForeign)
    dropSettings: ['lastAutoBackup', 'lastFullBackup', 'lastAutoBackupTry', 'backupChanged'],
  });
  return { recordings: recs.size, entries: entries.size };
}
