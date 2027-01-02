// Ende-zu-Ende: Nacht-HRV mit und ohne Einbruch, Baseline im Überblick und als Linie im Tagebuch-Verlauf (erfundene Werte).
import { test, expect } from '@playwright/test';

test('Nacht-HRV: Mittel je Art von Tag, Baseline und Korridor ohne Einbruchstage', async ({ page }) => {
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.setViewportSize({ width: 360, height: 780 }); await page.goto('./'); await page.click('#welcome-empty'); await expect(page.locator('[data-view="home"]')).toBeVisible();
  await page.evaluate(async () => {
    const { addDays, dayOf } = await import('./survey.js'), t = dayOf(Date.now()), watch = [];
    for (let a = 30; a >= 0; a--) { // Einbruch vor 6 bis 3 Tagen, danach zwei Tage tired & wired
      const k = addDays(t, -a), crash = a <= 6 && a >= 3, wired = a === 1 || a === 2;
      await window.__ekg.store.putEntry({ entry_id: 'day-' + k, kind: 'day', datetime: new Date(k + 'T12:00:00').toISOString(), garmin_night_hrv_ms: a === 0 ? 45 : crash ? 38 : wired ? 43 : 48 + (a % 3),
        ...(a ? { garmin_stress: crash ? 45 : 30 + (a % 4), q_fatigue: crash ? 8 : 4, q_crash: Number(crash), q_wired: Number(wired), q_dip: 0 } : {}) });
      watch.push({ date: k, sleep_hr: crash ? 67 : 59 + (a % 3), rhr: crash ? 53 : 56 + (a % 3), bb_max: crash ? 40 : 70 + (a % 5), sleep_resp: 14 + (a % 3) / 10 });
    }
    const { mergeBackup } = await import('./garmin.js'); await mergeBackup({ days: watch, raw: [], state: {}, info: {} });
  });
  await page.click('nav [data-go="history"]');
  const card = page.locator('#ov-states'); await expect(card.locator('#ov-base tr').nth(1)).toHaveText(/Nacht-HRV\s*ms\s*49\s*24 Tage\s*48 bis 50\s*40\s*niedriger als sonst\s*üblich 49/);
  await expect(card.locator('#ov-means tr').nth(1).locator('td')).toHaveText(['4924', '384', '–2']); await expect(card).toContainText('11 ms unter dem Wert an normalen Tagen');
  await expect(card.locator('#ov-base')).toContainText('Ruhepuls (Uhr)');
  await expect(card).toContainText('Nachtpuls 7/min über dem Wert, Ruhepuls 4/min unter dem Wert an normalen Tagen'); await expect(page.locator('#ov-after')).toContainText('Nachtpuls');
  if (process.env.BILDER) { await page.locator('#ov-big').screenshot({ path: process.env.BILDER + '/zeitachse.png' }); await page.locator('#ov-after').screenshot({ path: process.env.BILDER + '/rund.png' }); }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  if (process.env.BILDER) await card.screenshot({ path: process.env.BILDER + '/karte.png' });
  await page.click('[data-tab="tagebuch"]'); const fig = page.locator('figure', { hasText: 'Garmin-Nacht-HRV' });
  await expect(fig).toContainText('Baseline 49'); if (process.env.BILDER) await fig.screenshot({ path: process.env.BILDER + '/kurve.png' });
  expect(errors).toEqual([]);
});

test('Nur 8 normale Tage: vorläufiger Korridor in Karte, Zeitachse und Kurve', async ({ page }) => {
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.setViewportSize({ width: 360, height: 1600 }); await page.goto('./'); await page.click('#welcome-empty'); await expect(page.locator('[data-view="home"]')).toBeVisible();
  await page.evaluate(async () => {
    const { addDays, dayOf } = await import('./survey.js'), t = dayOf(Date.now()), watch = [];
    for (let a = 14; a >= 0; a--) { // Einbruch vor 6 bis 3 Tagen, danach zwei Tage tired & wired
      const k = addDays(t, -a), crash = a <= 6 && a >= 3, wired = a === 1 || a === 2;
      await window.__ekg.store.putEntry({ entry_id: 'day-' + k, kind: 'day', datetime: new Date(k + 'T12:00:00').toISOString(), garmin_night_hrv_ms: a === 0 ? 45 : crash ? 38 : wired ? 43 : 48 + (a % 3),
        ...(a ? { garmin_stress: crash ? 45 : 30 + (a % 4), q_fatigue: crash ? 8 : 4, q_crash: Number(crash), q_wired: Number(wired), q_dip: 0 } : {}) });
      watch.push({ date: k, sleep_hr: crash ? 67 : 59 + (a % 3), rhr: crash ? 53 : 56 + (a % 3), bb_max: crash ? 40 : 70 + (a % 5), sleep_resp: 14 + (a % 3) / 10 });
    }
    const { mergeBackup } = await import('./garmin.js'); await mergeBackup({ days: watch, raw: [], state: {}, info: {} });
  });
  await page.click('nav [data-go="history"]');
  const card = page.locator('#ov-states'); await expect(card.locator('#ov-base tr').nth(1)).toHaveText(/8 Tage\s*48 bis 50\s*vorläufig/); await expect(card).toContainText('aus weniger als 14 Tagen geschätzt');
  await expect(page.locator('#ov-big .ov-band.prelim')).toHaveCount(2); await expect(page.locator('.ov-key')).toContainText('vorläufiger Bereich nachts');
  if (process.env.BILDER) await card.screenshot({ path: process.env.BILDER + '/karte8.png' });
  await page.click('[data-tab="tagebuch"]'); const fig = page.locator('figure', { hasText: 'Garmin-Nacht-HRV' }); await expect(fig.locator('.tc-normal.prelim')).toHaveCount(1);
  if (process.env.BILDER) await fig.screenshot({ path: process.env.BILDER + '/kurve8.png' });
  expect(errors).toEqual([]);
});
