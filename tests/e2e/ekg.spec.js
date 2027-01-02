// Ende-zu-Ende: EKG-Aufnahme mit dem Demo-Gurt (Zeitraffer): laufende Kurve, Markierungen, „Ich spüre was“, Ergebnis, ganzes EKG, Bericht, Verlauf.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { auf } from './mehr.js';

const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const watch = (page) => { const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); }); return errors; };
const analysis = (page) => page.evaluate(async () => (await window.__ekg.store.allAnalyses())[0]);
async function begin(page, demo, min, speed = 15) {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto(`./?speed=${speed}&demo=${demo}`); await page.click('#welcome-empty');
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="ekg"]'); await page.click(`[data-set="ekgMin"][data-val="${min}"]`); await noOverflow(page);
  await page.screenshot({ path: 'test-results/ekg-auswahl.png' });
  await page.click('#start'); await expect(page.locator('#ekg-panel')).toBeVisible({ timeout: 15000 });
}
const done = (page) => expect(page.locator('.ekg-head')).toBeVisible({ timeout: 60000 });

test('EKG aufzeichnen: Extraschläge, Serie und Pause live und im Ergebnis', async ({ page }) => {
  const errors = watch(page);
  await begin(page, 'bigem,run,pause', 5);
  await expect(page.locator('#mark')).toBeHidden(); await expect(page.locator('#toggle-live')).toBeHidden();
  await expect(page.locator('#ek-hr')).not.toHaveText('–', { timeout: 15000 });
  await expect(page.locator('#ek-list button').first()).toBeVisible({ timeout: 15000 });
  await page.click('#ek-felt'); await expect(page.locator('#ek-felt')).toHaveText('Gemerkt');
  await page.locator('#ek-list button').last().click(); await expect(page.locator('#ek-strip svg')).toBeVisible();
  await page.click('#ek-screen'); await expect(page.locator('#ek-speed')).toHaveText('12,5 mm/s'); await page.click('#ek-screen');
  // die Kurve ist wirklich gezeichnet
  expect(await page.evaluate(() => { const c = document.getElementById('ek-cv'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; })).toBeGreaterThan(500);
  await noOverflow(page); await page.screenshot({ path: 'test-results/ekg-live.png', fullPage: true });
  await done(page);

  const a = await analysis(page), keys = a.ekg.findings.map((f) => f.key);
  expect(a.kind).toBe('ekg'); expect(a.row.rmssd).toBeNull(); expect(a.row.modus).toBe('ekg');
  expect(keys).toEqual(expect.arrayContaining(['bigeminus', 'serie-breit', 'pause'])); expect(a.ekg.felt).toHaveLength(1); expect(a.row.laengste_pause_s).toBeGreaterThan(3);
  await expect(page.locator('.ekg-head')).toContainText('ärztlich zeigen'); await expect(page.locator('#result')).toContainText('Keine Diagnose'); await expect(page.locator('#result')).toContainText('112');
  await expect(page.locator('#result')).not.toContainText('RMSSD');
  await noOverflow(page); await page.screenshot({ path: 'test-results/ekg-ergebnis.png', fullPage: true });
  await page.emulateMedia({ colorScheme: 'dark' }); await page.screenshot({ path: 'test-results/ekg-ergebnis-dunkel.png', fullPage: true }); await page.emulateMedia({ colorScheme: 'light' });

  // Zeitleiste antippen: springt im ganzen EKG an diese Stelle
  const box = await page.locator('#ekg-line').boundingBox(); await page.click('#ekg-line', { position: { x: box.width / 2, y: 30 } });
  await expect(page.locator('.ekg-row.sel .eg-l')).toBeVisible(); expect(await page.locator('.ekg-row').count()).toBe(Math.ceil(a.ekg.dur / 6));
  const k = Number(await page.locator('.ekg-row.sel').getAttribute('data-row')); expect(Math.abs(k * 6 - a.ekg.dur / 2)).toBeLessThan(20);
  await page.screenshot({ path: 'test-results/ekg-ganz.png' });

  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-act="report-dl"]')]);
  expect(dl.suggestedFilename()).toMatch(/^EKG /); const html = fs.readFileSync(await dl.path(), 'utf8'); fs.writeFileSync('test-results/ekg-bericht.html', html);
  expect(html).toContain('25 mm/s, 10 mm/mV'); expect(html).toContain('width="250mm"'); expect(html).toContain('keine Diagnose'); expect(html).not.toMatch(/undefined|NaN/);

  if (await page.locator('#banner').isVisible()) await page.click('#banner-close'); // Hinweis auf den fehlenden Backup-Ordner
  await page.click('nav [data-go="history"]'); await page.click('[data-tab="ekg"]'); await expect(page.locator('#history li')).toHaveCount(1); await expect(page.locator('#history li')).toContainText('1-mal gespürt'); await noOverflow(page);
  await page.click('[data-tab="ruhe"]'); await expect(page.locator('#history')).toContainText('Noch keine Messungen');
  expect(errors).toEqual([]);
});

