// Garmin-Testseite (docs/garmin-test.html) gegen eine nachgestellte Garmin-API mit erfundenen Werten.
import { test, expect } from '@playwright/test';

const HOST = 'https://personal.connectapi.garmin.com/**';
const CORS = { 'access-control-allow-origin': '*' };
// Fehlt der Header ganz, ergänzt Playwright ihn selbst; ein fremder Ursprung sperrt wirklich
const BLOCKED = { 'access-control-allow-origin': 'https://example.org' };
const KEY = 'erfundener-schluessel', TOKEN = 'aaa.bbb.ccc';

/** cors: Antworten lesbar; seen: mitgeschriebene Anfragen */
async function mock(page, { cors = true, seen = [] } = {}) {
  await page.route(HOST, (route) => {
    const req = route.request(), url = new URL(req.url()), auth = req.headers().authorization;
    seen.push({ method: req.method(), path: url.pathname + url.search, auth });
    const answer = (status, body) => route.fulfill({ status, headers: cors ? CORS : BLOCKED, contentType: 'application/json', body });
    if (url.pathname.endsWith('/token')) return auth === `ApiKey ${KEY}` ? answer(200, TOKEN) : answer(401, '{}');
    if (auth !== `Bearer ${TOKEN}`) return answer(401, '{}');
    if (url.pathname.endsWith('/dailySleep')) return answer(200, JSON.stringify({ dto: { deepSeconds: 4321, note: 'Geheimtext', none: null }, byDay: { '2026-01-02': 77 }, levels: [[1, 2], [3, 4]] }));
    if (url.pathname.includes('/stress/')) return answer(400, '{"message":"abgelehnt"}');
    if (url.pathname.includes('/hrv/daily/')) return answer(200, '');
    if (url.pathname.includes('/steps/')) return answer(200, '[]');
    return answer(200, '{"value":5}');
  });
  return seen;
}
const row = (page, name) => page.locator('#summary tr', { has: page.locator(`td:text-is("${name}")`) });

test('Zugang ohne Schlüssel: lesbare Ablehnung gilt als offen', async ({ page }) => {
  await mock(page);
  await page.goto('./garmin-test.html');
  await page.click('#check');
  await expect(page.locator('#check-result')).toContainText('darf Garmins Antworten lesen');
  await expect(page.locator('#check-result')).toContainText('HTTP 401');
});

test('Zugang ohne Schlüssel: Browser-Sperre und fehlendes Netz werden unterschieden', async ({ page }) => {
  await mock(page, { cors: false });
  await page.goto('./garmin-test.html');
  await page.click('#check');
  await expect(page.locator('#check-result')).toContainText('erreichbar, aber der Browser darf die Antwort nicht lesen');
  await page.unroute(HOST);
  await page.route(HOST, (r) => r.abort('internetdisconnected'));
  await page.click('#check');
  await expect(page.locator('#check-result')).toContainText('nicht erreichbar');
});

test('Datenabruf: Ergebnis je Abfrage, Bericht ohne Werte, nichts gespeichert', async ({ page }) => {
  const csp = [];
  page.on('console', (m) => { if (/Content Security Policy|Refused to/i.test(m.text())) csp.push(m.text()); });
  const seen = await mock(page);
  await page.goto('./garmin-test.html');
  await page.fill('#key', ` ${KEY}\n`);
  await page.fill('#day', '2026-03-02');
  await page.click('#load');
  await expect(page.locator('#status')).toContainText('Fertig: 6 von 9');
  await expect(page.locator('#key')).toHaveValue('');
  await expect(row(page, 'Schlaf, eine Nacht')).toContainText('Daten da');
  await expect(row(page, 'Stress')).toContainText('HTTP 400');
  await expect(row(page, 'HRV, Übersicht')).toContainText('leer');
  await expect(row(page, 'Schritte')).toContainText('keine Werte');
  // 7 Tage über den Monatswechsel, nur lesende Abfragen
  expect(seen.map((s) => s.path)).toContain('/usersummary-service/stats/steps/daily/2026-02-24/2026-03-02');
  expect(seen.filter((s) => !s.path.endsWith('/token')).every((s) => s.method === 'GET')).toBe(true);

  const report = await page.locator('#report').inputValue();
  expect(report).toContain('dto.deepSeconds: Zahl');
  expect(report).toContain('dto.none: leer');
  expect(report).toContain('byDay.<variabel>: Zahl');
  expect(report).toContain('levels[][]: Zahl');
  for (const secret of ['4321', 'Geheimtext', '2026-01-02', KEY, TOKEN, 'abgelehnt"']) expect(report).not.toContain(secret);
  await expect(page.locator('#raw')).toContainText('4321');
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).toBe('{}');
  expect(csp).toEqual([]);
});

test('Datenabruf: falscher Schlüssel und Browser-Sperre', async ({ page }) => {
  await mock(page);
  await page.goto('./garmin-test.html');
  await page.click('#load');
  await expect(page.locator('#status')).toContainText('zuerst den Schlüssel');
  await page.fill('#key', 'falsch');
  await page.click('#load');
  await expect(page.locator('#status')).toContainText('Schlüssel abgelehnt (HTTP 401)');
  await page.unroute(HOST);
  await mock(page, { cors: false });
  await page.fill('#key', KEY);
  await page.click('#load');
  await expect(page.locator('#status')).toContainText('darf die Antwort nicht lesen');
  await expect(page.locator('#result')).toBeHidden();
});
