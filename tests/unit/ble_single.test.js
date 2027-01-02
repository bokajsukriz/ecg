// Zwei Verbindungsobjekte am selben Gurt (z. B. Zeitüberschreitung beim Verbinden, dann zweiter Tipp) dürfen Daten nicht doppelt liefern.
import { describe, it, expect, beforeAll, vi } from 'vitest';
import { PolarH10, activePolar } from '../../docs/ble.js';

class Char extends EventTarget {
  constructor(onWrite) { super(); this.onWrite = onWrite; }
  async startNotifications() {}
  async writeValueWithResponse(bytes) { this.onWrite?.(bytes); }
  emit(bytes) { const e = new Event('characteristicvaluechanged'); Object.defineProperty(e, 'target', { value: { value: new DataView(new Uint8Array(bytes).buffer) } }); this.dispatchEvent(e); }
}
function fakeDevice() {
  const hr = new Char(), data = new Char();
  const cp = new Char((b) => setTimeout(() => cp.emit([0xf0, b[0], b[1], 0])));
  const services = {
    heart_rate: { getCharacteristic: async () => hr },
    battery_service: { getCharacteristic: async () => ({ readValue: async () => new DataView(new Uint8Array([90]).buffer) }) },
    pmd: { getCharacteristic: async (u) => (u.startsWith('fb005c81') ? cp : data) },
  };
  const device = new EventTarget();
  device.name = 'Polar H10 TEST';
  device.gatt = { connected: true, connect: async () => ({ getPrimaryService: async (s) => services[s === 'heart_rate' || s === 'battery_service' ? s : 'pmd'] }), disconnect() {} };
  return { device, hr, data, cp };
}
// EKG-Rahmen: Typ 0, Zeitstempel (8 Byte), Frametyp 0, 3 Samples
const ecgFrame = (ts) => { const b = new Uint8Array(19); new DataView(b.buffer).setBigUint64(1, BigInt(ts), true); return [...b]; };

beforeAll(() => { globalThis.navigator ??= {}; if (!navigator.bluetooth) Object.defineProperty(navigator, 'bluetooth', { value: {}, configurable: true }); });

describe('Gurt: nur eine Verbindung liefert Daten', () => {
  it('zweites Verbindungsobjekt am selben Gurt: EKG und RR je Paket nur einmal', async () => {
    const { device, hr, data } = fakeDevice();
    const got = { ecg: 0, hr: 0, connected: 0 };
    const handlers = { ecg: () => got.ecg++, hr: () => got.hr++, connected: () => got.connected++, status() {}, battery() {} };
    const d1 = new PolarH10(handlers); await d1.connect(device);
    const d2 = new PolarH10(handlers); await d2.connect(device);
    expect(activePolar()).toBe(d2);
    data.emit(ecgFrame(1000)); hr.emit([0x16, 62, 0xe8, 0x03]);
    expect(got).toMatchObject({ ecg: 1, hr: 1 });
  });
  it('aufgegebener Versuch (Zeitüberschreitung) liefert nichts, auch wenn er später fertig wird', async () => {
    const { device, data } = fakeDevice();
    let ecg = 0;
    const d = new PolarH10({ ecg: () => ecg++, status() {}, battery() {}, connected() {} });
    const p = d.connect(device);
    d.abandon();
    await p.catch(() => {});
    data.emit(ecgFrame(2000));
    expect(ecg).toBe(0);
    expect(activePolar()).toBe(null);
  });
});