test('EKG: ruhiger Rhythmus ohne Befund, Sicherung und Wiederherstellung', async ({ page }) => {
  const errors = watch(page);
  await begin(page, '', 1, 10); await page.waitForTimeout(1500); await page.click('#ek-felt'); await done(page);
  await expect(page.locator('.ekg-head')).toHaveText('Nichts Auffälliges gefunden'); await expect(page.locator('#result')).toContainText('schließt eine Herzerkrankung nicht aus');
  await expect(page.locator('#result')).toContainText('zu kurz');
  const a = await analysis(page); expect(a.row.extraschlaege).toBe(0); expect(a.ekg.usable).toBeGreaterThan(95);
  // die Rohdaten-ZIP enthält Messart und Markierung; nach dem Löschen wieder eingespielt ergibt sie dieselbe Auswertung
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-act="zip"]')]), zip = test.info().outputPath('ekg.zip'); await dl.saveAs(zip);
  page.on('dialog', (d) => d.accept()); await page.click('[data-act="delete"]'); await page.click('nav [data-go="more"]'); await auf(page, '#trash-open'); await page.click('#trash-open');
  await expect(page.locator('#trash li')).toHaveCount(1);
  const other = await page.context().browser().newContext(), p2 = await other.newPage(); await p2.goto(new URL('./', page.url()).href.split('?')[0]);
  await expect(p2.locator('[data-view="welcome"]')).toBeVisible(); await p2.setInputFiles('#welcome-file', zip); await p2.locator('#import-body button:not(.secondary)').first().click();
  await expect.poll(() => p2.evaluate(async () => (await window.__ekg.store.allAnalyses())[0]?.kind), { timeout: 30000 }).toBe('ekg');
  const b = await analysis(p2); expect(b.row.puls).toBeCloseTo(a.row.puls, 6); expect(b.ekg.felt).toHaveLength(1); expect(b.ekg.n).toBe(a.ekg.n); await other.close();
  expect(errors).toEqual([]);
});

test('EKG: Bewegung und Datenlücken werden als Störung gezeigt, nicht als Rhythmus', async ({ page }) => {
  await begin(page, 'drop&moveAt=20&demoDrop=25', 1, 10); await done(page);
  const a = await analysis(page); expect(a.ekg.mask.some((m) => m.why === 'luecke')).toBe(true); expect(a.ekg.moved).toBeGreaterThan(10);
  expect(a.ekg.findings.filter((f) => ['pause', 'auslasser', 'serie-breit', 'serie-schmal', 'unregelmaessig'].includes(f.key))).toEqual([]);
});

test('EKG: Pakete nach dem Beenden, bis alles gespeichert ist, brechen nicht ab und behalten fortlaufende Nummern', async ({ page }) => {
  const errors = watch(page);
  await begin(page, '', 1, 1); await page.waitForTimeout(500);
  const r = await page.evaluate(async () => { // laufendes Speichern nachstellen: stopRecording wartet darauf, der Gurt sendet weiter
    const e = window.__ekg, rec = e.rec, n = () => rec.meta.samples; rec.flushing = true;
    const end = e.stopRecording('stopped'), at = n(); await new Promise((res) => setTimeout(res, 1500));
    const more = n() - at, seq = rec.frames.map((f) => [f.seq, f.s.length, f.miss]); rec.flushing = false; await end;
    return { worker: rec.view.worker, more, seq };
  });
  expect(r.worker).toBeNull(); expect(r.more).toBeGreaterThan(0);
  for (let i = 1; i < r.seq.length; i++) expect(r.seq[i][0]).toBe(r.seq[i - 1][0] + r.seq[i - 1][1] + r.seq[i][2]);
  expect(errors).toEqual([]);
});
