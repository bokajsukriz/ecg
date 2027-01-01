// Umzug in den geschützten Speicher (Storage Bucket): vollständig oder gar nicht, nie mit leerer Datenbank weiter
import { test, expect } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { auf } from './mehr.js';
const ZIP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'synthetic', 'synth_backup_beispiel.zip');

/** Zusage „dauerhaft speichern“ wie bei einer installierten App */
async function grant(page) {
  const c = await page.context().newCDPSession(page);
  const { targetInfo } = await c.send('Target.getTargetInfo');
  await c.send('Browser.grantPermissions', { origin: 'http://127.0.0.1:8123', permissions: ['durableStorage'], browserContextId: targetInfo.browserContextId });
}
const snapshot = (page) => page.evaluate(async () => {
  const { store } = window.__ekg, st = await store.storageState();
  const metas = await store.allMeta(), sum = async (u8) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', u8))].join();
  const blobs = []; for (const m of metas) { const b = await store.getBlob(m.id); blobs.push(b ? await sum(b.zip) : null); }
  const chunks = await store.getChunks('eigen');
  return { home: st.home, problem: st.problem, persisted: st.persisted, metas: JSON.stringify(metas), blobs, entries: JSON.stringify(await store.allEntries()), chunks: JSON.stringify(chunks, (k, v) => (ArrayBuffer.isView(v) ? [v.constructor.name, ...v] : v)),
    analyses: JSON.stringify(await store.allAnalyses()), dir: (await store.getSetting('backupDir'))?.name, mainThere: (await indexedDB.databases()).some((d) => d.name === 'ekg-logger') };
});
/** Bestand im alten Hauptspeicher: Import, eigene Aufnahme mit Datenblöcken, Backup-Ordner */
async function oldStock(page) {
  await page.goto('./');
  await expect(page.locator('[data-view="welcome"]')).toBeVisible();
  await page.setInputFiles('#welcome-file', ZIP);
  await page.click('#import-go');
  await expect(page.locator('#import-body')).toContainText('Zum Verlauf', { timeout: 60000 });
  await page.evaluate(async () => {
    const { store } = window.__ekg;
    for (let n = 0; n < 130; n++) await store.putChunk({ recId: 'eigen', n, frames: [{ seq: n, s: new Int32Array([n, -n]) }], rr: [], markers: [] });
    await store.setSetting('backupDir', await (await navigator.storage.getDirectory()).getDirectoryHandle('backup', { create: true }));
  });
  const s = await snapshot(page);
  expect(s).toMatchObject({ home: 'main', problem: 'zusage' }); // ohne Zusage bleibt alles, wo es ist
  await page.goto('./#more');
  await expect(page.locator('#storage-info')).toContainText('noch nicht');
  return s;
}
const data = ({ metas, blobs, entries, chunks, analyses, dir }) => ({ metas, blobs, entries, chunks, analyses, dir });

test('Umzug: alles kommt unverändert an, alte Datenbank verschwindet, Löschen bringt nichts zurück', async ({ page }) => {
  const before = await oldStock(page);
  await grant(page);
  await page.reload();
  let s = await snapshot(page);
  expect(s).toMatchObject({ home: 'bucket', problem: null, persisted: true });
  expect(data(s)).toEqual(data(before));
  expect(s.mainThere).toBe(true); // erst nach einem Start aus dem neuen Ort
  await page.reload();
  await expect.poll(async () => (await snapshot(page)).mainThere, { timeout: 15000 }).toBe(false);
  s = await snapshot(page);
  expect(s.home).toBe('bucket'); expect(data(s)).toEqual(data(before));
  await expect(page.locator('#storage-info')).toContainText('Geschützter Speicher: an');
  await expect(page.locator('#move-retry')).toBeHidden();
  page.on('dialog', (d) => d.accept());
  await auf(page, '#wipe'); await page.click('#wipe');
  await expect(page.locator('[data-view="welcome"]')).toBeVisible();
  await page.reload();
  await expect(page.locator('[data-view="welcome"]')).toBeVisible();
  expect(await snapshot(page)).toMatchObject({ home: 'bucket', metas: '[]', entries: '[]' });
});

test('Umzug scheitert unterwegs: Hauptspeicher bleibt gültig, auf Knopfdruck neuer Versuch', async ({ page }) => {
  const before = await oldStock(page);
  await grant(page);
  await page.addInitScript(() => {
    if (sessionStorage.getItem('stoeren') === 'nein') return;
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (v, ...k) { // beim Kopieren verfälschter Datenblock
      if (this.name === 'chunks' && v.n === 77) v = { ...v, frames: [] };
      return put.call(this, v, ...k);
    };
  });
  await page.reload();
  let s = await snapshot(page);
  expect(s).toMatchObject({ home: 'main', problem: 'pruefung' });
  expect(data(s)).toEqual(data(before));
  expect(await page.evaluate(async () => (await navigator.storageBuckets.keys()).includes('ekg-daten'))).toBe(false);
  await page.evaluate(() => sessionStorage.setItem('stoeren', 'nein'));
  await page.reload(); // von selbst erst nach einem Tag wieder
  expect((await snapshot(page)).home).toBe('main');
  await auf(page, '#move-retry'); await expect(page.locator('#move-retry')).toBeVisible();
  await auf(page, '#move-retry'); await page.click('#move-retry');
  await expect.poll(async () => { try { return (await snapshot(page)).home; } catch { return null; } }).toBe('bucket');
  expect(data(await snapshot(page))).toEqual(data(before));
});

