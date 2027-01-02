// Android-App: docs/native.js gegen ein nachgestelltes „EkgNative“ (Gegenstück zu android/app/…/MainActivity.dispatch). Alle Werte erfunden.
import { test, expect } from '@playwright/test';
import { auf } from './mehr.js';
test.use({ actionTimeout: 10000 });

function fakeAndroid() {
  const A = window.__android = { log: [], dir: {}, saved: {}, shared: {}, copied: null, screen: false, connected: false, on: {}, granted: true };
  const PMD = (n) => `fb005c8${n}-02e7-f387-1cad-8acd2d8df0c8`, U = (s) => `0000${s}-0000-1000-8000-00805f9b34fb`;
  const b64 = (u8) => { let s = ''; for (const x of u8) s += String.fromCharCode(x); return btoa(s); }, un = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const emit = (s, c, u8) => window.ekgNative._event('bt.value', { s, c, v: b64(u8) });
  const outs = {}, ins = {}; let h = 0;
  const fail = (name, message = name) => { throw { name, message }; };
  const M = {
    hello: () => null,
    'bt.devices': () => (A.known ? [A.known] : []),
    'bt.choose': ({ prefix }) => { if (A.cancel) fail('NotFoundError'); return A.known = { id: '00:11:22:33:44:02', name: `${prefix} H10 TEST` }; },
    'bt.connect': () => { A.connected = true; return null; },
    'bt.disconnect': () => { A.connected = false; A.on = {}; return null; },
    'bt.has': () => true,
    'bt.read': () => b64(new Uint8Array([255])),
    'bt.write': ({ s, c, v }) => { const b = un(v); setTimeout(() => emit(s, c, new Uint8Array([0xf0, b[0], b[1], 0])), 5); return null; },
    'bt.notify': ({ c, on }) => { A.on[c] = on; return null; },
    'motion.start': () => { A.motion = true; return !A.noSensor; }, 'motion.stop': () => { A.motion = false; return null; },
    screen: ({ on }) => { A.screen = on; return null; }, bar: ({ color }) => { A.bar = color; return null; }, full: ({ on }) => { A.full = on; return null; }, copy: ({ text }) => { A.copied = text; return null; },
    'dir.pick': () => ({ uri: 'content://baum', name: 'Sicherung' }),
    'file.open': (t) => { outs[++h] = { t, parts: [] }; return h; },
    'file.write': ({ h: x, v }) => { outs[x].parts.push(un(v)); return null; },
    'file.close': async ({ h: x }) => { const { t, parts } = outs[x]; const u = new Uint8Array(await new Blob(parts).arrayBuffer()); ({ dir: A.dir, share: A.shared, save: A.saved })[t.kind][t.name] = u; return null; },
    'file.granted': () => A.granted, 'file.exists': ({ name }) => name in A.dir,
    'file.info': ({ name }) => (A.dir[name] ? { size: A.dir[name].length, lastModified: 1767225600000 } : null),
    'file.remove': ({ name }) => { delete A.dir[name]; return null; },
    'file.read': ({ name }) => { ins[++h] = [A.dir[name]]; return { h, lastModified: 1767225600000, type: 'application/zip' }; },
    'file.next': ({ h: x }) => { const b = ins[x].shift(); return b ? b64(b) : ''; },
    'update.check': () => { A.checks = (A.checks || 0) + 1; return A.update || null; }, 'update.install': () => { A.tried = (A.tried || 0) + 1; fail(A.denied || 'AbortError', 'Bitte einmal erlauben'); },
    'garmin.status': () => ({ key: !!A.key, since: A.key ? 1767225600000 : null }),
    'garmin.key': () => { if (A.keyFails) fail('schluessel', 'Garmin hat den Schlüssel abgelehnt.'); A.key = true; return null; },
    'garmin.forget': () => { A.key = false; return null; },
    'garmin.auto.set': (o) => { A.auto = o; return null; }, 'garmin.auto.found': () => A.found || null, 'garmin.auto.got': ({ rev }) => { if (A.found?.rev === rev) A.found = null; return null; }, 'garmin.auto.drop': () => { A.found = null; return null; },
    'garmin.get': ({ name, from, to }) => {
      A.asked = (A.asked || 0) + 1;
      if (A.expired) fail('schluessel', 'Garmin hat den Schlüssel abgelehnt. Abgelaufen?');
      if (name === 'ernaehrung') fail('abgelehnt', 'HTTP 403');
      const ds = []; for (let t = Date.parse(from); t <= Date.parse(to); t += 86400000) ds.push(new Date(t).toISOString().slice(0, 10));
      const w = (d, a, b) => a + ((Date.parse(d) / 86400000 * 7) % (b - a)), at = (d) => Date.parse(d) - 3600000;
      const R = {
        tage: () => ({ data: ds.map((d) => ({ calendarDate: d, movement: { steps: { value: w(d, 2000, 6000), goal: 5000 } }, stress: { avgLevel: w(d, 20, 45) }, heartRate: { restingValue: w(d, 55, 65) }, bodyBattery: { maxValue: w(d, 40, 90) }, respiration: { avgValue: 14 } })) }),
        schlaf: () => ds.map((d) => ({ calendarDate: d, sleepTimeSeconds: 22000 + w(d, 0, 9000), avgHeartRate: w(d, 56, 64), sleepScores: { overall: { value: w(d, 50, 90) } }, sleepStartTimestampLocal: at(d), sleepEndTimestampLocal: at(d) + 27000000 })),
        hrv: () => ({ hrvSummaries: ds.map((d) => ({ calendarDate: d, lastNightAvg: w(d, 30, 50) })) }),
        aktivitaeten: () => [{ activityId: 1, startTimeLocal: `${to} 10:00:00`, activityType: { typeKey: 'walking' }, duration: 1500, distance: 1600, averageHR: 92, maxHR: 108 }],
      };
      return R[name] ? JSON.stringify(R[name]()) : null;
    },
    'file.share': (a) => { A.share = a; return null; },
    'usage.status': () => ({ supported: true, granted: !!A.usage }), 'usage.open': ({ info }) => { A.opened = info ? 'info' : 'access'; return null; },
    'pause.status': () => ({ notes: !!A.notes, over: !!A.over }), 'pause.ask': () => { A.notes ||= A.allowNotes; return { notes: !!A.notes, over: !!A.over }; }, 'pause.over': () => { A.opened = 'over'; return null; }, 'pause.open': () => { A.opened = 'notes'; return null; }, 'pause.set': (o) => { A.pause = o; return null; },
    'calls.status': () => !!A.calls, 'calls.ask': () => { if (A.allow) A.calls = A.allow; return !!A.calls; }, 'calls.get': ({ min }) => A.calls.filter(([, s]) => s >= min), 'calls.talks': () => ({ alone: true, list: A.talks || [] }), 'calls.forget': () => { A.talks = []; return null; },
    'usage.get': ({ from }) => { A.usageFrom = from; return A.usage(from); },
  };
  window.EkgNative = { call(id, method, args) {
    A.log.push(method);
    setTimeout(async () => {
      let ok = true, v;
      try { v = await (M[method] || (() => fail('NotSupportedError', method)))(JSON.parse(args)); } catch (e) { ok = false; v = { name: e.name || 'Error', message: e.message }; }
      window.ekgNative._answer(id, ok, JSON.parse(JSON.stringify(v ?? null)));
    });
  } };
  let ts = 0n;
  setInterval(() => { if (!A.connected || !A.on[PMD(2)]) return; const b = new Uint8Array(10 + 3 * 65); new DataView(b.buffer).setBigUint64(1, ts += 500000000n, true); emit(PMD(0), PMD(2), b); }, 500);
  setInterval(() => { if (A.connected && A.on[U('2a37')]) emit(U('180d'), U('2a37'), new Uint8Array([0x16, 60, 0, 4])); }, 1000);
}
const A = (page, fn) => page.evaluate(fn);
test.beforeEach(async ({ page }) => { await page.addInitScript(fakeAndroid); await page.goto('./'); await page.click('#welcome-empty'); await expect(page.locator('[data-view="home"]')).toBeVisible(); });

test('Abdunkeln blendet die Leisten von Android aus und danach wieder ein', async ({ page }) => {
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="atemuebung"]'); await page.click('[data-set="breathStrap"][data-val="false"]'); await page.click('#start');
  await page.click('#pr-dim'); await expect.poll(() => A(page, () => window.__android.full)).toBe(true);
  await page.click('#dim-off'); await expect.poll(() => A(page, () => window.__android.full)).toBe(false);
});

test('Handy auf dem Bauch: Werte kommen über die Brücke, ohne Sensor läuft die Übung weiter', async ({ page }) => {
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="atemuebung"]'); await page.click('[data-set="breathStrap"][data-val="false"]'); await page.click('[data-set="breathBelly"][data-val="true"]'); await page.click('#start');
  await expect.poll(() => A(page, () => window.__android.motion)).toBe(true); await expect(page.locator('#dim')).toBeVisible();
  await A(page, () => window.ekgNative._event('motion', { t: Date.now(), v: [0, 100, 2000, 9600, 100, 110, 2010, 9590] }));
  expect(await A(page, () => [window.__ekg.practice.belly.y, window.__ekg.practice.belly.z[1]])).toEqual([[2, 2.01], 9.59]);
  await page.click('#dim-off'); await page.click('#pr-stop'); await expect.poll(() => A(page, () => window.__android.motion)).toBe(false); await expect(page.locator('#belly-card')).toContainText('zu kurz');
  await A(page, () => { window.__android.noSensor = true; }); await page.click('#pr-again');
  await expect(page.locator('#banner-text')).toContainText('keinen Beschleunigungssensor'); await expect(page.locator('#dim')).toBeHidden(); await expect(page.locator('#pr-stop')).toBeVisible();
});

