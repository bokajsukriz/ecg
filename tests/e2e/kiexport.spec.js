// Datei für die KI-Auswertung: Freitext, Namen und Datum nur auf Wunsch, Wahl gilt nur einmal. Alle Werte erfunden.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { auf } from './mehr.js';

const open = async (page) => {
  await page.setViewportSize({ width: 360, height: 780 }); await page.clock.setFixedTime(new Date('2026-03-20T19:00:00'));
  await page.goto('./'); await page.click('#welcome-empty'); await expect(page.locator('[data-view="home"]')).toBeVisible();
};
const more = async (page) => { await page.click('nav [data-go="more"]'); await auf(page, '#ki-save'); };
const noScroll = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

test('Leere App: Hinweis statt Datei', async ({ page }) => {
  await open(page); await more(page); await page.click('#ki-save');
  await expect(page.locator('#ki-status')).toHaveText('In diesem Zeitraum ist noch nichts gespeichert.');
});

test('Textdatei für die KI speichern', async ({ page }) => {
  await open(page);
  await page.evaluate(async () => {
    const { addDays } = await import('./survey.js');
    for (let a = 39; a >= 0; a--) {
      const k = addDays('2026-03-20', -a);
      await window.__ekg.store.putEntry({ kind: 'day', entry_id: `day-${k}`, datetime: `${k}T18:00:00.000Z`, wellbeing_0_10: 3 + (a % 5), q_fatigue: 2 + (a % 6), q_crash: a % 13 === 5 ? 1 : 0, note: 'GEHEIM', activities: 'GEHEIM Anna:2; Haushalt:1' });
    }
  });
  await more(page);
  const save = async () => { const dl = page.waitForEvent('download'); await page.click('#ki-save'); const d = await dl; expect(d.suggestedFilename()).toBe('paispace-ki-auswertung.txt'); return fs.readFileSync(await d.path(), 'utf8'); };
  const text = await save();
  for (const s of ['## Auftrag', '## K1', '## T1 Tage']) expect(text).toContain(s);
  expect(text).not.toMatch(/GEHEIM|20\d\d-/);
  await expect(page.locator('#ki-status')).toContainText('40 Tage'); await noScroll(page);

  await page.fill('#ki-about', 'Erfundener Hintergrund'); await page.fill('#ki-since', '2026-03-10'); await page.locator('#ki-since').blur();
  const bg = await save(); expect(bg).toContain('Erfundener Hintergrund'); expect(bg).toContain('Krank seit: Tag -10.'); expect(bg).not.toMatch(/20\d\d-/);
  await page.check('#ki-notes'); await page.check('#ki-dates');
  const full = await save();
  expect(full).toContain('GEHEIM'); expect(full).toContain('2026-03-20'); expect(full).not.toContain('Anna'); await noScroll(page);

  await page.reload(); await more(page); await expect(page.locator('#ki-about')).toHaveValue('Erfundener Hintergrund'); await expect(page.locator('#ki-since')).toHaveValue('2026-03-10'); await expect(page.locator('#ki-export input[type=checkbox]')).toHaveCount(4);
  await expect(page.locator('#ki-export input:checked')).toHaveCount(0);
});

test('Android-App: Garmin-Daten und Bildschirmzeit, App-Namen nur auf Wunsch', async ({ page }) => {
  await page.addInitScript(() => { // nur so viel „EkgNative“, wie „Speichern unter“ braucht
    const saved = window.__saved = {}, open = {}; let h = 0;
    window.EkgNative = { call(id, method, args) {
      setTimeout(() => {
        const a = JSON.parse(args); let v = null;
        if (method === 'garmin.status') v = { key: false };
        if (method === 'usage.status') v = { supported: true, granted: false };
        if (method === 'file.open') open[v = ++h] = { name: a.name, text: '' };
        if (method === 'file.write') open[a.h].text += atob(a.v);
        if (method === 'file.close') saved[open[a.h].name] = new TextDecoder().decode(Uint8Array.from(open[a.h].text, (c) => c.charCodeAt(0)));
        window.ekgNative._answer(id, true, v);
      });
    } };
  });
  await open(page);
  await page.evaluate(async () => {
    const { addDays } = await import('./survey.js'), { timeAt } = await import('./daycurve.js'), { mergeBackup } = await import('./garmin.js'), S = await import('./screentime.js'), raw = [], days = [], screen = [];
    for (let a = 10; a >= 1; a--) {
      const k = addDays('2026-03-20', -a);
      raw.push({ key: `puls-tag|${k}`, from: k, to: k, at: 1, json: { heartRateValues: Array.from({ length: 720 }, (_, i) => [timeAt(k, i * 2), i < 215 || i > 690 ? 57 : 74]) } });
      days.push({ date: k, sleep_s: 27000 });
      screen.push({ date: k, at: timeAt(addDays(k, 1), 600), seg: [[36000, 3600, 'org.example.lesen']] });
    }
    await mergeBackup({ days, raw, state: {}, info: {} }); await S.merge({ days: screen, apps: { 'org.example.lesen': 'Erfundenes Lesen' } });
  });
  await more(page);
  const save = async () => { await page.evaluate(() => { delete window.__saved['paispace-ki-auswertung.txt']; }); await page.click('#ki-save'); await expect.poll(() => page.evaluate(() => Object.keys(window.__saved))).toContain('paispace-ki-auswertung.txt'); return page.evaluate(() => window.__saved['paispace-ki-auswertung.txt']); };
  const text = await save();
  for (const s of ['schlaf_h', 'handy_min', '## T2 Puls je Stunde']) expect(text).toContain(s);
  expect(text).not.toMatch(/Erfundenes Lesen|org\.example|20\d\d-/);
  await page.check('#ki-apps'); expect(await save()).toContain('Erfundenes Lesen'); await noScroll(page);
});
