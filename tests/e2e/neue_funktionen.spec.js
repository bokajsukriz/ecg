// Vormerken, Hinweis danach, Arztseite, Pulstachos mit Ersatzquelle. Alle Werte erfunden.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
test.use({ actionTimeout: 10000, viewport: { width: 390, height: 844 } });
// Attrappe der Android-App unverändert aus android_huelle.spec.js
const src = fs.readFileSync(new URL('./android_huelle.spec.js', import.meta.url), 'utf8'), fake = `(${src.slice(src.indexOf('function fakeAndroid()'), src.indexOf('\nconst A = '))})();`;
const pic = async (page, name, o = {}) => { if (process.env.BILDER) await page.screenshot({ path: `${process.env.BILDER}/${name}.png`, ...o }); };
const all = (page, kind) => page.evaluate(async (k) => (await window.__ekg.store.allEntries()).filter((e) => e.kind === k), kind);
const fits = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
test.beforeEach(async ({ page }) => {
  const now = new Date(); now.setHours(14, 30, 0, 0); await page.clock.setFixedTime(now);
  await page.goto('./'); await page.click('#welcome-empty'); await expect(page.locator('[data-view="home"]')).toBeVisible();
});

test('Vormerken: anlegen, ändern, nach dem Termin eintragen, löschen', async ({ page }) => {
  const card = page.locator('#plan-card'), sheet = page.locator('#dc-form'); await expect(card).toBeHidden();
  await page.click('[data-dc="plan"]'); await expect(sheet).toContainText('Was steht an?'); await page.click('#dc-form [data-dc="save"]'); await expect(page.locator('#dc-err')).toHaveText('Bitte eine Aktivität wählen.');
  await page.fill('#plan-time', '10:30'); await sheet.locator('[data-dc-name]').first().click(); await expect(page.locator('#plan-time')).toHaveValue('10:30'); await pic(page, 'vormerken'); await fits(page);
  const name = await sheet.locator('[data-dc-name][aria-pressed="true"]').getAttribute('data-dc-name');
  await page.click('#dc-form [data-dc="save"]'); await expect(card).toContainText('Morgen: ' + name); await expect(card).toContainText('10:30 Uhr'); expect(await all(page, 'act')).toHaveLength(0);
  // auf heute 10:30 verlegt: vorbei, also „Eintragen“
  await card.locator('button').click(); await sheet.locator('[data-dc-planday]').first().click(); await page.click('#dc-form [data-dc="save"]'); await expect(card).toContainText('Heute: ' + name); await expect(card).toContainText('Eintragen'); expect(await all(page, 'plan')).toHaveLength(1);
  await card.locator('button').click(); await expect(page.locator('#dc-start')).toHaveValue('10:30'); await sheet.locator('[data-dc-str]').last().click(); await page.click('#dc-form [data-dc="save"]');
  await expect(card).toBeHidden(); expect(await all(page, 'plan')).toHaveLength(0); expect(await all(page, 'act')).toMatchObject([{ act_name: name, act_strength: 3 }]);
});

test('Hinweis nach einem schweren Tag lässt sich ausblenden und bleibt weg', async ({ page }) => {
  await page.evaluate(async () => { const { addDays, dayOf } = await import('./survey.js'), k = addDays(dayOf(Date.now()), -1); await window.__ekg.store.putEntry({ entry_id: 'day-' + k, kind: 'day', datetime: new Date(k + 'T12:00:00').toISOString(), activities: 'Haushalt:3' }); });
  await page.reload(); await expect(page.locator('#plan-after')).toContainText('Gestern war viel. Folgen können noch kommen.');
  await page.click('[data-dc="after-hide"]'); await expect(page.locator('#plan-card')).toBeHidden(); await page.reload(); await expect(page.locator('#day-head')).toBeVisible(); await expect(page.locator('#plan-card')).toBeHidden();
});

