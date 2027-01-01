// Referenz-Nachrechnung (docs/referenz.html): echtes Pyodide im Browser gegen die JS-Auswertung.
// cdn.jsdelivr.net und files.pythonhosted.org werden auf tools/pyodide_local/ umgeleitet (tools/pyodide_local.sh lädt die Dateien);
// ohne dieses Verzeichnis läuft der Test nicht.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { auf } from './mehr.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.join(here, '..', 'fixtures', 'synthetic');
const LOCAL = path.join(here, '..', '..', 'tools', 'pyodide_local');
const PY_DIR = path.join(LOCAL, 'pyodide');
const have = fs.existsSync(path.join(PY_DIR, 'pyodide.mjs')) && fs.existsSync(path.join(LOCAL, 'neurokit2-0.3.0-py3-none-any.whl'));

test.skip(!have, 'tools/pyodide_local/ fehlt: erst tools/pyodide_local.sh ausführen (lädt Pyodide 314.0.8 von GitHub, kein CDN nötig)');

const TYPES = { '.mjs': 'text/javascript', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.zip': 'application/zip' };
const CORS = { 'access-control-allow-origin': '*' };

async function routen(context, angefragt = []) {
  await context.route('https://cdn.jsdelivr.net/pyodide/**', (route) => {
    const name = decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop());
    angefragt.push(name);
    const f = path.join(PY_DIR, name);
    if (!fs.existsSync(f)) return route.fulfill({ status: 404, headers: CORS, body: 'nicht lokal vorhanden' });
    return route.fulfill({ body: fs.readFileSync(f), contentType: TYPES[path.extname(f)] || 'application/octet-stream', headers: CORS });
  });
  await context.route('https://files.pythonhosted.org/**', (route) =>
    route.fulfill({ body: fs.readFileSync(path.join(LOCAL, 'neurokit2-0.3.0-py3-none-any.whl')), contentType: 'binary/octet-stream', headers: CORS }));
}

test('Referenz-Nachrechnung: alle Aufnahmen des synthetischen Backups stimmen überein', async ({ page, context }) => {
  test.setTimeout(10 * 60000);
  const csp = [], angefragt = [];
  page.on('console', (m) => { if (/Content Security Policy|Refused to/i.test(m.text())) csp.push(m.text()); });
  await routen(context, angefragt);

  // Daten: synthetisches Backup einspielen (App erst laden lassen, sonst geht die Dateiwahl verloren)
  await page.goto('./');
  await expect(page.locator('[data-view="welcome"]')).toBeVisible();
  await page.setInputFiles('#welcome-file', path.join(FIX, 'synth_backup_beispiel.zip'));
  await page.click('#import-go');
  await expect(page.locator('#import-body')).toContainText('Zum Verlauf', { timeout: 60000 });
  const n = (await page.evaluate(() => window.__ekg.store.allMeta())).filter((m) => !m.deleted_at && m.status !== 'recording').length;
  expect(n).toBeGreaterThan(0);

  // Link unter „Mehr“
  await page.goto('./#more');
  await auf(page, 'a[href="referenz.html"]'); await expect(page.locator('a[href="referenz.html"]')).toBeVisible();

  await page.goto('./referenz.html');
  await expect(page.locator('#info')).toContainText(`${n} Aufnahmen`);
  const t0 = Date.now();
  await page.click('#start');
  await expect(page.locator('#status')).toHaveText('Fertig.', { timeout: 8 * 60000 });
  const zeit = await page.evaluate(() => JSON.parse(localStorage.getItem('referenzCheck')).zeit);
  console.log(`Referenz-Nachrechnung: gesamt ${((Date.now() - t0) / 1000).toFixed(1)} s, Pyodide laden ${zeit.ladenS} s, ${n} Aufnahmen rechnen ${zeit.rechnenS} s (${(zeit.rechnenS / n).toFixed(1)} s je Aufnahme)`);

  const zahl = async (name) => Number(await page.locator(`#summary tr:has(th:text-is("${name}")) td`).innerText());
  expect(await zahl('Geprüft')).toBe(n);
  expect(await zahl('Übereinstimmend')).toBe(n);
  expect(await zahl('Abweichend')).toBe(0);
  expect(await zahl('Fehler in Python')).toBe(0);
  expect(await zahl('Fehler in JS (App)')).toBe(0);
  await expect(page.locator('#banner')).toBeHidden();
  expect(csp).toEqual([]);
  expect(angefragt).toContain('pyodide.asm.wasm');

  // Fortsetzen: gespeicherter Lauf bleibt nach Neuladen erhalten, nichts mehr offen
  await page.reload();
  await expect(page.locator('#info')).toContainText('Alles geprüft');
  await expect(page.locator('#start')).toBeDisabled();
  expect(await zahl('Übereinstimmend')).toBe(n);

  // Bericht ohne Rohdaten
  await page.evaluate(() => { navigator.share = undefined; Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => { window.__bericht = t; return Promise.resolve(); } }, configurable: true }); });
  await page.click('#share');
  await expect(page.locator('#share-status')).toContainText('Zwischenablage');
  const text = await page.evaluate(() => window.__bericht);
  expect(text).toContain('Pyodide 314.0.8');
  expect(text).toContain(`geprüft: ${n}`);
  expect(text).not.toMatch(/ecg_uV|rr_raw/);

  // Neu beginnen
  page.once('dialog', (d) => d.accept());
  await page.click('#reset');
  await expect(page.locator('#result')).toBeHidden();
});

test('Referenz-Nachrechnung: eigene Aufnahme der App (Demo-Gurt) liest Python fehlerfrei', async ({ page, context }) => {
  test.setTimeout(10 * 60000);
  await routen(context);
  // eigene Messung: Ruhe 3 min mit simuliertem Gurt (ZIP entsteht in recfiles.js, nicht aus einem Import)
  await page.goto('./?demo&speed=40');
  await page.click('#welcome-empty');
  await expect(page.locator('[data-view="home"]')).toBeVisible();
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="ruhe"]');
  await expect(page.locator('[data-view="result"] .tiles')).toBeVisible({ timeout: 60000 });
  const metas = (await page.evaluate(() => window.__ekg.store.allMeta())).filter((m) => !m.deleted_at && m.status !== 'recording');
  expect(metas.length).toBe(1);
  expect(metas[0].kind).not.toBe('import');

  await page.goto('./referenz.html');
  await page.click('#start');
  await expect(page.locator('#status')).toHaveText('Fertig.', { timeout: 8 * 60000 });
  const zahl = async (name) => Number(await page.locator(`#summary tr:has(th:text-is("${name}")) td`).innerText());
  expect(await zahl('Fehler in Python')).toBe(0);
  expect(await zahl('Fehler in JS (App)')).toBe(0);
  expect(await zahl('Übereinstimmend')).toBe(1);
});
