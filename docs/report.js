// Ausführlicher HTML-Bericht als eigenständige Datei (wie der Bericht von kardio_report.py), zum Teilen oder Speichern.
// Grafiken als SVG direkt in der Datei; keine externen Ressourcen.
import { fmt, signed, zword, esc, fmtDur } from './analysis/format.js';
import { NUNAN } from './analysis/hrv.js';
import { COH_MIN_SEG } from './analysis/ecg.js';
import { SLOW_BREATH, POTS_HINT, HUB_NOTE, repeatsTile } from './analysis/auswertung.js';
import { setChartWidth, hrChart, spectrumChart, poincareChart, medianChart, rsaChart, trendChart, normsChart, walkCharts, hasRecovery, walkTrendCharts, WALK_TREND_NOTE } from './charts.js';
import { normalRange, counted, normalRangeText, modeLabel, isWalkRow, walkRows, isRestProtocol, rowMode, withStandRef } from './history.js';
import { REC_STANDING_MSG } from './analysis/walk.js';
import { APP, APP_VERSION } from './recfiles.js';
import { recoveryVsRest, RECOVERY_NOTE, beatStrips, beatMarks, ECTO_NOTE, pastLine, PAST_NOTE, pastNote } from './views.js';
import { restKpis, KPI_CSS, USUAL_NOTE, SI_NOTE, MORE_NOTE } from './kpi.js';

const CSS = `:root{color-scheme:light}body{font-family:-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#191919;background:#fff;max-width:780px;margin:0 auto;padding:20px 16px 48px;line-height:1.5}
h1{font-size:21px;margin:0 0 2px}h2{font-size:16px;margin:30px 0 6px;padding-top:12px;border-top:1px solid #e6e6e6}
.sub{color:#666;font-size:13px}.tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:14px 0 4px}
.tile{border:1px solid #e6e6e6;border-radius:8px;padding:9px 10px}.k{font-size:12px;color:#666}.v{font-size:25px;font-weight:600;font-variant-numeric:tabular-nums;line-height:1.25}.u{font-size:11px;color:#666}
ul{padding-left:18px;margin:6px 0}li{margin:4px 0}svg{width:100%;height:auto;display:block;margin:6px 0}
.two{display:grid;grid-template-columns:1fr 1fr;gap:14px;align-items:start}
table{border-collapse:collapse;font-size:14px;font-variant-numeric:tabular-nums;width:100%;margin:6px 0}
td,th{padding:5px 10px 5px 0;text-align:left;border-bottom:1px solid #e6e6e6;vertical-align:top}th{color:#666;font-weight:500;font-size:12px}
td.n{text-align:right;white-space:nowrap}.expl{font-size:13.5px;color:#333;margin:4px 0 8px}.small{font-size:12px;color:#666}
.note{background:#f6f7f9;border-radius:8px;padding:9px 12px;font-size:13px;margin:8px 0}.scroll{overflow-x:auto}
.warn{background:#fdecea;border-radius:8px;padding:9px 12px;font-size:13px;margin:8px 0}
svg.chart{max-width:560px}figure.tc{margin:12px 0 4px;max-width:560px}figure.tc figcaption{display:flex;flex-wrap:wrap;gap:2px 6px;font-size:14px}.tc-unit,.tc-now{color:#666;font-size:13px}.tc-now{margin-left:auto}.tc-grid{stroke:#e6e6e6}.tc-tick{font-size:12px;fill:#595959}.tc-lab{font-size:11.5px;fill:#595959}.tc-normal{fill:#dbe9f9}.tc-ref{stroke:#767676;stroke-width:1.5;stroke-dasharray:6 4}.tc-halo{fill:none;stroke:#fff;stroke-width:5}.tc-mean{fill:none;stroke:#1b1b1b;stroke-width:2.25}.tc-link{fill:none;stroke:#257de0;stroke-width:1;stroke-opacity:.5}.tc-dot{fill:#257de0;stroke:#fff;stroke-width:1.5}.tc-dot.dense{fill-opacity:.6;stroke-width:.8}.tc-dot.hollow{fill:#fff;stroke:#257de0;stroke-width:1.8}.tc-out{fill:#b3261e}.tc-reflab{paint-order:stroke;stroke:#fff;stroke-width:3px}
${KPI_CSS}
@media (max-width:600px){.tiles{grid-template-columns:repeat(2,1fr)}.two{grid-template-columns:1fr}table{font-size:13px}td,th{padding:5px 6px 5px 0}}`;

