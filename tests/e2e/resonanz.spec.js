import { test, expect } from '@playwright/test';

async function open(page, query = '?demo&speed=16') {
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./' + query); await page.click('#welcome-empty'); await expect(page.locator('[data-view="home"]')).toBeVisible();
  return errors;
}
const noOverflow = async (page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
/** Fertige Blöcke eines Tests als ausgewertete Aufnahmen (erfunden) */
const fill = (page, n, flat = false) => page.evaluate(async ([n, flat]) => {
  const { resonancePlan } = await import('./resonance.js'), { addDays, dayOf } = await import('./survey.js'), { ANALYSIS_VERSION } = await import('./analysis/auswertung.js');
  const noise = [0.05, -0.08, 0.03, 0.09, -0.04, -0.06, 0.07, -0.02];
  for (const [i, ps] of resonancePlan('demo-test').slice(0, n).entries()) {
    const day = addDays(dayOf(Date.now()), -7 + (i >> 1)), id = 'res-' + i, started = new Date(day + (i % 2 ? 'T19:00:00' : 'T08:00:00')).toISOString();
    const steps = ps.map((f, k) => ({ per_min: f, comfort: 3, swing: 10 * (flat ? 1 : 1 + Math.exp(-(((f - 5.5) / 0.8) ** 2) / 2)) * Math.exp(noise[(i * 3 + k) % 8] * (flat ? 2 : 1)) }));
    await window.__ekg.store.putMeta({ id, started, status: 'completed', protocol: 'uebung', mode: 'atemuebung', breathing: 'resonanz', duration: 480, planned: 480, patch: { posture: 'liegend' } });
    await window.__ekg.store.putAnalysis({ id, analysis_version: ANALYSIS_VERSION, resonanz: { test: 'demo-test', block: i, steps, valid: true, why: null }, row: { modus: 'atemuebung', atemuebung: 'resonanz', protocol: 'uebung', rmssd: 60, puls: 58, rohdaten: 1 } });
  }
}, [n, flat]);

test('Resonanztest: ein Block läuft durch, zählt und steht in study_meta', async ({ page }) => {
  test.setTimeout(120000); await page.setViewportSize({ width: 390, height: 1500 });
  const errors = await open(page);
  await page.click('[data-mode="atemuebung"]'); await expect(page.locator('#opts .seg')).toHaveCount(2);
  await page.click('#res-open'); await expect(page.locator('#res-body')).toContainText('Tag 1 von 4, Block 1 von 2');
  await page.click('#res-start');
  await expect(page.locator('#ms-title')).toHaveText('Resonanztest');
  await expect(page.locator('#phase')).toHaveText('Tempo 1 von 3', { timeout: 20000 });
  await expect(page.locator('#live-vals')).toBeHidden(); await expect(page.locator('#res-ask')).toBeHidden();
  await expect(page.locator('#res-ask')).toBeVisible({ timeout: 30000 }); await page.screenshot({ path: 'test-results/resonanz-messung.png' });
  const [p1, p2] = await page.evaluate(async () => { const { resonancePlan } = await import('./resonance.js'); return resonancePlan(await window.__ekg.store.getSetting('resTest'))[0]; });
  await expect(page.locator('#res-ask-q')).toHaveText(`Wie war Tempo 1, das gerade vorbei ist? Es war ${p1 > p2 ? 'schneller' : 'langsamer'} als jetzt.`);
  await page.click('[data-comfort="1"]'); await expect(page.locator('#res-ask')).toBeHidden();
  // ohne Antwort verschwindet die Frage nach 30 s Gurtzeit, lange vor dem Ende des Tempos
  await expect(page.locator('#res-ask')).toBeVisible({ timeout: 30000 }); await expect(page.locator('#res-ask')).toBeHidden({ timeout: 5000 }); await expect(page.locator('#phase')).toHaveText('Tempo 3 von 3');
  await expect(page.locator('#res-block')).toContainText('Tag 1, Block 1 zählt', { timeout: 60000 });
  const m = await page.evaluate(async () => (await window.__ekg.store.allMeta())[0]);
  expect(m).toMatchObject({ breathing: 'resonanz', status: 'completed', planned: 480 }); expect(m.pacerInhale).toBeUndefined();
  expect(m.resonance.steps).toHaveLength(3); expect(m.resonance.steps.slice(0, 2).map((s) => [s.per_min, s.comfort])).toEqual([[p1, 1], [p2, null]]);
  for (const s of m.resonance.steps) expect(Math.abs(s.end_s - s.start_s - 150)).toBeLessThan(12);
  const study = await page.evaluate(async () => { const { recordingFiles } = await import('./recfiles.js'); const f = await recordingFiles((await window.__ekg.store.allMeta())[0]); return JSON.parse(f.find((x) => x.name === 'study_meta.json').data); });
  expect(study.resonance).toEqual(m.resonance);
  // Bewertung nachtragen und ändern, auch über den Zwischenstand
  await expect(page.locator('.res-rate').nth(0).locator('[aria-checked="true"]')).toHaveText('Unangenehm');
  await page.locator('.res-rate').nth(1).getByText('Angenehm', { exact: true }).click(); await expect(page.locator('.res-rate').nth(1).locator('[aria-checked="true"]')).toHaveText('Angenehm');
  await page.locator('#res-block').screenshot({ path: 'test-results/resonanz-gefuehl.png' });
  await page.click('#res-block [data-go="resonance"]'); await expect(page.locator('#res-body')).toContainText('Tag 1 von 4, Block 2 von 2');
  const row = (p) => page.locator('.res-table tr').filter({ has: page.locator(`td:first-child:text-is("${String(p).replace('.', ',')}")`) });
  await expect(row(p1)).toContainText('unangenehm'); await expect(row(p2)).toContainText('angenehm'); await expect(row(p2)).not.toContainText('unangenehm');
  await page.click('#res-blocks summary'); await page.click('#res-blocks [data-rec]'); await page.locator('.res-rate').nth(0).getByText('Geht so').click();
  await expect(page.locator('.res-rate').nth(0).locator('[aria-checked="true"]')).toHaveText('Geht so');
  await page.click('#res-block [data-go="resonance"]'); await expect(row(p1)).toContainText('geht so'); await expect(page.locator('#res-interim')).toContainText('3 Tempi fehlen noch');
  expect(errors).toEqual([]);
});

test('Resonanztest: vorzeitig beendet zählt nicht', async ({ page }) => {
  await open(page);
  await page.click('[data-mode="atemuebung"]'); await page.click('#res-open'); await page.click('#res-start');
  await expect(page.locator('#phase')).toHaveText('Tempo 1 von 3', { timeout: 20000 }); await page.waitForTimeout(5000);
  await page.click('#stop'); await page.click('#stop-save');
  await expect(page.locator('#res-block')).toContainText('zählt nicht: vorzeitig beendet', { timeout: 30000 });
  await page.click('#res-block [data-go="resonance"]'); await expect(page.locator('#res-body')).toContainText('Tag 1 von 4, Block 1 von 2');
  // eine normale Atemübung danach ist wieder das Seufzen
  await page.click('#res-close'); await page.click('#start'); await expect(page.locator('#ms-title')).toHaveText('Atemübung'); await expect(page.locator('#live-vals')).toBeVisible();
});

test('Resonanztest: Fortschritt, Ergebnis und Tempo in der Atemübung', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const errors = await open(page, '');
  await fill(page, 5); await page.click('[data-mode="atemuebung"]'); await expect(page.locator('#res-open')).toContainText('5 von 8 Blöcken');
  await page.screenshot({ path: 'test-results/resonanz-auswahl.png' });
  await page.click('#res-open'); await expect(page.locator('#res-body')).toContainText('Tag 3 von 4, Block 2 von 2'); await expect(page.locator('#res-interim h2')).toHaveText(/^Vorn liegt gerade (5,5|6) pro Minute$/); await expect(page.locator('#res-interim .res-table tr')).toHaveCount(7);
  await noOverflow(page); await page.screenshot({ path: 'test-results/resonanz-fortschritt.png', fullPage: true });
  await fill(page, 8); await page.reload();
  await expect(page.locator('#res-head')).toHaveText('Etwa 5,5 Atemzüge pro Minute'); await noOverflow(page); await page.screenshot({ path: 'test-results/resonanz-ergebnis.png' });
  await page.click('#res-use'); await expect(page.locator('#res-body')).toContainText('läuft jetzt mit 5,5 pro Minute');
  await page.reload(); await page.click('#res-close');
  await expect(page.locator('#opts [data-set="breathPace"][aria-checked="true"]')).toHaveText('5,5 pro Minute');
  await page.screenshot({ path: 'test-results/resonanz-tempo.png' });
  await page.click('[data-set="breathStrap"][data-val="false"]'); await page.click('#start');
  await expect(page.locator('#pr-title')).toHaveText('Gleichmäßig atmen, 5,5 pro Minute'); await page.click('#pr-stop'); await page.click('#pr-back');
  // neu beginnen: Fortschritt leer, gewähltes Tempo bleibt
  await page.click('[data-mode="atemuebung"]'); await page.click('#res-open'); page.on('dialog', (d) => d.accept()); await page.click('#res-new');
  await expect(page.locator('#res-body')).toContainText('Tag 1 von 4, Block 1 von 2'); await page.click('#res-close');
  await expect(page.locator('#opts [data-set="breathPace"][aria-checked="true"]')).toHaveText('5,5 pro Minute');
  expect(errors).toEqual([]);
});

test('Resonanztest: unklar nach 4 Tagen, vorzeitig zeigen und weitermessen', async ({ page }) => {
  await open(page, ''); await fill(page, 8, true);
  await page.click('[data-mode="atemuebung"]'); await page.click('#res-open');
  await expect(page.locator('#res-body')).toContainText('noch nicht eindeutig'); await expect(page.locator('#res-body')).toContainText('Tag 5 von 6');
  await page.click('#res-show'); await expect(page.locator('#res-head')).toHaveText('Kein klarer Favorit');
  await page.click('#res-more'); await expect(page.locator('#res-start')).toBeVisible();
});
