// Web Worker: Schläge der laufenden EKG-Aufnahme einordnen (nur Anzeige). Rechnet jede Sekunde dieselbe Analyse wie nach der Messung auf den
// letzten Sekunden. Ein Schlag wird erst gemeldet, wenn der nächste bekannt ist, und danach nicht mehr geändert.
// Nachricht: { seq, s: µV[] } je Datenpaket (seq = laufende Nummer des ersten Werts), { moving: true|false } je Sekunde
import { LiveRhythm } from './ekglive.js';

const live = new LiveRhythm();
self.onmessage = (e) => {
  if ('moving' in e.data) { live.motion(e.data.moving); return; }
  const out = live.push(e.data.seq, e.data.s); if (out) self.postMessage(out);
};
