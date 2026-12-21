// Web Worker: wertet Aufnahmen aus, ohne die Oberfläche zu blockieren.
// Nachricht: { id, zip: Uint8Array } oder { id, files: { name: Uint8Array|string } },
// optional metaPatch (z. B. nachträglich ergänzte Lage) timeZone und age (Pulsschwelle im Stehtest).
// Antwort: { id, result } oder { id, error }
import { parseRecordingZip, parseRecordingFiles } from './analysis/parse.js';
import { analyseRecording, ANALYSIS_VERSION } from './analysis/auswertung.js';

self.onmessage = async (e) => {
  const { id, zip, files, metaPatch, timeZone, age } = e.data;
  try {
    const rec = zip ? await parseRecordingZip(zip) : parseRecordingFiles(files);
    if (metaPatch) Object.assign(rec.meta, metaPatch);
    const result = analyseRecording(rec, { timeZone, age });
    self.postMessage({ id, result });
  } catch (err) {
    self.postMessage({ id, error: String(err?.message || err), analysis_version: ANALYSIS_VERSION });
  }
};
