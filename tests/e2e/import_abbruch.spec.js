// Import: Wegklicken oder erneutes Einspielen während der Auswertung darf sie nicht abbrechen
import { test, expect } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ZIP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'synthetic', 'synth_backup_beispiel.zip');

const state = (page) => page.evaluate(async () => {
  const { store } = window.__ekg;
  const [m, a] = await Promise.all([store.allMeta(), store.allAnalyses()]);
  return { metas: m.length, analysed: a.length, failed: a.filter((x) => x.error).length };
});
/** Auswertung künstlich anhalten, bis window.__weiter() gerufen wird: der Wechsel fällt sicher in die laufende Auswertung */
const holdWorker = (page) => page.addInitScript(() => {
  const orig = Worker.prototype.postMessage;
  const gate = new Promise((r) => { window.__weiter = r; });
  Worker.prototype.postMessage = function (msg, transfer) { gate.then(() => orig.call(this, msg, transfer)); };
});

async function importAndHold(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await holdWorker(page);
  await page.goto('./');
  await expect(page.locator('[data-view="welcome"]')).toBeVisible(); // erst dann hängt der Datei-Handler
  await page.setInputFiles('#welcome-file', ZIP);
  await page.click('#import-go');
  await expect(page.locator('#banner')).toContainText(': 0 von');
  return errors;
}

test('Backup während der Auswertung erneut eingespielt: kein Fehler, alles wird ausgewertet', async ({ page }) => {
  const errors = await importAndHold(page);
  await page.click('nav [data-go="more"]');
  await page.setInputFiles('#import-file', ZIP);
  await expect(page.locator('#import-go')).toBeDisabled(); // alles schon vorhanden
  await page.evaluate(() => window.__weiter());
  await expect.poll(async () => { const s = await state(page); return s.metas > 1 && s.analysed === s.metas; }, { timeout: 60000 }).toBe(true);
  expect((await state(page)).failed).toBe(0);
  await expect(page.locator('#banner')).toBeHidden();
  // die zweite Vorschau bleibt bedienbar und bekommt nichts vom ersten Import angehängt
  await expect(page.locator('#import-body')).not.toContainText('Zum Verlauf');
  await page.click('#import-cancel');
  await expect(page.locator('[data-view="more"]')).toBeVisible();
  expect(errors).toEqual([]);
});

test('Während der Auswertung zum Verlauf gewechselt: Fortschritt sichtbar, Verlauf danach vollständig', async ({ page }) => {
  const errors = await importAndHold(page);
  await page.click('nav [data-go="history"]');
  const before = await page.locator('#history').innerHTML();
  await expect(page.locator('#banner')).toContainText('Werte Aufnahmen aus');
  await page.evaluate(() => window.__weiter());
  await expect(page.locator('#banner')).toBeHidden({ timeout: 60000 });
  const s = await state(page);
  expect(s.analysed).toBe(s.metas);
  await expect.poll(() => page.locator('#history').innerHTML()).not.toBe(before);
  expect(errors).toEqual([]);
});
