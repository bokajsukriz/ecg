// Zip-Cache im Vollbackup und Taktung geplanter Backups.
import { describe, it, expect, vi, beforeEach } from 'vitest';

const metas = [];
const settings = {};
const zipCalls = vi.fn();
vi.mock('../../docs/store.js', () => ({
  allMeta: async () => metas, allEntries: async () => [], allAnalyses: async () => [], allSettings: async () => ({}),
  getSetting: async (k) => settings[k] ?? null, setSetting: async (k, v) => { settings[k] = v; }, isProtected: async () => settings.geschuetzt,
}));
vi.mock('../../docs/prefs.js', () => ({ settingsJson: () => '{}', load: async () => ({}) }));
vi.mock('../../docs/recfiles.js', () => ({
  recordingZipBytes: async (m) => { zipCalls(m.id); if (m.kaputt) throw new Error('unlesbar'); return new TextEncoder().encode(`zip:${m.id}:${m.note || ''}`); },
  exportName: () => 'x.zip', APP: 'EKG-Logger', APP_VERSION: 'test',
}));
const { buildBackup, ownName, keepForeign, backupDelay, backupState, BACKUP_MIN_GAP_MS, BACKUP_DEBOUNCE_MS, _zipCache } = await import('../../docs/backup.js');

beforeEach(() => { metas.length = 0; zipCalls.mockClear(); _zipCache.clear(); });
const meta = (id, extra = {}) => ({ id, started: `2027-01-0${id}T06:00:00Z`, status: 'done', ...extra });

describe('Zip-Cache im Vollbackup', () => {
  it('zweiter Lauf ohne Änderung baut keine ZIPs neu', async () => {
    metas.push(meta(1), meta(2));
    await buildBackup();
    expect(zipCalls).toHaveBeenCalledTimes(2);
    await buildBackup();
    expect(zipCalls).toHaveBeenCalledTimes(2);
  });
  it('geänderte meta (Notiz) führt zu neuen Bytes, andere bleiben im Cache', async () => {
    metas.push(meta(1), meta(2));
    await buildBackup();
    const before = _zipCache.get(1).bytes;
    metas[0] = meta(1, { note: 'neu' });
    await buildBackup();
    expect(zipCalls).toHaveBeenCalledTimes(3);
    expect(_zipCache.get(1).bytes).not.toBe(before);
    expect(new TextDecoder().decode(_zipCache.get(1).bytes)).toContain('neu');
  });
  it('entfernt Einträge nicht mehr vorhandener Aufnahmen, aber nicht bei inkrementellem Backup', async () => {
    metas.push(meta(1), meta(2));
    await buildBackup();
    await buildBackup({ ids: [1] });
    expect([..._zipCache.keys()].sort()).toEqual([1, 2]);
    metas.pop();
    await buildBackup();
    expect([..._zipCache.keys()]).toEqual([1]);
  });
});

