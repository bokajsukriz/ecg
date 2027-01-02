// Kopf am Morgen, Computerzeit, geistige Bereiche und die Tage vor einem Einbruch, samt Backup. Alle Werte erfunden.
import { test, expect } from '@playwright/test';
import { auf } from './mehr.js';
test.use({ actionTimeout: 10000, viewport: { width: 390, height: 844 } });
const pic = async (page, n, l) => { if (process.env.BILDER) for (const colorScheme of ['light', 'dark']) { await page.emulateMedia({ colorScheme }); await l.screenshot({ path: `${process.env.BILDER}/${n}-${colorScheme}.png` }); } };
const start = async (page) => { await page.clock.setFixedTime(new Date('2026-03-20T08:30:00')); await page.goto('./'); await page.click('#welcome-empty'); await expect(page.locator('[data-view="home"]')).toBeVisible(); };
/** 60 Tage: zwei Einbrüche, davor mehr Gespräche */
const fill = (page) => page.evaluate(async () => {
  for (let i = 60; i >= 1; i--) {
    const d = new Date(2026, 2, 20 - i, 12), k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, pre = [32, 31, 12, 11].includes(i), crash = [30, 10].includes(i);
    await window.__ekg.store.putEntry({ entry_id: 'day-' + k, kind: 'day', datetime: d.toISOString(), source: 'Test', quality: 'eigene Angabe', q_crash: Number(crash), q_dip: 0, q_wired: 0, q_infection: 0, q_fatigue: pre ? 5 : 4, head_morning: pre ? 2 : 1, steps: 3000 + (i % 7) * 100, activities: pre ? 'Besuch/Treffen:3; Arbeit:1' : 'Arbeit:1; Spaziergang:1' });
  }
});
const awFile = () => {
  const events = []; for (let i = 20; i >= 0; i--) { const d = new Date(2026, 2, 20 - i, 9); if (i || d < new Date(2026, 2, 20, 9)) events.push({ timestamp: d.toISOString(), duration: 3600 + ([11, 12].includes(i) ? 7200 : 0), data: { status: 'not-afk' } }); }
  events.push({ timestamp: new Date(2026, 2, 20, 8).toISOString(), duration: 600, data: { status: 'not-afk' } });
  return { name: 'aw-buckets-export.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ buckets: { a: { type: 'afkstatus', events }, w: { type: 'currentwindow', events: [{ timestamp: events[3].timestamp, duration: 60, data: { app: 'GEHEIM', title: 'GEHEIM' } }] } } })) };
};

test('Kopf am Morgen: ein Tipp, zweiter nimmt zurück, im Tagebuch änderbar', async ({ page }) => {
  await start(page); const ask = page.locator('#head-ask'), val = () => page.evaluate(async () => (await window.__ekg.store.getEntry('day-2026-03-20'))?.head_morning ?? null), home = async () => { await page.evaluate(() => { location.hash = 'more'; }); await page.click('nav [data-go="home"]'); };
  await expect(ask).toBeHidden(); await fill(page); await home(); await expect(ask).toBeVisible(); await pic(page, 'kopf', page);
  await ask.getByText('mittel').click(); await expect.poll(val).toBe(2); await expect(ask).toBeVisible(); await ask.getByText('mittel').click(); await expect.poll(val).toBe(null);
  await ask.getByText('schlecht').click(); await expect.poll(val).toBe(3); await home(); await expect(ask).toBeHidden();
  await page.click('nav [data-go="diary"]'); const seg = page.locator('#diary [data-q="head_morning"]'); await expect(seg.nth(2)).toHaveAttribute('aria-checked', 'true');
  await page.locator('#diary [data-wb="6"]').click(); await expect(page.locator('#diary-saved')).toHaveText('gespeichert'); expect(await val()).toBe(3); // anderes speichern löscht ihn nicht
  await seg.nth(0).click(); await expect.poll(val).toBe(1);
  await page.clock.setFixedTime(new Date('2026-03-20T13:30:00')); await seg.nth(0).click(); await expect.poll(val).toBe(null); await home(); await expect(ask).toBeHidden();
});

test('Computerzeit, Bereiche und Vergleich; Backup stellt alles wieder her', async ({ page }) => {
  await start(page); await fill(page); page.on('dialog', (d) => d.accept());
  await page.evaluate(() => { location.hash = 'more'; }); await auf(page, '#computer-more'); const more = page.locator('#computer-more'); await pic(page, 'computer-leer', more);
  await page.setInputFiles('#pc-file', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') }); await expect(page.locator('#computer-status')).toContainText('nicht aus ActivityWatch');
  await page.setInputFiles('#pc-file', awFile()); await expect(page.locator('#pc-state')).toContainText('21 Tage gespeichert, bis 20.03.2026'); await pic(page, 'computer', more);
  await page.setInputFiles('#pc-file', awFile()); await expect(page.locator('#pc-state')).toContainText('21 Tage');
  const pc = () => page.evaluate(async () => JSON.stringify(await (await import('./computertime.js')).load())), before = await pc(); expect(before).not.toContain('GEHEIM');
  // Bereich einer Aktivität ändern
  await page.click('nav [data-go="diary"]'); await page.locator('#diary [data-edit]').first().click(); await expect(page.locator('[data-area-sel="Spaziergang"]')).toHaveCount(0); await expect(page.locator('[data-area-sel="Besuch/Treffen"]')).toHaveValue('menschen');
  await pic(page, 'bereiche', page.locator('.dsec.editing').first()); await page.selectOption('[data-area-sel="Autofahren"]', 'aufregung'); await page.locator('#diary [data-edit]').first().click();
  const look = async () => { await page.click('nav [data-go="history"]'); await page.click('[data-tab="ueberblick"]'); await expect(page.locator('#ov-pre')).toContainText('Bisher 2 Einbrüche'); };
  await look(); const pre = page.locator('#ov-pre'), row = (n) => pre.locator('tr', { hasText: n }).first();
  await expect(row('Kontakt mit Menschen')).toHaveText(/3,0\s*0,0|3\s*0/); await expect(row('Computerzeit')).toContainText('3:00 h'); await expect(row('Computerzeit')).toContainText('1:00 h'); await expect(row('Kopf am Morgen')).toContainText('mittel');
  await expect(page.locator('#ov-areas')).toContainText('Denken'); await pic(page, 'vergleich', pre); await pic(page, 'bereiche-woche', page.locator('#ov-areas'));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  // Backup, alles löschen, einspielen
  const zip = await page.evaluate(async () => { const { blob } = await (await import('./backup.js')).buildBackup(); return [...new Uint8Array(await blob.arrayBuffer())]; });
  await page.evaluate(() => { location.hash = 'more'; }); await auf(page, '#wipe'); await Promise.all([page.waitForEvent('load'), page.click('#wipe')]); await page.click('#welcome-empty'); expect(await pc()).toBe('[]');
  await page.evaluate(() => { location.hash = 'more'; }); await auf(page, '#import-file'); await page.setInputFiles('#import-file', { name: 'hrv-backup.zip', mimeType: 'application/zip', buffer: Buffer.from(zip) });
  await expect(page.locator('[data-view="import"]')).toContainText('Computerzeit'); await page.click('#import-go'); await expect.poll(pc).toBe(before);
  await expect.poll(() => page.evaluate(async () => [(await window.__ekg.store.getSetting('actArea'))?.Autofahren, (await window.__ekg.store.getEntry('day-2026-03-08'))?.head_morning])).toEqual(['aufregung', 2]);
  await look();
  await page.evaluate(() => { location.hash = 'more'; }); await auf(page, '#computer-more'); await page.click('[data-pc="wipe"]'); await expect(more).toContainText('Datei auswählen'); expect(await pc()).toBe('[]');
});
