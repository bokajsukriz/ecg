import { test, expect } from '@playwright/test';
// Abgedunkelte Atemübung: schwarz, nur Kurve und X; die Übung läuft darunter weiter. BILDER=Ordner legt Bildschirmfotos ab
test.use({ viewport: { width: 390, height: 844 } });
const pic = async (page, n) => { if (process.env.BILDER) await page.screenshot({ path: `${process.env.BILDER}/${n}.png` }); };
async function open(page, query, strap, dur) {
  await page.goto('./' + query); await page.click('#welcome-empty'); await page.click('nav [data-go="live"]'); await page.click('[data-mode="atemuebung"]');
  await page.click(`[data-set="breathStrap"][data-val="${strap}"]`); await page.click(`[data-set="breathDur"][data-val="${dur}"]`); await page.click('#start');
}
const radius = (page) => page.evaluate(() => Number(document.querySelector('#dim .dim-d')?.getAttribute('r')));
const onlyCurve = async (page) => {
  await expect(page.locator('#dim .dim-l')).toBeAttached({ timeout: 15000 });
  const seen = await page.evaluate(() => [[195, 60], [195, 780], [60, 400], [60, 20]].map(([x, y]) => !!document.elementFromPoint(x, y).closest('#dim')));
  expect(seen).toEqual([true, true, true, true]);
  expect((await page.locator('#dim').innerText()).trim()).toBe('×');
  expect(await page.evaluate(() => getComputedStyle(document.getElementById('dim')).backgroundColor)).toBe('rgb(0, 0, 0)');
};

test('Mit Gurt: Pulsverlauf auf Schwarz, X und Zurück beenden nur das Abdunkeln, Warnung bleibt lesbar', async ({ page }) => {
  await open(page, '?demo&speed=4', true, 5);
  await expect(page.locator('#dim-on')).toBeVisible({ timeout: 15000 }); await pic(page, 'mess-knopf');
  await page.click('#dim-on'); await onlyCurve(page);
  const d = await page.getAttribute('#dim .dim-l', 'd'); await expect.poll(() => page.getAttribute('#dim .dim-l', 'd')).not.toBe(d);
  await page.mouse.click(195, 420); await expect(page.locator('#dim')).toBeVisible(); // Tippen daneben tut nichts
  await expect(page.locator('#pacer-txt')).toHaveText('einatmen', { timeout: 25000 });
  await expect.poll(() => radius(page), { intervals: [60] }).toBeGreaterThan(7); await pic(page, 'puls');
  await page.click('#dim-off'); await expect(page.locator('#dim')).toBeHidden(); await expect(page.locator('#stop')).toBeVisible();
  await page.click('#dim-on'); await page.goBack(); await expect(page.locator('#dim')).toBeHidden(); await expect(page.locator('#pacer')).toBeVisible();
  expect(await page.evaluate(() => window.__ekg.rec.meta.status)).not.toBe('completed');
  await page.click('#dim-on');
  await page.evaluate(() => { for (const v of ['hidden', 'visible']) { Object.defineProperty(document, 'visibilityState', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); } });
  await expect(page.locator('#dim-note')).toContainText('im Hintergrund');
});

test('Mit Gurt: am Ende bleibt es dunkel, das X zeigt das Ergebnis', async ({ page }) => {
  await open(page, '?demo&speed=40', true, 5);
  await page.click('#dim-on'); await expect(page.locator('#dim-note')).toHaveText('Fertig', { timeout: 60000 });
  await expect(page.locator('#dim .dim-l')).toHaveCount(0); await pic(page, 'fertig');
  await expect(page.locator('[data-view="result"]')).not.toHaveAttribute('hidden', /.*/, { timeout: 30000 });
  await page.click('#dim-off'); await expect(page.locator('#result .tiles').first()).toBeVisible({ timeout: 30000 });
});

test('Ohne Gurt: Atemkurve; Zurück lässt die Übung laufen', async ({ page }) => {
  await open(page, '', false, 5);
  await pic(page, 'ueben-knopf'); await page.click('#pr-dim'); await onlyCurve(page);
  const small = await radius(page); await expect.poll(() => radius(page), { intervals: [60] }).toBeGreaterThan(small + 2);
  if (process.env.BILDER) { await page.waitForTimeout(22000); await pic(page, 'atemkurve'); }
  await page.goBack(); await expect(page.locator('#dim')).toBeHidden(); await expect(page.locator('#pr-run')).toBeVisible();
  expect(await page.evaluate(() => [window.__ekg.practice?.done, location.hash])).toEqual([false, '#practice']);
  await page.click('#pr-stop'); await expect(page.locator('#pr-summary')).toContainText('Nichts gespeichert');
});

test('Im Resonanztest gibt es kein Abdunkeln', async ({ page }) => {
  await page.goto('./?demo&speed=4'); await page.click('#welcome-empty'); await page.click('nav [data-go="live"]'); await page.click('[data-mode="atemuebung"]');
  await page.click('#res-open'); await page.click('#res-start'); await expect(page.locator('#pacer')).toBeVisible({ timeout: 15000 }); await expect(page.locator('#dim-on')).toBeHidden();
});