describe('Backup trotz unlesbarer Messung, eigener Dateiname', () => {
  const dir = (files) => ({ files, async getFileHandle(n, o) { if (!(n in files) && !o?.create) throw Object.assign(new Error('fehlt'), { name: 'NotFoundError' }); return { getFile: async () => new Blob([files[n]]), createWritable: async () => { let d; return { write: async (b) => { d = await b.text(); }, close: async () => { files[n] = d; } }; } }; }, async removeEntry(n) { delete files[n]; } });
  beforeEach(() => { for (const k of Object.keys(settings)) delete settings[k]; });
  it('eine unlesbare Messung wird übersprungen und genannt; einzeln angefordert bleibt es ein Fehler', async () => {
    metas.push(meta(1), meta(2, { kaputt: true }));
    const b = await buildBackup(); expect(b.count).toBe(1); expect(b.missing).toContain('Nicht lesbar'); expect(b.missing).toContain('2.1.2027'); expect(b.garminText).toContain('Nicht lesbar');
    await expect(buildBackup({ ids: [2] })).rejects.toThrow('unlesbar');
  });
  it('fremde Datei unter demselben Namen: künftig eigener Name; eigene oder unterbrochene bleibt', async () => {
    const d = dir({ 'hrv-backup.zip': 'x'.repeat(50) });
    expect(await ownName(d)).toBe('hrv-backup.zip'); // noch kein eigenes Backup: keepForeign hebt die alte Datei auf
    settings.lastAutoBackup = { name: 'hrv-backup.zip', size: 50 }; expect(await ownName(d)).toBe('hrv-backup.zip');
    settings.lastAutoBackup.size = 40; settings.backupWriting = 50; expect(await ownName(d)).toBe('hrv-backup.zip');
    settings.backupWriting = 40; const n = await ownName(d); expect(n).toMatch(/^hrv-backup_[0-9a-f]{4}\.zip$/); expect(await ownName(d)).toBe(n);
  });
  it('fehlt im neuen Backup etwas, bleibt das letzte vollständige erhalten, aber nur einmal', async () => {
    const d = dir({ 'hrv-backup.zip': 'alt' });
    settings.lastAutoBackup = { name: 'hrv-backup.zip', size: 3 };
    expect(await keepForeign(d, 'hrv-backup.zip', false)).toBe(null);
    const k = await keepForeign(d, 'hrv-backup.zip', true); expect(d.files[k]).toBe('alt');
    settings.lastAutoBackup.incomplete = 'x'; expect(await keepForeign(d, 'hrv-backup.zip', true)).toBe(null);
  });
});
describe('backupDelay', () => {
  const now = 1e12;
  it('ohne letztes Backup nur Entprellung', () => expect(backupDelay(null, now)).toBe(BACKUP_DEBOUNCE_MS));
  it('letztes Backup lange her: Entprellung', () => expect(backupDelay(now - BACKUP_MIN_GAP_MS - 1, now)).toBe(BACKUP_DEBOUNCE_MS));
  it('letztes Backup vor 3 min: Rest bis 10 min', () => expect(backupDelay(now - 180000, now)).toBe(BACKUP_MIN_GAP_MS - 180000));
});

describe('backupState: alle 3 Tage im geschützten Speicher', () => {
  const at = (day, h) => new Date(2026, 11, day, h), set = (o) => { for (const k of Object.keys(settings)) delete settings[k]; Object.assign(settings, o); };
  const last = { at: at(20, 8).toISOString(), from: at(20, 7).toISOString() };
  it('am 3. Kalendertag fällig, auch zu früherer Uhrzeit, vorher nicht', async () => {
    set({ geschuetzt: true, lastAutoBackup: last, backupChanged: at(21, 9).toISOString() });
    expect(await backupState(+at(22, 23))).toMatchObject({ calm: true, due: false, pending: true, delay: 3600000, dueAt: +at(23, 0) });
    expect(await backupState(+at(23, 6))).toMatchObject({ due: true, pending: true, delay: BACKUP_DEBOUNCE_MS });
  });
  it('ohne Änderung seit dem letzten Backup steht nichts aus; Änderung während des Schreibens zählt', async () => {
    set({ geschuetzt: true, lastAutoBackup: last, backupChanged: at(20, 6).toISOString() });
    expect((await backupState(+at(25, 6))).pending).toBe(false);
    settings.backupChanged = new Date(+at(20, 7) + 1000).toISOString();
    expect((await backupState(+at(25, 6))).pending).toBe(true);
  });
  it('nie gesichert oder Uhr verstellt: sofort fällig; ohne geschützten Speicher bleibt der kurze Takt', async () => {
    set({ geschuetzt: true }); expect((await backupState(+at(20, 9))).due).toBe(true);
    set({ geschuetzt: true, lastAutoBackup: last }); expect((await backupState(+at(1, 9))).due).toBe(true);
    set({ geschuetzt: false, lastAutoBackup: last }); expect(await backupState(+at(20, 8) + 180000)).toMatchObject({ calm: false, due: true, delay: BACKUP_MIN_GAP_MS - 180000 });
  });
});
