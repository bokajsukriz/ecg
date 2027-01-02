// Darstellung: Kontextfelder, Ergebniskarte/Einzelansicht, Verlauf, Papierkorb.
// Alles Markup ohne Inline-Styles (CSP style-src 'self'); Nutzertexte immer über esc().
import { isEstimated, estUnclear, EST_PART } from './survey.js';
import { icon, rowIcon, actIcon } from './icons.js';
import { fmt, signed, esc, fmtDur } from './analysis/format.js';
import { standChart, hrChart, spectrumChart, poincareChart, medianChart, ecgStrip, trendChart, baseRef, walkCharts, hasRecovery, walkTrendCharts, WALK_TREND_NOTE, recPosture } from './charts.js';
import { unsureRow, counted, normalRange, pastValues, normalRangeText, mean7, refUsable, CONTEXTS, isWalkRow, walkRows, walkRoutes, rowMode, modeLabel, isRestProtocol, restMeanFor, dayHintFor, withStandRef, ACTIVITIES, parseLevels, levelsString, LEVELS, actCat, exertionOf, CAT_ICON, CAT_LABEL, stepsShade, stepsMax } from './history.js';
import { BREATH } from './breath.js';
import { blockCard } from './resonanceview.js';
import { breathResultHtml } from './breathresult.js';
import { sitCard } from './screenview.js';
import { HUB_NOTE, POTS_HINT, repeatsTile } from './analysis/auswertung.js';
import { WALK_SAFE_PCT, REC_STANDING_MSG } from './analysis/walk.js';
import { RHYTHM_MSG, heartPauseMsg } from './analysis/rhythm.js';
import { SNIP_MAX } from './analysis/beatcheck.js';
import { ekgResultHtml } from './ekgresult.js';
import { hrvStart, startNote } from './start.js';
import { restKpis, pastText, metricCls, USUAL_NOTE, SI_NOTE, MORE_NOTE } from './kpi.js';
import { AREAS, areaOf } from './areas.js';
import { eveningHtml, readEvening, headSeg, readHead, eventsHtml, weekLinkHtml, weeklyHtml } from './surveyview.js';
import { dayOf } from './survey.js';
import { overviewDays, compareStates } from './overview.js';
import { STAND_SYMPTOMS } from './analysis/stehtest.js';

// ------------------------------------------------------------------ Ergebnis / Einzelansicht
const tile = (k, v, u, w = '') => `<div class="tile ${metricCls(k)}"><div class="k">${k}</div><div class="v">${v}</div><div class="u">${u}</div>${w ? `<div class="w">${w}</div>` : ''}</div>`;

/** Zeile unter dem Wert: Ø aller früheren gleichartigen Messungen und Abstand dazu; v = Wert dieser Messung */
export const pastLine = (rows, a, meta) => {
  const cur = rows.find((x) => x.id === a.id) || { ...a.row, protocol: a.row.protokoll, id: a.id, time: Date.parse(meta.started || a.row.datum) };
  return (key, v, opts) => (Number.isFinite(v) ? pastText(pastValues(rows, cur, key), v, opts) : '');
};
export const PAST_NOTE = 'Ø: Durchschnitt aller früheren Messungen derselben Art, ohne diese; in Klammern ihre Zahl. Dahinter der Abstand dieser Messung.';
export const PAST_NOTE_BREATH = 'Ø: Durchschnitt aller früheren Atemübungen, gleich in welchem Tempo, ohne diese und ohne Resonanztests; in Klammern ihre Zahl. Dahinter der Abstand dieser Messung.';
/** Erklärung zum Ø passend zur Messung (r = Zeile der Auswertung) */
export const pastNote = (r) => (rowMode(r) === 'atemuebung' && r.atemuebung !== 'resonanz' ? PAST_NOTE_BREATH : PAST_NOTE);

/** Einordnung bei Extraschlägen (T-05): an der Stelle, wo sie gemeldet werden */
export const ECTO_NOTE = 'Einzelne Extraschläge kommen auch bei Gesunden häufig vor.';
const ectoNote = (n) => (n > 0 ? `<p class="small ecto-note">${esc(ECTO_NOTE)}</p>` : '');
/** Jeder Extraschlag mit Zeitpunkt, Form und EKG-Ausschnitt, dazu die unklaren Stellen; leer, wenn es nichts zu zeigen gibt */
export const STRIPS_OPEN = 10;
export function beatStrips(a, tag = 'h2') {
  const rows = a.ecto_rows || [], un = a.beats?.unclear_rows || [];
  if (!a.beats || (!rows.length && !un.some((x) => x.snip))) return '';
  const one = (r) => `<figure class="beat"><figcaption><b>${fmtDur(r.t)}</b> · ${esc(r.form)}${r.usual_ms ? ` <span class="small muted">${fmt(r.coupling_ms)} ms nach dem vorigen Schlag, üblich ${fmt(r.usual_ms)} ms · EKG-Datei ${fmt(r.ecg_s, 2)} s</span>` : ''}</figcaption>${r.snip ? ecgStrip({ snip: r.snip, label: `bei ${fmtDur(r.t)}` }) : ''}</figure>`;
  const more = rows.slice(STRIPS_OPEN), shown = un.filter((x) => x.snip);
  return `${rows.length ? `<${tag}>Extraschläge im EKG</${tag}>
    <p class="small muted">Zeitpunkt ab Beginn der Messung (min:s), automatisch erkannt. „Eher Kammer“ und „eher Vorhof“ beschreiben nur die Form in einem einzelnen Brustgurt-Kanal, keine Diagnose.${rows.length > SNIP_MAX ? ` Ausschnitte für die ersten ${SNIP_MAX}.` : ''}</p>
    ${rows.slice(0, STRIPS_OPEN).map(one).join('')}
    ${more.length ? `<details class="fold"><summary><b>${more.length} weitere ansehen</b></summary>${more.map(one).join('')}</details>` : ''}` : ''}
    ${shown.length ? `<details class="fold"><summary><b>Unklare Stellen im EKG ansehen</b> <span class="small muted">${un.length > shown.length ? `${shown.length} von ${un.length}` : un.length}</span></summary>${shown.map((r) => `<figure class="beat"><figcaption><b>${fmtDur(r.t)}</b> · unklar</figcaption>${ecgStrip({ snip: r.snip, mark: false, label: `bei ${fmtDur(r.t)}` })}</figure>`).join('')}</details>` : ''}`;
}
const stripsCard = (a) => { const s = beatStrips(a); return s ? `<div class="card" id="beat-strips">${s}</div>` : ''; };
/** Markierungen der Pulsgrafik: Extraschläge, Erkennungsfehler, unklare Abstände (ältere Auswertungen: nur aus den RR-Abständen) */
export function beatMarks(a) {
  const J = a.beats || { extra: a.art.ectopic, errors: [...a.art.missed, ...a.art.extra], unclear: [] };
  return [{ label: 'Extraschlag', idx: J.extra }, { label: 'Erkennungsfehler', idx: J.errors, color: '#666', hollow: true }, { label: 'Unklarer Abstand', idx: J.unclear, color: '#c98a00', hollow: true }];
}
export function resultHtml({ a, meta, rows, fresh = false, backupInfo = '' }) {
  const head = `<div class="card"><h2>${fresh ? 'Ergebnis' : 'Messung'} · ${esc(new Date(meta.started).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }))}</h2>
    <p class="small muted">${esc(modeLabel({ modus: a?.row?.modus || meta.mode, protocol: meta.protocol, aktivitaet: meta.activity || a?.row?.aktivitaet, atemuebung: meta.breathing || a?.row?.atemuebung }))} · ${fmtDur(meta.duration || 0)} · ${meta.kind === 'import' ? 'importiert (' + esc(meta.source || '') + ')' : esc(meta.device || '')}${meta.demo && meta.kind !== 'import' ? '' : meta.demo ? ' · Demo' : ''}${meta.status === 'stopped' ? ' · vorzeitig beendet' : meta.status === 'interrupted' ? ' · unterbrochen' : ''}</p>`;
  if (!a || a.error) {
    return `${head}<p class="warn">Keine Auswertung möglich: ${esc(a?.error || 'noch nicht ausgewertet')}</p>
      <p class="small">Die Rohdaten sind gespeichert und können exportiert werden.</p>${actions(meta, false)}</div>${ctxCard(meta)}`;
  }
  if (a.kind === 'walk') return walkResultHtml({ a, meta, rows, head, backupInfo });
  if (a.kind === 'ekg') return ekgResultHtml({ a, meta, head, backup: backupLine(backupInfo), actions: actions(meta, false) }) + ctxCard(meta);
  if (a.kind === 'activity') return activityResultHtml({ a, meta, rows, head, backupInfo });
  const r = a.row, td = a.td;
  const cur = rows.find((x) => x.id === a.id) || { ...r, id: a.id, time: Date.parse(meta.started) };
  const breathing = rowMode(cur) === 'atemuebung';
  const offen = !breathing && !isRestProtocol(cur);
  const nr = breathing || offen ? null : normalRange(rows, cur);
  const wk = pastLine(rows, a, meta);
  if (!breathing) return restResultHtml({ a, meta, rows, head: head + (a.vergleich ? sitCard(a.vergleich) : ''), backupInfo, cur, offen, nr });
  if (a.paced && !a.resonanz) return breathResult({ a, meta, rows, cur, backupInfo });
  const tiles = [tile('Puls', fmt(td.puls), 'Schläge/min', wk('puls', td.puls)), tile('RMSSD', fmt(td.rmssd), 'ms, bereinigt', wk('rmssd', td.rmssd, { log: true })),
    tile('Atmung', fmt(r.atmung_min, 1), `Züge/min${BREATH[r.atemuebung]?.phases ? ', Vorgabe ' + (60 / BREATH[r.atemuebung].phases.reduce((x, p) => x + p.s, 0)).toFixed(1).replace('.', ',') : ''}`, wk('atmung_min', r.atmung_min, { dec: 1 })),
    ...(a.hub ? [tile('Puls-Hub im Takt', fmt(a.hub.during, 1), '/min je Atemzug, Median', wk('puls_hub_takt', a.hub.during, { dec: 1 })), tile('Puls-Hub vorher', fmt(a.hub.before, 1), '/min, ohne Takt', wk('puls_hub_vorher', a.hub.before, { dec: 1 }))]
      : [tile('Puls-Hub', fmt(r.rsa_bpm, 1), '/min je Atemzug (RSA)', wk('rsa_bpm', r.rsa_bpm, { dec: 1 }))]), tile('Kopplung', fmt(r.kohaerenz, 2), 'Herz–Atmung, 0–1', wk('kohaerenz', r.kohaerenz, { dec: 2 })),
    tile('DFA α1', fmt(a.dfa, 2), 'Kurzzeit-Skalierung', wk('dfa_a1', a.dfa, { dec: 2 })), tile('Extraschläge', String(r.extraschlaege), 'in dieser Messung')];
  return `${head}${a.resonanz ? blockCard(a.resonanz) : ''}<div class="tiles">${tiles.join('')}</div>
    <ul class="msgs">${[...a.msgs, ...(a.notes || [])].map((m) => `<li>${esc(m)}</li>`).join('')}</ul>
    ${ectoNote(a.row.extraschlaege)}
    <p class="small muted">${pastNote(cur)}</p>
    <p class="small muted">Atemübungen zählen nicht zu den Ruhe-Trends und zum Normalbereich; eigener Verlauf unter „Verlauf → Atemübung“.</p>
    <p class="small muted">SNS-Index ${signed(a.sns, 1)} (umstritten: die HRV bildet den Sympathikus nur indirekt ab) · Bremsfähigkeit ${fmt(a.dc, 1)} ms · Auswertung ${esc(a.analysis_version)}</p>
    ${TERMS}
    ${backupLine(backupInfo)}
    ${actions(meta, true)}</div>
    ${ctxCard(meta)}
    ${stripsCard(a)}
    ${detailsCard(a)}`;
}

