// Diagnose „USB-Gerät prüfen“: Wie meldet sich ein angeschlossenes EKG-Gerät (USB-Beschreibung, Audio-Eingang, seriell)?
// Liest nur, sendet nichts an das Gerät. Ergebnis als Text zum Kopieren; Rohdaten optional als Datei.
// Markup ohne Inline-Styles (CSP style-src 'self'); Texte vom Gerät immer über esc().
import { esc } from './analysis/format.js';

export const USB_CLASSES = {
  0x00: 'je Schnittstelle', 0x01: 'Audio', 0x02: 'Kommunikation (CDC, seriell)', 0x03: 'HID (Eingabegerät)', 0x05: 'Physikalisch',
  0x06: 'Bild', 0x07: 'Drucker', 0x08: 'Massenspeicher', 0x09: 'Hub', 0x0a: 'CDC-Daten (seriell)', 0x0b: 'Chipkarte',
  0x0e: 'Video', 0x0f: 'Gesundheitsgerät (Personal Healthcare)', 0xdc: 'Diagnose', 0xe0: 'Funk', 0xef: 'Verschiedenes',
  0xfe: 'Anwendungsspezifisch', 0xff: 'herstellerspezifisch',
};
const hex = (n, w = 4) => '0x' + Number(n).toString(16).padStart(w, '0');
export const className = (c) => `${USB_CLASSES[c] ?? 'unbekannt'} (${hex(c, 2)})`;

/** USBDevice → einfache Beschreibung (ohne Seriennummer: die bleibt auf dem Handy) */
export function describeUsbDevice(dev) {
  return {
    vendorId: hex(dev.vendorId), productId: hex(dev.productId),
    manufacturer: dev.manufacturerName || '', product: dev.productName || '', hasSerial: !!dev.serialNumber,
    usb: `${dev.usbVersionMajor}.${dev.usbVersionMinor}${dev.usbVersionSubminor || ''}`,
    deviceClass: dev.deviceClass, deviceSubclass: dev.deviceSubclass, deviceProtocol: dev.deviceProtocol,
    configurations: (dev.configurations || []).map((c) => ({
      value: c.configurationValue, name: c.configurationName || '',
      interfaces: (c.interfaces || []).map((i) => ({
        number: i.interfaceNumber,
        alternates: (i.alternates || []).map((a) => ({
          setting: a.alternateSetting, cls: a.interfaceClass, subclass: a.interfaceSubclass, protocol: a.interfaceProtocol, name: a.interfaceName || '',
          endpoints: (a.endpoints || []).map((e) => ({ number: e.endpointNumber, direction: e.direction, type: e.type, packetSize: e.packetSize })),
        })),
      })),
    })),
  };
}

const allAlternates = (d) => d.configurations.flatMap((c) => c.interfaces.flatMap((i) => i.alternates.map((a) => ({ ...a, iface: i.number, config: c.value }))));

/** Einordnung: Welcher Weg in die App käme in Frage? → [{ kind, text }] */
export function assessUsb(d) {
  const alts = allAlternates(d), classes = new Set(alts.map((a) => a.cls));
  const out = [];
  if (classes.has(0x01)) out.push({ kind: 'audio', text: 'Meldet sich als USB-Audiogerät. Viele Handy-EKGs übertragen das Signal als Ton. Weiter mit „Audio-Eingänge prüfen“.' });
  if (classes.has(0x02) || classes.has(0x0a)) out.push({ kind: 'serial', text: 'Meldet sich als serielles Gerät (CDC). Das Signal ließe sich über die serielle Schnittstelle lesen, wenn der Browser sie anbietet, sonst über „Rohdaten mitlesen“.' });
  if (classes.has(0x03)) out.push({ kind: 'hid', text: 'Hat eine HID-Schnittstelle. Chrome sperrt HID über WebUSB; dafür bräuchte es WebHID (auf Android meist nicht verfügbar).' });
  if (classes.has(0x0f)) out.push({ kind: 'phdc', text: 'Meldet sich als Gesundheitsgerät (PHDC, IEEE 11073). Das ist ein offener Standard; das Format wäre dokumentiert.' });
  if (classes.has(0x08)) out.push({ kind: 'storage', text: 'Hat einen Massenspeicher. Vielleicht liegen Aufnahmen als Dateien darauf; die lassen sich am Handy mit einer Datei-App ansehen.' });
  if (readableEndpoints(d).length) out.push({ kind: 'vendor', text: 'Hat eine herstellerspezifische Schnittstelle mit Eingang. „Rohdaten mitlesen“ zeigt, ob dort ohne Befehl der Hersteller-App Daten ankommen.' });
  if (!out.length) out.push({ kind: 'none', text: 'Keine bekannte Schnittstelle für Messdaten gefunden. Wahrscheinlich ist ein eigenes Protokoll der Hersteller-App nötig.' });
  return out;
}
/** Eingänge (bulk/interrupt, in) außerhalb der von Chrome gesperrten Klassen (Audio, HID, Massenspeicher, Video, Chipkarte, Funk) */
const PROTECTED = new Set([0x01, 0x03, 0x08, 0x0b, 0x0e, 0x10, 0xe0]);
export function readableEndpoints(d) {
  return allAlternates(d).filter((a) => !PROTECTED.has(a.cls))
    .flatMap((a) => a.endpoints.filter((e) => e.direction === 'in' && (e.type === 'bulk' || e.type === 'interrupt'))
      .map((e) => ({ config: a.config, iface: a.iface, setting: a.setting, cls: a.cls, ...e })));
}

