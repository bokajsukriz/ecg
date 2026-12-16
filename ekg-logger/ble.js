// Polar H10: Heart-Rate-Service (RR) + PMD-Service (Roh-EKG, 130 Hz, µV).
// Protokoll: Polar BLE SDK, "Polar Measurement Data" (PMD).
export const PMD_SERVICE = 'fb005c80-02e7-f387-1cad-8acd2d8df0c8';
export const PMD_CP = 'fb005c81-02e7-f387-1cad-8acd2d8df0c8';
export const PMD_DATA = 'fb005c82-02e7-f387-1cad-8acd2d8df0c8';
export const ECG_FS = 130;
// Start ECG: op 0x02, Typ 0x00 (ECG), Setting 0x00 Samplerate = 130 (0x0082), Setting 0x01 Auflösung = 14 Bit
const START_ECG = new Uint8Array([0x02, 0x00, 0x00, 0x01, 0x82, 0x00, 0x01, 0x01, 0x0e, 0x00]);
const STOP_ECG = new Uint8Array([0x03, 0x00]);
const PMD_ERRORS = ['OK', 'ungültiger Op-Code', 'ungültiger Messtyp', 'nicht unterstützt', 'ungültige Länge',
  'ungültiger Parameter', 'bereits aktiv', 'ungültige Auflösung', 'ungültige Abtastrate', 'ungültiger Bereich',
  'ungültige MTU', 'ungültige Kanalzahl', 'ungültiger Zustand', 'Gerät lädt'];

/** Heart Rate Measurement (0x2A37) */
export function parseHeartRate(dv) {
  const flags = dv.getUint8(0);
  let o = 1, hr;
  if (flags & 0x01) { hr = dv.getUint16(o, true); o += 2; } else { hr = dv.getUint8(o); o += 1; }
  if (flags & 0x08) o += 2; // Energy Expended
  const rr = [];
  if (flags & 0x10) for (; o + 1 < dv.byteLength; o += 2) rr.push(dv.getUint16(o, true));
  return { flags, hr, rr, contactSupported: (flags & 0x04) ? 1 : 0, contactDetected: (flags & 0x02) ? 1 : 0 };
}

/** PMD-Datenrahmen, Messtyp ECG, Frametyp 0 (unkomprimiert, 3 Byte/Sample, µV) */
export function parseEcgFrame(dv) {
  const type = dv.getUint8(0);
  if (type !== 0x00) return null;
  const ts = dv.getBigUint64(1, true); // ns seit 2000-01-01, Zeitpunkt des LETZTEN Samples
  const frameType = dv.getUint8(9);
  if (frameType !== 0x00) throw new Error(`EKG-Frametyp 0x${frameType.toString(16)} wird nicht unterstützt`);
  const n = Math.floor((dv.byteLength - 10) / 3);
  const s = new Int32Array(n);
  for (let i = 0, o = 10; i < n; i++, o += 3) {
    let v = dv.getUint8(o) | (dv.getUint8(o + 1) << 8) | (dv.getUint8(o + 2) << 16);
    if (v & 0x800000) v -= 0x1000000;
    s[i] = v;
  }
  return { ts, samples: s };
}

const toDV = (v) => (v instanceof DataView ? v : new DataView(v.buffer ?? v));

export class PolarH10 {
  constructor(handlers) {
    this.h = handlers; this.device = null; this.wantConnected = false; this._cpWaiters = [];
    // feste Handler, damit nach Reconnect keine doppelten Listener (→ doppelte RR-Werte) entstehen
    this._hrEv = (e) => this.h.hr?.(parseHeartRate(toDV(e.target.value)), performance.now());
    this._cpEv = (e) => this._onCp(toDV(e.target.value));
    this._dataEv = (e) => {
      const arr = performance.now();
      try { const f = parseEcgFrame(toDV(e.target.value)); if (f) this.h.ecg?.(f, arr); }
      catch (err) { this.h.error?.(err); }
    };
  }
  get name() { return this.device?.name ?? '–'; }

