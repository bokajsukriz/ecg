// Voll-Backup und danach ein neueres Backup einspielen: gleiche Tage werden Angabe für Angabe abgeglichen
import { test, expect } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ZIP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'synthetic', 'synth_backup_beispiel.zip');

const put = (page, e) => page.evaluate((x) => window.__ekg.store.putEntry(x), e);
const day = (o) => ({ entry_id: 'day-2026-12-22', kind: 'day', datetime: '2026-12-22T11:00:00.000Z', source: 'x', ...o });
const zip = async (page, name) => ({ name, mimeType: 'application/zip', buffer: Buffer.from(await page.evaluate(async () => {
  const u = new Uint8Array(await (await window.__ekg.backup.buildBackup()).blob.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s);
}), 'base64') });
const getDay = (page) => page.evaluate(() => window.__ekg.store.getEntry('day-2026-12-22'));
const imported = (page) => expect(page.locator('#import-body')).toContainText('Zum Verlauf', { timeout: 60000 });

/** Seite mit „altem“ Bestand und zwei Backups: alt (voll) und neu (derselbe Tag anders, Notiz an einer Messung geändert) */
async function setup(page) {
  await page.goto('./');
  await expect(page.locator('[data-view="welcome"]')).toBeVisible();
  await page.setInputFiles('#welcome-file', ZIP); await page.click('#import-go'); await imported(page);
  await put(page, day({ note: 'alt', wellbeing_0_10: 4, symptoms: 'Schwindel:2; Übelkeit:1' }));
  const alt = await zip(page, 'alt.zip');
  const id = await page.evaluate(async () => { const { store } = window.__ekg, m = (await store.allMeta())[0]; await store.putMeta({ ...m, patch: { note: 'neue Notiz' } }); return m.id; });
  await put(page, day({ wellbeing_0_10: 7, steps: 5000, symptoms: 'Schwindel:3' }));
  await put(page, { ...day({ note: 'nur neu' }), entry_id: 'day-2026-12-23', datetime: '2026-12-23T11:00:00.000Z' });
  const neu = await zip(page, 'neu.zip');
  await page.click('nav [data-go="more"]');
  await page.setInputFiles('#import-file', alt);
  page.once('dialog', (d) => d.accept());
  await page.click('#import-replace'); await imported(page);
  await page.click('nav [data-go="more"]');
  return { id, alt, neu };
}

test('Überschreiben: Vorschau bisher → neu, danach gilt je Angabe das neuere Backup', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  const { id, neu } = await setup(page);
  await page.setInputFiles('#import-file', neu);
  const box = page.locator('.merge');
  for (const t of ['Befinden: 4 → 7', 'Schritte: leer → 5000', 'Schwindel: mittel → schwer', 'Notiz: synthetisch → neue Notiz']) await expect(box).toContainText(t);
  await expect(box).toContainText('4 Angaben sind im Backup anders');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390); // passt aufs Handy
  await page.click('#import-go'); await imported(page);
  await expect(page.locator('#import-body')).toContainText('0 Aufnahmen und 1 Einträge übernommen, 2 schon vorhandene abgeglichen');
  expect(await getDay(page)).toMatchObject({ note: 'alt', wellbeing_0_10: 7, steps: 5000, symptoms: 'Schwindel:3; Übelkeit:1' });
  const r = await page.evaluate(async (i) => ({ m: await window.__ekg.store.getMeta(i), a: await window.__ekg.store.getAnalysis(i) }), id);
  expect(r.m.patch.note).toBe('neue Notiz'); expect(r.a.error).toBeUndefined(); expect(JSON.stringify(r.a)).toContain('neue Notiz');
  // noch einmal dieselbe Datei: nichts mehr zu tun
  await page.click('nav [data-go="more"]');
  await page.setInputFiles('#import-file', neu);
  await expect(page.locator('#import-go')).toBeDisabled(); await expect(box).toHaveCount(0);
});

test('Ohne Häkchen: nur Leeres ergänzen', async ({ page }) => {
  const { neu } = await setup(page);
  await page.setInputFiles('#import-file', neu);
  await page.uncheck('#import-overwrite');
  await page.click('#import-go'); await imported(page);
  expect(await getDay(page)).toMatchObject({ note: 'alt', wellbeing_0_10: 4, steps: 5000, symptoms: 'Schwindel:2; Übelkeit:1' });
});

test('Beide Backups auf einmal gewählt: das neuere zählt, egal in welcher Reihenfolge', async ({ page, browser }) => {
  const { alt, neu } = await setup(page);
  for (const files of [[alt, neu], [neu, alt]]) {
    const p = await (await browser.newContext()).newPage();
    await p.goto('./');
    await expect(p.locator('[data-view="welcome"]')).toBeVisible();
    await p.setInputFiles('#welcome-file', files); await p.click('#import-go'); await imported(p);
    expect(await getDay(p)).toMatchObject({ note: 'alt', wellbeing_0_10: 7, steps: 5000, symptoms: 'Schwindel:3; Übelkeit:1' });
    await p.context().close();
  }
});

test('Mehrzeilige Notiz übersteht das Einspielen; früher abgeschnittener Tag wird repariert', async ({ page }) => {
  await page.goto('./');
  await page.click('#welcome-empty');
  const full = day({ note: 'Zeile 1\n\n# "Zeile 3", mit Komma', symptoms: 'Schwindel:2', steps: 5000, q_fatigue: 6 });
  await put(page, full);
  const file = await zip(page, 'voll.zip');
  await put(page, { ...day({ note: 'Zeile 1' }), kind: 'summary', imported: 'x' }); // so sah der Tag nach dem Einspielen bis 2.11.0 aus
  await put(page, { entry_id: '# "Zeile 3",,,,Schwindel:2', kind: 'summary', datetime: null, imported: 'x' });
  await page.click('nav [data-go="more"]');
  await page.setInputFiles('#import-file', file);
  await expect(page.locator('.merge')).toContainText('Eintrag: unvollständig → repariert');
  await page.click('#import-go'); await imported(page);
  expect(await getDay(page)).toMatchObject({ ...full, source: 'x' });
  expect(await page.evaluate(async () => (await window.__ekg.store.allEntries()).length)).toBe(1);
});
