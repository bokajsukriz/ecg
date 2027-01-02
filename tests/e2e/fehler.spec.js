// Behobene Fehler aus der großen Durchsicht (3.46): nichts geht verloren, nichts doppelt, Knöpfe bleiben frei. Alle Werte erfunden.
import { test, expect } from '@playwright/test';
test.describe.configure({ timeout: 45000 });
test.use({ viewport: { width: 390, height: 844 }, actionTimeout: 8000 });

async function start(page, query = '') { await page.goto('./' + query); await page.click('#welcome-empty'); await expect(page.locator('[data-view="home"]')).toBeVisible(); }
const entries = (page) => page.evaluate(() => window.__ekg.store.allEntries());
const metas = (page) => page.evaluate(() => window.__ekg.store.allMeta());
const visible = (page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
/** Schreiben in einen Speicher scheitert, solange window.__voll gesetzt ist */
const full = (page, name) => page.evaluate((n) => { window.__voll = true; const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (v) { if (window.__voll && this.name === n) throw new DOMException('Speicher voll', 'QuotaExceededError'); return put.call(this, v); }; }, name);

test('Tagebuch: sofortiger Wechsel verliert nichts; über Nacht bleibt jeder Tag bei sich', async ({ page }) => {
  await page.clock.install({ time: new Date('2027-01-05T22:50:00+01:00') }); await page.clock.resume();
  await start(page);
  await page.click('nav [data-go="diary"]'); await page.fill('[data-d="steps"]', '1234'); await page.click('nav [data-go="live"]');
  await expect.poll(async () => (await entries(page))[0]?.steps).toBe(1234);
  await page.click('nav [data-go="diary"]'); await page.fill('[data-d="note"]', 'abends');
  await page.clock.setSystemTime(new Date('2027-01-06T08:00:00+01:00')); await visible(page);
  await expect(page.locator('#day-title')).toContainText('6. Januar'); await expect(page.locator('[data-d="note"]')).toHaveValue('');
  await page.fill('[data-d="note"]', 'morgens'); await expect.poll(async () => (await entries(page)).length).toBe(2);
  expect(Object.fromEntries((await entries(page)).map((e) => [e.entry_id, [e.note, e.steps]]))).toEqual({ 'day-2027-01-05': ['abends', 1234], 'day-2027-01-06': ['morgens', null] });
});

test('Aktivitäten vom Vortag ergänzen, was schon gewählt ist', async ({ page }) => {
  await start(page);
  const [a, b] = await page.evaluate(async () => {
    const d = new Date(); d.setDate(d.getDate() - 1); d.setHours(12, 0, 0, 0); const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    location.hash = 'diary'; await new Promise((r) => setTimeout(r, 500)); const names = [...document.querySelectorAll('#diary [data-kind="act"]')].slice(0, 2).map((x) => x.dataset.name);
    await window.__ekg.store.putEntry({ entry_id: 'day-' + k, kind: 'day', datetime: d.toISOString(), activities: `${names[0]}:2; ${names[1]}:3` }); return names;
  });
  await page.click('nav [data-go="live"]'); await page.click('nav [data-go="diary"]');
  await page.locator(`#diary [data-kind="act"][data-name="${a}"]`).click(); await page.click('#diary-copy-prev');
  await expect(page.locator(`#diary [data-kind="act"][data-name="${b}"]`)).toHaveAttribute('data-level', '3'); await expect(page.locator(`#diary [data-kind="act"][data-name="${a}"]`)).toHaveAttribute('data-level', '1');
});

test('Belastung: Doppeltipp speichert einmal, Angefangenes übersteht Neuzeichnen; Wochenfragebogen übersteht „Zurück“', async ({ page }) => {
  await start(page); await page.click('nav [data-go="diary"]');
  await page.click('#ev-new'); await page.fill('#ev-dur', '45'); await page.fill('#ev-note', 'Arzttermin'); await page.locator('[data-ev-type]').first().click();
  await page.click('nav [data-go="live"]'); await page.click('nav [data-go="diary"]');
  await expect(page.locator('#ev-dur')).toHaveValue('45'); await expect(page.locator('#ev-note')).toHaveValue('Arzttermin'); await expect(page.locator('[data-ev-type]').first()).toHaveAttribute('aria-pressed', 'true');
  await page.fill('#ev-start', await page.evaluate(() => { const d = new Date(Date.now() - 60000); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); }));
  await page.locator('[data-evs="ev_strength"]').first().click(); await page.evaluate(() => { const b = document.getElementById('ev-save'); b.click(); b.click(); });
  await expect(page.locator('#ev-new')).toBeVisible(); expect((await entries(page)).filter((e) => e.kind === 'event')).toHaveLength(1);
  await page.locator('[data-week]').first().click(); await page.locator('.w-item input').first().check(); await page.click('#week-back');
  await page.locator('[data-week]').first().click(); await expect(page.locator('.w-item input').first()).toBeChecked(); await expect(page.locator('#week-status')).toContainText('noch nicht gespeichert');
});