/** Sätze, die auf der Seite der Atemübung schon in Worten oder Zahlen stehen */
const BREATH_REPEATS = [/^Kein typisches Extraschlag-Muster/, /^RMSSD \d/, /^Atmung etwa /, /^Im Atemtakt schwankt/, /^Puls-Hub im Takt/];
function breathResult({ a, meta, rows, cur, backupInfo }) {
  const pause = heartPauseMsg(a.pauses || []), L = a.hub.inhale_s + a.hub.exhale_s, kind = a.row.atemuebung === 'seufzen' ? 'Seufzen' : `${fmt(60 / L, Number.isInteger(60 / L) ? 0 : 1)} pro Minute`;
  const info = [esc(new Date(meta.started).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })), fmtDur(meta.duration || 0), kind, meta.demo ? 'Demo' : '', meta.status === 'stopped' ? 'vorzeitig beendet' : meta.status === 'interrupted' ? 'unterbrochen' : ''].filter(Boolean).join(' · ');
  const notes = [...a.msgs, ...(a.notes || [])].filter((m) => m !== pause && m !== HUB_NOTE && !BREATH_REPEATS.some((re) => re.test(m)));
  return breathResultHtml({ a, info, past: pastValues(rows, cur, 'puls_hub_takt'), warn: pause ? [pause] : [], notes, details: detailFolds(a) + beatStrips(a, 'h3'), share: backupLine(backupInfo) + actions(meta, true) }) + ctxCard(meta);
}

/** Grafiken und Zusatzwerte, jeweils eingeklappt */
const detailsCard = (a, extra = '') => `<div class="card details-card"><h2>Details</h2>${detailFolds(a)}${extra}</div>`;
function detailFolds(a) {
  const r = a.row, td = a.td;
  const fold = (title, sub, body) => `<details class="fold"><summary><b>${title}</b>${sub ? ` <span class="small muted">${sub}</span>` : ''}</summary>${body}</details>`;
  return `${fold('Puls während der Messung', 'Extraschläge und Korrekturen', `${hrChart({ t: a.plot.hr.t, hr: a.plot.hr.hr, marks: beatMarks(a), standAt: a.stand_at, settle: a.window[0] })}
      <p class="tc-legend"><span><i class="k-ecto"></i>Extraschlag</span><span><i class="k-err"></i>Erkennungsfehler (korrigiert)</span>${a.beats?.unclear.length ? '<span><i class="k-unk"></i>unklarer Abstand</span>' : ''}</p>`)}
    ${fold('Spektrum', `LF/HF ${fmt(a.fd.lf_hf, 2)}`, `${spectrumChart({ f: a.plot.spec.f, p: a.plot.spec.p, breath: r.atmung_min })}
      <p class="small muted">LF ${fmt(a.fd.lf)} ms² · HF ${fmt(a.fd.hf)} ms² · LF/HF ${fmt(a.fd.lf_hf, 2)}${r.frequenz_unsicher ? ' (unsicher, siehe Hinweise)' : ''}${a.fd.atmung_langsam ? ' (bei Atmung unter 9/min nicht angezeigt)' : ''}</p>`)}
    ${fold('Poincaré-Diagramm', `SD1 ${fmt(td.sd1)} ms · SD2 ${fmt(td.sd2)} ms`, poincareChart({ rr: a.plot.poinc, sd1: td.sd1, sd2: td.sd2 }))}
    ${a.ecg ? fold('Medianschlag', `QRS ≈ ${fmt(Math.round(a.ecg.qrs_ms / 5) * 5)} ms`, `${medianChart({ t: a.ecg.median_t, v: a.ecg.median, qrsOn: a.ecg.qrs_on, qrsOff: a.ecg.qrs_off, pVisible: a.ecg.p_visible, pMs: a.ecg.p_ms, pAmp: a.ecg.p_amp })}
        <p class="small muted">${a.ecg.p_visible ? 'P-Welle sichtbar' : `${r.extraschlaege ? 'Mit Extraschlägen' : 'Ohne Extraschläge'}; P-Welle zu klein für eine sichere Erkennung (je nach Gurtlage und Haltung, im Liegen oft)`} · QRS ≈ ${fmt(Math.round(a.ecg.qrs_ms / 5) * 5)} ms (grobe Schätzung, kann eine Verbreiterung übersehen)</p>`) : '<p class="small muted">Kein EKG in dieser Aufnahme.</p>'}`;
}

/** Ruhe, Morgen, Stehtest, offene Messung: Kacheln mit Verlauf, Stehtest-Karte, Hinweise, Details eingeklappt */
function restResultHtml({ a, meta, rows, head, backupInfo, cur, offen, nr }) {
  const r = a.row;
  const K = restKpis({ a, rows, cur });
  const hint = offen || a.rhythm?.irregular ? null : dayHintFor(rows.some((x) => x.id === cur.id) ? rows : [...rows, cur], cur);
  const items = [...a.msgs.filter((m) => !repeatsTile(m) && m !== RHYTHM_MSG), ...(a.notes || [])].map((m) => `<li>${esc(m)}</li>`).join('');
  const rise = a.stand ? [10, 5, 3, 1].map((m) => a.stand[`anstieg_${m}min`]).find(Number.isFinite) : null;
  const standWarn = !a.lean && Number.isFinite(rise) && rise >= POTS_HINT ? `<p class="warn small">${esc(`Anstieg ab ${POTS_HINT}/min im Stehen: Tritt das wiederholt oder mit Beschwerden auf, ärztlich abklären lassen.`)}</p>` : '';
  const more = `<details class="fold"><summary><b>Weitere Werte</b> <span class="small muted">Atmung, DFA α1, SNS</span></summary>
      <div class="kpis">${K.more.join('')}</div>
      <p class="small">SNS-Index ${signed(a.sns, 1)} (umstritten: die HRV bildet den Sympathikus nur indirekt ab) · Bremsfähigkeit ${fmt(a.dc, 1)} ms · Erkennungsfehler korrigiert: ${r.messfehler ?? 0}${r.unklare_abstaende ? ` · unklare Abstände: ${r.unklare_abstaende}` : ''} · Auswertung ${esc(a.analysis_version)}</p>
      <p class="small muted">${offen ? 'Messungen ohne feste Dauer zählen nicht zum Ruhe-Verlauf und zum Normalbereich.' : a.rhythm?.irregular ? '' : esc(normalRangeText(nr))}</p></details>${TERMS}`;
  return `${head}
    <div class="tiles kpis">${K.main.join('')}</div>
    ${a.rhythm?.irregular ? `<p class="warn" id="rhythm-warn">${esc(RHYTHM_MSG)}</p>` : `<p class="small muted">${SI_NOTE}</p><p class="small muted">${USUAL_NOTE}</p>`}
    ${a.lean ? standSymCard(meta) : ''}
    ${a.lean ? leanBlock(a.lean, { again: rows.some((x) => x.id !== cur.id && !x.demo && !x.error && x.datum < r.datum && x.anstieg_stehtest >= a.lean.limit), tile: K.stand, bp: a.bp ? bpBlock(a.bp, a.stand) : '' }) : `${K.stand ? `<div class="kpis one">${K.stand}</div>` : ''}${standWarn}${a.bp ? bpBlock(a.bp, a.stand) : ''}`}
    ${hint ? `<p class="day-hint"><b>Tageshinweis:</b> ${esc(hint.text)}</p>` : ''}
    ${items ? `<ul class="msgs hints">${items}</ul>` : ''}
    ${a.rhythm?.irregular ? '' : ectoNote(r.extraschlaege)}
    ${backupLine(backupInfo)}
    ${actions(meta, true)}</div>
    ${ctxCard(meta)}
    ${stripsCard(a)}
    ${detailsCard(a, more)}`;
}
const TERMS = `<details class="terms"><summary>Was bedeuten die Werte?</summary><dl>
  <dt>RMSSD</dt><dd>Wie stark sich aufeinanderfolgende Herzschlag-Abstände unterscheiden, in ms. Höher heißt mehr Einfluss des Vagusnervs (Ruhenerv). „Bereinigt“: Extraschläge und Erkennungsfehler sind herausgerechnet.</dd>
  <dt>Atmung</dt><dd>Atemzüge pro Minute, bestimmt aus der Formänderung des EKG, nicht aus dem Puls.</dd>
  <dt>Stressindex (Baevsky)</dt><dd>Wie schmal die Verteilung der Herzschlag-Abstände ist. Misst keinen seelischen Stress. Nach Baevsky gelten 80–150 in Ruhe als normal; feste Normwerte für moderne Messungen gibt es nicht.</dd>
  <dt>PNS-Index</dt><dd>Abgeleiteter Index (Ruhenerv-Seite). Mittelwert aus RR-Abstand, RMSSD und SD1, jeweils in Standardabweichungen vom Mittel Gesunder. 0 = Durchschnitt, positiv = Werte, wie sie bei stärkerer Vagus-Beteiligung üblich sind. Rechenindex aus HRV-Werten, keine direkte Messung der Vagus-Aktivität und kein Maß für Erholung.</dd>
  <dt>SNS-Index</dt><dd>Aktivierungs-Seite. Mittelwert aus Puls, Stressindex und SD2. Umstritten: Die HRV kann den Sympathikus nur indirekt abbilden.</dd>
  <dt>DFA α1</dt><dd>Wie stark kurze Folgen von 4–16 Schlägen einander ähneln. In Ruhe meist um 1–1,5; unter 0,75 eher zufällig.</dd>
  <dt>Bremsfähigkeit (DC)</dt><dd>Wie stark das Herz von Schlag zu Schlag abbremst (Bauer et al. 2006). Referenzwerte stammen aus 24-h-EKGs; hier nur für den eigenen Verlauf.</dd>
</dl><p class="small">${MORE_NOTE}</p><p class="small muted">Ausführlicher im Bericht („Bericht teilen“).</p></details>`;
export const ROGERS_NOTE = 'α1 = 0,75 ≈ erste ventilatorische Schwelle ist an Gesunden gezeigt (Rogers et al. 2021), gilt nur ohne Ermüdung, als Gruppenbefund (die Streuung zwischen Personen ist groß, keine persönliche Schwellenbestimmung) und ist nach Virusinfekten nicht geprüft.';
export const RECOVERY_NOTE = 'Erholungswerte nur mit eigenen Werten vergleichen.';

