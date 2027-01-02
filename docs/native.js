// Nur in der Android-App (android/app): stellt bereit, was im Browser Chrome liefert. Im Browser tut diese Datei nichts.
// Die übrige App merkt keinen Unterschied und bleibt für beide Fassungen dieselbe. Gegenstück: MainActivity.dispatch().
(function () {
  'use strict';
  const N = window.EkgNative;
  if (!N) return;
  const run = Math.random().toString(36).slice(2), waiting = new Map(), listeners = {};
  let n = 0;
  const err = (e) => { try { return new DOMException(e.message, e.name); } catch { return new Error(e.message); } };
  /** Aufruf an Android. Fehler tragen in name die Art, wie bei DOMException */
  const call = (method, args = {}) => new Promise((res, rej) => { const id = `${run}-${++n}`; waiting.set(id, { res, rej }); N.call(id, method, JSON.stringify(args)); });
  const native = window.ekgNative = {
    call,
    /** Ereignis von Android abonnieren (je Art ein Empfänger) */
    on(type, f) { listeners[type] = f; },
    /** von Android aufgerufen */
    _answer(id, ok, v) { const w = waiting.get(id); waiting.delete(id); if (w) { if (ok) w.res(v); else w.rej(err(v)); } },
    _event(type, data) { listeners[type]?.(data); },
  };
  document.documentElement.classList.add('native');
  const define = (o, name, value) => Object.defineProperty(o, name, { value, configurable: true });
  // Bevor irgendetwas anderes läuft: Reste der vorigen Seite beenden (Bluetooth-Verbindung, offene Dateien)
  call('hello').catch(() => {});

  // Programmdateien stecken in der App: weder Service Worker noch der geschützte Speicher von Chrome sind nötig
  for (const k of ['serviceWorker', 'storageBuckets']) try { delete Navigator.prototype[k]; } catch { /* dann eben nicht */ }

  // ---- Binärdaten: als Base64 in Blöcken
  const BLOCK = 768 * 1024; // durch 3 teilbar, damit jeder Block für sich gültig ist
  const toB64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
  const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  async function send(h, blob) { for (let o = 0; o < blob.size; o += BLOCK) await call('file.write', { h, v: await toB64(blob.slice(o, o + BLOCK)) }); }
  async function put(target, blob) {
    const h = await call('file.open', target);
    try { await send(h, blob); } catch (e) { call('file.abort', { h }).catch(() => {}); throw e; }
    return call('file.close', { h });
  }

  // ---- Backup-Ordner wie File System Access. In der Datenbank liegt nur { ekgDir, uri, name }; store.js macht daraus mit dir() wieder einen Ordner.
  class Dir {
    constructor(uri, name) { this.ekgDir = true; this.uri = uri; this.name = name; }
    async queryPermission() { return (await call('file.granted', { uri: this.uri })) ? 'granted' : 'denied'; }
    requestPermission() { return this.queryPermission(); }
    async isSameEntry(o) { return o?.uri === this.uri; }
    async getFileHandle(name, { create = false } = {}) {
      if (!create && !(await call('file.exists', { uri: this.uri, name }))) throw err({ name: 'NotFoundError', message: 'Datei nicht gefunden' });
      const uri = this.uri;
      return {
        kind: 'file', name,
        async getFile() {
          const f = await call('file.read', { uri, name }), parts = [];
          for (let b; (b = await call('file.next', { h: f.h }));) parts.push(bytes(b));
          return new File(parts, name, { type: f.type, lastModified: f.lastModified });
        },
        /** { size, lastModified }, ohne die ganze Datei zu lesen */
        stat: () => call('file.info', { uri, name }),
        async createWritable() {
          const h = await call('file.open', { kind: 'dir', uri, name });
          return { write: (d) => send(h, d instanceof Blob ? d : new Blob([d])), close: () => call('file.close', { h }), abort: () => call('file.abort', { h }) };
        },
      };
    }
    removeEntry(name) { return call('file.remove', { uri: this.uri, name }); }
  }
  native.dir = (o) => new Dir(o.uri, o.name);
  define(window, 'showDirectoryPicker', async () => native.dir(await call('dir.pick')));

  // ---- Speichern unter, Teilen, Zwischenablage
  native.save = (blob, name) => put({ kind: 'save', name }, blob);
  define(navigator, 'canShare', () => true);
  define(navigator, 'share', async ({ files = [], title = null, text = null }) => {
    for (const f of files) await put({ kind: 'share', name: f.name }, f);
    await call('file.share', { names: files.map((f) => f.name), title, text });
  });
  define(navigator, 'clipboard', { writeText: (text) => call('copy', { text: String(text) }) });

  // ---- Bildschirm anlassen
  const locks = new Set();
  define(navigator, 'wakeLock', { async request() {
    const l = new EventTarget();
    l.released = false;
    l.release = async () => { if (l.released) return; l.released = true; locks.delete(l); if (!locks.size) await call('screen', { on: false }); l.dispatchEvent(new Event('release')); };
    locks.add(l);
    await call('screen', { on: true });
    return l;
  } });

  // ---- Web Bluetooth, soweit docs/ble.js es braucht
  const SHORT = { heart_rate: '180d', heart_rate_measurement: '2a37', battery_service: '180f', battery_level: '2a19' };
  const uuid = (s) => (SHORT[s] ? `0000${SHORT[s]}-0000-1000-8000-00805f9b34fb` : s);
  const devices = new Map();
  let live = null; // { device, chars }: Android hält immer nur eine Verbindung
  class Characteristic extends EventTarget {
    constructor(s, c) { super(); this.s = s; this.uuid = c; this.value = null; }
    _on(method, more) { return live?.chars.get(`${this.s} ${this.uuid}`) === this ? call(method, { s: this.s, c: this.uuid, ...more }) : Promise.reject(err({ name: 'NetworkError', message: 'Gurt nicht verbunden' })); }
    async readValue() { const b = bytes(await this._on('bt.read')); return this.value = new DataView(b.buffer); }
    async writeValueWithResponse(v) { await this._on('bt.write', { v: btoa(String.fromCharCode(...new Uint8Array(v.buffer ?? v, v.byteOffset ?? 0, v.byteLength))) }); }
    async startNotifications() { await this._on('bt.notify', { on: true }); return this; }
    async stopNotifications() { await this._on('bt.notify', { on: false }); return this; }
  }
  class Device extends EventTarget {
    constructor(id, name) {
      super(); this.id = id; this.name = name;
      const device = this;
      this.gatt = {
        device,
        get connected() { return live?.device === device; },
        async connect() {
          if (live?.device === device) return this;
          const mine = device._try = {};
          await call('bt.connect', { id });
          if (device._try !== mine) throw err({ name: 'AbortError', message: 'Verbindungsversuch abgebrochen' });
          live = { device, chars: new Map() };
          return this;
        },
        disconnect() {
          const was = live?.device === device;
          if (!was && !device._try) return;
          device._try = null;
          if (was) live = null;
          call('bt.disconnect').catch(() => {});
          if (was) device.dispatchEvent(new Event('gattserverdisconnected'));
        },
        async getPrimaryService(name) {
          const s = uuid(name), own = live;
          if (own?.device !== device) throw err({ name: 'NetworkError', message: 'Gurt nicht verbunden' });
          const need = async (c) => { if (!(await call('bt.has', { s, c }))) throw err({ name: 'NotFoundError', message: `Der Gurt bietet ${name} nicht an` }); };
          await need(null);
          return { uuid: s, async getCharacteristic(ch) {
            const c = uuid(ch), key = `${s} ${c}`;
            await need(c);
            if (!own.chars.has(key)) own.chars.set(key, new Characteristic(s, c));
            return own.chars.get(key);
          } };
        },
      };
    }
  }
  const device = ({ id, name }) => { if (!devices.has(id)) devices.set(id, new Device(id, name)); return devices.get(id); };
  define(navigator, 'bluetooth', {
    requestDevice: async ({ filters }) => device(await call('bt.choose', { prefix: filters[0].namePrefix })),
    getDevices: async () => (await call('bt.devices')).map(device),
  });
  listeners['bt.value'] = ({ s, c, v }) => { const ch = live?.chars.get(`${s} ${c}`); if (ch) { ch.value = new DataView(bytes(v).buffer); ch.dispatchEvent(new Event('characteristicvaluechanged')); } };
  listeners['bt.gone'] = () => { const d = live?.device; live = null; if (d) { d._try = null; d.dispatchEvent(new Event('gattserverdisconnected')); } };

  // ---- Name der Android-App. In Dateien und Backups bleibt „EKG-Logger“, damit beide Fassungen sie lesen
  document.addEventListener('readystatechange', () => { document.title = 'PAISPace'; for (const e of document.querySelectorAll('.app-name')) e.textContent = 'PAISPace'; }, { once: true });

  // ---- Farbe der Statusleiste wie <meta name="theme-color">, auch nach dem Umschalten der Darstellung
  let shown = null;
  function bar() {
    const m = [...document.querySelectorAll('meta[name="theme-color"]')].find((x) => !x.media || matchMedia(x.media).matches);
    if (m && m.content !== shown) call('bar', { color: shown = m.content }).catch(() => {});
  }
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', bar);
  document.addEventListener('DOMContentLoaded', () => { bar(); new MutationObserver(bar).observe(document.head, { attributes: true, subtree: true, attributeFilter: ['media'] }); });
})();