test('Messen über die Android-Brücke, Verbindung bricht ab und kommt wieder', async ({ page }) => {
  await page.click('nav [data-go="live"]'); await page.click('[data-mode="ruhe"]');
  const samples = () => page.evaluate(() => window.__ekg.rec?.meta.samples ?? 0);
  await expect.poll(samples, { timeout: 15000 }).toBeGreaterThan(100);
  expect(await A(page, () => window.__android.screen)).toBe(true);
  await A(page, () => { window.__android.connected = false; window.__android.on = {}; window.ekgNative._event('bt.gone', {}); });
  await expect(page.locator('#alert')).toBeVisible();
  const n = await samples();
  await expect.poll(samples, { timeout: 15000 }).toBeGreaterThan(n + 100);
  const m = await page.evaluate(() => ({ d: window.__ekg.rec.meta.disconnects, bat: window.__ekg.rec.meta.battery ?? null }));
  expect(m.d).toBe(1);
  await page.evaluate(() => window.__ekg.stopRecording('stopped'));
  await expect.poll(() => A(page, () => window.__android.screen)).toBe(false);
});

test('Gurtauswahl abgebrochen: gleiche Hilfe wie im Browser', async ({ page }) => {
  await A(page, () => { window.__android.cancel = true; });
  await page.click('nav [data-go="live"]'); await page.click('#lv-connect');
  await expect(page.locator('#ble-help')).toContainText('Kein Gurt ausgewählt');
});

test('Backup-Ordner, Teilen, Speichern unter; Ordner übersteht den Neustart', async ({ page }) => {
  await page.evaluate(() => { location.hash = 'more'; });
  await expect(page.locator('#storage-info')).toContainText('eigenen, verschlüsselten Speicher');
  await expect(page.locator('#update-check')).toBeHidden();
  // alles zugeklappt außer Updates; ein Hinweis bleibt auch zugeklappt sichtbar
  await expect(page.locator('#native-update')).toBeVisible(); expect(await page.locator('details.fold-card[open]').count()).toBe(0); await expect(page.locator('#full-backup')).toBeHidden();
  const hint = page.locator('#todo-backup'); await expect(hint).toHaveText('Ordner fehlt');
  await page.setViewportSize({ width: 390, height: 844 }); await page.evaluate(() => document.fonts.ready); await page.screenshot({ path: 'test-results/mehr-zu.png' }); await auf(page, '#theme'); await page.screenshot({ path: 'test-results/mehr-auf.png', fullPage: true });
  await expect(page.locator('[data-view="more"] .card').first()).toHaveAttribute('id', 'update-card');
  await expect(page).toHaveTitle('PAISPace');
  await expect(page.locator('.app-name').last()).toHaveText('PAISPace');
  await A(page, () => { window.__android.dir['hrv-backup.zip'] = new Uint8Array(900000).fill(7); }); // von früher: muss erhalten bleiben
  await auf(page, '#backup-dir'); await page.click('#backup-dir');
  await expect(page.locator('#toast')).toContainText('Vollbackup aktualisiert');
  const names = await A(page, () => Object.entries(window.__android.dir).map(([n, b]) => [n, b.length, b[0]]));
  expect(names.find(([n]) => n === 'hrv-backup.zip').slice(2)).toEqual([0x50]); // „PK“: ZIP
  expect(names.find(([n]) => n.startsWith('hrv-backup_alt_')).slice(1)).toEqual([900000, 7]);
  await expect(page.locator('#backup-status')).toContainText('Backup-Ordner: Sicherung.'); await expect(hint).toBeHidden();
  await page.reload();
  await expect(page.locator('#backup-status')).toContainText('Backup-Ordner: Sicherung.');
  const state = () => page.evaluate(() => window.__ekg.backup.dirState());
  expect(await state()).toBe('granted');
  await A(page, () => { window.__android.granted = false; });
  expect(await state()).toBe('prompt');
  await auf(page, '#full-backup'); await page.click('#full-backup');
  await expect.poll(() => A(page, () => Object.keys(window.__android.shared).length + (window.__android.share?.names.length ?? 0))).toBe(2);
  await auf(page, '#chat-pack-dl'); await page.click('#chat-pack-dl');
  await expect.poll(() => A(page, () => Object.values(window.__android.saved).map((b) => b[0]))).toEqual([0x50]);
  await auf(page, '#copy-short'); await page.click('#copy-short');
  await expect.poll(() => A(page, () => typeof window.__android.copied)).toBe('string');
});

test('Große Dateien kommen in Blöcken unverändert an; Statusleiste folgt der Darstellung', async ({ page }) => {
  expect(await page.evaluate(async () => {
    const u = crypto.getRandomValues(new Uint8Array(60000)), big = new Blob(Array(40).fill(u)); // 2,4 MB
    await window.ekgNative.save(big, 'gross.zip');
    const a = new Uint8Array(await big.arrayBuffer()), b = window.__android.saved['gross.zip'];
    return a.length === b.length && a.every((x, i) => x === b[i]);
  })).toBe(true);
  await page.evaluate(() => { location.hash = 'more'; });
  await auf(page, '#theme'); await page.click('[data-theme-val="dunkel"]');
  await expect.poll(() => A(page, () => window.__android.bar)).toBe('#2b1b35');
  await auf(page, '#theme'); await page.click('[data-theme-val="hell"]');
  await expect.poll(() => A(page, () => window.__android.bar)).toBe('#ffd569');
});

test('Garmin: verbinden, laden, anzeigen, ins Tagebuch; Handeingaben bleiben, abgelaufener Schlüssel wird gemeldet', async ({ page }) => {
  await A(page, () => { window.ekgNative.pause = 0; });
  const key = (n) => page.evaluate((x) => { const d = new Date(); d.setDate(d.getDate() - x); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }, n);
  const entry = (k) => page.evaluate((id) => window.__ekg.store.getEntry(id), 'day-' + k), y = await key(2);
  await page.evaluate((k) => { location.hash = 'diary/' + k; }, y);
  await page.fill('[data-d="steps"]', '777');
  await expect(page.locator('#diary-saved')).toHaveText('gespeichert');
  await page.evaluate(() => { location.hash = 'more'; });
  await A(page, () => { window.__android.keyFails = true; });
  await auf(page, '#garmin-more'); await page.click('[data-garmin="key"]');
  await expect(page.locator('#garmin-status')).toContainText('abgelehnt');
  await A(page, () => { window.__android.keyFails = false; });
  await auf(page, '#garmin-more'); await page.click('[data-garmin="key"]');
  await expect(page.locator('#garmin-status')).toContainText('Lade von Garmin');
  await expect(page.locator('#garmin-more')).toContainText('Zuletzt abgerufen', { timeout: 60000 });
  await expect(page.locator('#garmin-more')).toContainText('Ältere Tage folgen');
  expect(await A(page, () => window.__android.asked)).toBeLessThanOrEqual(150);
  expect((await entry(y)).steps).toBe(777);
  expect((await entry(y)).garmin_stress).toBeGreaterThan(0);
  expect(await entry(await key(0))).toMatchObject({ steps: null });
  await page.evaluate(() => { location.hash = 'home'; });
  await expect(page.locator('#garmin-night')).toContainText('Nacht-HRV');
  if (process.env.BILDER) await page.screenshot({ path: process.env.BILDER + '/start.png', fullPage: true });
  await page.click('nav [data-go="history"]'); await page.click('[data-tab="garmin"]');
  await expect(page.locator('#history figure')).toHaveCount(9);
  await expect(page.locator('#history')).toContainText('Gehen');
  if (process.env.BILDER) await page.screenshot({ path: process.env.BILDER + '/verlauf.png', fullPage: true });
  await page.evaluate(() => { location.hash = 'more'; });
  if (process.env.BILDER) { await page.waitForTimeout(500); await page.screenshot({ path: process.env.BILDER + '/mehr.png', fullPage: true }); }
  await A(page, () => { window.__android.expired = true; });
  await auf(page, '#garmin-more'); await page.click('[data-garmin="sync"]');
  await expect(page.locator('#banner')).toContainText('Mehr → Garmin'); await expect(page.locator('#todo-garmin')).toHaveText('Neuer Schlüssel nötig');
  page.on('dialog', (d) => d.accept());
  await auf(page, '#garmin-more'); await page.click('[data-garmin="wipe"]');
  await expect(page.locator('#garmin-more')).toContainText(' 0 Tage gespeichert');
  expect((await entry(y)).garmin_stress).toBeGreaterThan(0);
});