/** Ende der Erholung neben dem Mittel der letzten 3 Ruhemessungen in derselben Haltung */
export function recoveryVsRest(W, r, rows, time) {
  if (!W.rec60) return '';
  const lage = r.erholung_haltung || 'stehend';
  const ref = restMeanFor(rows, lage, time || Infinity);
  return `<p class="small">Letzte Minute der Erholung (${esc(lage)}): Puls ${fmt(W.rec60.hr)}, RMSSD ${fmt(W.rec60.rmssd)} ms. ${ref
    ? `Zum Vergleich deine letzten ${ref.n} Ruhemessungen ${esc(lage)}: Puls ${fmt(ref.puls)}, RMSSD ${fmt(ref.rmssd)} ms.`
    : `Noch keine Ruhemessung ${esc(lage)} zum Vergleich.`}</p>`;
}

function walkResultHtml({ a, meta, rows, head, backupInfo }) {
  const W = a.walk, r = a.row;
  const lim = W.hr_limit, wk = pastLine(rows, a, meta);
  const nOk = W.windows.filter((w) => Number.isFinite(w.alpha) && w.artifact_pct <= WALK_SAFE_PCT).length;
  const tiles = [
    tile('Gehdauer', fmtDur(W.walk_s), r.strecke ? esc(r.strecke) : 'ohne Strecke', wk('gehen_dauer_s', W.walk_s, { dur: true })),
    tile('Puls Hauptabschnitt', fmt(W.hr_steady), W.steady_start_s ? `/min, Mittel ab ${fmtDur(W.steady_start_s)}` : '/min, Mittel der ganzen Gehzeit', wk('gehen_puls_gleichmaessig', W.hr_steady)),
    tile('Spitze', fmt(W.hr_peak10), W.hr_peak10_unsure ? '/min, 10-s-Mittel, unsicher' : '/min, 10-s-Mittel', wk('gehen_puls_spitze', W.hr_peak10)),
    tile('Über der Grenze', lim ? fmtDur(W.time_above_s || 0) : '–', lim ? `über ${fmt(lim)} /min (min:s)` : 'keine Grenze gesetzt'),
    tile('DFA α1 Median', fmt(W.alpha_median, 2), nOk ? `${nOk} Fenster à 2 min` : 'zu kurz für 2-min-Fenster', wk('gehen_dfa_a1_median', W.alpha_median, { dec: 2 })),
    ...(W.hrr60 != null ? [tile('Erholung 1 min', fmt(W.hrr60), `/min Pulsabfall nach dem Stehenbleiben${r.erholung_haltung ? ' (' + esc(r.erholung_haltung) + ')' : ''}`, wk('erholung_60s', W.hrr60))] : []),
  ];
  const mins = (W.minutes || []).map((m) => `<td class=n>${fmt(m.hr)}</td>`).join('');
  const route = r.strecke || '';
  const same = walkRows(rows, route).filter((x) => x.rohdaten === 1 || Number.isFinite(x.gehen_puls_gleichmaessig));
  return `${head}<div class="tiles">${tiles.join('')}</div>
    <p class="small muted">${PAST_NOTE}</p>
    <ul class="msgs">${[...withStandRef(a.msgs, rows, Date.parse(meta.started), REC_STANDING_MSG), ...(a.notes || [])].map((m) => `<li>${esc(m)}</li>`).join('')}</ul>
    ${ectoNote(a.row.extraschlaege)}
    ${recoveryVsRest(W, r, rows, Date.parse(meta.started))}
    <p class="small">${esc(ROGERS_NOTE)}${W.hrr60 != null ? ' ' + RECOVERY_NOTE : ''}</p>
    <p class="small muted">${W.hr_at_thr != null ? `Puls bei α1 = 0,75 (Regression): ${fmt(W.hr_at_thr)}/min · ` : ''}${W.alpha_min != null ? `α1 Minimum ${fmt(W.alpha_min, 2)} · ` : ''}Gehen ist keine Ruhemessung und erscheint nicht in den Ruhe-Trends. Auswertung ${esc(a.analysis_version)}</p>
    ${backupLine(backupInfo)}
    ${actions(meta, true)}</div>
    ${ctxCard(meta)}
    ${stripsCard(a)}
    <div class="card"><h2>Verlauf der Messung</h2>${walkCharts(W, undefined, { alarms: a.alarms })}
      <p class="small muted">${[hasRecovery(W) && 'Grau hinterlegt: Erholung nach dem Stehenbleiben.', W.pauses?.length && 'Dunkel hinterlegt: Pause unterwegs (nicht im Hauptabschnitt und in α1).'].filter(Boolean).join(' ')}${a.alarms?.length ? ' Dreieck: Hinweis „α1 unter der Schwelle“, Raute: Hinweis Pulsgrenze.' : ''} Hohle Punkte: Fenster mit mehr als ${WALK_SAFE_PCT} % korrigierten Schlägen (unsicher).</p>
      ${mins ? `<h3>Puls je Minute</h3><div class="scroll"><table><tr>${W.minutes.map((m) => `<th class=n>${m.minute}</th>`).join('')}</tr><tr>${mins}</tr></table></div>` : ''}
    </div>
    ${same.length > 1 ? `<div class="card"><h2>Verlauf auf „${esc(route || 'ohne Strecke')}“</h2><p class="small muted">${WALK_TREND_NOTE}</p>${walkTrendCharts(same, { highlight: a.id })}</div>` : ''}`;
}

/** Hinweis zum laufenden Vollbackup; braucht der Ordner eine Erlaubnis, ein Knopf dafür */
export function backupLine(b) {
  if (!b) return '';
  if (typeof b === 'string') return `<p class="small backup-line">${esc(b)}</p>`;
  return `<p class="small backup-line ${b.ok ? 'muted' : ''}">${esc(b.text)}${!b.ok && b.state === 'prompt' ? ' <button data-act="backup-now" class="secondary small-btn">Erlaubnis geben und sichern</button>' : ''}</p>`;
}

/** Aktivität (Arztbesuch, Haushalt, Sonstiges): Dauer, Puls, Spitze, Zeit über der Grenze, Pulsverlauf */
function activityResultHtml({ a, meta, rows, head, backupInfo }) {
  const W = a.walk, r = a.row, lim = W.hr_limit, wk = pastLine(rows, a, meta);
  const tiles = [tile('Dauer', fmtDur(W.walk_s), esc(ACTIVITIES[r.aktivitaet] || 'Aktivität'), wk('aktiv_dauer_s', W.walk_s, { dur: true })), tile('Puls Mittel', fmt(W.hr_mean), 'Schläge/min', wk('puls', W.hr_mean)),
    tile('Spitze', fmt(W.hr_peak10), W.hr_peak10_unsure ? '/min, 10-s-Mittel, unsicher' : '/min, 10-s-Mittel', wk('aktiv_puls_spitze', W.hr_peak10)), tile('Über der Grenze', lim ? fmtDur(W.time_above_s || 0) : '–', lim ? `über ${fmt(lim)} /min (min:s)` : 'keine Grenze gesetzt'),
    tile('Extraschläge', String(r.extraschlaege), 'erkannt'), tile('Puls am Ende', fmt(W.hr_end), '/min, letzte 10 s')];
  return `${head}<div class="tiles">${tiles.join('')}</div>
    <p class="small muted">${PAST_NOTE}</p>
    <ul class="msgs">${[...a.msgs, ...(a.notes || [])].map((m) => `<li>${esc(m)}</li>`).join('')}</ul>
    ${ectoNote(a.row.extraschlaege)}
    <p class="small muted">Aktivitäten sind keine Ruhemessungen und erscheinen nicht in den Ruhe-Trends. Auswertung ${esc(a.analysis_version)}</p>
    ${backupLine(backupInfo)}
    ${actions(meta, true)}</div>
    ${ctxCard(meta)}
    ${stripsCard(a)}
    <div class="card"><h2>Pulsverlauf</h2>${walkCharts(W, undefined, { alpha: false })}
      ${W.minutes?.length ? `<h3>Puls je Minute</h3><div class="scroll"><table><tr>${W.minutes.map((m) => `<th class=n>${m.minute}</th>`).join('')}</tr><tr>${W.minutes.map((m) => `<td class=n>${fmt(m.hr)}</td>`).join('')}</tr></table></div>` : ''}
    </div>`;
}

function actions(meta, ok) {
  return `<div class="btns">
    ${ok ? '<button data-act="report">Bericht teilen</button><button data-act="report-dl" class="secondary">Bericht speichern</button>' : ''}
    <button data-act="backup" class="secondary">Backup teilen</button>
    <button data-act="zip" class="secondary">Rohdaten (ZIP)</button>
    <button data-act="delete" class="secondary">Löschen</button></div>`;
}
/** Früher gespeicherte Angaben (Befinden, Symptome, Notiz …) nur noch zum Lesen; neue erfasst das Tagebuch */
function ctxCard(meta) {
  const c = meta.standSym || {}, yes = (v) => (v ? 'ja' : 'nein');
  const t = [Number.isFinite(c.wellbeing_0_10) ? `Befinden ${c.wellbeing_0_10} von 10` : '', c.symptoms?.length ? `Symptome: ${c.symptoms.join(', ')}` : '', typeof c.meal_last_2h === 'boolean' ? `Mahlzeit in den letzten 2 h: ${yes(c.meal_last_2h)}` : '',
    typeof c.caffeine === 'boolean' ? `Koffein: ${yes(c.caffeine)}` : '', Number.isFinite(c.garmin_night_hrv_ms) ? `Garmin-Nacht-HRV ${fmt(c.garmin_night_hrv_ms)} ms` : '', c.note ? `Notiz: ${c.note}` : ''].filter(Boolean);
  return t.length ? `<div class="card"><h2>Angaben</h2><p class="small">${esc(t.join(' · '))}</p></div>` : '';
}

