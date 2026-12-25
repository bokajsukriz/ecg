// Gurt zwischendurch in einer anderen App benutzt (z. B. Elite HRV): Der nächste Start muss ohne App-Neustart klappen.
import { test, expect } from '@playwright/test';

/** Nachgebauter Gurt: streamt nur, solange die Benachrichtigungen seit dem letzten Verbinden eingeschaltet wurden */
function fakeStrap() {
  const F = window.__strap = { hr: false, ecg: false, connected: false, connects: 0, chooser: 0, chooserFails: false, reachable: true };
  class Char extends EventTarget {
    constructor(key) { super(); this.key = key; }
    async startNotifications() { if (this.key) F[this.key] = true; }
    async readValue() { return new DataView(new Uint8Array([90]).buffer); }
    async writeValueWithResponse(b) { setTimeout(() => cp.emit(new Uint8Array([0xf0, b[0], b[1], 0]))); }
    emit(u8) { this.value = new DataView(u8.buffer); this.dispatchEvent(new Event('characteristicvaluechanged')); }
  }
  const hr = new Char('hr'), data = new Char('ecg'), cp = new Char(), bat = new Char();
  const device = new EventTarget(); device.name = 'Polar H10 TEST';
  F.drop = () => { F.connected = F.hr = F.ecg = false; device.dispatchEvent(new Event('gattserverdisconnected')); };
  F.mute = () => { F.hr = F.ecg = false; };
  const server = { getPrimaryService: async (s) => ({ getCharacteristic: async (c) => (s === 'battery_service' ? bat : s === 'heart_rate' ? hr : c.startsWith('fb005c81') ? cp : data) }) };
  device.gatt = {
    get connected() { return F.connected; },
    async connect() { F.connects++; if (!F.reachable) throw new Error('GATT 133'); F.connected = true; return server; },
    disconnect() { if (F.connected) F.drop(); },
  };
  Object.defineProperty(navigator, 'bluetooth', { value: {
    async requestDevice() { F.chooser++; if (F.chooserFails) throw new DOMException('abgebrochen', 'NotFoundError'); return device; },
  } });
  let ts = 0n;
  setInterval(() => {
    if (!F.ecg) return;
    const b = new Uint8Array(10 + 3 * 65); new DataView(b.buffer).setBigUint64(1, ts += 500000000n, true); data.emit(b);
  }, 500);
  setInterval(() => { if (F.hr) hr.emit(new Uint8Array([0x16, 60, 0, 4])); }, 1000);
}
const strap = (page, fn) => page.evaluate(fn);
const samples = (page) => page.evaluate(() => window.__ekg.rec?.meta.samples ?? 0);
async function measureOnce(page) {
  await page.click('#start');
  await expect.poll(() => samples(page), { timeout: 15000 }).toBeGreaterThan(100);
  await page.evaluate(() => window.__ekg.stopRecording('stopped'));
  await page.evaluate(() => { location.hash = ''; });
  await expect(page.locator('[data-view="home"]')).toBeVisible();
}
test.describe.configure({ timeout: 45000 });
test.beforeEach(async ({ page }) => {
  await page.addInitScript(fakeStrap);
  await page.goto('./');
  await page.click('#welcome-empty');
  await page.click('[data-mode="ruhe"]');
  await measureOnce(page);
});

test('Datenströme still abgeschaltet: Start verbindet neu und misst', async ({ page }) => {
  await strap(page, () => window.__strap.mute());
  await page.waitForTimeout(2100);
  await measureOnce(page);
  expect(await strap(page, () => [window.__strap.connects, window.__strap.chooser])).toEqual([2, 1]);
});

test('Gurt erst weg, Auswahldialog leer, dann wieder da: Start klappt ohne Neustart', async ({ page }) => {
  await strap(page, () => { const F = window.__strap; F.reachable = false; F.chooserFails = true; F.drop(); });
  await page.click('#start');
  await expect(page.locator('#status')).toContainText('Gurt nicht erreichbar');
  await page.click('#start');
  await expect(page.locator('#ble-help')).toContainText('Kein Gurt ausgewählt');
  await strap(page, () => { window.__strap.reachable = true; });
  await measureOnce(page);
  await expect(page.locator('#ble-help')).toBeHidden();
});
