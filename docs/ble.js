// Polar H10: Heart-Rate-Service (RR) + PMD-Service (Roh-EKG, 130 Hz, µV).
// Protokoll: Polar BLE SDK, "Polar Measurement Data" (PMD).
export const PMD_SERVICE = 'fb005c80-02e7-f387-1cad-8acd2d8df0c8';
export const PMD_CP = 'fb005c81-02e7-f387-1cad-8acd2d8df0c8';
export const PMD_DATA = 'fb005c82-02e7-f387-1cad-8acd2d8df0c8';
export const ECG_FS = 130;
// Start ECG: op 0x02, Typ 0x00 (ECG), Setting 0x00 Samplerate = 130 (0x0082), Setting 0x01 Auflösung = 14 Bit
const START_ECG = new Uint8Array([0x02, 0x00, 0x00, 0x01, 0x82, 0x00, 0x01, 0x01, 0x0e, 0x00]);
const STOP_ECG = new Uint8Array([0x03, 0x00]);
// Start ACC (Beschleunigung): Typ 0x02, 25 Hz, 16 Bit, ±2 g. Für das Aufstehen im Stehtest und Bewegung in „Live“; schlägt der Start fehl, läuft alles ohne.
const START_ACC = new Uint8Array([0x02, 0x02, 0x00, 0x01, 0x19, 0x00, 0x01, 0x01, 0x10, 0x00, 0x02, 0x01, 0x02, 0x00]);
const STOP_ACC = new Uint8Array([0x03, 0x02]);
export const ACC_FS = 25;
/** PMD-Datenrahmen, Messtyp ACC, Frametyp 1 (x, y, z je 16 Bit, mG) → { ts, samples: [[x, y, z], …] } */
export function parseAccFrame(dv) {
  if (dv.getUint8(0) !== 0x02 || dv.getUint8(9) !== 0x01) return null;
  const n = Math.floor((dv.byteLength - 10) / 6), out = [];
  for (let i = 0, o = 10; i < n; i++, o += 6) out.push([dv.getInt16(o, true), dv.getInt16(o + 2, true), dv.getInt16(o + 4, true)]);
  return { ts: dv.getBigUint64(1, true), samples: out };
}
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

/**
 * Nur EINE Gurt-Verbindung darf Daten liefern. Lief eine frühere Verbindung noch (z. B. nach der 8-s-Zeitüberschreitung beim
 * Verbinden kam sie doch zustande, oder ein zweiter Tipp legte eine neue an), hingen zwei Listener an denselben
 * Merkmalen des Gurts: jedes EKG-Paket und jeder RR-Wert kam doppelt (EKG-Anzeige mit Schlägen paarweise, RMSSD zu niedrig).
 */
let ACTIVE = null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const withTimeout = (p, ms) => {
  let t;
  return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error('Zeitüberschreitung')), ms); })]).finally(() => clearTimeout(t));
};
/** Ab so langer Stille (ms) gilt der Gurt als stumm; das EKG kommt etwa alle 0,6 s, der Puls jede Sekunde */
export const STALL_MS = 5000;
export const activePolar = () => ACTIVE;
export class PolarH10 {
  constructor(handlers) {
    this.h = handlers; this.device = null; this.wantConnected = false; this._cpWaiters = [];
    this._ready = false; this._lastEcg = this._lastHr = 0; // Date.now() des letzten Pakets
    this._stall = null; this._fails = 0; this._got = { hr: false, ecg: false };
    this._discEv = () => this._onDisconnect();
    // feste Handler, damit nach Reconnect keine doppelten Listener (→ doppelte RR-Werte) entstehen
    this._hrEv = (e) => { if (ACTIVE !== this) return; this._lastHr = Date.now(); this._got.hr = true; this.h.hr?.(parseHeartRate(toDV(e.target.value)), performance.now()); };
    this._cpEv = (e) => this._onCp(toDV(e.target.value));
    this._dataEv = (e) => {
      if (ACTIVE !== this) return;
      const arr = performance.now();
      const dv = toDV(e.target.value);
      try {
        if (dv.getUint8(0) === 0x02) { const a = parseAccFrame(dv); if (a) { this._lastAcc = Date.now(); this.h.acc?.(a, arr); } return; }
        const f = parseEcgFrame(dv); if (f) { this._lastEcg = Date.now(); this._got.ecg = true; this.h.ecg?.(f, arr); }
      } catch (err) { this.h.error?.(err); }
    };
  }
  get name() { return this.device?.name ?? '–'; }