// ------------------------------------------------------------------ Liste
const ekgLine = (r) => `${fmtDur(r.dauer_s || 0)} min · Puls ${fmt(r.puls)} · ${r.qualitaet_unsicher && !r.ekg_auffaellig ? 'viele Störungen' : r.ekg_auffaellig ? `${r.ekg_auffaellig} ${r.ekg_auffaellig === 1 ? 'Auffälligkeit' : 'Auffälligkeiten'}` : 'nichts Auffälliges'}${r.ekg_gespuert ? ` · ${r.ekg_gespuert}-mal gespürt` : ''}`;
export function listItem(row, meta) {
  const t = new Date(row.time);
  const what = row.kind !== 'summary' ? modeLabel(row) : counted(row) ? `${modeLabel(row)} · ${row.quelle}` : 'ohne Rohdaten';
  const vals = row.kind === 'rec'
    ? (row.error ? `<span class="warn small">${esc(row.error)}</span>` : rowMode(row) === 'ekg' ? ekgLine(row) : rowMode(row) === 'aktivitaet' && !isWalkRow(row) ? `${fmt((row.aktiv_dauer_s || 0) / 60)} min · Puls ${fmt(row.puls)} · Spitze ${fmt(row.aktiv_puls_spitze)}` : isWalkRow(row) ? `${row.strecke ? esc(row.strecke) + ' · ' : ''}${fmt((row.gehen_dauer_s || 0) / 60)} min · Puls ${fmt(row.gehen_puls_gleichmaessig)}${Number.isFinite(row.erholung_60s) ? ` · Pulsabfall 1 min ${fmt(row.erholung_60s)}` : ''}` : `Puls ${fmt(row.puls)} · RMSSD ${fmt(row.rmssd)} ms${row.extraschlaege ? ` · ${row.extraschlaege} Extraschl.` : ''}${Number.isFinite(row.anstieg_stehtest) ? ` · Anstieg ${signed(row.anstieg_stehtest, 0)}` : ''}`)
    : isWalkRow(row) ? [row.strecke ? esc(row.strecke) : '', row.gehen_puls_gleichmaessig != null ? `Puls ${fmt(row.gehen_puls_gleichmaessig)}` : '', row.erholung_60s != null ? `Pulsabfall 1 min ${fmt(row.erholung_60s)}` : ''].filter(Boolean).join(' · ')
    : [row.puls != null ? `Puls ${fmt(row.puls)}` : '', row.rmssd != null ? `RMSSD ${fmt(row.rmssd)} ms` : '', row.garmin_nacht_hrv != null ? `Garmin ${fmt(row.garmin_nacht_hrv)} ms` : '', row.schritte != null ? `${fmt(row.schritte)} Schritte` : '', row.garmin_stress != null ? `Stress ${fmt(row.garmin_stress)}` : '', row.befinden != null ? `Befinden ${row.befinden}` : ''].filter(Boolean).join(' · ');
  const m = rowMode(row);
  return `<li class="rec" data-id="${esc(row.id)}" data-kind="${row.kind}" data-date="${esc(row.datum || '')}"><button class="open"><span class="tile-ic m-${m}">${icon(rowIcon(m, row.aktivitaet))}</span>
    <span class="rec-t"><b>${esc(what)}</b>${row.rohdaten || counted(row) ? '' : ' <span class="tag hollow">Eintrag</span>'}${meta?.demo || row.demo ? ' <span class="tag">Demo</span>' : ''}<br><span class="small muted">${vals}${row.notiz ? ' · ' + esc(row.notiz) : ''}</span></span>
    <span class="rec-d small muted">${t.toLocaleDateString('de-DE')}<br>${t.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}</span></button></li>`;
}

// ------------------------------------------------------------------ Verlauf
/** Verlauf je Tab: { filter, body } */
export const HIST_RANGES = [['28', '4 Wochen'], ['91', '3 Monate'], ['365', '1 Jahr'], ['', 'Alles']];
export function historyTabHtml(tab, rows, { lage = '', includeSummaries = true, range = '91', width = 360, now = Date.now(), weeks = [], events = [] } = {}) {
  if (tab === 'aktivitaet') {
    const body = walkHistoryHtml(rows, width) + activityHistoryHtml(rows, width);
    return { filter: '', body: body || '<div class="card"><p class="muted">Noch keine Aktivitäten. Unter „Messen → Aktivität“ starten.</p></div>' };
  }
  if (tab === 'atemuebung') return { filter: '', body: breathingHistoryHtml(rows, width) };
  if (tab === 'ekg') {
    const l = rows.filter((r) => rowMode(r) === 'ekg').reverse();
    return { filter: '', body: l.length ? `<div class="card"><h2>EKG-Aufnahmen</h2><ul class="list">${l.map((r) => listItem(r, null)).join('')}</ul><p class="small muted">Sie zählen nicht zu Ruhe-Trends und üblichem Bereich.</p></div>` : '<div class="card"><p class="muted">Noch kein EKG aufgezeichnet. Unter „Messen → EKG“ starten.</p></div>' };
  }
  if (tab === 'tagebuch') return { filter: '', body: diaryHistoryHtml(rows, width, { weeks, events }) };
  const lagen = tab === 'ruhe' ? [['', 'alle'], ['liegend', 'liegend'], ['sitzend', 'sitzend'], ['stehend', 'stehend']] : [];
  const filter = `<div class="card filter">
    <div class="seg" role="radiogroup" aria-label="Zeitraum">${HIST_RANGES.map(([v, l]) => `<button type="button" role="radio" data-hrange="${v}" aria-checked="${range === v}">${l}</button>`).join('')}</div>
    ${lagen.length ? `<div class="seg" role="radiogroup" aria-label="Lage">${lagen.map(([v, l]) => `<button type="button" role="radio" data-hlage="${v}" aria-checked="${lage === v}">${l}</button>`).join('')}</div>` : ''}
    <label class="check"><input type="checkbox" id="f-summaries"${includeSummaries ? ' checked' : ''}> Einträge ohne Rohdaten zeigen</label>
    ${['morgen', 'ruhe'].includes(tab) ? '<div class="btns"><button type="button" class="secondary" data-go="manual">Messung nachtragen</button></div>' : ''}</div>`;
  const sel = rows.filter((r) => (rowMode(r) === tab && (!lage || tab !== 'ruhe' || r.lage === lage) && (includeSummaries || counted(r))) || r.kind === 'day');
  return { filter, body: historyHtml(sel, rows, { includeSummaries, standChart: tab === 'morgen', range, width, now }) };
}

const LEGEND_BREATH = `<div class="tc-legend" aria-hidden="true"><span><i class="k-dot"></i>Übung</span><span><i class="k-mean"></i>7-Tage-Mittel</span><span><i class="k-hollow"></i>unsicher, zählt nicht im Mittel</span></div>`;
const legendDiary = (est) => `<div class="tc-legend" aria-hidden="true"><span><i class="k-dot"></i>Tageswert</span>${est ? '<span><i class="k-hollow soft"></i>nachgetragen, geschätzt</span>' : ''}<span><i class="k-mean"></i>7-Tage-Mittel</span></div>`;
const LEGEND = `<div class="tc-legend" aria-hidden="true"><span><i class="k-dot"></i>Messung</span><span><i class="k-mean"></i>7-Tage-Mittel</span><span><i class="k-band"></i>dein üblicher Bereich</span><span><i class="k-hollow"></i>ohne Rohdaten oder unsicher</span><span><i class="k-out"></i>außerhalb der Skala</span></div>`;

