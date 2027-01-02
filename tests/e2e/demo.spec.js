// Ende-zu-Ende-Tests der App mit Demo-Gurt und rein synthetischen Daten.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseRecordingZip } from '../../docs/analysis/parse.js';
import { auf } from './mehr.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const FIX = path.join(here, '..', 'fixtures', 'synthetic');

/** Werte aus der App (IndexedDB) lesen */
const metas = (page) => page.evaluate(() => window.__ekg.store.allMeta());
const analysis = (page, id) => page.evaluate((i) => window.__ekg.store.getAnalysis(i), id);

async function emptyStart(page, query = '') {
  await page.goto('./' + query);
  await expect(page.locator('[data-view="welcome"]')).toBeVisible();
  await page.click('#welcome-empty');
  await expect(page.locator('[data-view="home"]')).toBeVisible();
}

test('Kennzeichnung „Kein Medizinprodukt“', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('footer')).not.toContainText('112');
  await expect(page.locator('footer')).toContainText('Kein Medizinprodukt');
});

test('Erster Start: Backup einspielen, auswerten, Verlauf zeigen', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('[data-view="welcome"]')).toBeVisible();
  await page.setInputFiles('#welcome-file', path.join(FIX, 'synth_backup_beispiel.zip'));
  await expect(page.locator('#import-body table').first()).toBeVisible();
  await expect(page.locator('#import-body')).toContainText('Aufnahmen mit Rohdaten');
  await page.click('#import-go');
  await expect(page.locator('#import-body')).toContainText('Zum Verlauf', { timeout: 60000 });
  await page.click('#import-body [data-go="history"]');
  await expect(page.locator('[data-view="history"]')).toBeVisible();
  await page.click('[data-tab="morgen"]'); // zuerst offen ist der Überblick
  await expect(page.locator('#history table tr').nth(1)).toBeVisible();
  // Original-ZIPs unverändert gespeichert, Auswertungen vorhanden
  const ms = await metas(page);
  expect(ms.length).toBeGreaterThan(0);
  for (const m of ms) {
    expect(m.kind).toBe('import');
    const a = await analysis(page, m.id);
    expect(a.error ?? null).toBeNull();
    expect(a.analysis_version).toBeTruthy();
  }
  // Zweiter Import derselben Datei: nichts Neues
  await page.goto('./#more');
  await page.setInputFiles('#import-file', path.join(FIX, 'synth_backup_beispiel.zip'));
  await expect(page.locator('#import-go')).toBeDisabled();
});

/** Blutdruck-Walze auf einen Wert ziehen (scrollt wie der Finger) */
const wheel = async (page, id, v) => {
  await page.evaluate(([i, x]) => { const el = document.getElementById(i); el.scrollTop = (x - Number(el.dataset.lo)) * 44; }, [id, v]);
  await expect(page.locator('#' + id)).toHaveAttribute('data-value', String(v));
};
/** warten, bis im Demo-Gurt so viele Minuten gegangen sind */
const walked = (page, min) => expect.poll(async () => Number((await page.locator('#countdown').textContent()).split(':')[0]), { timeout: 90000 }).toBeGreaterThanOrEqual(min);
/** Aktivität starten: 'spaziergang' oder 'offen' */
const startActivity = async (page, kind = 'spaziergang') => { await page.click('nav [data-go="live"]'); await page.click('[data-mode="aktivitaet"]'); await opt(page, 'actKind', kind); await page.click('#start'); };
const opt = (page, key, val) => page.click(`[data-set="${key}"][data-val="${val}"]`);
/** Stehtest starten: die Sicherheitsregeln stehen immer davor */
const startStand = async (page) => { await page.click('#start'); await expect(page.locator('#stand-dialog')).toContainText('sofort hinlegen'); await page.click('#stand-go'); };

test('Ruhemessung mit Demo-Gurt (PAC/PVC): Ergebniskarte, Einordnung, Abtastrate', async ({ page }) => {
  await emptyStart(page, '?speed=40&demo=pac,pvc');
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="ruhe"]');
  await expect(page.locator('#phase')).toContainText('Einschwingen');
  await expect(page.locator('[data-view="result"] .tiles')).toBeVisible({ timeout: 60000 });
  await expect(page.locator('#result')).toContainText('Extraschl');
  const [m] = await metas(page);
  expect(m.protocol).toBe('ruhe');
  expect(m.mode).toBe('ruhe');
  expect(m.status).not.toBe('recording');
  expect(m.fsEst).toBeGreaterThan(129.5);
  expect(m.fsEst).toBeLessThan(130);
  const a = await analysis(page, m.id);
  const kinds = a.ecto_rows.map((r) => r.kind).filter(Boolean);
  expect(kinds).toContain('vorhof');
  expect(kinds).toContain('kammer');
  expect(a.row.modus).toBe('ruhe');
  // Einzelexport enthält die ergänzten Felder
  const study = await page.evaluate(async (id) => {
    const { recordingFiles } = await import('/recfiles.js');
    const meta = await window.__ekg.store.getMeta(id);
    const f = (await recordingFiles(meta)).find((x) => x.name === 'study_meta.json');
    return JSON.parse(typeof f.data === 'string' ? f.data : new TextDecoder().decode(f.data));
  }, m.id);
  expect(study.protocol).toBe('ruhe');
  expect(study.mode).toBe('ruhe');
  expect(study.posture).toBe('liegend');
  expect(study.settle_seconds).toBe(60);
  expect(study.synthetic).toBe(true);
  expect(study.ecg_sampling_rate_hz).toBe(130);
  expect(study.ecg_sampling_rate_estimated_hz).toBeCloseTo(129.75, 1);
});

test('Morgen mit Stehtest: Aufsteh-Signal, stand_at_seconds, Anstieg', async ({ page }) => {
  await emptyStart(page, '?demo&speed=40');
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="morgen"]');
  await opt(page, 'morningStand', 'true');
  await startStand(page);
  // Liste aller Empfehlungen ist von Anfang an da, die aktuelle hervorgehoben
  await expect(page.locator('#bp-list li')).toHaveCount(7);
  await expect(page.locator('#bp-next')).toContainText('Nächste Empfehlung');
  // Empfehlung → „Gemessen“ (Marker) → Wert eintragen. Liegend Anfang: Vorgabe 120/80, eingetragen 120/80 → 122/78
  await expect(page.locator('#bp-panel')).toBeVisible({ timeout: 30000 });
  await expect(page.locator('#bp-label')).toHaveText('liegend, Anfang');
  await expect(page.locator('#bp-step2')).toBeHidden(); // ohne „Gemessen“ keine Eingabe
  await expect(page.locator('#bp-list li.now')).toContainText('liegend, Anfang');
  await page.click('#bp-done');
  await expect(page.locator('#bp-sys')).toHaveAttribute('data-value', '120');
  await expect(page.locator('#bp-dia')).toHaveAttribute('data-value', '80');
  await wheel(page, 'bp-sys', 122); await wheel(page, 'bp-dia', 78);
  await page.click('#bp-save');
  await expect(page.locator('#bp-entry')).toBeHidden();
  await expect(page.locator('#bp-list li.done')).toContainText('122/78');
  // liegend Ende: 118/76 (Vorgabe ist der zuletzt eingetragene Wert 122/78)
  await expect(page.locator('#bp-label')).toHaveText('liegend, Ende', { timeout: 30000 });
  await page.click('#bp-done');
  await expect(page.locator('#bp-sys')).toHaveAttribute('data-value', '122');
  await wheel(page, 'bp-sys', 118); await wheel(page, 'bp-dia', 76);
  await page.click('#bp-save');
  await expect(page.locator('#stand-signal')).toBeVisible({ timeout: 30000 });
  // 1 min Stehen: 110/72; 3 min: nicht gemessen (Auslassen); 5 min: 96/68
  await expect(page.locator('#bp-label')).toHaveText('nach 1 min Stehen', { timeout: 30000 });
  await page.click('#bp-done');
  await wheel(page, 'bp-sys', 110); await wheel(page, 'bp-dia', 72);
  await page.click('#bp-save');
  await expect(page.locator('#bp-label')).toHaveText('nach 3 min Stehen', { timeout: 30000 });
  await page.click('#bp-skip');
  await expect(page.locator('#bp-label')).toHaveText('nach 5 min Stehen', { timeout: 30000 });
  await page.click('#bp-done');
  await wheel(page, 'bp-sys', 96); await wheel(page, 'bp-dia', 68);
  await page.click('#bp-save');
  await expect(page.locator('#bp-label')).toHaveText('nach 7 min Stehen', { timeout: 30000 });
  await expect(page.locator('[data-view="result"] .tiles')).toBeVisible({ timeout: 120000 });
  await expect(page.locator('#result')).toContainText('Anstieg im Stehtest');
  await expect(page.locator('#result')).toContainText('Blutdruck im Stehtest');
  await expect(page.locator('#result .bp-table')).toContainText('122/78');
  await expect(page.locator('#result .bp-table')).toContainText('118/76');
  await expect(page.locator('#result .bp-table')).toContainText('96/68');
  // nur ein Wert knapp über der Schwelle (118 → 96): möglich, nicht „auffällig“
  await expect(page.locator('#result')).toContainText('Möglicher Blutdruckabfall');
  await expect(page.locator('#result .lean-badge')).toHaveText('bitte wiederholen');
  const [m] = await metas(page);
  expect(m.bp.map((b) => b.min)).toEqual([-1, 0, 1, 5]);
  expect(m.markers).toBeGreaterThanOrEqual(5); // Aufstehen + je ein Marker „Blutdruck …“ für die 4 gemessenen Werte
  expect(m.planned).toBe(60 + 300 + 600);
  expect(m.protocol).toBe('stehtest');
  expect(m.mode).toBe('morgen');
  expect(m.patch.posture).toBe('liegend');
  // 60 s Einschwingen + 5 min Liegen; RR-Achse beginnt etwas später als die Aufnahme
  expect(m.standAt).toBeGreaterThan(340);
  expect(m.standAt).toBeLessThan(370); // 360 s plus ein Anzeigetakt (200 ms sind bei 40-facher Geschwindigkeit 8 s)
  const a = await analysis(page, m.id);
  expect(a.stand).toBeTruthy();
  // Verlauf: Tab „Morgen“ zeigt die Messung, Tab „Ruhe“ nicht
  await page.goto('./#history');
  await page.click('[data-tab="morgen"]');
  await expect(page.locator('#history table')).toContainText('Morgen + Stehtest');
  await page.click('[data-tab="ruhe"]');
  await expect(page.locator('#history')).toContainText('Noch keine Messungen');
});

test('Einschwingen überspringen und Hintergrund-Ereignis', async ({ page }) => {
  await emptyStart(page, '?demo&speed=20');
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="ruhe"]');
  await expect(page.locator('#skip-settle')).toBeVisible();
  await page.waitForTimeout(500);
  await page.click('#skip-settle');
  await expect(page.locator('#phase')).not.toContainText('Einschwingen', { timeout: 5000 });
  await page.evaluate(() => {
    const set = (v) => Object.defineProperty(document, 'visibilityState', { get: () => v, configurable: true });
    set('hidden'); document.dispatchEvent(new Event('visibilitychange'));
    set('visible'); document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.locator('#alert')).toBeVisible();
  await expect(page.locator('[data-view="result"] .tiles')).toBeVisible({ timeout: 60000 });
  const [m] = await metas(page);
  expect(m.background.length).toBeGreaterThan(0);
  expect(m.settleSkipped).toBe(true);
  expect(m.settle).toBeLessThan(30);
  const rec = await parseRecordingZip(new Uint8Array(await page.evaluate(async (id) => Array.from(await window.__ekg.recordingZipBytes(await window.__ekg.store.getMeta(id))), m.id)));
  expect(rec.meta.settle_skipped).toBe(true);
});

