// Bedient die App im Emulator über die Entwickler-Schnittstelle der WebView (nur in der Prüf-Fassung offen). Alle Werte erfunden.
import { execFileSync } from 'node:child_process';
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 1 << 26 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, seq = 0; const wait = new Map();
async function attach() {
  ws?.close();
  const pid = adb('shell', 'pidof', 'de.ekglogger').trim();
  adb('forward', 'tcp:9222', `localabstract:webview_devtools_remote_${pid}`);
  const list = await (await fetch('http://127.0.0.1:9222/json')).json();
  ws = new WebSocket(list.find((x) => x.type === 'page').webSocketDebuggerUrl);
  ws.onmessage = (m) => { const d = JSON.parse(m.data); wait.get(d.id)?.(d); wait.delete(d.id); };
  ws.onclose = () => { for (const f of wait.values()) f({ closed: true }); wait.clear(); };
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
}
const cmd = (method, params = {}) => new Promise((res) => { if (ws.readyState !== 1) return res({ closed: true }); const id = ++seq; wait.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
async function js(expression) {
  const a = await cmd('Runtime.evaluate', { expression: `(async()=>(${expression}))()`, awaitPromise: true, returnByValue: true, userGesture: true });
  if (a.closed) { console.log('     Verbindung zur Seite neu aufgebaut'); await attach(); throw new Error('Verbindung zur Seite getrennt'); }
  const r = a.result; if (!r) throw new Error(JSON.stringify(a.error));
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || JSON.stringify(r.exceptionDetails.exception));
  return r.result.value;
}
async function until(what, expr, ms = 30000) { const end = Date.now() + ms; for (;;) { const v = await js(expr).catch((e) => 'FEHLER ' + e.message); if (v && !String(v).startsWith('FEHLER')) return v; if (Date.now() > end) throw new Error(`${what}: ${v}`); await sleep(400); } }
/** Auf eine Schaltfläche von Android selbst tippen */
async function tap(re) {
  for (let i = 0; i < 25; i++) {
    let x = ''; try { adb('shell', 'uiautomator', 'dump', '/sdcard/u.xml'); x = adb('shell', 'cat', '/sdcard/u.xml'); } catch { /* noch in Bewegung */ }
    const n = (x.match(/<node [^>]*>/g) || []).find((t) => re.test(t.match(/ text="([^"]*)"/)?.[1] || ''));
    if (n) { const [a, b, c, d] = n.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/).slice(1).map(Number); adb('shell', 'input', 'tap', String((a + c) >> 1), String((b + d) >> 1)); return; }
    await sleep(800);
  }
  throw new Error(`Schaltfläche ${re} nicht gefunden`);
}
let bad = 0;
async function check(name, fn) { try { const v = await fn(); console.log(`ok   ${name}${v === undefined ? '' : ': ' + JSON.stringify(v)}`); } catch (e) { bad++; console.log(`FEHL ${name}: ${e.message}`); try { console.log('     zu sehen: ' + (adb('shell', 'uiautomator dump /sdcard/u.xml >/dev/null; cat /sdcard/u.xml').match(/ text="[^"]+"/g) || []).slice(0, 25).join('')); } catch { /* egal */ }; } }
const eq = (a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} statt ${JSON.stringify(b)}`); return a; };

await attach();
await check('Start', () => until('Start', 'window.__ekgReady && !document.getElementById("boot-error") && navigator.userAgent'));
await check('Ausstattung', async () => eq(await js('[location.href, isSecureContext, "serviceWorker" in navigator, typeof navigator.vibrate, !!navigator.bluetooth, document.querySelector(".web-only").offsetParent === null]'), ['https://appassets.androidplatform.net/', true, false, 'function', true, true]));
await check('kein Netz im Web-Teil', async () => eq(await js('Promise.all(["https://personal.connectapi.garmin.com/", "/gibtsnicht.js"].map((u) => fetch(u).then((r) => r.status, () => "gesperrt")))'), ['gesperrt', 404]));
await check('Schlüsselspeicher', async () => eq(await js('ekgNative.call("debug.vault")'), 'ü1'));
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
ws.close();
process.exit(bad ? 1 : 0);
