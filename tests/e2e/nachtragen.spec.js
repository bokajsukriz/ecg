// Ruhemessung ohne Aufnahme von Hand nachtragen, ändern, im Backup erhalten
import { test, expect } from '@playwright/test';

test('Ruhemessung nachtragen: im Verlauf sichtbar, änderbar, im Backup enthalten', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('./');
  await page.click('#welcome-empty');
  await page.click('nav [data-go="history"]'); await page.click('[data-tab="ruhe"]');
  await page.uncheck('#f-summaries'); // ausgeblendet: nach dem Speichern trotzdem sichtbar
  await page.click('#hist-filter [data-go="manual"]');
  const day = await page.evaluate(() => { const d = new Date(Date.now() - 86400000), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; });
  await page.fill('#mn-date', day); await page.fill('#mn-time', '07:30');
  await page.click('#mn-form button:not([type])');
  await expect(page.locator('#mn-status')).toHaveText('Bitte Puls oder RMSSD eintragen.');
  await page.fill('#mn-hr', '62'); await page.fill('#mn-rmssd', '31.5'); await page.selectOption('#mn-posture', 'sitzend'); await page.fill('#mn-note', 'Aufnahme verloren');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.click('#mn-form button:not([type])');
  for (const t of ['Nachgetragene Messung', 'Elite HRV', 'Zählt wie eine eigene Messung', '62 /min', '31.5 ms', 'sitzend', 'morgens', 'Aufnahme verloren']) await expect(page.locator('#result')).toContainText(t);
  // ändern: derselbe Eintrag, kein zweiter
  await page.click('#result [data-act="edit"]');
  await expect(page.locator('#mn-time')).toHaveValue('07:30');
  await page.fill('#mn-hr', '64'); await page.click('#mn-form button:not([type])');
  await expect(page.locator('#result')).toContainText('64 /min');
  await page.click('nav [data-go="history"]');
  await expect(page.locator('#history tr[data-kind="summary"]')).toHaveCount(1);
  await expect(page.locator('#history tr[data-kind="summary"]')).toContainText('Elite HRV');
  await page.click('nav [data-go="home"]');
  await expect(page.locator('#recent')).toContainText('Ruhe · Elite HRV');
  // Backup und zurück: unverändert
  const [before, after] = await page.evaluate(async () => {
    const { store, backup, importer } = window.__ekg, get = async () => { const { imported, ...e } = (await store.allEntries())[0]; return Object.fromEntries(Object.entries(e).filter(([, v]) => v !== null)); };
    const a = await get(), { blob } = await backup.buildBackup();
    await importer.replaceAll(await importer.inspect([new File([blob], 'b.zip')]));
    return [a, await get()];
  });
  expect(before).toMatchObject({ kind: 'summary', protocol: 'ruhe', hr_bpm: 64, rmssd_ms: 31.5, posture: 'sitzend', context: 'morgens', mode: 'ruhe', counts: 1, source: 'Elite HRV' });
  expect(after).toEqual(before);
});