test('Atemübung zyklisches Seufzen: 1 min Ausgangswert ohne Takt, dann Taktgeber, Puls-Hub, eigener Verlauf', async ({ page }) => {
  await emptyStart(page, '?demo&speed=40');
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="atemuebung"]');
  await expect(page.locator('#opts [data-set]')).toHaveText(['Langsam atmen', 'Zyklisch seufzen', '5 min', '10 min', '15 min', '20 min', 'Mit Gurt', 'Ohne Gurt']);
  await expect(page.locator('#strap')).toBeHidden(); // „Starten“ verbindet von selbst
  await opt(page, 'breathPace', 'seufzen'); await opt(page, 'breathDur', '5');
  await page.click('#start');
  await expect(page.locator('#pacer')).toBeVisible();
  // erst Ausgangswert: Taktgeber aus
  await expect(page.locator('#pacer-txt')).toHaveText('normal atmen');
  await expect(page.locator('#lv-rmssd-box')).toBeVisible();
  await expect(page.locator('#pacer-txt')).toHaveText(/einatmen|ausatmen/, { timeout: 15000 });
  await expect(page.locator('#lv-hub-box')).toBeVisible();
  // neuer Abschnitt ab Taktstart: erst sammeln, dann Sitzung groß und letzte 60 s klein mit Verlauf; der Ausgangswert bleibt stehen
  await expect(page.locator('#lv-note')).toHaveText(/^sammelt … noch \d+ s$/);
  await expect(page.locator('#lv-first')).toHaveText(/^· vorher \d+$/);
  await expect(page.locator('#lv-rmssd')).toHaveText(/^\d+$/, { timeout: 15000 });
  await expect(page.locator('#lv-note')).toHaveText('Sitzung');
  await expect(page.locator('#lv-rmssd60')).toHaveText(/^letzte 60 s: \d+ ms$/);
  await expect(page.locator('#lv-rmssd-c svg')).toBeVisible();
  await page.waitForTimeout(1500); await page.screenshot({ path: 'test-results/live-atemuebung.png', fullPage: true });
  // Ergebnis: eine Aussage mit einem Punkt je Atemzug, ein Tipp, Puls vorher und während; der Rest ist eingeklappt
  await expect(page.locator('#br-say h2')).toHaveText('Gut im Takt', { timeout: 60000 });
  expect([33, 34]).toContain(await page.locator('.br-dots circle').count()); // 34 Atemzüge; im Zeitraffer fehlt am Ende manchmal einer
  await expect(page.locator('.br-tip')).toContainText('Genau so weitermachen.');
  await expect(page.locator('.br-pulse')).toContainText(/vorher\d+.*während\d+/);
  await expect(page.locator('#result [data-act="report"]')).toBeHidden();
  await page.click('#br-share summary'); await expect(page.locator('#result [data-act="report"]')).toBeVisible();
  await page.click('#br-values summary'); await expect(page.locator('#br-values')).toContainText('Steigt beim langsamen Atmen von selbst');
  const [m] = await metas(page);
  expect(m.mode).toBe('atemuebung');
  expect(m.breathing).toBe('seufzen');
  expect(m.patch.posture).toBe('liegend');
  expect(m.duration).toBeGreaterThan(355); // 60 s Ausgangswert + 5 min Takt
  expect(m.duration).toBeLessThan(370);
  expect(m.pacerStart).toBeGreaterThan(58);
  expect(m.pacerStart).toBeLessThan(64);
  const a = await analysis(page, m.id);
  expect(a.hub.during).toBeGreaterThan(a.hub.before);
  expect(a.row.puls_hub_takt).toBeGreaterThan(0);
  const zip = await page.evaluate(async (id) => Array.from(await window.__ekg.recordingZipBytes(await window.__ekg.store.getMeta(id))), m.id);
  const rec = await parseRecordingZip(new Uint8Array(zip));
  expect(rec.meta.pacer_inhale_s).toBe(3);
  expect(rec.meta.pacer_exhale_s).toBe(6);
  expect(rec.meta.pacer_start_seconds).toBe(m.pacerStart);
  expect(rec.meta.posture).toBeTruthy();
  expect(rec.markers.rows.map((r) => r[rec.markers.header.indexOf('label')])).toContain('takt_start');
  await page.goto('./#history');
  await page.click('[data-tab="atemuebung"]');
  await expect(page.locator('#history')).toContainText('Zyklisches Seufzen');
  await expect(page.locator('#history')).toContainText('Hub im Takt');
});

test('Atemübung mit Gurt: Pulskurve als drittes Atembild, bleibt gemerkt', async ({ page }) => {
  await emptyStart(page, '?demo&speed=4');
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="atemuebung"]'); await opt(page, 'breathDur', '5'); await page.click('#start');
  await expect(page.locator('#pacer .art-dots i')).toHaveCount(3);
  await page.click('#pacer'); await expect(page.locator('#pacer-dot .trunk')).toBeAttached();
  await page.click('#pacer'); await expect(page.locator('#pacer-dot .pu')).toBeVisible();
  expect(await page.evaluate(() => window.__ekg.store.getSetting('breathArt'))).toBe('puls');
  await expect(page.locator('.pu-v')).toHaveText(/^\d{2,3}$/);
  await expect(page.locator('.pu-in')).toHaveCount(0); // Ausgangswert: noch kein Takt
  await expect(page.locator('#pacer-txt')).toHaveText('einatmen', { timeout: 25000 });
  await expect(page.locator('.pu .bw-d')).toBeAttached(); await expect(page.locator('.pu-in').first()).toBeAttached();
  const d = await page.getAttribute('.pu .lc-line', 'd'); await expect.poll(() => page.getAttribute('.pu .lc-line', 'd')).not.toBe(d);
  await page.click('#pacer'); await expect(page.locator('#pacer-dot .leaf')).toBeAttached(); await expect(page.locator('.pu')).toHaveCount(0);
});