test('Garmin-Daten ziehen mit dem Vollbackup um, auch über die Web-App; der Schlüssel nicht', async ({ page, browser, baseURL }) => {
  await A(page, () => { window.ekgNative.pause = 0; location.hash = 'more'; });
  await auf(page, '#garmin-more'); await page.click('[data-garmin="key"]');
  await expect(page.locator('#garmin-more')).toContainText('Zuletzt abgerufen', { timeout: 60000 });
  const make = (p, o = {}) => p.evaluate(async (x) => [...new Uint8Array(await (await window.__ekg.backup.buildBackup(x)).blob.arrayBuffer())], o).then((a) => Buffer.from(a));
  const read = (p) => p.evaluate(async () => { const { exportBackup } = await import('./garmin.js'); return JSON.stringify(await exportBackup()); });
  const names = (b) => b.toString('latin1');
  const before = await read(page), zip = await make(page);
  expect(JSON.parse(before).days.length).toBeGreaterThan(20);
  expect(names(zip)).toContain('garmin.json');
  expect(names(await make(page, { ids: [] }))).not.toContain('garmin.json');
  // Web-App: bewahrt alles auf und gibt es weiter
  const ctx = await browser.newContext({ baseURL }), web = await ctx.newPage();
  await web.goto('./'); await expect(web.locator('#welcome-empty')).toBeVisible();
  const load = async (p, sel, buffer) => { await p.setInputFiles(sel, { name: 'b.zip', mimeType: 'application/zip', buffer }); await expect(p.locator('#import-body')).toContainText('Garmin-Daten'); await p.click('#import-go'); await expect(p.locator('#import-body')).toContainText('Auswertung fertig', { timeout: 20000 }); };
  await load(web, '#welcome-file', zip);
  expect(JSON.parse(await read(web))).toEqual(JSON.parse(before));
  const zip2 = await make(web);
  // neues Handy
  const ctx2 = await browser.newContext({ baseURL }), neu = await ctx2.newPage();
  await neu.addInitScript(fakeAndroid);
  await neu.goto('./'); await expect(neu.locator('#welcome-empty')).toBeVisible();
  await load(neu, '#welcome-file', zip2);
  expect(JSON.parse(await read(neu))).toEqual(JSON.parse(before));
  await neu.evaluate(() => { window.ekgNative.pause = 0; location.hash = 'more'; });
  await expect(neu.locator('#garmin-more')).toContainText('Mit Garmin verbinden');
  await auf(neu, '#garmin-more'); await neu.click('[data-garmin="key"]');
  await expect(neu.locator('#garmin-more')).toContainText('Verbunden');
  await expect.poll(() => neu.evaluate(async () => (await import('./garmin.js')).isRunning())).toBe(false);
  expect(await neu.evaluate(() => window.__android.asked || 0)).toBeLessThanOrEqual(150 - (await page.evaluate(() => window.__android.asked))); // die Tagesgrenze zählt weiter
  await load(neu, '#import-file', zip2); // zweimal einspielen schadet nicht
  expect(JSON.parse(await read(neu)).days.length).toBe(JSON.parse(before).days.length);
  await ctx.close(); await ctx2.close();
});

test('Update: höchstens einmal am Tag suchen, anzeigen, installieren nur auf Tippen', async ({ page }) => {
  await expect.poll(() => A(page, () => window.__android.checks)).toBe(1);
  await expect(page.locator('#app-update')).toBeHidden();
  await page.reload();
  await expect(page.locator('#day-head h1')).toBeVisible();
  await page.waitForTimeout(500);
  expect(await A(page, () => window.__android.checks ?? 0)).toBe(0);
  await page.evaluate(() => { location.hash = 'more'; });
  await page.click('#native-update');
  await expect(page.locator('#update-status')).toHaveText('Du hast die neueste Version.');
  await A(page, () => { window.__android.update = { version: '99.1.0', notes: 'Neu: <b>Test</b>' }; window.__android.denied = 'erlaubnis'; });
  await page.click('#native-update');
  await expect(page.locator('#app-update')).toContainText('Neue Version 99.1.0');
  await expect(page.locator('#app-update-notes')).toHaveText('Neu: <b>Test</b>');
  if (process.env.BILDER) await page.screenshot({ path: process.env.BILDER + '/update.png' });
  expect(await A(page, () => window.__android.tried ?? 0)).toBe(0);
  await page.click('#app-update-go');
  await expect(page.locator('#app-update-status')).toHaveText('Bitte einmal erlauben');
  await page.click('#app-update-later');
  await expect(page.locator('#app-update')).toBeHidden();
});

test('Garmin-Reiter: ältere Nacht-HRV aus dem Tagebuch, Einbruch, Dip und tired & wired in den Kurven', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(async () => { // erfundene Werte: Garmin lieferte die HRV erst für 28 Tage, das Tagebuch hat sie für 38
    const { addDays, dayOf } = await import('./survey.js'), { mergeBackup } = await import('./garmin.js'), t = dayOf(Date.now()), watch = [];
    for (let a = 37; a >= 0; a--) {
      const k = addDays(t, -a), crash = a === 33 || (a <= 12 && a >= 10), wired = a === 9 || a === 8, hrv = crash ? 36 : 46 + (a % 5);
      await window.__ekg.store.putEntry({ entry_id: 'day-' + k, kind: 'day', datetime: new Date(k + 'T12:00:00').toISOString(), garmin_night_hrv_ms: hrv, q_fatigue: 4, q_crash: Number(crash), q_wired: Number(wired), q_dip: Number(a === 20), ...(a === 33 ? { quality: 'nachgetragen, geschätzt' } : {}) });
      watch.push({ date: k, sleep_hr: crash ? 67 : 58 + (a % 4), rhr: crash ? 66 : 57 + (a % 4), sleep_s: 25000 + (a % 6) * 900, ...(a < 28 ? { hrv } : {}) });
    }
    await mergeBackup({ days: watch, raw: [], state: {}, info: {} }); location.hash = 'history';
  });
  await page.click('[data-tab="garmin"]');
  const fig = page.locator('#history figure', { hasText: 'Nacht-HRV' }), rhr = page.locator('#history figure', { hasText: 'Ruhepuls' });
  await expect(fig.locator('svg')).toHaveAttribute('aria-label', /: 38 Werte .*Einbruch an 4 Tagen/); await expect(rhr.locator('.tc-crash')).toHaveCount(4);
  const np = page.locator('#history figure', { hasText: 'Nachtpuls' }); await expect(np.locator('.tc-crash')).toHaveCount(4); await expect(np).toContainText('Baseline');
  await expect(fig.locator('.ov-wired')).toHaveCount(2); await expect(fig.locator('.ov-dip')).toHaveCount(1); await expect(page.locator('#history .ov-key')).toContainText('Tired & wired'); await expect(page.locator('#history .ov-key')).toContainText('geschätzt');
  // Baseline: auch die Tage, die nur im Tagebuch stehen (37 ohne heute, davon 4 Einbruch, 6 danach, 1 Dip)
  const n = await page.evaluate(async () => { const { overviewDays, compareStates } = await import('./overview.js'), { buildRows } = await import('./history.js'), t = (await import('./survey.js')).dayOf(Date.now()); return compareStates(overviewDays(buildRows([], [], await window.__ekg.store.allEntries()), t), 'night').base.n; });
  if (process.env.BILDER) for (const scheme of ['light', 'dark']) { await page.emulateMedia({ colorScheme: scheme }); await page.locator('#history .charts2').screenshot({ path: `${process.env.BILDER}/garmin-${scheme}.png` }); }
  expect(n).toBe(26);
});

