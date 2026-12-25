import { it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
// Jede ausgelieferte Datei muss im Offline-Cache stehen, sonst fehlt sie ohne Netz.
it('sw.js: SHELL enthält alle App-Dateien', () => {
  const root = 'docs';
  const src = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const shell = JSON.parse(src.match(/const SHELL = (\[[\s\S]*?\]);/)[1].replace(/'/g, '"'));
  const files = [];
  const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else files.push(path.relative(root, p)); } };
  walk(root);
  // garmin-test.*: eigenständige Testseite, braucht ohnehin Netz und gehört nicht zur App
  const served = files.filter((f) => !/^(sw\.js|README\.md|LICENSES-ICONS\.md|\.nojekyll|garmin-test\.(html|js))$/.test(f));
  expect(served.filter((f) => !shell.includes(f))).toEqual([]);
  expect(shell.filter((f) => f !== './' && !files.includes(f))).toEqual([]);
});
