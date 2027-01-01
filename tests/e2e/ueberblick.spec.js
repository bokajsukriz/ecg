// Ende-zu-Ende: Überblick im Verlauf (erfundene Werte): Aufbau, Tag wählen, Zeitraum, Grenze, Darstellung ohne CSP-Fehler.
import { test, expect } from '@playwright/test';
import { auf } from './mehr.js';

/** Tage bis gestern eintragen, die letzten beiden mit Einbruch */
async function fill(page, n) {
  await page.evaluate(async (n) => {
    const { addDays, dayOf } = await import('./survey.js'), t = dayOf(Date.now());
    for (let a = n; a >= 0; a--) {
      const k = addDays(t, -a), late = a <= 8, crash = a === 1 || a === 2 || (n > 60 && a % 13 === 5), diary = a > 0 && (n > 60 || a <= 12);
      await window.__ekg.store.putEntry({ entry_id: 'day-' + k, kind: 'day', datetime: new Date(k + 'T12:00:00').toISOString(), garmin_night_hrv_ms: 48 + (a * 7) % 9 - (crash ? 6 : 0),
        ...(diary ? { wellbeing_0_10: crash ? 3 : 5 + (a % 2), activities: a === 3 ? { Einkaufen: 3, 'Besuch/Treffen': 3, Autofahren: 2 } : { Haushalt: 1 + (a % 2), Bildschirm: 1, ...(a % 5 ? {} : { Arbeit: 3, Einkaufen: 2 }) }, steps: 3000 + a * 100, note: a === 1 ? 'Fast nur gelegen.' : '' } : {}),
        ...(diary && late ? { q_fatigue: crash ? 8 : 5, q_cognition: crash ? 7 : 4, q_dizziness: 3, q_headache: 2, q_muscle_pain: 2, q_crash: crash ? 1 : 0 } : {}),
        ...(diary && !late ? { symptoms: { Erschöpfung: 2, Konzentration: 1, Schwindel: 1, ...(crash ? { 'Crash/PEM': 2 } : {}) } } : {}) });
      if (a < 9 && a !== 2) await window.__ekg.store.putEntry({ entry_id: 'm-' + k, kind: 'summary', protocol: 'ruhe', mode: 'morgen', posture: 'liegend', context: 'morgens', counts: 1, datetime: new Date(k + 'T07:00:00').toISOString(), rmssd_ms: crash ? 33 : 42 + a, hr_bpm: crash ? 63 : 56 });
    }
  }, n);
}
async function open(page, n, size = { width: 360, height: 780 }) {
  const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.setViewportSize(size); await page.goto('./'); await page.click('#welcome-empty'); await expect(page.locator('[data-view="home"]')).toBeVisible();
  if (n) await fill(page, n);
  await page.click('nav [data-go="history"]'); await expect(page.locator('[data-tab="ueberblick"]')).toHaveAttribute('aria-selected', 'true');
  return errors;
}
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test('Überblick ist der erste Reiter; ohne Daten ein Hinweis', async ({ page }) => {
  const errors = await open(page, 0);
  await expect(page.locator('#hist-tabs button').first()).toHaveText('Überblick'); await expect(page.locator('#history')).toContainText('Noch nichts für den Überblick');
  expect(errors).toEqual([]);
});

test('Wenige Daten: Kacheln, Tag wählen, Zeitraum merken, Tagebuch öffnen, Grenze ändern', async ({ page }) => {
  const errors = await open(page, 30);
  await expect(page.locator('#ov-finding')).toHaveText('Gestern: zweiter Tag mit Einbruch');
  await expect(page.locator('.ov-tile')).toHaveCount(6); await expect(page.locator('#ov-day')).toContainText('gestern, Einbruch'); await expect(page.locator('#ov-day')).toContainText('Fast nur gelegen.');
  await expect(page.locator('#ov-need')).toContainText('von 5 Einbrüchen'); await expect(page.locator('.ov-ep')).toHaveCount(1); await noOverflow(page);
  await page.screenshot({ path: 'test-results/ueberblick-handy.png', fullPage: true });
  // Tag wählen: Knopf, Pfeiltaste, Antippen
  await page.click('#ov-prev'); await expect(page.locator('#ov-day')).toContainText('vor 2 Tagen'); await expect(page.locator('#ov-prev')).toBeFocused();
  await page.locator('#ov-big').focus(); await page.keyboard.press('ArrowLeft'); await expect(page.locator('#ov-day')).toContainText('vor 3 Tagen');
  await page.click('[data-ovspan="91"]'); await expect(page.locator('#ov-day')).toContainText('vor 3 Tagen');
  await page.locator('#ov-big').click({ position: { x: 124, y: 60 } }); await expect(page.locator('#ov-day')).toContainText('vor 30 Tagen, Einbruch unbekannt'); await expect(page.locator('#ov-day')).toContainText('nicht ausgefüllt');
  await page.reload(); await expect(page.locator('[data-ovspan="91"]')).toHaveAttribute('aria-checked', 'true');
  for (const s of await page.locator('#history summary').all()) await s.click();
  await noOverflow(page);
  await page.click('#ov-day [data-kind="day"]'); await expect(page.locator('[data-view="diary"]')).toBeVisible(); await expect(page.locator('#day-sub')).toHaveText('gestern');
  // Grenze in den Einstellungen
  await page.evaluate(() => { location.hash = '#settings'; }); await page.locator('nav [data-go="more"]').click(); await auf(page, '#open-settings'); await page.click('#open-settings');
  const f = page.locator('[data-path="overview.load_threshold"]'); await f.fill('9'); await f.blur(); await page.waitForTimeout(300);
  await page.click('nav [data-go="history"]'); await expect(page.locator('.ov-key')).toContainText('ab 9 Punkten');
  expect(errors).toEqual([]);
});