  async connect() {
    if (!navigator.bluetooth) throw new Error('Web Bluetooth wird von diesem Browser nicht unterstützt.');
    this.device = await navigator.bluetooth.requestDevice({
      filters: [{ namePrefix: 'Polar' }],
      optionalServices: [PMD_SERVICE, 'heart_rate', 'battery_service'],
    });
    this.device.addEventListener('gattserverdisconnected', () => this._onDisconnect());
    this.wantConnected = true;
    await this._setup();
  }

  async _setup() {
    this.h.status?.('Verbinde …');
    const server = await this.device.gatt.connect();
    try {
      const bat = await (await server.getPrimaryService('battery_service')).getCharacteristic('battery_level');
      this.h.battery?.((await bat.readValue()).getUint8(0));
    } catch { /* optional */ }
    const hrc = await (await server.getPrimaryService('heart_rate')).getCharacteristic('heart_rate_measurement');
    hrc.removeEventListener('characteristicvaluechanged', this._hrEv);
    hrc.addEventListener('characteristicvaluechanged', this._hrEv);
    await hrc.startNotifications();
    const pmd = await server.getPrimaryService(PMD_SERVICE);
    this.cp = await pmd.getCharacteristic(PMD_CP);
    this.cp.removeEventListener('characteristicvaluechanged', this._cpEv);
    this.cp.addEventListener('characteristicvaluechanged', this._cpEv);
    await this.cp.startNotifications();
    const data = await pmd.getCharacteristic(PMD_DATA);
    data.removeEventListener('characteristicvaluechanged', this._dataEv);
    data.addEventListener('characteristicvaluechanged', this._dataEv);
    await data.startNotifications();
    let err = await this._cmd(START_ECG);
    if (err === 6) { await this._cmd(STOP_ECG); err = await this._cmd(START_ECG); }
    if (err !== 0) throw new Error(`EKG-Start abgelehnt: ${PMD_ERRORS[err] ?? 'Fehler ' + err}`);
    this.h.status?.('Verbunden – EKG läuft');
    this.h.connected?.();
  }

  _onCp(dv) {
    if (dv.getUint8(0) !== 0xf0) return;
    const op = dv.getUint8(1), err = dv.getUint8(3);
    const i = this._cpWaiters.findIndex((w) => w.op === op);
    if (i >= 0) { this._cpWaiters[i].resolve(err); this._cpWaiters.splice(i, 1); }
  }

  _cmd(bytes) {
    return new Promise((resolve, reject) => {
      const w = { op: bytes[0], resolve };
      this._cpWaiters.push(w);
      const t = setTimeout(() => { this._cpWaiters = this._cpWaiters.filter((x) => x !== w); reject(new Error('Keine Antwort vom Gurt')); }, 5000);
      w.resolve = (e) => { clearTimeout(t); resolve(e); };
      const write = this.cp.writeValueWithResponse ? this.cp.writeValueWithResponse(bytes) : this.cp.writeValue(bytes);
      write.catch((e) => { clearTimeout(t); reject(e); });
    });
  }

  async _onDisconnect() {
    this.h.disconnected?.();
    let attempt = 0;
    while (this.wantConnected && attempt < 20) {
      attempt++;
      this.h.status?.(`Verbindung verloren – neuer Versuch ${attempt} …`);
      await new Promise((r) => setTimeout(r, Math.min(1000 * attempt, 5000)));
      if (!this.wantConnected) return;
      try { await this._setup(); this.h.reconnected?.(); return; } catch (e) { /* weiter versuchen */ }
    }
    if (this.wantConnected) this.h.status?.('Verbindung verloren.');
  }

  async disconnect() {
    this.wantConnected = false;
    try { if (this.device?.gatt.connected) { await this._cmd(STOP_ECG).catch(() => {}); this.device.gatt.disconnect(); } } catch { /* egal */ }
    this.h.status?.('Getrennt');
  }
}