  /** timeoutMs zählt erst ab der Auswahl des Gurts. Bei jedem Fehler ist die Verbindung danach freigegeben. */
  async connect(device = null, timeoutMs = 20000) {
    if (!navigator.bluetooth) throw new Error('Web Bluetooth wird von diesem Browser nicht unterstützt.');
    this.device = device ?? await navigator.bluetooth.requestDevice({
      filters: [{ namePrefix: 'Polar' }],
      optionalServices: [PMD_SERVICE, 'heart_rate', 'battery_service'],
    });
    this.device.addEventListener('gattserverdisconnected', this._discEv);
    this.wantConnected = true;
    const old = ACTIVE;
    ACTIVE = this;
    try {
      if (old && old !== this) { old.abandon(); await sleep(300); } // Android braucht zwischen Trennen und Verbinden einen Moment
      await withTimeout(this._setup(), timeoutMs);
    } catch (e) { this.abandon(); throw e; }
  }
  /**
   * Verbindung aufgeben: liefert keine Daten mehr, verbindet nicht neu und gibt den Gurt frei. Ohne das Trennen bliebe er
   * belegt, wäre im Auswahldialog unsichtbar und erst nach einem Neustart der App wieder erreichbar.
   */
  abandon() {
    this.wantConnected = false; this._ready = false; this._stopWatch();
    if (ACTIVE === this) ACTIVE = null;
    this.device?.removeEventListener('gattserverdisconnected', this._discEv);
    this._release();
    for (const [c, ev] of [[this._hrc, this._hrEv], [this.cp, this._cpEv], [this._data, this._dataEv]]) try { c?.removeEventListener('characteristicvaluechanged', ev); } catch { /* egal */ }
  }

  /** GATT trennen, außer eine neuere Verbindung nutzt denselben Gurt schon */
  _release() { if (!ACTIVE?._linked || ACTIVE.device !== this.device) try { this.device?.gatt.disconnect(); } catch { /* egal */ } }

  /** Millisekunden seit dem letzten Paket (EKG oder Puls, je nachdem, was länger fehlt); Infinity ohne fertige Verbindung */
  silentMs() { return this._ready ? Date.now() - Math.min(this._lastEcg, this._lastHr) : Infinity; }
  /**
   * Kommen wirklich EKG und Puls an? „Verbunden“ allein genügt nicht: Eine andere App am selben Handy teilt sich die
   * Bluetooth-Verbindung und kann beim Beenden die Datenströme abschalten, ohne dass hier ein Abbruch gemeldet wird.
   */
  async delivering(waitMs = 2500) {
    const end = Date.now() + waitMs;
    for (;;) {
      if (!this._ready || this.device?.gatt.connected === false) return false;
      if (this.silentMs() < 2000) return true;
      if (Date.now() >= end) return false;
      await sleep(100);
    }
  }