test('Viele Daten: gemeinsamer Verlauf rund um Einbrüche, dunkel, breite Ansicht, Drehen', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  const errors = await open(page, 119, { width: 820, height: 1000 });
  await expect(page.locator('#ov-after h2')).toContainText('Verlauf rund um'); await expect(page.locator('#ov-after svg')).toHaveCount(3); await expect(page.locator('#ov-rate')).toContainText('nicht warum');
  await page.click('[data-ovspan="91"]'); await page.screenshot({ path: 'test-results/ueberblick-breit-dunkel.png', fullPage: true });
  await page.setViewportSize({ width: 400, height: 800 }); await expect(page.locator('#ov-big')).toHaveAttribute('viewBox', /^0 0 344 /); await noOverflow(page);
  await page.screenshot({ path: 'test-results/ueberblick-handy-dunkel.png', fullPage: true });
  expect(errors).toEqual([]);
});

test.describe('Startseite', () => {
test.use({ hasTouch: true });
/** Echte Touch-Geste über dem Graphen */
async function swipe(page, dx, dy = 0) {
  const c = await page.context().newCDPSession(page), b = await page.locator('#home-trend').boundingBox(), x = b.x + b.width / 2 - dx / 2, y = b.y + b.height * 0.7;
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= 5; i++) await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * i / 5, y: y + dy * i / 5 }] });
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
test('Graph: wischen wechselt zwischen Befinden und HRV, Antippen wählt den Tag, Wahl bleibt gespeichert', async ({ page }) => {
  const errors = await open(page, 0, { width: 360, height: 1300 }), key = page.locator('#ht-key');
  await page.click('nav [data-go="home"]'); await expect(page.locator('#home-trend')).toBeHidden();
  await fill(page, 119);
  await page.evaluate(async () => { // Atemübungen als fertig ausgewertete Aufnahmen (erfunden)
    const { addDays, dayOf } = await import('./survey.js'), { ANALYSIS_VERSION } = await import('./analysis/auswertung.js');
    for (const a of [1, 3, 4, 7, 10, 14]) {
      const k = addDays(dayOf(Date.now()), -a), id = 'atem-' + a, started = new Date(k + 'T09:00:00').toISOString();
      await window.__ekg.store.putMeta({ id, started, status: 'complete', protocol: 'uebung', mode: 'atemuebung', breathing: 'seufzen', posture: 'liegend', duration: 300, planned: 300 });
      await window.__ekg.store.putAnalysis({ id, analysis_version: ANALYSIS_VERSION, row: { modus: 'atemuebung', atemuebung: 'seufzen', protocol: 'uebung', rmssd: 70 + a * 2, puls: 58, rohdaten: 1 } });
    }
  });
  await page.reload();
  await expect(page.locator('#ht-svg')).toBeVisible(); await expect(page.locator('#home-trend .ov-crash')).toHaveCount(4);
  await expect(key).toContainText('Einbruchja'); await expect(key).toContainText('2,5'); // gestern: Befinden 3, Erschöpfung 8
  await noOverflow(page); await page.locator('#home-trend').screenshot({ path: 'test-results/start-befinden.png' });
  await page.locator('#ht-svg').focus(); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft');
  await expect(key).toContainText('Einbruchnein'); await expect(key).toContainText('8Punkte');
  await page.locator('#ht-svg').tap({ position: { x: 3, y: 60 } }); await expect(key).toContainText('von 10'); const day = await page.locator('.ht-day').textContent();
  await swipe(page, 20); await expect(page.locator('.ht-day')).toHaveText(day); await expect(key).toContainText('Befinden'); // zu kurz: nichts ändert sich
  await swipe(page, -150); await expect(key).toContainText('Morgens42ms'); await swipe(page, 150); await expect(key).toContainText('Befinden');
  await swipe(page, 150); await expect(key).toContainText('Morgens42ms');
  await page.locator('#ht-svg').focus(); await page.keyboard.press('ArrowLeft'); await expect(key).toContainText('Atemübung72ms'); await page.evaluate(() => document.activeElement.blur());
  await noOverflow(page); await page.waitForTimeout(250); await page.locator('#home-trend').screenshot({ path: 'test-results/start-hrv.png' });
  await page.emulateMedia({ colorScheme: 'dark' }); await page.reload(); await expect(key).toContainText('Morgens');
  await page.setViewportSize({ width: 412, height: 1300 }); await noOverflow(page); await page.locator('#home-trend').screenshot({ path: 'test-results/start-hrv-dunkel.png' });
  // Tastatur: Knopf erscheint nur mit Fokus
  await page.locator('#ht-svg').focus(); await page.keyboard.press('Tab'); await expect(page.locator('#ht-flip')).toBeFocused(); await page.keyboard.press('Enter'); await expect(key).toContainText('Befinden'); await expect(page.locator('#ht-flip')).toBeFocused();
  expect(errors).toEqual([]);
});
});
