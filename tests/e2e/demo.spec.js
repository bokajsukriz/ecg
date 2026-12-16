import { test, expect } from '@playwright/test';
test('Demo-Gurt: Aufnahme läuft und wird gespeichert', async ({ page }) => {
  await page.goto('./');
  await page.click('#demo');
  await expect(page.locator('#start')).toBeEnabled();
  await page.click('#start');
  await page.waitForTimeout(4000);
  await expect(page.locator('#recinfo')).toContainText('EKG-Samples');
  await page.click('#stop');
  await expect(page.locator('#list li')).toHaveCount(1);
});
