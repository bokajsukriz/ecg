// Ende-zu-Ende: Abendabfrage, Belastungsereignis, Wochenfragebogen, Wochenverlauf und Sicherheit beim Stehtest (erfundene Werte).
import { test, expect } from '@playwright/test';

async function start(page, query = '') {
  await page.goto('./' + query);
  await page.click('#welcome-empty');
  await expect(page.locator('[data-view="home"]')).toBeVisible();
}
const entries = (page) => page.evaluate(() => window.__ekg.store.allEntries());
const q = (page, f, v) => page.click(`[data-q="${f}"][data-v="${v}"]`);
const saved = (page) => expect(page.locator('#diary-saved')).toHaveText('gespeichert', { timeout: 5000 });
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test('Abendabfrage: 0 bleibt 0, zweiter Tipp löscht, schlechter Tag, Uhrzeit, Neuladen', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await start(page);
  await page.click('nav [data-go="diary"]');
  await expect(page.locator('[data-q][aria-checked="true"]')).toHaveCount(0); // nichts vorausgefüllt
  await noOverflow(page);
  await q(page, 'q_fatigue', 0); await q(page, 'q_cognition', 7); await q(page, 'q_headache', 3); await q(page, 'q_headache', 3); await q(page, 'q_load', 'mehr');
  await saved(page);
  let [e] = await entries(page);
  expect(e).toMatchObject({ kind: 'day', q_fatigue: 0, q_cognition: 7, q_headache: null, q_dizziness: null, q_load: 'mehr', q_short: null });
  const t = e.q_time; expect(Date.now() - Date.parse(t)).toBeLessThan(60000);
  // andere Felder ändern die Uhrzeit der Abendabfrage nicht
  await page.fill('[data-d="steps"]', '3000'); await saved(page);
  await expect.poll(async () => (await entries(page))[0].steps).toBe(3000);
  expect((await entries(page))[0].q_time).toBe(t);
  await page.click('#q-short');
  await expect(page.locator('.q-more').first()).toBeHidden(); await expect(page.locator('[data-q="q_fatigue"]').first()).toBeVisible();
  await expect.poll(async () => (await entries(page))[0].q_short).toBe(1);
  await page.reload();
  await expect(page.locator('#q-short')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-q="q_fatigue"][data-v="0"]')).toHaveAttribute('aria-checked', 'true');
  // alles zurücknehmen: kein leerer Eintrag bleibt übrig
  await page.click('#q-short'); await q(page, 'q_fatigue', 0); await q(page, 'q_cognition', 7); await q(page, 'q_load', 'mehr'); await page.fill('[data-d="steps"]', '');
  await expect.poll(async () => (await entries(page)).length).toBe(0);
});

test('Belastung: eintragen, prüfen, „wieder wie vorher“, löschen; Tagebuchfelder bleiben', async ({ page }) => {
  page.on('dialog', (d) => d.accept());
  await start(page);
  await page.click('nav [data-go="diary"]');
  await page.click('#day-prev'); await expect(page.locator('#day-sub')).toHaveText('gestern');
  await page.fill('[data-d="note"]', 'bleibt');
  await page.click('#ev-new');
  await page.click('#ev-save'); await expect(page.locator('#ev-err')).toContainText('Dauer');
  await page.fill('#ev-dur', '30'); await page.click('[data-ev-type="geistig"]'); await page.click('[data-evs="ev_strength"][data-v="2"]');
  await page.click('[data-evs="ev_worse"][data-v="ja"]'); await expect(page.locator('#ev-after')).toBeVisible();
  await page.click('#ev-save'); await expect(page.locator('#ev-err')).toContainText('ab wann');
  const start0 = await page.inputValue('#ev-start');
  await page.fill('#ev-worse-at', start0.replace('T12:00', 'T11:00')); await page.click('#ev-save'); await expect(page.locator('#ev-err')).toContainText('vor dem Beginn');
  await page.fill('#ev-worse-at', start0.replace('T12:00', 'T12:20')); await page.click('#ev-save');
  await expect(page.locator('.ev-list li')).toHaveCount(1); await expect(page.locator('.ev-list')).toContainText('noch nicht wieder wie vorher');
  await expect(page.locator('[data-d="note"]')).toHaveValue('bleibt');
  // offen: auch am nächsten Tag sichtbar, dort mit einem Tipp abschließen
  await page.click('#day-next'); await expect(page.locator('#day-sub')).toHaveText('heute');
  await page.click('[data-ev-ok]'); await expect(page.locator('.ev-list')).toHaveCount(0);
  const ev = (await entries(page)).find((e) => e.kind === 'event');
  expect(ev).toMatchObject({ ev_duration_min: 30, ev_types: 'geistig', ev_strength: 2, ev_worse: 'ja' }); expect(Date.now() - Date.parse(ev.ev_recovered_at)).toBeLessThan(60000);
  await page.click('nav [data-go="history"]'); await page.click('[data-tab="tagebuch"]'); await page.click('nav [data-go="diary"]');
  await page.click('#day-prev'); await page.click('[data-ev]'); await page.click('#ev-del');
  await expect(page.locator('.ev-list')).toHaveCount(0);
  expect((await entries(page)).filter((e) => e.kind === 'event')).toHaveLength(0);
});

