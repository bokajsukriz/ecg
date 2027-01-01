// Spielt im Emulator echte Updates ein: fremde Signatur, gleiche Version, abgebrochen, mit und ohne Rückfrage. Aufruf aus emulator.sh.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { adb, attach, js, until, tap, check, eq, sleep, finish } from './device.mjs';
const apk = process.argv[2], P = 'de.ekglogger';
const code = () => Number(adb('shell', `dumpsys package ${P} | grep -m1 versionCode`).match(/versionCode=(\d+)/)[1]);
const lay = (f) => { execFileSync('adb', ['shell', `run-as ${P} sh -c 'mkdir -p cache && cat > cache/update.apk'`], { input: readFileSync(f) }); };
const go = () => js('ekgNative.call("debug.update").then(() => "ok", (e) => e.name)');
const start = async () => { adb('shell', 'am', 'start', '-W', '-n', `${P}/.MainActivity`); await sleep(5000); await attach(); await until('Start', 'window.__ekgReady'); };
const installed = async (c) => { for (let i = 0; i < 40; i++) { try { if (code() === c) return; } catch { /* wird gerade ersetzt */ } await sleep(1000); } throw new Error(`Version ${code()} statt ${c}`); };
const counting = async (when, s = 40) => { for (let i = 0; i < s; i++) { if (/Handyzeit wird/.test(adb('shell', 'dumpsys notification --noredact | grep android.title; true'))) return; await sleep(1000); } throw new Error(`zählt ${when} nicht`); };
const alt = code();
await start();
await check('Update ohne Erlaubnis: führt zu den Einstellungen', async () => { adb('shell', 'appops', 'set', P, 'REQUEST_INSTALL_PACKAGES', 'deny'); eq(await go(), 'erlaubnis'); await sleep(2000); return adb('shell', 'dumpsys activity activities | grep -i -m1 resumedactivity').trim().slice(0, 120); });
adb('shell', 'appops', 'set', P, 'REQUEST_INSTALL_PACKAGES', 'allow'); await start();
await check('fremde Signatur wird abgelehnt', async () => { lay(apk + '.fremd'); eq(await go(), 'abgelehnt'); eq(code(), alt); });
await check('gleiche Version wird abgelehnt', async () => { lay(apk); eq(await go(), 'abgelehnt'); });
await check('abgebrochen: App läuft weiter', async () => { lay(apk + '.neu1'); await js('void (window.__u = ekgNative.call("debug.update", { ask: true }).catch((e) => e.name))'); await tap(/^(cancel|abbrechen)$/i); eq(await js('window.__u'), 'AbortError'); eq(code(), alt); });
await check('Update mit Rückfrage (bis Android 11), Daten bleiben', async () => {
  const n = await js('__ekg.store.allMeta().then((m) => m.length)');
  lay(apk + '.neu1'); await js('void ekgNative.call("debug.update", { ask: true }).catch(() => {})'); await tap(/^(update|install|aktualisieren|installieren)$/i);
  await installed(alt + 1); await start(); return eq(await js('__ekg.store.allMeta().then((m) => m.length)'), n);
});
await check('Update ohne Rückfrage (ab Android 12), die Warnung läuft danach ohne Öffnen weiter', async () => {
  adb('shell', 'pm', 'grant', P, 'android.permission.POST_NOTIFICATIONS'); await js('ekgNative.call("pause.set", { on: true, min: 10, skip: {} })'); await sleep(2000);
  lay(apk + '.neu2'); await js('void ekgNative.call("debug.update").catch(() => {})'); await installed(alt + 2);
  await counting('nach dem Update'); await start();
});
await check('Neustart des Handys: die Warnung läuft ohne Öffnen weiter', async () => {
  await js('__ekg.store.setSetting("screenTime", true).then(() => __ekg.store.setSetting("warn", true))'); // sonst schaltet die App sie beim Öffnen aus
  await js('ekgNative.call("pause.set", { on: true, min: 10, skip: {} })'); await sleep(2000);
  adb('reboot'); execFileSync('timeout', ['240', 'adb', 'wait-for-device', 'shell', 'while [ "$(getprop sys.boot_completed)" != 1 ]; do sleep 2; done']);
  await counting('nach dem Neustart', 120);
});
finish();