  _stopWatch() { clearInterval(this._watchTimer); this._watchTimer = null; this._stall = null; }
  /**
   * Läuft jede Sekunde, solange der Gurt verbunden ist: Verstummt er, ohne dass ein Abbruch gemeldet wird (z. B. weil Elite HRV
   * seine Messung beendet: dann steht oft nur der Puls, das EKG läuft weiter), meldet sie das (stalled) und holt die Daten zurück: erst die Datenströme neu starten, dann neu
   * verbinden. Hilft auch das nicht, werden die Abstände länger (bis 2 min). resumed: Daten kommen auf derselben Verbindung wieder.
   */
  async _watch() {
    if (!this._ready || ACTIVE !== this || this._watching) return;
    const silent = this.silentMs();
    if (silent < 2000 && this._got.hr && this._got.ecg) {
      this._fails = 0;
      if (this._stall) { this._stall = null; this.h.status?.('Verbunden'); this.h.resumed?.(); }
      return this._watchAcc();
    }
    if (silent < STALL_MS) return;
    this._watching = true;
    try {
      await sleep(1000); // nach einer Pause der Seite (Hintergrund) stehen Pakete noch in der Warteschlange
      const mine = () => this._ready && ACTIVE === this;
      if (!mine() || this.silentMs() < STALL_MS) return;
      const now = Date.now(), hr = now - this._lastHr >= STALL_MS, ecg = now - this._lastEcg >= STALL_MS;
      if (!this._stall || (hr && !this._stall.hr) || (ecg && !this._stall.ecg)) {
        this._stall = { hr: hr || !!this._stall?.hr, ecg: ecg || !!this._stall?.ecg };
        this.h.status?.(hr && ecg ? 'Keine Daten vom Gurt' : hr ? 'Kein Puls vom Gurt' : 'Kein EKG vom Gurt'); this.h.stalled?.(this._stall);
      }
      if (this.silentMs() < Math.min(STALL_MS * 2 ** this._fails, 120000)) return;
      if (this.device.gatt.connected !== false) {
        try { await withTimeout(this._restartStreams(hr, ecg), 8000); } catch { /* dann neu verbinden */ }
        if (await this.delivering(3000)) return; // der nächste Durchlauf meldet resumed
      }
      if (!mine()) return;
      this._fails++;
      try { this.device.gatt.disconnect(); } catch { /* egal */ }
      this._onDisconnect(); // falls der Browser das Trennen nicht meldet; sonst ohne Wirkung
    } finally { this._watching = false; }
  }
  /**
   * Puls und EKG laufen, aber der Beschleunigungssensor schweigt (z. B. von einer anderen App abgeschaltet): nur ihn neu starten, höchstens dreimal
   * je Verbindung im Abstand von mindestens 1 min. Er ist Beiwerk: Ein Fehlschlag wird weder gemeldet noch rührt er die anderen Datenströme an.
   */
  async _watchAcc() {
    const now = Date.now();
    if (!this.hasAcc || this._accTries >= 3 || now - this._lastAcc < 2 * STALL_MS || now - this._accTryAt < 60000) return;
    this._accTries++; this._accTryAt = now; this._watching = true;
    try { await withTimeout(this._cmd(STOP_ACC).then(() => this._cmd(START_ACC)), 4000); } catch { /* ohne Bewegung weiter */ } finally { this._watching = false; }
  }
  /** Verstummte Datenströme auf der bestehenden Verbindung neu einschalten. startNotifications() allein schreibt nichts, wenn der Browser sie noch für aktiv hält. */
  async _restartStreams(hr, ecg) {
    const again = async (c) => { await c.stopNotifications?.().catch(() => {}); await c.startNotifications(); };
    if (hr) await again(this._hrc);
    if (!ecg) return;
    await again(this.cp); await again(this._data);
    await this._cmd(STOP_ECG).catch(() => {});
    const err = await this._cmd(START_ECG);
    if (err !== 0 && err !== 6) throw new Error(`EKG-Start abgelehnt: ${PMD_ERRORS[err] ?? 'Fehler ' + err}`);
    if (this.hasAcc) { await this._cmd(STOP_ACC).catch(() => {}); await this._cmd(START_ACC).catch(() => {}); }
  }

