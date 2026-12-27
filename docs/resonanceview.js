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

/** Balken je Tempo in % des Durchschnitts; hervorgehoben ist das vorgeschlagene Tempo */
export function profileSvg(v, w = 340) {
  const P = v.profile, h = 170, top = 24, bot = h - 40, bw = w / P.length, mx = Math.max(...P.map((p) => p.rel)), y = (r) => bot - (bot - top) * r / mx;
  const bars = P.map((p, i) => {
    const x = i * bw + bw * 0.16, on = v.kind !== 'none' && p.per_min === v.pace;
    return `<g class="${on ? 'on' : ''}"><rect x="${x.toFixed(1)}" y="${y(p.rel).toFixed(1)}" width="${(bw * 0.68).toFixed(1)}" height="${(bot - y(p.rel)).toFixed(1)}" rx="5"/>
      <text x="${(i * bw + bw / 2).toFixed(1)}" y="${(y(p.rel) - 7).toFixed(1)}">${Math.round(p.rel * 100)} %</text><text class="ax" x="${(i * bw + bw / 2).toFixed(1)}" y="${bot + 18}">${perMinText(p.per_min)}</text></g>`;
  }).join('');
  return `<svg class="res-chart m-hub" viewBox="0 0 ${w} ${h}" role="img" aria-label="Pulsschwankung je Atemtempo: ${P.map((p) => `${perMinText(p.per_min)} pro Minute ${Math.round(p.rel * 100)} Prozent`).join(', ')}">${bars}<text class="ax" x="${w / 2}" y="${h - 4}">Atemzüge pro Minute</text></svg>`;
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
      <h3>So stark schwang dein Puls mit</h3><p class="small muted">100 % ist der Durchschnitt aller Tempi.</p>${profileSvg(v, width)}
      ${chosen ? `<p>Die Atemübung läuft jetzt mit ${perMinText(v.pace)} pro Minute.</p>` : `<button id="res-use" class="big" data-pace="${v.pace}">In der Atemübung mit ${perMinText(v.pace)} pro Minute atmen</button>`}
      ${v.early ? '<button id="res-more" class="secondary">Doch zwei Tage weitermessen</button>' : ''}${LIMIT}</div><button id="res-new" class="secondary">Test neu beginnen</button>`;
  }
  const done = st.today >= BLOCKS_PER_DAY, last = st.last;
  return `<div class="card"><h2>Welches Atemtempo passt zu dir?</h2>
    <p>Du atmest sechs Tempi von ${perMinText(RES.paces[0])} bis ${perMinText(RES.paces.at(-1))} Atemzügen pro Minute durch, verteilt auf 2 Blöcke am Tag zu je 8 Minuten. Nach ${RES.days} Tagen kommt das Ergebnis, wenn es unklar ist nach ${RES.maxDays}.</p>
    ${last && !last.r.valid ? `<p class="hint">Der letzte Block zählt nicht: ${esc(last.r.why)}. Er wird wiederholt.</p>` : ''}
    ${progressHtml(st)}
    ${st.unclear ? `<p>Nach ${RES.days} Tagen ist es noch nicht eindeutig. Zwei weitere Tage machen das Ergebnis sicherer.</p>` : ''}
    ${done ? '<p id="res-today"><b>Für heute fertig.</b> Morgen geht es weiter.</p>' : `<button id="res-start" class="big">Block ${st.next % BLOCKS_PER_DAY + 1} starten</button>`}
    ${st.unclear ? '<button id="res-show" class="secondary">Ergebnis jetzt schon zeigen</button>' : ''}
    <p class="small">Am besten einen Block morgens und einen abends, jeden Tag zu ähnlichen Zeiten und im Liegen. Nicht direkt nach dem Essen oder nach Kaffee. Zwischenstände zeigt die App nicht, damit sie dein Atmen nicht beeinflussen. Der Gurt ist nötig.</p>
    ${SAFETY}${LIMIT}</div>${st.next ? '<button id="res-new" class="secondary">Test neu beginnen</button>' : ''}`;
}

/** Karte im Ergebnis eines einzelnen Blocks: zählt er? Keine Messwerte je Tempo */
export const blockCard = (r) => `<div class="hint" id="res-block"><p>${r.valid ? `<b>Block gespeichert.</b> Tag ${Math.floor(r.block / BLOCKS_PER_DAY) + 1}, Block ${r.block % BLOCKS_PER_DAY + 1} zählt für den Resonanztest.` : `<b>Dieser Block zählt nicht:</b> ${esc(r.why)}. Er wird wiederholt.`}</p><button type="button" class="secondary" data-go="resonance">Zum Resonanztest</button></div>`;