test('Einstellungen: Voreinstellung, Ändern, Export, Import mit Vergleich, Backup enthält settings.json', async ({ page }) => {
  const { readZip } = await import('../../docs/zip.js');
  await emptyStart(page);
  await page.click('nav [data-go="more"]');
  await auf(page, '#open-settings'); await page.click('#open-settings');
  await expect(page.locator('#settings-form')).toContainText('Voreinstellung: 0,75');
  await expect(page.locator('#ref-info')).toContainText('kein Vergleich');
  // erfundene Werte (keine persönlichen)
  await page.selectOption('#pf-rest_reference-posture', 'liegend');
  for (const [id, v] of [['rest_reference-ln_rmssd_mean', '3.6'], ['rest_reference-ln_rmssd_sd', '0.15'], ['rest_reference-hr_bpm', '62'], ['rest_reference-hr_sd', '2']]) {
    await page.fill('#pf-' + id, v);
    await page.locator('#pf-' + id).dispatchEvent('change');
    await expect(page.locator('#pf-' + id)).toHaveValue(v);
  }
  await expect(page.locator('#ref-info')).toContainText('Startwert aus den Einstellungen');
  // Tippen im nächsten Feld, während das vorige noch gespeichert wird: die Eingabe bleibt stehen
  await page.evaluate(() => { const a = document.getElementById('pf-rest_reference-hr_sd'), b = document.getElementById('pf-rest_reference-n'); a.value = '3'; a.dispatchEvent(new Event('change', { bubbles: true })); b.focus(); b.value = '7'; });
  await page.waitForFunction(async () => (await window.__ekg.store.getSetting('prefs'))?.rest_reference?.hr_sd === 3);
  await expect(page.locator('#pf-rest_reference-n')).toHaveValue('7'); await expect(page.locator('#pf-rest_reference-n')).toBeFocused();
  await page.fill('#pf-rest_reference-n', ''); await page.fill('#pf-rest_reference-hr_sd', '2'); await page.locator('#pf-rest_reference-hr_sd').dispatchEvent('change');
  await page.waitForFunction(async () => (await window.__ekg.store.getSetting('prefs'))?.rest_reference?.hr_sd === 2);
  // zurück auf Voreinstellung
  await page.fill('#pf-walk-alpha1_threshold', '0.8');
  await page.locator('#pf-walk-alpha1_threshold').dispatchEvent('change');
  await expect(page.locator('#pf-walk-alpha1_threshold')).toHaveValue('0.8');
  await page.click('[data-reset="walk.alpha1_threshold"]');
  await expect(page.locator('#pf-walk-alpha1_threshold')).toHaveValue('');
  // Export
  const dl = page.waitForEvent('download');
  await page.click('#settings-export');
  const d = await dl;
  expect(d.suggestedFilename()).toBe('settings.json');
  const js = JSON.parse(fs.readFileSync(await d.path(), 'utf8'));
  expect(js.format).toBe('hrv-settings');
  expect(js.format_version).toBe(1);
  expect(js.rest_reference.ln_rmssd_mean).toBe(3.6);
  expect(js.walk.alpha1_threshold).toBeNull();
  // Import einer geänderten Datei: Vergleich alt → neu im Bestätigungsdialog
  js.night_hrv_reference.low_ms = 40;
  let dialogText = '';
  page.once('dialog', (dlg) => { dialogText = dlg.message(); dlg.accept(); });
  await page.setInputFiles('#settings-file', { name: 'settings.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(js)) });
  await expect(page.locator('#pf-night_hrv_reference-low_ms')).toHaveValue('40');
  expect(dialogText).toContain('leer → 40');
  // Vollbackup enthält settings.json (Manifest-Schlüssel settings)
  await page.click('nav [data-go="more"]');
  const bl = page.waitForEvent('download');
  await auf(page, '#full-backup'); await page.click('#full-backup');
  const z = await readZip(new Uint8Array(fs.readFileSync(await (await bl).path())));
  const man = JSON.parse(new TextDecoder().decode(await z.get('manifest.json').read()));
  expect(man.settings).toBe('settings.json');
  const st = JSON.parse(new TextDecoder().decode(await z.get('settings.json').read()));
  expect(st.format).toBe('hrv-settings');
  expect(st.night_hrv_reference.low_ms).toBe(40);
});

test('Import: Einstellungen getrennt bestätigen; reiner Einstellungs-Container; alter Container ohne settings.json', async ({ page }) => {
  const { readZip, makeZip } = await import('../../docs/zip.js');
  await emptyStart(page);
  // 1) Backup mit Aufnahmen und Einstellungen: nur Aufnahmen übernehmen → Einstellungen bleiben leer
  await page.click('nav [data-go="more"]');
  await page.setInputFiles('#import-file', path.join(FIX, 'synth_backup_beispiel.zip'));
  await expect(page.locator('#import-prefs')).toContainText('Einstellungen');
  await expect(page.locator('#import-prefs table')).toContainText('bisher');
  await page.click('#import-go');
  await expect(page.locator('#import-body')).toContainText('Zum Verlauf', { timeout: 60000 });
  let P = await page.evaluate(() => window.__ekg.store.getSetting('prefs'));
  expect(P?.rest_reference?.ln_rmssd_mean ?? null).toBeNull();
  // 2) reiner Einstellungs-Container (nur settings.json als Datei)
  const src = await readZip(new Uint8Array(fs.readFileSync(path.join(FIX, 'synth_backup_beispiel.zip'))));
  const settingsBytes = new Uint8Array(await src.get('settings.json').read());
  await page.click('nav [data-go="more"]');
  await page.setInputFiles('#import-file', { name: 'settings.json', mimeType: 'application/json', buffer: Buffer.from(settingsBytes) });
  await expect(page.locator('#import-prefs')).toBeVisible();
  await page.click('#import-prefs-go');
  await expect(page.locator('#import-prefs')).toContainText('übernommen');
  P = await page.evaluate(() => window.__ekg.store.getSetting('prefs'));
  const want = JSON.parse(new TextDecoder().decode(settingsBytes));
  expect(P.rest_reference.ln_rmssd_mean).toBe(want.rest_reference.ln_rmssd_mean);
  expect(P.x_unbekannt).toEqual(want.x_unbekannt); // unbekannte Schlüssel bleiben
  // 3) alter Container ohne settings.json bleibt importierbar
  const files = [];
  for (const [n, e] of src) if (n !== 'settings.json') {
    let data = new Uint8Array(await e.read());
    if (n === 'manifest.json') { const mj = JSON.parse(new TextDecoder().decode(data)); delete mj.settings; data = new TextEncoder().encode(JSON.stringify(mj)); }
    files.push({ name: n, data });
  }
  const old = makeZip(files);
  const p2 = await page.context().browser().newContext().then((c) => c.newPage());
  await p2.goto('./');
  await expect(p2.locator('[data-view="welcome"]')).toBeVisible(); // erst wenn die App geladen ist, hängt der Datei-Handler
  await p2.setInputFiles('#welcome-file', { name: 'alt.zip', mimeType: 'application/zip', buffer: Buffer.from(await old.arrayBuffer()) });
  await expect(p2.locator('#import-prefs')).toBeEmpty();
  await p2.click('#import-go');
  await expect(p2.locator('#import-body')).toContainText('Zum Verlauf', { timeout: 60000 });
  await p2.context().close();
});

test('Tageshinweis nach Ruhemessung mit Startwert aus den Einstellungen', async ({ page }) => {
  await emptyStart(page, '?demo&speed=40');
  await page.evaluate(() => window.__ekg.store.setSetting('prefs', { format: 'hrv-settings', format_version: 1, synthetic: true,
    rest_reference: { posture: 'liegend', ln_rmssd_mean: 3.6, ln_rmssd_sd: 0.15, hr_bpm: 62, hr_sd: 2, n: 20, source: 'erfunden' } }));
  await page.reload();
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="ruhe"]');
  await expect(page.locator('[data-view="result"] .tiles')).toBeVisible({ timeout: 90000 });
  await expect(page.locator('#result .day-hint')).toContainText('Tageshinweis');
  await page.click('nav [data-go="live"]'); 
  await expect(page.locator('#recent-card')).toBeVisible();
  await expect(page.locator('[data-view="live"]')).not.toContainText('Tageshinweis');
});

test('Tagebuch: Symptome und Aktivitäten in Stufen, Tage nachtragen per Wischen', async ({ page }) => {
  await emptyStart(page);
  await page.click('nav [data-go="diary"]');
  await expect(page.locator('#day-sub')).toContainText('heute');
  await expect(page.locator('#day-next')).toBeDisabled();
  // Vortag per Wischen nach rechts
  const box = await page.locator('#diary-card').boundingBox();
  await page.locator('#diary-card').dispatchEvent('touchstart', { touches: [{ identifier: 1, clientX: box.x + 40, clientY: box.y + 60 }], changedTouches: [{ identifier: 1, clientX: box.x + 40, clientY: box.y + 60 }] });
  await page.locator('#diary-card').dispatchEvent('touchend', { touches: [], changedTouches: [{ identifier: 1, clientX: box.x + 240, clientY: box.y + 70 }] });
  await expect(page.locator('#day-sub')).toContainText('gestern');
  await page.click('[data-wb="6"]');
  const sym = page.locator('[data-kind="sym"][data-name="Herzrasen"]');
  await sym.click(); await sym.click();
  await expect(sym).toHaveAttribute('data-level', '2');
  await page.click('[data-kind="act"][data-name="Haushalt"]');
  await page.locator('[data-edit]').first().click();
  await page.fill('[data-new="sym"]', 'Kribbeln');
  await page.click('[data-add="sym"]');
  await expect(page.locator('.ed-name', { hasText: 'Kribbeln' })).toBeVisible();
  await page.locator('[data-edit]').first().click();
  await page.click('[data-kind="sym"][data-name="Kribbeln"]');
  await expect(page.locator('[data-kind="sym"][data-name="Kribbeln"]')).toHaveAttribute('data-level', '1');
  await page.fill('[data-d="garmin"]', '41');
  await page.fill('[data-d="steps"]', '4512');
  await expect(page.locator('#diary-saved')).toContainText('gespeichert', { timeout: 5000 });
  await page.waitForTimeout(800);
  const es = await page.evaluate(() => window.__ekg.store.allEntries());
  expect(es).toHaveLength(1);
  const y = new Date(Date.now() - 86400000);
  const key = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`;
  expect(es[0].entry_id).toBe('day-' + key);
  expect(es[0].wellbeing_0_10).toBe(6);
  expect(es[0].garmin_night_hrv_ms).toBe(41);
  expect(es[0].steps).toBe(4512);
  expect(es[0].symptoms).toContain('Herzrasen:2');
  expect(es[0].symptoms).toContain('Kribbeln:1');
  expect(es[0].activities).toBe('Haushalt:1');
  // Pfeile: zurück zu heute, dann wieder gestern – Werte sind noch da
  await page.click('#day-next');
  await expect(page.locator('#day-sub')).toContainText('heute');
  await expect(page.locator('[data-kind="sym"][data-name="Herzrasen"]')).toHaveAttribute('data-level', '0');
  await page.click('#day-prev');
  await expect(page.locator('[data-kind="sym"][data-name="Herzrasen"]')).toHaveAttribute('data-level', '2');
});

test('Migration: Aufnahme aus Datenbank-Version 1 bleibt erhalten und wird ausgewertet', async ({ page }) => {
  // Aufnahme im Format des Entwurfs (v1) aus einer synthetischen Testaufnahme bauen
  const rec = await parseRecordingZip(new Uint8Array(fs.readFileSync(path.join(FIX, 'synth_01_ruhe_normal.zip'))));
  const ecg = Array.from(rec.ecg.ecg_uV);
  const frames = [];
  for (let s = 0; s < ecg.length; s += 73) frames.push({ seq: s, ts: String(851000000000000000n + BigInt(Math.round(s / 130 * 1e9))), miss: 0, arr: s / 0.13, s: ecg.slice(s, s + 73) });
  const rr = Array.from(rec.rr.rr_ms).map((ms, i) => [i, Math.round(rec.rr.t_ms[i]), Math.round(ms * 1.024), ms.toFixed(2), Math.round(60000 / ms), '0x16', 1, 1, rec.rr.t_ms[i].toFixed(1)]);
  const id = '00000000-0000-4000-8000-00000000v1v1';
  const meta = { id, started: '2026-01-05T07:30:00.000Z', planned: 360, status: 'completed', device: 'Polar H10 TEST', note: 'v1-Aufnahme',
    samples: ecg.length, rrCount: rr.length, gaps: 0, missingSamples: 0, duplicates: 0, disconnects: 0, reconnects: 0, markers: 0,
    duration: ecg.length / 130, battery: '', warnings: [] };

  await page.goto('./manifest.json');
  await page.evaluate(({ meta, frames, rr }) => new Promise((res, rej) => {
    const r = indexedDB.open('ekg-logger', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('recordings', { keyPath: 'id' }); r.result.createObjectStore('chunks', { keyPath: ['recId', 'n'] }); };
    r.onsuccess = () => {
      const t = r.result.transaction(['recordings', 'chunks'], 'readwrite');
      t.objectStore('recordings').put(meta);
      t.objectStore('chunks').put({ recId: meta.id, n: 0, frames, rr, markers: [] });
      t.oncomplete = () => { r.result.close(); res(); }; t.onerror = () => rej(t.error);
    };
    r.onerror = () => rej(r.error);
  }), { meta, frames, rr });

  await page.goto('./');
  // nicht leer → kein Willkommensbildschirm
  await expect(page.locator('[data-view="home"]')).toBeVisible(); await page.click('nav [data-go="live"]');
  await expect(page.locator('#recent li')).toHaveCount(1, { timeout: 30000 });
  const info = await page.evaluate(async (i) => {
    const d = await new Promise((res) => { const r = indexedDB.open('ekg-logger'); r.onsuccess = () => res(r.result); });
    const v = d.version, names = [...d.objectStoreNames]; d.close();
    for (let k = 0; k < 100; k++) { const a = await window.__ekg.store.getAnalysis(i); if (a) return { v, names, a }; await new Promise((r) => setTimeout(r, 200)); }
    return { v, names, a: null };
  }, id);
  expect(info.v).toBe(2);
  expect(info.names).toEqual(expect.arrayContaining(['recordings', 'chunks', 'blobs', 'analyses', 'entries', 'settings']));
  expect(info.a?.error ?? null).toBeNull();
  expect(info.a?.row?.puls).toBeGreaterThan(40);
  const m = await page.evaluate((i) => window.__ekg.store.getMeta(i), id);
  expect(m.note).toBe('v1-Aufnahme');
  expect(m.samples).toBe(ecg.length);
});

test('Vollbackup → leeres Profil → wiederherstellen: verlustfrei', async ({ page, browser }) => {
  await page.goto('./');
  await expect(page.locator('[data-view="welcome"]')).toBeVisible(); // erst wenn die App geladen ist, hängt der Datei-Handler
  await page.setInputFiles('#welcome-file', path.join(FIX, 'synth_backup_beispiel.zip'));
  await page.click('#import-go');
  await expect(page.locator('#import-body')).toContainText('Zum Verlauf', { timeout: 60000 });
  const before = await page.evaluate(async () => {
    const ms = await window.__ekg.store.allMeta(), es = await window.__ekg.store.allEntries();
    const out = {};
    for (const m of ms) out[m.id] = (await window.__ekg.store.getBlob(m.id)).sha256;
    return { blobs: out, entries: es.map((e) => e.entry_id).sort() };
  });
  await page.goto('./#more');
  const dl = page.waitForEvent('download');
  await auf(page, '#full-backup'); await page.click('#full-backup');
  const file = await (await dl).path();

  const ctx2 = await browser.newContext();
  const p2 = await ctx2.newPage();
  await p2.goto('./');
  await expect(p2.locator('[data-view="welcome"]')).toBeVisible();
  await p2.setInputFiles('#welcome-file', { name: 'backup.zip', mimeType: 'application/zip', buffer: fs.readFileSync(file) });
  await p2.click('#import-go');
  await expect(p2.locator('#import-body')).toContainText('Zum Verlauf', { timeout: 60000 });
  const after = await p2.evaluate(async () => {
    const ms = await window.__ekg.store.allMeta(), es = await window.__ekg.store.allEntries();
    const out = {};
    for (const m of ms) out[m.id] = (await window.__ekg.store.getBlob(m.id)).sha256;
    return { blobs: out, entries: es.map((e) => e.entry_id).sort() };
  });
  expect(after).toEqual(before);
  await ctx2.close();
});

test('Chat-Paket, Kurzfassung und Bericht', async ({ page, context }) => {
  const { readZip } = await import('../../docs/zip.js');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('./');
  await expect(page.locator('[data-view="welcome"]')).toBeVisible(); // erst wenn die App geladen ist, hängt der Datei-Handler
  await page.setInputFiles('#welcome-file', path.join(FIX, 'synth_backup_beispiel.zip'));
  await page.click('#import-go');
  await expect(page.locator('#import-body')).toContainText('Zum Verlauf', { timeout: 60000 });
  await page.goto('./#more');
  const dl = page.waitForEvent('download');
  await auf(page, '#chat-pack-dl'); await page.click('#chat-pack-dl');
  const d = await dl;
  expect(d.suggestedFilename()).toMatch(/^hrv-chat_.*\.zip$/);
  const bytes = fs.readFileSync(await d.path());
  expect(bytes.length).toBeLessThan(5 * 1024 * 1024);
  const z = await readZip(new Uint8Array(bytes));
  const names = [...z.keys()];
  expect(names).toContain('verlauf.csv');
  expect(names).toContain('zusammenfassung.md');
  expect(names.filter((n) => n.startsWith('rohdaten/'))).toHaveLength(3);
  const csv = new TextDecoder().decode(await z.get('verlauf.csv').read());
  expect(csv.split('\n')[0].startsWith('study_id,datum,uhrzeit')).toBe(true);
  const md = new TextDecoder().decode(await z.get('zusammenfassung.md').read());
  expect(md).toContain('Kein Medizinprodukt');

  await auf(page, '#copy-short'); await page.click('#copy-short');
  await expect(page.locator('#chat-status')).toContainText('kopiert');
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip).toContain('| Datum |');

  // Bericht einer Aufnahme: eigenständiges HTML ohne externe Quellen, mit Hinweis „Kein Medizinprodukt“
  const [m] = await metas(page);
  await page.goto('./#result/' + m.id);
  const rdl = page.waitForEvent('download');
  await page.click('[data-act="report-dl"]');
  const html = fs.readFileSync(await (await rdl).path(), 'utf8');
  expect(html).toContain('Kein Medizinprodukt');
  expect(html).not.toMatch(/(src|href)=["']https?:/);
});

test('Gehen mit Demo-Gurt: Marker, Erholung, Geh-Auswertung, Taschenmodus', async ({ page }) => {
  await emptyStart(page, '?demo&speed=40');
  await startActivity(page);
  await expect(page.locator('#walk-panel')).toBeVisible();
  await expect(page.locator('#ms-hr')).toHaveText(/^\d+$/, { timeout: 10000 });
  await expect(page.locator('#ms-tiles .m-alpha')).toContainText('α1');
  // Taschenmodus: Overlay an, Entsperren per 2-s-Druck
  await page.click('#pocket-on');
  await expect(page.locator('#pocket')).toBeVisible();
  // Puls und Verlauf sind ohne Entsperren ablesbar
  await expect(page.locator('#pocket-hr')).toHaveText(/^\d+$/);
  await expect(page.locator('#pocket-chart .lc-dot')).toBeVisible();
  const z = await page.locator('#pocket-unlock').boundingBox();
  await page.mouse.move(z.x + z.width / 2, z.y + z.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(2300);
  await page.mouse.up();
  await expect(page.locator('#pocket')).toBeHidden();
  // offen bis „2 min stehen“, dann 125 s Erholung, automatisches Ende
  await walked(page, 10);
  await page.click('#walk-stand');
  await expect(page.locator('#walk-stop')).toBeHidden(); await expect(page.locator('#phase')).toContainText('ruhig stehen');
  await expect(page.locator('[data-view="result"] .tiles')).toBeVisible({ timeout: 90000 });
  await expect(page.locator('#result')).toContainText('Gehdauer');
  await expect(page.locator('#result')).toContainText('Erholung 1 min');
  await expect(page.locator('#result')).toContainText('Rogers et al. 2021');
  await expect(page.locator('#result svg')).toHaveCount(2);
  const [m] = await metas(page);
  expect(m.protocol).toBe('gehen');
  const a = await analysis(page, m.id);
  expect(a.kind).toBe('walk');
  expect(a.row.lage).toBe('gehend');
  expect(a.row.strecke).toBe('TT');
  expect(a.walk.walk_s).toBeGreaterThan(590);
  expect(a.walk.walk_s).toBeLessThan(660);
  expect(a.walk.hrr60).toBeGreaterThan(3);
  // study_meta.json im Einzelexport
  const zip = await page.evaluate(async (id) => Array.from(await window.__ekg.recordingZipBytes(await window.__ekg.store.getMeta(id))), m.id);
  const rec = await parseRecordingZip(new Uint8Array(zip));
  expect(rec.meta.protocol).toBe('gehen');
  expect(rec.meta.posture).toBe('gehend');
  expect(rec.meta.route).toBe('TT');
  expect(rec.meta.recovery_posture).toBe('stehend');
  expect(rec.meta.planned_walk_seconds ?? null).toBeNull();
  expect(rec.meta.walk_end_seconds).toBeGreaterThan(590);
  expect(rec.meta.alpha1_threshold).toBe(0.75);
  // Live-α1: Demo-Gurt wird ab Minute 6 zügig → Hinweis als Marker, in der Auswertung und Pulsgrafik
  const labels = rec.markers.rows.map((r) => r[rec.markers.header.indexOf('label')]);
  expect(labels).toContain('alarm_alpha1');
  expect(a.alarms.some((x) => x.kind === 'alpha1' && x.t > 400 && x.t < 660)).toBe(true);
  await expect(page.locator('#result')).toContainText('Dreieck');
  // Verlauf: Gehen nicht in den Ruhe-Trends, eigener Abschnitt; Strecke als Chip
  await page.goto('./#history');
  await page.click('[data-tab="aktivitaet"]');
  await expect(page.locator('#history')).toContainText('Gehen');
  await expect(page.locator('#history')).toContainText('TT');
});

test('Spaziergang mit Pulsgrenze: Grenze sichtbar und gespeichert', async ({ page }) => {
  await emptyStart(page, '?demo&speed=40');
  await page.click('nav [data-go="more"]');
  await auf(page, '#open-settings'); await page.click('#open-settings');
  await page.fill('#pf-walk-hr_limit_bpm', '95');
  await page.locator('#pf-walk-hr_limit_bpm').dispatchEvent('change');
  await expect(page.locator('#pf-walk-hr_limit_bpm')).toHaveValue('95');
  await page.click('nav [data-go="home"]');
  await startActivity(page);
  await expect(page.locator('#walk-stop')).toHaveText('Beenden');
  await expect(page.locator('#walk-stand')).toHaveText('2 min stehen'); await expect(page.locator('#stop')).toHaveText('Abbrechen');
  await page.screenshot({ path: 'test-results/gehen-beenden.png', fullPage: true });
  await page.click('#pocket-on'); await page.screenshot({ path: 'test-results/tasche-beenden.png' }); await page.evaluate(() => { document.getElementById('pocket').hidden = true; });
  await expect(page.locator('#walk-limit')).toContainText('95');
  await expect(page.locator('#ms-hr')).not.toHaveText('–', { timeout: 10000 });
  await page.waitForTimeout(8000);
  await page.click('#walk-stop');
  await expect(page.locator('[data-view="result"] .tiles')).toBeVisible({ timeout: 60000 });
  const [m] = await metas(page);
  expect(m.protocol).toBe('gehen');
  expect(m.activity).toBe('spaziergang');
  expect(m.hrLimit).toBe(95);
  const a = await analysis(page, m.id);
  expect(a.kind).toBe('walk');
  // „Beenden“: sofort ausgewertet, ohne Stehen danach
  expect(m.status).toBe('completed'); expect(m.walkEnd).toBeGreaterThan(60); expect(m.duration - m.walkEnd).toBeLessThan(10); expect(m.recoveryPosture).toBeNull();
  expect(a.walk.hrr60).toBeNull();
  await expect(page.locator('#result')).toContainText('Puls Hauptabschnitt'); await expect(page.locator('#result')).not.toContainText('Erholung');
});

test('Offene Messung: läuft bis „Fertig“, keine Erholung, eigene Gruppe im Verlauf', async ({ page }) => {
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await emptyStart(page, '?demo&speed=40');
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="aktivitaet"]');
  await expect(page.locator('[data-set="actKind"][data-val="spaziergang"]')).toHaveAttribute('aria-checked', 'true');
  await opt(page, 'actKind', 'offen');
  await page.screenshot({ path: 'test-results/aktivitaet-auswahl.png' });
  await page.click('#start');
  await expect(page.locator('#ms-title')).toHaveText('Offene Messung');
  await expect(page.locator('#walk-stop')).toHaveText('Fertig'); await expect(page.locator('#walk-stand')).toBeHidden(); await expect(page.locator('#pocket-stand')).toBeHidden();
  await expect(page.locator('#walk-limit')).not.toContainText('TT');
  await expect(page.locator('#ms-tiles .mt-k')).toHaveText(['Läuft', 'Puls', 'α1']);
  await walked(page, 10); // Pulsverlauf, danach Ende ohne Erholung
  await page.screenshot({ path: 'test-results/offene-messung.png' });
  await page.click('#walk-pause'); await page.waitForTimeout(500);
  await page.dblclick('#walk-stop'); // Doppeltipp beendet nur einmal
  await expect(page.locator('[data-view="result"] .tiles')).toBeVisible({ timeout: 60000 });
  await expect(page.locator('#result')).toContainText('Offene Messung');
  await expect(page.locator('#result')).not.toContainText('Erholung 1 min');
  await page.screenshot({ path: 'test-results/offene-messung-ergebnis.png' });
  const all = await metas(page); expect(all).toHaveLength(1);
  const [m] = all;
  expect(m).toMatchObject({ protocol: 'aktivitaet', activity: 'offen', status: 'completed', planned: 0 });
  expect(m.walkEnd ?? null).toBeNull();
  const a = await analysis(page, m.id);
  expect(a.kind).toBe('activity');
  expect(a.row.lage).toBe('aktiv');
  expect(a.row.aktiv_dauer_s).toBeGreaterThan(590);
  expect(a.row.aktiv_puls_spitze).toBeGreaterThan(70);
  await page.goto('./#history');
  await page.click('[data-tab="aktivitaet"]');
  await expect(page.locator('#history')).toContainText('Offene Messung (1)');
  // Die Wahl bleibt gespeichert
  await page.reload();
  await page.click('nav [data-go="home"]');
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="aktivitaet"]');
  await expect(page.locator('[data-set="actKind"][data-val="offen"]')).toHaveAttribute('aria-checked', 'true');
  expect(errors).toEqual([]);
});

test('Datenbank von altem Tab blockiert: Hinweis statt stillem Hängen, danach geht es weiter', async ({ context }) => {
  const old = await context.newPage();
  await old.goto('./manifest.json');
  await old.evaluate(() => new Promise((res) => {
    const r = indexedDB.open('ekg-logger', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('recordings', { keyPath: 'id' }); r.result.createObjectStore('chunks', { keyPath: ['recId', 'n'] }); };
    r.onsuccess = () => { window.__old = r.result; res(); };   // ältere Version ohne onversionchange: blockiert
  }));
  const page = await context.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./');
  await expect(page.locator('#banner')).toContainText('anderen Tab', { timeout: 10000 });
  await old.evaluate(() => window.__old.close());
  await expect(page.locator('[data-view="welcome"]')).toBeVisible({ timeout: 10000 });
  await expect(page.locator('#banner')).toBeHidden();
  await page.click('#welcome-empty');
  await expect(page.locator('[data-view="home"]')).toBeVisible();
  await page.click('nav [data-go="more"]');
  await expect(page.locator('[data-view="more"]')).toBeVisible();
  expect(errors).toEqual([]);
});

test.describe('ohne Service Worker (Netz-Umleitung im Test)', () => {
  test.use({ serviceWorkers: 'block' });
  test('Startprüfung: gemischte Programmdateien → einmal reparieren, sonst sichtbare Meldung; Daten bleiben', async ({ page }) => {
  await emptyStart(page);
  await page.evaluate(() => window.__ekg.store.setSetting('probe', 42));
  await expect(page.locator('#boot-error')).toHaveCount(0);
  // alte store.js ohne die Funktion, die app.js erwartet (wie bei einem gemischten Cache)
  let served = 0;
  await page.route('**/store.js', async (route) => {
    served++;
    try {
      const r = await route.fetch();
      await route.fulfill({ response: r, headers: { ...r.headers(), 'cache-control': 'no-store' }, body: (await r.text()).replace('export function onNotice', 'function onNotice') });
    } catch { /* Anfrage nach unroute schon erledigt */ }
  });
  await page.reload();
  await expect(page.locator('#boot-error')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('#boot-error')).toContainText('onNotice');
  expect(served).toBeGreaterThanOrEqual(2);          // automatische Reparatur wurde versucht
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await page.click('#boot-error button');           // Programmdateien neu laden
  await expect(page.locator('[data-view="home"]')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('#boot-error')).toHaveCount(0);
  expect(await page.evaluate(() => window.__ekg.store.getSetting('probe'))).toBe(42);
});
  test('Startprüfung nennt eine vom Blocker gesperrte Datei', async ({ page }) => {
    await emptyStart(page);
    await page.route('**/analysis/hrv.js', (r) => r.abort('blockedbyclient'));
    await page.reload();
    await expect(page.locator('#boot-error')).toContainText('Datei nicht geladen: app.js', { timeout: 15000 });
    await expect(page.locator('#boot-error')).toContainText('analysis/hrv.js: gesperrt oder nicht erreichbar');
    await expect(page.locator('#boot-error')).toContainText('Version v');
    await expect(page.locator('#boot-error')).toContainText('Blocker');
  });
});

test('Zeitbasis: performance.now() steht 40 s still, Daten kommen gesammelt – Dauer, Hintergrund und Markierung stimmen', async ({ page }) => {
  // Android zählt den Tiefschlaf in performance.now() nicht mit; der Demo-Gurt liefert ab Sekunde 60 für 40 s nichts
  await page.addInitScript(() => {
    const real = performance.now.bind(performance);
    let frozenAt = null, offset = 0;
    performance.now = () => {
      const t = real();
      if (globalThis.__demoStalled) { if (frozenAt == null) frozenAt = t; return frozenAt - offset; }
      if (frozenAt != null) { offset += t - frozenAt; frozenAt = null; }
      return t - offset;
    };
  });
  await emptyStart(page, '?demo=stall&speed=20');
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="ruhe"]');
  await page.waitForFunction(() => globalThis.__demoStalled === true, null, { timeout: 30000 });
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { get: () => 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(() => globalThis.__demoStalled === false, null, { timeout: 30000 });
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { get: () => 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(600);
  await page.click('#mark');
  await expect(page.locator('[data-view="result"] .tiles')).toBeVisible({ timeout: 60000 });
  const [m] = await metas(page);
  // 60 s Einschwingen + 5 min, Ende nach Gurtzeit
  expect(m.duration).toBeGreaterThan(359);
  expect(m.duration).toBeLessThan(366); // Takt 200 ms × Zeitraffer 20 = bis 4 s
  expect(m.background).toHaveLength(1);
  expect(m.background[0].at_s).toBeGreaterThan(57);
  expect(m.background[0].at_s).toBeLessThan(62);
  expect(m.background[0].duration_s).toBeGreaterThan(25);
  expect(m.patch.posture).toBe('liegend');
  expect(m.patch.context).toMatch(/morgens|tagsueber|abends/);
  const rec = await parseRecordingZip(new Uint8Array(await page.evaluate(async (id) => Array.from(await window.__ekg.recordingZipBytes(await window.__ekg.store.getMeta(id))), m.id)));
  expect(rec.meta.actual_duration_seconds).toBeGreaterThan(359);
  expect(rec.meta.wall_duration_seconds).toBeGreaterThan(300);
  const H = rec.markers.header, row = rec.markers.rows;
  expect(H).toEqual(['t_ms', 'ecg_sample', 'ecg_time_s', 'label', 'uncertain']);
  expect(row).toHaveLength(1);
  const mk = Object.fromEntries(H.map((h, i) => [h, h === 'label' ? row[0][i] : Number(row[0][i])]));
  // Markierung kurz nach dem Ende der Pause (Sekunde 100) auf der RR-Achse und im EKG
  expect(mk.t_ms / 1000).toBeGreaterThan(100);
  expect(mk.t_ms / 1000).toBeLessThan(118);
  expect(Math.abs(mk.ecg_sample / 129.75 - mk.t_ms / 1000)).toBeLessThan(3);
  expect(mk.uncertain).toBe(0);
});

test('Tagebuch: nur Aktivitäten vom Vortag übernehmen; eigener Verlaufsreiter', async ({ page }) => {
  await emptyStart(page);
  await page.click('nav [data-go="diary"]');
  await expect(page.locator('#diary-copy-prev')).toHaveCount(0); // gestern leer → kein Knopf
  await page.click('#day-prev');
  await expect(page.locator('#day-sub')).toContainText('gestern');
  await page.click('[data-wb="5"]');
  await page.click('[data-kind="sym"][data-name="Herzrasen"]');
  await page.click('[data-kind="sym"][data-name="Herzrasen"]');
  await page.click('[data-kind="act"][data-name="Haushalt"]');
  await page.fill('[data-d="garmin"]', '44');
  await page.fill('[data-d="note"]', 'nur gestern');
  await expect(page.locator('#diary-saved')).toContainText('gespeichert', { timeout: 5000 });
  await page.click('#day-next');
  await expect(page.locator('#day-sub')).toContainText('heute');
  await page.click('#diary-copy-prev');
  await expect(page.locator('#diary-copy-prev')).toHaveCount(0);
  // Befinden, Beschwerden und Abendabfrage werden nie kopiert
  await expect(page.locator('[data-wb="5"]')).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('[data-kind="sym"][data-name="Herzrasen"]')).toHaveAttribute('data-level', '0');
  await expect(page.locator('[data-q][aria-checked="true"]')).toHaveCount(0);
  await expect(page.locator('[data-kind="act"][data-name="Haushalt"]')).toHaveAttribute('data-level', '1');
  await expect(page.locator('[data-d="garmin"]')).toHaveValue(''); // Nacht-HRV und Notiz gelten nur für den Tag
  await expect(page.locator('[data-d="note"]')).toHaveValue('');
  const es = await page.evaluate(() => window.__ekg.store.allEntries());
  expect(es).toHaveLength(2);
  expect(es.map((e) => [e.symptoms, e.wellbeing_0_10, e.activities]).sort()).toEqual([[null, null, 'Haushalt:1'], ['Herzrasen:2', 5, 'Haushalt:1']].sort());
  // Verlauf → Tagebuch
  await page.click('nav [data-go="history"]');
  await page.click('[data-tab="tagebuch"]');
  await expect(page.locator('#history')).toContainText('Befinden');
  await expect(page.locator('#history table.grid').first()).toContainText('Herzrasen');
  await expect(page.locator('#history td.lv2')).toHaveCount(1);
  await expect(page.locator('#history')).toContainText('Haushalt');
  await page.click('#history tr[data-kind="day"] >> nth=1');
  await expect(page.locator('#day-sub')).toContainText('gestern');
});

test('Ton-Schalter auf „Messen“: Töne am Ende an oder aus, bleibt gespeichert', async ({ page }) => {
  // AudioContext zählen statt abspielen
  await page.addInitScript(() => {
    window.__tones = [];
    class FakeCtx {
      constructor() { this.currentTime = 0; this.destination = {}; }
      resume() { return Promise.resolve(); }
      createGain() { return { gain: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} }, connect: (x) => x }; }
      createOscillator() { const o = { type: '', frequency: { value: 0, setValueAtTime() {} }, connect: (x) => x, start: () => window.__tones.push(o.frequency.value), stop() {} }; return o; }
    }
    window.AudioContext = FakeCtx;
  });
  await emptyStart(page, '?demo&speed=40');
  await expect(page.locator('#sound-main')).toHaveAttribute('aria-checked', 'true');
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="ruhe"]');
  await expect(page.locator('[data-view="result"] .tiles')).toBeVisible({ timeout: 60000 });
  expect(await page.evaluate(() => window.__tones)).toEqual([523.25, 659.25, 783.99]);
  // abgeschaltet: kein Ton
  await page.goto('./?demo&speed=40');
  await page.click('nav [data-go="live"]'); await page.click('#sound-main');
  await expect(page.locator('#sound-main')).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('#sound-main use')).toHaveAttribute('href', 'icons.svg#speaker-slash');
  await page.evaluate(() => { window.__tones = []; });
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="ruhe"]');
  await expect(page.locator('[data-view="result"] .tiles')).toBeVisible({ timeout: 60000 });
  expect(await page.evaluate(() => window.__tones)).toEqual([]);
  await page.goto('./?demo'); await page.click('nav [data-go="live"]');
  await expect(page.locator('#sound-main')).toHaveAttribute('aria-checked', 'false');
});

test('Speicher voll: deutliche Meldung, nichts verworfen, Messung endet trotzdem', async ({ page }) => {
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...a) {
      if (window.__full && this.name === 'chunks') throw new DOMException('Speicher voll (Test)', 'QuotaExceededError');
      return put.apply(this, a);
    };
  });
  await emptyStart(page, '?demo&speed=40');
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="ruhe"]');
  await expect(page.locator('#countdown')).toBeVisible();
  await page.waitForTimeout(1500);
  await page.evaluate(() => { window.__full = true; });
  await expect(page.locator('#alert')).toContainText('Speicher voll', { timeout: 30000 });
  // Platz wieder frei: zurückgelegte Daten werden nachgespeichert, Meldung verschwindet
  await page.evaluate(() => { window.__full = false; });
  await expect(page.locator('#alert')).toBeHidden({ timeout: 30000 });
  await expect(page.locator('[data-view="result"] .tiles')).toBeVisible({ timeout: 60000 });
  const [m] = await metas(page);
  expect(m.status).toBe('completed');
  // nichts verworfen: alle Herzschläge gespeichert, Chunk-Nummern lückenlos
  const cs = await page.evaluate(async (id) => (await window.__ekg.store.getChunks(id)).map((c) => [c.n, c.rr.length]), m.id);
  expect(cs.map((c) => c[0])).toEqual(cs.map((_, i) => i));
  expect(cs.reduce((a, c) => a + c[1], 0)).toBe(m.rrCount);
});

test('Live-Dashboard: vier Kurven, Zeitraum wechseln, Alarm, Capture als Aufnahme', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await emptyStart(page, '?demo&speed=40');
  await page.click('nav [data-go="live"]');
  await expect(page.locator('[data-view="live"]')).toBeVisible();
  await expect(page.locator('#lv-connect')).toBeVisible();
  await page.click('#lv-connect');
  await expect(page.locator('#lv-main')).toBeVisible();
  // Puls, RMSSD, α1 und Stressindex erscheinen (Demo läuft 40-fach)
  await expect(page.locator('#lv-hr')).toHaveText(/^\d+$/, { timeout: 20000 });
  await expect(page.locator('#lv-rm')).toHaveText(/^\d+$/, { timeout: 30000 });
  await expect(page.locator('#lv-al')).toHaveText(/^\d,\d\d$/, { timeout: 40000 });
  await expect(page.locator('#lv-si')).toHaveText(/^\d+$/, { timeout: 40000 });
  // alle vier Kurven gleichzeitig, kein EKG
  await expect(page.locator('#lv-tiles .mt-k')).toHaveText(['Puls', 'RMSSD', 'α1', 'Stress']);
  await expect(page.locator('#lv-tiles .mt-c svg .lc-line')).toHaveCount(4, { timeout: 40000 }); // Stressindex erst nach 5 min
  // Kachel antippen: groß, dann nächster Zeitraum (gilt für alle), nach dem letzten wieder klein
  await expect(page.locator('#lv-tiles .mt.big')).toHaveCount(0); if (process.env.BILDER) await page.screenshot({ path: `${process.env.BILDER}/messen-gurt.png`, fullPage: true });
  await page.click('#lv-tiles .m-alpha'); await expect(page.locator('#lv-tiles .m-alpha')).toHaveClass(/big/); await expect(page.locator('#lv-tiles .m-alpha .mt-r')).toHaveText('Kurve: 5 min'); if (process.env.BILDER) await page.screenshot({ path: `${process.env.BILDER}/messen-gross.png`, fullPage: true });
  await page.click('#lv-tiles .m-alpha'); await expect(page.locator('#lv-tiles .m-alpha .mt-r')).toHaveText('Kurve: 15 min'); await expect.poll(() => page.evaluate(() => window.__ekg.store.getSetting('liveRange'))).toBe(900);
  await page.click('#lv-tiles .m-alpha'); await page.click('#lv-tiles .m-alpha'); await expect(page.locator('#lv-tiles .mt.big')).toHaveCount(0);
  await page.click('#lv-tiles .m-hr'); await expect(page.locator('#lv-tiles .m-hr .mt-r')).toHaveText('Kurve: 5 min');
  // Alarm bleibt erhalten
  await page.click('#lv-alarm'); await expect(page.locator('#lv-alarm')).toHaveAttribute('aria-checked', 'true');
  expect(await page.evaluate(() => window.__ekg.store.getSetting('liveAlarm'))).toBe(true);
  // Capture: erst ab 1 min Zwischenspeicher, dann normale Aufnahme „Ruhe (offen)“
  await expect(page.locator('#lv-capture')).toBeEnabled({ timeout: 30000 });
  const before = (await metas(page)).length;
  await page.selectOption('#lv-lage', 'sitzend');
  await page.click('#lv-capture');
  await expect(page.locator('[data-view="result"]')).toBeVisible({ timeout: 60000 });
  await expect(page.locator('#result')).toContainText('Ruhe (offen)', { timeout: 60000 });
  const ms = await metas(page);
  expect(ms.length).toBe(before + 1);
  const m = ms.find((x) => x.capture);
  expect(m.protocol).toBe('frei'); expect(m.patch.posture).toBe('sitzend'); expect(m.duration).toBeGreaterThan(55);
  const a = await analysis(page, m.id);
  expect(a.error ?? null).toBeNull();
  expect(errors).toEqual([]);
});

test('Live: Bewegung blasst RMSSD und Stressindex ab, Puls und α1 nicht, danach wird alles wieder gültig', async ({ page }) => {
  await emptyStart(page, '?demo&speed=40&moveAt=400');
  await page.click('nav [data-go="live"]'); await page.click('#lv-connect');
  await expect(page.locator('#lv-q')).toContainText('ruhig', { timeout: 10000 });
  await expect(page.locator('#lv-tiles .m-si')).toHaveClass(/stale/, { timeout: 30000 });
  await expect(page.locator('#lv-tiles .m-si .mt-n')).toContainText('unsicher (Bewegung)');
  await expect(page.locator('#lv-tiles .m-hr')).not.toHaveClass(/stale/); await expect(page.locator('#lv-tiles .m-alpha')).not.toHaveClass(/stale/);
  await expect(page.locator('#lv-tiles .m-rmssd .mt-v')).not.toHaveClass(/stale/); await expect(page.locator('#lv-tiles .m-rmssd .mt-s')).not.toHaveClass(/stale/); // 1 min nach der Bewegung wieder gültig, Stressindex noch nicht
  await expect(page.locator('#lv-tiles .m-si')).toHaveClass(/stale/);
  await expect(page.locator('#lv-tiles .m-rmssd .lc-line.off')).toBeAttached();
  await expect(page.locator('#lv-tiles .m-si')).not.toHaveClass(/stale/, { timeout: 15000 });
});

test('Live-Bild in der Messung: Ruhe mit Stressindex, große Kachel und Zeitraum', async ({ page }) => {
  await emptyStart(page, '?demo&speed=40');
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="ruhe"]');
  await expect(page.locator('[data-view="measure"]')).toBeVisible();
  // Blindmodus: zunächst nichts sichtbar
  await expect(page.locator('#ms-dash')).toBeHidden();
  await page.click('#toggle-live');
  await expect(page.locator('#ms-dash')).toBeVisible();
  await expect(page.locator('#ms-hr')).toHaveText(/^\d+$/, { timeout: 20000 });
  await expect(page.locator('#ms-tiles .m-rmssd .mt-n')).toHaveText(/^sammelt … noch \d+ s$/); // erst 30 s nach dem Einschwingen
  await expect(page.locator('#ms-rm')).toHaveText(/^\d+$/, { timeout: 30000 });
  await expect(page.locator('#ms-tiles .m-rmssd .mt-s')).toHaveText(/^letzte 60 s: \d+ ms$/);
  await expect(page.locator('#ms-si')).toBeVisible();
  for (const c of ['rmssd', 'alpha', 'si', 'hr']) {
    await page.locator(`#ms-tiles [data-c="${c}"]:not(.big)`).click();
    await expect(page.locator('#ms-tiles .mt.big')).toHaveAttribute('data-c', c);
    await expect(page.locator('#ms-tiles .mt-c .lc-thin')).toHaveCount(c === 'rmssd' ? 1 : 0); // RMSSD: kräftig Sitzung, dünn letzte 60 s
    await expect(page.locator('#ms-tiles .mt-c svg')).toHaveCount(1); // nur die große Kachel zeigt eine Kurve
  }
  await page.click('#ms-tiles .m-hr');
  await expect(page.locator('#ms-tiles .m-hr .mt-r')).toHaveText('Kurve: 15 min');
  await expect(page.locator('#ms-tiles .m-hr .mt-c svg path').first()).toBeAttached();
  await page.screenshot({ path: 'test-results/live-messung-ruhe.png', fullPage: true });
});