  /** Bereits erlaubter Gurt (ohne Auswahldialog), falls der Browser getDevices() kann. */
  static async remembered() {
    try {
      const list = (await navigator.bluetooth?.getDevices?.()) ?? [];
      return list.find((d) => (d.name || '').startsWith('Polar')) ?? null;
    } catch { return null; }
  }

  async _setup() {
    this._ready = this._linked = false;
    this.h.status?.('Verbinde …');
    const server = await this.device.gatt.connect();
    if (ACTIVE !== this) { this._release(); throw new Error('Verbindungsversuch aufgegeben'); }
    this._linked = true;
    try {
      const bat = await (await server.getPrimaryService('battery_service')).getCharacteristic('battery_level');
      const pct = (await bat.readValue()).getUint8(0);
      if (pct <= 100) this.h.battery?.(pct); // direkt nach dem Verbinden meldet der H10 manchmal 255 (unbekannt)
    } catch { /* optional */ }
    const hrc = this._hrc = await (await server.getPrimaryService('heart_rate')).getCharacteristic('heart_rate_measurement');
    hrc.removeEventListener('characteristicvaluechanged', this._hrEv);
    hrc.addEventListener('characteristicvaluechanged', this._hrEv);
    await hrc.startNotifications();
    const pmd = await server.getPrimaryService(PMD_SERVICE);
    this.cp = await pmd.getCharacteristic(PMD_CP);
    this.cp.removeEventListener('characteristicvaluechanged', this._cpEv);
    this.cp.addEventListener('characteristicvaluechanged', this._cpEv);
    await this.cp.startNotifications();
    const data = this._data = await pmd.getCharacteristic(PMD_DATA);
    data.removeEventListener('characteristicvaluechanged', this._dataEv);
    data.addEventListener('characteristicvaluechanged', this._dataEv);
    await data.startNotifications();
    if (ACTIVE !== this) throw new Error('Verbindungsversuch aufgegeben');
    let err = await this._cmd(START_ECG);
    if (err === 6) { await this._cmd(STOP_ECG); err = await this._cmd(START_ECG); }
    if (err !== 0) throw new Error(`EKG-Start abgelehnt: ${PMD_ERRORS[err] ?? 'Fehler ' + err}`);
    // Beschleunigung ist Beiwerk (Aufstehen und Bewegung erkennen): jeder Fehler hier lässt nur diese Funktion entfallen
    this.hasAcc = false;
    try {
      let a = await this._cmd(START_ACC);
      if (a === 6) { await this._cmd(STOP_ACC); a = await this._cmd(START_ACC); }
      this.hasAcc = a === 0;
    } catch { this.hasAcc = false; }
    if (ACTIVE !== this) return; // inzwischen aufgegeben: keine Meldung „verbunden“
    if (this.device.gatt.connected === false) throw new Error('Verbindung beim Aufbau verloren');
    this._lastEcg = this._lastHr = this._lastAcc = Date.now(); this._accTries = 0; this._accTryAt = 0; this._got = { hr: false, ecg: false }; this._stall = null; this._ready = true;
    this._watchTimer ??= setInterval(() => this._watch(), 1000);
    this.h.status?.('Verbunden');
    this.h.connected?.();
  }

  _onCp(dv) {
    if (dv.getUint8(0) !== 0xf0) return;
    const op = dv.getUint8(1), type = dv.getUint8(2), err = dv.getUint8(3);
    const i = this._cpWaiters.findIndex((w) => w.op === op && w.type === type); // eine späte Antwort zum anderen Datenstrom zählt nicht
    if (i >= 0) { this._cpWaiters[i].resolve(err); this._cpWaiters.splice(i, 1); }
  }

