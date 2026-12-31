// Ende-zu-Ende: in den anderen Messungen auf das laufende EKG umschalten und zurück (Demo-Gurt, Zeitraffer).
import { test, expect } from '@playwright/test';

const watch = (page) => { const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); return errors; };
const fits = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const drawn = (page) => expect.poll(() => page.evaluate(() => { const c = document.getElementById('ek-cv'); if (!c.width) return 0; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; })).toBeGreaterThan(500);
const running = (page) => page.evaluate(() => ({ worker: !!window.__ekg.rec.view.worker, on: !!window.__ekg.rec.view.screen?.on, seq: window.__ekg.rec.seq }));
const shot = (page, name) => page.screenshot({ path: `test-results/ansicht-${name}.png`, fullPage: true });
async function open(page, q) { await page.setViewportSize({ width: 360, height: 780 }); await page.goto(`./?${q}`); await page.click('#welcome-empty'); }

test('Aktivität: umschalten, Taschenmodus hält die Rechnung an', async ({ page }) => {
  const errors = watch(page); await open(page, 'speed=10&demo=bigem,run');
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="aktivitaet"]'); await page.click('#start'); await expect(page.locator('#toggle-ekg')).toBeVisible({ timeout: 15000 });
  expect(await running(page)).toMatchObject({ worker: false, on: false }); await page.waitForTimeout(2500);
  await page.click('#toggle-ekg'); await expect(page.locator('#ekg-panel')).toBeVisible(); await expect(page.locator('#live')).toBeHidden();
  await expect(page.locator('#countdown')).toBeVisible(); await expect(page.locator('#walk-stop')).toBeVisible(); await expect(page.locator('#ek-felt')).toBeHidden();
  await expect(page.locator('#ek-state')).toHaveText('In Bewegung, lesbar'); await expect(page.locator('#ek-hr')).toHaveText(/^\d+$/); await drawn(page); await fits(page);
  await shot(page, 'gehen');
  await page.click('#pocket-on'); expect(await running(page)).toMatchObject({ worker: false, on: false });
  await page.evaluate(() => { document.getElementById('pocket').hidden = true; }); await page.click('#toggle-ekg');
  await expect(page.locator('#live')).toBeVisible(); await expect(page.locator('#ekg-panel')).toBeHidden(); expect(await page.evaluate(() => !!document.querySelector('#ms-tiles #time-tile') || !!document.querySelector('#time-slot #time-tile'))).toBe(true);
  await page.click('#toggle-ekg'); await page.click('#walk-stop'); // „Auswertung läuft …“ ist auch schon eine Karte: auf das gespeicherte Ergebnis warten
  await expect.poll(() => page.evaluate(async () => (await window.__ekg.store.allAnalyses())[0]?.row.modus), { timeout: 60000 }).toBe('aktivitaet'); expect(errors).toEqual([]);
});

test('Atemübung: Atembild bleibt, Stellen werden markiert und nach dem Zurückschalten nicht doppelt gezählt', async ({ page }) => {
  const errors = watch(page); await open(page, 'speed=6&demo=bigem&moveAt=9999');
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="atemuebung"]'); await page.click('#start'); await expect(page.locator('#toggle-ekg')).toBeVisible({ timeout: 15000 });
  await page.waitForFunction(() => window.__ekg.rec.seq > 130 * 50, null, { timeout: 30000 });
  await page.click('#toggle-ekg'); await expect(page.locator('#ek-list button').first()).toBeVisible({ timeout: 5000 }); await expect(page.locator('#pacer')).toBeVisible(); await expect(page.locator('#live-vals')).toBeHidden();
  await drawn(page); await fits(page); await shot(page, 'atmen');
  await page.waitForTimeout(500); const n = () => page.evaluate(() => window.__ekg.rec.view.n), n0 = await n(); expect(n0).toBeGreaterThan(3);
  await page.click('#toggle-ekg'); await expect(page.locator('#live-vals')).toBeVisible(); expect(await running(page)).toMatchObject({ worker: false, on: false });
  await page.click('#toggle-ekg'); await page.waitForTimeout(1500); expect(await n()).toBe(n0); // der Demo-Gurt liefert nach 45 s keine frühen Schläge mehr
  await page.locator('#ek-list button').first().click(); await expect(page.locator('#ek-strip svg')).toBeVisible(); expect(errors).toEqual([]);
});

test('Ruhe: Knopf neben „Werte anzeigen“, Zeit bleibt sichtbar', async ({ page }) => {
  const errors = watch(page); await open(page, 'speed=10&demo=');
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="ruhe"]'); await expect(page.locator('#toggle-ekg')).toBeVisible({ timeout: 15000 });
  await page.click('#toggle-live'); await page.click('#toggle-ekg'); await expect(page.locator('#live')).toBeHidden(); await expect(page.locator('#toggle-live')).toBeHidden(); await expect(page.locator('#countdown')).toBeVisible(); await expect(page.locator('#ek-state')).toHaveText('Signal gut', { timeout: 15000 }); await drawn(page); await fits(page); await shot(page, 'ruhe');
  await page.click('#toggle-ekg'); await expect(page.locator('#live')).toBeVisible(); await shot(page, 'ruhe-werte'); expect(errors).toEqual([]);
});

