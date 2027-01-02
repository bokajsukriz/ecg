// Unterseiten zu den Werten der Startseite (Android-App): Kachel antippen, Zeitraum, zurück. Alle Werte erfunden.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
test.use({ actionTimeout: 10000, viewport: { width: 390, height: 844 } });

// Attrappe unverändert aus android_huelle.spec.js (eine Spezifikation darf keine andere importieren)
const src = fs.readFileSync(new URL('./android_huelle.spec.js', import.meta.url), 'utf8');
const fake = `(${src.slice(src.indexOf('function fakeAndroid()'), src.indexOf('\nconst A = '))})();`;

test.beforeEach(async ({ page }) => {
  const now = new Date(); now.setHours(16, 0, 0, 0);
  await page.clock.setFixedTime(now); // nachmittags, damit es für heute schon Phasen gibt
  await page.addInitScript(fake);
  await page.goto('./'); await page.click('#welcome-empty'); await expect(page.locator('[data-view="home"]')).toBeVisible();
  await page.evaluate(async () => { // 60 Tage Tagebuch und Uhr mit zwei Einbrüchen, 40 Tage Bildschirmzeit
    const { addDays, dayOf } = await import('./survey.js'), { mergeBackup } = await import('./garmin.js'), ST = await import('./screentime.js'), t = dayOf(Date.now()), watch = [], screen = [];
    for (let a = 59; a >= 0; a--) {
      const k = addDays(t, -a), crash = (a >= 10 && a <= 12) || (a >= 30 && a <= 32), hrv = a === 0 ? 41 : crash ? 34 + (a % 2) : 44 + (a % 5), at = new Date(k + 'T00:00:00').getTime();
      await window.__ekg.store.putEntry({ entry_id: 'day-' + k, kind: 'day', datetime: new Date(k + 'T12:00:00').toISOString(), garmin_night_hrv_ms: hrv, q_fatigue: crash ? 8 : 4, q_crash: Number(crash), q_dip: 0, q_wired: 0 });
      watch.push({ date: k, sleep_s: 25000 + (a % 6) * 600, hrv, sleep_hr: crash ? 67 : 57 + (a % 4), rhr: crash ? 65 : 55 + (a % 4), bb_max: crash ? 32 : 64 + (a % 7) * 3, sleep_score: crash ? 48 : 72 + (a % 6) * 3 });
      if (a < 40) screen.push({ date: k, at: a ? at + 2 * 86400000 : Date.now(), seg: [[30000, 1200 + (a % 5) * 300, 'org.example.lesen'], [40000, 900, 'org.example.video'], [50000, 1800, 'com.getsomeheadspace.android']] });
    }
    await mergeBackup({ days: watch, raw: [], state: {}, info: {} });
    await ST.merge({ days: screen, apps: { 'org.example.lesen': 'Lesen', 'org.example.video': 'Video', 'com.getsomeheadspace.android': 'Headspace' } });
    await window.__ekg.store.setSetting('screenTime', true);
  });
  await page.reload();
  await expect(page.locator('#garmin-night [data-go^="value/scr"]')).toHaveCount(2);
});

test('Frühere Tage: Bildschirmzeit ohne Überschrift, ausgegraut ohne Werte, Einbruchstag markiert', async ({ page }) => {
  const strip = page.locator('#garmin-night'), screen = strip.locator('.gz').filter({ hasText: /Bildschirm|Am Stück/ }), back = async (n) => { for (let i = 0; i < n; i++) { const t = await page.locator('#day-head p').first().textContent(); await page.click('[data-dc="prev"]'); await expect(page.locator('#day-head p').first()).not.toHaveText(t); } };
  await expect(strip.locator('h2')).toHaveCount(0); await expect(page.locator('.day-crash')).toHaveCount(0);
  await back(1); await expect(screen).toHaveCount(2); await expect(screen.first()).toHaveAttribute('aria-label', /^Bildschirm \d+ min, .*üblich/); await expect(page.locator('.day-crash')).toHaveCount(0);
  await back(9); await expect(page.locator('.day-crash')).toHaveText('Einbruchstag'); if (process.env.BILDER) await page.screenshot({ path: `${process.env.BILDER}/einbruchstag.png` });
  await back(30); await expect(strip.locator('.gz-none')).toHaveCount(2); await expect(screen.first()).toHaveAttribute('aria-label', 'Bildschirm –, keine Werte'); if (process.env.BILDER) await page.screenshot({ path: `${process.env.BILDER}/ohne-bildschirm.png` });
});