test('Unterbrochene Messung wird beim nächsten Öffnen gemeldet; die Meldung verdeckt keinen Knopf', async ({ page }) => {
  await start(page);
  await page.evaluate(() => window.__ekg.store.putMeta({ id: 'abgebrochen', started: new Date(Date.now() - 3600000).toISOString(), status: 'recording', mode: 'ruhe', protocol: 'ruhe', duration: 754, warnings: [], patch: {} }));
  await page.reload();
  await expect(page.locator('#banner')).toContainText('unterbrochen. 12 Minuten sind gespeichert'); await page.screenshot({ path: 'test-results/meldung-unterbrochen.png' });
  const free = await page.evaluate(() => { const b = document.getElementById('banner').getBoundingClientRect(); return [...document.querySelectorAll('main button, main h1, nav button')].filter((x) => x.offsetParent && x.getBoundingClientRect().height).every((x) => { const r = x.getBoundingClientRect(); return r.top >= b.bottom || r.bottom <= b.top; }); }); expect(free).toBe(true);
  await page.click('#banner-go'); await expect(page).toHaveURL(/#result\/abgebrochen/); await expect(page.locator('#banner')).toBeHidden();
  expect((await metas(page))[0].status).toBe('interrupted'); expect(await page.evaluate(() => window.__ekg.store.getSetting('backupChanged'))).toBeTruthy();
});

test('Messung startet nicht: sauber zurück, danach geht es wieder', async ({ page }) => {
  await start(page, '?demo=1'); await full(page, 'recordings');
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="ruhe"]');
  await expect(page.locator('#banner')).toContainText('konnte nicht starten'); expect(await page.evaluate(() => window.__ekg.rec)).toBeNull(); await expect(page.locator('[data-view="live"]')).toBeVisible();
  await page.evaluate(() => { window.__voll = false; }); await page.click('[data-mode="ruhe"]'); await expect(page.locator('[data-view="measure"]')).toBeVisible(); expect(await metas(page)).toHaveLength(1);
});

test('Letzte Daten nicht gespeichert: bleiben erhalten und lassen sich nachspeichern; späte Auswertung verdrängt nichts', async ({ page }) => {
  await start(page, '?demo=1&speed=20'); await page.click('nav [data-go="live"]'); await page.click('[data-mode="ruhe"]');
  await expect.poll(() => page.evaluate(() => window.__ekg.rec?.meta.rrCount ?? 0), { timeout: 15000 }).toBeGreaterThan(60);
  await full(page, 'chunks'); await page.evaluate(() => { window.__ekg.stopRecording('stopped'); });
  await expect(page.locator('#unsaved')).toContainText('noch nicht gespeichert', { timeout: 15000 }); await page.screenshot({ path: 'test-results/meldung-ungespeichert.png' });
  await page.click('#unsaved-go'); await expect(page.locator('#unsaved')).toBeVisible();
  await page.click('nav [data-go="more"]'); await page.evaluate(() => { window.__voll = false; }); await page.click('#unsaved-go'); await expect(page.locator('#unsaved')).toBeHidden(); await expect(page.locator('[data-view="more"]')).toBeVisible();
  const [m] = await metas(page), n = await page.evaluate(async (id) => (await window.__ekg.store.getChunks(id)).reduce((a, c) => a + c.rr.length, 0), m.id); expect(n).toBe(m.rrCount);
});

test('Endgültig Gelöschtes bleibt nach einem Import weg, mit Häkchen kommt es zurück', async ({ page }) => {
  await start(page);
  await page.evaluate(async () => { const { store } = window.__ekg; await store.putEntry({ entry_id: 'event-1', kind: 'event', datetime: '2026-12-30T10:00:00.000Z', ev_duration_min: 30, ev_types: 'kognitiv', ev_strength: 2, ev_worse: 'nein' }); await store.putEntry({ entry_id: 'event-2', kind: 'event', datetime: '2026-12-31T10:00:00.000Z', ev_duration_min: 20, ev_types: 'kognitiv', ev_strength: 1, ev_worse: 'nein' }); });
  const zip = Buffer.from(await page.evaluate(async () => [...new Uint8Array(await (await window.__ekg.backup.buildBackup()).blob.arrayBuffer())]));
  await page.evaluate(async () => { const { store } = window.__ekg; await store.deleteEntryForever('event-1', { gone: true }); await store.deleteEntryForever('event-2'); });
  const pick = async () => { await page.click('nav [data-go="more"]'); await page.setInputFiles('#import-file', { name: 'b.zip', mimeType: 'application/zip', buffer: zip }); await expect(page.locator('#import-back')).toBeVisible(); }, ids = async () => (await entries(page)).map((e) => e.entry_id).sort();
  await pick(); await page.screenshot({ path: 'test-results/import-geloeschtes.png' }); await page.click('#import-go'); await expect(page.locator('#import-body')).toContainText('Zum Verlauf'); expect(await ids()).toEqual(['event-2']);
  await pick(); await page.check('#import-back'); await page.click('#import-go'); await expect(page.locator('#import-body')).toContainText('Zum Verlauf'); expect(await ids()).toEqual(['event-1', 'event-2']);
  expect(await page.evaluate(() => window.__ekg.store.getSetting('gone'))).toEqual([]);
});

test('Stehtest-Fenster: „Zurück“ schließt nur das Fenster, nichts startet', async ({ page }) => {
  await start(page, '?demo=1'); await page.click('nav [data-go="live"]'); await page.click('[data-mode="morgen"]'); await page.click('[data-set="morningStand"][data-val="true"]'); await page.click('#start');
  await expect(page.locator('#stand-dialog')).toBeVisible(); await page.evaluate(() => history.back()); await expect(page.locator('#stand-dialog')).toBeHidden(); await expect(page.locator('[data-view="setup"]')).toBeVisible(); expect(await page.evaluate(() => window.__ekg.rec)).toBeNull();
});

test('Tagebuch ließ sich nicht speichern: beim nächsten Wechsel wird es noch einmal versucht', async ({ page }) => {
  await start(page); await page.click('nav [data-go="diary"]'); await full(page, 'entries'); await page.fill('[data-d="note"]', 'wichtig'); await expect(page.locator('#banner')).toContainText('Speicher voll');
  await page.evaluate(() => { window.__voll = false; }); await page.click('nav [data-go="live"]'); await expect.poll(async () => (await entries(page))[0]?.note).toBe('wichtig');
});