describe('Gurt nach Nutzung in einer anderen App', () => {
  const handlers = { ecg() {}, hr() {}, status() {}, battery() {}, connected() {} };
  it('erkennt „verbunden, aber stumm“; beide Ströme müssen laufen', async () => {
    const { device, hr, data } = fakeDevice();
    const d = new PolarH10(handlers); await d.connect(device);
    expect(await d.delivering(0)).toBe(true);
    d._lastEcg = d._lastHr = Date.now() - 60000;
    expect(d.silentMs()).toBeGreaterThan(50000);
    expect(await d.delivering(0)).toBe(false);
    data.emit(ecgFrame(3000));
    expect(await d.delivering(0)).toBe(false); // Puls fehlt noch
    hr.emit([0x16, 62, 0xe8, 0x03]);
    expect(await d.delivering(0)).toBe(true);
    d.abandon();
  });
  it('nur der Beschleunigungssensor schweigt: nur er wird neu gestartet, höchstens einmal pro Minute, ohne Meldung', async () => {
    const { device, hr, data, cp } = fakeDevice(), sent = [], events = [];
    const d = new PolarH10({ ...handlers, stalled: () => events.push('stalled'), resumed: () => events.push('resumed') }); await d.connect(device);
    data.emit(ecgFrame(4000)); hr.emit([0x16, 62, 0xe8, 0x03]);
    const w = cp.onWrite; cp.onWrite = (b) => { sent.push([b[0], b[1]]); w(b); };
    await d._watch(); expect(sent).toEqual([]);
    d._lastAcc = Date.now() - 20000;
    await d._watch(); expect(sent).toEqual([[3, 2], [2, 2]]);
    await d._watch(); expect(sent).toHaveLength(2);
    // lehnt der Gurt ab oder antwortet nicht, bleiben Puls und EKG verbunden
    expect(events).toEqual([]); expect(await d.delivering(0)).toBe(true);
    d.abandon();
  });
  it('hängender Verbindungsversuch gibt den Gurt frei', async () => {
    const { device } = fakeDevice();
    let released = 0;
    device.gatt.connect = () => new Promise(() => {}); device.gatt.disconnect = () => released++;
    const d = new PolarH10(handlers);
    await expect(d.connect(device, 20)).rejects.toThrow('Zeitüberschreitung');
    expect(released).toBeGreaterThan(0);
    expect(activePolar()).toBe(null);
  });
});

describe('Verbindung verloren', () => {
  const base = { ecg() {}, hr() {}, battery() {}, connected() {} };
  async function lost(handlers) { // verbindet und lässt danach jeden Versuch scheitern
    const f = fakeDevice(), log = { status: [], back: 0, tries: 0 }, d = new PolarH10({ ...base, ...handlers, status: (t) => log.status.push(t), reconnected: () => log.back++ });
    await d.connect(f.device);
    const ok = f.device.gatt.connect; f.device.gatt.connect = async () => { log.tries++; throw new Error('weg'); };
    vi.useFakeTimers(); f.device.dispatchEvent(new Event('gattserverdisconnected'));
    return { d, log, heal: () => { f.device.gatt.connect = ok; } };
  }
  it('ohne Messung nach 20 Versuchen Schluss, während einer Messung ohne Ende', async () => {
    try {
      const a = await lost({}); await vi.advanceTimersByTimeAsync(300000); expect(a.log.tries).toBe(20); expect(a.log.status.at(-1)).toBe('Verbindung verloren.');
      a.heal(); a.d.retry(); await vi.advanceTimersByTimeAsync(3000); expect(a.log.back).toBe(1); a.d.abandon(); vi.useRealTimers();
      const b = await lost({ measuring: () => true }); await vi.advanceTimersByTimeAsync(600000); expect(b.log.tries).toBeGreaterThan(25);
      b.heal(); b.d.retry(); await vi.advanceTimersByTimeAsync(500); expect(b.log.back).toBe(1); b.d.abandon(); // „Neu verbinden“ wartet nicht auf den nächsten Versuch
    } finally { vi.useRealTimers(); }
  });
  it('fehlgeschlagener Befehl bekommt nicht die Antwort auf den nächsten', async () => {
    const { device, cp } = fakeDevice(), d = new PolarH10({ ...base, status() {} }); await d.connect(device);
    const write = cp.writeValueWithResponse; cp.writeValueWithResponse = async () => { throw new Error('belegt'); };
    await expect(d._cmd(new Uint8Array([2, 0]))).rejects.toThrow('belegt'); expect(d._cpWaiters).toHaveLength(0);
    cp.writeValueWithResponse = write; expect(await d._cmd(new Uint8Array([2, 0]))).toBe(0); d.abandon();
  });
});