const seed = (page) => page.evaluate(async () => {
    const { addDays, dayOf } = await import('./survey.js'), { mergeBackup } = await import('./garmin.js'), t = dayOf(Date.now()), days = [], raw = [], S = window.__ekg.store;
    for (let a = 40; a >= 0; a--) {
      const k = addDays(t, -a), bad = [4, 5, 15, 16, 24, 33].includes(a);
      days.push({ date: k, sleep_s: 27000 - a * 60, hrv: 44 + (a % 5), sleep_hr: a ? 57 + (a % 4) : null, rhr: a ? 55 + (a % 4) : null, sleep_score: 70 + (a % 9), steps: 3000 + a * 20, bb_max: 60 });
      if (a < 24 || a === 24) await S.putEntry({ entry_id: 'day-' + k, kind: 'day', datetime: new Date(k + 'T12:00:00').toISOString(), q_fatigue: bad ? 8 : 5, q_cognition: 4, q_headache: 3, q_dizziness: 2, q_orthostatic: 4, q_dyspnea: 1, q_crash: Number(bad), q_dip: 0, q_wired: 0, activities: [6, 17, 25].includes(a) ? 'Haushalt:3; Spaziergang:2' : 'Haushalt:1' });
    }
    raw.push({ key: 'puls-tag|' + t, at: 1, json: { restingHeartRate: 59, heartRateValues: [] } }, { key: 'schlaf-nacht|' + t, at: 1, json: { dailySleepDTO: { avgHeartRate: 62 } } });
    await mergeBackup({ days, raw, state: {}, info: {} });
  });

test('Android-App: fehlender Ruhe- und Nachtpuls kommt aus den Verläufen', async ({ page }) => {
  await page.addInitScript(fake); await page.reload(); await seed(page); await page.reload();
  const g = page.locator('#garmin-night'); await expect(g.locator('[data-go="value/rhr"]')).toHaveAttribute('aria-label', /^Ruhepuls 59 /); await expect(g.locator('[data-go="value/sleep_hr"]')).toHaveAttribute('aria-label', /^Nachtpuls 62 /); await expect(g).not.toContainText('Body Battery');
  await expect.poll(async () => (await all(page, 'day')).filter((e) => e.garmin_night_hrv_ms != null).length).toBe(41); await page.reload(); // Nacht-HRV steht erst nach dem Übertrag ins Tagebuch mit Bereich da
  await expect(g.locator('.gz').first()).toHaveAttribute('aria-label', /^Nacht-HRV 44 ms, .*üblich/); await pic(page, 'tachos'); await fits(page);
  await page.setViewportSize({ width: 320, height: 700 }); await fits(page); await pic(page, 'tachos-320');
});

test('Arztseite: Angaben bleiben, Datei passt auf ein Blatt', async ({ page }) => {
  await seed(page); await page.reload(); await expect(page.locator('#day-head')).toBeVisible();
  await page.evaluate(() => { location.hash = 'more'; }); await page.click('#doc-export summary');
  await page.fill('#doc-since', '2026-11-02'); await page.fill('#doc-symptoms', 'Schnell erschöpft, Schwindel im Stehen'); await page.fill('#doc-questions', 'Welche Untersuchungen sind sinnvoll?\nWas hilft beim Stehen?'); await page.locator('#doc-questions').blur();
  await page.locator('#doc-export').scrollIntoViewIfNeeded(); await pic(page, 'arzt-eingabe'); await fits(page);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#doc-save')]), html = fs.readFileSync(await dl.path(), 'utf8');
  expect(dl.suggestedFilename()).toBe('arzttermin-uebersicht.html'); expect(html).toContain('Welche Untersuchungen'); expect(html).toContain('Haushalt (schwer)');
  await page.reload(); await page.click('#doc-export summary').catch(() => {}); await expect(page.locator('#doc-symptoms')).toHaveValue('Schnell erschöpft, Schwindel im Stehen'); await expect(page.locator('#ki-since')).toHaveValue('2026-11-02');
  const p2 = await page.context().newPage(); await p2.setContent(html); await pic(p2, 'arztseite', { fullPage: true });
  const pdf = await p2.pdf({ preferCSSPageSize: true }); if (process.env.BILDER) fs.writeFileSync(`${process.env.BILDER}/arztseite.pdf`, pdf); expect(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
});