test('Bildschirmzeit: einschalten, Zugriff erklären, Verlauf, Vollbackup, löschen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(async () => { // erfundene Werte: 40 Tage Tagebuch und ältere Summen, dazu 10 Tage Ereignisse von Android
    const { addDays, dayOf } = await import('./survey.js'), t = dayOf(Date.now()), old = [];
    for (let a = 40; a >= 0; a--) {
      const k = addDays(t, -a), crash = a >= 14 && a <= 16;
      await window.__ekg.store.putEntry({ entry_id: 'day-' + k, kind: 'day', datetime: new Date(k + 'T12:00:00').toISOString(), garmin_night_hrv_ms: crash ? 34 : 42 + (a % 4) * 2, q_fatigue: 4, q_crash: Number(crash), q_dip: Number(a === 25), q_wired: Number(a === 13) });
      if (a > 9) old.push({ date: k, at: new Date(k + 'T12:00:00').getTime() + 86400000, seg: [[30000, 1200 + (a * 37 % 11) * 300, 'org.example.lesen'], [40000, 1500 + (a * 5 % 7) * 900, 'org.example.karte'], [60000, a > 16 && a < 20 ? 7000 : 900, 'org.example.lesen'], [76000, 600 + (a * 7 % 5) * 900, 'org.example.video']] });
    }
    window.__old = old; location.hash = 'more';
  });
  const card = page.locator('#screen-more'); await auf(page, '#screen-more');
  await expect(card).toContainText('Verschickt wird nichts');
  expect(await A(page, () => window.__android.log.includes('usage.get'))).toBe(false);
  await card.getByText('Einschalten').click();
  await expect(card).toContainText('Eingeschränkte Einstellungen zulassen'); await expect(page.locator('#todo-screen')).toHaveText('Freigabe fehlt');
  if (process.env.BILDER) await card.screenshot({ path: process.env.BILDER + '/bildschirm-zugriff.png' });
  await card.locator('[data-screen="info"]').click();
  await expect.poll(() => A(page, () => window.__android.opened)).toBe('info');
  await card.locator('[data-screen="access"]').click();
  await expect.poll(() => A(page, () => window.__android.opened)).toBe('access');
  await A(page, () => { // Zugriff erlaubt, zurück in der App
    window.__android.usage = (from) => {
      const now = Date.now(), first = Math.max(from, now - 10 * 86400000), on = [];
      for (let x = Math.floor(first / 3600000) * 3600000; x < now; x += 3600000) { const h = new Date(x).getHours(); if (h >= 8 && h <= 22 && x > first) on.push([x, Math.min(now, x + ((x / 3600000) % 5 + 1) * 300000), h === 20 ? 'com.getsomeheadspace.android' : h % 3 ? 'org.example.lesen' : 'org.example.video']); }
      return { first, now, on, apps: { 'com.getsomeheadspace.android': 'Headspace', 'org.example.lesen': 'Lesen <b>', 'org.example.video': 'Video', 'org.example.karte': 'Karten' } };
    };
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(card).toContainText('Eingeschaltet. 10 Tage gespeichert');
  await page.evaluate(async () => (await import('./screentime.js')).merge({ days: window.__old }));
  // Warnung nach langer Handyzeit: einschalten, Erlaubnis, Minuten; Android bekommt dieselbe Auswahl der Apps
  const pause = () => A(page, () => window.__android.pause), pic = async (n) => { if (process.env.BILDER) for (const scheme of ['light', 'dark']) { await page.emulateMedia({ colorScheme: scheme }); await card.screenshot({ path: `${process.env.BILDER}/${n}-${scheme}.png` }); } };
  expect((await pause()).on).toBe(false); await pic('warnung-aus');
  await card.getByText('Warnung einschalten').click(); await expect(card).toContainText('noch keine Benachrichtigungen'); await pic('warnung-erlaubnis');
  await card.locator('[data-screen="warn-open"]').click(); await expect.poll(() => A(page, () => window.__android.opened)).toBe('notes');
  await A(page, () => { window.__android.allowNotes = true; }); await card.getByText('Erlauben', { exact: true }).click(); await expect(card.locator('#warn-min')).toHaveValue('10'); await pic('warnung-an');
  expect(await pause()).toEqual({ on: true, min: 10, quiet: 0, talks: false, skip: { 'com.getsomeheadspace.android': true, 'de.sevenmind.android': true } });
  // Ganzer Bildschirm: erst mit der Freigabe, davor mit Anleitung
  await expect(card).toContainText('nur ein kleiner Hinweis oben'); await card.locator('[data-screen="warn-over"]').click(); await expect.poll(() => A(page, () => window.__android.opened)).toBe('over');
  await A(page, () => { window.__android.over = true; document.dispatchEvent(new Event('visibilitychange')); }); await expect(card).not.toContainText('nur ein kleiner Hinweis'); await pic('warnung-voll');
  await card.locator('#warn-min').selectOption('15'); await expect.poll(async () => (await pause()).min).toBe(15);
  await card.getByText('Verlauf ansehen').click();
  await expect(page.locator('#history figure')).toHaveCount(4);
  await expect(page.locator('#history figure').first().locator('svg')).toHaveAttribute('aria-label', /: 40 Werte .*Einbruch an 3 Tagen/); // heute fehlt
  await expect(page.locator('#scr-today')).toContainText('Heute bisher');
  await expect(page.locator('#scr-hrv')).toContainText('Zusammenhang, keine Ursache');
  await expect(page.locator('#scr-states')).toContainText('Davor');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (process.env.BILDER) for (const scheme of ['light', 'dark']) { await page.emulateMedia({ colorScheme: scheme }); await page.locator('#history').screenshot({ path: `${process.env.BILDER}/bildschirm-${scheme}.png` }); }
  // Startseite: heute gegen normale Tage bis zur selben Uhrzeit, Reiter bleibt im Verlauf
  await page.evaluate(() => { location.hash = 'home'; });
  const home = page.locator('#garmin-night'); await expect(home).toContainText('Bildschirm'); await expect(home.locator('[data-go^="value/scr"]')).toHaveCount(2);
  await expect(home.locator('.gz-p')).toHaveCount(2); await expect(home.locator('[data-go="value/scr"]')).toHaveAttribute('aria-label', /^Bildschirm .*üblich/); await expect(home).not.toContainText('Atmung');
  if (process.env.BILDER) for (const scheme of ['light', 'dark']) { await page.emulateMedia({ colorScheme: scheme }); await home.screenshot({ path: `${process.env.BILDER}/start-bildschirm-${scheme}.png` }); }
  await page.click('nav [data-go="history"]'); await page.click('[data-tab="bildschirm"]'); await expect(page.locator('#scr-today')).toBeVisible();
  // App ausnehmen: wirkt auch auf alte Tage und bleibt gewählt
  const app = (n) => page.locator('#scr-apps label', { hasText: n }), old = () => page.evaluate(async () => { const S = await import('./screentime.js'), o = await S.load(); return S.perDay(o.days, (p) => S.isSkipped(p, o.skip))[0]; });
  await expect(app('Headspace')).toContainText('zählt nicht mit'); await expect(app('Headspace').locator('input')).not.toBeChecked(); await expect(app('Lesen <b>').locator('input')).toBeChecked();
  const was = await old(); await app('Karten').locator('input').uncheck();
  await expect(app('Karten')).toContainText('zählt nicht mit'); expect((await pause()).skip['org.example.karte']).toBe(true);
  expect((await old()).total).toBe(was.total - was.apps['org.example.karte']);
  // Vollbackup und zurück; Chat-Paket ohne Bildschirmzeit
  const back = await page.evaluate(async () => {
    const S = await import('./screentime.js'), { blob } = await window.__ekg.backup.buildBackup(), before = await S.load(), one = await window.__ekg.backup.buildBackup({ ids: [] }), has = async (b) => (await b.text()).includes('bildschirm.json');
    const pv = await window.__ekg.importer.inspect([new File([blob], 'b.zip')]);
    await S.wipe(); const res = await window.__ekg.importer.apply(pv);
    return { same: JSON.stringify(before) === JSON.stringify(await S.load()), err: res.screenError, n: before.days.length, skip: before.skip, full: await has(blob), single: await has(one.blob) };
  });
  expect(back).toEqual({ same: true, err: null, n: 41, skip: { 'org.example.karte': true }, full: true, single: false });
  page.on('dialog', (d) => d.accept());
  await page.evaluate(() => { location.hash = 'more'; });
  await auf(page, '#screen-more'); await card.getByText('Bildschirmzeit löschen').click();
  await expect(card).toContainText('Einschalten'); await expect.poll(async () => (await pause()).on).toBe(false);
  expect(await page.evaluate(async () => (await (await import('./screentime.js')).load()).days.length)).toBe(0);
});