const home = (page) => page.locator('[data-view="home"]'), view = (page) => page.locator('[data-view="value"]');
const tile = (page, key) => page.locator(`#garmin-night [data-go="value/${key}"]`);
const count = async (page) => Number((await page.locator('#value-hist figure svg').getAttribute('aria-label')).match(/(\d+) Werte/)[1]);

test('Kachel Nacht-HRV: Verlauf mit Zeitraum, Auffälliges, Einbrüche, zurück', async ({ page }) => {
  await tile(page, 'night').click();
  await expect(view(page)).toBeVisible();
  await expect(page.locator('#value-title')).toHaveText('Nacht-HRV');
  const range = (name) => page.getByRole('radio', { name });
  await expect(range('Monat')).toHaveAttribute('aria-checked', 'true');
  expect(await count(page)).toBe(30);
  for (const [name, n] of [['7 Tage', 7], ['Alles', 60]]) {
    await range(name).click();
    await expect(range(name)).toHaveAttribute('aria-checked', 'true');
    await expect(range('Monat')).toHaveAttribute('aria-checked', 'false');
    expect(await count(page)).toBe(n);
  }
  await expect(view(page).getByRole('heading', { name: 'Was auffällt' })).toBeVisible();
  await expect(view(page).getByRole('heading', { name: 'Rund um deine Einbrüche' })).toBeVisible();
  await view(page).getByRole('button', { name: 'Zurück' }).click();
  await expect(home(page)).toBeVisible(); await expect(view(page)).toBeHidden();
  await tile(page, 'night').click();
  await expect(view(page)).toBeVisible();
  await page.goBack();
  await expect(home(page)).toBeVisible(); await expect(view(page)).toBeHidden();
});

test('Bildschirm-Kacheln: Kurve und Apps von heute, Phasen am Stück', async ({ page }) => {
  await tile(page, 'scr').click();
  await expect(view(page).getByRole('heading', { name: 'Heute über den Tag' })).toBeVisible();
  const apps = view(page).locator('.card', { has: page.getByRole('heading', { name: 'Heute nach App' }) });
  await expect(apps).toContainText('Lesen'); await expect(apps).toContainText('Video');
  await expect(apps).not.toContainText('Headspace'); // zählt von Haus aus nicht mit
  await view(page).getByRole('button', { name: 'Zurück' }).click();
  await tile(page, 'scr_long').click();
  await expect(view(page).getByRole('heading', { name: 'Heute am Stück' })).toBeVisible();
});

test('Unbekannter Schlüssel zeigt die Startseite; schmal ohne waagerechtes Scrollen', async ({ page }) => {
  await page.evaluate(() => { location.hash = 'value/night'; });
  await expect(view(page)).toBeVisible();
  await page.evaluate(() => { location.hash = 'value/quatsch'; });
  await expect(home(page)).toBeVisible(); await expect(view(page)).toBeHidden();
  await page.setViewportSize({ width: 320, height: 700 });
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  expect(await fits()).toBe(true);
  for (const key of ['sleep_h', 'night', 'sleep_hr', 'rhr', 'bb_max', 'sleep_score', 'scr', 'scr_long']) {
    await page.evaluate((k) => { location.hash = 'value/' + k; }, key);
    await expect(page.locator('#value-hist figure')).toBeVisible();
    await expect(view(page)).toBeVisible();
    expect(await fits(), key).toBe(true);
  }
});

