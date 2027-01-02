// Backups (Format hrv-backup, IMPORT_FORMAT.md), Chat-Paket, Teilen/Herunterladen.
import * as store from './store.js';
import * as prefs from './prefs.js';
import { recordingZipBytes, exportName, APP, APP_VERSION } from './recfiles.js';
import { makeZipAsync, sha256Hex } from './zip.js';
import { SUMMARY_COLS, SKIP_SETTINGS } from './importer.js';
import { overviewDays, compareStates, withWatch, STATE_KEYS } from './overview.js';
import { buildRows, verlaufCsv, meanDays, modeLabel, restRows, walkRows, walkRoutes, refUsable, firstPerDay, rowMode } from './history.js';
import { ANALYSIS_VERSION } from './analysis/auswertung.js';
import { standLimit } from './analyzer.js';
import { fmt } from './analysis/format.js';
import { Q_ITEMS, W_ITEMS, EV_FIELDS, W_FIELDS, W_NOTE, W_QUESTION, EV_STRENGTH, EV_TYPES, dayOf, addDays, weekLabel, wText, eventsOf, weeksOf, actsOf, ACT_FIELDS } from './survey.js';
import * as garmin from './garmin.js';
import * as screentime from './screentime.js';
import * as computertime from './computertime.js';
import { compareFrom } from './start.js';
import { compareStart, weekSeries, compareWeeks, trendWeeks, lastWeek, evalEvents, eventSummary, ONSET } from './weekly.js';

