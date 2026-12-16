// Minimaler ZIP-Schreiber und -Leser ohne Abhängigkeiten.
// Schreiben: Methode STORE (makeZip, synchron, wie bisher) oder DEFLATE (makeZipAsync, über
// CompressionStream). Lesen: STORE und DEFLATE (DecompressionStream), UTF-8-Dateinamen, CRC-Prüfung.
const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
export function crc32(u8) { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

const enc = new TextEncoder();
const toU8 = (d) => (typeof d === 'string' ? enc.encode(d) : d instanceof Uint8Array ? d : new Uint8Array(d));

function dosTime(date) {
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1),
    day: ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}

// entries: [{ name: Uint8Array, data: Uint8Array (gespeichert), crc, size, method }]
function assemble(entries, date) {
  const { time, day } = dosTime(date);
  const parts = [], central = [];
  let offset = 0;
  for (const f of entries) {
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, f.method, true);
    h.setUint16(10, time, true); h.setUint16(12, day, true); h.setUint32(14, f.crc, true);
    h.setUint32(18, f.data.length, true); h.setUint32(22, f.size, true); h.setUint16(26, f.name.length, true); h.setUint16(28, 0, true);
    parts.push(h, f.name, f.data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, f.method, true);
    c.setUint16(12, time, true); c.setUint16(14, day, true); c.setUint32(16, f.crc, true); c.setUint32(20, f.data.length, true);
    c.setUint32(24, f.size, true); c.setUint16(28, f.name.length, true); c.setUint32(42, offset, true);
    central.push(c, f.name);
    offset += 30 + f.name.length + f.data.length;
  }
  const cdSize = central.reduce((a, p) => a + p.byteLength, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, entries.length, true); e.setUint16(10, entries.length, true);
  e.setUint32(12, cdSize, true); e.setUint32(16, offset, true);
  return new Blob([...parts, ...central, e], { type: 'application/zip' });
}

/** Unkomprimiert, synchron (bisheriges Verhalten). files: [{ name, data: string|Uint8Array }] */
export function makeZip(files, date = new Date()) {
  return assemble(files.map((f) => {
    const data = toU8(f.data);
    return { name: enc.encode(f.name), data, crc: crc32(data), size: data.length, method: 0 };
  }), date);
}

async function streamBytes(u8, stream) {
  const out = new Blob([u8]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}
export const deflateRaw = (u8) => streamBytes(u8, new CompressionStream('deflate-raw'));
export const inflateRaw = (u8) => streamBytes(u8, new DecompressionStream('deflate-raw'));

/** Komprimiert (DEFLATE); bereits komprimierte Inhalte (z. B. innere ZIPs) mit { store: true } unkomprimiert. */
export async function makeZipAsync(files, date = new Date()) {
  const entries = [];
  for (const f of files) {
    const raw = toU8(f.data);
    let data = raw, method = 0;
    if (!f.store && raw.length > 64) {
      const d = await deflateRaw(raw);
      if (d.length < raw.length) { data = d; method = 8; }
    }
    entries.push({ name: enc.encode(f.name), data, crc: crc32(raw), size: raw.length, method });
  }
  return assemble(entries, date);
}

/**
 * ZIP lesen. Gibt eine Map name → { name, size, read(): Promise<Uint8Array> } zurück.
 * Verzeichniseinträge werden übersprungen. Fehlerhafte Prüfsummen lösen beim Lesen einen Fehler aus.
 */
export async function readZip(input) {
  const buf = input instanceof Uint8Array ? input
    : input instanceof ArrayBuffer ? new Uint8Array(input)
    : new Uint8Array(await input.arrayBuffer());
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('Keine gültige ZIP-Datei');
  const n = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  if (n === 0xffff || p === 0xffffffff) throw new Error('ZIP64 wird nicht unterstützt');
  const utf8 = new TextDecoder('utf-8', { fatal: true }), latin = new TextDecoder('latin1');
  const files = new Map();
  for (let k = 0; k < n; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('ZIP-Verzeichnis beschädigt');
    const method = dv.getUint16(p + 10, true), crc = dv.getUint32(p + 16, true);
    const csize = dv.getUint32(p + 20, true), size = dv.getUint32(p + 24, true);
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    const off = dv.getUint32(p + 42, true);
    const nb = buf.subarray(p + 46, p + 46 + nl);
    let name;
    try { name = utf8.decode(nb); } catch { name = latin.decode(nb); }
    p += 46 + nl + xl + cl;
    if (name.endsWith('/')) continue;
    files.set(name, {
      name, size,
      async read() {
        if (dv.getUint32(off, true) !== 0x04034b50) throw new Error(`${name}: lokaler Kopf fehlt`);
        const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
        const raw = buf.subarray(start, start + csize);
        let data;
        if (method === 0) data = raw.slice();
        else if (method === 8) data = await inflateRaw(raw);
        else throw new Error(`${name}: Kompressionsmethode ${method} nicht unterstützt`);
        if (crc32(data) !== crc) throw new Error(`${name}: Prüfsumme falsch`);
        return data;
      },
    });
  }
  return files;
}

/** Hilfsfunktion: Datei nach Basisnamen suchen (KardioAS legt Dateien teils in Unterordner). */
export function findByBase(files, base) {
  for (const [name, f] of files) if (name.split('/').pop() === base) return f;
  return null;
}

export async function sha256Hex(u8) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', u8));
  return Array.from(h, (b) => b.toString(16).padStart(2, '0')).join('');
}
