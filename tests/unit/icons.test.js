import { it, expect } from 'vitest';
import fs from 'node:fs';
import { MODE_ICON, rowIcon, actIcon, Q_ICON } from '../../docs/icons.js';
import { ACTIVITIES, MODES } from '../../docs/history.js';
import { DIARY_ACTIVITIES } from '../../docs/views.js';
// Ein Tippfehler im Namen ließe die Stelle still leer: jedes benutzte Icon muss im Sprite stehen.
it('Alle benutzten Icons stehen in icons.svg', () => {
  const have = new Set([...fs.readFileSync('docs/icons.svg', 'utf8').matchAll(/<symbol id="([^"]+)"/g)].map((m) => m[1]));
  const used = new Set([...Object.values(MODE_ICON), ...Object.values(Q_ICON), ...DIARY_ACTIVITIES.map(actIcon), actIcon('Eigenes'), actIcon('Telefonat'), 'speaker-high', 'speaker-slash',
    ...Object.keys(MODES).flatMap((m) => [undefined, ...Object.keys(ACTIVITIES)].map((a) => rowIcon(m, a)))]);
  for (const f of ['index.html', 'app.js', 'views.js', 'surveyview.js', 'breathview.js'])
    for (const m of fs.readFileSync('docs/' + f, 'utf8').matchAll(/icons\.svg#([a-z-]+)|icon\('([a-z-]+)'/g)) used.add(m[1] || m[2]);
  expect([...used].filter((n) => !have.has(n))).toEqual([]);
});
