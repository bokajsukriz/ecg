// Werbe-/Tracking-Blocker (EasyPrivacy, uBlock Origin, AdGuard, Brave) sperren Dateien mit bestimmten Namen.
// Wird eine Programmdatei blockiert, startet die App nicht (so geschehen mit analysis/analyse.js: EasyPrivacy "/analyse.js").
// Diese Wörter deshalb in keinem ausgelieferten Dateipfad verwenden.
import { it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const RISKY = /(analy[st]|track|stats?\b|metric|telemetr|beacon|pixel|collect|counter|advert|\bads?\b|banner|tag-?manager|gtag|insight|fingerprint|piwik|matomo|hotjar|clarity)/i;
it('kein ausgelieferter Dateipfad sieht für Blocker wie Werbung oder Tracking aus', () => {
  const root = 'docs', files = [];
  const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else files.push(path.relative(root, p)); } };
  walk(root);
  // Ordnername "analysis" ist in den geprüften Listen nicht gesperrt; geprüft wird der Dateiname
  expect(files.filter((f) => RISKY.test(path.basename(f)))).toEqual([]);
});