test('Ø und Plus/Minus aus allen früheren gleichartigen Messungen: live, im Ergebnis und beim Gehen', async ({ page }) => {
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await emptyStart(page, '?demo&speed=40');
  await page.evaluate(async () => {
    const put = (id, days, o) => window.__ekg.store.putEntry({ entry_id: id, kind: 'summary', datetime: new Date(Date.now() - days * 86400000).toISOString(), source: 'Test', counts: 1, ...o });
    const rest = { protocol: 'ruhe', mode: 'ruhe', context: 'morgens', rmssd_ms: 40, stressindex: 100 };
    await put('a', 200, { ...rest, posture: 'liegend', hr_bpm: 50 }); await put('b', 3, { ...rest, posture: 'sitzend', hr_bpm: 60 });
    await put('s', 4, { ...rest, posture: 'stehend', hr_bpm: 95 });
    await put('m', 2, { ...rest, mode: 'morgen', posture: 'liegend', hr_bpm: 99 });
    for (const i of [1, 2, 3]) await put('w' + i, i, { protocol: 'gehen', mode: 'aktivitaet', posture: 'gehend', walk_hr_steady_bpm: 90 });
  });
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="ruhe"]'); await page.click('#toggle-live');
  await expect(page.locator('#ms-tiles .m-hr .mt-n')).toHaveText(/^Ø 55 \(2×\) · ([+−]\d+|0)$/, { timeout: 20000 });
  await expect(page.locator('#ms-si')).toHaveText(/^\d+$/, { timeout: 40000 });
  await page.screenshot({ path: 'test-results/live-durchschnitt.png', fullPage: true });
  await expect(page.locator('[data-view="result"] .kpis').first()).toBeVisible({ timeout: 60000 });
  const top = page.locator('#result .tiles.kpis');
  await expect(top.locator('.kpi-k')).toHaveText(['Puls', 'RMSSD', 'Baevsky-Index', 'PNS-Index']);
  await expect(top.locator('.kpi').first()).toContainText('Ø 55 (2×)');
  await expect(top.locator('.kpi').nth(2)).toContainText('Ø 100 (2×)');
  await page.screenshot({ path: 'test-results/ergebnis-durchschnitt.png', fullPage: true });
  // Gehen: eigene Gruppe
  await page.click('nav [data-go="home"]');
  await startActivity(page);
  await expect(page.locator('#ms-tiles .m-hr .mt-n')).toContainText('Ø 90 (3×)', { timeout: 20000 });
  await page.screenshot({ path: 'test-results/gehen-durchschnitt.png' });
  await walked(page, 10); await page.click('#walk-stop');
  await expect(page.locator('#result')).toContainText('Ø 90 (3×)', { timeout: 60000 });
  await page.screenshot({ path: 'test-results/ergebnis-gehen-durchschnitt.png' });
  expect(errors).toEqual([]);
});