  _cmd(bytes) {
    return new Promise((resolve, reject) => {
      const w = { op: bytes[0], type: bytes[1], resolve };
      this._cpWaiters.push(w);
      const t = setTimeout(() => { this._cpWaiters = this._cpWaiters.filter((x) => x !== w); reject(new Error('Keine Antwort vom Gurt')); }, 5000);
      w.resolve = (e) => { clearTimeout(t); resolve(e); };
      const write = this.cp.writeValueWithResponse ? this.cp.writeValueWithResponse(bytes) : this.cp.writeValue(bytes);
      write.catch((e) => { clearTimeout(t); this._cpWaiters = this._cpWaiters.filter((x) => x !== w); reject(e); }); // sonst bekäme dieser Auftrag die Antwort auf den nächsten
    });
  }

  async _onDisconnect() {
    if (ACTIVE !== this || !this._ready) return; // während des Aufbaus meldet _setup() den Fehler selbst
    this._ready = false;
    this.h.disconnected?.();
    await this._reconnect();
  }
  /** Neu verbinden: 20 Versuche, während einer Messung (h.measuring) ohne Ende, dann alle 30 s */
  async _reconnect() {
    if (this._retrying) return;
    this._retrying = true;
    try {
      let attempt = 0;
      while (this.wantConnected && (attempt < 20 || this.h.measuring?.())) {
        attempt++;
        this.h.status?.(`Verbindung verloren – neuer Versuch ${attempt} …`);
        await new Promise((r) => { const t = setTimeout(r, attempt > 20 ? 30000 : Math.min(1000 * attempt, 5000)); this._now = () => { clearTimeout(t); r(); }; });
        this._now = null;
        if (!this.wantConnected || ACTIVE !== this) return;
        try { await withTimeout(this._setup(), 35000); this.h.reconnected?.(); return; } catch (e) { if (ACTIVE === this) try { this.device.gatt.disconnect(); } catch { /* weiter versuchen */ } }
      }
      if (this.wantConnected) this.h.status?.('Verbindung verloren.');
    } finally { this._retrying = false; }
  }
  /** Sofort neu verbinden statt auf den nächsten Versuch zu warten (Knopf „Neu verbinden“, App wieder im Vordergrund) */
  retry() {
    if (!this.wantConnected || ACTIVE !== this) return;
    if (!this._ready) { if (this._retrying) this._now?.(); else this._reconnect(); return; }
    if (this.silentMs() < STALL_MS) return;
    try { this.device.gatt.disconnect(); } catch { /* egal */ }
    this._onDisconnect().catch(() => {}); // falls der Browser das Trennen nicht meldet
    this._now?.();
  }

  async disconnect() {
    this.wantConnected = false; this._ready = false; this._stopWatch();
    if (ACTIVE === this) ACTIVE = null;
    this.device?.removeEventListener('gattserverdisconnected', this._discEv);
    try { if (this.device?.gatt.connected) { await this._cmd(STOP_ACC).catch(() => {}); await this._cmd(STOP_ECG).catch(() => {}); this.device.gatt.disconnect(); } } catch { /* egal */ }
    this.h.status?.('Gurt verbinden');
  }
}

/**
 * Simulierter Gurt: erzeugt echte PMD-/HR-Bytes und läuft durch dieselben Parser.
 * Szenarien (alle optional, für Tests ohne Gurt):
 *   pac, pvc       Vorhof- bzw. Kammer-Extraschläge (etwa alle 45 s bzw. 70 s)
 *   slowBreath     Atmung 6/min statt 12/min
 *   contactLoss    Sekunde, ab der für 8 s kein Hautkontakt gemeldet wird
 *   disconnectAt   Sekunde, zu der die Verbindung für 4 s abreißt (mit automatischem Reconnect)
 *   moveAt         Sekunde, ab der 20 s lang Bewegung gemeldet wird (Beschleunigungssensor)
 *   speed          Zeitraffer (nur Demo), z. B. 20 = zwanzigfach
 * Beim Stehtest ruft die App notify('stand') auf: Puls steigt in 20 s um 22/min, Atemschwankung sinkt.
 */