const NOT_REST = 'Diese Messung zählt nicht zum Ruhe-Verlauf, zum persönlichen Normalbereich und zur Ruhe-Tabelle (nur Ruhe und Stehtest).';
const table = (rows, head = ['Wert', '', 'Bedeutung']) =>
  `<table><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c, j) => `<td${j === 1 ? ' class=n' : ''}>${c}</td>`).join('')}</tr>`).join('')}</table>`;
const nan = (v) => v === null || v === undefined || !Number.isFinite(v);

/** a: Auswertung, rows: Verlaufszeilen (buildRows), meta: Aufnahme-Metadaten */
export function buildReport(a, rows, meta = {}) {
  setChartWidth(420);  // Bericht: feste Zeichenbreite, Anzeige höchstens 560 px
  if (a.kind === 'walk') return buildWalkReport(a, rows, meta);
  if (a.kind === 'activity') return buildActivityReport(a, rows, meta);
  const row = a.row, td = a.td, fd = a.fd, bv = a.bv, ecg = a.ecg;
  const [y, mo, d] = row.datum.split('-');
  const datum = `${d}.${mo}.${y}`;
  const breath = row.atmung_min;
  const wk = pastLine(rows, a, meta);
  const tiles = [['Puls', fmt(td.puls), 'Schläge/min', wk('puls', td.puls)], ['RMSSD', fmt(td.rmssd), 'ms, bereinigt', wk('rmssd', td.rmssd, { log: true })], ['Atmung', fmt(breath, 1), 'Züge/min, aus EKG', wk('atmung_min', breath, { dec: 1 })],
    ['Extraschläge', String(row.extraschlaege), 'in dieser Messung'], ['PNS-Index', signed(a.pns, 1), 'abgeleiteter Index, 0 = Mittel'],
    ['SNS-Index', signed(a.sns, 1), 'Aktivierung, 0 = Mittel (umstritten)'], ['Stressindex', fmt(bv.si), 'nach Baevsky'], ['DFA α1', fmt(a.dfa, 2), 'Muster der Schlagfolge, Ruhe um 1']];
  const zr = (td.rmssd - NUNAN.rmssd[0]) / NUNAN.rmssd[1];
  const normRows = [['Puls (aus RR-Abstand)', -(td.mean_rr - 926) / 90, `${fmt(td.puls)} /min`], ['RMSSD', zr, `${fmt(td.rmssd)} ms`],
    ['SDNN', (td.sdnn - 50) / 16, `${fmt(td.sdnn)} ms`], ['LF-Power', (fd.lf - 519) / 291, `${fmt(fd.lf)} ms²`],
    ['LF-Anteil (n.u.)', (fd.lfnu - 52) / 10, `${fmt(fd.lfnu)} %`], ['HF-Anteil (n.u.)', (fd.hfnu - 40) / 10, `${fmt(fd.hfnu)} %`]].filter(([, z]) => Number.isFinite(z)).map(([label, z, text]) => ({ label, z, text }));
  const siWord = bv.si < 80 ? 'unter dem klassischen Ruhebereich, also breite Verteilung' : bv.si <= 150 ? 'im klassischen Ruhebereich' : 'über dem klassischen Ruhebereich';
  const dfaWord = nan(a.dfa) ? '' : a.dfa >= 0.75 && a.dfa <= 1.5 ? 'typisch für Ruhe' : a.dfa > 1.5 ? 'sehr glatt, langsame Wellen überwiegen' : 'eher zufällig, wie bei Belastung oder vielen Störungen';
  const cur = rows.find((r) => r.id === a.id) || { ...row, id: a.id, time: Date.parse(meta.started || 0) };
  const restOk = isRestProtocol({ protocol: row.protokoll });
  const nr = restOk ? normalRange(rows, cur) : null;
  const K = rowMode(cur) === 'atemuebung' ? null : restKpis({ a, rows, cur });
  const hints = [...a.msgs.filter((m) => !K || !repeatsTile(m)), ...(a.notes || [])].map((m) => `<li>${esc(m)}</li>`);
  if (row.extraschlaege > 0 && !a.rhythm?.irregular) hints.push(`<li>${esc(ECTO_NOTE)}</li>`);

  let html = `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>HRV-Bericht ${datum} ${row.uhrzeit}</title><style>${CSS}</style></head><body>
<h1>HRV-Bericht</h1>
<div class="sub">${datum} · ${row.uhrzeit} Uhr · ${esc(modeLabel({ ...row, protocol: row.protokoll }))} · ${esc(row.lage)} · ${esc(String(row.kontext).replace('ue', 'ü'))}${row.notiz ? ' · ' + esc(row.notiz) : ''} · ${fmt(row.dauer_s)} s</div>
<p class="warn">Kein Medizinprodukt, keine Diagnose.</p>
${K ? `<div class="kpis">${K.main.join('')}</div>${a.rhythm?.irregular ? '' : `<p class="small">${SI_NOTE}</p><p class="small">${USUAL_NOTE}</p>`}${K.stand ? `<div class="kpis one">${K.stand}</div>` : ''}`
    : `<div class="tiles">${tiles.map(([k, v, u, w]) => `<div class="tile"><div class="k">${k}</div><div class="v">${v}</div><div class="u">${u}</div>${w ? `<div class="u">${w}</div>` : ''}</div>`).join('')}</div><p class="small">${pastNote(cur)}</p>`}
