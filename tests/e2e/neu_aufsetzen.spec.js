// Neu aufsetzen aus einem Backup, alles löschen, vorhandenes Backup im Ordner nie ungefragt ersetzen
import { test, expect } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { auf } from './mehr.js';
const ZIP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'synthetic', 'synth_backup_beispiel.zip');

const dump = (page) => page.evaluate(async () => {
  const { store } = window.__ekg;
  const [m, a, e, s] = await Promise.all([store.allMeta(), store.allAnalyses(), store.allEntries(), store.allSettings()]);
  return { metas: m.map((x) => x.id).sort(), analyses: a.map((x) => x.id).sort(), failed: a.filter((x) => x.error).length, entries: e.map((x) => x.entry_id).sort(), notes: m.map((x) => x.patch?.note).filter(Boolean), settings: s };
});
async function restored(page) {
  await page.goto('./');
  await expect(page.locator('[data-view="welcome"]')).toBeVisible();
  await page.setInputFiles('#welcome-file', ZIP);
  await page.click('#import-go');
  await expect(page.locator('#import-body')).toContainText('Zum Verlauf', { timeout: 60000 });
  return dump(page);
}
/** Eigenes ergänzen und Vorhandenes verändern */
const mess = (page) => page.evaluate(async () => {
  const { store } = window.__ekg, m = (await store.allMeta())[0];
  await store.putMeta({ ...m, patch: { note: 'geändert' } });
  await store.putMeta({ ...m, id: 'nur-in-der-app' }); await store.putBlob({ ...(await store.getBlob(m.id)), id: 'nur-in-der-app' });
  await store.putEntry({ entry_id: 'nur-in-der-app', datetime: new Date().toISOString(), kind: 'summary' });
  await store.setSetting('settle', 90);
});

test('Neu aufsetzen: genau der Stand des Backups, auch wenn noch eine Auswertung läuft', async ({ page }) => {
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  const orig = await restored(page);
  await mess(page);
  await page.click('nav [data-go="more"]');
  await page.setInputFiles('#import-file', ZIP);
  await expect(page.locator('#import-body')).toContainText('danach weg: 1 Aufnahmen, 1 Einträge');
  page.once('dialog', (d) => d.dismiss());
  await page.click('#import-replace');
  expect((await dump(page)).metas).toContain('nur-in-der-app'); // abgebrochen: nichts passiert
  await page.evaluate(() => { window.__ekg.analyzer.ensureAll(); }); // rechnet „nur-in-der-app“, während ersetzt wird
  page.once('dialog', (d) => d.accept());
  await page.click('#import-replace');
  await expect(page.locator('#import-body')).toContainText('Zum Verlauf', { timeout: 60000 });
  const now = await dump(page);
  expect(now.metas).toEqual(orig.metas);
  expect(now.analyses).toEqual(orig.metas);
  expect(now.failed).toBe(0);
  expect(now.entries).toEqual(orig.entries);
  expect(now.notes).toEqual([]);
  expect(now.settings.prefs.rest_reference.ln_rmssd_mean).toBeTruthy(); // persönliche Einstellungen aus dem Backup
  expect(errors).toEqual([]);
});

test('Neu aufsetzen bei vollem Speicher: alles bleibt, wie es war', async ({ page }) => {
  await restored(page);
  await mess(page);
  const before = await dump(page);
  await page.click('nav [data-go="more"]');
  await page.setInputFiles('#import-file', ZIP);
  await expect(page.locator('#import-replace')).toBeVisible();
  await page.evaluate(() => { // Speicher voll: nach dem Löschen bricht die Transaktion ab
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (v) { if (this.name === 'entries') { this.transaction.abort(); } return put.call(this, v); };
  });
  page.once('dialog', (d) => d.accept());
  await page.click('#import-replace');
  await expect(page.locator('#import-body')).toContainText('bisherigen Daten sind unverändert');
  const after = await dump(page);
  expect(after.metas).toEqual(before.metas);
  expect(after.entries).toEqual(before.entries);
  expect(after.notes).toEqual(['geändert']);
});

test('Alle Daten löschen: zweimal bestätigen, danach Willkommensseite', async ({ page }) => {
  await restored(page);
  await page.click('nav [data-go="more"]');
  let n = 0;
  page.on('dialog', (d) => (++n === 2 ? d.dismiss() : d.accept())); // erst beim zweiten Mal abbrechen
  await auf(page, '#wipe'); await page.click('#wipe');
  await expect.poll(() => n).toBe(2);
  expect((await dump(page)).metas.length).toBeGreaterThan(0);
  await auf(page, '#wipe'); await page.click('#wipe');
  await expect(page.locator('[data-view="welcome"]')).toBeVisible();
  const s = await dump(page);
  expect([s.metas, s.analyses, s.entries]).toEqual([[], [], []]);
  expect(s.settings.welcomed).toBeUndefined();
});

test('Ordnerwahl nach Datenverlust: vorhandenes hrv-backup.zip bleibt erhalten, danach keine weiteren Kopien', async ({ page }) => {
  await page.addInitScript(() => {
    FileSystemHandle.prototype.queryPermission = async () => 'granted'; FileSystemHandle.prototype.requestPermission = async () => 'granted';
    window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('backup', { create: true });
  });
  await page.goto('./');
  await page.click('#welcome-empty');
  await page.evaluate(async () => {
    const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('backup', { create: true });
    const w = await (await d.getFileHandle('hrv-backup.zip', { create: true })).createWritable(); await w.write(new Uint8Array(54321)); await w.close();
  });
  const files = () => page.evaluate(async () => {
    const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('backup'), o = {};
    for await (const [n, h] of d.entries()) o[n] = (await h.getFile()).size;
    return o;
  });
  await page.click('nav [data-go="more"]');
  await auf(page, '#backup-dir'); await page.click('#backup-dir');
  await expect(page.locator('#toast')).toContainText('liegt weiter im Ordner: hrv-backup_alt_');
  let f = await files();
  expect(Object.keys(f)).toHaveLength(2);
  expect(f[Object.keys(f).find((n) => n.includes('_alt_'))]).toBe(54321);
  await auf(page, '#backup-now'); await page.click('#backup-now');
  await expect(page.locator('#toast')).toContainText('Vollbackup aktualisiert');
  await expect(page.locator('#toast')).not.toContainText('_alt_');
  await auf(page, '#backup-dir'); await page.click('#backup-dir'); // derselbe Ordner noch einmal
  await expect(page.locator('#toast')).toContainText('Vollbackup aktualisiert');
  f = await files();
  expect(Object.keys(f)).toHaveLength(2);
});