test('Zweites Fenster offen: kein Umzug, solange dort noch geschrieben werden kann', async ({ page, context }) => {
  const before = await oldStock(page);
  await grant(page);
  const p2 = await context.newPage();
  await p2.goto('./'); await expect(p2.locator('[data-view]:visible')).toHaveCount(1);
  expect(await snapshot(p2)).toMatchObject({ home: 'main', problem: 'fenster' });
  await page.close();
  await grant(p2); // die Zusage hing an der Test-Verbindung des geschlossenen Fensters
  await p2.reload();
  const s = await snapshot(p2);
  expect(s).toMatchObject({ home: 'bucket', problem: null }); expect(data(s)).toEqual(data(before));
});

test('Geschützter Speicher lässt sich nicht öffnen: Fehlermeldung statt leerer App, Daten danach wieder da', async ({ page }) => {
  const before = await oldStock(page);
  await grant(page);
  await page.reload(); await snapshot(page);
  await page.reload();
  await expect.poll(async () => (await snapshot(page)).mainThere, { timeout: 15000 }).toBe(false);
  await page.addInitScript(() => { if (!sessionStorage.getItem('geht')) StorageBucketManager.prototype.open = async () => { throw new Error('gestört'); }; });
  await page.reload();
  await expect(page.locator('#banner')).toContainText('geschützte Speicher lässt sich gerade nicht öffnen');
  await expect(page.locator('[data-view="welcome"]')).toBeHidden();
  await page.evaluate(() => sessionStorage.setItem('geht', '1'));
  await page.reload();
  expect(data(await snapshot(page))).toEqual(data(before));
});

test('Neue App ohne Daten: gleich im geschützten Speicher; Backup enthält keinen Umzugs-Vermerk', async ({ page }) => {
  await page.goto('about:blank'); await grant(page);
  await page.goto('./');
  await expect(page.locator('[data-view="welcome"]')).toBeVisible();
  await page.setInputFiles('#welcome-file', ZIP);
  await page.click('#import-go');
  await expect(page.locator('#import-body')).toContainText('Zum Verlauf', { timeout: 60000 });
  expect((await snapshot(page)).home).toBe('bucket');
  expect(await page.evaluate(async () => Object.keys(await window.__ekg.store.allSettings()).filter((k) => /umzug|datenort|mark/i.test(k)))).toEqual([]);
});

test('Automatisches Backup: im geschützten Speicher erst am dritten Tag, dann beim Start nachgeholt', async ({ page }) => {
  await page.goto('about:blank'); await grant(page);
  await page.addInitScript(() => { FileSystemHandle.prototype.queryPermission = async () => 'granted'; FileSystemHandle.prototype.requestPermission = async () => 'granted'; });
  await page.goto('./?demo&speed=40');
  await page.click('#welcome-empty');
  const lastAt = () => page.evaluate(async () => (await window.__ekg.store.getSetting('lastAutoBackup'))?.at ?? null);
  await page.evaluate(async () => {
    const { store } = window.__ekg;
    await store.setSetting('backupDir', await (await navigator.storage.getDirectory()).getDirectoryHandle('backup', { create: true }));
    const at = new Date(Date.now() - 86400000).toISOString(); // gestern gesichert
    await store.setSetting('lastAutoBackup', { at, from: at, name: 'hrv-backup.zip', size: 1 });
  });
  const before = await lastAt();
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="ruhe"]');
  await expect(page.locator('#result')).toContainText('Nächstes automatisches Backup ab', { timeout: 60000 });
  await page.evaluate(() => dispatchEvent(new Event('pagehide'))); // Verlassen der App löst es auch nicht aus
  await page.waitForTimeout(500);
  expect(await lastAt()).toBe(before);
  // drei Tage später geöffnet: ausstehendes Backup läuft ohne neue Änderung
  await page.evaluate(async () => { const at = new Date(Date.now() - 3 * 86400000).toISOString(); await window.__ekg.store.setSetting('lastAutoBackup', { at, from: at, name: 'hrv-backup.zip', size: 1 }); });
  await page.goto('./?demo&speed=40#more'); await page.reload();
  await expect.poll(async () => Date.now() - Date.parse(await lastAt()) < 60000, { timeout: 40000 }).toBe(true);
});