${hints.length ? `<h2>Hinweise</h2><ul>${hints.join('')}</ul>` : ''}
${nr && !nr.missing && !a.rhythm?.irregular ? `<p class="small">${esc(normalRangeText(nr))}</p>` : ''}${restOk ? '' : `<p class="small">${NOT_REST}</p>`}
<h2>Puls während der Messung</h2>${hrChart({ t: a.plot.hr.t, hr: a.plot.hr.hr, marks: beatMarks(a), standAt: a.stand_at, settle: a.window[0] })}
<h2>Einordnung gegenüber Gesunden</h2>
<p class="expl">RMSSD misst, wie stark sich aufeinanderfolgende Herzschlag-Abstände unterscheiden; sie spiegelt vor allem den Einfluss des Vagusnervs. „Bereinigt“ heißt: Extraschläge und Erkennungsfehler sind herausgerechnet. Jeder Punkt zeigt, wo dein Wert im Vergleich zu gesunden Erwachsenen liegt (Nunan et al. 2010, 44 Studien, über 21 000 Teilnehmende; nicht nach Alter getrennt, mit dem Alter sinkt die HRV). Deine RMSSD liegt ${zword(zr)}. Dunkles Band: ±1 Standardabweichung, helles Band: ±2.</p>
${normsChart(normRows)}
${!nan(breath) && breath < SLOW_BREATH ? '<div class="note">Du hast in dieser Messung langsamer als 9-mal pro Minute geatmet. Dadurch landet die Atemschwankung im LF-Band: LF-Power und LF-Anteil wirken erhöht, der HF-Anteil erniedrigt. Das ist ein Effekt der Atmung, kein Zeichen von Stress.</div>' : ''}
<h2>Autonomes Profil</h2>
<p class="expl">Drei zusammengesetzte Kennzahlen, wie sie auch die Forschungssoftware Kubios ausgibt. Sie eignen sich vor allem für den Vergleich deiner eigenen Messungen untereinander und können sich, besonders in kurzen Messungen, widersprechen. Maßgeblich ist dein eigener Verlauf von Puls und RMSSD.</p>
${table([
    ['PNS-Index', signed(a.pns, 2), 'Abgeleiteter Index (Ruhenerv-Seite). Mittelwert aus RR-Abstand, RMSSD und SD1, jeweils in Standardabweichungen vom Mittel Gesunder. 0 = Durchschnitt, positiv = Werte, wie sie bei stärkerer Vagus-Beteiligung üblich sind. Rechenindex aus HRV-Werten, keine direkte Messung der Vagus-Aktivität.'],
    ['SNS-Index', signed(a.sns, 2), 'Aktivierungs-Seite. Mittelwert aus Puls, Stressindex und SD2. <b>Umstritten:</b> Die HRV kann den Sympathikus nur indirekt abbilden.'],
    ['Stressindex (Baevsky)', fmt(bv.si), `Wie schmal die Verteilung der Herzschlag-Abstände ist. Nach Baevsky gelten 80–150 in Ruhe als normal; feste Normwerte für moderne Messungen gibt es nicht. Dein Wert: ${siWord}. Kubios zeigt die Wurzel davon: ${fmt(bv.si_sqrt, 1)}.`],
  ])}
<p class="small">Bausteine Stressindex: häufigster RR-Abstand ${fmt(bv.mo)} ms, Anteil in dieser 50-ms-Klasse ${fmt(bv.amo)} %, Spannweite ${fmt(bv.mxdmn)} ms.</p>
<h2>Frequenzanalyse</h2>
<p class="expl"><b>HF</b> (9–24 pro Minute) entsteht durch die Atmung und wird fast nur vom Vagus gesteuert. <b>LF</b> (2–9 pro Minute) stammt vor allem aus der Blutdruckregelung (Mayer-Wellen). Die gestrichelte Linie zeigt deine Atemfrequenz aus dem EKG.</p>
${spectrumChart({ f: a.plot.spec.f, p: a.plot.spec.p, breath })}
${table([
    ['LF-Power', fmt(fd.lf) + ' ms²', `Gipfel bei ${fmt(fd.lf_peak, 1)} Wellen/min`], ['HF-Power', fmt(fd.hf) + ' ms²', `Gipfel bei ${fmt(fd.hf_peak, 1)} Wellen/min`],
    ['LF-/HF-Anteil (n.u.)', `${fmt(fd.lfnu)} % / ${fmt(fd.hfnu)} %`, 'Anteil an LF + HF in %'], ['LF/HF', fmt(fd.lf_hf, 2), 'nur bei Atmung über 9/min sinnvoll deutbar; als Stressmaß umstritten'],
    ['VLF-Power', fmt(fd.vlf) + ' ms²', 'sehr langsame Schwankungen; erst ab 5 Minuten berechnet und auch dann kaum verlässlich'],
  ])}