test('Live-Bild beim Gehen: Puls mit Pulsgrenze und α1, kein Stressindex, kein RMSSD', async ({ page }) => {
  await emptyStart(page, '?demo&speed=40');
  await startActivity(page);
  await expect(page.locator('#walk-panel')).toBeVisible();
  await expect(page.locator('#ms-dash')).toBeVisible();
  await expect(page.locator('#ms-si')).toHaveCount(0);
  await expect(page.locator('#ms-rm')).toHaveCount(0);
  await expect(page.locator('#ms-tiles .mt-k')).toHaveText(['Gehen', 'Puls', 'α1']);
  await expect(page.locator('#ms-tiles .m-hr .mt-c svg path').first()).toBeAttached({ timeout: 20000 });
  await page.screenshot({ path: 'test-results/live-messung-gehen.png', fullPage: true });
});

test('Stehtest: Start beim Aufstehen (Bewegungssensor), Liegezeit wird verlängert', async ({ page }) => {
  await emptyStart(page, '?demo&speed=40&standAfter=430');
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="morgen"]');
  await opt(page, 'morningStand', 'true');
  await startStand(page);
  // Blutdruck liegend: auslassen
  await expect(page.locator('#bp-panel')).toBeVisible({ timeout: 30000 });
  await page.click('#bp-skip');
  await expect(page.locator('#bp-label')).toHaveText('liegend, Ende', { timeout: 30000 });
  await page.click('#bp-skip');
  // nach 5 min Liegen: warten, kein Aufstehsignal
  await expect(page.locator('#stand-wait')).toBeVisible({ timeout: 30000 });
  await expect(page.locator('#phase')).toHaveText('Liegen – warte auf das Aufstehen');
  await expect(page.locator('#stand-signal')).toBeHidden();
  // Bewegung des Gurts startet den Stehtest ohne Signalton
  await expect(page.locator('#stand-wait')).toBeHidden({ timeout: 30000 });
  await expect(page.locator('#stand-signal')).toBeHidden(); // kein Hinweisfeld beim Aufstehen per Bewegung
  await expect(page.locator('#phase')).not.toContainText('warte auf das Aufstehen');
  await page.click('#stop');
  await page.click('#stop-save');
  await expect(page.locator('[data-view="result"] .tiles')).toBeVisible({ timeout: 60000 });
  const [m] = await metas(page);
  expect(m.standMethod).toBe('motion');
  expect(m.standAt).toBeGreaterThan(360);
  expect(m.standAt).toBeLessThan(450);
  expect(m.warnings.join(' ')).toMatch(/Liegephase/);
});

