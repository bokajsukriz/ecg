// Handy auf dem Bauch (docs/bellysensor.js, analysis/belly.js): Auswahl, dunkler Bildschirm, Speichern und Karte „Dein Bauch“. BILDER=Ordner legt Bildschirmfotos ab. Alle Werte erfunden.
import { test, expect } from '@playwright/test';
test.use({ viewport: { width: 390, height: 844 }, actionTimeout: 10000 });
const pic = async (page, n, o = {}) => { if (process.env.BILDER) await page.screenshot({ path: `${process.env.BILDER}/${n}.png`, ...o }); };
async function setup(page, query) {
  await page.goto('./' + query); await page.click('#welcome-empty'); await page.click('nav [data-go="live"]'); await page.click('[data-mode="atemuebung"]');
}
const opt = (page, k, v) => page.click(`#opts [data-set="${k}"][data-val="${v}"]`);

test('Mit Gurt: Zeichnung, dunkel geführt, gespeichert und ausgewertet', async ({ page }) => {
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await setup(page, '?demo&speed=20');
  await expect(page.locator('#belly-place')).toHaveCount(0);
  await opt(page, 'breathBelly', 'true'); await opt(page, 'breathDur', '5'); await expect(page.locator('#belly-place')).toBeVisible(); await pic(page, 'auswahl', { fullPage: true });
  await page.click('#start');
  await expect(page.locator('#dim-note')).toHaveText('Leg das Handy auf den Bauch', { timeout: 15000 });
  await expect(page.locator('#dim-note')).toHaveText('Der Ton führt dich', { timeout: 15000 }); await pic(page, 'dunkel');
  await expect(page.locator('#dim-note')).toHaveText('Fertig', { timeout: 40000 }); await page.click('#dim-off');
  const card = page.locator('#belly-card'); await expect(card).toBeVisible({ timeout: 20000 }); await card.scrollIntoViewIfNeeded(); if (process.env.BILDER) await card.screenshot({ path: `${process.env.BILDER}/karte.png` });
  await expect(card).toContainText('Ausatmen'); await expect(card).toContainText('gleichmäßig');
  const r = await page.evaluate(async () => { const m = (await window.__ekg.store.allMeta())[0], a = (await window.__ekg.store.allAnalyses())[0]; return { m: m.belly, b: a.belly }; });
  expect(r.m.end_s - r.m.start_s).toBeCloseTo(300, 0); expect(r.b.n).toBe(30); expect(r.b.breaths).toHaveLength(30); expect(r.b.on).toBeGreaterThanOrEqual(28);
  // in der Aufnahme-Datei enthalten und daraus wieder auswertbar
  const zip = await page.evaluate(async () => { const m = (await window.__ekg.store.allMeta())[0], p = await import('./analysis/parse.js'), x = await p.parseRecordingZip(await window.__ekg.recordingZipBytes(m)); return { n: x.belly.t.length, last: x.belly.t.at(-1), belly: x.meta.belly }; });
  expect(zip.n).toBeGreaterThan(3000); expect(zip.belly).toEqual(r.m); expect(zip.last).toBeGreaterThan(r.m.end_s - 6); // in der Demo kommen die Werte bei 20-facher Zeit alle 5 s
  expect(errors).toEqual([]);
});

test('Ohne Gurt: Zeit zum Hinlegen, Karte am Ende, nichts gespeichert', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-06-01T10:00:00Z') });
  await setup(page, '?demo'); await opt(page, 'breathStrap', 'false'); await opt(page, 'breathDur', '5'); await opt(page, 'breathBelly', 'true'); await page.click('#start');
  await expect(page.locator('#dim-note')).toHaveText('Leg das Handy auf den Bauch');
  await page.clock.runFor(11000); await expect(page.locator('#dim-note')).toHaveText('Der Ton führt dich');
  await page.evaluate(() => document.getElementById('dim-off').click()); // gezeichnet wird bei dunklem Bildschirm jedes Bild, das dauert mit gestellter Uhr
  await page.clock.runFor(300000);
  await expect(page.locator('#pr-summary')).toHaveText('5:00 min geübt, 30 Atemzüge. Nichts gespeichert.');
  await expect(page.locator('#belly-card')).toContainText(/Atemzüge im Takt\s*(29|30) von 30/); await pic(page, 'ohne-gurt', { fullPage: true });
  expect(await page.evaluate(async () => (await window.__ekg.store.allMeta()).length)).toBe(0);
});

test('Im Browser ohne App fehlt die Auswahl; „In der Hand“ bleibt hell', async ({ page }) => {
  await setup(page, ''); await expect(page.locator('#opts [data-set="breathStrap"]').first()).toBeVisible(); await expect(page.locator('#opts [data-set="breathBelly"]')).toHaveCount(0);
  await setup2(page); await expect(page.locator('#dim')).toBeHidden();
});
async function setup2(page) { await opt(page, 'breathStrap', 'false'); await page.click('#start'); await expect(page.locator('#pr-txt')).toHaveText('einatmen'); }
