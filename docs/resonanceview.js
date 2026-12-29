// Seite „Resonanztest“: Erklärung, Fortschritt, Ergebnis. Alles Markup ohne Inline-Styles (CSP).
import { esc, fmt } from './analysis/format.js';
import { RES, BLOCKS_PER_DAY } from './resonance.js';

export const perMinText = (v) => fmt(v, Number.isInteger(v) ? 0 : 1);
const COMFORT = [[3, 'Angenehm'], [2, 'Geht so'], [1, 'Unangenehm']];
export const comfortButtons = () => COMFORT.map(([v, l]) => `<button type="button" class="secondary" data-comfort="${v}">${l}</button>`).join('');

/** Kurzes Urteil in Worten */
export function verdictText(v) {
  if (v.kind === 'clear') return { head: `Etwa ${perMinText(v.pace)} Atemzüge pro Minute`, body: 'Bei diesem Tempo schwingt dein Puls derzeit am stärksten mit.' };
  if (v.kind === 'range') {
    if (v.edge === 'low') return { head: `Bereich bis etwa ${perMinText(v.to)} pro Minute`, body: `Je langsamer, desto stärker schwingt dein Puls mit. Dein Tempo könnte auch unter ${perMinText(RES.paces[0])} liegen, das prüft der Test nicht. Atme nicht langsamer, als es bequem geht.` };
    if (v.edge === 'high') return { head: `Bereich ab etwa ${perMinText(v.from)} pro Minute`, body: `Dein Puls schwingt bei den schnelleren Tempi stärker mit. Dein Tempo könnte auch über ${perMinText(RES.paces.at(-1))} liegen, das prüft der Test nicht.` };
    return { head: v.from === v.to ? `Rund um ${perMinText(v.from)} pro Minute` : `Bereich ${perMinText(v.from)} bis ${perMinText(v.to)} pro Minute`, body: 'Genauer lässt es sich mit diesen Messungen nicht sagen. Nimm innerhalb des Bereichs, was sich angenehmer anfühlt.' };
  }
  return { head: 'Kein klarer Favorit', body: 'Die Unterschiede zwischen den Tempi sind nicht größer als die üblichen Schwankungen. Nimm, was sich angenehm anfühlt, zum Beispiel 6 pro Minute.' };
}

/** Balken je Tempo in % des Durchschnitts; hervorgehoben ist das Tempo pace. Tempi ohne Messung: nur ein Strich */
export function profileSvg(P, pace, w = 340) {
  const h = 170, top = 24, bot = h - 40, bw = w / P.length, mx = Math.max(...P.map((p) => p.rel ?? 0)), y = (r) => bot - (bot - top) * r / mx;
  const bars = P.map((p, i) => {
    const x = i * bw + bw * 0.16, mid = (i * bw + bw / 2).toFixed(1);
    return `<g class="${p.rel != null && p.per_min === pace ? 'on' : ''}">${p.rel == null ? `<text class="ax" x="${mid}" y="${bot - 6}">–</text>` : `<rect x="${x.toFixed(1)}" y="${y(p.rel).toFixed(1)}" width="${(bw * 0.68).toFixed(1)}" height="${(bot - y(p.rel)).toFixed(1)}" rx="5"/>
      <text x="${mid}" y="${(y(p.rel) - 7).toFixed(1)}">${Math.round(p.rel * 100)} %</text>`}<text class="ax" x="${mid}" y="${bot + 18}">${perMinText(p.per_min)}</text></g>`;
  }).join('');
  return `<svg class="res-chart m-hub" viewBox="0 0 ${w} ${h}" role="img" aria-label="Pulsschwankung je Atemtempo: ${P.map((p) => `${perMinText(p.per_min)} pro Minute ${p.rel == null ? 'noch nicht gemessen' : `${Math.round(p.rel * 100)} Prozent`}`).join(', ')}">${bars}<text class="ax" x="${w / 2}" y="${h - 4}">Atemzüge pro Minute</text></svg>`;
}
const comfortText = (c) => (c == null ? '–' : c >= 2.5 ? 'angenehm' : c >= 1.5 ? 'geht so' : 'unangenehm');
/** Werte je Tempo als Tabelle */
const profileTable = (P) => `<div class="scroll"><table class="res-table"><tr><th>Tempo</th><th>Puls schwankt um</th><th>Gefühl</th><th>Messungen</th></tr>${P.map((p) => `<tr><td>${perMinText(p.per_min)}</td><td>${p.swing == null ? '–' : `${fmt(p.swing, 1)}/min`}</td><td>${comfortText(p.comfort)}</td><td>${p.n}</td></tr>`).join('')}</table></div>`;
const REL_NOTE = '100 % ist der Durchschnitt aller Tempi. Unterschiede zwischen den Blöcken, etwa morgens und abends, sind herausgerechnet.';

