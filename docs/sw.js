// Bei jeder Änderung an einer Shell-Datei VERSION erhöhen, sonst bleibt der alte Cache aktiv.
// tests/unit/sw.test.js prüft, dass jede Datei der App in SHELL steht.
const PREFIX = 'ekg-logger-';
const VERSION = PREFIX + 'v10';
const SHELL = ['./', 'index.html', 'app.js', 'ble.js', 'store.js', 'zip.js', 'worker.js', 'recfiles.js', 'analyzer.js', 'importer.js', 'backup.js', 'history.js', 'charts.js', 'report.js', 'views.js', 'style.css', 'manifest.json',
  'analysis/analyse.js', 'analysis/ecg.js', 'analysis/fixpeaks.js', 'analysis/format.js', 'analysis/hrv.js', 'analysis/walk.js',
  'analysis/num.js', 'analysis/parse.js', 'analysis/signal.js',
  'icon-192.png', 'icon-512.png', 'icon-512-maskable.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
// Nur eigene Caches aufräumen: Unter *.github.io teilen sich alle Projekte eines Kontos denselben Origin.
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith(PREFIX) && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request)));
});