function historyHtml(shown, allRows, { includeSummaries = true, standChart = false, range = '91', width = 360, now = Date.now() } = {}) {
  const rows = allRows;
  const meas = shown.filter((r) => r.kind !== 'day');
  if (!meas.length) return '<div class="card"><p class="muted">Noch keine Messungen in diesem Modus.</p></div>';
  // Zeitachse: gewählter Zeitraum bis heute (bzw. bis zur letzten Messung)
  const tEnd = Math.max(meas[meas.length - 1].time, Math.min(now, meas[meas.length - 1].time + 7 * 86400000));
  const tStart = range ? Math.max(meas[0].time, tEnd - Number(range) * 86400000) : meas[0].time;
  const pad = Math.max((tEnd - tStart) * 0.03, 12 * 3600000);
  const t0 = tStart - pad, t1 = tEnd + pad;
  const inRange = meas.filter((r) => r.time >= t0);
  const recRows = shown.filter((r) => counted(r) && isRestProtocol(r));
  const last = recRows[recRows.length - 1];
  const nr = last ? normalRange(rows, { ...last, time: last.time + 1, id: '__neu__' }) : null;
  const extra = (r, k) => [k === 'anstieg_stehtest' && r.stehtest_min ? `nach ${fmt(r.stehtest_min)} min Stehen` : '', r.rohdaten ? '' : `${counted(r) ? 'nachgetragen' : 'ohne Rohdaten'}: ${r.quelle}`,
    r.rhythmus_unregelmaessig ? 'Folge unregelmäßig, nicht deutbar' : r.qualitaet_unsicher ? 'unsicher' : '', r.mahlzeit_2h === true ? 'Mahlzeit ≤ 2 h' : '', r.koffein === true ? 'Koffein' : '', r.demo ? 'Demo' : ''].filter(Boolean);
  const pts = (k, d = 0, only = () => true) => shown.filter((r) => Number.isFinite(r[k]) && only(r) && (includeSummaries || counted(r)) && (r.kind === 'day' || isRestProtocol(r)))
    .map((r) => { const x = extra(r, k); return { time: r.time, v: r[k], hollow: !counted(r) || unsureRow(r) || !!r.demo, title: `${r.datum.slice(8)}.${r.datum.slice(5, 7)}. ${r.uhrzeit}: ${fmt(r[k], d)}${x.length ? ` (${x.join(', ')})` : ''}` }; });
  // 7-Tage-Mittel nur aus Messungen, die auch im Bezug zählen, und nur innerhalb einer Lage (sonst mischt es Liegen und Stehen)
  const meanRows = shown.filter((r) => refUsable(r));
  const oneLage = new Set(meanRows.map((r) => r.lage)).size <= 1;
  const m7 = (k) => (oneLage ? mean7(meanRows, k, { log: k === 'rmssd' }) : []);
  const c = (title, unit, k, o = {}) => trendChart({ title, unit, points: pts(k, o.decimals || 0, o.only), mean7: o.no7 ? [] : m7(k), t0, t1, w: width, ...o });
  const n = inRange.length;
  if (n < 2) {
    const r = meas[meas.length - 1];
    const head = meas.length < 2 ? 'Erst eine Messung' : `Im Zeitraum ${n ? 'nur eine Messung' : 'keine Messung'}`;
    const hint = meas.length < 2 ? '' : ` Mit „Alles“ siehst du alle ${meas.length} Messungen.`;
    return `<div class="card"><h2>${head}</h2><p>${esc(r.datum.slice(8))}.${esc(r.datum.slice(5, 7))}.: Puls <b>${fmt(r.puls)}</b>/min · RMSSD <b>${fmt(r.rmssd)}</b> ms</p><p class="small muted">Der Verlauf erscheint ab 2 Messungen, das 7-Tage-Mittel ab 3 und dein Normalbereich ab 5 Messungen mit gleicher Lage und Tageszeit.${hint}</p></div>
      <div class="card"><h2>Werte</h2>${historyTable(meas)}</div>`;
  }
  // Stehtest je Zeitpunkt getrennt (10, 5, 3, 1 min): ein Anstieg nach 3 min ist mit einem nach 10 min nicht vergleichbar
  const standRows = inRange.filter((r) => Number.isFinite(r.anstieg_stehtest));
  const mins = [...new Set(standRows.map((r) => r.anstieg_nach_min).filter(Boolean))].sort((p, q) => q - p);
  const standCharts = !standChart ? [] : mins.length <= 1 ? [c('Anstieg im Stehtest', mins.length ? `/min nach ${mins[0]} min Stehen` : '/min', 'anstieg_stehtest', { minSpan: 10, no7: true })]
    : [...mins.map((m) => c(`Anstieg nach ${m} min Stehen`, '/min', 'anstieg_stehtest', { minSpan: 10, no7: true, only: (r) => r.anstieg_nach_min === m })),
      ...(standRows.some((r) => !r.anstieg_nach_min) ? [c('Anstieg im Stehtest, Dauer unbekannt', '/min', 'anstieg_stehtest', { minSpan: 10, no7: true, only: (r) => !r.anstieg_nach_min })] : [])];
  const main = [
    c('RMSSD', 'ms · höher = mehr Vagus', 'rmssd', { minSpan: 10, log: true, normal: nr && !nr.missing ? [nr.lo, nr.hi] : null }),
    c('Puls', 'Schläge/min', 'puls', { minSpan: 8 }),
    ...standCharts,
  ];
  const more = [
    c('Stressindex (Baevsky)', 'umstritten', 'stressindex', { minSpan: 40 }),
    c('PNS-Index', 'Rechenindex', 'pns_index', { minSpan: 1, decimals: 1 }),
  ];
  const table = historyTable(meas);
  const notes = [normalRangeText(nr), oneLage ? '' : '7-Tage-Mittel nur bei einer Lage: oben „liegend“, „sitzend“ oder „stehend“ wählen.',
    standChart && mins.length <= 1 ? 'Stehtest: nur Tests gleicher Dauer vergleichen (Dauer beim Antippen).' : ''].filter(Boolean);
  return `${last ? hrvStartHtml(hrvStart(rows, last)) : ''}<div class="card charts2">${LEGEND}${main.join('')}${notes.map((t) => `<p class="small">${esc(t)}</p>`).join('')}</div>
    <div class="card"><details><summary>Weitere Kennzahlen: Stressindex, PNS-Index</summary><p class="small">${MORE_NOTE}</p>${more.join('')}</details></div>
    <div class="card"><h2>Werte</h2>${table}</div>`;
}
/** Fester Ausgangswert: erste 4 Wochen gegen die letzten 4 Wochen (Rechnung in start.js) */
const hrvStartHtml = (s) => `<div class="card" id="hrv-start"><h2>Gegenüber deinem Start</h2><p>${esc(s.text)}</p>${startNote() ? `<p class="small">${esc(startNote())}</p>` : ''}${s.note ? `<p class="small muted">${esc(s.note)}</p>` : ''}</div>`;
function historyTable(meas) {
  const n = (v, d = 0) => fmt(v, d);
  const rowsHtml = [...meas].reverse().map((r, i) => `<tr data-id="${esc(r.id)}" data-kind="${r.kind}"${i >= 30 ? ' hidden data-more' : ''}><th scope="row">${r.datum.slice(8)}.${r.datum.slice(5, 7)}.<span class="muted"> ${r.uhrzeit}</span></th><td class=n>${n(r.rmssd)}</td><td class=n>${n(r.puls)}</td><td class=n>${n(r.anstieg_stehtest)}</td><td>${r.kind === 'summary' ? `<span class="tag${counted(r) ? '' : ' hollow'}">` + esc(r.quelle) + '</span>' : esc(modeLabel(r))}${r.rhythmus_unregelmaessig ? ' <span class="tag">unregelmäßig</span>' : r.qualitaet_unsicher ? ' <span class="tag">unsicher</span>' : ''}</td><td>${esc(r.lage)}</td><td>${esc(CONTEXTS[r.kontext] || r.kontext)}</td><td class=n>${n(r.atmung_min, 1)}</td><td class=n>${r.extraschlaege ?? ''}</td><td class=n>${n(r.stressindex)}</td><td class=n>${n(r.pns_index, 1)}</td><td>${esc(r.notiz || '')}</td></tr>`).join('');
  return `<div class="scroll"><table class="sticky1"><thead><tr><th>Datum</th><th class=n>RMSSD<br><span class="muted">ms</span></th><th class=n>Puls<br><span class="muted">/min</span></th><th class=n>Anstieg<br><span class="muted">/min</span></th><th>Art</th><th>Lage</th><th>Tageszeit</th><th class=n>Atmung<br><span class="muted">/min</span></th><th class=n>Extra</th><th class=n>Stressindex</th><th class=n>PNS</th><th>Notiz</th></tr></thead><tbody>${rowsHtml}</tbody></table></div>${meas.length > 30 ? `<button type="button" class="secondary" data-act="more-rows">Alle ${meas.length} Zeilen zeigen</button>` : ''}`;
}

/** Gehen: je Strecke eigene Verlaufsgrafiken und eine kleine Tabelle */
function walkHistoryHtml(rows, width = 360) {
  const routes = walkRoutes(rows);
  if (!routes.length) return '';
  const n = (v, d = 0) => fmt(v, d);
  const parts = routes.map((route) => {
    const ws = walkRows(rows, route);
    return `<h3>${esc(route || 'ohne Strecke')} (${ws.length})</h3>${ws.length > 1 ? walkTrendCharts(ws, { w: width }) : ''}
      <div class="scroll"><table><tr><th>Datum</th><th>Gehdauer</th><th>Puls Haupt&shy;abschnitt</th><th>Spitze</th><th>Über Grenze</th><th>α1 Median</th><th>Erholung 1 min</th><th>Haltung danach</th><th>Notiz</th></tr>
      ${[...ws].reverse().map((r) => `<tr data-id="${esc(r.id)}" data-kind="${r.kind}"><td>${r.datum.slice(8)}.${r.datum.slice(5, 7)}. ${r.uhrzeit}</td><td class=n>${Number.isFinite(r.gehen_dauer_s) ? n(r.gehen_dauer_s / 60, 1) + ' min' : ''}</td><td class=n>${n(r.gehen_puls_gleichmaessig)}</td><td class=n>${n(r.gehen_puls_spitze)}</td><td class=n>${Number.isFinite(r.gehen_zeit_ueber_grenze_s) ? n(r.gehen_zeit_ueber_grenze_s / 60, 1) + ' min' : ''}</td><td class=n>${n(r.gehen_dfa_a1_median, 2)}</td><td class=n>${n(r.erholung_60s)}</td><td>${Number.isFinite(r.erholung_60s) ? esc(recPosture(r)) : ''}</td><td>${esc(r.notiz || '')}</td></tr>`).join('')}</table></div>`;
  });
  return `<div class="card"><h2>Gehen</h2><p class="small muted">${WALK_TREND_NOTE} ${esc(ROGERS_NOTE)}</p>${parts.join('')}</div>`;
}

export function trashHtml(items) {
  if (!items.length) return '<li class="muted">Papierkorb ist leer.</li>';
  return items.map((it) => `<li data-id="${esc(it.id)}" data-kind="${it.kind}"><span>${esc(new Date(it.time).toLocaleString('de-DE'))} · ${esc(it.label)}<br><span class="small muted">gelöscht am ${esc(new Date(it.deleted_at).toLocaleDateString('de-DE'))}</span></span>
    <span class="btns"><button data-act="restore" class="secondary">Zurückholen</button><button data-act="purge" class="secondary">Endgültig löschen</button></span></li>`).join('');
}

/** Aktivitäten ohne Erholungsphase (Arztbesuch, Haushalt, Sonstiges) je Art */
function activityHistoryHtml(rows, width = 360) {
  const acts = rows.filter((r) => rowMode(r) === 'aktivitaet' && !isWalkRow(r) && r.kind === 'rec');
  if (!acts.length) return '';
  const kinds = [...new Set(acts.map((r) => r.aktivitaet || 'sonstiges'))];
  const parts = kinds.map((k) => {
    const sel = acts.filter((r) => (r.aktivitaet || 'sonstiges') === k);
    const t0 = sel[0].time, t1 = sel[sel.length - 1].time, pad = Math.max((t1 - t0) * 0.04, 6 * 3600000);
    const pts = (key) => sel.filter((r) => Number.isFinite(r[key])).map((r) => ({ time: r.time, v: r[key], title: `${r.datum} ${r.uhrzeit}: ${fmt(r[key])}` }));
    return `<h3>${esc(ACTIVITIES[k] || k)} (${sel.length})</h3>
      ${sel.length > 1 ? trendChart({ title: 'Puls im Mittel', unit: '/min', points: pts('puls'), t0: t0 - pad, t1: t1 + pad, minSpan: 10, w: width }) + trendChart({ title: 'Spitze (10-s-Mittel)', unit: '/min', points: pts('aktiv_puls_spitze'), t0: t0 - pad, t1: t1 + pad, minSpan: 10, w: width }) : ''}
      <div class="scroll"><table><tr><th>Datum</th><th>Dauer</th><th>Puls</th><th>Spitze</th><th>Über Grenze</th><th>Notiz</th></tr>
      ${[...sel].reverse().map((r) => `<tr data-id="${esc(r.id)}" data-kind="rec"><td>${r.datum.slice(8)}.${r.datum.slice(5, 7)}. ${r.uhrzeit}</td><td class=n>${fmt((r.aktiv_dauer_s || 0) / 60)} min</td><td class=n>${fmt(r.puls)}</td><td class=n>${fmt(r.aktiv_puls_spitze)}</td><td class=n>${Number.isFinite(r.aktiv_zeit_ueber_grenze_s) ? fmt(r.aktiv_zeit_ueber_grenze_s) + ' s' : ''}</td><td>${esc(r.notiz || '')}</td></tr>`).join('')}</table></div>`;
  });
  return `<div class="card"><h2>Weitere Aktivitäten</h2>${parts.join('')}</div>`;
}

