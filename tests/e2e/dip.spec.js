// Ende-zu-Ende: Dip, Einbruch und die tägliche Nachfrage bis „Baseline“ (erfundene Werte).
import { test, expect } from '@playwright/test';

test('Dip im Tagebuch, Nachfrage nach dem Einbruch auf der Startseite', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('./'); await page.click('#welcome-empty'); await expect(page.locator('[data-view="home"]')).toBeVisible();
  const card = page.locator('#crash-follow'), st = (box, v) => page.locator(`${box} [data-q="state"][data-v="${v}"]`);
  const at = (n) => page.evaluate(async (a) => { const { addDays, dayOf } = await import('./survey.js'); const k = addDays(dayOf(Date.now()), -a); return (await window.__ekg.store.getEntry('day-' + k)) || null; }, n);
  const saved = () => expect(page.locator('#diary-saved')).toHaveText('gespeichert', { timeout: 5000 });
  await expect(card).toBeHidden();
  await page.click('nav [data-go="diary"]'); await st('#diary', 'dip').click(); await saved();
  expect(await at(0)).toMatchObject({ q_dip: 1, q_crash: 0, q_wired: 0 });
  await page.click('nav [data-go="home"]'); await expect(card).toBeHidden(); // nach einem Dip keine Nachfrage
  // gestern Einbruch, heute noch offen
  await page.click('nav [data-go="diary"]'); await st('#diary', 'dip').click(); await expect.poll(() => at(0)).toBe(null);
  await page.click('#day-prev'); await expect(page.locator('#day-sub')).toHaveText('gestern'); await st('#diary', 'crash').click(); await saved(); await expect.poll(async () => (await at(1))?.q_crash).toBe(1);
  await page.click('nav [data-go="home"]'); await expect(card).toBeVisible(); await expect(card).toContainText('Tag 2: Wie ist es heute?');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await st('#crash-follow', 'wired').click(); await expect(card).toContainText('Morgen fragt die App wieder');
  expect(await at(0)).toMatchObject({ kind: 'day', q_wired: 1, q_crash: 0 });
  await st('#crash-follow', 'none').click(); await expect(card).toContainText('der Einbruch ist beendet');
  expect(await at(0)).toMatchObject({ q_wired: 0, q_crash: 0, q_dip: 0 });
  // im Tagebuch steht dieselbe Frage mit der Antwort; andere Angaben lassen sie unverändert
  await page.click('nav [data-go="diary"]'); await expect(st('#diary', 'none')).toHaveText('Baseline'); await expect(st('#diary', 'none')).toHaveAttribute('aria-checked', 'true');
  await page.click('#q-short'); await expect(st('#diary', 'none')).toBeVisible();
  await page.click('nav [data-go="home"]'); await expect(card).toBeHidden(); // beantwortet
});