test('Resonanztest: EKG ohne Pulszahl, der Ablauf läuft weiter', async ({ page }) => {
  const errors = watch(page); await open(page, 'speed=16&demo=');
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="atemuebung"]'); await page.click('#res-open'); await page.click('#res-start'); await expect(page.locator('#phase')).toHaveText('Tempo 1 von 3', { timeout: 20000 });
  await page.click('#toggle-ekg'); await drawn(page); await expect(page.locator('#ek-hr-box')).toBeHidden(); await expect(page.locator('#pacer')).toBeVisible(); await fits(page); await shot(page, 'resonanz');
  await expect(page.locator('#phase')).toHaveText('Tempo 2 von 3', { timeout: 30000 }); await expect(page.locator('#res-block')).toContainText('Block 1 zählt', { timeout: 60000 });
  expect(errors).toEqual([]);
});

test('Stehtest: EKG bleibt über das Aufstehen an, Blutdruck und Abbruch bleiben sichtbar', async ({ page }) => {
  const errors = watch(page); await open(page, 'speed=40&standAfter=430&demo=');
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="morgen"]'); await page.click('[data-set="morningStand"][data-val="true"]'); await page.click('#start'); await page.click('#stand-go');
  await expect(page.locator('#toggle-ekg')).toBeVisible({ timeout: 15000 }); await page.click('#toggle-ekg'); await drawn(page);
  await expect(page.locator('#stand-abort')).toBeVisible({ timeout: 40000 }); await expect(page.locator('#bp-panel')).toBeVisible(); await expect(page.locator('#ekg-panel')).toBeVisible(); await fits(page); await shot(page, 'stehtest');
  expect(errors).toEqual([]);
});

test('Live: EKG statt Kacheln, hält außerhalb des Reiters an, Aufnahme aus Live startet mit eigener Ansicht', async ({ page }) => {
  const errors = watch(page); await open(page, 'speed=6&demo=bigem&moveAt=9999');
  await page.click('nav [data-go="live"]'); await expect(page.locator('#lv-ekg')).toBeHidden(); await page.click('#lv-connect'); await expect(page.locator('#lv-ekg')).toBeVisible({ timeout: 15000 }); await fits(page);
  await page.waitForTimeout(6500); await page.click('#lv-ekg'); await expect(page.locator('#ekg-panel')).toBeVisible(); await expect(page.locator('#lv-dash')).toBeHidden(); await expect(page.locator('#lv-rec')).toBeVisible();
  await expect(page.locator('#ek-hr')).toHaveText(/^\d+$/); await drawn(page); await expect(page.locator('#ek-list button').first()).toBeVisible({ timeout: 10000 }); await expect(page.locator('#ek-list')).not.toContainText('Bewegung'); await fits(page); await shot(page, 'live');
  await page.click('nav [data-go="home"]'); await page.click('nav [data-go="live"]'); await expect(page.locator('#ekg-panel')).toBeVisible(); await expect(page.locator('#ek-state')).toHaveText('Signal gut', { timeout: 10000 });
  await page.click('#lv-rec'); await expect(page.locator('#ms-title')).toHaveText('Ruhe', { timeout: 15000 }); await expect(page.locator('#ekg-panel')).toBeHidden(); await page.click('#toggle-ekg'); await expect(page.locator('[data-view="measure"] #ekg-panel')).toBeVisible(); await drawn(page);
  await page.click('#stop'); await page.click('#stop-discard'); await page.click('nav [data-go="live"]'); await expect(page.locator('[data-view="live"] #ekg-panel')).toBeVisible(); await drawn(page);
  await page.click('#lv-ekg'); await expect(page.locator('#lv-dash')).toBeVisible(); await expect(page.locator('#ekg-panel')).toBeHidden(); expect(errors).toEqual([]);
});

test('Bewegung bei sauberem EKG: breitere Schläge werden markiert und als „in Bewegung“ gekennzeichnet', async ({ page }) => {
  const errors = watch(page); await open(page, 'speed=6&demo=bigem&moveAt=28');
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="ruhe"]'); await page.click('#toggle-ekg'); await expect(page.locator('#ek-state')).toHaveText('In Bewegung, lesbar', { timeout: 20000 });
  await expect(page.locator('#ek-list button').first()).toContainText('breiter, in Bewegung', { timeout: 10000 }); await fits(page); await shot(page, 'bewegt'); expect(errors).toEqual([]);
});
