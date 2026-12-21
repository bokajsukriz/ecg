import { defineConfig } from '@playwright/test';
// Tests rechnen Kalendertage in derselben Zeitzone wie der Browser (sonst Fehler zwischen Mitternacht und 2 Uhr)
process.env.TZ = 'Europe/Berlin';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120000,
  retries: 0,
  // Tests laufen unabhängig voneinander (je eigener Browser-Kontext): parallel statt nacheinander
  fullyParallel: true,
  workers: 4,
  // volles Chromium (neuer Headless-Modus) statt chrome-headless-shell: die Shell schließt die Seite, sobald ein gespeicherter
  // Ordner-Handle (FileSystemDirectoryHandle) aus IndexedDB gelesen wird (tests/e2e/backup_after.spec.js)
  use: { channel: 'chromium', baseURL: 'http://127.0.0.1:8123/', trace: 'off', locale: 'de-DE', timezoneId: 'Europe/Berlin' },
  webServer: { command: 'python3 -m http.server 8123 --bind 127.0.0.1 --directory docs', url: 'http://127.0.0.1:8123/', reuseExistingServer: true, stdout: 'ignore', stderr: 'ignore' },
});
