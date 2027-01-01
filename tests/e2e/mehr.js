// „Mehr“: den zugeklappten Abschnitt öffnen, in dem sel liegt (wie ein Nutzer: Zeile antippen). Schon offen: nichts tun
export async function auf(page, sel) {
  const d = page.locator('details.fold-card', { has: page.locator(sel) });
  await d.waitFor();
  if (!(await d.evaluate((x) => x.open))) await d.locator('> summary').click();
}