test('Stehtest: Messung läuft für die letzte Blutdruck-Eingabe weiter und schneidet sie nicht ab', async ({ page }) => {
  await emptyStart(page, '?demo&speed=40');
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="morgen"]');
  await opt(page, 'morningStand', 'true');
  await startStand(page);
  await expect(page.locator('#bp-label')).toHaveText('nach 10 min Stehen', { timeout: 120000 });
  await expect(page.locator('#phase')).toHaveText('Test fertig – Blutdruck noch eintragen', { timeout: 30000 });
  await expect(page.locator('#bp-panel')).toBeVisible();
  await page.click('#bp-done');
  await wheel(page, 'bp-sys', 118); await wheel(page, 'bp-dia', 72);
  await page.click('#bp-save');
  await expect(page.locator('[data-view="result"] .tiles')).toBeVisible({ timeout: 60000 });
  await expect(page.locator('#result .bp-table')).toContainText('118/72');
  await expect(page.locator('#result .lean')).toContainText('Stehtest-Einordnung');
  await expect(page.locator('#result .lean svg.chart')).toBeVisible();
  const [m] = await metas(page);
  expect(m.bp.map((b) => b.min)).toContain(10);
});

test('Stehtest: Einschwingen überspringen verschiebt die Blutdruckhinweise mit', async ({ page }) => {
  await emptyStart(page, '?demo&speed=40');
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="morgen"]');
  await opt(page, 'morningStand', 'true');
  await startStand(page);
  await expect(page.locator('#skip-settle')).toBeVisible();
  await page.click('#skip-settle');
  await expect(page.locator('#phase')).not.toContainText('Einschwingen', { timeout: 5000 });
  await expect(page.locator('#bp-label')).toHaveText('liegend, Anfang', { timeout: 30000 });
  await page.click('#bp-skip');
  await expect(page.locator('#bp-label')).toHaveText('liegend, Ende', { timeout: 30000 });
  // Ende-Messung bei 3:00 der Liegephase → noch ca. 2:00 Liegen übrig (ohne Verschiebung nur ca. 1:05)
  const [m, sec] = (await page.locator('#countdown').textContent()).split(':').map(Number);
  expect(m * 60 + sec).toBeGreaterThan(100);
  expect(m * 60 + sec).toBeLessThan(135);
});

