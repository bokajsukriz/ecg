// Ende-zu-Ende: Verlauf → Extraschläge mit synthetischen Aufnahmen: Zählung wie in den Messungen, Öffnen per Tipp, schmales Handy, dunkel.
import { test, expect } from '@playwright/test';
import path from 'node:path';
const FIX = 'tests/fixtures/synthetic';
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test('Extraschläge: Übersicht über alle Messungen', async ({ page }) => {
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.clock.setFixedTime(new Date('2027-01-20T12:00:00+01:00')); // die synthetischen Aufnahmen sind vom Januar 2027
  await page.setViewportSize({ width: 360, height: 780 }); await page.goto('./');
  await page.click('#welcome-empty'); await expect(page.locator('[data-view="home"]')).toBeVisible();
  await page.click('nav [data-go="history"]'); await page.click('[data-tab="extraschlaege"]'); await page.click('[data-hrange=""]');
  await expect(page.locator('#history')).toContainText('Noch keine ausgewertete Messung');

  await page.click('nav [data-go="more"]');
  await page.setInputFiles('#import-file', ['synth_01_ruhe_normal.zip', 'synth_03_extraschlaege.zip', 'synth_10_gehen_extraschlaege.zip'].map((f) => path.join(FIX, f)));
  await page.locator('#import-body button:not(.secondary)').first().click();
  await expect.poll(() => page.evaluate(async () => (await window.__ekg.store.allAnalyses()).filter((a) => a.beats).length), { timeout: 60000 }).toBe(3);
  await page.click('nav [data-go="history"]'); await expect(page.locator('[data-tab="extraschlaege"]')).toHaveAttribute('aria-selected', 'true');

  const sum = await page.evaluate(async () => (await window.__ekg.store.allAnalyses()).reduce((s, a) => s + a.row.extraschlaege, 0));
  expect(sum).toBeGreaterThan(1);
  await expect(page.locator('#eb-head h2')).toHaveText(`${sum} Extraschläge in 3 Messungen`);
  await expect(page.locator('#eb-latest svg')).toHaveCount(3); await expect(page.locator('#eb-list tbody tr')).toHaveCount(2); await expect(page.locator('.eb-bar').first()).toBeVisible();
  await noOverflow(page); await page.screenshot({ path: 'test-results/extraschlaege-handy.png', fullPage: true });
  await page.emulateMedia({ colorScheme: 'dark' }); await page.screenshot({ path: 'test-results/extraschlaege-dunkel.png', fullPage: true });
  await page.locator('#eb-list .eb-open').first().click(); await expect(page.locator('#beat-strips')).toBeVisible();
  expect(errors).toEqual([]);
});
