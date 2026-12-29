// Werkzeuge für die Prüfung: bedienen die App im Emulator über die Entwickler-Schnittstelle der WebView (nur in der Prüf-Fassung offen). Alle Werte erfunden.
import { execFileSync } from 'node:child_process';
export const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 1 << 26 });
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, seq = 0; const wait = new Map();
export async function attach() {
  ws?.close();
  const pid = adb('shell', 'pidof', 'de.ekglogger').trim();
  adb('forward', 'tcp:9222', `localabstract:webview_devtools_remote_${pid}`);
  const list = await (await fetch('http://127.0.0.1:9222/json')).json();
  ws = new WebSocket(list.find((x) => x.type === 'page').webSocketDebuggerUrl);
  ws.onmessage = (m) => { const d = JSON.parse(m.data); wait.get(d.id)?.(d); wait.delete(d.id); };
  ws.onclose = () => { for (const f of wait.values()) f({ closed: true }); wait.clear(); };
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
}
export const cmd = (method, params = {}) => new Promise((res) => { if (ws.readyState !== 1) return res({ closed: true }); const id = ++seq; wait.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
export async function js(expression) {
  const a = await cmd('Runtime.evaluate', { expression: `(async()=>(${expression}))()`, awaitPromise: true, returnByValue: true, userGesture: true });
  if (a.closed) { console.log('     Verbindung zur Seite neu aufgebaut'); await attach(); throw new Error('Verbindung zur Seite getrennt'); }
  const r = a.result; if (!r) throw new Error(JSON.stringify(a.error));
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || JSON.stringify(r.exceptionDetails.exception));
  return r.result.value;
}
export async function until(what, expr, ms = 30000) { const end = Date.now() + ms; for (;;) { const v = await js(expr).catch((e) => 'FEHLER ' + e.message); if (v && !String(v).startsWith('FEHLER')) return v; if (Date.now() > end) throw new Error(`${what}: ${v}`); await sleep(400); } }
/** Auf eine Schaltfläche von Android selbst tippen */
export async function tap(re) {
  for (let i = 0; i < 25; i++) {
    let x = ''; try { adb('shell', 'uiautomator', 'dump', '/sdcard/u.xml'); x = adb('shell', 'cat', '/sdcard/u.xml'); } catch { /* noch in Bewegung */ }
    const n = (x.match(/<node [^>]*>/g) || []).find((t) => re.test(t.match(/ text="([^"]*)"/)?.[1] || ''));
    if (n) { const [a, b, c, d] = n.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/).slice(1).map(Number); adb('shell', 'input', 'tap', String((a + c) >> 1), String((b + d) >> 1)); return; }
    await sleep(800);
  }
  throw new Error(`Schaltfläche ${re} nicht gefunden`);
}
let bad = 0;
export async function check(name, fn) { try { const v = await fn(); console.log(`ok   ${name}${v === undefined ? '' : ': ' + JSON.stringify(v)}`); } catch (e) { bad++; console.log(`FEHL ${name}: ${e.message}`); try { console.log('     zu sehen: ' + (adb('shell', 'uiautomator dump /sdcard/u.xml >/dev/null; cat /sdcard/u.xml').match(/ text="[^"]+"/g) || []).slice(0, 25).join('')); } catch { /* egal */ }; } }
export const eq = (a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} statt ${JSON.stringify(b)}`); return a; };

export function finish() { ws.close(); process.stdout.write('', () => process.exit(bad ? 1 : 0)); }
