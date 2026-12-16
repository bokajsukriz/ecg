// Web Worker für Live-Werte während der Messung (siehe live.js). Nur Anzeige.
// Nachrichten: { type: 'start', opts } · { type: 'rr', rr: [ms] } · { type: 'set', opts } · { type: 'baseline', from, to }
// Antwort: { events: [...] } bzw. { type: 'baseline', value }
import { LiveCalc, hubBaseline } from './live.js';

let calc = null;
self.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'start') { calc = new LiveCalc(m.opts); return; }
  if (!calc) return;
  if (m.type === 'set') calc.set(m.opts);
  else if (m.type === 'baseline') self.postMessage({ type: 'baseline', value: hubBaseline(calc.beats, m.from, m.to) });
  else if (m.type === 'rr') { const ev = calc.feed(m.rr); if (ev.length) self.postMessage({ events: ev }); }
};
