// Prüft die App im Emulator (nur in der Prüf-Fassung möglich). Alle Werte erfunden.
import { execFileSync } from 'node:child_process';
import { adb, sleep, attach, cmd, js, until, tap, check, eq, finish } from './device.mjs';

await attach();
await check('Start', () => until('Start', 'window.__ekgReady && !document.getElementById("boot-error") && navigator.userAgent'));
await check('Ausstattung', async () => eq(await js('[location.href, isSecureContext, "serviceWorker" in navigator, typeof navigator.vibrate, !!navigator.bluetooth, document.querySelector(".web-only").offsetParent === null]'), ['https://appassets.androidplatform.net/', true, false, 'function', true, true]));
await check('kein Netz im Web-Teil', async () => eq(await js('Promise.all(["https://personal.connectapi.garmin.com/", "/gibtsnicht.js"].map((u) => fetch(u).then((r) => r.status, () => "gesperrt")))'), ['gesperrt', 404]));
await check('Schlüsselspeicher', async () => eq(await js('ekgNative.call("debug.vault")'), 'ü1'));
await check('Abruf im Hintergrund: Android nimmt den Auftrag an', async () => eq(await js('ekgNative.call("debug.job")'), true));
await js('document.getElementById("welcome-empty").click()');
await cmd('Page.navigate', { url: 'https://appassets.androidplatform.net/?demo&speed=40' }); await sleep(3000);
await check('Messung mit Demo-Gurt, Auswertung', async () => {
  await until('Startseite', '!document.querySelector("[data-view=home]").hidden');
  await js('document.querySelector("[data-mode=ruhe]").click()');
  return (await until('Ergebnis', 'document.querySelector("[data-view=result] .tiles")?.innerText', 90000)).replace(/\s+/g, ' ').slice(0, 160);
});
await check('Backup-Ordner wählen und schreiben', async () => {
  await js('void (window.__pick = ekgNative.call("dir.pick", { start: "content://com.android.externalstorage.documents/document/primary%3ADocuments%2FSicherung" }).then((d) => ekgNative.dir(d)))');
  await tap(/use this folder|diesen ordner/i); await tap(/^(allow|zulassen)$/i);
  const b = 'window.__pick.then(async (dir) => { await __ekg.store.setSetting("backupDir", dir); const r = await __ekg.backup.autoBackup({ dir, force: true }); return [dir.name, r.ok, r.text]; })';
  eq((await js(b)).slice(0, 2), ['Sicherung', true]); eq((await js(b))[1], true); // zweites Mal: ersetzen
  eq(adb('shell', 'ls', '/sdcard/Documents/Sicherung').trim(), 'hrv-backup.zip');
  adb('pull', '/sdcard/Documents/Sicherung/hrv-backup.zip', '/tmp/pruefung.zip'); execFileSync('unzip', ['-tq', '/tmp/pruefung.zip']);
  return eq(await js('__ekg.store.getSetting("backupDir").then((d) => d.getFileHandle("hrv-backup.zip")).then((h) => h.getFile()).then(async (f) => f.size > 1000 && new Uint8Array(await f.arrayBuffer())[0])'), 0x50);
});
await check('Teilen', async () => { await js('navigator.share({ files: [new File(["x"], "a.txt")] })'); await sleep(2500); const t = adb('shell', 'dumpsys activity activities | grep -i -m3 resumed'); adb('shell', 'input', 'keyevent', 'BACK'); if (!/chooser|resolver|intentresolver/i.test(t)) throw new Error(t); });
await check('Bildschirm anlassen', async () => { await js('navigator.wakeLock.request("screen").then((l) => void (window.__l = l))'); const t = adb('shell', 'dumpsys window | grep -c KEEP_SCREEN_ON').trim(); await js('window.__l.release()'); if (!Number(t)) throw new Error('nicht gesetzt'); });
await check('Vibration', async () => eq(await js('navigator.vibrate(1100)'), true));
await check('Bildschirmzeit: Zugriff, Zeiten je App', async () => {
  eq(await js('ekgNative.call("usage.status")'), { supported: true, granted: false });
  await js('ekgNative.call("usage.open", {})'); await sleep(2500);
  const seen = adb('shell', 'dumpsys activity activities | grep -i -m1 resumed').trim();
  adb('shell', 'input', 'keyevent', 'BACK'); await sleep(1500);
  adb('shell', 'appops', 'set', 'de.ekglogger', 'GET_USAGE_STATS', 'allow');
  eq((await js('ekgNative.call("usage.status")')).granted, true);
  const r = await js('ekgNative.call("usage.get", { from: Date.now() - 86400000 })');
  eq([Object.keys(r).sort().join(), r.first > 0], ['apps,first,now,on', true]);
  return `${r.on.length} Zeiträume, ${JSON.stringify(r.apps)}; Einstellungen: ${seen.slice(-90)}`;
});
await check('Telefonate: Frage von Android, Anrufliste', async () => {
  for (const [t, d, k] of [[1767225600000, 600, 1], [1767229200000, 301, 2], [1767232800000, 120, 1], [1767236400000, 900, 3]]) adb('shell', `content insert --uri content://call_log/calls --bind number:s:0000 --bind date:l:${t} --bind duration:i:${d} --bind type:i:${k} --bind new:i:0`);
  await js('void (window.__ask = ekgNative.call("calls.ask"))'); await tap(/^(allow|zulassen)$/i);
  eq(await js('window.__ask'), true);
  return eq(await js('ekgNative.call("calls.get", { min: 300 })'), [[1767225600000, 600], [1767229200000, 301]]);
});
const pausePid = () => { try { return adb('shell', 'pidof', 'de.ekglogger:pause').trim(); } catch { return ''; } };
const hints = () => adb('shell', 'dumpsys notification --noredact | grep -E "android.title=.*(Minuten am Handy|Handyzeit wird)"; true');
/** Letzte Ereignisse der Nutzungsdaten, falls etwas nicht stimmt */
const events = () => adb('shell', 'dumpsys usagestats | grep -oE "time=.*type=(SCREEN|KEYGUARD|DEVICE|ACTIVITY_RESUMED)[A-Z_]*.*" | cut -c1-150 | tail -30; dumpsys window | grep -iE "mDreamingLockscreen|isKeyguardShowing|showing=" | head -4; true').replace(/\s+/g, ' ');
const wait = async (what, fn, s = 40) => { for (let i = 0; i < s; i++) { if (fn()) return; await sleep(1000); } throw new Error(`${what}: ${hints()} pid ${pausePid()}; ${events()}`); };
await check('Warnung bei langer Handyzeit: Erlaubnis, eigener Prozess, nur in anderen Apps', async () => {
  await js('void (window.__ask = ekgNative.call("pause.ask"))'); await tap(/^(allow|zulassen)$/i); eq((await js('window.__ask')).notes, true);
  await js('ekgNative.call("pause.set", { on: true, min: 0.15, skip: {} })'); await wait('Dienst läuft', () => pausePid() && /wird gez/.test(hints()));
  await sleep(12000); if (/Minuten am Handy/.test(hints())) throw new Error('warnt in PAISPace selbst');
  adb('shell', 'am', 'start', '-W', '-a', 'android.settings.SETTINGS'); await wait('Warnung', () => /Minuten am Handy/.test(hints()));
  return adb('shell', 'dumpsys activity services de.ekglogger/.Pause | grep -m2 -E "isForeground|startForegroundCount"; dumpsys meminfo de.ekglogger:pause | grep -m1 "TOTAL PSS"').trim().replace(/\s+/g, ' ');
});
await check('Warnung: Android beendet den Prozess, er kommt wieder', async () => {
  const old = pausePid(); adb('shell', 'su', '0', 'kill', '-9', old); await wait('neuer Prozess', () => pausePid() && pausePid() !== old && /wird gez/.test(hints()), 90);
  await wait('Warnung', () => /Minuten am Handy/.test(hints()));
});
const shows = (re) => { try { adb('shell', 'uiautomator', 'dump', '/sdcard/u.xml'); return re.test(adb('shell', 'cat', '/sdcard/u.xml')); } catch { return false; } };
const over = () => /PAISPace Warnung/.test(adb('shell', 'dumpsys window windows | grep -E "Window #"; true')), FILES = ['shell', 'am', 'start', '-W', '-n', 'com.android.documentsui/.files.FilesActivity']; // die Einstellungen von Android blenden fremde Fenster selbst aus
await check('Warnung über den ganzen Bildschirm: bleibt bei Zurück und Start, weicht PAISPace und Anrufen, geht mit dem Knopf', async () => {
  adb('shell', 'appops', 'set', 'de.ekglogger', 'SYSTEM_ALERT_WINDOW', 'allow'); adb('shell', 'am', 'start', '-W', '-n', 'de.ekglogger/.MainActivity'); await sleep(1500);
  await js('Promise.all([["screenTime", true], ["warn", true], ["warnMin", 1]].map(([k, v]) => __ekg.store.setSetting(k, v)))'); // die App sagt Android bei jeder Rückkehr, was eingestellt ist
  await js('ekgNative.call("pause.set", { on: true, min: 1, skip: {} })'); adb(...FILES); await wait('Vollbild', over, 90); await sleep(1000);
  const png = execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1 << 26 }); console.log(`BILD ${png.toString('base64')}`);
  if (!shows(/Verstanden/)) throw new Error('Text nicht zu sehen');
  adb('shell', 'input', 'keyevent', 'BACK'); adb('shell', 'input', 'keyevent', 'HOME'); await sleep(2500); if (!over()) throw new Error('ging ohne Knopf weg');
  adb('shell', 'am', 'start', '-W', '-n', 'de.ekglogger/.MainActivity'); await wait('weicht PAISPace', () => !over(), 10);
  adb(...FILES); await wait('wieder da', over, 15);
  adb('emu', 'gsm', 'call', '5550100'); await wait('weicht dem Anruf', () => !over(), 15); adb('emu', 'gsm', 'cancel', '5550100'); await wait('nach dem Anruf wieder da', over, 75);
  await sleep(1800); await tap(/^Verstanden$/); await wait('weggetippt', () => !over(), 5);
});
await check('Warnung: ausgeschaltet ist sie weg', async () => {
  adb('shell', 'am', 'start', '-W', '-n', 'de.ekglogger/.MainActivity'); await sleep(1500); await js('__ekg.store.setSetting("warn", false)'); await js('ekgNative.call("pause.set", { on: false, min: 10 })'); await wait('weg', () => !hints().trim());
});
await check('Rückfrage und Neustart: Daten sind noch da', async () => {
  adb('shell', 'am', 'force-stop', 'de.ekglogger'); adb('shell', 'am', 'start', '-W', '-n', 'de.ekglogger/.MainActivity'); await sleep(5000); await attach();
  await until('Start', 'window.__ekgReady'); return eq(await js('Promise.all([__ekg.store.allMeta().then((m) => m.length), __ekg.backup.dirState()])'), [1, 'granted']);
});
await check('Umzug: neue Installation, Backup über die Dateiauswahl einspielen', async () => {
  adb('shell', 'pm', 'clear', 'de.ekglogger'); adb('shell', 'am', 'start', '-W', '-n', 'de.ekglogger/.MainActivity'); await sleep(5000); await attach();
  await until('Willkommen', '!document.querySelector("[data-view=welcome]").hidden');
  await js('document.getElementById("welcome-file").click()');
  await tap(/hrv-backup/);
  await until('Vorschau', '(() => { const b = document.getElementById("import-go"); if (!b || b.disabled) return false; b.click(); return true; })()');
  return eq(await until('Import', '__ekg.store.allMeta().then((m) => m.length)', 60000), 1);
});
await js('void (location.hash = "home")').catch(() => {}); await sleep(1500);
const shot = (await cmd('Page.captureScreenshot', { format: 'jpeg', quality: 45 })).result?.data;
if (shot) console.log(`BILD ${shot}`);
finish();