/** Atemübungen je Muster: Puls, RMSSD, Puls-Hub (RSA) und Kopplung Herz–Atmung */
function breathingHistoryHtml(rows, width = 360) {
  const ex = rows.filter((r) => rowMode(r) === 'atemuebung' && r.kind === 'rec' && !r.error);
  if (!ex.length) return '<div class="card"><p class="muted">Noch keine Atemübungen. Unter „Messen → Atemübung“ starten.</p></div>';
  const keys = [...new Set(ex.map((r) => r.atemuebung || ''))];
  const parts = keys.map((k) => {
    const sel = ex.filter((r) => (r.atemuebung || '') === k);
    const t0 = sel[0].time, t1 = sel[sel.length - 1].time, pad = Math.max((t1 - t0) * 0.04, 6 * 3600000);
    const usable = (r) => !r.demo && !unsureRow(r);
    const pts = (key, d = 0) => sel.filter((r) => Number.isFinite(r[key])).map((r) => ({ time: r.time, v: r[key], hollow: !usable(r), title: `${r.datum} ${r.uhrzeit}: ${fmt(r[key], d)}${r.demo ? ' (Demo)' : unsureRow(r) ? ' (unsicher)' : ''}` }));
    // Übungen liegen oft mehrere Tage auseinander: Die Mittel-Linie reißt erst nach 14 Tagen ab
    const c = (title, key, minSpan, d, unit = '/min') => trendChart({ title, unit, points: pts(key, d), mean7: mean7(sel.filter(usable), key, { log: key === 'rmssd', all: true }), gapDays: 14, t0: t0 - pad, t1: t1 + pad, minSpan, decimals: d, w: width, log: key === 'rmssd' });
    return `<h3>${esc(BREATH[k]?.title || 'Atemübung (ältere Aufnahmen: 4/6)')} (${sel.length})</h3>
      ${sel.length > 1 ? (sel.some((r) => Number.isFinite(r.puls_hub_takt)) ? c('Puls-Hub im Takt (Median je Atemzug)', 'puls_hub_takt', 4, 1) : '') + c('RMSSD', 'rmssd', 10, 0, 'ms') + c('Puls-Hub je Atemzug (aus dem EKG)', 'rsa_bpm', 4, 1) + c('Puls', 'puls', 10, 0) : ''}
      <div class="scroll"><table><tr><th>Datum</th><th>Dauer</th><th>Puls</th><th>RMSSD</th><th>Atmung</th><th>Hub im Takt</th><th>Hub vorher</th><th>Puls-Hub (EKG)</th><th>Kopplung</th></tr>
      ${[...sel].reverse().map((r) => `<tr data-id="${esc(r.id)}" data-kind="rec"><td>${r.datum.slice(8)}.${r.datum.slice(5, 7)}. ${r.uhrzeit}</td><td class=n>${fmt((r.dauer_s || 0) / 60)} min</td><td class=n>${fmt(r.puls)}</td><td class=n>${fmt(r.rmssd)}</td><td class=n>${fmt(r.atmung_min, 1)}</td><td class=n>${fmt(r.puls_hub_takt, 1)}</td><td class=n>${fmt(r.puls_hub_vorher, 1)}</td><td class=n>${fmt(r.rsa_bpm, 1)}</td><td class=n>${fmt(r.kohaerenz, 2)}</td></tr>`).join('')}</table></div>`;
  });
  return `<div class="card"><h2>Atemübungen</h2><p class="small muted">${esc(HUB_NOTE)} Vergleiche innerhalb derselben Übung. Ein größerer Puls-Hub und eine engere Kopplung zeigen, dass Herz und Atmung im Takt schwingen.</p>${ex.length > keys.length ? LEGEND_BREATH : ''}${parts.join('')}</div>`;
}