${a.mayer ? '<div class="note">Der LF-Gipfel liegt nicht bei deiner Atemfrequenz. Das sind vermutlich Blutdruck-Regelwellen (Mayer-Wellen), die bei Kreislaufbelastung, im Stehen oder nach dem Essen stärker werden.</div>' : ''}
${a.border ? '<div class="note">Du hast nur knapp schneller als 9-mal pro Minute geatmet. Ein Teil der Atemschwankung kann deshalb ins LF-Band rutschen; LF und LF/HF fallen dann etwas zu hoch aus.</div>' : ''}`;

  if (ecg) {
    const coh = ecg.breath_coh, cohWord = !Number.isFinite(coh) ? `nicht bestimmbar: zu kurz (mindestens ${COH_MIN_SEG} Segmente à 64 s mit Überlappung nötig, hier ${ecg.breath_coh_nseg ?? 0})` : coh >= 0.7 ? 'eng' : coh >= 0.4 ? 'mäßig' : 'schwach';
    const paced = rowMode({ ...row, protocol: row.protokoll }) === 'atemuebung';
    html += `<h2>Atmung und Herz-Atem-Kopplung</h2>
<p class="expl">Beim Einatmen wird der Puls schneller, beim Ausatmen langsamer (respiratorische Sinusarrhythmie). Die Atmung wird aus der Formänderung des EKG bestimmt, nicht aus dem Puls.</p>
${a.plot.rsa ? rsaChart(a.plot.rsa) : ''}
${table([...(paced
      ? [['Atemfrequenz', fmt(ecg.breath_min, 1) + ' /min', 'aus dem EKG geschätzt; bei vorgegebenem Takt mit langen Atemphasen oft ungenau']]
      : [['Atemfrequenz', fmt(ecg.breath_min, 1) + ' /min', 'Ruhe-Normalbereich etwa 10–20/min'], ['Gleichmäßigkeit', fmt(ecg.breath_cv) + ' %', 'Schwankung der Atemzug-Dauer; niedrig = gleichmäßig']]),
      ['Puls-Hub pro Atemzug', fmt(ecg.rsa_bpm, 1) + ' /min', 'Median von höchstem minus niedrigstem Puls je Atemzug'], ['Kopplung Herz–Atmung', fmt(coh, 2), `Kohärenz bei der Atemfrequenz (0–1): ${cohWord}`]])}`;
  }
  if (a.hub) {
    html += `<h2>Puls-Hub im Atemtakt</h2>
<p class="expl">Puls-Hub = höchster minus niedrigster Puls in einem Atemzyklus von ${fmt(a.hub.inhale_s, Number.isInteger(a.hub.inhale_s) ? 0 : 1)} s ein und ${fmt(a.hub.exhale_s, Number.isInteger(a.hub.exhale_s) ? 0 : 1)} s aus. „Vorher“: erste Minute ohne Takt, Median über 10-s-Abschnitte.</p>
${table([['Im Takt (Median)', fmt(a.hub.during, 1) + ' /min', `${a.hub.cycles.length} Atemzyklen`], ['Vorher ohne Takt', fmt(a.hub.before, 1) + ' /min', 'Ausgangswert']])}
<p class="note">${esc(HUB_NOTE)}</p>`;
  }
  html += `<h2>Muster der Herzschlagfolge</h2>
<div class="two"><div>${poincareChart({ rr: a.plot.poinc, sd1: td.sd1, sd2: td.sd2 })}</div><div><p class="expl">Im <b>Poincaré-Diagramm</b> steht jeder Punkt für zwei aufeinanderfolgende Herzschlag-Abstände. Die Breite quer zur Diagonale (SD1) zeigt schnelle Schwankungen, die Länge entlang der Diagonale (SD2) langsame.</p></div></div>
${table([['SD1', fmt(td.sd1) + ' ms', 'schnelle Schwankung'], ['SD2', fmt(td.sd2) + ' ms', 'langsame Schwankung'], ['SD1/SD2', fmt(td.sd_ratio, 2), 'Verhältnis kurz zu lang'],
    ['DFA α1', fmt(a.dfa, 2), `Wie stark kurze Folgen von 4–16 Schlägen einander ähneln. In Ruhe meist um 1–1,5; unter 0,75 eher zufällig. ${dfaWord ? 'Dein Wert: ' + dfaWord + '.' : ''}`],
    ['Bremsfähigkeit (DC)', fmt(a.dc, 1) + ' ms', 'Wie stark das Herz von Schlag zu Schlag abbremst (Bauer et al. 2006). Referenzwerte stammen aus 24-h-EKGs; hier nur für den eigenen Verlauf.']])}`;
  if (ecg) {
    const rhythm = ecg.p_visible ? 'im Mittelschlag erkennbar' : 'nicht sicher erkennbar';
    html += `<h2>EKG: durchschnittlicher Herzschlag</h2>