/** Simulierter Gurt: erzeugt echte PMD-/HR-Bytes und läuft durch dieselben Parser. */
export class DemoH10 {
  constructor(handlers, { dropFrameEvery = 0 } = {}) { this.h = handlers; this.dropEvery = dropFrameEvery; }
  get name() { return 'Demo (simuliert)'; }
  async connect() {
    this.fsTrue = 129.75; this.k = 0; this.frames = 0; this.t0 = performance.now();
    this.ts0 = 851000000000000000n; this.beats = [0.35]; this.seed = 12345; this.lastHr = 0;
    this.h.battery?.(87);
    this.timer = setInterval(() => this._tick(), 100);
    this.h.status?.('Demo verbunden – simuliertes EKG');
    this.h.connected?.();
  }
  _rand() { this.seed = (this.seed * 1103515245 + 12345) & 0x7fffffff; return this.seed / 0x7fffffff; }
  _ensureBeats(t) {
    while (this.beats[this.beats.length - 1] < t + 2) {
      const b = this.beats[this.beats.length - 1];
      const rr = 0.78 + 0.06 * Math.sin(2 * Math.PI * b / 10.5) + 0.012 * (this._rand() - 0.5);
      this.beats.push(b + rr);
    }
  }
  _ecg(t) {
    const g = (dt, a, w) => a * Math.exp(-(dt * dt) / (2 * w * w));
    let v = -300 + 40 * Math.sin(2 * Math.PI * t / 9);
    for (let i = this.beats.length - 1; i >= 0; i--) {
      const dt = t - this.beats[i];
      if (dt < -0.4) continue; if (dt > 0.7) break;
      v += g(dt + 0.16, 90, 0.025) + g(dt + 0.025, -120, 0.008) + g(dt, 1750, 0.011) + g(dt - 0.025, -600, 0.01) + g(dt - 0.23, 160, 0.045);
    }
    return Math.round(v + 12 * (this._rand() - 0.5));
  }
  _tick() {
    const now = (performance.now() - this.t0) / 1000;
    while ((this.k + 72) / this.fsTrue <= now) {
      const n = 73, buf = new DataView(new ArrayBuffer(10 + 3 * n));
      const tLast = (this.k + n - 1) / this.fsTrue;
      this._ensureBeats(tLast);
      buf.setUint8(0, 0); buf.setBigUint64(1, this.ts0 + BigInt(Math.round(tLast * 1e9)), true); buf.setUint8(9, 0);
      for (let i = 0; i < n; i++) {
        let v = this._ecg((this.k + i) / this.fsTrue); if (v < 0) v += 0x1000000;
        buf.setUint8(10 + 3 * i, v & 0xff); buf.setUint8(11 + 3 * i, (v >> 8) & 0xff); buf.setUint8(12 + 3 * i, (v >> 16) & 0xff);
      }
      this.k += n; this.frames++;
      if (!(this.dropEvery && this.frames % this.dropEvery === 0)) this.h.ecg?.(parseEcgFrame(buf), performance.now());
    }
    if (now - this.lastHr >= 1) {
      const rrs = [];
      for (let i = 1; i < this.beats.length; i++) if (this.beats[i] > this.lastHr && this.beats[i] <= now) rrs.push(this.beats[i] - this.beats[i - 1]);
      this.lastHr = now;
      const dv = new DataView(new ArrayBuffer(2 + 2 * rrs.length));
      dv.setUint8(0, 0x16); dv.setUint8(1, Math.round(60 / (rrs.at(-1) ?? 0.8)));
      rrs.forEach((r, i) => dv.setUint16(2 + 2 * i, Math.round(r * 1024), true));
      this.h.hr?.(parseHeartRate(dv), performance.now());
    }
  }
  async disconnect() { clearInterval(this.timer); this.h.status?.('Demo getrennt'); }
}
