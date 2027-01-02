// Import: Backup-Container (IMPORT_FORMAT.md), einzelne Aufnahme-ZIPs (KardioAS/EKG-Logger) und eigene Vollbackups.
// Ablauf: inspect() erstellt eine Vorschau (nichts wird geschrieben), apply() übernimmt Neues und gleicht Vorhandenes einzeln ab (merge.js).
import * as store from './store.js';
import { readZip, findByBase, sha256Hex } from './zip.js';
import { parseCsv } from './analysis/parse.js';
import { SETTINGS_FORMAT, parseSettings, mergeSettings, emptySettings } from './prefs.js';
import { mergeEntry, mergeContext, findEntry, isFragment } from './merge.js';
import { effectiveContext, PATCH_KEYS } from './recfiles.js';
import * as garmin from './garmin.js';
import * as screentime from './screentime.js';
import * as computertime from './computertime.js';
import { SURVEY_COLS, SURVEY_NUM_COLS, SURVEY_KINDS, W_FIELDS, parseW } from './survey.js';

const dec = new TextDecoder();
const text = (u8) => dec.decode(u8).replace(/^﻿/, '');
export const SUMMARY_COLS = ['entry_id', 'datetime', 'source', 'quality', 'protocol', 'posture', 'context', 'hr_bpm',
  'rmssd_ms', 'sdnn_ms', 'lf_ms2', 'hf_ms2', 'lf_hf', 'stressindex', 'extra_beats', 'stand_rise_bpm', 'garmin_night_hrv_ms',
  'wellbeing_0_10', 'note', 'walk_hr_steady_bpm', 'walk_hrr60_bpm', 'route', 'symptoms', 'activities', 'steps', 'garmin_stress',
  ...SURVEY_COLS, 'mode', 'counts', 'est', 'garmin_auto'];
const NUM_COLS = new Set(['hr_bpm', 'rmssd_ms', 'sdnn_ms', 'lf_ms2', 'hf_ms2', 'lf_hf', 'stressindex', 'extra_beats', 'stand_rise_bpm', 'garmin_night_hrv_ms', 'wellbeing_0_10', 'walk_hr_steady_bpm', 'walk_hrr60_bpm', 'steps', 'garmin_stress', ...SURVEY_NUM_COLS, 'counts']);
const W_SET = new Set(W_FIELDS);
/** Gehört zu diesem Gerät, nicht ins Backup */
export const SKIP_SETTINGS = new Set(['backupDir', 'backupName', 'backupWriting', 'lastFullBackup', 'lastAutoBackup', 'lastAutoBackupTry', 'backupChanged', 'welcomed', 'prefs', 'updateTried', 'updateFound', 'afterHide']);
/** Welche Garmin-Werte von selbst ins Tagebuch kamen (garmin.js, planDiary): { Feld: Wert } als JSON */
function parseAuto(v) { try { const o = JSON.parse(v); return o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).filter(([, x]) => Number.isFinite(x))) : null; } catch { return null; } }

