// Ende-zu-Ende: Nacht-HRV mit und ohne Einbruch, Baseline im Überblick und als Linie im Tagebuch-Verlauf (erfundene Werte).
import { test, expect } from '@playwright/test';

test('Nacht-HRV: Mittel je Art von Tag, Baseline und Korridor ohne Einbruchstage', async ({ page }) => {
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.setViewportSize({ width: 360, height: 780 }); await page.goto('./'); await page.click('#welcome-empty'); await expect(page.locator('[data-view="home"]')).toBeVisible();
  await page.evaluate(async () => {
    const { addDays, dayOf } = await import('./survey.js'), t = dayOf(Date.now());
    for (let a = 30; a >= 0; a--) { // Einbruch vor 6 bis 3 Tagen, danach zwei Tage tired & wired
      const k = addDays(t, -a), crash = a <= 6 && a >= 3, wired = a === 1 || a === 2;
      await window.__ekg.store.putEntry({ entry_id: 'day-' + k, kind: 'day', datetime: new Date(k + 'T12:00:00').toISOString(), garmin_night_hrv_ms: a === 0 ? 45 : crash ? 38 : wired ? 43 : 48 + (a % 3),
        ...(a ? { q_fatigue: crash ? 8 : 4, q_crash: Number(crash), q_wired: Number(wired), q_dip: 0 } : {}) });
    }
  });
  await page.click('nav [data-go="history"]');
  const card = page.locator('#ov-nights'); await expect(card).toContainText('Baseline 49 ms, Korridor 48 bis 50 ms'); await expect(card).toContainText('Schnitt der letzten 7 Tage: 40 ms, unter dem Korridor');
  await expect(card.locator('.ov-tile b')).toHaveText(['49', '38', '–']); await expect(card).toContainText('11 ms unter dem Wert an normalen Tagen');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  if (process.env.BILDER) await card.screenshot({ path: process.env.BILDER + '/karte.png' });
  await page.click('[data-tab="tagebuch"]'); const fig = page.locator('figure', { hasText: 'Garmin-Nacht-HRV' });
  await expect(fig).toContainText('Baseline 49'); if (process.env.BILDER) await fig.screenshot({ path: process.env.BILDER + '/kurve.png' });
  expect(errors).toEqual([]);
});
