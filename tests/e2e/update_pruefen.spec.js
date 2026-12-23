// „Update prüfen“, wenn die Offline-Version (Service Worker) fehlt: selbst einrichten oder den Grund nennen
import { test, expect } from '@playwright/test';

const registered = (page) => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.active);
async function check(page, text) {
  await page.click('#update-check');
  await expect(page.locator('#update-status')).toContainText(text, { timeout: 30000 });
}

test('Speicher voll: Grund steht da; nach dem Aufräumen richtet derselbe Knopf alles ein', async ({ page, context, baseURL }) => {
  const cdp = await context.newCDPSession(page), origin = new URL(baseURL).origin;
  await cdp.send('Storage.overrideQuotaForOrigin', { origin, quotaSize: 300000 });
  await page.goto('./'); await page.click('#welcome-empty'); await page.click('nav [data-go="more"]');
  await check(page, 'Der Speicher reicht nicht');
  expect(await registered(page)).toBe(false);
  await cdp.send('Storage.overrideQuotaForOrigin', { origin });
  await check(page, 'Aktuell: Version');
  expect(await registered(page)).toBe(true);
});

test('Datei kommt nicht an: sie wird genannt', async ({ page, context }) => {
  let block = true;
  await context.route('**/reference/expected_values.py', (r) => (block ? r.fulfill({ status: 404 }) : r.continue()));
  await page.goto('./'); await page.click('#welcome-empty'); await page.click('nav [data-go="more"]');
  await check(page, 'reference/expected_values.py (HTTP 404)');
  block = false;
  await check(page, 'Aktuell: Version');
});

test('Start der App hakt: Offline-Version wird trotzdem eingerichtet', async ({ page }) => {
  await page.addInitScript(() => { IDBFactory.prototype.open = () => { throw new Error('gestört'); }; });
  await page.goto('./');
  await expect.poll(() => registered(page), { timeout: 20000 }).toBe(true);
});