<p class="expl">Median aus allen ${ecg.n_beats} Schlägen, geglättet (0,05–35 Hz), nicht mit einem ärztlichen EKG gleichzusetzen.</p>
${medianChart({ t: ecg.median_t, v: ecg.median, qrsOn: ecg.qrs_on, qrsOff: ecg.qrs_off, pVisible: ecg.p_visible, pMs: ecg.p_ms, pAmp: ecg.p_amp })}
${table([['P-Welle (Vorhoferregung)', rhythm, ecg.p_visible ? `P-Welle vor dem QRS erkennbar (etwa ${fmt(ecg.p_amp)} µV, ${fmt(ecg.p_snr)}-fach über dem Grundrauschen)` : 'P-Welle nicht sicher erkennbar: Sie ist je nach Gurtlage und Haltung, im Liegen oft, zu klein für eine sichere Erkennung.'],
      ['QRS-Dauer', `≈ ${fmt(Math.round(ecg.qrs_ms / 5) * 5)} ms`, 'grobe Schätzung, kann eine Verbreiterung übersehen'], ['Extraschläge', String(row.extraschlaege), a.beats?.has_ecg ? 'im EKG nachgesehen, siehe unten' : 'nach Muster: zu früh, danach Pause']], ['', '', ''])}
<div class="note">QT-Zeit und ST-Strecke werden bewusst nicht ausgewertet. Ein einzelner Brustgurt-Kanal mit 130 Hz und unbekannter Gerätefilterung kann sie nicht verlässlich messen.</div>`;
  }
  html += beatStrips(a);
  if (a.stand) {
    const st = a.stand;
    html += `<h2>Stehtest</h2><table><tr><th></th><th>Puls</th><th>Anstieg</th></tr><tr><td>liegend</td><td class=n>${fmt(st.puls_liegend)}</td><td></td></tr>
${[1, 3, 5, 10].map((m) => `<tr><td>nach ${m} min</td><td class=n>${fmt(st[`puls_${m}min`])}</td><td class=n>${fmt(st[`anstieg_${m}min`])}</td></tr>`).join('')}</table>
${[10, 5, 3, 1].map((m) => st[`anstieg_${m}min`]).find(Number.isFinite) >= (a.lean?.limit ?? POTS_HINT)
  ? `<p class="small warn">Anstieg ab ${a.lean?.limit ?? POTS_HINT} Schlägen/min im Stehen: Wenn das wiederholt auftritt oder mit Beschwerden einhergeht, ärztlich abklären lassen. Das ist keine Diagnose; übliche Kriterien beziehen sich auf 10 Minuten Stehen und eine Blutdruckmessung.</p>`
  : `<p class="small">Orientierung: Übliche Kriterien für eine ärztliche Abklärung beginnen bei einem dauerhaften Anstieg ab ${a.lean?.limit ?? POTS_HINT} Schlägen/min innerhalb von 10 Minuten Stehen. Keine Diagnose.</p>`}
${Number.isFinite(st.puls_letzte3) ? `<p class="small">Puls im Mittel der letzten 3 Minuten Stehen: ${fmt(st.puls_letzte3)}/min (${fmt(st.anstieg_letzte3)} gegenüber liegend).</p>` : ''}
${a.bp ? `<h2>Blutdruck im Stehtest</h2><table><tr><th></th><th>mmHg</th><th>Änderung</th></tr>${a.bp.rows.map((r) => `<tr><td>${esc(r.label)}</td><td class=n>${r.sys}/${r.dia}</td><td class=n>${r.dsys == null ? '' : `${r.dsys}/${r.ddia}`}</td></tr>`).join('')}</table>${a.bp.msgs.map((m) => `<p class="small">${esc(m)}</p>`).join('')}` : ''}`;
  }
  // wie der Verlauf in der App: nur Ruhe und Stehtest, Morgen und Ruhe getrennt, gleiche Lage
  const restMode = ['morgen', 'ruhe'].includes(rowMode(cur)) ? rowMode(cur) : null;
  const same = rows.filter((r) => r.lage === row.lage && counted(r) && isRestProtocol(r) && !isWalkRow(r) && Number.isFinite(r.puls)
    && (restMode ? rowMode(r) === restMode : ['morgen', 'ruhe'].includes(rowMode(r))));
  if (same.length >= 2) {
    const t0 = same[0].time, t1 = same[same.length - 1].time, pad = Math.max((t1 - t0) * 0.06, 1800000);
    const pts = (k) => same.filter((r) => Number.isFinite(r[k])).map((r) => ({ time: r.time, v: r[k], highlight: r.id === a.id, title: `${r.datum} ${r.uhrzeit}: ${fmt(r[k], 1)}` }));
    const tc = (title, k, minSpan, band, bandLabel, normal) => trendChart({ title, points: pts(k), t0: t0 - pad, t1: t1 + pad, minSpan, band, bandLabel, normal, h: 120 });
    const last = [...same].reverse().slice(0, 10);
    html += `<h2>Verlauf</h2><p class="expl">Puls und RMSSD sind die verlässlichsten Werte für den Alltag. ${MORE_NOTE}${nr && !nr.missing ? ' Blaue Fläche: dein üblicher Bereich (Mittel ± 1 SD).' : ''}</p>