test('Wochenfragebogen und „Woche für Woche“ mit 7 erfundenen Wochen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await start(page);
  await page.evaluate(async () => {
    const { addDays, mondayOf, dayOf } = await import('./survey.js');
    const m = addDays(mondayOf(dayOf(Date.now())), -49);
    for (let i = 0; i < 49; i++) {
      const k = addDays(m, i), v = Math.max(0, Math.round(6 - 0.45 * Math.floor(i / 7) + ((i * 7) % 3) - 1));
      await window.__ekg.store.putEntry({ entry_id: 'day-' + k, kind: 'day', datetime: new Date(k + 'T12:00:00').toISOString(), q_fatigue: v, q_cognition: v, q_dizziness: 2, q_headache: 1, q_muscle_pain: 3, q_muscle_weakness: 1, q_crash: i % 9 === 0 ? 1 : 0, steps: 4000 + 20 * i });
    }
  });
  await page.click('nav [data-go="diary"]');
  await page.locator('.week-link button').click();
  await expect(page.locator('[data-view="week"]')).toBeVisible(); await expect(page.locator('#week-form input:checked')).toHaveCount(0);
  await expect(page.locator('.w-item')).toHaveCount(8); await noOverflow(page);
  await page.click('#week-save'); await expect(page.locator('#week-status')).toContainText('Noch keine Antwort');
  await page.check('input[name="w_talk"][value="1"]'); await page.check('input[name="w_work"][value="na"]');
  await page.click('#week-save'); await expect(page.locator('#week-status')).toContainText('6 von 8');
  await page.click('#week-save'); await expect(page.locator('[data-view="diary"]')).toBeVisible();
  await expect(page.locator('.week-link')).toContainText('ausgefüllt');
  expect((await entries(page)).find((e) => e.kind === 'week')).toMatchObject({ w_talk: 1, w_work: 'na', w_house: null });
  await page.click('nav [data-go="history"]'); await page.click('[data-tab="tagebuch"]');
  const h = page.locator('#history');
  await expect(h).toContainText('Woche für Woche'); await expect(page.locator('#wk-start')).toContainText('gegen deinen Start'); await expect(h).toContainText('Über die letzten 6 Wochen nehmen die Beschwerden ab');
  await expect(h.locator('table.wk').first().locator('tbody tr')).toHaveCount(8); await expect(h).toContainText('nicht vorgekommen'); await noOverflow(page);
  // Chat-Paket und Backup enthalten die Antworten
  const md = await page.evaluate(async () => { const b = await import('./backup.js'), z = await import('./zip.js'); const p = await b.buildChatPackage(0), f = await z.readZip(new Uint8Array(await p.blob.arrayBuffer())); return { names: [...f.keys()], t: new TextDecoder().decode(await f.get('zusammenfassung.md').read()) }; });
  expect(md.names).toContain('wochenfragebogen.csv'); expect(md.t).toContain('## Woche für Woche');
});