/** summaries.csv → Einträge */
export function parseSummaries(u8) {
  const t = parseCsv(text(u8), { comment: null });
  return t.rows.map((r) => {
    const e = {};
    t.header.forEach((h, j) => {
      const v = (r[j] ?? '').trim();
      e[h] = v === '' ? null : h === 'garmin_auto' ? parseAuto(v) : W_SET.has(h) ? parseW(v) : NUM_COLS.has(h) ? Number(v) : v;
    });
    e.kind = e.entry_kind === 'day' || SURVEY_KINDS.includes(e.entry_kind) ? e.entry_kind : 'summary';
    delete e.entry_kind;
    if (!e.garmin_auto) delete e.garmin_auto;
    return e;
  }).filter((e) => e.entry_id && !isFragment(e));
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
 * → { recordings, entries, newRecordings, newEntries, merges, settings, errors, range: [von, bis] }
 */
export async function inspect(files, onProgress = () => {}) {
  const out = { recordings: [], entries: [], settings: null, prefs: null, garmin: [], screen: [], computer: [], errors: [], containers: 0, singles: 0, settingsOnly: 0 };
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
            out.recordings.push({ ...rec, source: r.source || rec.source, created: m.created });
          } catch (e) { out.errors.push(e.message); }
        }
        const sf = z.get(m.summaries || 'summaries.csv');
        if (sf) { try { out.entries.push(...parseSummaries(await sf.read()).map((e) => ({ ...e, created: m.created }))); } catch { out.errors.push(`${file.name}: summaries.csv ist beschädigt. Tagebuch und Einträge fehlen deshalb.`); } }
        if (m.skipped?.length) out.errors.push(`${file.name}: ${m.skipped.length} ${m.skipped.length === 1 ? 'Messung war' : 'Messungen waren'} schon beim Sichern nicht lesbar und ${m.skipped.length === 1 ? 'fehlt' : 'fehlen'}.`);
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
        const ga = z.get(m.garmin || 'garmin.json');
        if (ga) { try { out.garmin.push({ ...garmin.parseBackup(text(await ga.read())), created: m.created }); } catch (e) { out.errors.push(`${file.name}: Garmin-Daten nicht lesbar (${e.message})`); } }
        const sc = z.get(m.screen || 'bildschirm.json');
        if (sc) { try { out.screen.push(screentime.parseBackup(text(await sc.read()))); } catch (e) { out.errors.push(`${file.name}: Bildschirmzeit nicht lesbar (${e.message})`); } }
        const pc = z.get(m.computer || 'computer.json');
        if (pc) { try { out.computer.push(computertime.parseBackup(text(await pc.read()))); } catch (e) { out.errors.push(`${file.name}: Computerzeit nicht lesbar (${e.message})`); } }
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
  // Mehrere Backups auf einmal: das neuere zählt. Aufnahmen: neueste Fassung zuerst; Einträge: nacheinander abgeglichen
  const at = (x) => Date.parse(x.created) || 0;
  out.garmin.sort((a, b) => at(a) - at(b));
  const recs = new Map();
  for (const r of [...out.recordings].sort((a, b) => at(b) - at(a))) if (!recs.has(r.study_id)) recs.set(r.study_id, r);
  out.recordings = [...recs.values()];
  const list = [];
  for (const e of [...out.entries].sort((a, b) => at(a) - at(b))) {
    const k = list.indexOf(findEntry(list, e));
    if (k < 0) list.push(e); else list[k] = mergeEntry(list[k], e).entry;
  }
  out.entries = list;
  // Abgleich mit dem Bestand; was im Papierkorb liegt, bleibt dort
  const [metas, entries] = await Promise.all([store.allMeta(), store.allEntries()]);
  const haveR = new Set(metas.map((m) => String(m.id)));
  // Endgültig Gelöschtes bleibt gelöscht, außer man holt es ausdrücklich zurück
  const local = await store.allSettings(), gone = new Set(['gone', 'callsGone', 'recActsGone'].flatMap((k) => local[k] || []).map(String));
  out.gone = [...out.recordings.filter((r) => gone.has(r.study_id)).map((r) => r.study_id), ...out.entries.filter((e) => gone.has(String(e.entry_id))).map((e) => e.entry_id)];
  const isGone = new Set(out.gone.map(String));
  for (const r of out.recordings) r.duplicate = haveR.has(r.study_id);
  for (const e of out.entries) e.duplicate = !!findEntry(entries, e);
  const dates = [...out.recordings.map((r) => r.datetime), ...out.entries.map((e) => e.datetime)].filter(Boolean).map((d) => new Date(d)).filter((d) => !isNaN(d));
  out.range = dates.length ? [new Date(Math.min(...dates)), new Date(Math.max(...dates))] : null;
  out.newRecordings = out.recordings.filter((r) => !r.duplicate && !isGone.has(r.study_id));
  out.newEntries = out.entries.filter((e) => !e.duplicate && !isGone.has(String(e.entry_id)));
  out.backRecordings = out.recordings.filter((r) => !r.duplicate && isGone.has(r.study_id));
  out.backEntries = out.entries.filter((e) => !e.duplicate && isGone.has(String(e.entry_id)));
  out.merges = await planMerges(out);
  out.fill = fillSettings(local, out.settings);
  return out;
}

/** Zuletzt gewählte Ansichten und Zugriffe auf Handydaten: nicht nebenbei aus einem Backup übernehmen */
export const VIEW_SETTINGS = new Set(['histLage', 'histRange', 'histSummaries', 'histTab', 'homeTrend', 'ovSpan', 'resShow', 'liveRange', 'liveLage']);
const ACCESS = new Set(['screenTime', 'calls', 'warn', 'warnMin', 'autoBackup']);
const LISTS = new Set(['customSymptoms', 'customActivities', 'gone', 'callsGone', 'recActsGone']);
const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
/** Einstellungen der App aus einem Backup ergänzen: Listen werden vereint, sonst kommt nur dazu, was hier noch nie eingestellt wurde → { Schlüssel: Wert } */
export function fillSettings(own, inc) {
  const out = {}, join = (a, b) => [...new Set([...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])])];
  for (const [k, v] of Object.entries(inc || {})) {
    if (SKIP_SETTINGS.has(k) || VIEW_SETTINGS.has(k) || ACCESS.has(k) || v == null) continue;
    const old = own[k];
    let now = old ?? v;
    if (LISTS.has(k)) now = join(old, v);
    else if (['actCat', 'actArea'].includes(k) && isObj(v)) now = { ...v, ...old };
    if (JSON.stringify(now) !== JSON.stringify(old)) out[k] = now;
  }
  return out;
}

