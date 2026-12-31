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
    const steps = ps.map((f, k) => ({ per_min: f, swing: 10 * (flat ? 1 : 1 + Math.exp(-(((f - 5.5) / 0.8) ** 2) / 2)) * Math.exp(noise[(i * 3 + k) % 8] * (flat ? 2 : 1)) }));
    await window.__ekg.store.putMeta({ id, started, status: 'completed', protocol: 'uebung', mode: 'atemuebung', breathing: 'resonanz', duration: 480, planned: 480, patch: { posture: 'liegend' } });
    await window.__ekg.store.putAnalysis({ id, analysis_version: ANALYSIS_VERSION, resonanz: { test: 'demo-test', block: i, steps, valid: true, why: null }, row: { modus: 'atemuebung', atemuebung: 'resonanz', protocol: 'uebung', rmssd: 60, puls: 58, rohdaten: 1 } });
  }
}, [n, flat]);

test('Resonanztest: ein Block läuft durch, zählt und steht in study_meta', async ({ page }) => {
  test.setTimeout(120000);
  const errors = await open(page);
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="atemuebung"]'); await expect(page.locator('#res-open')).toHaveText('Tempo testen');
  await page.click('#res-open'); await expect(page.locator('#res-body')).toContainText('Tag 1 von 4, Block 1 von 2');
  await page.click('#res-start');
  await expect(page.locator('#ms-title')).toHaveText('Resonanztest');
  await expect(page.locator('#phase')).toHaveText('Tempo 1 von 3', { timeout: 20000 });
  await expect(page.locator('#live-vals')).toBeHidden();
  await expect(page.locator('#phase')).toHaveText('Tempo 2 von 3', { timeout: 30000 }); await expect(page.locator('body')).not.toContainText('Wie war'); await page.screenshot({ path: 'test-results/resonanz-messung.png' });
  await expect(page.locator('#res-block')).toContainText('Tag 1, Block 1 zählt', { timeout: 60000 });
  const m = await page.evaluate(async () => (await window.__ekg.store.allMeta())[0]);
  expect(m).toMatchObject({ breathing: 'resonanz', status: 'completed' }); expect(m.pacerInhale).toBeUndefined();
  expect(m.resonance.steps).toHaveLength(3); expect(m.resonance.steps[0]).not.toHaveProperty('comfort');
  expect(Math.abs(m.planned - 480)).toBeLessThan(19);
  for (const s of m.resonance.steps) expect(Math.abs(s.end_s - s.start_s - 150)).toBeLessThan(12);
  const study = await page.evaluate(async () => { const { recordingFiles } = await import('./recfiles.js'); const f = await recordingFiles((await window.__ekg.store.allMeta())[0]); return JSON.parse(f.find((x) => x.name === 'study_meta.json').data); });
  expect(study.resonance).toEqual(m.resonance);
  await page.click('#res-block [data-go="resonance"]'); await expect(page.locator('#res-body')).toContainText('Tag 1 von 4, Block 2 von 2'); await expect(page.locator('#res-interim')).toContainText('3 Tempi fehlen noch'); await expect(page.locator('#res-top')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Resonanztest: vorzeitig beendet zählt nicht', async ({ page }) => {
  await open(page);
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="atemuebung"]'); await page.click('#res-open'); await page.click('#res-start');
  await expect(page.locator('#phase')).toHaveText('Tempo 1 von 3', { timeout: 20000 }); await page.waitForTimeout(5000);
  await page.click('#stop'); await page.click('#stop-save');
  await expect(page.locator('#res-block')).toContainText('zählt nicht: vorzeitig beendet', { timeout: 30000 });
  await page.click('#res-block [data-go="resonance"]'); await expect(page.locator('#res-body')).toContainText('Tag 1 von 4, Block 1 von 2');
  // eine normale Atemübung danach ist wieder eine einzelne Übung
  await page.click('#res-close'); await page.click('#start'); await expect(page.locator('#ms-title')).toHaveText('Atemübung'); await expect(page.locator('#live-vals')).toBeVisible();
});