test('Morgen-HRV als Tacho mit Unterseite; die Pulskurve endet eine Stunde nach jetzt und wächst mit', async ({ page }) => {
  const at = async (h, m) => { const d = new Date(); d.setHours(h, m, 0, 0); await page.clock.setFixedTime(d); }, pic = async (n) => { if (process.env.BILDER) for (const scheme of ['light', 'dark']) { await page.emulateMedia({ colorScheme: scheme }); await page.screenshot({ path: `${process.env.BILDER}/${n}-${scheme}.png` }); } };
  await at(14, 0);
  await page.evaluate(async () => { // erfunden: 30 Morgenmessungen ohne heute, 20 Tage Puls, heute bis 13:50
    const { addDays, dayOf } = await import('./survey.js'), { mergeBackup } = await import('./garmin.js'), { timeAt } = await import('./daycurve.js'), t = dayOf(Date.now()), raw = [], S = window.__ekg.store;
    for (let a = 30; a >= 1; a--) { const k = addDays(t, -a); await S.putEntry({ entry_id: 'manuell-' + k, kind: 'summary', datetime: new Date(k + 'T07:30:00').toISOString(), source: 'Test', protocol: 'ruhe', mode: 'morgen', counts: 1, posture: 'liegend', context: 'morgens', hr_bpm: 60 + (a % 4), rmssd_ms: 28 + (a % 6) * 2 }); }
    for (let a = 20; a >= 0; a--) {
      const k = addDays(t, -a), v = []; for (let m = 0; m < (a ? 1440 : 830); m += 2) v.push([timeAt(k, m), Math.round((m > 430 && m < 1350 ? 76 + 6 * Math.sin(m / 95 + a) : 58) + 4 * Math.sin(m * 0.37 + a) + (!a && m >= 640 && m < 690 ? 27 : 0))]);
      raw.push({ key: `puls-tag|${k}`, from: k, to: k, at: 1, json: { heartRateValues: v } });
    }
    await mergeBackup({ days: [], raw, state: {}, info: {} });
  });
  await page.reload();
  const g = tile(page, 'rmssd'), svg = page.locator('#dc-svg'), fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  await expect(g).toHaveAttribute('aria-label', 'Morgen-HRV –, keine Werte'); await expect(svg).toHaveAttribute('data-to', '900');
  await page.evaluate(async () => { const { dayOf } = await import('./survey.js'), k = dayOf(Date.now()); await window.__ekg.store.putEntry({ entry_id: 'manuell-' + k, kind: 'summary', datetime: new Date(k + 'T07:30:00').toISOString(), source: 'Test', protocol: 'ruhe', mode: 'morgen', counts: 1, posture: 'liegend', context: 'morgens', hr_bpm: 61, rmssd_ms: 31 }); });
  await page.reload(); await expect(g).toHaveAttribute('aria-label', /^Morgen-HRV 31 ms, im Bereich, üblich \d+–\d+$/); await pic('start-14-uhr');
  // Antippen trifft im kürzeren Ausschnitt die richtige Uhrzeit; nach jetzt passiert nichts
  const tap = async (m) => { const b = await svg.boundingBox(), [from, to] = await svg.evaluate((s) => [Number(s.dataset.from), Number(s.dataset.to)]), vb = await svg.evaluate((s) => s.viewBox.baseVal.width); await svg.click({ position: { x: ((34 + ((m - from) * (vb - 42)) / (to - from)) * b.width) / vb, y: 40 } }); };
  await tap(875); await expect(page.locator('#dc-form')).toHaveCount(0); await tap(785); await expect(page.locator('#dc-start')).toHaveValue('13:00'); await page.keyboard.press('Escape'); await expect(page.locator('#dc-form')).toHaveCount(0);
  await at(16, 20); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await expect(svg).toHaveAttribute('data-to', '1040'); // ohne neue Werte
  await page.click('[data-dc="prev"]'); await expect(svg).toHaveAttribute('data-to', '1440'); await pic('gestern'); await page.click('[data-dc="next"]');
  await g.click(); await expect(page.locator('#value-title')).toHaveText('Morgen-HRV'); await expect(page.locator('#value-hist figure')).toBeVisible(); await pic('unterseite');
  await page.setViewportSize({ width: 320, height: 700 }); expect(await fits()).toBe(true);
  await view(page).getByRole('button', { name: 'Zurück' }).click(); await expect(svg).toBeVisible(); expect(await fits()).toBe(true); await pic('start-320');
});
