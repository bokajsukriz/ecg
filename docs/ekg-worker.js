// Web Worker: Schläge der laufenden EKG-Aufnahme einordnen (nur Anzeige). Rechnet jede Sekunde dieselbe Analyse wie nach der Messung auf den
// letzten Sekunden. Ein Schlag wird erst gemeldet, wenn der nächste bekannt ist, und danach nicht mehr geändert.
// Nachricht: { seq, s: µV[] } je Datenpaket (seq = laufende Nummer des ersten Werts), { moving: true|false } je Sekunde,
// { fill: { packets, moved, after }, opts } zum Einstieg mitten in einer Messung
import { LiveRhythm } from './ekglive.js';

let live = new LiveRhythm();
self.onmessage = (e) => {
  if ('moving' in e.data) { live.motion(e.data.moving); return; }
  if (e.data.fill) live = new LiveRhythm(e.data.opts);
  const out = e.data.fill ? live.fill(e.data.fill) : live.push(e.data.seq, e.data.s); if (out) self.postMessage(out);
};
