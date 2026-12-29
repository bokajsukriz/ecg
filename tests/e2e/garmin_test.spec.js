// Garmin-Verbindungstest (docs/garmin-test.html) mit dem echten Server-Code (server/garmin-worker.js) und nachgestelltem Garmin.
import { test, expect } from '@playwright/test';
import worker from '../../server/garmin-worker.js';

const ORIGIN = 'https://bokajsukriz.github.io', SERVER = 'https://test.konto.workers.dev', KEY = 'erfundener-schluessel';
const env = { GARMIN_KEY: KEY, APP_KEY: '' };
const garminFetch = globalThis.fetch;
test.describe.configure({ mode: 'serial' }); // gemeinsames env und fetch
test.beforeAll(() => {
  globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith('https://personal.connectapi.garmin.com')) return garminFetch(url, init);
    if (url.endsWith('/token')) return new Response('aaa.bbb.ccc');
    if (url.includes('/dailySleep?')) return new Response(JSON.stringify({ dto: { deepSeconds: 4321, note: 'Geheimtext', none: null }, byDay: { '2026-01-02': 77 }, levels: [[1, 2]] }));
    if (url.includes('/stress/')) return new Response('', { status: 400 });
    if (url.includes('/hrv/daily/')) return new Response(null, { status: 204 });
    if (url.includes('/steps/')) return new Response('[]');
    return new Response('{"value":5}');
  };
});
test.afterAll(() => { globalThis.fetch = garminFetch; });

/** Der Server lässt nur die veröffentlichte Adresse zu; hier wird die Herkunft der lokalen Testseite übersetzt. */
async function connect(page, seen = []) {
  await page.route(`${SERVER}/**`, async (route) => {
    const req = route.request();
    seen.push(req.url());
    const res = await worker.fetch(new Request(req.url(), { method: req.method(), headers: { ...req.headers(), origin: ORIGIN } }), env);
    await route.fulfill({ status: res.status, headers: { ...Object.fromEntries(res.headers), 'access-control-allow-origin': '*' }, body: await res.text() });
  });
  await page.goto('./garmin-test.html');
}
const row = (page, name) => page.locator('#summary tr', { has: page.locator(`td:text-is("${name}")`) });

test('Anmelden, abrufen, Bericht ohne Werte, trennen', async ({ page }) => {
  const csp = [];
  page.on('console', (m) => { if (/Content Security Policy|Refused to/i.test(m.text())) csp.push(m.text()); });
  const seen = [];
  await connect(page, seen);
  await page.click('#create');
  await expect(page.locator('#app-key')).toHaveValue(/^[\w-]{87}$/);
  const key = await page.locator('#app-key').inputValue();
  env.APP_KEY = key;
  await page.fill('#url', 'test.konto.workers.dev');
  await page.fill('#day', '2026-03-02');
  await page.click('#load');
  await expect(page.locator('#status')).toContainText('Fertig: 16 von 19');
  await expect(row(page, 'Stress')).toContainText('Garmin: HTTP 400');
  await expect(row(page, 'HRV, Übersicht')).toContainText('leer');
  await expect(row(page, 'Schritte')).toContainText('keine Werte');
  expect(seen).toContain(`${SERVER}/v1/schritte?from=2026-02-24&to=2026-03-02`);
  expect(seen.join()).not.toMatch(/ort|zyklus|profil|datei/);
  const report = await page.locator('#report').inputValue();
  expect(report).toContain('dto.deepSeconds: Zahl');
  expect(report).toContain('byDay.<variabel>: Zahl');
  for (const secret of ['4321', 'Geheimtext', '2026-01-02', KEY, key, 'workers.dev']) expect(report).not.toContain(secret);
  // Der private Schlüssel lässt sich nicht auslesen, sonst ist nichts gespeichert
  const stored = await page.evaluate(async () => {
    const d = await new Promise((r) => { const o = indexedDB.open('ekg-garmin'); o.onsuccess = () => r(o.result); });
    const get = (q) => new Promise((r) => { q.onsuccess = () => r(q.result); });
    const s = d.transaction('k').objectStore('k'), keys = await get(s.getAllKeys()), pair = await get(s.get('pair'));
    d.close();
    return { keys, extractable: pair.privateKey.extractable, read: await crypto.subtle.exportKey('pkcs8', pair.privateKey).then(() => true, () => false), ls: { ...localStorage } };
  });
  expect(stored).toEqual({ keys: ['pair', 'url'], extractable: false, read: false, ls: {} });
  // Nach dem Neuladen noch verbunden
  await page.reload();
  await expect(page.locator('#app-key')).toHaveValue(key);
  await expect(page.locator('#url')).toHaveValue(SERVER);
  await page.click('#disconnect');
  await expect(page.locator('#status')).toContainText('getrennt');
  await expect(page.locator('#create')).toBeVisible();
  expect(csp).toEqual([]);
});

test('Fremdes Handy, falsche Adresse und fehlendes Netz werden erklärt', async ({ page }) => {
  await connect(page);
  await page.click('#load');
  await expect(page.locator('#status')).toContainText('zuerst oben das Schlüsselpaar');
  await page.click('#create');
  await expect(page.locator('#key-box')).toBeVisible();
  for (const bad of ['http://test.konto.workers.dev', 'https://example.org', 'test.konto.workers.dev.example.org']) {
    await page.fill('#url', bad);
    await page.click('#load');
    await expect(page.locator('#status')).toContainText('Bitte die Adresse des Servers eintragen');
  }
  await page.fill('#url', SERVER);
  await page.click('#load'); // auf dem Server steht noch der Schlüssel aus dem ersten Test
  await expect(page.locator('#status')).toContainText('erkennt dieses Handy nicht');
  await page.unroute(`${SERVER}/**`);
  await page.route(`${SERVER}/**`, (r) => r.abort('internetdisconnected'));
  await page.click('#load');
  await expect(page.locator('#status')).toContainText('nicht erreichbar');
});