test('Tageskurve: Abschnitt benennen, Fehlendes eintragen, Stufe im Tagebuch, löschen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await page.clock.setFixedTime(new Date('2026-03-20T19:00:00'));
  await page.evaluate(async () => { // erfundene Pulsreihen: 12 Vergleichstage, heute bis 18:40 mit zwei höheren Abschnitten und einer Lücke
    window.__android.key = true;
    const { addDays } = await import('./survey.js'), { timeAt } = await import('./daycurve.js'), { mergeBackup } = await import('./garmin.js'), T = '2026-03-20', raw = [], days = [];
    for (let a = 12; a >= 0; a--) {
      const k = addDays(T, -a), v = [];
      for (let m = 0; m < (a ? 1440 : 1120); m += 2) { const wake = m > 430 && m < 1350, up = !a && ((m >= 640 && m < 690) || (m >= 910 && m < 960)); v.push([timeAt(k, m), !a && m >= 780 && m < 820 ? null : Math.round((wake ? 74 + 5 * Math.sin(m / 95 + a) : 58) + 3 * Math.sin(m * 1.7 + a) + (up ? 27 : 0))]); }
      raw.push({ key: `puls-tag|${k}`, from: k, to: k, at: 1, json: { heartRateValues: v } });
      days.push({ date: k, sleep_start: Date.parse(addDays(k, -1) + 'T22:40:00Z'), sleep_end: Date.parse(k + 'T07:10:00Z'), activities: a ? [] : [{ time: '15:12', duration_s: 240, type: 'walking', hr: 101 }] });
    }
    await mergeBackup({ days, raw, state: {}, info: {} }); location.hash = 'more';
  });
  await page.click('nav [data-go="home"]');
  const pic = async (n) => { if (process.env.BILDER) for (const scheme of ['light', 'dark']) { await page.emulateMedia({ colorScheme: scheme }); await page.screenshot({ path: `${process.env.BILDER}/${n}-${scheme}.png`, fullPage: true }); } };
  const h = page.locator('[data-view="home"]'), asks = h.locator('#dc-asks .dc-row'), rows = h.locator('#dc-list .dc-row'), acts = () => page.evaluate(async () => (await window.__ekg.store.allEntries()).filter((e) => e.kind === 'act').map((e) => [e.act_name, e.act_min, e.act_strength])), diary = () => page.evaluate(async () => (await window.__ekg.store.getEntry('day-2026-03-20'))?.activities ?? null);
  await expect(asks).toHaveCount(2); await expect(asks.nth(0)).toContainText('10:40–11:30'); await expect(asks.nth(1)).toContainText('Uhr: Gehen');
  await expect(h).toContainText('Stand 18:38'); await pic('tag-frage'); await asks.nth(0).click(); await expect(page.locator('#dc-form')).toContainText('10:40–11:30 · Puls 10');
  await page.goBack(); await expect(page.locator('#dc-form')).toHaveCount(0); await expect(h).toBeVisible(); await asks.nth(0).click(); // Zurück schließt nur das Eintragen
  await h.locator('[data-dc-name="Haushalt"]').click(); await h.locator('[data-dc-str="2"]').click();
  await expect(asks).toHaveCount(1); await expect(page.locator('#dc-form')).toHaveCount(0); expect(await acts()).toEqual([['Haushalt', 50, 2]]); expect(await diary()).toBe('Haushalt:2');
  await asks.click(); await h.locator('[data-dc="unknown"]').click(); await expect(h.locator('#dc-asks')).toHaveCount(0);
  // Fehlendes: Stelle in der Kurve antippen (Mitte ≈ 15:50), Pflichtangaben, neuer Name
  await h.locator('#dc-svg').click({ position: { x: 190, y: 60 } }); await expect(page.locator('#dc-start')).not.toHaveValue('');
  await page.fill('#dc-start', '12:00'); await h.locator('[data-dc="save"]').click(); await expect(page.locator('#dc-err')).toContainText('Aktivität wählen');
  await h.locator('[data-dc="all"]').click(); await h.locator('[data-dc-name="Telefonat"]').click(); await h.locator('[data-dc-min="60"]').click(); await h.locator('[data-dc-str="3"]').click(); await pic('tag-eintragen');
  await h.locator('[data-dc="save"]').click(); await expect(rows).toHaveCount(2); await expect(rows.nth(1)).toContainText('12:00, 60 min'); expect(await diary()).toBe('Haushalt:2; Telefonat:3'); await pic('tag-fertig');
  await page.reload(); await page.evaluate(() => { location.hash = 'home'; }); await expect(rows).toHaveCount(2); await expect(h.locator('#dc-asks')).toHaveCount(0);
  page.on('dialog', (d) => d.accept()); await rows.nth(0).click(); await h.locator('[data-dc="del"]').click();
  await expect(rows).toHaveCount(1); expect(await diary()).toBe('Telefonat:3'); await expect(asks).toHaveCount(1);
  // Testdaten: Datei über „Speichern unter“ der Android-App, ohne Datum
  await page.evaluate(() => { location.hash = 'more'; }); await auf(page, '#curve-save'); await page.click('#curve-save'); await expect(page.locator('#curve-status')).toContainText('13 Tage');
  await expect.poll(() => A(page, () => Object.keys(window.__android.saved))).toContain('tageskurve-testdaten.json');
  const out = await A(page, () => new TextDecoder().decode(window.__android.saved['tageskurve-testdaten.json'])); expect(out).not.toMatch(/20\d\d-/); expect(JSON.parse(out).tage[0].benannt.map((b) => b.name)).toEqual(['Telefonat', null]);
  if (process.env.BILDER) await page.locator('#curve-export').screenshot({ path: `${process.env.BILDER}/testdaten.png` });
  await page.click('nav [data-go="home"]');
  // Aktualisieren fragt nur den Puls ab; Vortag hat keine Auffälligkeit
  const asked = await A(page, () => window.__android.asked || 0); await A(page, () => { window.__android.key = true; }); await h.locator('[data-dc="prev"]').click(); await expect(h.locator('.day-title')).toContainText('19. März'); await expect(h).toContainText('Kein Abschnitt');
  await h.locator('[data-dc="next"]').click(); await h.locator('[data-dc="sync"]').click(); await expect.poll(() => A(page, () => window.__android.asked || 0)).toBeGreaterThan(asked);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('Telefonate: einschalten, erlauben, eintragen, Stufe antippen, gelöschte bleiben weg', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await page.clock.setFixedTime(new Date('2026-03-20T19:00:00'));
  await page.evaluate(async () => { // erfundene Werte: ein Tag mit Puls, drei Gespräche heute (eins zu kurz), eins gestern
    const { timeAt } = await import('./daycurve.js'), { mergeBackup } = await import('./garmin.js'), T = '2026-03-20';
    await mergeBackup({ days: [], raw: [{ key: `puls-tag|${T}`, from: T, to: T, at: 1, json: { heartRateValues: Array.from({ length: 560 }, (_, i) => [timeAt(T, i * 2), Math.round((i < 215 ? 55 : 72) + 4 * Math.sin(i / 9))]) } }], state: {}, info: {} });
    window.__later = [[timeAt('2026-03-19', 600), 900], [timeAt(T, 605), 1930], [timeAt(T, 700), 200], [timeAt(T, 900) + 20000, 420]]; location.hash = 'more';
  });
  const card = page.locator('#calls-more'), h = page.locator('[data-view="home"]'), rows = h.locator('#dc-list .dc-row'), pic = async (n, l = page) => { if (process.env.BILDER) for (const scheme of ['light', 'dark']) { await page.emulateMedia({ colorScheme: scheme }); await l.screenshot({ path: `${process.env.BILDER}/${n}-${scheme}.png` }); } };
  const acts = () => page.evaluate(async () => (await window.__ekg.store.allEntries()).filter((e) => e.kind === 'act').map((e) => [e.act_name, e.act_min, e.act_strength])), diary = () => page.evaluate(async () => (await window.__ekg.store.getEntry('day-2026-03-20'))?.activities ?? null), back = () => A(page, () => document.dispatchEvent(new Event('visibilitychange')));
  await expect(card).toContainText('keine Namen oder Nummern'); await expect(page.locator('#todo-calls')).toBeHidden(); await auf(page, '#calls-more'); await pic('anrufe-aus', card); expect(await A(page, () => window.__android.log.includes('calls.get'))).toBe(false);
  await card.getByText('Einschalten').click(); await expect(card).toContainText('Es fehlt noch die Erlaubnis'); await expect(page.locator('#todo-calls')).toHaveText('Freigabe fehlt'); await pic('anrufe-erlaubnis', card); // abgelehnt
  await A(page, () => { window.__android.allow = window.__later; }); await card.getByText('Erlauben', { exact: true }).click();
  await expect(card).toContainText('3 Telefonate sind eingetragen, noch ohne Stufe'); await expect(page.locator('#todo-calls')).toBeHidden(); await pic('anrufe-an', card); expect(await acts()).toEqual([['Telefonat', 15, null], ['Telefonat', 32, null], ['Telefonat', 7, null]]);
  await page.click('nav [data-go="home"]'); await expect(rows).toHaveCount(2); await expect(rows.nth(0)).toContainText('10:05, 32 min'); await expect(h.locator('#dc-svg [data-dc-edit]')).toHaveCount(2); expect(await diary()).toBe(null); await pic('anrufe-tag');
  await rows.nth(0).click(); await expect(page.locator('#dc-form')).toContainText('10:05, 32 min'); if (process.env.BILDER) { await page.waitForTimeout(600); await pic('anrufe-stufe'); } await h.locator('[data-dc-str="2"]').click();
  await expect(page.locator('#dc-form')).toHaveCount(0); await expect(rows.nth(0)).toContainText('mittel'); expect(await diary()).toBe('Telefonat:2'); await expect(h.locator('#dc-list')).toContainText('1 mittel · 1 offen');
  page.on('dialog', (d) => d.accept()); await rows.nth(1).click(); await h.locator('[data-dc="full"]').click(); await expect(page.locator('#dc-start')).toHaveValue('15:00'); await h.locator('[data-dc="del"]').click(); await expect(rows).toHaveCount(1);
  // Zurück in der App: das gelöschte bleibt weg, ein neues kommt dazu
  await A(page, () => window.__android.calls.push([window.__later[3][0] + 3600000, 600])); await back(); await expect(rows).toHaveCount(2); await expect(rows.nth(1)).toContainText('16:00, 10 min');
  await page.evaluate(() => { location.hash = 'more'; }); await card.getByText('Unbewertete löschen').click(); await expect(card).toContainText('Einschalten'); await expect.poll(acts).toEqual([['Telefonat', 32, 2]]);
  await back(); await page.waitForTimeout(300); expect(await acts()).toHaveLength(1);
});

test('Messenger-Anrufe: auch ohne Anrufliste, nicht doppelt, gelöscht beim Ausschalten', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-03-20T19:00:00')); page.on('dialog', (d) => d.accept());
  await page.evaluate(() => { const t = new Date('2026-03-20T14:00').getTime(), m = 60000; window.__t = t; window.__android.talks = [[t, t + 20 * m], [t + 60 * m, t + 63 * m], [t + 120 * m, t + 130 * m]]; location.hash = 'more'; });
  const card = page.locator('#calls-more'), acts = () => page.evaluate(async () => (await window.__ekg.store.allEntries()).filter((e) => e.kind === 'act').map((e) => [e.act_min, e.source]).sort());
  await auf(page, '#calls-more'); await card.getByText('Einschalten').click(); await expect(card).toContainText('2 Telefonate sind eingetragen'); await expect(card).toContainText('auch ohne diese Erlaubnis');
  expect(await A(page, () => [window.__android.pause.on, window.__android.pause.talks])).toEqual([false, true]);
  await A(page, () => { window.__android.allow = [[window.__t + 240 * 60000, 600]]; window.__android.talks.push([window.__t + 240 * 60000, window.__t + 250 * 60000]); }); await card.getByText('Erlauben', { exact: true }).click();
  await expect(card).toContainText('3 Telefonate sind eingetragen'); expect(await acts()).toEqual([[10, 'Android (Anrufliste)'], [10, 'Android (Messenger- oder Videoanruf)'], [20, 'Android (Messenger- oder Videoanruf)']]);
  await card.getByText('Unbewertete löschen').click(); await expect(card).toContainText('Einschalten'); expect(await acts()).toEqual([]); expect(await A(page, () => [window.__android.pause.talks, window.__android.talks.length])).toEqual([false, 0]);
});