${tc('Puls (Schläge/min)', 'puls', 10)}${tc('RMSSD (ms) · höher = mehr Vagus', 'rmssd', 10, null, '', nr && !nr.missing ? [nr.lo, nr.hi] : null)}
${tc('Stressindex nach Baevsky', 'stressindex', 40)}${tc('PNS-Index', 'pns_index', 1)}
<div class="scroll"><table><tr><th>Messung</th><th>Lage</th><th>Puls</th><th>RMSSD</th><th>Atmung</th><th>LF/HF</th><th>PNS</th><th>Stressindex</th><th>Befinden</th></tr>
${last.map((r) => `<tr><td>${r.datum.slice(8)}.${r.datum.slice(5, 7)}. ${r.uhrzeit}</td><td>${esc(r.lage)}</td><td class=n>${fmt(r.puls)}</td><td class=n>${fmt(r.rmssd)}</td><td class=n>${fmt(r.atmung_min)}</td><td class=n>${fmt(r.lf_hf, 1)}</td><td class=n>${fmt(r.pns_index, 1)}</td><td class=n>${fmt(r.stressindex)}</td><td class=n>${fmt(r.befinden)}</td></tr>`).join('')}</table></div>
<p class="small">${esc(normalRangeText(nr))}</p>`;
  }
  const q = a.quality;
  html += `<h2>Datenqualität</h2>${table([
    ['Herzschläge', String(q.n), `${q.gaps} Lücken im EKG; ${q.err} Erkennungsfehler korrigiert`],
    ['Pulstrend', (q.trend >= 0 ? '+' : '−') + fmt(Math.abs(q.trend), 1), 'Schläge/min je Minute: ' + a.trend_txt],
    ['Start', q.drift ? 'unruhig' : 'ruhig', q.drift ? 'Signal in den ersten Sekunden stark verschoben: Gurt vor dem Start 1–2 Minuten einschwingen lassen' : 'Signal von Beginn an stabil'],
    ['Hautkontakt', q.contact_lost ? `${q.contact_lost} Schläge ohne Kontakt` : 'durchgehend', ''],
    ...(Number.isFinite(q.korrigiert_anteil_pct) ? [['Korrigiert im Fenster', `${fmt(q.korrigiert_anteil_pct, 1)} %`, 'Anteil der Schläge, die als Extraschlag oder Erkennungsfehler ersetzt wurden; ab 5 % gilt die Messung als unsicher']] : []),
    ...(Number.isFinite(q.rr_luecken) && q.rr_luecken > 0 ? [['Lücken im RR-Strom', String(q.rr_luecken), 'ohne Verbindungsabbruch, z. B. kurz kein Hautkontakt']] : []),
    ...(a.rhythm?.irregular ? [['Herzschlagfolge', 'unregelmäßig', 'HRV nicht deutbar; zählt nicht für deinen üblichen Bereich und den Tageshinweis']] : []),
    ...(q.qualitaet_unsicher ? [['Bewertung', 'unsicher', 'zählt nicht für deinen üblichen Bereich und den Tageshinweis; am besten wiederholen']] : []),
    ['Auswertefenster', `${fmt(a.window[0])} s bis ${a.window[1] == null ? 'Ende' : fmt(a.window[1]) + ' s'}`, 'nach der Einschwingphase; beim Stehtest bis 5 s vor dem Aufstehen'],
  ], ['', '', ''])}