test('Stehtest: Knopf „Jetzt aufgestanden“, wenn der Gurt keine Bewegung meldet', async ({ page }) => {
  await emptyStart(page, '?demo&speed=40&standAfter=99999');
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="morgen"]');
  await opt(page, 'morningStand', 'true');
  await startStand(page);
  await expect(page.locator('#stand-wait')).toBeVisible({ timeout: 40000 });
  await page.click('#stand-now');
  await expect(page.locator('#stand-wait')).toBeHidden();
  await expect(page.locator('#stand-signal')).toBeHidden();
  await page.click('#stop');
  await page.click('#stop-save');
  await expect(page.locator('[data-view="result"] .tiles')).toBeVisible({ timeout: 60000 });
  const [m] = await metas(page);
  expect(m.standMethod).toBe('manual');
});

test('Tagebuch: Farbampel statt Text, Art der Aktivität (Icon), eigene Aktivität mit Art, Heatmap der Anstrengung', async ({ page }) => {
  await emptyStart(page);
  await page.click('nav [data-go="diary"]');
  const chip = (n) => page.locator(`[data-kind="act"][data-name="${n}"]`);
  // Stufen wechseln nur die Farbe: Text und Breite bleiben gleich
  const w0 = (await chip('Haushalt').boundingBox()).width;
  await expect(chip('Haushalt')).toHaveAttribute('data-level', '0');
  for (const [lvl, rgb] of [[1, 'rgb(165, 223, 192)'], [2, 'rgb(255, 207, 87)'], [3, 'rgb(255, 143, 102)']]) {
    await chip('Haushalt').click();
    await expect(chip('Haushalt')).toHaveAttribute('data-level', String(lvl));
    await expect(chip('Haushalt')).toHaveCSS('background-color', rgb);
    expect((await chip('Haushalt').boundingBox()).width).toBeCloseTo(w0, 0);
    await expect(chip('Haushalt')).not.toContainText(/leicht|mittel|schwer/);
  }
  await chip('Haushalt').click();
  await expect(chip('Haushalt')).toHaveAttribute('data-level', '0');
  // Icons: Haushalt körperlich, Arbeit kognitiv, Einkaufen beides, Pause keins
  await expect(chip('Haushalt').locator('.ic')).toHaveAttribute('title', 'körperlich');
  await expect(chip('Haushalt').locator('.ic svg')).toHaveCount(1);
  await expect(chip('Arbeit').locator('.ic')).toHaveAttribute('title', 'kognitiv');
  await expect(chip('Arbeit').locator('.ic svg')).toHaveCount(1);
  await expect(chip('Einkaufen').locator('.ic')).toHaveAttribute('title', 'kognitiv und körperlich');
  await expect(chip('Einkaufen').locator('.ic svg')).toHaveCount(2);
  await expect(chip('Hinlegen/Pause').locator('.ic')).toHaveCount(0);
  // eigene Aktivität nur mit Art
  await page.locator('[data-edit]').first().click();
  await page.fill('[data-new="act"]', 'Gartenarbeit');
  await page.click('[data-add="act"]');
  await expect(page.locator('#banner')).toContainText('Art der Anstrengung');
  await page.waitForTimeout(4500);
  await expect(page.locator('#banner')).toBeVisible(); // bleibt, bis man reagiert
  await page.selectOption('[data-new-cat]', 'p');
  await page.click('[data-add="act"]');
  // Art ändern im Bearbeiten-Modus: Arbeit → beides
  await page.selectOption('[data-cat-sel="Arbeit"]', 'b');
  await expect(page.locator('[data-cat-sel="Arbeit"]')).toHaveValue('b');
  await page.locator('[data-edit]').first().click();
  await chip('Gartenarbeit').click();
  await expect(chip('Gartenarbeit').locator('.ic')).toHaveAttribute('title', 'körperlich');
  await expect(chip('Gartenarbeit').locator('.ic svg')).toHaveCount(1);
  await expect(chip('Gartenarbeit')).toHaveAttribute('data-level', '1');
  await expect(chip('Arbeit').locator('.ic')).toHaveAttribute('title', 'kognitiv und körperlich');
  await expect(chip('Arbeit').locator('.ic svg')).toHaveCount(2);
  // Arbeit schwer (3), Einkaufen mittel (2)
  for (let i = 0; i < 3; i++) await chip('Arbeit').click();
  for (let i = 0; i < 2; i++) await chip('Einkaufen').click();
  await page.fill('[data-d="steps"]', '4512');
  await expect(page.locator('#diary-saved')).toContainText('gespeichert', { timeout: 5000 });
  await page.waitForTimeout(800);
  await page.click('nav [data-go="history"]');
  await page.click('[data-tab="tagebuch"]');
  const card = page.locator('#history .card', { hasText: 'Empfundene Anstrengung' });
  await expect(card).toBeVisible();
  // heute: kognitiv = Arbeit 3 + Einkaufen 2 = 5, körperlich = Gartenarbeit 1 + Arbeit 3 + Einkaufen 2 = 6
  await expect(card.locator('td.hm.k.b3')).toHaveCount(1);
  await expect(card.locator('td.hm.p.b3')).toHaveCount(1);
  await expect(card.locator('td.hm.k.b3')).toHaveAttribute('title', /kognitiv: 5/);
  await expect(card.locator('td.hm.p.b3')).toHaveAttribute('title', /körperlich: 6/);
  // eigene Zeile Schritte als Verlauf: 4512 → Ton 14 von 16 (Skala 0 bis höchster Tag, gerundet 5000)
  const stepCell = card.locator('td.hm.s:not(.na)');
  await expect(stepCell).toHaveCount(1);
  await expect(stepCell).toHaveAttribute('title', /Schritte: 4512/);
  await expect(stepCell).toHaveClass(/\bt14\b/);
  // Farbe kommt wirklich an (CSP sperrt Inline-Styles; hier über Klassen)
  const bg = await stepCell.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(bg).toMatch(/^rgba\(110, 74, 34, 0\.\d+\)$/);
  expect(Number(bg.match(/, (0\.\d+)\)$/)[1])).toBeCloseTo(0.885, 2);
  await expect(card).toContainText('Schritte 4512 (1 Tage)');
  await page.screenshot({ path: 'test-results/tagebuch-heatmap.png', fullPage: true });
});

test('Menüleiste ohne Titel; Mehr zeigt Version und „Update prüfen“', async ({ page }) => {
  await emptyStart(page);
  await expect(page.locator('header h1')).toHaveCount(0);
  await expect(page.locator('header nav button')).toHaveText(['Tag', 'Messen', 'Tagebuch', 'Verlauf', 'Mehr']);
  await page.click('nav [data-go="more"]');
  await expect(page.locator('#ver-app')).toHaveText(/^\d+\.\d+\.\d+$/);
  await page.click('#update-check');
  await expect(page.locator('#update-status')).toContainText(/Aktuell: Version|Kein Service Worker|Noch kein Service Worker|Neue Version/, { timeout: 30000 });
  await page.screenshot({ path: 'test-results/mehr-version.png', fullPage: true });
});

test('Tageswerte eintragen: Garmin-Stress für mehrere Tage, vorhandene Werte bleiben, Tagebuch behält sie', async ({ page }) => {
  await emptyStart(page);
  const k = (n) => { const d = new Date(Date.now() - n * 86400000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const dm = (n) => { const s = k(n); return `${s.slice(8)}.${s.slice(5, 7)}.`; };
  // gestern schon ein Tagebuch-Eintrag mit Stress 30
  await page.evaluate(async (key) => window.__ekg.store.putEntry({ entry_id: 'day-' + key, datetime: key + 'T12:00:00', kind: 'day', wellbeing_0_10: 6, garmin_stress: 30 }), k(1));
  await page.click('nav [data-go="more"]');
  await auf(page, '#open-dayvalues'); await page.click('#open-dayvalues');
  await expect(page.locator('[data-view="dayvalues"]')).toBeVisible();
  await page.selectOption('#dv-field', 'garmin_stress');
  await page.fill('#dv-text', `${dm(0)} 19\n${dm(1)} 28\n${dm(2)} 23\nunlesbar`);
  await page.click('#dv-check');
  await expect(page.locator('#dv-status')).toContainText('3 Tage erkannt: 2 werden übernommen, 1 abweichende bleiben unverändert, 1 Zeilen nicht lesbar');
  await page.click('#dv-apply');
  await expect(page.locator('#dv-status')).toContainText('2 Tage übernommen');
  let es = await page.evaluate(() => window.__ekg.store.allEntries());
  const by = (n) => es.find((e) => e.entry_id === 'day-' + k(n));
  expect(by(0).garmin_stress).toBe(19);
  expect(by(1)).toMatchObject({ garmin_stress: 30, wellbeing_0_10: 6 });
  expect(by(2).garmin_stress).toBe(23);
  // mit „ersetzen“
  await page.check('#dv-overwrite');
  await expect(page.locator('#dv-status')).toContainText('1 werden übernommen');
  await page.click('#dv-apply');
  await expect(page.locator('#dv-status')).toContainText('1 Tag übernommen');
  es = await page.evaluate(() => window.__ekg.store.allEntries());
  expect(by(1)).toMatchObject({ garmin_stress: 28, wellbeing_0_10: 6 });
  // Tagebuch zeigt den Wert, und Bearbeiten im Tagebuch lässt ihn stehen
  await page.click('nav [data-go="diary"]');
  await expect(page.locator('[data-d="stress"]')).toHaveValue('19');
  await page.click('[data-wb="7"]');
  await expect(page.locator('#diary-saved')).toContainText('gespeichert', { timeout: 5000 });
  await page.waitForTimeout(800);
  es = await page.evaluate(() => window.__ekg.store.allEntries());
  expect(by(0)).toMatchObject({ garmin_stress: 19, wellbeing_0_10: 7 });
  // Verlauf → Tagebuch: Diagramm Stress
  await page.click('nav [data-go="history"]');
  await page.click('[data-tab="tagebuch"]');
  await expect(page.locator('#history')).toContainText('Stress (Garmin)');
});

test('Atemübung ohne Gurt: nur Taktgeber, kein Bluetooth, nichts gespeichert', async ({ page }) => {
  await emptyStart(page);
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="atemuebung"]');
  await opt(page, 'breathPace', 'seufzen'); await opt(page, 'breathStrap', 'false'); await page.click('#start');
  await expect(page.locator('[data-view="practice"]')).toBeVisible();
  await expect(page.locator('nav')).toBeHidden();
  await expect(page.locator('#pr-title')).toContainText('Zyklisches Seufzen');
  await expect(page.locator('#pr-txt')).toHaveText('einatmen');
  await expect(page.locator('#pr-dot')).toHaveClass(/\bin\b/);
  // Atembild antippen: Panda statt Monstera, bleibt gespeichert
  await expect(page.locator('#pr-dot .leaf')).toBeAttached();
  await page.click('#pr-pacer'); await expect(page.locator('#pr-dot .trunk')).toBeAttached();
  expect(await page.evaluate(() => window.__ekg.store.getSetting('breathArt'))).toBe('panda');
  // ohne Gurt kein Puls: nur zwei Bilder
  await expect(page.locator('#pr-pacer .art-dots i')).toHaveCount(2);
  await expect(page.locator('#pr-txt')).toHaveText('ausatmen', { timeout: 6000 });
  await expect(page.locator('#pr-time')).toHaveText(/^9:5\d$/);
  expect(await page.evaluate(() => window.__ekg.dev)).toBeNull();
  await page.click('#pr-stop');
  await expect(page.locator('#pr-summary')).toContainText('Nichts gespeichert');
  await expect(page.locator('#pr-summary')).toHaveText(/^0:0\d min geübt, 0 Atemzüge\. Nichts gespeichert\.$/);
  expect(await page.evaluate(() => window.__ekg.store.allMeta())).toHaveLength(0);
  expect(await page.evaluate(() => window.__ekg.store.allEntries())).toHaveLength(0);
  await page.click('#pr-back');
  await expect(page.locator('[data-view="live"]')).toBeVisible();
  expect(await page.evaluate(() => window.__ekg.practice)).toBeNull();
});

test('Atemübung: mit Ton keine Vibration, ohne Ton vibrieren Ein- und Ausatmen', async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => { window.__buzz = []; Object.defineProperty(navigator, 'vibrate', { value: (p) => { window.__buzz.push(p); return true; } }); });
  await emptyStart(page);
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="atemuebung"]');
  await opt(page, 'breathPace', 'seufzen'); await opt(page, 'breathStrap', 'false'); await page.click('#start');
  await page.clock.runFor(9500);
  expect(await page.evaluate(() => window.__buzz)).toEqual([]);
  await page.click('#pr-stop'); await page.click('#pr-back');
  await page.click('nav [data-go="live"]'); await page.click('#sound-main');
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="atemuebung"]');
  await page.click('#start'); // „Ohne Gurt“ ist gemerkt
  await page.clock.runFor(8000);
  expect(await page.evaluate(() => window.__buzz)).toEqual([1100, 0, 1100, 0, 1100, 0, 1100, 0]); // ein, weiter ein, aus (zweimal); jeder Impuls wird nach seiner Dauer abgebrochen
});

