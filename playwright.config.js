import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120000,
  retries: 0,
  use: { baseURL: 'http://127.0.0.1:8123/', trace: 'off', locale: 'de-DE', timezoneId: 'Europe/Berlin' },
  webServer: { command: 'python3 -m http.server 8123 --bind 127.0.0.1 --directory ekg-logger', url: 'http://127.0.0.1:8123/', reuseExistingServer: true, stdout: 'ignore', stderr: 'ignore' },
});
