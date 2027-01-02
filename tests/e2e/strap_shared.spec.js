// Gurt zwischendurch in einer anderen App benutzt (z. B. Elite HRV): Der nächste Start muss ohne App-Neustart klappen.
import { test, expect } from '@playwright/test';

/** Nachgebauter Gurt: streamt nur, solange die Benachrichtigungen seit dem letzten Verbinden eingeschaltet wurden */
function fakeStrap() {
  const F = window.__strap = { hr: false, ecg: false, connected: false, connects: 0, chooser: 0, chooserFails: false, reachable: true };
  class Char extends EventTarget {
    constructor(key) { super(); this.key = key; }
    // wie Chrome: Ist die Benachrichtigung aus seiner Sicht noch an, schreibt startNotifications() nichts
    async startNotifications() { if (this.key && !this.on && !F.stuck) F[this.key] = true; this.on = true; }
    async stopNotifications() { this.on = false; }
    async readValue() { return new DataView(new Uint8Array([90]).buffer); }
    async writeValueWithResponse(b) { setTimeout(() => cp.emit(new Uint8Array([0xf0, b[0], b[1], 0]))); }
    emit(u8) { this.value = new DataView(u8.buffer); this.dispatchEvent(new Event('characteristicvaluechanged')); }
  }
  const hr = new Char('hr'), data = new Char('ecg'), cp = new Char(), bat = new Char();
  const device = new EventTarget(); device.name = 'Polar H10 TEST';
  F.drop = () => { F.connected = F.hr = F.ecg = F.stuck = false; for (const c of [hr, data, cp]) c.on = false; device.dispatchEvent(new Event('gattserverdisconnected')); };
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
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="ruhe"]');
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
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="ruhe"]');
  await expect(page.locator('#status')).toContainText('Gurt nicht erreichbar');
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="ruhe"]');
  await expect(page.locator('#ble-help')).toContainText('Kein Gurt ausgewählt');
  await strap(page, () => { window.__strap.reachable = true; });
  await measureOnce(page);
  await expect(page.locator('#ble-help')).toBeHidden();
});

const beats = (page) => page.evaluate(() => window.__ekg.rec?.meta.rrCount ?? 0);
test('Laufende Messung: nur der Puls verstummt (Elite HRV beendet), App schaltet ihn wieder ein, EKG bleibt lückenlos', async ({ page }) => {
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="ruhe"]');
  await expect.poll(() => beats(page), { timeout: 15000 }).toBeGreaterThan(1);
  await strap(page, () => { window.__strap.hr = false; });
  await expect(page.locator('#alert')).toContainText('Kein Puls vom Gurt', { timeout: 9000 });
  const n = await beats(page);
  await expect.poll(() => beats(page), { timeout: 10000 }).toBeGreaterThan(n + 1);
  await expect(page.locator('#alert')).toBeHidden();
  const m = await page.evaluate(() => { const { disconnects, gaps, warnings } = window.__ekg.rec.meta; return { disconnects, gaps, warnings, connects: window.__strap.connects }; });
  expect(m).toMatchObject({ disconnects: 0, gaps: 0, connects: 1 });
  expect(m.warnings.join()).toContain('Kein Puls vom Gurt bei RR-Index');
});

test('Live: verstummter Gurt wird nicht als verbunden gezeigt; hilft der Neustart nicht, verbindet die App neu', async ({ page }) => {
  await page.evaluate(() => { location.hash = 'live'; });
  await expect(page.locator('#lv-strap')).toHaveClass(/on/);
  await strap(page, () => { window.__strap.stuck = true; window.__strap.mute(); });
  await expect(page.locator('#lv-msg')).toHaveText('Keine Daten vom Gurt', { timeout: 9000 });
  await expect(page.locator('#lv-connect-box')).toBeVisible();
  await expect(page.locator('#lv-main')).toHaveClass(/stale/);
  await expect(page.locator('#lv-connect-box')).toBeHidden({ timeout: 15000 });
  await expect(page.locator('#lv-main')).not.toHaveClass(/stale/);
  await expect(page.locator('#lv-status')).toHaveText('Verbunden');
  expect(await strap(page, () => window.__strap.connects)).toBe(2);
});

test('Seite beim Verbinden verlassen: Die Messung startet nicht mehr', async ({ page }) => {
  await strap(page, () => { const F = window.__strap; F.drop(); const d = navigator.bluetooth.requestDevice; navigator.bluetooth.requestDevice = async () => { await new Promise((r) => setTimeout(r, 1500)); return d(); }; F.reachable = true; window.__langsam = true; });
  await page.evaluate(() => { const g = window.__ekg.dev.device.gatt, c = g.connect; g.connect = async () => { await new Promise((r) => setTimeout(r, 1500)); return c.call(g); }; });
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="ruhe"]'); await page.click('nav [data-go="diary"]');
  await expect(page.locator('#toast')).toContainText('Nicht gestartet', { timeout: 12000 }); expect(await page.evaluate(() => window.__ekg.rec)).toBeNull(); await expect(page.locator('[data-view="diary"]')).toBeVisible();
});

test('Gurt während der Messung weg: „Neu verbinden“ holt ihn sofort zurück', async ({ page }) => {
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="ruhe"]'); await expect.poll(() => beats(page), { timeout: 15000 }).toBeGreaterThan(1);
  await expect(page.locator('#ms-reconnect')).toBeHidden(); await strap(page, () => { window.__strap.reachable = false; window.__strap.drop(); });
  await expect(page.locator('#ms-reconnect')).toBeVisible(); await page.screenshot({ path: 'test-results/neu-verbinden.png' }); await page.waitForTimeout(3500); await strap(page, () => { window.__strap.reachable = true; });
  await page.click('#ms-reconnect'); await expect(page.locator('#ms-reconnect')).toBeHidden({ timeout: 2500 }); await expect(page.locator('#alert')).toBeHidden();
});