/** Hexdump: 16 Bytes je Zeile mit Versatz */
export function hexDump(u8, max = 512) {
  const n = Math.min(u8.length, max), lines = [];
  for (let i = 0; i < n; i += 16) lines.push(i.toString(16).padStart(4, '0') + '  ' + [...u8.slice(i, Math.min(i + 16, n))].map((b) => b.toString(16).padStart(2, '0')).join(' '));
  return lines.join('\n') + (u8.length > n ? `\n… (${u8.length - n} weitere Bytes)` : '');
}

/** Beschreibung als Text (zum Kopieren in den Chat) */
export function usbReportText(d, assess) {
  const L = [`Gerät: ${d.manufacturer || '?'} ${d.product || '?'} (Hersteller-ID ${d.vendorId}, Produkt-ID ${d.productId}, USB ${d.usb})`,
    `Geräteklasse: ${className(d.deviceClass)}`];
  for (const c of d.configurations) {
    L.push(`Konfiguration ${c.value}${c.name ? ' „' + c.name + '“' : ''}`);
    for (const i of c.interfaces) for (const a of i.alternates) {
      L.push(`  Schnittstelle ${i.number}${a.setting ? '/' + a.setting : ''}: ${className(a.cls)}, Unterklasse ${hex(a.subclass, 2)}, Protokoll ${hex(a.protocol, 2)}${a.name ? ' „' + a.name + '“' : ''}`);
      for (const e of a.endpoints) L.push(`    Endpunkt ${e.number} ${e.direction === 'in' ? 'Eingang' : 'Ausgang'}, ${e.type}, ${e.packetSize} Byte`);
    }
  }
  L.push('Einordnung:', ...assess.map((x) => '- ' + x.text));
  return L.join('\n');
}

/** Kenngrößen eines Audioausschnitts: RMS, Spitze, stärkste Frequenz (aus dem Spektrum in dB) */
export function audioStats(samples, spectrumDb, sampleRate, fftSize) {
  let sum = 0, peak = 0;
  for (const v of samples) { sum += v * v; peak = Math.max(peak, Math.abs(v)); }
  let bi = 1;
  for (let i = 2; i < spectrumDb.length; i++) if (spectrumDb[i] > spectrumDb[bi]) bi = i;
  return { rms: Math.sqrt(sum / Math.max(1, samples.length)), peak, peakHz: (bi * sampleRate) / fftSize, peakDb: spectrumDb[bi] };
}

/** Kurve als SVG-Pfad (für Audio-Ausschnitt), höchstens ~600 Punkte */
export function wavePath(samples, w = 600, h = 120) {
  const step = Math.max(1, Math.floor(samples.length / w));
  let lo = Infinity, hi = -Infinity;
  for (const v of samples) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  if (!(hi > lo)) { lo -= 1; hi += 1; }
  let d = '';
  for (let i = 0, k = 0; i < samples.length; i += step, k++) d += `${k ? 'L' : 'M'}${(k * w / Math.ceil(samples.length / step)).toFixed(1)} ${(h - 4 - (samples[i] - lo) / (hi - lo) * (h - 8)).toFixed(1)}`;
  return d;
}