<h2>Methode und Grenzen</h2>
<p class="small">RR-Abstände vom Polar H10. Auffällige Abstände werden im rohen EKG nachgesehen (früher Schlag, Form im Vergleich zum normalen Schlag); Extraschläge nach festem Muster (zu früh, danach Pause) rechnerisch verschoben; übrige Fehler nach Lipponen &amp; Tarvainen (2019) wie in NeuroKit2. Langsame Driften werden wie bei Kubios vorher entfernt (Smoothness Priors, λ = 500, etwa 0,035 Hz; Tarvainen et al. 2002); RR-Mittel und Puls bleiben ungefiltert. Spektrum nach Welch (RR mit kubischem Spline auf 4 Hz, Fenster 128 s; LF ab 2, VLF ab 5 Minuten Fenster). Atmung aus der R-S-Amplitude des EKG. PNS-/SNS-Index angelehnt an Kubios (Bezugswerte nach Nunan et al. 2010; SD1/SD2 auf den mittleren RR-Abstand normiert). Stressindex nach Baevsky mit 50-ms-Klassen. DFA α1 über 4–16 Schläge. Bremsfähigkeit durch phasengleichgerichtete Mittelung (Bauer et al. 2006). Nicht enthalten: Ayurveda-, TCM-, Emotions- und „Hirnwellen“-Profile sowie QT und ST. Kein Medizinprodukt; ersetzt keine ärztliche Untersuchung.
Erstellt mit ${APP} ${APP_VERSION}, Auswertung ${esc(a.analysis_version)} (${esc(a.reference)}), Abtastrate ${fmt(a.fs, 2)} Hz. Studie ${esc(a.id)}.</p>
</body></html>`;
  return html;
}
export const reportName = (a) => `${a.kind === 'walk' ? 'Geh-Bericht' : a.kind === 'ekg' ? 'EKG' : a.kind === 'activity' ? 'Aktivitaets-Bericht' : 'HRV-Bericht'} ${a.row.datum} ${a.row.uhrzeit.replace(':', '')}.html`;

/** Geh-Bericht wie build_walk_html in kardio_report.py (Version 3); keine Ruhekennzahlen */
export function buildWalkReport(a, rows, meta = {}) {
  setChartWidth(420);  // Bericht: feste Zeichenbreite, Anzeige höchstens 560 px
  const row = a.row, W = a.walk;
  const [y, mo, d] = row.datum.split('-');
  const datum = `${d}.${mo}.${y}`;
  const wk = pastLine(rows, a, meta);
  const tiles = [['Gehdauer', fmtDur(W.walk_s), 'min:s', wk('gehen_dauer_s', W.walk_s, { dur: true })], ['Puls Hauptabschnitt', fmt(W.hr_steady), W.steady_start_s ? `/min, Mittel ab ${fmtDur(W.steady_start_s)}` : '/min, Mittel der ganzen Gehzeit', wk('gehen_puls_gleichmaessig', W.hr_steady)],
    ['Puls Spitze', fmt(W.hr_peak10), W.hr_peak10_unsure ? 'höchstes 10-s-Mittel, unsicher' : 'höchstes 10-s-Mittel', wk('gehen_puls_spitze', W.hr_peak10)],
    ['Über der Grenze', W.hr_limit ? fmt((W.time_above_s || 0) / 60, 1) : '–', W.hr_limit ? `Minuten über ${Math.round(W.hr_limit)}` : 'keine Grenze eingestellt'],
    ['DFA α1', fmt(W.alpha_median, 2), 'Median, gleichmäßiger Abschnitt', wk('gehen_dfa_a1_median', W.alpha_median, { dec: 2 })], ...(W.hrr60 != null ? [['Erholung 1 min', fmt(W.hrr60), '/min Pulsabfall', wk('erholung_60s', W.hrr60)]] : [])];
  const route = row.strecke || '';
  const same = walkRows(rows, route);
  const trend = same.length >= 2 ? `<h2>Verlauf${route ? ' – ' + esc(route) : ''}</h2><p class="expl">${WALK_TREND_NOTE}</p>${walkTrendCharts(same, { highlight: a.id, h: 120 })}` : '';
  return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Geh-Bericht ${datum} ${row.uhrzeit}</title><style>${CSS}</style></head><body>
<h1>Geh-Bericht</h1>
<div class="sub">${datum} · ${row.uhrzeit} Uhr${route ? ' · ' + esc(route) : ''}${row.notiz ? ' · ' + esc(row.notiz) : ''} · ${fmt(row.dauer_s)} s</div>
<p class="warn">Kein Medizinprodukt, keine Diagnose.</p>
<div class="tiles">${tiles.map(([k, v, u, w]) => `<div class="tile"><div class="k">${k}</div><div class="v">${v}</div><div class="u">${u}</div>${w ? `<div class="u">${w}</div>` : ''}</div>`).join('')}</div>
<p class="small">${PAST_NOTE}</p>
<h2>Auf einen Blick</h2><ul>${[...withStandRef(a.msgs, rows, Date.parse(meta.started || meta.study_datetime || row.datum), REC_STANDING_MSG), ...(a.notes || [])].map((m) => `<li>${esc(m)}</li>`).join('')}</ul>
${a.row.extraschlaege > 0 ? `<p class="small">${ECTO_NOTE}</p>` : ''}
${recoveryVsRest(W, row, rows, Date.parse(meta.started || row.datum))}
<p class="small">${NOT_REST}</p>
<p class="note">α1 = 0,75 ≈ erste ventilatorische Schwelle ist an Gesunden gezeigt (Rogers et al. 2021), gilt nur ohne Ermüdung, als Gruppenbefund (die Streuung zwischen Personen ist groß, keine persönliche Schwellenbestimmung) und ist nach Virusinfekten nicht geprüft.${W.hrr60 != null ? ' ' + RECOVERY_NOTE : ''}</p>
${beatStrips(a)}
<h2>Puls und DFA α1</h2>
<p class="expl">Oben der Puls, unten DFA α1. Der Wert sinkt mit steigender Anstrengung; bei etwa 0,75 liegt in Studien mit Gesunden die erste ventilatorische Schwelle (VT1), also grob der Übergang zu anstrengender Belastung. Werte darüber sind keine Entwarnung: Ob du die Belastung verträgst, zeigen erst die nächsten 3 Tage. Hohle Punkte: Fenster mit mehr als 3 % korrigierten Schlägen, unsicher. ${hasRecovery(W) ? `Grau: Erholung nach dem Stehenbleiben${row.erholung_haltung ? ' (' + esc(row.erholung_haltung) + ')' : ''}.` : ''}${a.alarms?.length ? ' Dreiecke: Hinweis „α1 unter der Schwelle“ während des Gehens, Rauten: Hinweis Pulsgrenze.' : ''}</p>
${walkCharts(W, undefined, { alarms: a.alarms })}
<h2>Puls je Minute</h2><table><tr><th></th><th>Puls</th></tr>${W.minutes.map((m) => `<tr><td>Minute ${m.minute}</td><td class=n>${fmt(m.hr)}</td></tr>`).join('')}</table>
${trend}
<h2>Methode und Grenzen</h2>
<p class="small">RR-Abstände vom Polar H10, Extraschläge und Messfehler wie im Ruhebericht korrigiert. Puls auf 1 s interpoliert, Spitze als höchstes 10-s-Mittel. DFA α1 über 4–16 Schläge in 2-min-Fenstern alle 30 s, jedes Fenster vorher wie bei Kubios trendbereinigt (Rogers et al. 2021). Der Bezug von α1 = 0,75 zu VT1 ist an Gesunden und Sportlern gezeigt und gilt nur ohne Ermüdung; für Menschen nach Virusinfekten ist er nicht geprüft. Erholung = Puls der letzten 10 s vor dem Stehenbleiben minus Puls 50–60 s (bzw. 110–120 s) danach; nur mit den eigenen Werten vergleichen. Kein Medizinprodukt.
Erstellt mit ${APP} ${APP_VERSION}, Auswertung ${esc(a.analysis_version)} (${esc(a.reference)}). Studie ${esc(a.id)}.</p>
</body></html>`;
}