test('Resonanztest: Fortschritt, Ergebnis und Tempo in der Atemübung', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const errors = await open(page, '');
  await fill(page, 5); await page.click('nav [data-go="live"]'); await page.click('[data-mode="atemuebung"]'); await expect(page.locator('#res-open')).toContainText('Test: 5 von 8');
  await page.screenshot({ path: 'test-results/resonanz-auswahl.png' });
  await page.click('#res-open'); await expect(page.locator('#res-body')).toContainText('Tag 3 von 4, Block 2 von 2'); await expect(page.locator('#res-interim h2')).toHaveText(/^Vorn liegt gerade (5,5|6) pro Minute$/); await expect(page.locator('#res-interim .res-table tr')).toHaveCount(7);
  await expect(page.locator('#res-top tr')).toHaveCount(3); await expect(page.locator('#res-top tr').nth(1).locator('span')).toHaveCount(3); await expect(page.locator('#res-top small').first()).toHaveText(/^\d+,\d\/min$/); // zwei fertige Tage
  await noOverflow(page); await page.locator('#res-top').screenshot({ path: 'test-results/resonanz-top3.png' });
  await page.setViewportSize({ width: 340, height: 900 }); await noOverflow(page); await page.setViewportSize({ width: 390, height: 900 });
  await fill(page, 8); await page.reload();
  await expect(page.locator('#res-head')).toHaveText('Etwa 5,5 Atemzüge pro Minute'); await expect(page.locator('#res-top tr')).toHaveCount(5); await noOverflow(page); await page.screenshot({ path: 'test-results/resonanz-ergebnis.png' });
  await page.click('#res-use'); await expect(page.locator('#res-body')).toContainText('läuft jetzt mit 5,5 pro Minute');
  await page.reload(); await page.click('#res-close');
  await expect(page.locator('#bp-num')).toHaveText('5,5');
  await page.screenshot({ path: 'test-results/resonanz-tempo.png' });
  await page.click('[data-set="breathStrap"][data-val="false"]'); await page.click('#start');
  await expect(page.locator('#pr-title')).toHaveText('Langsam atmen, 5,5 pro Minute'); await page.click('#pr-stop'); await page.click('#pr-back');
  // neu beginnen: Fortschritt leer, gewähltes Tempo bleibt
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="atemuebung"]'); await page.click('#res-open'); page.on('dialog', (d) => d.accept()); await page.click('#res-new');
  await expect(page.locator('#res-body')).toContainText('Tag 1 von 4, Block 1 von 2'); await page.click('#res-close');
  await expect(page.locator('#bp-num')).toHaveText('5,5');
  expect(errors).toEqual([]);
});

test('Resonanztest: unklar nach 4 Tagen, vorzeitig zeigen und weitermessen', async ({ page }) => {
  await open(page, ''); await fill(page, 8, true);
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="atemuebung"]'); await page.click('#res-open');
  await expect(page.locator('#res-body')).toContainText('noch nicht eindeutig'); await expect(page.locator('#res-body')).toContainText('Tag 5 von 6');
  await page.click('#res-show'); await expect(page.locator('#res-head')).toHaveText('Kein klarer Favorit');
  await page.click('#res-more'); await expect(page.locator('#res-start')).toBeVisible();
});

test('Gongs bleiben im Takt, auch wenn Pakete des Gurts spät kommen oder fehlen; Tempowechsel erst nach dem Atemzug', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-06-01T10:00:00Z') });
  await page.addInitScript(() => {
    window.__gongs = [];
    const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
    window.AudioContext = class {
      currentTime = 0; destination = {};
      resume() { return Promise.resolve(); }
      createGain() { return { gain: param(), connect: (x) => x }; }
      createOscillator() {
        const o = { frequency: param(), connect: (x) => x, stop() {}, start() {
          const kind = { 392: 'in', 262: 'out', 523.25: 'ende' }[o.frequency.value], last = window.__gongs.at(-1);
          if (kind && !(last?.kind === kind && Date.now() - last.t < 5)) window.__gongs.push({ kind, t: Date.now(), pace: window.__ekg.rec?.meta.resonance.steps.at(-1)?.per_min });
        } };
        return o;
      }
    };
  });
  const run = async (s) => { for (let i = 0; i < s; i++) await page.clock.runFor(1000); };
  const click = async (sel) => { await page.locator(sel).waitFor(); await page.evaluate((x) => document.querySelector(x).click(), sel); await run(1); };
  await page.goto('./?demo'); await run(3);
  await click('#welcome-empty'); await click('nav [data-go="live"]'); await click('[data-mode="atemuebung"]'); await click('#res-open'); await click('#res-start');
  await expect(page.locator('#ms-title')).toHaveText('Resonanztest');
  // jedes siebte EKG-Paket 0,8 s später (die folgenden warten), dazu 6 s ganz ohne Daten
  await page.evaluate(() => {
    const d = window.__ekg.dev, h = d.h, t0 = Date.now(); let n = 0, free = 0;
    const gone = () => Date.now() - t0 > 60000 && Date.now() - t0 < 66000;
    d.h = { ...h, hr: (m, a) => { if (!gone()) h.hr(m, a); }, ecg: (f, a) => { if (gone()) return; free = Math.max(free, Date.now() + (++n % 7 ? 40 : 800)); setTimeout(() => h.ecg(f, a), free - Date.now()); } };
  });
  await run(500);
  const g = await page.evaluate(() => window.__gongs), paced = g.slice(0, -1);
  expect(g.at(-1).kind).toBe('ende');
  expect(new Set(paced.map((x) => x.pace)).size).toBe(3);
  expect(paced.length).toBeGreaterThan(70);
  for (let i = 1; i < paced.length; i++) {
    const a = paced[i - 1], b = paced[i];
    expect(b.kind).not.toBe(a.kind);
    expect(Math.abs((b.t - a.t) / 1000 - (a.kind === 'in' ? 24 : 36) / a.pace)).toBeLessThan(0.02);
  }
});