const csvCell = (v) => {
  if (v === null || v === undefined) return '';
  const s = Array.isArray(v) ? v.join('; ') : typeof v === 'object' ? JSON.stringify(v) : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
/** summaries.csv; Spalte entry_kind ist eine Ergänzung (summary|day) */
export function summariesCsv(entries) {
  const cols = [...SUMMARY_COLS, 'entry_kind'];
  return [cols.join(','), ...entries.map((e) => cols.map((c) => csvCell(c === 'entry_kind' ? (e.kind || 'summary') : e[c])).join(','))].join('\n') + '\n';
}
const stamp = (d = new Date()) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`;
};

// Cache der Aufnahme-ZIPs fürs Vollbackup: id → { sig, bytes, sha256 }. Der ZIP-Inhalt hängt nur von meta (inkl. patch, Notiz,
// appVersion) und den unveränderlichen Datenblöcken bzw. dem Import-ZIP ab; Uhrzeit/Analysen/Einstellungen fließen nicht ein
// (die Zeit steckt nur im Zip-Header und ist egal, solange die Bytes wiederverwendet werden). Gilt nur bis zum Neuladen der Seite.
// Höchstens ZIP_CACHE_MAX Bytes, damit der Tab auf Handys mit wenig RAM nicht beendet wird; darüber wird wie früher neu gebaut.
const zipCache = new Map();
export const _zipCache = zipCache;
export const ZIP_CACHE_MAX = 64 * 1048576;
const cacheBytes = () => { let n = 0; for (const e of zipCache.values()) n += e.bytes.length; return n; };
async function cachedZip(m) {
  const sig = JSON.stringify(m);
  const hit = zipCache.get(m.id);
  if (hit && hit.sig === sig) return hit;
  const bytes = await recordingZipBytes(m);
  const e = { sig, bytes, sha256: await sha256Hex(bytes) };
  zipCache.delete(m.id);
  if (cacheBytes() + bytes.length <= ZIP_CACHE_MAX) zipCache.set(m.id, e);
  return e;
}

/** Backup-Container. ids: nur diese Aufnahmen (inkrementell); sonst alle (ohne Papierkorb). */
export async function buildBackup({ ids = null, note = '' } = {}, progress = () => {}) {
  const metas = (await store.allMeta()).filter((m) => !m.deleted_at && m.status !== 'recording' && (!ids || ids.includes(m.id)));
  const entries = (await store.allEntries()).filter((e) => !e.deleted_at);
  const files = [], recs = [], skipped = [];
  let i = 0;
  for (const m of metas.sort((a, b) => String(a.started).localeCompare(String(b.started)))) {
    progress(++i, metas.length);
    // Eine unlesbare Messung darf nicht verhindern, dass alles andere gesichert wird
    let z; try { z = await cachedZip(m); } catch (e) { if (ids) throw e; console.warn('Nicht gesichert', m.id, e); skipped.push({ study_id: m.id, study_datetime: m.started, error: errText(e) }); continue; }
    const { bytes, sha256 } = z;
    const file = `recordings/${m.id}.zip`;
    files.push({ name: file, data: bytes, store: true });
    recs.push({ study_id: m.id, file, study_datetime: m.started, source: m.kind === 'import' ? (m.source || 'KardioAS') : APP, sha256 });
  }
  // Einträge gelöschter/verschobener Aufnahmen freigeben (nur bei Vollbackup, sonst ist metas absichtlich ein Ausschnitt)
  if (!ids) { const keep = new Set(metas.map((m) => m.id)); for (const k of zipCache.keys()) if (!keep.has(k)) zipCache.delete(k); }
  files.push({ name: 'summaries.csv', data: summariesCsv(entries) });
  const ana = (await store.allAnalyses()).filter((a) => recs.some((r) => r.study_id === a.id));
  files.push({ name: 'analyses.json', data: JSON.stringify({ analysis_version: ANALYSIS_VERSION, analyses: ana }) });
  const settings = Object.fromEntries(Object.entries(await store.allSettings()).filter(([k, v]) => !SKIP_SETTINGS.has(k) && JSON.stringify(v) !== undefined));
  // persönliche Einstellungen (hrv-settings) als settings.json; Bedienzustand der App getrennt
  files.push({ name: 'settings.json', data: prefs.settingsJson(await prefs.load()) });
  files.push({ name: 'app_settings.json', data: JSON.stringify(settings, null, 1) });
  // Garmin-Daten nur ins Vollbackup. Klappt das nicht, sind die eigenen Messungen trotzdem gesichert; der Aufrufer meldet es
  let gd = null, garminError = null;
  if (!ids && globalThis.indexedDB) try { gd = await garmin.exportBackup(); } catch (e) { garminError = errText(e); }
  if (gd) files.push({ name: 'garmin.json', data: JSON.stringify(gd) });
  let sd = null, screenError = null; // Bildschirmzeit ebenso: nur im Vollbackup, nie im Chat-Paket
  if (!ids && globalThis.indexedDB) try { sd = await screentime.exportBackup(); } catch (e) { screenError = errText(e); }
  if (sd) files.push({ name: 'bildschirm.json', data: JSON.stringify(sd) });
  let cd = null, computerError = null; // Computerzeit ebenso
  if (!ids && globalThis.indexedDB) try { cd = await computertime.exportBackup(); } catch (e) { computerError = errText(e); }
  if (cd) files.push({ name: 'computer.json', data: JSON.stringify(cd) });
  const manifest = {
    format: 'hrv-backup', format_version: 1, created: new Date().toISOString(), created_by: `${APP} ${APP_VERSION}`,
    note: note || (ids ? 'Backup nach Messung (enthält diese Aufnahme und alle Einträge ohne Rohdaten)' : 'Vollbackup'),
    recordings: recs, summaries: 'summaries.csv', settings: 'settings.json', app_settings: 'app_settings.json', ...(gd ? { garmin: 'garmin.json' } : {}), ...(sd ? { screen: 'bildschirm.json' } : {}), ...(cd ? { computer: 'computer.json' } : {}), ...(skipped.length ? { skipped } : {}),
  };
  files.push({ name: 'manifest.json', data: JSON.stringify(manifest, null, 1) });
  const day = (x) => new Date(x.study_datetime).toLocaleDateString('de-DE');
  const missing = `${skipped.length ? ` Nicht lesbar und deshalb nicht im Backup: ${skipped.length === 1 ? 'die Messung' : `${skipped.length} Messungen`} vom ${skipped.slice(0, 5).map(day).join(', ')}${skipped.length > 5 ? ' und weitere' : ''}.` : ''}${garminError ? ` Ohne Garmin-Daten: ${garminError}` : ''}${screenError ? ` Ohne Bildschirmzeit: ${screenError}` : ''}${computerError ? ` Ohne Computerzeit: ${computerError}` : ''}`;
  return { blob: await makeZipAsync(files), count: recs.length, entries: entries.length, missing, garminText: (!garminError && gd?.days.length ? ` Mit Garmin-Daten von ${gd.days.length} Tagen.` : '') + missing };
}
export const fullBackupName = () => `hrv-backup_voll_${stamp()}.zip`;
export const recBackupName = (meta) => `hrv-backup_${stamp(new Date(meta.started))}_${String(meta.id).slice(0, 8)}.zip`;

export function download(blob, name) {
  if (globalThis.ekgNative) return void globalThis.ekgNative.save(blob, name).catch((e) => { if (e.name !== 'AbortError') throw e; }); // Fehler meldet die App über unhandledrejection
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
/** Teilen (z. B. nach Google Drive) braucht eine Nutzergeste; sonst Download. */
export async function shareOrDownload(blob, name, title = name) {
  const file = new File([blob], name, { type: blob.type || 'application/octet-stream' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title }); return 'geteilt'; }
    catch (e) { if (e.name === 'AbortError') return 'abgebrochen'; }
  }
  download(blob, name);
  return 'heruntergeladen';
}

/** Mindestabstand für geplante Backups nach Tagebuch-/Einstellungsänderungen */
export const BACKUP_MIN_GAP_MS = 10 * 60000, BACKUP_DEBOUNCE_MS = 20000;
/** Wartezeit bis zum nächsten geplanten Backup: Entprellung, aber höchstens alle 10 min (lastAt: ms seit Epoche oder null) */
export const backupDelay = (lastAt, now = Date.now()) => Math.max(BACKUP_DEBOUNCE_MS, lastAt ? lastAt + BACKUP_MIN_GAP_MS - now : 0);

/** Im geschützten Speicher genügt ein automatisches Backup alle 3 Tage; gerechnet in Kalendertagen, damit die Uhrzeit egal ist */
export const CALM_DAYS = 3;
export const calmDueAt = (lastAt) => { const d = new Date(lastAt); d.setDate(d.getDate() + CALM_DAYS); return d.setHours(0, 0, 0, 0); };
/** Änderung merken (übersteht das Schließen der App) */
export const noteChange = () => store.setSetting('backupChanged', new Date().toISOString());
/**
 * Stand des automatischen Backups: calm (geschützter Speicher), pending (Änderungen seit dem letzten), dueAt (ms, 0 = sofort),
 * due und delay (ms bis zum geplanten Backup). Außerhalb des geschützten Speichers bleibt der kurze Takt: dort ist das Backup der einzige Schutz.
 */
export async function backupState(now = Date.now()) {
  const [calm, last, changed] = await Promise.all([store.isProtected(), store.getSetting('lastAutoBackup'), store.getSetting('backupChanged')]);
  let at = Date.parse(last?.at); if (!(at <= now)) at = null; // nie gesichert oder Uhr verstellt
  const dueAt = calm && at ? calmDueAt(at) : 0;
  return { calm, dueAt, due: now >= dueAt, pending: !!changed && (!at || changed > (last.from || last.at)), delay: calm ? Math.max(BACKUP_DEBOUNCE_MS, dueAt - now) : backupDelay(at, now) };
}

export const AUTO_BACKUP_NAME = 'hrv-backup.zip';

/** Zustand des Backup-Ordners: 'none' (keiner gewählt), 'granted' oder 'prompt' (Erlaubnis nötig, braucht einen Tipp) */
export async function dirState(handle = null) {
  const dir = handle || await store.getSetting('backupDir');
  if (!dir?.getFileHandle) return 'none';
  try { return (await dir.queryPermission?.({ mode: 'readwrite' })) === 'granted' ? 'granted' : 'prompt'; } catch { return 'prompt'; }
}
/**
 * Erlaubnis für den Ordner erneut erfragen – nur aus einem Tipp heraus aufrufen. Liefert den Ordner-Handle (mit Erlaubnis) oder null.
 * Mit genau diesem Handle muss anschließend geschrieben werden: ein neu aus der Datenbank gelesener Handle kann die Erlaubnis
 * (Chrome Android: „Dieses Mal erlauben“) noch nicht kennen. Der Handle wird zusätzlich neu gespeichert, wie nach der Ordnerwahl.
 */
export async function requestDir() {
  const dir = await store.getSetting('backupDir');
  if (!dir?.requestPermission) return null;
  try {
    if ((await dir.requestPermission({ mode: 'readwrite' })) !== 'granted') return null;
    try { await store.setSetting('backupDir', dir); } catch { /* egal */ }
    return dir;
  } catch { return null; }
}

/** Fehlertext für die Anzeige: Name und Meldung der Ausnahme (z. B. „NoModificationAllowedError: …“) */
export const errText = (e) => `${e?.name || 'Fehler'}${e?.message ? ': ' + e.message : ''}`.slice(0, 160);

async function writeOnce(dir, blob, name) {
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await fh.createWritable({ keepExistingData: false });
  try { await w.write(blob); await w.close(); } catch (e) { try { await w.abort(); } catch { /* egal */ } throw e; }
}

/**
 * Datei in einen Ordner-Handle (File System Access) schreiben. Chrome schreibt selbst in eine Zwischendatei und ersetzt
 * die Zieldatei erst beim close(). Schlägt das in Chrome fehl (vorhandene Datei gesperrt oder von einer anderen App angelegt), kommt die neue
 * Fassung erst vollständig unter vorläufigem Namen in den Ordner; erst dann wird die alte Datei entfernt. So liegt dort immer ein ganzes Backup.
 * In der Android-App ersetzt schon Files.java die Datei auf diese Weise, ein zweiter Versuch entfällt.
 * Ergebnis { ok } oder { ok: false, error } mit dem Fehler des ersten Versuchs (früher wurde er verschluckt).
 */
export async function writeFileToDir(dir, blob, name) {
  let err;
  try { await writeOnce(dir, blob, name); return { ok: true }; } catch (e) { err = e; }
  if (dir.ekgDir) return { ok: false, error: errText(err) };
  try {
    const tmp = 'neu_' + name;
    await writeOnce(dir, blob, tmp); await dir.removeEntry(name); await writeOnce(dir, blob, name);
    try { await dir.removeEntry(tmp); } catch { /* stört nicht */ }
    return { ok: true, recreated: true };
  } catch (e) { return { ok: false, error: errText(err), retry: errText(e) }; }
}

/** In den gewählten Ordner schreiben, ohne Nutzergeste. Ergebnis { ok } oder { ok: false, error } */
export async function writeToDir(blob, name, handle = null, { check = true } = {}) {
  const dir = handle || await store.getSetting('backupDir');
  if (!dir?.getFileHandle) return { ok: false, error: 'kein Ordner gewählt' };
  if (check) { // ohne Tipp: nur schreiben, wenn die Erlaubnis sicher da ist. Nach einem Tipp (check=false) einfach versuchen und den echten Fehler zeigen
    try {
      if ((await dir.queryPermission?.({ mode: 'readwrite' })) !== 'granted') return { ok: false, error: 'Erlaubnis fehlt' };
    } catch (e) { return { ok: false, error: errText(e) }; }
  }
  return writeFileToDir(dir, blob, name);
}

const sizeIn = async (dir, name) => { try { const h = await dir.getFileHandle(name); return (await (h.stat ? h.stat() : h.getFile()))?.size || 0; } catch (e) { if (e?.name === 'NotFoundError') return 0; throw e; } };
/**
 * Name der Datei dieser Installation. Hat seit dem letzten eigenen Backup jemand anderes hrv-backup.zip geschrieben (die Web-App im selben
 * Ordner, ein zweites Handy), bekommt diese Installation von da an einen eigenen Namen: Sonst ersetzen sich beide gegenseitig.
 */
export async function ownName(dir) {
  const name = await store.getSetting('backupName') || AUTO_BACKUP_NAME, last = await store.getSetting('lastAutoBackup');
  if (!last?.size || last.name !== name) return name;
  const size = await sizeIn(dir, name).catch(() => 0); // nicht feststellbar: wie bisher
  if (!size || size === last.size || size === await store.getSetting('backupWriting')) return name; // backupWriting: eigener Schreibvorgang, dessen Ende wir nicht mehr erlebt haben
  const own = `hrv-backup_${crypto.randomUUID().slice(0, 4)}.zip`;
  await store.setSetting('backupName', own);
  return own;
}
/**
 * Liegt im Ordner schon ein Backup, das nicht aus dem jetzigen Datenbestand stammt (nach Datenverlust, Löschen, neuem Gerät)? Oder fehlt im neuen
 * etwas, was im alten vielleicht noch steht (incomplete)? Dann unter eigenem Namen aufheben, bevor es ersetzt wird. Ergebnis: neuer Name oder null;
 * wirft, wenn das Aufheben nicht gelingt.
 */
export async function keepForeign(dir, name0 = AUTO_BACKUP_NAME, incomplete = false) {
  const last = await store.getSetting('lastAutoBackup');
  if (last && !(incomplete && !last.incomplete)) return null; // Datei stammt von hier; unvollständige heben wir nicht jedes Mal auf
  let file;
  try { file = await (await dir.getFileHandle(name0)).getFile(); } catch (e) { if (e?.name === 'NotFoundError') return null; throw e; }
  if (!file.size) return null;
  const name = `hrv-backup_alt_${stamp(new Date(file.lastModified))}.zip`;
  await writeOnce(dir, file, name);
  return name;
}

let running = null;
/**
 * Laufendes Vollbackup: immer dieselbe Datei (hrv-backup.zip) im Backup-Ordner, enthält alles.
 * Ergebnis { ok, state, text }; ohne Ordner oder ohne Erlaubnis wird nichts heruntergeladen.
 */
export const BACKUP_TIMEOUT_MS = 120000;
export async function autoBackup({ dir = null, force = false } = {}) {
  if (running) return running;
  let late = false; // schon aufgegeben: dann nichts mehr schreiben, sonst käme es einem neueren Backup in die Quere
  const work = (async () => {
    dir ||= await store.getSetting('backupDir');
    const state = force && dir?.getFileHandle ? 'granted' : await dirState(dir);
    if (state === 'none') return { ok: false, state, text: 'Kein Backup-Ordner gewählt: unter „Mehr → Sichern“ einmal einrichten, dann sichert die App automatisch.' };
    if (state !== 'granted') return { ok: false, state, text: 'Der Backup-Ordner braucht wieder deine Erlaubnis: „Erlaubnis geben und sichern“ tippen.' };
    const from = new Date().toISOString(); // spätere Änderungen gehören ins nächste Backup
    const { blob, count, entries, garminText, missing } = await buildBackup();
    const tooLate = { ok: false, state: 'prompt', text: 'Backup abgebrochen.' };
    if (late) return tooLate;
    let kept, name = AUTO_BACKUP_NAME;
    try { name = await ownName(dir); kept = await keepForeign(dir, name, !!missing); } catch (e) {
      return { ok: false, state: 'prompt', text: `Nicht gesichert: Im Ordner liegt ein älteres ${name}, das sich nicht aufheben ließ (${errText(e)}). Es wurde nicht überschrieben. Bitte einen anderen Ordner wählen.` };
    }
    await store.setSetting('backupWriting', blob.size);
    if (late) return tooLate;
    const w = await writeToDir(blob, name, dir, { check: !force });
    if (!w.ok) return { ok: false, state: 'prompt', text: `Backup konnte nicht geschrieben werden (${w.error}): „Jetzt sichern“ tippen oder unter „Mehr → Sichern“ ein Vollbackup teilen.` };
    const at = new Date().toISOString();
    await store.setSetting('lastAutoBackup', { at, from, name, how: 'Backup-Ordner', count, entries, size: blob.size, ...(missing ? { incomplete: missing.trim() } : {}) });
    await store.setSetting('lastFullBackup', at);
    return { ok: true, state, missing: missing.trim(), text: `Vollbackup aktualisiert: ${name} (${count} Aufnahmen, ${entries} Einträge, ${(blob.size / 1048576).toFixed(1)} MB).${garminText}${kept ? ` Das vorher vorhandene Backup liegt weiter im Ordner: ${kept}.` : ''}` };
  })();
  // Hängt ein Schreibvorgang (z. B. Android, App im Hintergrund), blockierte er bisher jedes spätere Backup still. Jetzt: nach 2 min aufgeben.
  let timer;
  const timeout = new Promise((res) => { timer = setTimeout(() => { late = true; res({ ok: false, state: 'prompt', text: 'Backup hat zu lange gedauert und wurde abgebrochen: „Jetzt sichern“ tippen.' }); }, BACKUP_TIMEOUT_MS); });
  running = Promise.race([work.catch((e) => ({ ok: false, state: 'prompt', text: 'Automatisches Backup fehlgeschlagen: ' + errText(e) })), timeout]);
  try {
    const r = await running;
    try { await store.setSetting('lastAutoBackupTry', { at: new Date().toISOString(), ok: r.ok, text: r.text }); } catch { /* egal */ }
    return r;
  } finally { clearTimeout(timer); running = null; }
}

// ------------------------------------------------------------------ Chat-Paket
const r1 = (v, d = 0) => (Number.isFinite(v) ? fmt(v, d) : '–');

/** „46 (4)“: Mittel und Zahl der Tage */
const withN = (v, n, d = 0) => (Number.isFinite(v) ? `${r1(v, d)} (${n})` : '–');
/** Woche für Woche, Wochenfragebogen und Belastungsereignisse für die Zusammenfassung */
function weeklyMarkdown(rows, entries, today) {
  const series = weekSeries(rows, today, 60), lw = lastWeek(rows, today), out = [];
  if (series.length) {
    out.push('', '## Woche für Woche (Montag bis Sonntag)', '', 'In Klammern: Zahl der Tage mit Wert. Fragen 0 = gar nicht, 10 = so stark wie vorstellbar.', '',
      `| Woche | ${Q_ITEMS.map((q) => q.label).join(' | ')} | Einbruchstage | Tired & wired | Dips | Schritte | Morgenpuls | RMSSD morgens |`, `|---|${Q_ITEMS.map(() => '---|').join('')}---|---|---|---|---|---|`);
    for (const w of series.slice(-12)) out.push(`| ${weekLabel(w.monday)}${w.monday > lw ? ' (läuft)' : ''} | ${Q_ITEMS.map((q) => withN(w.q[q.col].mean, w.q[q.col].n, 1)).join(' | ')} | ${w.crash} | ${w.asked ? w.wired : '–'} | ${w.asked ? w.dip : '–'} | ${withN(w.steps.mean, w.steps.n)} | ${withN(w.pulse.mean, w.pulse.n)} | ${withN(w.rmssd.mean, w.rmssd.n)} |`);
    const c = compareWeeks(series, lw), t = trendWeeks(series, lw);
    out.push('', `- Woche ${weekLabel(lw)} gegen die Woche davor: ${[c.text, ...c.notes].join(' ')}`, `- Trend: ${[t.text, ...t.notes].join(' ')}`, `- Seit dem Start: ${compareStart(weekSeries(rows, today, Infinity), lw, compareFrom()).text}`);
  }
  const weeks = weeksOf(entries).slice(-8);
  if (weeks.length) {
    out.push('', '## Wochenfragebogen', '', `„${W_QUESTION}“ ${W_NOTE}`, '', `| Bereich | ${weeks.map((w) => weekLabel(w.week_start)).join(' | ')} |`, `|---|${weeks.map(() => '---|').join('')}`,
      ...W_ITEMS.map((it) => `| ${it.label} | ${weeks.map((w) => wText(it, w[it.f]) || '–').join(' | ')} |`));
  }
  const ev = evalEvents(eventsOf(entries), rows);
  if (ev.length) {
    out.push('', '## Belastungsereignisse', '', eventSummary(ev).text, '', '| Beginn | Dauer | Art | Stärke | Verschlechterung | bis wieder wie vorher | auswertbar | Notiz |', '|---|---|---|---|---|---|---|---|',
      ...ev.slice(-30).map((x) => `| ${new Date(x.e.datetime).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })} | ${x.e.ev_duration_min ?? '–'} min | ${x.types.map((k) => EV_TYPES[k]).join(', ')} | ${EV_STRENGTH[x.e.ev_strength] || ''} | ${ONSET[x.onset] || 'offen'} | ${Number.isFinite(x.recovery_h) ? `${r1(x.recovery_h, 1)} h` : '–'} | ${x.usable ? 'ja' : `nein: ${x.why}`} | ${String(x.e.note || '').replace(/[|\n]/g, ' ')} |`));
  }
  return out;
}

export function summaryMarkdown(rows, analyses, now = Date.now(), entries = [], watch = []) {
  const amap = new Map(analyses.map((a) => [a.id, a]));
  const recs = rows.filter((r) => r.kind === 'rec' && !r.error), failed = rows.filter((r) => r.kind === 'rec' && r.error).length;
  const t0 = rows.length ? rows[0].time : now, t1 = rows.length ? rows[rows.length - 1].time : now;
  const d = (t) => new Date(t).toLocaleDateString('de-DE');
  const count = {};
  for (const r of rows) { if (r.kind === 'rec' && r.error) continue; const k = r.kind === 'rec' ? modeLabel(r) : r.kind === 'day' ? 'Tagebuch' : 'ohne Rohdaten'; count[k] = (count[k] || 0) + 1; }
  // 7-Tage-Mittel je Gruppe (Modus und Lage), ein Wert je Tag, nur Messungen, die auch im Bezug zählen; RMSSD auf ln gerechnet
  const rest = restRows(rows).filter((r) => refUsable(r));
  const groups = new Map();
  for (const r of rest) { const g = `${rowMode(r) === 'morgen' ? 'Morgen' : 'Ruhe'}, ${r.lage || 'Lage unbekannt'}`; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(r); }
  const wmean = (sel, k, end) => {
    const v = firstPerDay(sel.filter((r) => r.time > end - 7 * 86400000 && r.time <= end && Number.isFinite(r[k]) && (k !== 'rmssd' || r[k] > 0))).map((r) => r[k]);
    if (!v.length) return { v: null, n: 0 };
    return { v: k === 'rmssd' ? Math.exp(v.reduce((a, b) => a + Math.log(b), 0) / v.length) : v.reduce((a, b) => a + b, 0) / v.length, n: v.length };
  };
  const lines = [];
  lines.push('# HRV-Verlauf – Zusammenfassung', '');
  lines.push(`Erstellt ${new Date(now).toLocaleString('de-DE')} mit ${APP} ${APP_VERSION}, Auswertung ${ANALYSIS_VERSION}. **Kein Medizinprodukt, keine Diagnose.**`, '');
  lines.push(`- Zeitraum: ${d(t0)} bis ${d(t1)}`);
  lines.push(`- Einträge: ${Object.entries(count).map(([k, v]) => `${k} ${v}`).join(', ') || 'keine'}${failed ? `; dazu ${failed} Aufnahme${failed === 1 ? '' : 'n'} ohne Auswertung (leer oder zu kurz, nicht mitgezählt)` : ''}`);
  lines.push('', '## 7-Tage-Mittel (Ruhemessungen mit Rohdaten, je Gruppe, ein Wert je Tag)', '',
    'Nur innerhalb einer Zeile vergleichen: Lage und Tageszeit verschieben Puls und RMSSD. RMSSD als geometrisches Mittel (auf ln gerechnet). In Klammern: Zahl der Tage. Stressindex und PNS-Index stehen nur in verlauf.csv: Sie werden fast nur aus Puls und Herzschlag-Schwankung berechnet und sind keine zusätzliche Bestätigung.', '');
  const recentGroups = [...groups.entries()].filter(([, sel]) => sel.some((r) => r.time > now - 14 * 86400000));
  if (!recentGroups.length) lines.push('- keine Ruhemessungen in den letzten 14 Tagen');
  for (const [g, sel] of recentGroups) {
    lines.push(`### ${g}`, '', '| Kennzahl | letzte 7 Tage | 7 Tage davor |', '|---|---|---|');
    for (const [k, lab, dd] of [['puls', 'Puls (/min)', 0], ['rmssd', 'RMSSD (ms)', 0], ['atmung_min', 'Atmung (/min)', 1]]) {
      const a = wmean(sel, k, now), b = wmean(sel, k, now - 7 * 86400000);
      lines.push(`| ${lab} | ${withN(a.v, a.n, dd)} | ${withN(b.v, b.n, dd)} |`);
    }
    lines.push('');
  }
  const today = dayOf(now);
  lines.push('### Tagebuch', '', '| Kennzahl | letzte 7 Tage | 7 Tage davor |', '|---|---|---|');
  for (const [k, lab, dd] of [['befinden', 'Befinden (0–10)', 1], ['garmin_nacht_hrv', 'Garmin-Nacht-HRV (ms)', 0], ['schritte', 'Schritte (Garmin)', 0], ['garmin_stress', 'Stress (Garmin, 0–100)', 0]]) {
    const a = meanDays(rows, k, today), b = meanDays(rows, k, addDays(today, -7));
    lines.push(`| ${lab} | ${withN(a.v, a.n, dd)} | ${withN(b.v, b.n, dd)} |`);
  }
  const od = withWatch(overviewDays(rows, today), watch);
  const st = STATE_KEYS.filter(([k]) => od.some((d) => d[k] != null)).map(([k, name, unit, nk]) => ({ name: unit ? `${name} (${unit})` : name, nk, r: compareStates(od, k) }));
  if (st.length) lines.push('', '### Normale Tage und Einbrüche', '', 'In Klammern: Zahl der Tage aus den letzten 12 Monaten, bei der Baseline aus den letzten 90 Tagen. Tage ohne Angabe zählen nicht mit. Normal: ohne Dip, Einbruch, „tired & wired“ und die 3 Tage nach einem Einbruch.', '',
    '| Kennzahl | Normal | Dip | Einbruch | Tired & wired | Baseline | Korridor (± 1 SD) |', '|---|---|---|---|---|---|---|',
    ...st.map(({ name, nk, r }) => `| ${name} | ${[r.calm, r.dip, r.crash, r.wired, r.base].map((x) => withN(x.v, x.n, nk)).join(' | ')} | ${r.base.lo != null ? `${r1(r.base.lo, nk)} bis ${r1(r.base.hi, nk)}${r.base.prelim ? ' (vorläufig)' : ''}` : '–'} |`));
  lines.push(...weeklyMarkdown(rows, entries, today));
  const walks = walkRows(rows);
  if (walks.length) {
    lines.push('', '## Gehen (je Strecke, nur innerhalb derselben Strecke vergleichen)', '');
    for (const route of walkRoutes(rows)) {
      const w = walkRows(rows, route);
      lines.push(`### ${route || 'ohne Strecke'}`, '', '| Datum | Gehdauer (min) | Puls Hauptabschnitt | Erholung 1 min | α1 Median |', '|---|---|---|---|---|');
      for (const r of w.slice(-10)) lines.push(`| ${r.datum} ${r.uhrzeit || ''}${[true, 1, '1'].includes(r.qualitaet_unsicher) ? ' (unsicher, zählt nicht)' : ''} | ${r1(r.gehen_dauer_s / 60, 1)} | ${r1(r.gehen_puls_gleichmaessig)} | ${r1(r.erholung_60s)} | ${r1(r.gehen_dfa_a1_median, 2)} |`);
      lines.push('');
    }
    lines.push('α1 = 0,75 ≈ erste ventilatorische Schwelle ist an Gesunden gezeigt (Rogers et al. 2021), gilt nur ohne Ermüdung, als Gruppenbefund (die Streuung zwischen Personen ist groß, keine persönliche Schwellenbestimmung) und ist nach Virusinfekten nicht geprüft; Erholungswerte nur mit eigenen Werten vergleichen.');
  }
  lines.push('', '## Hinweise je Messung (Datenqualität und Besonderheiten, keine Befunde)', '');
  const auff = [];
  for (const r of recs) {
    const a = amap.get(r.id); if (!a) continue;
    const bits = [];
    if (r.extraschlaege) {
      // Form je Schlag nur, wenn das EKG sie einordnen konnte; sonst einmal „Form unklar“ (Gehen und Aktivität ohne EKG-Teil)
      const forms = (a.ecto_rows || []).map((x) => (x.kind === 'kammer' ? 'eher Kammer' : x.kind === 'vorhof' ? 'eher Vorhof' : 'unklar'));
      const known = forms.filter((x) => x !== 'unklar'), nUnk = forms.length - known.length;
      const formTxt = known.length ? `Form: ${known.join(', ')}${nUnk ? `, ${nUnk}× unklar` : ''}` : 'Form unklar';
      bits.push(`${r.extraschlaege} ${r.extraschlaege === 1 ? 'Extraschlag' : 'Extraschläge'} (${formTxt})`);
    }
    if (r.messfehler) bits.push(`${r.messfehler} Erkennungsfehler korrigiert`);
    if (r.unklare_abstaende) bits.push(`${r.unklare_abstaende} ${r.unklare_abstaende === 1 ? 'unklarer Abstand' : 'unklare Abstände'}`);
    if (Number.isFinite(r.atmung_min) && r.atmung_min < 9) bits.push(`Atmung ${r1(r.atmung_min, 1)}/min (LF/HF nicht deutbar)`);
    if (a.mayer) bits.push('Mayer-Wellen');
    if (r.unruhiger_start) bits.push('unruhiger Start');
    if (r.kontaktverlust) bits.push('Kontaktverlust');
    if (r.luecken) bits.push(`${r.luecken} Lücken im EKG`);
    if (Math.abs(r.pulstrend) >= 1) bits.push(`Pulstrend ${r1(r.pulstrend, 1)}/min je Minute`);
    if (Number.isFinite(r.gehen_zeit_ueber_grenze_s) && r.gehen_zeit_ueber_grenze_s > 0) bits.push(`${r1(r.gehen_zeit_ueber_grenze_s)} s über der Pulsgrenze`);
    if (Number.isFinite(r.anstieg_stehtest) && r.anstieg_stehtest >= standLimit()) bits.push(`Stehtest-Anstieg ${r1(r.anstieg_stehtest)}/min (ab ${standLimit()}/min)`);
    if (bits.length) auff.push(`- ${r.datum} ${r.uhrzeit} (${modeLabel(r)}): ${bits.join('; ')}`);
  }
  lines.push(...(auff.length ? auff : ['- keine']));
  lines.push('', '## Tagebuch, Notizen und Symptome', '');
  const notes = rows.filter((r) => r.notiz || r.symptome || r.aktivitaeten).map((r) => `- ${r.datum} ${r.uhrzeit || ''}: ${[r.notiz, r.symptome ? `Symptome: ${r.symptome}` : '', r.aktivitaeten ? `Aktivitäten: ${r.aktivitaeten}` : ''].filter(Boolean).join(' – ')}`);
  lines.push(...(notes.length ? notes : ['- keine']));
  lines.push('', '## Methoden (kurz)', '',
    '- RR-Abstände vom Polar H10 (Bluetooth Heart Rate), Roh-EKG 130 Hz (geschätzte echte Abtastrate wird verwendet).',
    '- Auswertefenster nach der Einschwingphase; beim Stehtest bis 5 s vor dem Aufstehen.',
    '- Extraschläge nach festem Muster (zu früh, danach Pause), übrige Artefakte nach Lipponen & Tarvainen (2019, wie NeuroKit2/Kubios).',
    '- Langsame Driften vorher entfernt wie bei Kubios (Smoothness Priors, λ = 500); RR-Mittel und Puls ungefiltert.',
    '- Zeitbereich (RMSSD, SDNN, pNN50, SD1/SD2), Welch-Spektrum (kubischer Spline auf 4 Hz, VLF/LF/HF; LF ab 2, VLF ab 5 min Fenster), Stressindex nach Baevsky, PNS-/SNS-Index angelehnt an Kubios (SNS umstritten), DFA α1, Bremsfähigkeit (Bauer 2006).',
    '- Atmung aus der R-S-Amplitude des EKG; gilt nur bei deutlichem Gipfel.',
    '- Üblicher Bereich: Mittel ± 1 SD von ln(RMSSD), je Tag die erste Messung, aus den letzten 60 Tagen: Morgen gegen Morgen gleicher Lage, Ruhe gegen Ruhe gleicher Lage und Tageszeit (ab 5 Tagen, vorläufig bis 14), sonst gleiche Lage, sonst Startwert aus den Einstellungen. Ohne Demo-Messungen, unsichere Messungen und Messungen mit Mahlzeit in den letzten 2 h oder Koffein am Messtag.',
    '- Tageshinweis (ab 10 Tagen Bezug): 7-Tage-Mittel von ln(RMSSD) unter Mittel − 0,5 SD (Plews et al. 2012/2013), heute unter Mittel − 2 SD oder zwei Tage in Folge unter Mittel − 1 SD; Puls mehr als max(5, 2 SD) über oder unter dem Mittel.',
    '- Gehen: Puls im Hauptabschnitt (Mittel ab 5:00, bei 3–7 min Gehen ab 2:00, darunter ganze Gehzeit; nicht auf Gleichmäßigkeit geprüft), Spitze (10-s-Mittel), Erholung 1 und 2 min nach dem Marker, DFA α1 in 2-min-Fenstern; keine Ruhewerte.',
    '- Nicht ausgewertet: QT-Zeit, ST-Strecke, „Emotionen“.',
    '', '## Dateien', '', '- `verlauf.csv`: alle Messungen und Einträge; Spalten wie `HIST_COLS` in kardio_report.py, neue Felder hinten angehängt (`rohdaten` = 0 bei Einträgen ohne Rohdaten; steht in `qualitaet` „zählt mit“, gehen sie in Bezug und Mittel ein).',
    '- `belastungsereignisse.csv`, `wochenfragebogen.csv` (nur wenn ausgefüllt): Rohwerte; im Fragebogen Stufen ab 0 (wenig) aufwärts, `na` = diese Woche nicht vorgekommen.',
    '- `aktivitaeten.csv` (nur wenn ausgefüllt): benannte Abschnitte aus der Tageskurve mit Beginn, Dauer in Minuten und eigener Einschätzung (1 leicht, 2 mittel, 3 schwer).',
    '- `rohdaten/*.zip`: die letzten Messungen im Einzelexport-Format (KardioAS-kompatibel).', '',
    '### Leicht verwechselbare Spalten in `verlauf.csv`', '',
    '- `puls` /min, `rmssd` ms, `ln_rmssd` natürlicher Logarithmus von RMSSD in ms, `atmung_min` Atemzüge/min, `dauer_s` s.',
    '- `erholung_60s`: Pulsabfall in den ersten 60 s nach dem Stehenbleiben (/min). `erholung_puls_60s`: mittlerer Puls in den letzten 60 s der Erholung (/min). `erholung_rmssd_60s`: RMSSD dort (ms).',
    '- `rsa_bpm`: Puls-Hub je Atemzug aus dem EKG-Atemsignal über die ganze Messung (/min, Median). `puls_hub_takt` / `puls_hub_vorher`: Puls-Hub je Atemzug während des Taktgebers bzw. im Ausgangswert davor (/min, nur Atemübung).',
    '- `anstieg_3min`, `anstieg_5min`, `anstieg_10min`: Pulsanstieg nach so vielen Minuten Stehen (/min). `anstieg_stehtest`: der längste vorhandene davon; nur Tests gleicher Dauer vergleichen.',
    '- `gehen_zeit_ueber_grenze_s`, `aktiv_zeit_ueber_grenze_s`: Sekunden über der eigenen Pulsgrenze.', '');
  return lines.join('\n');
}

