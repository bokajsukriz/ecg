// Darstellung: Kontextfelder, Ergebniskarte/Einzelansicht, Verlauf, Papierkorb.
// Alles Markup ohne Inline-Styles (CSP style-src 'self'); Nutzertexte immer über esc().
import { fmt, signed, esc, fmtDur } from './analysis/format.js';
import { hrChart, spectrumChart, poincareChart, medianChart, trendChart, walkCharts, walkTrendCharts } from './charts.js';
import { normalRange, normalRangeText, mean7, PROTOCOLS, CONTEXTS, isWalkRow, walkRows, walkRoutes } from './history.js';

export const SYMPTOMS = ['Erschöpfung', 'Schwindel', 'Herzstolpern', 'Kurzatmigkeit', 'Kopfschmerz', 'Konzentration', 'Sonstiges'];

// ------------------------------------------------------------------ Kontextfelder (alle optional)
export function ctxForm(el, prefix, v = {}) {
  const radio = (name, opts, cur) => `<div class="chips" role="radiogroup">${opts.map(([val, lab]) =>
    `<label><input type="radio" name="${prefix}-${name}" value="${esc(val)}"${String(cur ?? '') === String(val) ? ' checked' : ''}>${esc(lab)}</label>`).join('')}</div>`;
  el.innerHTML = `
    ${v.posture === 'gehend'
    ? `<input type="hidden" data-k="posture" value="gehend"><label>Strecke<input data-k="route" maxlength="40" value="${esc(v.route ?? '')}"></label>`
    : `<label class="posture-field">Lage<select data-k="posture"><option value="">–</option>${['liegend', 'sitzend', 'stehend'].map((p) => `<option${v.posture === p ? ' selected' : ''}>${p}</option>`).join('')}</select></label>`}
    <label>Kontext<select data-k="context"><option value="">automatisch</option>${Object.entries(CONTEXTS).map(([k, l]) => `<option value="${k}"${v.context === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
    <label>Garmin-Nacht-HRV (ms)<input data-k="garmin_night_hrv_ms" type="number" inputmode="numeric" min="5" max="250" value="${esc(v.garmin_night_hrv_ms ?? '')}"></label>
    <div class="field wide"><span>Befinden (0 = sehr schlecht, 10 = sehr gut)</span>${radio('wellbeing', [['', '–'], ...Array.from({ length: 11 }, (_, i) => [i, i])], v.wellbeing_0_10)}</div>
    <div class="field wide"><span>Symptome</span><div class="chips">${SYMPTOMS.map((s) => `<label><input type="checkbox" name="${prefix}-sym" value="${s}"${(v.symptoms || []).includes(s) ? ' checked' : ''}>${s}</label>`).join('')}</div></div>
    <div class="field"><span>Mahlzeit in den letzten 2 h</span>${radio('meal', [['', '–'], ['true', 'ja'], ['false', 'nein']], v.meal_last_2h)}</div>
    <div class="field"><span>Koffein heute</span>${radio('caf', [['', '–'], ['true', 'ja'], ['false', 'nein']], v.caffeine)}</div>
    <label class="wide">Notiz<input data-k="note" maxlength="300" value="${esc(v.note ?? '')}"></label>`;
}
export function readCtx(el, prefix) {
  const out = {};
  const get = (k) => el.querySelector(`[data-k="${k}"]`)?.value ?? '';
  if (get('posture')) out.posture = get('posture');
  if (get('context')) out.context = get('context');
  if (get('route').trim()) out.route = get('route').trim();
  const g = Number(get('garmin_night_hrv_ms'));
  if (get('garmin_night_hrv_ms') !== '' && Number.isFinite(g)) out.garmin_night_hrv_ms = g;
  const wb = el.querySelector(`input[name="${prefix}-wellbeing"]:checked`)?.value;
  if (wb) out.wellbeing_0_10 = Number(wb);
  const sym = [...el.querySelectorAll(`input[name="${prefix}-sym"]:checked`)].map((i) => i.value);
  if (sym.length) out.symptoms = sym;
  const meal = el.querySelector(`input[name="${prefix}-meal"]:checked`)?.value;
  if (meal) out.meal_last_2h = meal === 'true';
  const caf = el.querySelector(`input[name="${prefix}-caf"]:checked`)?.value;
  if (caf) out.caffeine = caf === 'true';
  if (get('note').trim()) out.note = get('note').trim();
  return out;
}

// ------------------------------------------------------------------ Ergebnis / Einzelansicht
const tile = (k, v, u) => `<div class="tile"><div class="k">${k}</div><div class="v">${v}</div><div class="u">${u}</div></div>`;

export function resultHtml({ a, meta, rows, fresh = false, backupInfo = '' }) {
  const head = `<div class="card"><h2>${fresh ? 'Ergebnis' : 'Messung'} · ${esc(new Date(meta.started).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }))}</h2>
    <p class="small muted">${esc(PROTOCOLS[meta.protocol] || meta.protocol || 'Aufnahme')} · ${fmtDur(meta.duration || 0)} · ${meta.kind === 'import' ? 'importiert (' + esc(meta.source || '') + ')' : esc(meta.device || '')}${meta.demo && meta.kind !== 'import' ? '' : meta.demo ? ' · Demo' : ''}${meta.status === 'stopped' ? ' · vorzeitig beendet' : meta.status === 'interrupted' ? ' · unterbrochen' : ''}</p>`;
  if (!a || a.error) {
    return `${head}<p class="warn">Keine Auswertung möglich: ${esc(a?.error || 'noch nicht ausgewertet')}</p>
      <p class="small">Die Rohdaten sind gespeichert und können exportiert werden.</p>${actions(meta, false)}</div>${ctxCard(meta)}`;
  }
  if (a.kind === 'walk') return walkResultHtml({ a, meta, rows, head, backupInfo });
  const r = a.row, td = a.td;
  const cur = rows.find((x) => x.id === a.id) || { ...r, id: a.id, time: Date.parse(meta.started) };
  const nr = normalRange(rows, cur);
  const tiles = [tile('Puls', fmt(td.puls), 'Schläge/min'), tile('RMSSD', fmt(td.rmssd), 'ms, bereinigt'),
    tile('Atmung', fmt(r.atmung_min, 1), 'Züge/min, aus EKG'), tile('Extraschläge', String(r.extraschlaege), a.ecto_rows.map((x) => x.kind === 'vorhof' ? 'Vorhof' : x.kind === 'kammer' ? 'Kammer' : '').filter(Boolean).join(', ') || 'in dieser Messung'),
    tile('Stressindex', fmt(a.bv.si), 'nach Baevsky'), tile('PNS-Index', signed(a.pns, 1), 'Vagus-Seite, 0 = Mittel')];
  if (a.stand) {
    const rise = [10, 5, 3, 1].map((m) => [m, a.stand[`anstieg_${m}min`]]).find(([, v]) => Number.isFinite(v));
    if (rise) tiles.push(tile('Anstieg im Stehtest', '+' + fmt(rise[1]), `/min nach ${rise[0]} min`));
  }
  return `${head}<div class="tiles">${tiles.join('')}</div>
    <ul class="msgs">${[...a.msgs, ...(a.notes || [])].map((m) => `<li>${esc(m)}</li>`).join('')}</ul>
    <p class="small">${esc(normalRangeText(nr))}</p>
    <p class="small muted">SNS-Index ${signed(a.sns, 1)} (umstritten: die HRV bildet den Sympathikus nur indirekt ab) · DFA α1 ${fmt(a.dfa, 2)} · Bremsfähigkeit ${fmt(a.dc, 1)} ms · Auswertung ${esc(a.analysis_version)}</p>
    ${backupInfo ? `<p class="small">${esc(backupInfo)}</p>` : ''}
    ${actions(meta, true)}</div>
    ${ctxCard(meta)}
    <div class="card"><h2>Details</h2>
      <h3>Puls während der Messung</h3>${hrChart({ t: a.plot.hr.t, hr: a.plot.hr.hr, marks: [{ label: 'Extraschlag', idx: a.art.ectopic }, { label: 'Erkennungsfehler', idx: [...a.art.missed, ...a.art.extra], color: '#888' }], standAt: a.stand_at, settle: a.window[0] })}
      <h3>Spektrum</h3>${spectrumChart({ f: a.plot.spec.f, p: a.plot.spec.p, breath: r.atmung_min })}
      <p class="small muted">LF ${fmt(a.fd.lf)} ms² · HF ${fmt(a.fd.hf)} ms² · LF/HF ${fmt(a.fd.lf_hf, 2)}${Number.isFinite(r.atmung_min) && r.atmung_min < 9 ? ' (bei Atmung unter 9/min nicht deutbar)' : ''}</p>
      <h3>Poincaré-Diagramm</h3>${poincareChart({ rr: a.plot.poinc, sd1: td.sd1, sd2: td.sd2 })}
      ${a.ecg ? `<h3>Medianschlag</h3>${medianChart({ t: a.ecg.median_t, v: a.ecg.median, qrsOn: a.ecg.qrs_on, qrsOff: a.ecg.qrs_off, pVisible: a.ecg.p_visible, pMs: a.ecg.p_ms, pAmp: a.ecg.p_amp })}
        <p class="small muted">P-Welle ${a.ecg.p_visible ? 'sichtbar' : 'nicht sicher erkennbar'} · QRS ≈ ${fmt(Math.round(a.ecg.qrs_ms / 5) * 5)} ms (±10 ms)${a.ecto_rows.length ? ' · ' + a.ecto_rows.map((x) => `${fmtDur(x.t)} ${esc(x.form)}`).join(' · ') : ''}</p>` : '<p class="small muted">Kein EKG in dieser Aufnahme.</p>'}
    </div>`;
}
export const ROGERS_NOTE = 'α1 = 0,75 ≈ erste ventilatorische Schwelle ist an Gesunden gezeigt (Rogers et al. 2021), gilt nur ohne Ermüdung und ist nach Virusinfekten nicht geprüft; Erholungswerte nur mit eigenen Werten vergleichen.';

function walkResultHtml({ a, meta, rows, head, backupInfo }) {
  const W = a.walk, r = a.row;
  const lim = W.hr_limit;
  const nOk = W.windows.filter((w) => Number.isFinite(w.alpha) && w.artifact_pct <= 5).length;
  const tiles = [
    tile('Gehdauer', fmtDur(W.walk_s), r.strecke ? esc(r.strecke) : 'ohne Strecke'),
    tile('Puls gleichmäßig', fmt(W.hr_steady), W.steady_start_s ? `/min ab Minute ${fmt(W.steady_start_s / 60)}` : '/min, ganze Gehzeit'),
    tile('Spitze', fmt(W.hr_peak10), '/min, 10-s-Mittel'),
    tile('Über der Grenze', lim ? fmtDur(W.time_above_s || 0) : '–', lim ? `Grenze ${fmt(lim)}/min` : 'keine Grenze gesetzt'),
    tile('DFA α1 Median', fmt(W.alpha_median, 2), nOk ? `${nOk} Fenster à 2 min` : 'zu kurz für 2-min-Fenster'),
    tile('Erholung 1 min', W.hrr60 != null ? '−' + fmt(W.hrr60) : '–', W.hrr60 != null ? `/min nach dem Stehenbleiben${r.erholung_haltung ? ' (' + esc(r.erholung_haltung) + ')' : ''}` : 'Aufnahme zu kurz'),
  ];
  const mins = (W.minutes || []).map((m) => `<td class=n>${fmt(m.hr)}</td>`).join('');
  const route = r.strecke || '';
  const same = walkRows(rows, route).filter((x) => x.rohdaten === 1 || Number.isFinite(x.gehen_puls_gleichmaessig));
  return `${head}<div class="tiles">${tiles.join('')}</div>
    <ul class="msgs">${[...a.msgs, ...(a.notes || [])].map((m) => `<li>${esc(m)}</li>`).join('')}</ul>
    <p class="small">${esc(ROGERS_NOTE)}</p>
    <p class="small muted">${W.hr_at_thr != null ? `Puls bei α1 = 0,75 (Regression): ${fmt(W.hr_at_thr)}/min · ` : ''}${W.alpha_min != null ? `α1 Minimum ${fmt(W.alpha_min, 2)} · ` : ''}Gehen ist keine Ruhemessung und erscheint nicht in den Ruhe-Trends. Auswertung ${esc(a.analysis_version)}</p>
    ${backupInfo ? `<p class="small">${esc(backupInfo)}</p>` : ''}
    ${actions(meta, true)}</div>
    ${ctxCard(meta)}
    <div class="card"><h2>Verlauf der Messung</h2>${walkCharts(W)}
      <p class="small muted">Grau hinterlegt: Erholung nach dem Stehenbleiben. Hohle Punkte: Fenster mit mehr als 5 % korrigierten Schlägen (unsicher).</p>
      ${mins ? `<h3>Puls je Minute</h3><div class="scroll"><table><tr>${W.minutes.map((m) => `<th class=n>${m.minute}</th>`).join('')}</tr><tr>${mins}</tr></table></div>` : ''}
    </div>
    ${same.length > 1 ? `<div class="card"><h2>Verlauf auf „${esc(route || 'ohne Strecke')}“</h2>${walkTrendCharts(same)}</div>` : ''}`;
}

function actions(meta, ok) {
  return `<div class="btns">
    ${ok ? '<button data-act="report">Bericht teilen</button><button data-act="report-dl" class="secondary">Bericht speichern</button>' : ''}
    <button data-act="backup" class="secondary">Backup teilen</button>
    <button data-act="zip" class="secondary">Rohdaten (ZIP)</button>
    <button data-act="delete" class="secondary">Löschen</button></div>`;
}
function ctxCard(meta) {
  return `<div class="card"><details${meta._openCtx ? ' open' : ''}><summary>Angaben ergänzen oder ändern</summary><div id="result-ctx" class="ctx"></div>
    <div class="btns"><button data-act="save-ctx">Angaben speichern</button></div></details></div>`;
}

// ------------------------------------------------------------------ Liste
export function listItem(row, meta) {
  const t = new Date(row.time);
  const what = row.kind === 'rec' ? (PROTOCOLS[row.protocol] || row.protocol) : row.kind === 'day' ? 'Tageseintrag' : 'ohne Rohdaten';
  const vals = row.kind === 'rec'
    ? (row.error ? `<span class="warn small">${esc(row.error)}</span>` : isWalkRow(row) ? `${row.strecke ? esc(row.strecke) + ' · ' : ''}${fmt((row.gehen_dauer_s || 0) / 60)} min · Puls ${fmt(row.gehen_puls_gleichmaessig)}${Number.isFinite(row.erholung_60s) ? ` · Erholung −${fmt(row.erholung_60s)}` : ''}` : `Puls ${fmt(row.puls)} · RMSSD ${fmt(row.rmssd)} ms${row.extraschlaege ? ` · ${row.extraschlaege} Extra` : ''}${Number.isFinite(row.anstieg_stehtest) ? ` · Anstieg +${fmt(row.anstieg_stehtest)}` : ''}`)
    : isWalkRow(row) ? [row.strecke ? esc(row.strecke) : '', row.gehen_puls_gleichmaessig != null ? `Puls ${fmt(row.gehen_puls_gleichmaessig)}` : '', row.erholung_60s != null ? `Erholung −${fmt(row.erholung_60s)}` : ''].filter(Boolean).join(' · ')
    : [row.puls != null ? `Puls ${fmt(row.puls)}` : '', row.rmssd != null ? `RMSSD ${fmt(row.rmssd)} ms` : '', row.garmin_nacht_hrv != null ? `Garmin ${fmt(row.garmin_nacht_hrv)} ms` : '', row.befinden != null ? `Befinden ${row.befinden}` : ''].filter(Boolean).join(' · ');
  return `<li data-id="${esc(row.id)}" data-kind="${row.kind}"><button class="open"><b>${t.toLocaleDateString('de-DE')} ${t.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}</b>
    <span class="tag${row.rohdaten ? '' : ' hollow'}">${esc(what)}</span>${meta?.demo || row.demo ? ' <span class="tag">Demo</span>' : ''}<br><span class="small muted">${vals}${row.notiz ? ' · ' + esc(row.notiz) : ''}</span></button></li>`;
}

// ------------------------------------------------------------------ Verlauf
export function historyHtml(rows, { includeSummaries = true } = {}) {
  const shown = rows.filter((r) => r.protocol !== 'uebung' && !isWalkRow(r));
  const walkPart = walkHistoryHtml(rows);
  if (!shown.length) return walkPart || '<div class="card"><p class="muted">Noch keine Einträge.</p></div>';
  const t0 = shown[0].time, t1 = shown[shown.length - 1].time, pad = Math.max((t1 - t0) * 0.04, 6 * 3600000);
  const recRows = shown.filter((r) => r.rohdaten === 1);
  const last = recRows[recRows.length - 1];
  const nr = last ? normalRange(rows, { ...last, time: last.time + 1, id: '__neu__' }) : null;
  const pts = (k) => shown.filter((r) => Number.isFinite(r[k]) && (includeSummaries || r.rohdaten === 1))
    .map((r) => ({ time: r.time, v: r[k], hollow: r.rohdaten !== 1, title: `${r.datum} ${r.uhrzeit}: ${fmt(r[k], 1)}${r.rohdaten ? '' : ` (${r.quelle}${r.qualitaet ? ', ' + r.qualitaet : ''})`}` }));
  const m7 = (k) => mean7(shown.filter((r) => r.rohdaten === 1), k);
  const c = (title, k, o = {}) => trendChart({ title, points: pts(k), mean7: o.no7 ? [] : m7(k), t0: t0 - pad, t1: t1 + pad, ...o });
  const charts = [
    c('Puls (Schläge/min)', 'puls', { minSpan: 10 }),
    c('RMSSD (ms) · höher = mehr Vagus', 'rmssd', { minSpan: 10, normal: nr && !nr.missing ? [nr.lo, nr.hi] : null }),
    c('Stressindex nach Baevsky · höher = aktivierter', 'stressindex', { minSpan: 40, band: [80, 150], bandLabel: 'klassischer Ruhebereich' }),
    c('PNS-Index · höher = mehr Vagus', 'pns_index', { minSpan: 1, band: [-2, 2], bandLabel: 'Normbereich Gesunder' }),
    c('Anstieg im Stehtest (/min)', 'anstieg_stehtest', { minSpan: 10, no7: true }),
    c('Befinden (0–10)', 'befinden', { minSpan: 4 }),
    c('Garmin-Nacht-HRV (ms)', 'garmin_nacht_hrv', { minSpan: 10 }),
  ];
  const n = (v, d = 0) => fmt(v, d);
  const table = `<div class="scroll"><table><tr><th>Datum</th><th>Art</th><th>Lage</th><th>Kontext</th><th>Puls</th><th>RMSSD</th><th>Atmung</th><th>Extra</th><th>Stress</th><th>PNS</th><th>Anstieg</th><th>Befinden</th><th>Garmin</th><th>Notiz</th></tr>
    ${[...shown].reverse().map((r) => `<tr data-id="${esc(r.id)}" data-kind="${r.kind}"><td>${r.datum.slice(8)}.${r.datum.slice(5, 7)}. ${r.uhrzeit}</td><td>${r.kind === 'rec' ? esc(PROTOCOLS[r.protocol] || r.protocol) : r.kind === 'day' ? 'Tag' : '<span class="tag hollow">' + esc(r.quelle) + '</span>'}</td><td>${esc(r.lage)}</td><td>${esc(CONTEXTS[r.kontext] || r.kontext)}</td>
      <td class=n>${n(r.puls)}</td><td class=n>${n(r.rmssd)}</td><td class=n>${n(r.atmung_min, 1)}</td><td class=n>${r.extraschlaege ?? ''}</td><td class=n>${n(r.stressindex)}</td><td class=n>${n(r.pns_index, 1)}</td><td class=n>${n(r.anstieg_stehtest)}</td><td class=n>${r.befinden ?? ''}</td><td class=n>${r.garmin_nacht_hrv ?? ''}</td><td>${esc(r.notiz || '')}</td></tr>`).join('')}</table></div>`;
  return `<div class="card charts2">${charts.join('')}<p class="small">${esc(normalRangeText(nr))}</p></div><div class="card"><h2>Werte</h2>${table}</div>${walkPart}`;
}

/** Gehen: je Strecke eigene Verlaufsgrafiken und eine kleine Tabelle */
function walkHistoryHtml(rows) {
  const routes = walkRoutes(rows);
  if (!routes.length) return '';
  const n = (v, d = 0) => fmt(v, d);
  const parts = routes.map((route) => {
    const ws = walkRows(rows, route);
    return `<h3>${esc(route || 'ohne Strecke')} (${ws.length})</h3>${ws.length > 1 ? walkTrendCharts(ws) : ''}
      <div class="scroll"><table><tr><th>Datum</th><th>Gehdauer</th><th>Puls gleichm.</th><th>Spitze</th><th>Über Grenze</th><th>α1 Median</th><th>Erholung 1 min</th><th>Notiz</th></tr>
      ${[...ws].reverse().map((r) => `<tr data-id="${esc(r.id)}" data-kind="${r.kind}"><td>${r.datum.slice(8)}.${r.datum.slice(5, 7)}. ${r.uhrzeit}</td><td class=n>${Number.isFinite(r.gehen_dauer_s) ? n(r.gehen_dauer_s / 60, 1) + ' min' : ''}</td><td class=n>${n(r.gehen_puls_gleichmaessig)}</td><td class=n>${n(r.gehen_puls_spitze)}</td><td class=n>${Number.isFinite(r.gehen_zeit_ueber_grenze_s) ? n(r.gehen_zeit_ueber_grenze_s) + ' s' : ''}</td><td class=n>${n(r.gehen_dfa_a1_median, 2)}</td><td class=n>${n(r.erholung_60s)}</td><td>${esc(r.notiz || '')}</td></tr>`).join('')}</table></div>`;
  });
  return `<div class="card"><h2>Gehen</h2><p class="small muted">Vergleiche nur innerhalb derselben Strecke. ${esc(ROGERS_NOTE)}</p>${parts.join('')}</div>`;
}

export function trashHtml(items) {
  if (!items.length) return '<li class="muted">Papierkorb ist leer.</li>';
  return items.map((it) => `<li data-id="${esc(it.id)}" data-kind="${it.kind}"><span>${esc(new Date(it.time).toLocaleString('de-DE'))} · ${esc(it.label)}<br><span class="small muted">gelöscht am ${esc(new Date(it.deleted_at).toLocaleDateString('de-DE'))}</span></span>
    <span class="btns"><button data-act="restore" class="secondary">Zurückholen</button><button data-act="purge" class="secondary">Endgültig löschen</button></span></li>`).join('');
}
