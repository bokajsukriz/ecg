// Handy auf dem Bauch: Messwerte des Beschleunigungssensors aus der Android-App (Belly.java), in der Demo nachgebildet.
// Im Browser fehlt die Auswahl: Dort sind die Werte auf 0,1 m/s² gerundet, das ist zu grob.
const DEMO = new URLSearchParams(globalThis.location?.search || '').has('demo');
export const available = () => !!globalThis.ekgNative?.on || DEMO;
let timer = null;

/** push([[Uhrzeit ms, x, y, z in m/s²], …]). demo: { fill(Uhrzeit ms) → 0…1, speed }. Fehler: kein Sensor */
export async function start(push, demo = null) {
  await stop();
  const N = globalThis.ekgNative;
  if (N?.on) {
    N.on('motion', ({ t, v }) => { const out = []; for (let i = 0; i + 3 < v.length; i += 4) out.push([t + v[i], v[i + 1] / 1000, v[i + 2] / 1000, v[i + 3] / 1000]); push(out); });
    if (!(await N.call('motion.start'))) { stop(); throw new Error('Dieses Handy hat keinen Beschleunigungssensor'); }
    return;
  }
  let last = Date.now(); const step = 100 / (demo.speed || 1);
  timer = setInterval(() => {
    const out = [], now = Date.now();
    for (; last < now; last += step) { const a = (12 + 2.5 * demo.fill(last)) * Math.PI / 180, r = () => (Math.random() - 0.5) * 0.03; out.push([last, 0.3 + r(), 9.81 * Math.sin(a) + r(), 9.81 * Math.cos(a) + r()]); }
    push(out);
  }, 250);
}
/** Danach sind auch die letzten Messwerte übergeben */
export async function stop() {
  clearInterval(timer); timer = null;
  if (globalThis.ekgNative?.on) await globalThis.ekgNative.call('motion.stop').catch(() => {});
}