export class DemoH10 {
  constructor(handlers, opts = {}) {
    this.h = handlers; this.dropEvery = opts.dropFrameEvery || 0; this.opts = opts; this.speed = opts.speed || 1;
  }
  get name() { return 'Demo (simuliert)'; }
  get isDemo() { return true; }
  /** Der Demogurt meldet nur dann Bewegung, wenn ?standAfter=<Sekunden> gesetzt ist; sonst gilt für den Stehtest die Zeitsteuerung */
  get hasAcc() { return this.opts.standAfter != null; }
  // eigene Uhr nach Date.now(), damit ein stehendes performance.now() (Tiefschlaf) im Test nachgestellt werden kann
  now() { return (Date.now() - this.t0) * this.speed / 1000; }
  async connect() {
    this.fsTrue = 129.75; this.k = 0; this.frames = 0; this.t0 = Date.now();
    this.ts0 = 851000000000000000n; this.beats = [{ t: 0.35, kind: 'n', amp: 1 }]; this.seed = 12345; this.lastHr = 0;
    this.hr0 = 62; this.standAt = null; this.nextPac = 45; this.nextPvc = 70; this.down = false;
    this.h.battery?.(87);
    this.timer = setInterval(() => this._tick(), 100);
    this.h.status?.('Demo verbunden');
    this.h.connected?.();
  }
  notify(ev) {
    if (ev === 'stand') this.standAt = this.now();
    if (ev && ev.type === 'pacer') { this.pacerAt = this.now(); this.pacerHz = 1 / ev.cycle_s; }
    if (ev === 'walk-start') { this.walkAt = this.now(); this.walkEndAt = null; this.ar = 0; }
    if (ev === 'walk-stop' && this.walkAt != null) { this.walkEndAt = this.now(); this.walkEndHr = this._walkHr(this.walkEndAt); }
  }
  /** Spaziergang wie tools/make_synthetic.py: 2 min anlaufen, locker bis 6 min, dann zügig; nach dem Stehenbleiben Erholung */
  _walkHr(t) {
    const tw = t - this.walkAt;
    if (tw < 120) return 72 + 18 * tw / 120;
    if (tw < 360) return 90;
    return 90 + 14 * Math.min(1, (tw - 360) / 40);
  }
  _walkParams(t) {
    if (this.walkEndAt != null && t >= this.walkEndAt) {
      const x = t - this.walkEndAt;
      return { hr: 80 + (this.walkEndHr - 80) * Math.exp(-x / 45), rsa: 0.003 + 0.012 * Math.min(1, x / 120), phi: 0.9, sigma: 0.010, breath: 16 };
    }
    const tw = t - this.walkAt, x = tw < 360 ? 0 : Math.min(1, (tw - 360) / 40);
    return { hr: this._walkHr(t), rsa: 0.004 - 0.001 * x, phi: 0.95 - 0.95 * x, sigma: 0.012 - 0.004 * x, breath: 18 + 6 * x };
  }
  _gauss() { let v = 0; for (let i = 0; i < 6; i++) v += this._rand(); return (v - 3) / Math.sqrt(0.5); }
  _rand() { this.seed = (this.seed * 1103515245 + 12345) & 0x7fffffff; return this.seed / 0x7fffffff; }
  _breathHz() { return (this.opts.slowBreath ? 6 : 12) / 60; }
  /** Atemphase stetig: ab dem Taktstart atmet der Demogurt im Takt, mit größerer Atemschwankung */
  _breathPhase(t) {
    const f0 = this._breathHz();
    if (this.pacerAt == null || t < this.pacerAt) return 2 * Math.PI * f0 * t;
    return 2 * Math.PI * (f0 * this.pacerAt + this.pacerHz * (t - this.pacerAt));
  }
  _params(t) {
    let hr = this.hr0, rsa = 0.045;
    if (this.pacerAt != null && t >= this.pacerAt) rsa += 0.05 * Math.min(1, (t - this.pacerAt) / 20);
    if (this.standAt != null) { const w = Math.min(1, (t - this.standAt) / 20); hr += 22 * w; rsa -= 0.03 * w; }
    return { base: 60 / hr, rsa };
  }
  _ensureBeats(t) {
    while (this.beats[this.beats.length - 1].t < t + 2) {
      const b = this.beats[this.beats.length - 1].t;
      if (this.walkAt != null && b >= this.walkAt) {
        const p = this._walkParams(b);
        this.ar = p.phi * this.ar + Math.sqrt(1 - p.phi * p.phi) * p.sigma * this._gauss();
        const rr = 60 / p.hr + p.rsa * Math.sin(2 * Math.PI * p.breath / 60 * b) + this.ar;
        this.beats.push({ t: b + rr, kind: 'n', amp: 1 + 0.1 * Math.sin(2 * Math.PI * p.breath / 60 * b) });
        continue;
      }
      const { base, rsa } = this._params(b);
      const br = this._breathPhase(b);
      const amp = 1 + 0.15 * Math.sin(br);
      // Muster für die EKG-Aufnahme: ab 30 s jeder zweite Schlag früh, bei 60 s Serie, bei 90 s Pause; irreg: ungeordnete Folge
      if (this.opts.bigem && b >= 30 && b < 45) { this.beats.push({ t: b + base * 0.65, kind: 'pvc', amp }, { t: b + base * 1.95, kind: 'n', amp }); continue; }
      if (this.opts.run && !this.ran && b >= 60) { this.ran = true; for (let k = 1; k <= 5; k++) this.beats.push({ t: b + base * 0.55 * k, kind: 'pvc', amp }); this.beats.push({ t: b + base * 4.2, kind: 'n', amp }); continue; }
      if (this.opts.pause && !this.paused && b >= 90) { this.paused = true; this.beats.push({ t: b + 3.4, kind: 'n', amp }); continue; }
      if (this.opts.irreg) { this.beats.push({ t: b + base * (0.55 + 0.9 * this._rand()), kind: 'n', amp }); continue; }
      if (this.opts.pac && b >= this.nextPac) {
        this.nextPac += 45;
        this.beats.push({ t: b + base * 0.72, kind: 'pac', amp }, { t: b + base * 0.72 + base * 1.2, kind: 'n', amp });
        continue;
      }
      if (this.opts.pvc && b >= this.nextPvc) {
        this.nextPvc += 70;
        this.beats.push({ t: b + base * 0.70, kind: 'pvc', amp }, { t: b + base * 0.70 + base * 1.3, kind: 'n', amp });
        continue;
      }
      const rr = base + rsa * Math.sin(br) + 0.015 * Math.sin(2 * Math.PI * 0.1 * b) + 0.008 * (this._rand() - 0.5);
      this.beats.push({ t: b + rr, kind: 'n', amp });
    }
    // alte Schläge verwerfen
    if (this.beats.length > 400) this.beats.splice(0, this.beats.length - 200);
  }
  _contact(t) { const c = this.opts.contactLoss; return !(c != null && t >= c && t < c + 8); }
  _ecg(t) {
    const g = (dt, a, w) => a * Math.exp(-(dt * dt) / (2 * w * w));
    let v = -300 + 40 * Math.sin(2 * Math.PI * t / 9);
    if (!this._contact(t)) return Math.round(v + 400 * (this._rand() - 0.5));
    for (let i = this.beats.length - 1; i >= 0; i--) {
      const { t: tb, kind, amp } = this.beats[i], dt = t - tb;
      if (dt < -0.4) continue; if (dt > 0.7) break;
      if (kind === 'pvc') v += g(dt, -900 * amp, 0.03) + g(dt - 0.05, 400, 0.025) + g(dt - 0.3, 350, 0.06); // wie tools/make_synthetic.py
      else v += g(dt + 0.16, kind === 'pac' ? 50 : 90, 0.025) + g(dt + 0.025, -120, 0.008) + g(dt, 1750 * amp, 0.011) + g(dt - 0.025, -600 * amp, 0.01) + g(dt - 0.23, 160, 0.045);
    }
    return Math.round(v + 12 * (this._rand() - 0.5));
  }
  _tick() {
    const now = this.now();
    // Tiefschlaf nachstellen: ab Sekunde 60 werden 40 s lang keine Daten geliefert, danach alles auf einmal
    if (this.opts.stall) {
      const st = now >= 60 && now < 100;
      globalThis.__demoStalled = st;
      if (st) return;
    }
    const da = this.opts.disconnectAt;
    if (da != null && !this.downDone && now >= da) {
      // Verbindungsabbruch wie beim echten Gurt: disconnected → (Daten fehlen) → reconnected
      this.downDone = true; this.down = true; this.h.disconnected?.();
      this.h.status?.('Verbindung verloren – neuer Versuch 1 …');
      this.upAt = da + 4;
    }
    if (this.down) {
      if (now < this.upAt) return;
      this.down = false;
      // Daten während der Pause gehen verloren
      this.k = Math.floor(now * this.fsTrue); this.lastHr = now;
      this.h.status?.('Demo verbunden'); this.h.reconnected?.();
    }
    this._acc(now);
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
      this._ensureBeats(now);
      const rrs = [];
      for (let i = 1; i < this.beats.length; i++) if (this.beats[i].t > this.lastHr && this.beats[i].t <= now) rrs.push(this.beats[i].t - this.beats[i - 1].t);
      this.lastHr = now;
      const contact = this._contact(now);
      const dv = new DataView(new ArrayBuffer(2 + 2 * rrs.length));
      dv.setUint8(0, 0x14 | (contact ? 0x02 : 0)); dv.setUint8(1, Math.round(60 / (rrs.at(-1) ?? 0.8)));
      rrs.forEach((r, i) => dv.setUint16(2 + 2 * i, Math.round(r * 1024), true));
      this.h.hr?.(parseHeartRate(dv), performance.now());
    }
  }
  /** Beschleunigung 25 Hz: liegend Schwerkraft auf z, nach standAfter dreht der Rumpf in 2 s um 90° (dann Schwerkraft auf x) */
  _acc(now) {
    const { standAfter, moveAt } = this.opts;
    if (standAfter == null && moveAt == null) return;
    this.accK ??= 0;
    const n = Math.floor(now * ACC_FS) - this.accK;
    if (n < 5) return;
    const buf = new DataView(new ArrayBuffer(10 + 6 * n)), tLast = (this.accK + n - 1) / ACC_FS;
    buf.setUint8(0, 2); buf.setBigUint64(1, this.ts0 + BigInt(Math.round(tLast * 1e9)), true); buf.setUint8(9, 1);
    for (let i = 0; i < n; i++) {
      const t = (this.accK + i) / ACC_FS, w = standAfter == null ? 0 : Math.max(0, Math.min(1, (t - standAfter) / 2)), a = w * Math.PI / 2;
      const mv = moveAt != null && t >= moveAt && t < moveAt + 20 ? 250 * Math.sin(2 * Math.PI * 1.8 * t) : 0; // Schritte
      const nz = () => Math.round((this._rand() - 0.5) * 30 + mv);
      buf.setInt16(10 + 6 * i, Math.round(1000 * Math.sin(a)) + nz(), true);
      buf.setInt16(12 + 6 * i, nz(), true);
      buf.setInt16(14 + 6 * i, Math.round(1000 * Math.cos(a)) + nz(), true);
    }
    this.accK += n;
    this.h.acc?.(parseAccFrame(buf), performance.now());
  }
  async disconnect() { clearInterval(this.timer); this.h.status?.('Gurt verbinden'); }
}