test('Stehtest: Regeln vor dem Start, „Ich muss mich hinlegen“ beendet sofort und gilt als auffällig', async ({ page }) => {
  await start(page, '?demo&speed=40');
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="morgen"]'); await page.click('[data-set="morningStand"][data-val="true"]');
  await page.click('#start');
  const d = page.locator('#stand-dialog');
  await expect(d).toContainText('sofort hinlegen'); await expect(d).toContainText('Nicht bei Infekt');
  await page.click('#stand-cancel'); await expect(d).toBeHidden(); await expect(page.locator('[data-view="setup"]')).toBeVisible(); // nichts gestartet
  await page.click('#start'); await d.locator('[data-stand-sym="keine"]').click(); await d.locator('[data-stand-sym="Schwindel"]').click();
  await expect(d.locator('[data-stand-sym="keine"]')).toHaveAttribute('aria-pressed', 'false');
  await page.click('#stand-go');
  await expect(page.locator('#phase')).toBeVisible(); await expect(page.locator('#stand-safe')).toBeHidden(); // im Liegen noch nicht
  await expect(page.locator('#stand-safe')).toBeVisible({ timeout: 40000 });
  await page.waitForTimeout(3000); // etwa 2 min Stehen
  await page.click('#stand-abort');
  await expect(page.locator('#lie-advice')).toContainText('Hinlegen, Beine hoch');
  await expect(page.locator('#result .lean-badge')).toHaveText('auffällig', { timeout: 60000 });
  await expect(page.locator('#result .lean')).toContainText('wegen Beschwerden beendet');
  await expect(page.locator('#lie-advice')).toBeVisible(); // bleibt stehen, auch wenn andere Meldungen kommen
  await page.click('#lie-ok'); await expect(page.locator('#lie-advice')).toBeHidden();
  await page.click('.stand-sym [data-stand-when="during"] [data-stand-sym="Schwarzwerden"]'); await page.click('[data-act="save-stand"]');
  await expect(page.locator('#result')).toContainText('Beschwerden gespeichert', { timeout: 30000 });
  await expect(page.locator('.stand-sym [data-stand-when="during"] [data-stand-sym="Schwarzwerden"]')).toHaveAttribute('aria-pressed', 'true');
  const [m] = await page.evaluate(() => window.__ekg.store.allMeta());
  expect(m.standAbort).toBe('beschwerden'); expect(m.patch).toMatchObject({ stand_symptoms_before: ['Schwindel'], stand_symptoms_during: ['Schwarzwerden'] });
  const row = await page.evaluate(async (id) => (await window.__ekg.store.getAnalysis(id)).row, m.id);
  expect(row).toMatchObject({ stehtest_abbruch: 'beschwerden', stehtest_beschwerden: 'Schwarzwerden', stehtest_beschwerden_vorher: 'Schwindel' });
  // danach wieder „nur liegend“
  await page.click('nav [data-go="home"]'); await page.click('nav [data-go="live"]'); await page.click('[data-mode="morgen"]'); await expect(page.locator('[data-set="morningStand"][data-val="false"]')).toHaveAttribute('aria-checked', 'true');
});

test('Stehtest: „Nur liegend messen“ startet ohne Stehen; allgemeine Hinweise stehen gesammelt unter „Über“', async ({ page }) => {
  await start(page, '?demo&speed=40');
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="morgen"]'); await page.click('[data-set="morningStand"][data-val="true"]'); await page.click('#start'); await page.click('#stand-lie');
  await expect(page.locator('[data-view="result"] .tiles')).toBeVisible({ timeout: 60000 });
  const [m] = await page.evaluate(() => window.__ekg.store.allMeta());
  expect(m.protocol).toBe('ruhe');
  await page.click('nav [data-go="home"]'); await page.click('nav [data-go="live"]'); await page.click('[data-mode="aktivitaet"]'); await page.click('#start'); await expect(page.locator('#walk-panel')).toBeVisible();
  for (const t of ['112', 'zweite Person', 'Brustschmerz']) await expect(page.locator('#health-notes')).toContainText(t);
});

test('„Neuer Start ab“ in den Einstellungen wird gespeichert und wirkt im Verlauf', async ({ page }) => {
  await start(page);
  await page.evaluate(async () => {
    const { addDays, mondayOf, dayOf } = await import('./survey.js'), m = addDays(mondayOf(dayOf(Date.now())), -63);
    for (let i = 0; i < 63; i++) { const k = addDays(m, i); await window.__ekg.store.putEntry({ entry_id: 'day-' + k, kind: 'day', datetime: new Date(k + 'T12:00:00').toISOString(), q_fatigue: i < 28 ? 7 : 4, q_cognition: i < 28 ? 7 : 4 }); }
  });
  const verlauf = async () => { await page.click('nav [data-go="history"]'); await page.click('[data-tab="tagebuch"]'); };
  await verlauf(); await expect(page.locator('#wk-start')).toContainText('Weniger Beschwerden als am Start');
  const from = await page.evaluate(async () => { const { addDays, mondayOf, dayOf } = await import('./survey.js'); return addDays(mondayOf(dayOf(Date.now())), -21); });
  await page.click('nav [data-go="more"]'); await page.evaluate(() => document.getElementById('open-settings').click()); const f = page.locator('[data-path="compare.start_date"]');
  await expect(f).toBeVisible();
  await f.fill(from); await f.blur(); await page.waitForTimeout(300);
  await verlauf(); await expect(page.locator('#wk-start')).toContainText('bisher 3');
  await page.reload(); await verlauf(); await expect(page.locator('#wk-start')).toContainText('bisher 3');
});
