// Ende-zu-Ende: Auftrag kopieren, Antwort des Chats einfügen, prüfen, übernehmen, zurücknehmen (erfundene Werte)
import { test, expect } from '@playwright/test';
import { auf } from './mehr.js';

test('Tagebuch aus Akte nachtragen', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('./'); await page.click('#welcome-empty');
  const key = (n) => page.evaluate(async (a) => { const { addDays, dayOf } = await import('./survey.js'); return addDays(dayOf(Date.now()), -a); }, n);
  const get = async (n) => page.evaluate((k) => window.__ekg.store.getEntry('day-' + k), await key(n));
  const [d1, d2, d3] = [await key(1), await key(2), await key(3)];
  // gestern selbst ausgefüllt
  await page.click('nav [data-go="diary"]'); await page.click('#day-prev'); await page.click('[data-q="q_fatigue"][data-v="3"]');
  await expect(page.locator('#diary-saved')).toHaveText('gespeichert'); await expect(page.locator('#diary-est')).toHaveCount(0);
  await page.click('nav [data-go="more"]'); await auf(page, '#open-nachtrag'); await page.click('#open-nachtrag');
  await page.click('#nt-copy'); await expect(page.locator('#nt-copied')).toContainText('Kopiert');
  const prompt = await page.evaluate(() => navigator.clipboard.readText());
  expect(prompt).toContain(`{"datum":"${d1}","erschoepfung":3}`); expect(prompt).toContain(`bis ${d1}`);
  const answer = '```json\n' + JSON.stringify({ format: 'paispace-nachtrag', version: 1, tage: [
    { datum: d3, befinden: 2, erschoepfung: 8, zustand: 'einbruch', symptome: { Herzrasen: 2 }, notiz: 'Lag <b>nur</b> im Bett' }, { datum: d2, befinden: 3, erschoepfung: 7, zustand: 'nein' },
    { datum: d1, erschoepfung: 9, kopfschmerz: 2 }] }) + '\n```\nUnsicher bei den ersten Tagen.';
  await page.fill('#nt-text', answer); await page.click('#nt-check');
  await expect(page.locator('#nt-status')).toContainText('3 Tage erkannt'); await expect(page.locator('#nt-preview')).toContainText('Lag <b>nur</b> im Bett');
  await expect(page.locator(`[data-nt="${d1}"]`)).not.toBeChecked(); await expect(page.locator('#nt-apply')).toHaveText('2 Tage übernehmen');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT, fullPage: true });
  await page.check(`[data-nt="${d1}"]`); await page.click('#nt-apply'); await expect(page.locator('#nt-status')).toContainText('3 Tage nachgetragen');
  expect(await get(1)).toMatchObject({ q_fatigue: 3, q_headache: 2, quality: 'teils nachgetragen, geschätzt' });
  await page.click('#nt-undo'); await expect(page.locator('#toast')).toContainText('Rückgängig gemacht');
  expect(await get(3)).toBeUndefined(); expect(await get(1)).toMatchObject({ q_fatigue: 3, q_headache: null, quality: 'eigene Angabe' });
  await page.fill('#nt-text', answer); await page.click('#nt-check'); await page.click('#nt-apply'); await expect(page.locator('#nt-status')).toContainText('2 Tage nachgetragen');
  // Hinweis im Tagebuch, bleibt nach einer Änderung und im Backup
  await page.click('nav [data-go="diary"]'); for (let i = 0; i < 3; i++) await page.click('#day-prev');
  await expect(page.locator('#diary-est')).toContainText('geschätzt'); await expect(page.locator('#diary [data-q="state"][data-v="crash"]')).toHaveAttribute('aria-checked', 'true');
  expect(await get(3)).toMatchObject({ q_fatigue: 8, quality: 'nachgetragen, geschätzt' });
  await page.click('[data-q="q_fatigue"][data-v="6"]'); await expect.poll(async () => (await get(3)).q_fatigue).toBe(6);
  await page.evaluate(async () => { const { backup, importer } = window.__ekg, { blob } = await backup.buildBackup(); await importer.replaceAll(await importer.inspect([new File([blob], 'b.zip')])); });
  expect(await get(3)).toMatchObject({ q_fatigue: 6, q_crash: 1, wellbeing_0_10: 2, symptoms: 'Herzrasen:2', quality: 'teils nachgetragen, geschätzt' });
  // Verlauf und Startseite: als geschätzt markiert
  await page.click('nav [data-go="history"]'); await page.click('[data-tab="ueberblick"]'); await expect(page.locator('.ov-key')).toContainText('nachgetragen, geschätzt'); await expect(page.locator('#ov-big .ov-est').first()).toBeAttached();
  await page.click('[data-tab="tagebuch"]'); await expect(page.locator('#history .tc-dot.soft').first()).toBeAttached(); await expect(page.locator('#history td.lv.est')).toHaveCount(1);
  // entfernen: am Tag selbst bleibt die geänderte Erschöpfung, dann alles übrige auf der Seite
  await page.click('nav [data-go="diary"]'); for (let i = 0; i < 3; i++) await page.click('#day-prev');
  page.on('dialog', (d) => d.accept()); await page.click('#diary-est-del'); await expect(page.locator('#diary-est')).toHaveCount(0);
  expect(await get(3)).toMatchObject({ q_fatigue: 6, q_crash: null, wellbeing_0_10: null, note: null, quality: 'eigene Angabe' });
  await page.click('nav [data-go="more"]'); await auf(page, '#open-nachtrag'); await page.click('#open-nachtrag'); await expect(page.locator('[data-est]')).toHaveCount(1);
  await page.click('#nt-est-all'); await page.click('#nt-est-del'); await expect(page.locator('#nt-est-status')).toContainText('Bei 1 Tag entfernt'); expect(await get(2)).toBeUndefined();
  await page.click('#nt-undo'); await expect(page.locator('[data-est]')).toHaveCount(1); expect(await get(2)).toMatchObject({ q_fatigue: 7 });
});
