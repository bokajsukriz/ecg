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
  await expect(page.locator('#import-body')).toContainText('Auswertung läuft');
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
  await expect(page.locator('#job')).toBeHidden(); // auf der Importseite selbst nicht nötig
  // die zweite Vorschau bleibt bedienbar und bekommt nichts vom ersten Import angehängt
  await expect(page.locator('#import-body')).not.toContainText('Zum Verlauf');
  await page.click('#import-cancel');
  await expect(page.locator('[data-view="more"]')).toBeVisible();
  expect(errors).toEqual([]);
});

test('Während der Auswertung zum Verlauf gewechselt: Fortschritt sichtbar, Verlauf danach vollständig', async ({ page }) => {
  const errors = await importAndHold(page);
  await page.click('nav [data-go="history"]'); await page.click('[data-tab="morgen"]'); await expect(page.locator('[data-tab="morgen"]')).toHaveAttribute('aria-selected', 'true');
  const before = await page.locator('#history').innerHTML();
  // schwebende Anzeige auf jeder Seite, ein Tipp führt zurück zum Import, „Zurück“ wieder zum Verlauf
  for (const v of ['more', 'diary', 'history']) { await page.click(`nav [data-go="${v}"]`); await expect(page.locator('#job')).toContainText('Auswertung 0 von'); }
  expect(await page.title()).toBe('0 % · EKG-Logger');
  await page.click('#job');
  await expect(page.locator('[data-view="import"]')).toBeVisible(); await expect(page.locator('#job')).toBeHidden();
  await page.goBack();
  await expect(page.locator('[data-view="history"]')).toBeVisible();
  await page.evaluate(() => window.__weiter());
  await expect(page.locator('#job')).toContainText('Auswertung fertig', { timeout: 60000 });
  expect(await page.title()).toBe('EKG-Logger');
  const s = await state(page);
  expect(s.analysed).toBe(s.metas);
  await expect.poll(() => page.locator('#history').innerHTML()).not.toBe(before);
  expect(errors).toEqual([]);
});

test('App mitten in der Auswertung geschlossen: nächster Start macht von selbst weiter', async ({ page, context }) => {
  await importAndHold(page);
  expect((await state(page)).analysed).toBe(0);
  await page.close();
  const p2 = await context.newPage();
  await p2.goto('./');
  await expect.poll(async () => { const s = await state(p2); return s.metas > 1 && s.analysed === s.metas && !s.failed; }, { timeout: 60000 }).toBe(true);
});

test('Während das Backup geprüft wird, die Seite gewechselt: Anzeige führt zurück zur Vorschau', async ({ page }) => {
  await page.goto('./');
  await page.click('#welcome-empty');
  await page.click('nav [data-go="more"]');
  await page.evaluate(() => { // Lesen der Datei anhalten
    const read = File.prototype.arrayBuffer, gate = new Promise((r) => { window.__weiter = r; });
    File.prototype.arrayBuffer = async function () { await gate; return read.call(this); };
  });
  await page.setInputFiles('#import-file', ZIP);
  await expect(page.locator('#import-body')).toContainText('werden geprüft');
  await page.click('nav [data-go="diary"]');
  await expect(page.locator('#job')).toContainText('Backup prüfen');
  await page.evaluate(() => window.__weiter());
  await expect(page.locator('#job')).toContainText('Backup geprüft');
  await page.click('#job');
  await page.click('#import-go');
  await expect(page.locator('#import-body')).toContainText('Zum Verlauf', { timeout: 60000 });
});
