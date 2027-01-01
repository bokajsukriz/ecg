// EKG-Export ohne persönliche Angaben: eigene Aufnahme mit „Ich spüre was“ und importierte Aufnahmen, Notiz und Datum bleiben draußen.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { auf } from './mehr.js';

test('EKGs ohne persönliche Angaben speichern', async ({ page }) => {
  const { readZip } = await import('../../docs/zip.js'), { parseRecordingZip } = await import('../../docs/analysis/parse.js');
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('./?speed=15&demo=bigem'); await expect(page.locator('#welcome-empty')).toBeVisible(); await page.setInputFiles('#welcome-file', 'tests/fixtures/synthetic/synth_backup_beispiel.zip');
  await page.click('#import-go'); await expect(page.locator('#import-body')).toContainText('Zum Verlauf', { timeout: 60000 });
  await page.click('nav [data-go="home"]'); await page.click('nav [data-go="live"]'); await page.click('[data-mode="ekg"]'); await page.click('[data-set="ekgMin"][data-val="1"]');
  await page.click('#start'); await expect(page.locator('#ekg-panel')).toBeVisible({ timeout: 15000 });
  await page.waitForTimeout(1000); await page.click('#ek-felt');
  await expect(page.locator('.ekg-head')).toBeVisible({ timeout: 60000 });
  const own = await page.evaluate(async () => {
    const { store } = window.__ekg, l = await store.allMeta(), m = l.find((x) => x.mode === 'ekg');
    await store.putMeta({ ...m, device: 'Polar H10 GEHEIM', patch: { ...m.patch, note: 'GEHEIM' } });
    return { n: l.length, ids: l.map((x) => x.id) };
  });

  await page.click('nav [data-go="more"]');
  const dl = page.waitForEvent('download'); await auf(page, '#anon-save'); await page.click('#anon-save');
  const d = await dl; expect(d.suggestedFilename()).toBe('ekg-anonym.zip');
  await expect(page.locator('#anon-status')).toContainText(`${own.n} EKGs`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.locator('.card', { has: page.locator('#anon-save') }).screenshot({ path: 'test-results/ekg-export.png' });

  const raw = fs.readFileSync(await d.path()), z = await readZip(new Uint8Array(raw)), man = JSON.parse(new TextDecoder().decode(await z.get('manifest.json').read()));
  expect(man.format).toBe('ekg-anonym'); expect(man.recordings).toHaveLength(own.n); expect(z.size).toBe(own.n + 1);
  for (const [name, f] of z) if (name !== 'manifest.json') {
    const bytes = await f.read(), inner = await readZip(bytes);
    for (const [, g] of inner) {
      const t = new TextDecoder().decode(await g.read());
      expect(t).not.toMatch(/GEHEIM|Polar|\d{4}-\d\d-\d\d/); for (const id of own.ids) expect(t).not.toContain(id);
    }
    expect((await parseRecordingZip(bytes)).ecg.ecg_uV.length).toBeGreaterThan(1000);
  }
  const first = await parseRecordingZip(await z.get('ekg-001.zip').read());
  expect(first.meta.mode).toBe('ekg'); expect(first.markers.rows.map((r) => r[2])).toEqual(['gespürt']);

  // kein Backup: Einspielen lehnt die Datei ab, statt etwas Halbes zu übernehmen
  await page.setInputFiles('#import-file', { name: 'ekg-anonym.zip', mimeType: 'application/zip', buffer: raw });
  await expect(page.locator('#import-body')).toContainText('unbekanntes Format ekg-anonym');
});
