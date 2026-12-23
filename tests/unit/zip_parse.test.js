import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { makeZip, makeZipAsync, readZip } from '../../docs/zip.js';
import { parseCsv, parseRecordingZip, splitCsvLine } from '../../docs/analysis/parse.js';

const bytes = async (blob) => new Uint8Array(await blob.arrayBuffer());
const FIX = 'tests/fixtures/synthetic';

describe('ZIP', () => {
  it('STORE: schreiben und lesen, UTF-8-Namen', async () => {
    const z = await readZip(await bytes(makeZip([{ name: 'ä/ü.txt', data: 'Grüße' }, { name: 'b.bin', data: new Uint8Array([1, 2, 3]) }])));
    expect([...z.keys()]).toEqual(['ä/ü.txt', 'b.bin']);
    expect(new TextDecoder().decode(await z.get('ä/ü.txt').read())).toBe('Grüße');
  });
  it('DEFLATE: schreiben und lesen', async () => {
    const big = 'time_s\tecg_uV\n' + Array.from({ length: 5000 }, (_, i) => `${(i / 130).toFixed(6)}\t${i % 97}`).join('\n');
    const blob = await makeZipAsync([{ name: 'ecg_raw.tsv', data: big }, { name: 'inner.zip', data: new Uint8Array(100), store: true }]);
    expect(blob.size).toBeLessThan(big.length / 2);
    const z = await readZip(await bytes(blob));
    expect(new TextDecoder().decode(await z.get('ecg_raw.tsv').read())).toBe(big);
  });
  it('erkennt falsche Prüfsummen', async () => {
    const u = await bytes(makeZip([{ name: 'a.txt', data: 'Hallo Welt' }]));
    u[30 + 5] ^= 0xff; // ein Datenbyte kippen
    const z = await readZip(u);
    await expect(z.get('a.txt').read()).rejects.toThrow(/Prüfsumme/);
  });
  it('liest Python-ZIPs (DEFLATE) und verschachtelte Backups', async () => {
    const z = await readZip(fs.readFileSync(`${FIX}/synth_backup_beispiel.zip`));
    expect(z.has('manifest.json')).toBe(true);
    const inner = await readZip(await z.get('recordings/synth-01-ruhe-normal.zip').read());
    expect(inner.has('study_meta.json')).toBe(true);
  });
});

describe('Einlesen', () => {
  it('CSV mit Kommentaren und Anführungszeichen', () => {
    expect(splitCsvLine('a,"b,c","d""e"')).toEqual(['a', 'b,c', 'd"e']);
    const n = parseCsv('id,note,z\n1,"a ""b"",\n\n# c",5\r\n2,x,6\n3,"offen,7\n4,y,8\n', { comment: null });
    expect(n.rows).toEqual([['1', 'a "b",\n\n# c', '5'], ['2', 'x', '6'], ['3', 'offen,7'], ['4', 'y', '8']]);
    const t = parseCsv('# Kommentar\nx,y\n1,2\n\n3,4\n');
    expect(t.header).toEqual(['x', 'y']); expect(t.rows.length).toBe(2);
  });
  it('Aufnahme-ZIP', async () => {
    const r = await parseRecordingZip(fs.readFileSync(`${FIX}/synth_01_ruhe_normal.zip`));
    expect(r.meta.synthetic).toBe(true);
    expect(r.rr.rr_ms.length).toBe(374);
    expect(r.ecg.ecg_uV.length).toBe(360 * 130);
  });
});

describe('Pre-Commit-Prüfung gegen echte Daten', () => {
  const run = (file) => { try { execFileSync('python3', ['tools/check_no_real_data.py', file], { stdio: 'pipe' }); return 0; } catch (e) { return e.status; } };
  it('akzeptiert die synthetischen Testdaten', () => {
    for (const f of fs.readdirSync(FIX).filter((f) => f.endsWith('.zip'))) expect(run(path.join(FIX, f))).toBe(0);
  });
  it('lehnt eine Aufnahme ohne "synthetic": true ab, auch verschachtelt', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chk-'));
    const inner = await bytes(makeZip([{ name: 'study_meta.json', data: '{"study_id":"x","synthetic":false}' }]));
    fs.writeFileSync(path.join(dir, 'single.zip'), inner);
    fs.writeFileSync(path.join(dir, 'backup.zip'), await bytes(makeZip([{ name: 'manifest.json', data: '{}' }, { name: 'recordings/x.zip', data: inner }])));
    expect(run(path.join(dir, 'single.zip'))).toBe(1);
    expect(run(path.join(dir, 'backup.zip'))).toBe(1);
  });
  it('lehnt settings.json und Backup-Container ohne "synthetic": true ab, auch verschachtelt', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chk-'));
    const real = '{"format":"hrv-settings","format_version":1,"walk":{"hr_limit_bpm":100}}';
    fs.writeFileSync(path.join(dir, 'settings.json'), real);
    expect(run(path.join(dir, 'settings.json'))).toBe(1);
    fs.writeFileSync(path.join(dir, 'settings-ok.json'), '{}'); // anderer Name: nicht geprüft
    const synthSettings = '{"format":"hrv-settings","synthetic":true}';
    const okMan = '{"format":"hrv-backup","format_version":1,"synthetic":true,"recordings":[]}';
    const onlySettings = await bytes(makeZip([{ name: 'manifest.json', data: okMan }, { name: 'settings.json', data: real }]));
    fs.writeFileSync(path.join(dir, 'nur-einstellungen.zip'), onlySettings);
    expect(run(path.join(dir, 'nur-einstellungen.zip'))).toBe(1);
    const noFlag = await bytes(makeZip([{ name: 'manifest.json', data: '{"format":"hrv-backup","format_version":1,"recordings":[]}' }, { name: 'settings.json', data: synthSettings }]));
    fs.writeFileSync(path.join(dir, 'ohne-kennzeichen.zip'), noFlag);
    expect(run(path.join(dir, 'ohne-kennzeichen.zip'))).toBe(1);
    // verschachtelt: Backup in einem ZIP
    fs.writeFileSync(path.join(dir, 'aussen.zip'), await bytes(makeZip([{ name: 'innen/backup.zip', data: noFlag }])));
    expect(run(path.join(dir, 'aussen.zip'))).toBe(1);
    const good = await bytes(makeZip([{ name: 'manifest.json', data: okMan }, { name: 'settings.json', data: synthSettings }]));
    fs.writeFileSync(path.join(dir, 'gut.zip'), good);
    expect(run(path.join(dir, 'gut.zip'))).toBe(0);
    expect(run(path.join(FIX, 'settings_beispiel.json'))).toBe(0);
  });
});