test('Gemessene und Garmin-Aktivitäten: stehen von selbst im Tag, bewerten, benennen, gelöschte bleiben weg', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await page.clock.setFixedTime(new Date('2026-03-20T19:00:00'));
  await page.evaluate(async () => { // erfundene Werte: Spaziergang mit Stehen danach, offene Messung, Spaziergang von gestern
    const { timeAt } = await import('./daycurve.js'), { mergeBackup } = await import('./garmin.js'), T = '2026-03-20', { store } = window.__ekg;
    await mergeBackup({ days: [], raw: [{ key: `puls-tag|${T}`, from: T, to: T, at: 1, json: { heartRateValues: Array.from({ length: 560 }, (_, i) => [timeAt(T, i * 2), Math.round((i < 215 ? 55 : i >= 330 && i < 346 ? 98 : 72) + 4 * Math.sin(i / 9))]) } }], state: {}, info: {} });
    const rec = (id, day, min, more) => store.putMeta({ id, started: new Date(timeAt(day, min)).toISOString(), status: 'ok', mode: 'aktivitaet', warnings: [], ...more });
    await rec('geh-1', T, 660, { protocol: 'gehen', activity: 'spaziergang', duration: 2040, wallDuration: 2040, walkEnd: 1920 });
    await rec('offen-1', T, 900, { protocol: 'aktivitaet', activity: 'offen', duration: 1200, wallDuration: 1200 });
    await rec('geh-0', '2026-03-19', 840, { protocol: 'gehen', activity: 'spaziergang', duration: 900, wallDuration: 900, walkEnd: 900 });
    // Uhr: derselbe Spaziergang von heute, dazu gestern einer, den es nur dort gibt
    await mergeBackup({ days: [{ date: T, activities: [{ id: 1, type: 'walking', time: '10:57', duration_s: 2280 }] }, { date: '2026-03-19', activities: [{ id: 2, type: 'walking', time: '09:10', duration_s: 1500 }] }], raw: [], state: {}, info: {} });
    location.hash = 'more';
  });
  const h = page.locator('[data-view="home"]'), rows = h.locator('#dc-list .dc-row'), pic = async (n) => { if (process.env.BILDER) for (const scheme of ['light', 'dark']) { await page.emulateMedia({ colorScheme: scheme }); await page.screenshot({ path: `${process.env.BILDER}/${n}-${scheme}.png` }); } };
  const diary = () => page.evaluate(async () => (await window.__ekg.store.getEntry('day-2026-03-20'))?.activities ?? null), home = async () => { await page.evaluate(() => { location.hash = 'more'; }); await page.click('nav [data-go="home"]'); };
  await page.click('nav [data-go="home"]'); await expect(rows).toHaveCount(2); await expect(h.locator('#dc-svg [data-dc-edit]')).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('11:00, 32 min'); await expect(rows.nth(0)).toContainText('Bewerten'); await expect(rows.nth(1)).toContainText('Benennen'); expect(await diary()).toBe(null); await pic('messung-tag');
  await rows.nth(0).click(); await expect(page.locator('#dc-title')).toHaveText('Spaziergang'); await h.locator('[data-dc-str="1"]').click(); await expect(rows.nth(0)).toContainText('leicht'); expect(await diary()).toBe('Spaziergang:1');
  await rows.nth(1).click(); await expect(page.locator('#dc-title')).toHaveText('Was hast du gemacht?'); await h.locator('[data-dc-str="2"]').click(); await h.locator('[data-dc="save"]').click(); await expect(page.locator('#dc-err')).toContainText('Aktivität wählen');
  await h.locator('[data-dc-name="Haushalt"]').click(); await h.locator('[data-dc="save"]').click(); await expect(rows.nth(1)).toContainText('Haushalt'); expect(await diary()).toBe('Spaziergang:1; Haushalt:2');
  page.on('dialog', (d) => d.accept()); await rows.nth(1).click(); await h.locator('[data-dc="del"]').click(); await expect(rows).toHaveCount(1); await home(); await expect(rows).toHaveCount(1);
  // Gestern: unbewertet verschwindet mit der Messung
  await h.locator('[data-dc="prev"]').click(); await expect(rows).toHaveCount(2); await expect(rows.nth(0)).toContainText('09:10, 25 min'); await expect(rows.nth(1)).toContainText('14:00, 15 min');
  await page.evaluate(async () => { const { store } = window.__ekg, m = await store.getMeta('geh-0'); await store.putMeta({ ...m, deleted_at: new Date().toISOString() }); }); await home(); await expect(h.locator('.day-title')).toContainText('Heute'); await h.locator('[data-dc="prev"]').click(); await expect(h.locator('.day-title')).toContainText('19. März'); await expect(rows).toHaveCount(1); await expect(rows).toContainText('09:10');
});

test('Tageskurve mit wenigen Tagen: vorläufig gegen den Rest des Tages', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await page.clock.setFixedTime(new Date('2026-03-20T19:00:00'));
  await page.evaluate(async () => { // erfundene Werte: zwei Tage mit Puls
    const { timeAt } = await import('./daycurve.js'), { mergeBackup } = await import('./garmin.js'), raw = ['2026-03-19', '2026-03-20'].map((k) => ({ key: `puls-tag|${k}`, from: k, to: k, at: 1, json: { heartRateValues: Array.from({ length: k.endsWith('20') ? 560 : 720 }, (_, i) => [timeAt(k, i * 2), Math.round((i < 215 ? 55 : 72) + 4 * Math.sin(i / 9) + (k.endsWith('20') && i >= 320 && i < 345 ? 24 : 0))]) } }));
    await mergeBackup({ days: [], raw, state: {}, info: {} }); location.hash = 'more';
  });
  await page.click('nav [data-go="home"]'); const h = page.locator('[data-view="home"]');
  await expect(h).toContainText('Vorläufig mit dem Rest des Tages verglichen'); await expect(h).toContainText('bisher 1'); await expect(h.locator('.dc-band')).toHaveCount(0);
  const ask = h.locator('#dc-asks .dc-row'); await expect(ask).toHaveCount(1); await expect(ask).toContainText('10:40–11:30'); await ask.click(); await expect(page.locator('#dc-form')).toContainText('sonst an dem Tag 7');
  if (process.env.BILDER) await page.screenshot({ path: `${process.env.BILDER}/wenig.png` });
});

test('Garmin-Tageslimit: der große Abruf lässt „Puls aktualisieren“ etwas übrig, die Sperre durch Garmin wird unterschieden', async ({ page }) => {
  const r = await page.evaluate(async () => {
    window.__android.key = true;
    const { sync } = await import('./garmin.js'), t = '2026-03-20', n = () => window.__android.asked || 0, out = [];
    for (let i = 0; i < 6; i++) await sync(t, () => {}, 0); out.push(n());
    const one = await sync(t, () => {}, 0, 'puls-tag'); out.push(n()); for (let i = 0; i < 5; i++) await sync(t, () => {}, 0, 'puls-tag'); out.push(n());
    const full = await sync(t, () => {}, 0, 'puls-tag'); out.push(n());
    const next = await sync('2026-03-21', () => {}, 0, 'puls-tag'); out.push(n()); // neuer Tag: letzter Abruftag, dessen Vortag und heute
    window.ekgNative.call = async () => { throw Object.assign(new Error('Sperre'), { name: 'grenze' }); };
    const blocked = await sync('2026-03-21', () => {}, 0), after = await sync('2026-03-21', () => {}, 0, 'puls-tag');
    return { out, one: one.limit, full: full.limit, next: next.done, blocked: blocked.text, after: after.limit };
  });
  expect(r).toEqual({ out: [144, 145, 150, 150, 153], one: null, full: 'app', next: 3, blocked: 'Sperre', after: 'garmin' });
});

