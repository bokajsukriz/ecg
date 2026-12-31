// Automatisches Backup nach der Messung: echter Ordner-Handle aus dem Browser-Speicher (OPFS) als Backup-Ordner.
// Wie Chrome auf Android nach einem Neustart: queryPermission meldet „prompt“, bis requestPermission aus einem Tipp kommt.
import { test, expect } from '@playwright/test';

async function setup(page, { grant }) {
  await page.addInitScript((g) => {
    const P = FileSystemHandle.prototype;
    window.__perm = { granted: false, asked: 0, activeOnAsk: null };
    P.queryPermission = async function () { return window.__perm.granted ? 'granted' : 'prompt'; };
    P.requestPermission = async function () {
      window.__perm.asked++; window.__perm.activeOnAsk = navigator.userActivation.isActive;
      if (g && navigator.userActivation.isActive) window.__perm.granted = true;
      return window.__perm.granted ? 'granted' : 'denied';
    };
  }, grant);
  await page.goto('./?demo&speed=40');
  await page.click('#welcome-empty');
  await expect(page.locator('[data-view="home"]')).toBeVisible();
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    await window.__ekg.store.setSetting('backupDir', await root.getDirectoryHandle('backup', { create: true }));
  });
}
const files = (page) => page.evaluate(async () => {
  const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('backup');
  const names = []; for await (const [n] of dir.entries()) names.push(n);
  return names;
});

test('Backup nach der Messung: Erlaubnis wird beim Start-Tipp geholt, danach wird geschrieben', async ({ page }) => {
  await setup(page, { grant: true });
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="ruhe"]');
  await expect(page.locator('[data-view="result"] .tiles')).toBeVisible({ timeout: 60000 });
  await expect(page.locator('#result')).toContainText('Vollbackup aktualisiert: hrv-backup.zip', { timeout: 15000 });
  const perm = await page.evaluate(() => window.__perm);
  expect(perm).toMatchObject({ asked: 1, activeOnAsk: true, granted: true });
  expect(await files(page)).toContain('hrv-backup.zip');
});

test('Backup nach der Messung ohne Erlaubnis: deutliche Meldung oben und Knopf, nichts still verschluckt', async ({ page }) => {
  await setup(page, { grant: false });
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="ruhe"]');
  await expect(page.locator('[data-view="result"] .tiles')).toBeVisible({ timeout: 60000 });
  await expect(page.locator('#banner')).toContainText('braucht wieder deine Erlaubnis', { timeout: 15000 });
  await expect(page.locator('#result [data-act="backup-now"]')).toBeVisible();
  expect(await files(page)).not.toContain('hrv-backup.zip');
  await page.click('nav [data-go="more"]');
  await expect(page.locator('#backup-status')).toContainText('ohne Erfolg');
});
