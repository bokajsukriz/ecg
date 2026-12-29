// Garmin-Zwischenstation (server/garmin-worker.js) gegen ein nachgestelltes Garmin mit erfundenen Werten.
import { it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';

const HOST = 'https://test.konto.workers.dev', ORIGIN = 'https://bokajsukriz.github.io', KEY = 'erfundener-schluessel';
const b64 = (b) => Buffer.from(b).toString('base64url');
const jwt = (s) => `aaa.${b64(JSON.stringify({ exp: Date.now() / 1000 + 86400, s }))}.ccc`;
const newPair = () => crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
const raw = async (p) => b64(await crypto.subtle.exportKey('raw', p.publicKey));

let worker, pair, env, calls, data;
beforeEach(async () => {
  vi.resetModules(); // jeder Test mit leerem Zugangs-Speicher
  worker = (await import('../../server/garmin-worker.js')).default;
  pair = await newPair();
  env = { GARMIN_KEY: KEY, APP_KEY: await raw(pair) };
  calls = [];
  data = () => new Response('{"value":5}');
  vi.stubGlobal('fetch', async (url, init) => {
    calls.push({ url, ...init });
    return url.endsWith('/token') ? new Response(jwt(calls.length)) : data(url, init);
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

async function ask(path, { by = pair, time = Date.now(), signed = path, method = 'GET', origin = ORIGIN, headers } = {}) {
  const text = ['GET', new URL(HOST).host, signed, String(time)].join('\n');
  const sign = b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, by.privateKey, new TextEncoder().encode(text)));
  const res = await worker.fetch(new Request(HOST + path, { method, headers: headers || { Origin: origin, 'X-Zeit': String(time), 'X-Unterschrift': sign } }), env);
  const body = await res.text();
  return { status: res.status, headers: res.headers, body, json: (() => { try { return JSON.parse(body); } catch { return undefined; } })() };
}
const STEPS = '/v1/schritte?from=2026-03-01&to=2026-03-07';

it('gültige Anfrage: Schlüssel nur an die Anmeldung, Zugang wiederverwendet, nichts zwischengespeichert', async () => {
  const r = await ask(STEPS);
  expect([r.status, r.json]).toEqual([200, { value: 5 }]);
  expect(r.headers.get('Cache-Control')).toBe('no-store');
  expect(r.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
  await ask(STEPS);
  expect(calls.map((c) => c.method || 'GET')).toEqual(['POST', 'GET', 'GET']);
  expect(calls[0].headers.Authorization).toBe(`ApiKey ${KEY}`);
  expect(calls[1].url).toBe('https://personal.connectapi.garmin.com/usersummary-service/stats/steps/daily/2026-03-01/2026-03-07');
  expect(JSON.stringify(calls.slice(1))).not.toContain(KEY);
  expect(calls.every((c) => c.redirect === 'manual')).toBe(true);
});

it('ohne gültige Unterschrift geht nichts an Garmin', async () => {
  const cases = [
    [{ by: await newPair() }, 401, 'unterschrift'],                                         // fremdes Gerät
    [{ signed: '/v1/schritte?from=2026-03-01&to=2026-03-06' }, 401, 'unterschrift'],        // Anfrage verändert
    [{ time: Date.now() - 180000 }, 401, 'uhrzeit'], [{ time: Date.now() + 180000 }, 401, 'uhrzeit'], // alte Anfrage wiederholt
    [{ headers: { Origin: ORIGIN } }, 401, 'unterschrift'],
    [{ origin: 'https://example.org' }, 403, 'herkunft'],
    [{ method: 'POST' }, 405, 'methode'],
  ];
  for (const [opt, status, error] of cases) { const r = await ask(STEPS, opt); expect([r.status, r.json]).toEqual([status, { error }]); }
  env.APP_KEY = '';
  expect((await ask(STEPS)).json).toEqual({ error: 'einrichtung' });
  expect(calls).toEqual([]);
});

it('nur feste Abfragen mit gültigen Angaben', async () => {
  const bad = ['/', '/v1/constructor', '/v1/https://example.org', '/v1/schritte', STEPS + '&x=1', STEPS + '&from=2026-03-02', '/v1/schritte?from=2026-02-30&to=2026-03-07',
    '/v1/schritte?from=2026-03-07&to=2026-03-01', '/v1/schritte?from=2026-01-01&to=2026-03-01', '/v1/hrv-nacht?day=..%2Fx', '/v1/aktivitaet?id=1%2F..', '/v1/aktivitaet?id=0'];
  for (const p of bad) expect([p, [400, 404].includes((await ask(p)).status)]).toEqual([p, true]);
  expect(calls).toEqual([]);
});

it('Konto- und Ortsangaben werden entfernt, der Ort nur auf ausdrückliche Abfrage geliefert', async () => {
  data = () => new Response(JSON.stringify([{ activityName: 'Musterstadt Gehen', distance: 5, startLatitude: 1.5, endLongitude: 2.5, locationName: 'Musterstadt', ownerFullName: 'Erika Muster', ownerId: 7, sub: { startLat: 3, hr: 80 } }]));
  const q = '?from=2026-03-01&to=2026-03-07';
  expect((await ask('/v1/aktivitaeten' + q)).json).toEqual([{ distance: 5, sub: { hr: 80 } }]);
  const place = (await ask('/v1/aktivitaeten-ort' + q)).body;
  expect(place).toContain('Musterstadt Gehen');
  expect(place).not.toContain('Erika');
});

it('Fehler von Garmin: nur Kennung und Status, Zugang wird einmal erneuert', async () => {
  let n = 0;
  data = () => (n++ ? new Response('{"value":6}') : new Response('', { status: 401 }));
  expect((await ask(STEPS)).json).toEqual({ value: 6 });
  expect(calls.filter((c) => c.method === 'POST')).toHaveLength(2);
  data = () => new Response('geheimer Text', { status: 400 });
  expect((await ask(STEPS)).json).toEqual({ error: 'garmin', garmin: 400 });
  data = () => new Response('', { status: 302, headers: { Location: 'https://example.org' } });
  expect((await ask(STEPS)).json).toEqual({ error: 'garmin', garmin: 302 });
  data = () => new Response('', { status: 429, headers: { 'Retry-After': '30' } });
  const r = await ask(STEPS);
  expect([r.status, r.headers.get('Retry-After')]).toEqual([429, '30']);
  data = () => new Response(null, { status: 204 });
  expect((await ask(STEPS)).body).toBe('null');
  data = () => { throw new Error('geheim'); };
  expect((await ask(STEPS)).json).toEqual({ error: 'garmin-nicht-erreichbar' });
});

it('abgelehnter Garmin-Schlüssel wird gemeldet, Originaldatei kommt unverändert an', async () => {
  data = () => new Response('PK-Datei');
  const r = await ask('/v1/aktivitaet-datei?id=12');
  expect([r.body, r.headers.get('Content-Type')]).toEqual(['PK-Datei', 'application/zip']);
  env.GARMIN_KEY = 'abgelaufen';
  vi.stubGlobal('fetch', async () => new Response('', { status: 401 }));
  expect((await ask(STEPS)).json).toEqual({ error: 'garmin-schluessel', garmin: 401 });
});

it('der Server protokolliert nichts', () => {
  expect(fs.readFileSync('server/garmin-worker.js', 'utf8').replace(/^\/\/.*$/gm, '')).not.toMatch(/console\s*\./);
});