test('Puls kommt von selbst: aus dem Hintergrund sofort, dann frisch von Garmin, alles im Tageslimit', async ({ page }) => {
  const visible = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.evaluate(async () => {
    const A = window.__android, g = await import('./garmin.js'), { timeAt } = await import('./daycurve.js');
    const d = new Date(), T = window.__T = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    await g.mergeBackup({ days: [], raw: [], state: {}, info: { at: Date.now(), tried: Date.now(), used: { day: T, n: 10 } } }); // großer Abruf ist nicht fällig
    A.key = true; A.real = window.ekgNative.call; A.pulses = 0;
    window.ekgNative.call = (m, a) => (m === 'garmin.get' ? (A.pulses++, A.name = a.name, Promise.resolve(JSON.stringify({ heartRateValues: [[timeAt(a.to, 0), 61]] }))) : A.real(m, a));
    A.found = { rev: 5, day: T, n: 3, at: Date.now() - 60000, json: JSON.stringify({ heartRateValues: Array.from({ length: 30 }, (_, i) => [timeAt(T, i * 2), 60]) }) };
  });
  await visible();
  await expect(page.locator('#dc-svg')).toBeVisible(); // ohne Tipp gezeichnet
  await expect.poll(() => A(page, () => window.__android.auto)).toEqual({ on: true, day: await A(page, () => window.__T), used: 13, most: 127 });
  expect(await A(page, () => [window.__android.found, window.__android.pulses])).toEqual([null, 0]); // erst eine Minute alt: keine Abfrage
  await page.evaluate(async () => { const db = await new Promise((r) => { const o = indexedDB.open('ekg-garmin-daten'); o.onsuccess = () => r(o.result); });
    await new Promise((r) => { const t = db.transaction('raw', 'readwrite'), s = t.objectStore('raw'), k = `puls-tag|${window.__T}`; s.get(k).onsuccess = (e) => s.put({ ...e.target.result, at: Date.now() - 20 * 60000 }, k); t.oncomplete = r; }); });
  await visible();
  await expect.poll(() => A(page, () => window.__android.pulses)).toBeGreaterThan(0); expect(await A(page, () => window.__android.name)).toBe('puls-tag');
  const n = await A(page, () => window.__android.pulses); await expect.poll(() => A(page, () => window.__android.auto.used)).toBe(13 + n);
  await visible(); await page.waitForTimeout(300); expect(await A(page, () => window.__android.pulses)).toBe(n); // eben geholt
  const r = await page.evaluate(async () => { const g = await import('./garmin.js'), T = window.__T; window.__android.found = { rev: 7, day: T, n: 1, blocked: true }; const fresh = await g.collect(T); return [fresh, (await g.info()).used.n, await g.pulseDue(T, Date.now() + 3600000), (await g.sync(T, () => {}, 0, 'puls-tag')).limit]; });
  expect(r).toEqual([false, 999, false, 'garmin']); // Sperre im Hintergrund gilt überall
  await page.evaluate(() => { location.hash = 'more'; }); await auf(page, '#garmin-more'); await expect(page.locator('#garmin-more')).toContainText('tagsüber etwa alle 30 Minuten');
  await page.click('[data-garmin="auto"]'); await expect(page.locator('#garmin-more')).toContainText('nur bei geöffneter App'); expect(await A(page, () => window.__android.auto.on)).toBe(false);
  await page.evaluate(async () => { await (await import('./garmin.js')).wipe(); }); expect(await page.evaluate(async () => (await (await import('./garmin.js')).info()).auto)).toBe(false);
});

test('Garmin sperrt nach 60 Abfragen: Zahl merken, künftig darunter bleiben, unter „Mehr“ zeigen und vergessen', async ({ page }) => {
  const r = await page.evaluate(async () => {
    window.__android.key = true; const real = window.ekgNative.call, { sync, exportBackup } = await import('./garmin.js'); let n = 0;
    window.ekgNative.call = (m, a) => { if (m !== 'garmin.get') return real(m, a); if (n >= 60) return Promise.reject(Object.assign(new Error('Sperre'), { name: 'grenze' })); n++; return real(m, a); };
    const first = await sync('2026-03-20', () => {}, 0), stop = n; await sync('2026-03-20', () => {}, 0); const same = n;
    n = 0; const codes = []; for (let i = 0; i < 8; i++) codes.push((await sync('2026-03-21', () => {}, 0)).code); for (let i = 0; i < 8; i++) codes.push((await sync('2026-03-21', () => {}, 0, 'puls-tag')).code);
    return { first: first.code, stop, same, next: n, codes: [...new Set(codes)], cap: (await exportBackup()).info.cap };
  });
  expect(r).toEqual({ first: 'grenze', stop: 60, same: 60, next: 58, codes: [null], cap: { n: 60, day: '2026-03-20' } });
  await page.evaluate(() => { location.hash = 'more'; }); await expect(page.locator('#garmin-more')).toContainText('am 20.3.2026 nach 60 Abfragen gesperrt. Die App hört jetzt bei 58 am Tag auf.');
  page.on('dialog', (d) => d.accept()); await auf(page, '#garmin-more'); await page.click('[data-garmin="unlimit"]'); await expect(page.locator('#garmin-more')).not.toContainText('gesperrt');
});

test('Handyzeit und Puls: Streifen unter der Kurve, Puls am Handy, Vergleich im Sitzen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const pics = async (loc, n) => { if (process.env.BILDER) for (const scheme of ['light', 'dark']) { await page.emulateMedia({ colorScheme: scheme }); await loc.screenshot({ path: `${process.env.BILDER}/${n}-${scheme}.png` }); } await page.emulateMedia({ colorScheme: 'light' }); };
  await page.evaluate(async () => { // 10 erfundene Tage bis gestern: am Handy etwa 4 Schläge mehr, mittags Headspace
    const { addDays } = await import('./survey.js'), { timeAt } = await import('./daycurve.js'), { mergeBackup } = await import('./garmin.js'), S = await import('./screentime.js'), { store } = window.__ekg;
    const T = S.dayKey(Date.now()), raw = [], days = [];
    for (let a = 10; a >= 1; a--) {
      const k = addDays(T, -a), on = [[600, 630], [800, 825], [1080, 1120]].map(([x, y]) => [x + a * 2, y + a * 3]), calm = [[720, 735]], inn = (l, m) => l.some(([x, y]) => m >= x && m < y);
      raw.push({ key: `puls-tag|${k}`, from: k, to: k, at: 1, json: { heartRateValues: Array.from({ length: 720 }, (_, i) => [timeAt(k, i * 2), Math.round((i < 215 || i > 690 ? 55 : 70) + 3 * Math.sin(i / 9 + a) + (inn(on, i * 2) ? 2 + (a % 4) : 0) - (inn(calm, i * 2) ? 8 : 0))]) } });
      days.push({ date: k, at: timeAt(addDays(k, 1), 600), seg: [...on.map(([x, y]) => [x * 60, (y - x) * 60, 'org.example.lesen']), ...calm.map(([x, y]) => [x * 60, (y - x) * 60, 'com.getsomeheadspace.android'])].sort((p, q) => p[0] - q[0]) });
    }
    await mergeBackup({ days: [], raw, state: {}, info: {} }); await S.merge({ days, apps: { 'org.example.lesen': 'Lesen', 'com.getsomeheadspace.android': 'Headspace' } });
    await store.setSetting('screenTime', true);
  });
  // Startseite: Streifen am Vortag
  await page.click('nav [data-go="live"]'); await page.click('nav [data-go="home"]'); await page.click('[data-dc="prev"]');
  await expect(page.locator('#dc-svg .dc-phone')).toHaveCount(3); await expect(page.locator('#dc-card .vd-key').last()).toContainText('am Handy'); await expect(page.locator('#dc-card')).not.toContainText('zählt nicht mit'); // Headspace fehlt
  await pics(page.locator('#dc-card'), 'handy-streifen');
  // Verlauf
  await page.click('nav [data-go="history"]'); await page.click('[data-tab="bildschirm"]');
  const pulse = page.locator('#scr-pulse'); await expect(pulse).toContainText('Ob dich das Handy anstrengt, zeigt das nicht'); await pulse.locator('#to-sit').click(); await expect(page.locator('#scr-sit')).toBeInViewport(); await expect(pulse).toContainText('Aus 10 Tagen mit 30 Handyphasen'); await expect(pulse.locator('.pp-dot')).toHaveCount(10);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await pics(pulse, 'puls-am-handy');
  // Vergleich im Sitzen, auf Sekunden verkürzt: zählt deshalb nicht, der Ablauf ist derselbe
  await page.evaluate(async () => { Object.assign((await import('./phonepulse.js')).SIT, { lead: 2, step: 4 }); });
  await page.evaluate(() => { const c = window.EkgNative.call; window.__sig = []; window.EkgNative.call = (id, m, a) => { if (m === 'signal.set') { window.__sig.push(JSON.parse(a).list); window.ekgNative._answer(id, true, null); } else c(id, m, a); }; });
  await pics(page.locator('#scr-sit'), 'vergleich-karte');
  await page.click('#sit-start');
  await expect(page.locator('#ms-title')).toHaveText('Handy-Vergleich'); await expect(page.locator('#phase')).toHaveText('Ankommen: ruhig sitzen'); await expect(page.locator('#toggle-live')).toBeHidden();
  expect(await A(page, () => window.__sig[0].map((x) => x.ms))).toEqual([2000, 6000, 10000]); expect(await A(page, () => window.__sig[0][0].text)).toContain('Handy normal benutzen');
  await expect.poll(() => A(page, () => (window.__android.pause?.quiet || 0) > Date.now() + 50000)).toBe(true); // die Warnung bei langer Handyzeit schweigt so lange
  await expect(page.locator('#phase')).toContainText('Handy normal benutzen', { timeout: 15000 });
  await pics(page.locator('#ms-box'), 'vergleich-laeuft');
  await A(page, () => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await page.waitForTimeout(1000);
  await A(page, () => { delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); });
  await expect(page.locator('#alert')).toBeHidden(); // andere App gehört hier dazu
  await expect(page.locator('#result')).toContainText('Handy-Vergleich · 0:10', { timeout: 30000 });
  expect(await A(page, () => window.__android.pause.quiet)).toBe(0);
  const m = await page.evaluate(async () => { const x = (await window.__ekg.store.allMeta()).at(-1); return { p: x.protocol, s: x.compare.steps, st: x.status, lage: x.patch.posture, w: x.warnings.length, last: window.__sig.at(-1).length }; });
  expect(m).toMatchObject({ p: 'handyvergleich', st: 'completed', lage: 'sitzend', w: 0, last: 0 }); expect(m.s.map((x) => x.key)).toEqual(['handy', 'ohne']);
  expect(m.s[1].start_s).toBeCloseTo(m.s[0].end_s, 3); expect(m.s[1].end_s - m.s[1].start_s).toBeCloseTo(4, 3);
  // 6 gültige Vergleiche
  await page.evaluate(async () => {
    const { store } = window.__ekg, meta = (await store.allMeta()).at(-1), a = await store.getAnalysis(meta.id);
    for (let i = 1; i <= 7; i++) { const id = 'v' + i, bad = i === 7, steps = [{ key: i % 2 ? 'handy' : 'ohne', start_s: 60, end_s: 660 }, { key: i % 2 ? 'ohne' : 'handy', start_s: 660, end_s: 1260 }];
      await store.putMeta({ ...meta, id, started: new Date(Date.now() - (i + 20) * 86400000).toISOString() }); await store.putAnalysis({ ...a, id, vergleich: { valid: !bad, why: bad ? 'vorzeitig beendet' : null, first: steps[0].key, steps, handy: { puls: 72 + (i % 3), rmssd: 28 }, ohne: { puls: 69, rmssd: 33 + (i % 2) } } }); }
  });
  await page.click('nav [data-go="history"]'); await page.click('[data-tab="bildschirm"]');
  const sit = page.locator('#scr-sit'); await expect(sit).toContainText('4 Schläge höher'); await expect(sit).toContainText('Aus 6 Vergleichen'); await expect(sit).toContainText('RMSSD: am Handy im Mittel');
  await sit.locator('summary').click(); await expect(sit.locator('li')).toHaveCount(7); await expect(sit).toContainText('zählt nicht:');
  await pics(sit, 'vergleich-summe');
  // zählt nicht als Ruhemessung
  await page.click('[data-tab="ruhe"]'); await expect(page.locator('#history')).toContainText('Handy-Vergleich');
});