/** Schon Vorhandenes, das im Backup andere Angaben hat: [{ kind, datetime, changes, entry | meta }] */
async function planMerges(preview, opts) {
  const [metas, entries] = await Promise.all([store.allMeta(), store.allEntries()]);
  const byId = new Map(metas.map((m) => [String(m.id), m])), out = [];
  for (const r of preview.recordings) {
    const m = byId.get(r.study_id);
    if (!m || m.deleted_at || m.status === 'recording') continue;
    const { patch, changes } = mergeContext(await effectiveContext(m), r.meta, PATCH_KEYS, opts);
    if (!changes.length) continue;
    out.push({ kind: 'rec', datetime: m.started, changes, meta: { ...m, patch: { ...(m.patch || {}), ...patch }, ...(patch.note && m.kind !== 'import' ? { note: patch.note } : {}) } });
  }
  for (const e of preview.entries) {
    const old = findEntry(entries, e);
    if (!old || old.deleted_at) continue;
    const { entry, changes } = mergeEntry(old, e, opts);
    if (changes.length) out.push({ kind: old.kind || 'summary', datetime: old.datetime, changes, entry });
  }
  return out.sort((a, b) => Date.parse(a.datetime) - Date.parse(b.datetime));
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
const toEntry = ({ duplicate, created, ...clean }) => ({ ...clean, imported: new Date().toISOString() });

/**
 * Übernimmt Neues und gleicht schon Vorhandenes Angabe für Angabe ab, ganz oder gar nicht.
 * overwrite: Angaben aus dem Backup ersetzen abweichende; sonst wird nur Leeres ergänzt.
 */
export async function apply(preview, { applySettings = false, overwrite = true, bringBack = false } = {}) {
  const metas = [], blobs = [], entries = [], merges = await planMerges(preview, { overwrite });
  for (const r of [...preview.newRecordings, ...(bringBack ? preview.backRecordings : [])]) {
    if (await store.getMeta(r.study_id)) continue;
    const { blob, meta } = await toRecords(r);
    blobs.push(blob); metas.push(meta);
  }
  const have = await store.allEntries();
  for (const e of [...preview.newEntries, ...(bringBack ? preview.backEntries : [])]) if (!findEntry(have, e)) entries.push(toEntry(e));
  const local = await store.allSettings(), settings = fillSettings(local, preview.settings);
  if (applySettings) { Object.assign(settings, Object.fromEntries(Object.entries(preview.settings || {}).filter(([k]) => !SKIP_SETTINGS.has(k)))); if (preview.prefs) settings.prefs = mergeSettings(local.prefs || emptySettings(), preview.prefs); }
  if (bringBack) { const back = new Set(preview.gone.map(String)); for (const k of ['gone', 'callsGone', 'recActsGone']) if (settings[k] || local[k]) settings[k] = (settings[k] || local[k]).filter((id) => !back.has(String(id))); }
  const changedRecs = merges.filter((m) => m.meta).map((m) => m.meta);
  await store.addAll({ metas: [...metas, ...changedRecs], blobs, entries: [...entries, ...merges.filter((m) => m.entry).map((m) => m.entry)], dropAnalyses: changedRecs.map((m) => m.id),
    dropEntries: have.filter(isFragment).map((e) => e.entry_id),
    settings: { ...settings, welcomed: true } });
  return { recordings: metas.length, entries: entries.length, merged: merges.length, garminError: await applyGarmin(preview), screenError: await applyScreen(preview), computerError: await applyComputer(preview) };
}

/** Garmin-Daten liegen in einer eigenen Datenbank und kommen deshalb nach den Messungen dran. Ergebnis: Fehlertext oder null */
async function applyGarmin(preview, fresh = false) {
  if (!preview.garmin?.length) return null;
  try { if (fresh) await garmin.wipe(); for (const g of preview.garmin) await garmin.mergeBackup(g); return null; } catch (e) { return e.message || e.name; }
}

/** Bildschirmzeit, ebenfalls eine eigene Datenbank */
async function applyScreen(preview, fresh = false) {
  if (!preview.screen?.length) return null;
  try { if (fresh) await screentime.wipe(); for (const s of preview.screen) await screentime.merge(s); return null; } catch (e) { return e.message || e.name; }
}

async function applyComputer(preview, fresh = false) {
  if (!preview.computer?.length) return null;
  try { if (fresh) await computertime.wipe(); for (const d of preview.computer) await computertime.merge(d); return null; } catch (e) { return e.message || e.name; }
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
    dropSettings: ['backupName', 'backupWriting', 'lastAutoBackup', 'lastFullBackup', 'lastAutoBackupTry', 'backupChanged'],
  });
  return { recordings: recs.size, entries: entries.size, garminError: await applyGarmin(preview, true), screenError: await applyScreen(preview, true), computerError: await applyComputer(preview, true) };
}
