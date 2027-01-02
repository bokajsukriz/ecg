// Bei jeder Änderung an einer Shell-Datei VERSION erhöhen, sonst bleibt der alte Cache aktiv.
// tests/unit/sw.test.js prüft, dass jede Datei der App in SHELL steht.
const PREFIX = 'ekg-logger-';
const VERSION = PREFIX + 'v158';
const SHELL = ['./', 'index.html', 'native.js', 'boot-check.js', 'theme.js', 'app.js', 'ble.js', 'store.js', 'zip.js', 'worker.js', 'recfiles.js', 'analyzer.js', 'importer.js', 'merge.js', 'backup.js', 'anonexport.js', 'history.js', 'charts.js', 'report.js', 'views.js', 'kpi.js', 'breath.js', 'breathview.js', 'bellyview.js', 'bellysensor.js', 'dimview.js', 'resonance.js', 'resonanceview.js', 'live.js', 'live-worker.js', 'livedash.js', 'liveview.js', 'buzz.js', 'pacerart.js', 'pulsecurve.js', 'motion.js', 'prefs.js', 'dayvalues.js', 'nachtrag.js', 'garmin.js', 'garminview.js', 'daycurve.js', 'calls.js', 'recacts.js', 'dayview.js', 'dayload.js', 'curveexport.js', 'kiexport.js', 'arzt.js', 'plan.js', 'screentime.js', 'phonepulse.js', 'screenview.js', 'computertime.js', 'computerview.js', 'areas.js', 'precrash.js', 'precrashview.js', 'detail.js', 'detailview.js', 'survey.js', 'weekly.js', 'start.js', 'surveyview.js', 'overview.js', 'overviewview.js', 'extrabeats.js', 'ekglive.js', 'ekg-worker.js', 'ekgchart.js', 'ekgresult.js', 'referenz.html', 'referenz.js', 'referenz-worker.js', 'style.css', 'icons.js', 'icons.svg', 'nunito.woff2', 'manifest.json',
  'analysis/auswertung.js', 'analysis/ecg.js', 'analysis/beatcheck.js', 'analysis/belly.js', 'analysis/fixpeaks.js', 'analysis/format.js', 'analysis/hrv.js', 'analysis/orthostase.js', 'analysis/stehtest.js', 'analysis/rhythm.js', 'analysis/walk.js', 'analysis/ecgrhythm.js', 'analysis/ectomodel.js', 'analysis/ekg.js',
  'analysis/num.js', 'analysis/paritaet.js', 'analysis/parse.js', 'analysis/signal.js',
  'reference/kardio_report.py', 'reference/expected_values.py',
  'icon-192.png', 'icon-512.png', 'icon-512-maskable.png'];
// cache: 'reload' umgeht den HTTP-Cache des Browsers (GitHub Pages: 10 min), damit nie alte und neue Dateien gemischt werden
self.addEventListener('install', (e) => e.waitUntil(caches.open(VERSION)
  .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
  .then(() => self.skipWaiting())
  .catch(async (err) => { await tell(err); throw err; })));
/** Einrichten gescheitert: Der Browser verwirft den Service Worker dann still. Den Grund an die offenen Seiten melden. */
async function tell(err) {
  const bad = /quota/i.test(`${err?.name} ${err?.message}`) ? [] : (await Promise.all(SHELL.map((u) => fetch(u, { cache: 'no-store' })
    .then((r) => (r.ok ? null : `${u} (HTTP ${r.status})`), () => `${u} (nicht erreichbar)`)))).filter(Boolean);
  for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage({ swError: { name: err?.name || 'Fehler', message: err?.message || String(err), bad } });
}
// Nur eigene Caches aufräumen: Unter *.github.io teilen sich alle Projekte eines Kontos denselben Origin.
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith(PREFIX) && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request)));
});