/** Zwischenstand: wer liegt gerade vorn? Ohne Urteil, weil die Reihenfolge noch wechseln kann */
function interimHtml(P, st, width) {
  const top = [...P].filter((p) => p.rel != null).sort((a, b) => b.rel - a.rel), open = P.length - top.length;
  return `<div class="card" id="res-interim"><p class="small muted">Zwischenstand nach ${st.next} von ${st.total} Blöcken</p><h2>Vorn liegt gerade ${perMinText(top[0].per_min)} pro Minute</h2>
    <p>Dahinter kommt ${perMinText(top[1].per_min)} pro Minute. ${open ? `${open} Tempi fehlen noch.` : 'Das ist noch kein Ergebnis, die Reihenfolge kann sich mit jedem Block ändern.'}</p>
    ${profileSvg(P, top[0].per_min, width)}${profileTable(P)}<p class="small muted">${REL_NOTE}</p></div>`;
}

/** Sieger je Runde (= Block): alle drei Tempi mit Wert, das stärkste hervorgehoben. Knapp heißt Vorsprung unter 10 % */
export function roundsHtml(rounds) {
  if (!rounds.length) return '';
  const wins = RES.paces.map((p) => [p, rounds.filter((r) => r.winner === p).length]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
  return `<div class="card" id="res-rounds"><h2>Sieger je Runde</h2><p>Siege bisher: ${wins.map(([p, n]) => `<b>${perMinText(p)}</b> pro Minute ${n}-mal`).join(', ')}.</p>
    ${rounds.map((r) => `<div class="res-round"><div class="res-round-h"><b>Runde ${r.block + 1}</b><span class="small muted">Tag ${Math.floor(r.block / BLOCKS_PER_DAY) + 1}, Block ${r.block % BLOCKS_PER_DAY + 1}</span><span class="res-win">Sieger ${perMinText(r.winner)}${r.lead < RES.minGain ? ' (knapp)' : ''}</span></div>
      <div class="res-trio">${[...r.steps].sort((a, b) => a.per_min - b.per_min).map((s) => `<div class="${s.per_min === r.winner ? 'on' : ''}"><b>${perMinText(s.per_min)}</b><span>${fmt(s.swing, 1)}/min</span><small>${comfortText(s.comfort)}</small></div>`).join('')}</div></div>`).join('')}
    <p class="small muted">Oben das Tempo in Atemzügen pro Minute, darunter, um wie viel dein Puls schwankte, und dein Gefühl. Sieger ist die stärkste Schwankung, nicht das beste Gefühl. In jeder Runde treten nur drei der sechs Tempi an, ein einzelner Sieg sagt deshalb wenig.</p></div>`;
}

const SAFETY = `<p class="small muted">Atme leicht und bequem, nicht extra tief. Bei Schwindel, Kribbeln oder Luftnot aufhören und normal weiteratmen. Bei bekannten Rhythmusstörungen, vielen Extraschlägen oder Kreislaufproblemen im Stehen vorher ärztlich klären.</p>`;
const LIMIT = `<p class="small muted">Der Test zeigt, bei welchem Tempo dein Puls am stärksten mitschwingt. Dass dieses Tempo besser wirkt als einfach 6 pro Minute, ist nicht belegt. Der Wert kann sich mit der Zeit ändern. Kein Medizinprodukt, keine Diagnose.</p>`;

function progressHtml(st) {
  const days = st.total / BLOCKS_PER_DAY, d = Math.floor(st.next / BLOCKS_PER_DAY) + 1, b = st.next % BLOCKS_PER_DAY + 1;
  const dots = Array.from({ length: days }, (_, i) => `<span class="res-day">${[0, 1].map((k) => `<i class="${i * 2 + k < st.next ? 'done' : ''}"></i>`).join('')}<small>Tag ${i + 1}</small></span>`).join('');
  return `<div class="res-days" role="img" aria-label="${st.next} von ${st.total} Blöcken fertig">${dots}</div><p><b>Als Nächstes: Tag ${d} von ${days}, Block ${b} von ${BLOCKS_PER_DAY}</b></p>`;
}

/** Inhalt der Seite; st aus testState */
export function resonanceHtml(st, { width = 340, pace = null } = {}) {
  if (st.result) {
    const v = st.result, t = verdictText(v), un = v.profile.find((p) => p.per_min === v.pace), chosen = pace === v.pace;
    return `<div class="card"><p class="small muted">Ergebnis nach ${v.days} Tagen</p><h2 id="res-head">${esc(t.head)}</h2><p>${esc(t.body)}</p>
      ${un?.comfort != null && un.comfort < 2 ? `<p>Du hast ${perMinText(v.pace)} pro Minute oft als unangenehm bewertet. Dann ist ein bequemeres Tempo die bessere Wahl.</p>` : ''}
      <h3>So stark schwang dein Puls mit</h3>${profileSvg(v.profile, v.kind === 'none' ? null : v.pace, width)}${profileTable(v.profile)}<p class="small muted">${REL_NOTE}</p>
      ${chosen ? `<p>Die Atemübung läuft jetzt mit ${perMinText(v.pace)} pro Minute.</p>` : `<button id="res-use" class="big" data-pace="${v.pace}">In der Atemübung mit ${perMinText(v.pace)} pro Minute atmen</button>`}
      ${v.early ? '<button id="res-more" class="secondary">Doch zwei Tage weitermessen</button>' : ''}${LIMIT}</div>${roundsHtml(st.rounds)}<button id="res-new" class="secondary">Test neu beginnen</button>`;
  }
  const done = st.today >= BLOCKS_PER_DAY, last = st.last;
  return `<div class="card"><h2>Welches Atemtempo passt zu dir?</h2>
    <p>Du atmest sechs Tempi von ${perMinText(RES.paces[0])} bis ${perMinText(RES.paces.at(-1))} Atemzügen pro Minute durch, verteilt auf 2 Blöcke am Tag zu je 8 Minuten. Nach ${RES.days} Tagen kommt das Ergebnis, wenn es unklar ist nach ${RES.maxDays}.</p>
    ${last && !last.r.valid ? `<p class="hint">Der letzte Block zählt nicht: ${esc(last.r.why)}. Er wird wiederholt.</p>` : ''}
    ${progressHtml(st)}
    ${st.unclear ? `<p>Nach ${RES.days} Tagen ist es noch nicht eindeutig. Zwei weitere Tage machen das Ergebnis sicherer.</p>` : ''}
    ${done ? '<p id="res-today"><b>Für heute fertig.</b> Morgen geht es weiter.</p>' : `<button id="res-start" class="big">Block ${st.next % BLOCKS_PER_DAY + 1} starten</button>`}
    ${st.unclear ? '<button id="res-show" class="secondary">Ergebnis jetzt schon zeigen</button>' : ''}
    ${st.interim ? `</div>${interimHtml(st.interim, st, width)}${roundsHtml(st.rounds)}<div class="card">` : ''}
    <p class="small">Am besten einen Block morgens und einen abends, jeden Tag zu ähnlichen Zeiten und im Liegen. Nicht direkt nach dem Essen oder nach Kaffee. Atme bei jedem Tempo gleich bequem, auch wenn schon eines vorn liegt. Der Gurt ist nötig.</p>
    ${SAFETY}${LIMIT}</div>${st.next ? '<button id="res-new" class="secondary">Test neu beginnen</button>' : ''}`;
}

/** Karte im Ergebnis eines einzelnen Blocks: zählt er? Die Werte je Tempo stehen auf der Seite des Tests */
export const blockCard = (r) => `<div class="hint" id="res-block"><p>${r.valid ? `<b>Block gespeichert.</b> Tag ${Math.floor(r.block / BLOCKS_PER_DAY) + 1}, Block ${r.block % BLOCKS_PER_DAY + 1} zählt für den Resonanztest.` : `<b>Dieser Block zählt nicht:</b> ${esc(r.why)}. Er wird wiederholt.`}</p><button type="button" class="secondary" data-go="resonance">Zum Zwischenstand</button></div>`;
