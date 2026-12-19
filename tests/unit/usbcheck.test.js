import { describe, it, expect } from 'vitest';
import { describeUsbDevice, assessUsb, readableEndpoints, hexDump, usbReportText, audioStats, wavePath, className } from '../../docs/usbcheck.js';

// Synthetisches Gerät im Format von WebUSB (USBDevice); keine echten Gerätedaten
const iface = (number, cls, endpoints = [], subclass = 0) => ({ interfaceNumber: number, alternates: [{ alternateSetting: 0, interfaceClass: cls, interfaceSubclass: subclass, interfaceProtocol: 0, interfaceName: null, endpoints }] });
const dev = (interfaces, extra = {}) => ({ vendorId: 0x1234, productId: 0xabcd, manufacturerName: 'Testfirma', productName: 'Test-EKG', serialNumber: 'GEHEIM123',
  usbVersionMajor: 2, usbVersionMinor: 0, usbVersionSubminor: 0, deviceClass: 0, deviceSubclass: 0, deviceProtocol: 0,
  configurations: [{ configurationValue: 1, configurationName: null, interfaces }], ...extra });
const ep = (n, direction, type, packetSize = 64) => ({ endpointNumber: n, direction, type, packetSize });

describe('USB-Gerät prüfen', () => {
  it('Beschreibung ohne Seriennummer, IDs als Hex', () => {
    const d = describeUsbDevice(dev([iface(0, 0xff, [ep(1, 'in', 'bulk'), ep(2, 'out', 'bulk')])]));
    expect(d.vendorId).toBe('0x1234'); expect(d.productId).toBe('0xabcd');
    expect(d.hasSerial).toBe(true);
    expect(JSON.stringify(d)).not.toContain('GEHEIM123');
    expect(usbReportText(d, assessUsb(d))).not.toContain('GEHEIM123');
  });

  it('Einordnung: Audio, seriell, herstellerspezifisch, nichts', () => {
    const kinds = (ifs) => assessUsb(describeUsbDevice(dev(ifs))).map((x) => x.kind);
    expect(kinds([iface(0, 0x01), iface(1, 0x01, [ep(1, 'in', 'isochronous')], 2)])).toEqual(['audio']);
    expect(kinds([iface(0, 0x02, [ep(3, 'in', 'interrupt')]), iface(1, 0x0a, [ep(1, 'in', 'bulk'), ep(2, 'out', 'bulk')])])).toEqual(['serial', 'vendor']);
    expect(kinds([iface(0, 0xff, [ep(1, 'in', 'bulk')])])).toEqual(['vendor']);
    expect(kinds([iface(0, 0x03, [ep(1, 'in', 'interrupt')])])).toEqual(['hid']);
    expect(kinds([iface(0, 0xff, [ep(2, 'out', 'bulk')])])).toEqual(['none']);
  });

  it('Mitlesbare Eingänge: nur bulk/interrupt, nicht in gesperrten Klassen', () => {
    const d = describeUsbDevice(dev([iface(0, 0x03, [ep(1, 'in', 'interrupt')]), iface(1, 0xff, [ep(2, 'in', 'bulk', 512), ep(3, 'out', 'bulk')])]));
    expect(readableEndpoints(d)).toEqual([expect.objectContaining({ iface: 1, number: 2, type: 'bulk', packetSize: 512 })]);
  });

  it('Hexdump und Klassennamen', () => {
    expect(hexDump(new Uint8Array([0, 1, 255]))).toBe('0000  00 01 ff');
    expect(hexDump(new Uint8Array(40), 16).split('\n')).toEqual(['0000  ' + Array(16).fill('00').join(' '), '… (24 weitere Bytes)']);
    expect(className(0x01)).toBe('Audio (0x01)');
    expect(className(0x42)).toBe('unbekannt (0x42)');
  });

  it('Audio-Kenngrößen: stärkste Frequenz eines Tons', () => {
    const sr = 48000, n = 4096, f = 1875; // genau auf einem Frequenzbin
    const x = Float32Array.from({ length: n }, (_, i) => 0.5 * Math.sin(2 * Math.PI * f * i / sr));
    const spec = new Float32Array(n / 2).fill(-120); spec[Math.round(f * n / sr)] = -10;
    const st = audioStats(x, spec, sr, n);
    expect(st.peakHz).toBeCloseTo(f, 0); expect(st.rms).toBeCloseTo(0.5 / Math.SQRT2, 2); expect(st.peak).toBeCloseTo(0.5, 2);
    expect(wavePath(x)).toMatch(/^M0\.0 /);
  });
});