test('Gesamtbelastung: Zahl, Vergleich bis zur selben Uhrzeit, Kopfarbeit zählt mit, früherer Tag', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await page.clock.setFixedTime(new Date('2026-03-20T19:00:00'));
  await page.evaluate(async () => { // erfundene Werte: 12 Vergleichstage, 6 davon mit Bewertung, heute bis 18:38
    window.__android.key = true;
    const { addDays } = await import('./survey.js'), { timeAt } = await import('./daycurve.js'), { mergeBackup } = await import('./garmin.js'), T = '2026-03-20', raw = [], days = [];
    for (let a = 12; a >= 0; a--) {
      const k = addDays(T, -a), v = [];
      for (let m = 0; m < (a ? 1440 : 1120); m += 2) { const wake = m > 430 && m < 1350; v.push([timeAt(k, m), Math.round((wake ? 70 + (a % 3) + 8 * Math.sin(m / 40 + a) : 52) + (!a && m >= 640 && m < 690 ? 27 : 0))]); }
      raw.push({ key: `puls-tag|${k}`, from: k, to: k, at: 1, json: { heartRateValues: v } }); days.push({ date: k, sleep_start: Date.parse(addDays(k, -1) + 'T22:40:00Z'), sleep_end: Date.parse(k + 'T07:10:00Z') });
      if (a > 0 && a < 7) await window.__ekg.store.putEntry({ entry_id: 'act-alt' + a, kind: 'act', datetime: new Date(timeAt(k, 900)).toISOString(), act_name: 'Telefonat', act_min: 20, act_strength: 2 });
    }
    await window.__ekg.store.putEntry({ entry_id: 'act-heute', kind: 'act', datetime: new Date(timeAt(T, 840)).toISOString(), act_name: 'Telefonat', act_min: 60, act_strength: null });
    await mergeBackup({ days, raw, state: {}, info: {} }); location.hash = 'more';
  });
  await page.click('nav [data-go="home"]'); const l = page.locator('#day-load'), score = async () => Number(await l.locator('.dl-n b').textContent());
  const title = l.locator('.dl-k'), parts = async () => { const t = await l.locator('.dl-s').textContent(); return [Number(t.match(/Puls (\d+)/)[1]), Number(t.match(/Kopf und Gefühle (\d+)/)[1])]; };
  await expect(title).toHaveText('Gesamtbelastung bisher'); await expect(l).toContainText('sonst bis jetzt'); await expect(l).toContainText('1 h ohne Bewertung'); const before = await score();
  await page.locator('#dc-list .dc-row').first().click(); await page.locator('#dc-form [data-dc-str="3"]').click(); await page.locator('#dc-form [data-dc="save"]').click();
  await expect(l).toContainText('1 h schwer'); await expect.poll(score).toBeGreaterThan(before);
  const [p, h] = await parts(); expect(h).toBeGreaterThan(0); expect(p + h).toBe(await score());
  await expect(l).toContainText('mehr als sonst'); await expect(l.locator('svg.dl-bar')).toHaveAttribute('aria-label', /von 100, davon Puls \d+, Kopf und Gefühle \d+, .*mehr als sonst, Stand 18:38 Uhr/);
  if (process.env.BILDER) for (const scheme of ['light', 'dark']) { await page.emulateMedia({ colorScheme: scheme }); await page.locator('#dc-card').screenshot({ path: `${process.env.BILDER}/load-${scheme}.png` }); }
  const now = await score();
  await page.click('[data-dc="prev"]'); await expect(title).toHaveText('Gesamtbelastung'); expect(Math.abs((await score()) - 50)).toBeLessThan(12);
  // Tag ohne geistige Einträge: gerechnet wird mit dem üblichen Wert, er wirkt nicht leichter
  for (let i = 0; i < 6; i++) await page.click('[data-dc="prev"]');
  await expect(page.locator('#day-head')).toContainText('13. März'); await expect(l).toContainText('nichts eingetragen'); expect(Math.abs((await score()) - 50)).toBeLessThan(12);
  if (process.env.BILDER) { await page.emulateMedia({ colorScheme: 'light' }); await page.locator('#dc-card').screenshot({ path: `${process.env.BILDER}/load-leer.png` }); }
  // dieselbe Zahl in der Kurve darunter und im Überblick, auch wenn an einem Tag viel eingetragen ist
  await page.evaluate(async () => { const { addDays } = await import('./survey.js'); for (let a = 0; a < 10; a++) { const k = addDays('2026-03-20', -a); await window.__ekg.store.putEntry({ entry_id: 'day-' + k, kind: 'day', datetime: k + 'T12:00:00', wellbeing_0_10: 4 + (a % 3), activities: a ? 'Einkaufen:1' : 'Einkaufen:3; Haushalt:3; Kochen:3', q_crash: 0 }); } });
  await page.click('nav [data-go="history"]'); await expect(page.locator('.ov-key')).toContainText('Belastung ab 60 von 100'); await expect(page.locator('.ov-tile', { hasText: 'Belastung' })).toContainText(`${now} von 100`); await expect(page.locator('#history')).not.toContainText('Punkte');
  if (process.env.BILDER) await page.screenshot({ path: `${process.env.BILDER}/ueberblick.png` });
  await page.click('nav [data-go="home"]'); await expect(page.locator('#ht-key')).toContainText(`${now}von 100, bisher`);
  if (process.env.BILDER) await page.locator('#home-trend').screenshot({ path: `${process.env.BILDER}/trend.png` });
  await expect(page.locator('#ht-svg')).toBeVisible(); // gefüllt wird die Seite schon, bevor sie sichtbar ist
  await page.locator('#ht-svg').press('ArrowLeft'); await expect(page.locator('#ht-key')).not.toContainText('bisher'); await expect(page.locator('#ht-key')).toContainText('von 100');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('Gefundenes Update steht nach dem Neustart gleich wieder da; eine Suche ohne Netz zählt nicht', async ({ page }) => {
  await page.evaluate(async () => { const { store } = window.__ekg; await store.setSetting('updateFound', { version: '99.1.0', notes: 'Erfundene Neuerung' }); await store.setSetting('updateTried', Date.now()); });
  await page.reload(); await expect(page.locator('#app-update')).toBeVisible(); await expect(page.locator('#app-update-v')).toHaveText('99.1.0');
  expect(await A(page, () => window.__android.checks || 0)).toBe(0);
});

test('Tage schnell zurückblättern: jeder Tipp zählt, der letzte Tag bleibt stehen', async ({ page }) => {
  await page.evaluate(() => { const b = document.querySelector('#day-head [data-dc="prev"]'); b.click(); b.click(); b.click(); });
  const want = await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - 3); return d.toLocaleDateString('de-DE', { day: 'numeric', month: 'long' }); });
  await expect(page.locator('#day-head')).toContainText(want); await page.waitForTimeout(500); await expect(page.locator('#day-head')).toContainText(want);
});