test('Atemübung ohne Gurt: endet nach der gewählten Dauer von selbst', async ({ page }) => {
  await page.clock.install();
  await emptyStart(page);
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="atemuebung"]');
  await opt(page, 'breathPace', 'seufzen'); await opt(page, 'breathStrap', 'false'); await page.click('#start');
  await expect(page.locator('#pr-txt')).toHaveText('einatmen');
  await page.clock.runFor(604000); // Standard: 10 Minuten
  await expect(page.locator('#pr-end')).toBeVisible();
  await expect(page.locator('#pr-summary')).toHaveText('10:03 min geübt, 67 Atemzüge. Nichts gespeichert.');
  // 5 Minuten wählen
  await page.click('#pr-back'); await page.click('nav [data-go="live"]'); await page.click('[data-mode="atemuebung"]');
  await opt(page, 'breathDur', '5'); await page.click('#start');
  await expect(page.locator('#pr-txt')).toHaveText('einatmen');
  await page.clock.runFor(307000);
  await expect(page.locator('#pr-summary')).toHaveText('5:06 min geübt, 34 Atemzüge. Nichts gespeichert.');
  // die Wahl übersteht einen Neustart der App
  await page.goto('./'); await page.click('nav [data-go="live"]'); await page.click('[data-mode="atemuebung"]');
  await expect(page.locator('#opts [data-set][aria-checked="true"]')).toHaveText(['Zyklisch seufzen', '5 min', 'Ohne Gurt']);
});

test('Atemübung langsam: Tempo einstellen, bleibt neben dem Seufzen gemerkt, Ton neben der Gurt-Auswahl', async ({ page }) => {
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    if (width === 390) { await emptyStart(page, '?demo&speed=40'); await page.click('nav [data-go="live"]'); await page.click('[data-mode="atemuebung"]'); await expect(page.locator('.bpace-h')).toBeVisible(); }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect(await page.evaluate(() => { const h = document.querySelector('.bpace-h'); return h.scrollWidth - h.clientWidth; })).toBeLessThanOrEqual(0); // Knopf bleibt in der Karte
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('#bp-num')).toHaveText('6'); await expect(page.locator('.bw-k')).toHaveText('4 s ein6 s aus');
  const at = await page.getAttribute('#bw-dot', 'transform'); await expect.poll(() => page.getAttribute('#bw-dot', 'transform')).not.toBe(at);
  await page.screenshot({ path: 'test-results/atem-langsam.png' });
  await page.click('[aria-label="Langsamer"]'); await expect(page.locator('#bp-num')).toHaveText('5,5');
  await page.focus('#bp-range'); for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#bp-num')).toHaveText('4'); await expect(page.locator('.bw-k')).toHaveText('6 s ein9 s aus'); await expect(page.locator('#bp-range')).toBeFocused();
  await page.click('[aria-label="Schneller"]'); await expect(page.locator('#bp-range')).toHaveValue('4.5');
  await page.click('[data-val="seufzen"]'); await expect(page.locator('#bp-num')).toHaveText('6,7'); await expect(page.locator('#bp-range')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/atem-seufzen.png' });
  await page.click('#setup-sound'); await expect(page.locator('#setup-sound')).toHaveAttribute('aria-checked', 'false');
  // Seufzen und das langsame Tempo überstehen einen Neustart
  await expect.poll(() => page.evaluate(() => window.__ekg.store.getSetting('sound', true))).toBe(false); // erst neu laden, wenn der Ton gespeichert ist
  await page.goto('./?demo&speed=40'); await page.click('nav [data-go="live"]'); await page.click('[data-mode="atemuebung"]');
  await expect(page.locator('#setup-sound')).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('#opts [data-set="breathPace"][aria-checked="true"]')).toHaveText('Zyklisch seufzen');
  await page.click('text=Langsam atmen'); await expect(page.locator('#bp-num')).toHaveText('4,5');
  await opt(page, 'breathDur', '5'); await page.click('#start');
  await expect(page.locator('#phase')).toHaveText('Langsam atmen, 4,5 pro Minute', { timeout: 15000 });
  expect(await page.evaluate(() => window.__ekg.rec.meta.breathing)).toBe('p4.5');
});

test('Beenden vor dem Ende: Speichern, Verwerfen (Papierkorb) oder weiter messen', async ({ page }) => {
  await emptyStart(page, '?demo&speed=10');
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="ruhe"]');
  await expect(page.locator('#phase')).toContainText('Einschwingen');
  // Weiter messen: Dialog zu, Messung läuft
  await page.click('#stop');
  await expect(page.locator('#stop-dialog')).toBeVisible();
  await expect(page.locator('#stop-title')).toHaveText('Messung vorzeitig beenden?');
  await expect(page.locator('#stop-info')).toContainText('von 6:00 min gemessen');
  await page.click('#stop-cancel');
  await expect(page.locator('#stop-dialog')).toBeHidden();
  expect(await page.evaluate(() => !!window.__ekg.rec)).toBe(true);
  // Verwerfen: zurück zur Startseite, Aufnahme im Papierkorb, keine Auswertung
  await page.click('#stop');
  await page.click('#stop-discard');
  await expect(page.locator('[data-view="live"]')).toBeVisible();
  await expect(page.locator('#toast')).toContainText('Messung verworfen');
  await expect(page.locator('#toast')).toBeHidden({ timeout: 11000 }); // verschwindet von selbst
  const [m] = await metas(page);
  expect(m.deleted_at).toBeTruthy();
  expect(m.status).toBe('stopped');
  expect(await analysis(page, m.id)).toBeFalsy();
  await expect(page.locator('#recent-card')).toBeHidden();
});

test('Tagebuch bearbeiten: ausblenden, löschen, zurückholen; Stufen des Tages bleiben', async ({ page }) => {
  await emptyStart(page);
  await page.click('nav [data-go="diary"]');
  const chip = (k, n) => page.locator(`[data-kind="${k}"][data-name="${n}"]`);
  await chip('act', 'Arbeit').click(); await chip('act', 'Arbeit').click();
  await chip('sym', 'Herzrasen').click();
  page.on('dialog', (d) => d.accept());
  await page.locator('[data-edit]').first().click();
  await expect(page.locator('.dsec.editing')).toHaveCount(2);
  // Autofahren ausblenden, Übelkeit löschen, Herzrasen (heute eingetragen) ausblenden
  await page.click('[data-hide-kind="act"][data-name="Autofahren"]');
  await expect(page.locator('[data-hide-kind="act"][data-name="Autofahren"]')).toHaveAttribute('aria-pressed', 'true');
  await page.click('[data-del-kind="sym"][data-name="Übelkeit"]');
  await expect(page.locator('.ed-name', { hasText: 'Übelkeit' })).toHaveCount(0);
  await expect(page.locator('[data-restore="sym"]')).toBeVisible();
  await page.click('[data-hide-kind="sym"][data-name="Herzrasen"]');
  await page.locator('[data-edit]').first().click();
  await expect(page.locator('.dsec.editing')).toHaveCount(0);
  await expect(chip('act', 'Autofahren')).toHaveCount(0);
  await expect(chip('sym', 'Übelkeit')).toHaveCount(0);
  // heute eingetragen: bleibt trotz Ausblenden sichtbar, Stufen unverändert
  await expect(chip('sym', 'Herzrasen')).toHaveAttribute('data-level', '1');
  await expect(chip('act', 'Arbeit')).toHaveAttribute('data-level', '2');
  const es = await page.evaluate(() => window.__ekg.store.allEntries());
  expect(es[0].activities).toBe('Arbeit:2');
  expect(es[0].symptoms).toBe('Herzrasen:1');
  // Einstellungen überleben ein Neuladen; Zurückholen bringt Übelkeit wieder
  await page.reload(); await page.click('nav [data-go="diary"]');
  await expect(chip('act', 'Autofahren')).toHaveCount(0);
  await page.locator('[data-edit]').first().click();
  await page.click('[data-restore="sym"]');
  await page.click('[data-hide-kind="act"][data-name="Autofahren"]');
  await page.locator('[data-edit]').first().click();
  await expect(chip('sym', 'Übelkeit')).toHaveCount(1);
  await expect(chip('act', 'Autofahren')).toHaveCount(1);
});

test('Darstellung: immer hell oder dunkel gilt sofort, nach dem Neuladen und unabhängig vom Handy', async ({ page }) => {
  const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.emulateMedia({ colorScheme: 'dark' });
  await emptyStart(page);
  const dark = await bg();
  await page.click('nav [data-go="more"]');
  await expect(page.locator('[data-theme-val="auto"]')).toHaveAttribute('aria-checked', 'true');
  await auf(page, '#theme'); await page.click('[data-theme-val="hell"]');
  const light = await bg();
  expect(light).not.toBe(dark);
  await page.reload();
  await expect(page.locator('[data-theme-val="hell"]')).toHaveAttribute('aria-checked', 'true');
  expect(await bg()).toBe(light);
  expect(await page.evaluate(() => [...document.querySelectorAll('meta[name="theme-color"]')].filter((m) => matchMedia(m.media).matches).map((m) => m.content))).toEqual(['#ffd569']);
  await page.emulateMedia({ colorScheme: 'light' });
  await auf(page, '#theme'); await page.click('[data-theme-val="dunkel"]');
  expect(await bg()).toBe(dark);
  await auf(page, '#theme'); await page.click('[data-theme-val="auto"]');
  expect(await bg()).toBe(light);
});

test('Messen: Ruhe startet mit einem Tipp, Morgen fragt erst; Bluetooth-Knopf verbindet und trennt', async ({ page }) => {
  await emptyStart(page, '?demo&speed=10');
  const live = page.locator('#lv-connect'), strap = page.locator('#lv-strap');
  await page.click('nav [data-go="live"]'); await expect(live).toHaveText('Live');
  await live.click(); await expect(strap).toHaveText('Demo verbunden'); await expect(strap).toHaveClass(/\bon\b/); await expect(live).toBeHidden();
  await strap.click(); await expect(live).toBeVisible();
  expect(await page.evaluate(() => window.__ekg.dev)).toBeNull();
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="morgen"]');
  await expect(page.locator('[data-view="setup"]')).toBeVisible(); expect(await page.evaluate(() => window.__ekg.rec)).toBeNull();
  await expect(page.locator('#strap')).toBeVisible();
  await page.goBack(); await expect(page.locator('[data-view="live"]')).toBeVisible(); await expect(live).toBeVisible();
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="ruhe"]');
  await expect(page.locator('[data-view="measure"]')).toBeVisible();
  await expect(page.locator('#strap')).toBeHidden(); // in der laufenden Messung lässt sich der Gurt nicht aus Versehen trennen
});