// ------------------------------------------------------------------ Oberfläche
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function download(name, u8) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([u8], { type: 'application/octet-stream' }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const concat = (parts) => { const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };

export function bindUsbCheck(root) {
  const $ = (id) => root.querySelector('#' + id);
  const out = $('usb-out'), status = $('usb-status');
  const say = (t) => { status.textContent = t; };
  let device = null, desc = null, report = '';
  const support = [`WebUSB ${navigator.usb ? 'ja' : 'nein'}`, `Seriell ${navigator.serial ? 'ja' : 'nein'}`, `Audio ${navigator.mediaDevices?.getUserMedia ? 'ja' : 'nein'}`];
  $('usb-support').textContent = 'Dieser Browser kann: ' + support.join(' · ');
  $('usb-pick').disabled = !navigator.usb;
  $('usb-serial-box').hidden = !navigator.serial;
  $('usb-audio').disabled = !navigator.mediaDevices?.getUserMedia;
  const addReport = (t) => { report += (report ? '\n\n' : '') + t; $('usb-copy').hidden = false; };

  $('usb-pick').onclick = async () => {
    try {
      device = await navigator.usb.requestDevice({ filters: [] });
    } catch (e) { say(e.name === 'NotFoundError' ? 'Kein Gerät ausgewählt.' : `Fehler: ${e.message}`); return; }
    desc = describeUsbDevice(device);
    const as = assessUsb(desc), eps = readableEndpoints(desc);
    const txt = usbReportText(desc, as);
    addReport(txt);
    out.innerHTML = `<h3>${esc(desc.manufacturer || 'Unbekannter Hersteller')} · ${esc(desc.product || 'Unbekanntes Gerät')}</h3>
      <ul class="msgs">${as.map((x) => `<li>${esc(x.text)}</li>`).join('')}</ul>
      <pre class="usb-pre">${esc(txt)}</pre>
      ${eps.length ? `<label>Eingang zum Mitlesen <select id="usb-ep">${eps.map((e, i) => `<option value="${i}">Schnittstelle ${e.iface}, Endpunkt ${e.number} (${e.type}, ${className(e.cls)})</option>`).join('')}</select></label>
      <div class="btns"><button id="usb-read" class="secondary">Rohdaten 10 s mitlesen</button></div>` : ''}
      <div id="usb-read-out"></div>`;
    say('Gerät gelesen. Es wurde nichts an das Gerät gesendet.');
    const rb = root.querySelector('#usb-read');
    if (rb) rb.onclick = () => readUsb(eps[Number(root.querySelector('#usb-ep').value)]);
  };

  async function readUsb(ep) {
    const box = root.querySelector('#usb-read-out');
    const parts = []; let n = 0;
    try {
      await device.open();
      if (device.configuration?.configurationValue !== ep.config) await device.selectConfiguration(ep.config);
      await device.claimInterface(ep.iface);
      if (ep.setting) await device.selectAlternateInterface(ep.iface, ep.setting);
      say('Lese 10 s mit …');
      const end = Date.now() + 10000;
      while (Date.now() < end && n < 2e6) {
        const r = await Promise.race([device.transferIn(ep.number, Math.max(64, ep.packetSize) * 16), sleep(1000).then(() => null)]);
        if (r?.data?.byteLength) { const u = new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.byteLength).slice(); parts.push(u); n += u.length; }
      }
    } catch (e) {
      box.innerHTML = `<p class="warn small">${esc(`Mitlesen nicht möglich: ${e.name} – ${e.message}. Android gibt die Schnittstelle oft nicht frei, solange ein Treiber oder die Hersteller-App sie belegt.`)}</p>`;
      say(''); try { await device.close(); } catch { /* egal */ }
      return;
    }
    try { await device.releaseInterface(ep.iface); await device.close(); } catch { /* egal */ }
    const all = concat(parts);
    const t = `Mitgelesen (Schnittstelle ${ep.iface}, Endpunkt ${ep.number}): ${all.length} Byte in 10 s (${Math.round(all.length / 10)} Byte/s)\n${hexDump(all, 256)}`;
    addReport(t);
    box.innerHTML = `<pre class="usb-pre">${esc(t)}</pre>${all.length ? '<div class="btns"><button id="usb-save" class="secondary">Rohdaten speichern (.bin)</button></div>' : '<p class="small">Keine Daten ohne Startbefehl. Wahrscheinlich muss die Hersteller-App die Messung erst starten.</p>'}`;
    const sb = root.querySelector('#usb-save'); if (sb) sb.onclick = () => download('usb-mitschnitt.bin', all);
    say('');
  }

  $('usb-audio').onclick = async () => {
    const box = $('usb-audio-out');
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch (e) { box.innerHTML = `<p class="warn small">${esc(`Kein Zugriff auf Audio-Eingänge: ${e.message}`)}</p>`; return; }
    const inputs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
    stream.getTracks().forEach((t) => t.stop());
    box.innerHTML = `<p class="small">Gefundene Audio-Eingänge: ${inputs.length}</p>
      <label>Eingang <select id="usb-ain">${inputs.map((d, i) => `<option value="${esc(d.deviceId)}">${esc(d.label || 'Eingang ' + (i + 1))}</option>`).join('')}</select></label>
      <div class="btns"><button id="usb-arec" class="secondary">5 s aufnehmen und ansehen</button></div><div id="usb-arec-out"></div>`;
    addReport('Audio-Eingänge: ' + inputs.map((d) => d.label || '(ohne Namen)').join(' | '));
    $('usb-arec').onclick = () => recordAudio($('usb-ain').value);
  };

  async function recordAudio(deviceId) {
    const box = $('usb-arec-out');
    box.innerHTML = '<p class="small">Nimmt 5 s auf … Elektroden anlegen und ruhig halten.</p>';
    let stream, ctx;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: deviceId }, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(stream), an = ctx.createAnalyser();
      an.fftSize = 32768; an.smoothingTimeConstant = 0; src.connect(an);
      const td = new Float32Array(an.fftSize), fd = new Float32Array(an.frequencyBinCount), avg = new Float32Array(an.frequencyBinCount);
      let k = 0; const t0 = Date.now();
      while (Date.now() - t0 < 5000) {
        await sleep(250);
        an.getFloatFrequencyData(fd); for (let i = 0; i < fd.length; i++) avg[i] += Number.isFinite(fd[i]) ? fd[i] : -200; k++;
      }
      an.getFloatTimeDomainData(td);
      for (let i = 0; i < avg.length; i++) avg[i] /= Math.max(1, k);
      const st = audioStats(td, avg, ctx.sampleRate, an.fftSize);
      const lab = stream.getAudioTracks()[0]?.label || '';
      const t = `Audio „${lab}“: ${ctx.sampleRate} Hz, RMS ${st.rms.toFixed(4)}, Spitze ${st.peak.toFixed(3)}, stärkste Frequenz ${Math.round(st.peakHz)} Hz (${st.peakDb.toFixed(0)} dB)`;
      addReport(t);
      box.innerHTML = `<p class="small">${esc(t)}</p>
        <svg class="chart" viewBox="0 0 600 120" role="img" aria-label="Ausschnitt der letzten ${(an.fftSize / ctx.sampleRate).toFixed(2)} s"><path class="usb-wave" d="${wavePath(td)}"/></svg>
        <p class="small muted">Letzte ${(an.fftSize / ctx.sampleRate).toFixed(2).replace('.', ',')} s. Ein gleichmäßiger Ton (stärkste Frequenz z. B. um 1–2 kHz) spricht für ein EKG, das als Ton übertragen wird; Rauschen ohne Spitze eher für ein Mikrofon.</p>`;
    } catch (e) {
      box.innerHTML = `<p class="warn small">${esc(`Aufnahme nicht möglich: ${e.message}`)}</p>`;
    } finally {
      stream?.getTracks().forEach((tr) => tr.stop()); ctx?.close();
    }
  }

  $('usb-serial').onclick = async () => {
    const box = $('usb-serial-out');
    let port;
    try { port = await navigator.serial.requestPort(); } catch (e) { box.textContent = e.name === 'NotFoundError' ? 'Kein Gerät ausgewählt.' : `Fehler: ${e.message}`; return; }
    const baud = Number($('usb-baud').value);
    const parts = []; let n = 0;
    try {
      await port.open({ baudRate: baud });
      const reader = port.readable.getReader();
      const end = Date.now() + 10000;
      while (Date.now() < end && n < 2e6) {
        const r = await Promise.race([reader.read(), sleep(1000).then(() => null)]);
        if (r?.value) { parts.push(r.value); n += r.value.length; }
        if (r?.done) break;
      }
      await reader.cancel(); reader.releaseLock(); await port.close();
    } catch (e) { box.innerHTML = `<p class="warn small">${esc(`Seriell nicht lesbar: ${e.message}`)}</p>`; return; }
    const all = concat(parts), info = port.getInfo?.() || {};
    const t = `Seriell (${baud} Baud${info.usbVendorId ? `, Hersteller-ID ${hex(info.usbVendorId)}, Produkt-ID ${hex(info.usbProductId)}` : ''}): ${all.length} Byte in 10 s\n${hexDump(all, 256)}`;
    addReport(t);
    box.innerHTML = `<pre class="usb-pre">${esc(t)}</pre>${all.length ? '<div class="btns"><button id="usb-ssave" class="secondary">Rohdaten speichern (.bin)</button></div>' : ''}`;
    const sb = root.querySelector('#usb-ssave'); if (sb) sb.onclick = () => download('seriell-mitschnitt.bin', all);
  };

  $('usb-copy').onclick = async () => {
    try { await navigator.clipboard.writeText(report); say('Ergebnis kopiert. Du kannst es mir in den Chat einfügen.'); } catch { say('Kopieren nicht möglich.'); }
  };
}