const listCsv = (cols, list) => [cols.join(','), ...list.map((e) => cols.map((c) => csvCell(e[c])).join(','))].join('\n') + '\n';
export const eventsCsv = (entries) => listCsv(['datetime', ...EV_FIELDS, 'note'], eventsOf(entries));
export const actsCsv = (entries) => listCsv(['datetime', ...ACT_FIELDS], actsOf(entries).filter((e) => e.act_name));
export const weeksCsv = (entries) => listCsv(['week_start', 'answered_at', ...W_FIELDS], weeksOf(entries));

export async function buildChatPackage(n = 3) {
  const [metas, analyses, entries] = await Promise.all([store.allMeta(), store.allAnalyses(), store.allEntries()]);
  const rows = buildRows(metas, analyses, entries);
  const files = [
    { name: 'verlauf.csv', data: verlaufCsv(rows) },
    { name: 'zusammenfassung.md', data: summaryMarkdown(rows, analyses, Date.now(), entries, await garmin.allDays().catch(() => [])) },
    ...(eventsOf(entries).length ? [{ name: 'belastungsereignisse.csv', data: eventsCsv(entries) }] : []),
    ...(actsOf(entries).some((e) => e.act_name) ? [{ name: 'aktivitaeten.csv', data: actsCsv(entries) }] : []),
    ...(weeksOf(entries).length ? [{ name: 'wochenfragebogen.csv', data: weeksCsv(entries) }] : []),
  ];
  const recent = metas.filter((m) => !m.deleted_at && m.status !== 'recording').sort((a, b) => String(b.started).localeCompare(String(a.started))).slice(0, n);
  for (const m of recent) files.push({ name: `rohdaten/${exportName(m)}`, data: await recordingZipBytes(m), store: true });
  const blob = await makeZipAsync(files);
  return { blob, name: `hrv-chat_${stamp()}.zip`, rows: rows.length, raw: recent.length };
}