// ------------------------------------------------------------------ Tagebuch
const DAY_MS = 86400000;
const keyOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dmy = (k) => `${k.slice(8)}.${k.slice(5, 7)}.`;
/** Stufen je Tag als Raster: Zeilen = Einträge (häufigste zuerst), Spalten = Tage; nur Graustufen, keine Wertung */
function levelGrid(title, days, key, keys, filled) {
  const count = {};
  for (const d of days) for (const [n, v] of Object.entries(d[key] || {})) if (v > 0) count[n] = (count[n] || 0) + 1;
  const names = Object.keys(count).sort((a, b) => count[b] - count[a] || a.localeCompare(b, 'de'));
  if (!names.length) return `<h3>${title}</h3><p class="small muted">Im Zeitraum nichts eingetragen.</p>`;
  const byKey = Object.fromEntries(days.map((d) => [d.datum, d]));
  const head = keys.map((k) => { const wd = new Date(k + 'T12:00:00').getDay(); return `<th class="${wd === 1 ? 'mon' : ''}" title="${dmy(k)}">${Number(k.slice(8))}</th>`; }).join('');
  const body = names.map((n) => `<tr><th class="name">${esc(n)} <span class="muted">${count[n]}</span></th>${keys.map((k) => {
    const v = byKey[k]?.[key]?.[n] || 0;
    return v || filled(byKey[k]) ? `<td class="lv lv${v}${v && byKey[k].est?.has(key) ? ' est' : ''}" title="${dmy(k)} ${esc(n)}: ${v ? LEVELS[v] : 'nicht dabei'}${v && byKey[k].est?.has(key) ? ' (geschätzt)' : ''}"></td>` : `<td class="lv na" title="${dmy(k)} nicht ausgefüllt"></td>`;
  }).join('')}</tr>`).join('');
  return `<h3>${title}</h3><div class="scroll"><table class="grid"><tr><th class="name muted">Tage</th>${head}</tr>${body}</table></div>`;
}
/** Fehlendes ist nicht „keine Beschwerden“: Symptome gelten als beantwortet, wenn die Abendabfrage, das Befinden oder ein Symptom eingetragen ist */
const has = (o) => Object.values(o || {}).some((v) => v > 0);
const symFilled = (d) => !!d && (has(d.sym_levels) || [d.erschoepfung, d.denkprobleme, d.befinden].some(Number.isFinite));
const actFilled = (d) => !!d && has(d.act_levels);
const hmBin = (v) => (v <= 0 ? 0 : v <= 2 ? 1 : v <= 4 ? 2 : v <= 7 ? 3 : v <= 11 ? 4 : 5);
/** Heatmap der Gesamtanstrengung je Tag (kognitiv, körperlich): Summe der Stufen aller Aktivitäten des Tages; darunter Schritte (Garmin) */
function exertionHeatmap(days, keys) {
  const byKey = Object.fromEntries(days.map((d) => [d.datum, d]));
  const ex = Object.fromEntries(keys.map((k) => [k, actFilled(byKey[k]) ? exertionOf(byKey[k].act_levels) : null]));
  const st = Object.fromEntries(keys.map((k) => [k, Number.isFinite(byKey[k]?.schritte) ? byKey[k].schritte : null]));
  const have = keys.filter((k) => ex[k]), haveSt = keys.filter((k) => st[k] != null);
  if (!have.length && !haveSt.length) return '';
  const top = stepsMax(haveSt.map((k) => st[k]));
  const head = keys.map((k) => { const wd = new Date(k + 'T12:00:00').getDay(); return `<th class="${wd === 1 ? 'mon' : ''}" title="${dmy(k)}">${Number(k.slice(8))}</th>`; }).join('');
  const row = (key, label, icon) => `<tr><th class="name">${icon} ${label}</th>${keys.map((k) => {
    const e = ex[k], v = e ? e[key] : null;
    return `<td class="hm ${key}${e ? ' b' + hmBin(v) + (v && byKey[k].est?.has('act_levels') ? ' est' : '') : ' na'}" title="${dmy(k)} ${label}: ${e ? v : 'kein Eintrag'}"></td>`;
  }).join('')}</tr>`;
  const stepRow = `<tr><th class="name">${icon('footprints')} Schritte</th>${keys.map((k) => {
    const v = st[k];
    return `<td class="hm s${v != null ? ' t' + stepsShade(v, top) : ' na'}" title="${dmy(k)} Schritte: ${v != null ? fmt(v) : 'nicht eingetragen'}"></td>`;
  }).join('')}</tr>`;
  const avg = (key) => (have.reduce((a, k) => a + ex[k][key], 0) / have.length).toFixed(1).replace('.', ',');
  const avgSt = haveSt.length ? fmt(haveSt.reduce((a, k) => a + st[k], 0) / haveSt.length) : '';
  const unklar = [...new Set(have.flatMap((k) => ex[k].unklar))];
  const sw = (key) => [0, 1, 2, 3, 4, 5].map((b) => `<i class="hm ${key} b${b}"></i>`).join('');
  return `<div class="card"><h2>Empfundene Anstrengung (grob)</h2>
    <p class="small muted">Kognitiv und körperlich: Summe der Stufen aller Aktivitäten des Tages (leicht 1, mittel 2, schwer 3); „beides“ zählt in beiden Zeilen. Die Dauer zählt nicht mit; längere fordernde Belastungen trägst du im Tagebuch mit Minuten ein.
    Schritte zeigen, wie viel du gegangen bist, nicht ob es dir besser geht. 10.000 ist kein Ziel. Die Skala reicht von 0 bis zu deinem höchsten Tag.
    Links heute, nach rechts zurück. Schraffiert: nicht ausgefüllt.</p>
    <div class="scroll"><table class="grid"><tr><th class="name muted">Tage</th>${head}</tr>${row('k', 'kognitiv', CAT_ICON.k)}${row('p', 'körperlich', CAT_ICON.p)}${haveSt.length ? stepRow : ''}</table></div>
    <p class="small">Ø pro ausgefülltem Tag: ${[have.length ? `kognitiv ${avg('k')}, körperlich ${avg('p')} (${have.length} Tage)` : '', haveSt.length ? `Schritte ${avgSt} (${haveSt.length} Tage)` : ''].filter(Boolean).join('; ')}.</p>
    <p class="small muted hm-leg">kognitiv ${sw('k')} · körperlich ${sw('p')}${haveSt.length ? ` · Schritte 0 <i class="hm-grad s"></i> ${fmt(top)}` : ''} · wenig → viel</p>
    ${unklar.length ? `<p class="small warn">Ohne Art, nicht gezählt: ${unklar.map(esc).join(', ')}. Unter Tagebuch → „Art der Aktivitäten ändern“ zuordnen.</p>` : ''}</div>`;
}
/** Verlauf des Tagebuchs: Befinden, Nacht-HRV, Symptome und Aktivitäten mit Stufen, Liste der Tage */
function diaryHistoryHtml(rows, width = 360, { weeks = [], events = [] } = {}) {
  const days = rows.filter((r) => r.kind === 'day');
  if (!days.length) return '<div class="card"><p class="muted">Noch keine Tagebuch-Einträge. Unter „Tagebuch“ eintragen.</p></div>';
  const last = new Date(); last.setHours(12, 0, 0, 0);
  const keys = []; for (let i = 0; i < 28; i++) keys.push(keyOf(new Date(last.getTime() - i * DAY_MS)));
  const recent = days.filter((d) => d.datum >= keys[keys.length - 1]);
  const t0 = days[0].time, t1 = Math.max(days[days.length - 1].time, Date.now()), pad = Math.max((t1 - t0) * 0.04, 12 * 3600000);
  const pts = (k) => days.filter((r) => Number.isFinite(r[k])).map((r) => ({ time: r.time, v: r[k], title: `${dmy(r.datum)}: ${fmt(r[k])}${r.est?.has(k) ? ' (nachgetragen, geschätzt)' : ''}`, ...(r.est?.has(k) ? { hollow: true, soft: true } : {}) }));
  const od = overviewDays(rows, dayOf(Date.now()));
  const wb = pts('befinden'), gn = pts('garmin_nacht_hrv'), sp = pts('schritte'), gs = pts('garmin_stress');
  const ask = (k, title) => { const p = pts(k); return p.length ? trendChart({ title, unit: '0 = gar nicht, 10 = so stark wie vorstellbar', points: p, mean7: mean7(days, k), t0: t0 - pad, t1: t1 + pad, minSpan: 4, w: width }) : ''; };
  const charts = ask('erschoepfung', 'Erschöpfung') + ask('denkprobleme', 'Denkprobleme')
    + trendChart({ title: 'Befinden', unit: '0 = sehr schlecht, 10 = sehr gut', points: wb, mean7: mean7(days, 'befinden'), t0: t0 - pad, t1: t1 + pad, minSpan: 4, w: width })
    + (gn.length ? trendChart({ title: 'Garmin-Nacht-HRV', unit: 'ms', points: gn, mean7: mean7(days, 'garmin_nacht_hrv'), t0: t0 - pad, t1: t1 + pad, minSpan: 10, log: true, w: width, ...baseRef(compareStates(od, 'night').base) }) : '')
    + (sp.length ? trendChart({ title: 'Schritte', unit: 'pro Tag (Uhr)', points: sp, mean7: mean7(days, 'schritte'), t0: t0 - pad, t1: t1 + pad, minSpan: 2000, w: width }) : '')
    + (gs.length ? trendChart({ title: 'Stress (Garmin)', unit: 'Tagesdurchschnitt 0–100', points: gs, mean7: mean7(days, 'garmin_stress'), t0: t0 - pad, t1: t1 + pad, minSpan: 10, w: width, ...baseRef(compareStates(od, 'stress').base) }) : '');
  const lv = (o, act = false) => Object.entries(o || {}).filter(([, v]) => v > 0).map(([n, v]) => `${act ? catIcon(n) : ''}${esc(n)} <span class="muted">${LEVELS[v]}</span>`).join(', ');
  return `${weeklyHtml(rows, weeks, events, dayOf(Date.now()))}<div class="card charts2"><h2>Verlauf</h2>${legendDiary(days.some((d) => d.est?.size))}${charts}</div>
    <div class="card"><h2>Letzte 4 Wochen</h2><p class="small muted">Links heute, nach rechts zurück. Je dunkler, desto stärker (leicht, mittel, schwer). Zahl hinter dem Namen: an wie vielen Tagen. Schraffiert: nicht ausgefüllt, also unbekannt.${recent.some((d) => d.est?.size) ? ' Farbig mit hellen Streifen: nachgetragen, geschätzt.' : ''}</p>
      ${levelGrid('Symptome', recent, 'sym_levels', keys, symFilled)}${levelGrid('Aktivitäten', recent, 'act_levels', keys, actFilled)}</div>
    ${exertionHeatmap(days, keys)}
    <div class="card"><h2>Alle Tage</h2><div class="scroll"><table><tr><th>Datum</th><th>Erschöpfung</th><th>Denkprobleme</th><th>Befinden</th><th>Schritte</th><th>Stress</th><th>Symptome</th><th>Aktivitäten</th><th>Notiz</th></tr>
      ${[...days].reverse().map((d) => `<tr data-id="${esc(d.id)}" data-kind="day" data-date="${d.datum}"><td>${dmy(d.datum)}${d.est?.size ? ' <span class="muted small">geschätzt</span>' : ''}</td><td class=n>${fmt(d.erschoepfung)}</td><td class=n>${fmt(d.denkprobleme)}</td><td class=n>${fmt(d.befinden)}</td><td class=n>${fmt(d.schritte)}</td><td class=n>${fmt(d.garmin_stress)}</td><td>${lv(d.sym_levels)}</td><td>${lv(d.act_levels, true)}</td><td>${esc(d.notiz || '')}</td></tr>`).join('')}</table></div></div>`;
}
/** Erschöpfung, Denkprobleme, Schwindel, Kopf- und Muskelschmerz stehen in der Abendabfrage (0–10), nicht mehr hier; alte Einträge bleiben sichtbar */
export const DIARY_SYMPTOMS = ['Herzstolpern', 'Herzrasen', 'Kurzatmigkeit', 'Schlafprobleme', 'Übelkeit'];
export const DIARY_ACTIVITIES = ['Spaziergang', 'Haushalt', 'Einkaufen', 'Arbeit', 'Arzttermin', 'Besuch/Treffen', 'Bildschirm', 'Autofahren', 'Sport', 'Hinlegen/Pause'];
const catIcon = (n) => { const c = actCat(n); return c == null ? '<span class="ic unk" title="Art fehlt">?</span>' : CAT_ICON[c] ? `<span class="ic" title="${CAT_LABEL[c]}">${CAT_ICON[c]}</span>` : ''; };
/** Stufe nur über die Farbe (neutral nicht dabei, grün leicht, gelb mittel, koralle schwer): der Text bleibt gleich, nichts springt */
const levelChips = (kind, names, cur) => `<div class="chips levels">${names.map((n) => {
  const v = cur[n] || 0;
  return `<button type="button" data-kind="${kind}" data-name="${esc(n)}" data-level="${v}" aria-pressed="${v > 0}" title="${v ? LEVELS[v] : 'nicht dabei'}" aria-label="${esc(n)}: ${v ? LEVELS[v] : 'nicht dabei'}">${kind === 'act' ? icon(actIcon(n)) : ''}${esc(n)}${kind === 'act' ? catIcon(n) : ''}</button>`;
}).join('')}</div>`;
const CAT_OPTS = [['k', 'kognitiv'], ['p', 'körperlich'], ['b', 'beides'], ['n', 'keine']];
// Icons: Lucide pencil, eye, eye-off, trash-2 (ISC), siehe docs/LICENSES-ICONS.md
const svg = (d) => `<svg class="ic-svg" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const SVG_PENCIL = svg('<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>');
const SVG_EYE = svg('<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>');
const SVG_EYE_OFF = svg('<path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/>');
const SVG_TRASH = svg('<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>');
/** Eingabekachel für einen Uhrwert: Bezeichnung oben, Zahl groß, Einheit daneben */
const watchTile = (key, ic, label, unit, v, { min, max }) => `<label class="wt wt-${key}">${icon(ic)}<span class="wt-l">${label}</span>
  <span class="wt-v"><input data-d="${key}" type="number" inputmode="numeric" min="${min}" max="${max}" step="1" placeholder="–" value="${esc(v ?? '')}"><span class="wt-u">${unit}</span></span></label>`;
const sec = (title, meta, body, cls = '', tool = '') => `<section class="dsec ${cls}">${title ? `<div class="dsec-h"><h3>${title}</h3>${meta ? `<span class="small muted">${meta}</span>` : ''}${tool}</div>` : ''}${body}</section>`;
const editBtn = (edit) => edit
  ? '<button type="button" class="ed-toggle done" data-edit aria-pressed="true">Fertig</button>'
  : `<button type="button" class="ed-toggle" data-edit aria-pressed="false" aria-label="Aktivitäten und Symptome bearbeiten" title="Bearbeiten">${SVG_PENCIL}</button>`;
/** Bearbeiten: je Eintrag Art (nur Aktivitäten), Ein-/Ausblenden, Löschen; darunter neu hinzufügen */
const editList = (kind, names, hidden) => `<ul class="ed-list">${names.map((n) => {
  const h = hidden.includes(n), c = actCat(n);
  return `<li class="ed-row${h ? ' off' : ''}"><span class="ed-name">${esc(n).replaceAll('/', '/<wbr>')}</span>
    ${kind === 'act' ? `<span class="ed-sel"><select data-cat-sel="${esc(n)}" aria-label="Art von ${esc(n)}">${c == null ? '<option value="" selected>Art …</option>' : ''}${CAT_OPTS.map(([v, l]) => `<option value="${v}"${c === v ? ' selected' : ''}>${l}</option>`).join('')}</select>${areaOf(n) ? `<select data-area-sel="${esc(n)}" aria-label="Geistiger Bereich von ${esc(n)}">${AREAS.map(([v, l]) => `<option value="${v}"${areaOf(n) === v ? ' selected' : ''}>${l}</option>`).join('')}</select>` : ''}</span>` : ''}
    <button type="button" class="icon-btn" data-hide-kind="${kind}" data-name="${esc(n)}" aria-pressed="${h}" aria-label="${esc(n)} ${h ? 'einblenden' : 'ausblenden'}" title="${h ? 'ausgeblendet – antippen zum Einblenden' : 'ausblenden'}">${h ? SVG_EYE_OFF : SVG_EYE}</button>
    <button type="button" class="icon-btn del" data-del-kind="${kind}" data-name="${esc(n)}" aria-label="${esc(n)} löschen" title="löschen">${SVG_TRASH}</button></li>`;
}).join('')}</ul>`;
const addRow = (kind) => kind === 'act'
  ? `<div class="add"><input data-new="act" maxlength="30" placeholder="neue Aktivität">
      <select data-new-cat aria-label="Art der Anstrengung"><option value="">Art …</option>${CAT_OPTS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>
      <button type="button" data-add="act" class="small-btn">Hinzufügen</button></div>`
  : `<div class="add"><input data-new="sym" maxlength="30" placeholder="neues Symptom"><button type="button" data-add="sym" class="small-btn">Hinzufügen</button></div>`;
const restoreBtn = (kind, removed) => removed.length ? `<button type="button" class="linkish small" data-restore="${kind}">Gelöschte Standard-${kind === 'act' ? 'Aktivitäten' : 'Symptome'} zurückholen (${removed.length})</button>` : '';
/**
 * Tagebuch eines Tages. lists: { custom: {activities, symptoms}, hidden: {act, sym}, removed: {act, sym} }.
 * Ausgeblendete und gelöschte Einträge erscheinen nicht zur Auswahl, außer sie sind an diesem Tag eingetragen.
 * Im Bearbeiten-Modus stehen die Auswahlknöpfe versteckt im Dokument, damit Speichern die Stufen des Tages behält.
 */
export function diaryHtml(e, lists, recsHtml, { canCopyPrev = false, edit = false, day = dayOf(Date.now()), events = [], evEdit = null, week = null, follow = null } = {}) {
  const { custom, hidden = { act: [], sym: [] }, removed = { act: [], sym: [] } } = lists;
  const sym = parseLevels(e?.symptoms), act = parseLevels(e?.activities);
  const allSym = [...new Set([...DIARY_SYMPTOMS.filter((n) => !removed.sym.includes(n)), ...custom.symptoms])];
  const allAct = [...new Set([...DIARY_ACTIVITIES.filter((n) => !removed.act.includes(n)), ...custom.activities])];
  const symNames = [...new Set([...allSym.filter((n) => !hidden.sym.includes(n)), ...Object.keys(sym)])];
  const actNames = [...new Set([...allAct.filter((n) => !hidden.act.includes(n)), ...Object.keys(act)])];
  const wb = e?.wellbeing_0_10;
  const chipsAct = levelChips('act', actNames, act), chipsSym = levelChips('sym', symNames, sym);
  return `${estNote(e)}
    ${sec(`${icon('brain')}<span id="ql-head">Kopf am Morgen</span>`, '', headSeg(e))}
    ${sec(`${icon('moon-stars')}Abendabfrage`, '', eveningHtml(e, { follow, day }))}
    ${sec(`${icon('lightning')}Fordernde Belastung`, '', `<div id="ev-box">${eventsHtml(events, day, evEdit)}</div>`)}
    ${week ? sec(`${icon('calendar-dots')}Wochenfragebogen`, '', weekLinkHtml(week.monday, week.entry)) : ''}
    ${sec('', '', `<div class="wtiles">
      ${watchTile('garmin', 'moon-stars', 'Nacht-HRV', 'ms', e?.garmin_night_hrv_ms, { min: 5, max: 250 })}
      ${watchTile('steps', 'footprints', 'Schritte', '', e?.steps, { min: 0, max: 100000 })}
      ${watchTile('stress', 'waves', 'Stress', '/100', e?.garmin_stress, { min: 0, max: 100 })}</div>`, 'watch')}
    ${canCopyPrev && !edit ? `<div class="copy-prev"><button type="button" id="diary-copy-prev" class="secondary">Aktivitäten vom Vortag übernehmen</button>
      <span class="small muted">Nur die Aktivitäten; danach anpassen. Befinden und Beschwerden bitte immer frisch eintragen.</span></div>` : ''}
    ${sec(`${icon('smiley')}Befinden`, '0 sehr schlecht · 10 sehr gut', `<div class="seg wb">${Array.from({ length: 11 }, (_, i) => `<button type="button" data-wb="${i}" aria-checked="${wb === i}">${i}</button>`).join('')}</div>`)}
    ${edit
      ? `${sec('Aktivitäten bearbeiten', '', `${editList('act', allAct, hidden.act)}${addRow('act')}${restoreBtn('act', removed.act)}<div hidden>${chipsAct}</div>`, 'editing', editBtn(true))}
         ${sec('Symptome bearbeiten', '', `${editList('sym', allSym, hidden.sym)}${addRow('sym')}${restoreBtn('sym', removed.sym.filter((n) => DIARY_SYMPTOMS.includes(n)))}<div hidden>${chipsSym}</div>`, 'editing', editBtn(true))}`
      : `${sec(`${icon('person-simple-walk')}Aktivitäten`, `<span class="ic">${CAT_ICON.k}</span> kognitiv · <span class="ic">${CAT_ICON.p}</span> körperlich`, chipsAct, '', editBtn(false))}
         ${sec(`${icon('pulse')}Weitere Symptome`, '', chipsSym, '', editBtn(false))}`}
    ${sec(`${icon('note-pencil')}Notiz`, '', `<textarea data-d="note" rows="3" maxlength="1000" aria-label="Notiz" placeholder="Was war heute besonders?">${esc(e?.note ?? '')}</textarea>`)}
    <p class="small muted right" id="diary-saved">${e ? 'gespeichert' : ''}</p>
    ${recsHtml ? sec(`${icon('heartbeat')}Messungen an diesem Tag`, '', `<ul class="list">${recsHtml}</ul>`) : ''}`;
}
/** Hinweis über einem Tag mit Nachgetragenem, mit Knopf zum Entfernen */
export const estNote = (e) => (isEstimated(e) ? `<p class="small muted" id="diary-est">${e.quality === EST_PART ? 'Teilweise aus' : 'Aus'} der Akte nachgetragen, geschätzt.${estUnclear(e) ? '' : ' <button type="button" class="linkish small" id="diary-est-del">Nachgetragenes entfernen</button>'}</p>` : '');
export function readDiary(el) {
  const lv = (kind) => levelsString(Object.fromEntries([...el.querySelectorAll(`[data-kind="${kind}"]`)].map((b) => [b.dataset.name, Number(b.dataset.level)])));
  const wbBtn = el.querySelector('[data-wb][aria-checked="true"]');
  const g = el.querySelector('[data-d="garmin"]').value, st = el.querySelector('[data-d="steps"]').value, gs = el.querySelector('[data-d="stress"]').value;
  return {
    wellbeing_0_10: wbBtn ? Number(wbBtn.dataset.wb) : null,
    garmin_night_hrv_ms: g === '' || !Number.isFinite(Number(g)) ? null : Number(g),
    steps: st === '' || !(Number(st) >= 0) ? null : Math.round(Number(st)),
    garmin_stress: gs === '' || !(Number(gs) >= 0 && Number(gs) <= 100) ? null : Math.round(Number(gs)),
    note: el.querySelector('[data-d="note"]').value.trim() || null,
    symptoms: lv('sym'), activities: lv('act'), ...readEvening(el), ...readHead(el),
  };
}

export const STAND_WHEN = { before: 'vorher', during: 'beim Stehen', after: 'danach' };
/** Auswahl der Beschwerden zu einem Zeitpunkt; „keine“ schließt die anderen aus */
export const standSymChips = (when, cur = []) => `<div class="chips" data-stand-when="${when}" role="group" aria-label="Beschwerden ${STAND_WHEN[when]}">${STAND_SYMPTOMS.map((s) => `<button type="button" data-stand-sym="${s}" aria-pressed="${(cur || []).includes(s)}">${s}</button>`).join('')}</div>`;
/** Nachfrage auf der Ergebnisseite: beim Stehen und danach */
function standSymCard(meta) {
  const p = meta.standSym || meta.patch || {}, asked = (p.stand_symptoms_during || []).length > 0;
  return `<div class="note stand-sym"><b>Beschwerden beim Stehtest</b>${asked ? '' : '<p class="small">Bitte noch eintragen, sie gehören zum Ergebnis.</p>'}
    ${(p.stand_symptoms_before || []).length ? `<p class="small muted">Vorher: ${p.stand_symptoms_before.map(esc).join(', ')}</p>` : ''}
    <span class="small muted">Beim Stehen</span>${standSymChips('during', p.stand_symptoms_during)}<span class="small muted">In den Minuten danach</span>${standSymChips('after', p.stand_symptoms_after)}
    <div class="btns"><button data-act="save-stand" class="secondary small-btn">Beschwerden speichern</button></div></div>`;
}
/** Stehtest-Einordnung: Gesamturteil (again: ein früherer Tag lag auch über der Schwelle), Schwellen, gemeinsame Grafik Puls und Blutdruck, Zusatzwerte */
export function leanBlock(l, { tile = '', bp = '', again = false } = {}) {
  if (l.single && again) l = { ...l, status: 'auff', badge: 'wiederholt auffällig' };
  const ST = { ok: 'ok', grenz: 'grenz', auff: 'auff', offen: 'offen', warn: 'auff', na: 'offen' };
  const WORD = { ok: 'unter den Schwellen', grenz: 'grenzwertig', auff: 'auffällig', offen: 'offen' };
  return `<div class="card lean ${ST[l.status]}"><div class="lean-top"><h2>Stehtest-Einordnung</h2><span class="lean-badge">${esc(l.badge || WORD[ST[l.status]])}</span></div>
    ${(l.alerts || []).map((m) => `<p class="alert" role="alert">${esc(m)}</p>`).join('')}
    <p class="lean-head">${esc(l.headline)}</p>
    ${tile ? `<div class="kpis one">${tile}</div>` : ''}
    ${l.plot.t.length ? `${standChart(l.plot)}
    <p class="tc-legend"><span><i class="k-hr"></i>Puls (geglättet)</span><span><i class="k-sys"></i>Blutdruck systolisch</span><span><i class="k-dia"></i>diastolisch</span></p>` : ''}
    <div class="lean-chips">${l.checks.map((c) => `<span class="lean-chip ${c.state}" title="${esc(c.limit)}">${esc(c.label)} <b>${esc(c.value)}</b></span>`).join('')}</div>
    ${bp}
    ${l.extras.length ? `<details class="fold"><summary><b>Mehr zum Stehtest</b></summary><ul class="msgs">${l.extras.map((m) => `<li>${esc(m)}</li>`).join('')}</ul></details>` : ''}
    <p class="small muted">Maßstab: Konsensus-Schwellen (Freeman et al. 2011) und NASA-Lean-Test-Prinzip. Beschwerden im Stehen zählen zusätzlich.</p></div>`;
}

/** Blutdruck im Stehtest: Tabelle mit Änderung gegenüber liegend, Einordnung, Puls im Lean-Test-Mittel */
export function bpBlock(bp, stand) {
  if (!bp) return '';
  const d = (v) => (v == null ? '' : (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v));
  const l3 = stand && Number.isFinite(stand.puls_letzte3) ? `<p class="small">Puls im Mittel der letzten 3 Minuten Stehen: ${fmt(stand.puls_letzte3)}/min (${signed(stand.anstieg_letzte3, 0)} gegenüber liegend).</p>` : '';
  return `<h3>Blutdruck im Stehtest</h3><table class="bp-table"><tr><th></th><th>mmHg</th><th>Änderung</th></tr>${bp.rows.map((r) =>
    `<tr><td>${esc(r.label)}</td><td>${r.sys}/${r.dia}</td><td>${r.dsys == null ? '' : `${d(r.dsys)}/${d(r.ddia)}`}</td></tr>`).join('')}</table>${l3}
    <ul class="msgs">${bp.msgs.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>`;
}