/** Aktivität ohne Erholungsphase (Arztbesuch, Haushalt, Sonstiges): nur Pulsverlauf */
export function buildActivityReport(a, rows, meta = {}) {
  setChartWidth(420);  // Bericht: feste Zeichenbreite, Anzeige höchstens 560 px
  const row = a.row, W = a.walk;
  const [y, mo, d] = row.datum.split('-');
  const datum = `${d}.${mo}.${y}`;
  const label = modeLabel({ ...row, protocol: row.protokoll });
  const wk = pastLine(rows, a, meta);
  const tiles = [['Dauer', fmtDur(W.walk_s), 'min:s', wk('aktiv_dauer_s', W.walk_s, { dur: true })], ['Puls', fmt(row.puls), 'Mittel', wk('puls', row.puls)], ['Puls Spitze', fmt(W.hr_peak10), W.hr_peak10_unsure ? 'höchstes 10-s-Mittel, unsicher' : 'höchstes 10-s-Mittel', wk('aktiv_puls_spitze', W.hr_peak10)],
    ['Über der Grenze', W.hr_limit ? fmt((W.time_above_s || 0) / 60, 1) : '–', W.hr_limit ? `Minuten über ${Math.round(W.hr_limit)}` : 'keine Grenze eingestellt']];
  return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(label)} ${datum} ${row.uhrzeit}</title><style>${CSS}</style></head><body>
<h1>${esc(label)}</h1>
<div class="sub">${datum} · ${row.uhrzeit} Uhr${row.notiz ? ' · ' + esc(row.notiz) : ''} · ${fmt(row.dauer_s)} s</div>
<p class="warn">Kein Medizinprodukt, keine Diagnose.</p>
<div class="tiles">${tiles.map(([k, v, u, w]) => `<div class="tile"><div class="k">${k}</div><div class="v">${v}</div><div class="u">${u}</div>${w ? `<div class="u">${w}</div>` : ''}</div>`).join('')}</div>
<p class="small">${PAST_NOTE}</p>
<h2>Auf einen Blick</h2><ul>${[...a.msgs, ...(a.notes || [])].map((m) => `<li>${esc(m)}</li>`).join('')}</ul>
${a.row.extraschlaege > 0 ? `<p class="small">${ECTO_NOTE}</p>` : ''}
<p class="small">${NOT_REST}</p>
${beatStrips(a)}
<h2>Puls</h2>${walkCharts(W, undefined, { alpha: false })}
<h2>Puls je Minute</h2><table><tr><th></th><th>Puls</th></tr>${W.minutes.map((m) => `<tr><td>Minute ${m.minute}</td><td class=n>${fmt(m.hr)}</td></tr>`).join('')}</table>
<p class="small">RR-Abstände vom Polar H10, Extraschläge und Messfehler korrigiert, Puls auf 1 s interpoliert. Erstellt mit ${APP} ${APP_VERSION}, Auswertung ${esc(a.analysis_version)}. Studie ${esc(a.id)}.</p>
</body></html>`;
}
