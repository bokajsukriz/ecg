// Überblick (Verlauf, erster Reiter): Kacheln, gemeinsame Zeitachse, Tage rund um Einbrüche. Rechnung in overview.js.
// Farben: Beerenrot nur für Einbrüche, Beschwerden und Belastung in Grau, Schraffur für unbekannt. Kein Wert wird als gut oder schlecht gefärbt.
// „Tired & wired“ nach einem Einbruch ist blasses Beerenrot, ein Dip ein halbhoher grauer Balken.
// Ohne style-Attribute (CSP style-src 'self'): Maße als SVG-Attribute, alles andere über Klassen.
import { fmt, esc } from './analysis/format.js';
import { LEVELS } from './history.js';
import { Q_ITEMS, addDays, EV_TYPES, EV_STRENGTH, evTypes } from './survey.js';
import { BAND_MIN, EP_MIN, isScored, valuesOf, sum3, lastIndex, meanBefore, episodeCurve, wellbeing, breathDays, compareStates, weekBand, STATE_KEYS, STATE_MIN, BASE_MIN, BASE_SPAN } from './overview.js';

export const OV_SPANS = [[14, '14 Tage'], [28, '4 Wochen'], [91, '3 Monate']];
const OFFS = [-4, -3, -2, -1, 0, 1, 2, 3, 4, 5];
const noon = (k) => new Date(k + 'T12:00:00');
const dShort = (k) => `${Number(k.slice(8))}.${Number(k.slice(5, 7))}.`;
const dLong = (k, weekday = 'long') => noon(k).toLocaleDateString('de-DE', { weekday, day: 'numeric', month: 'long' });
const relDay = (a) => (a === 0 ? 'heute' : a === 1 ? 'gestern' : `vor ${a} Tagen`);
const offLabel = (o) => (o > 0 ? '+' + o : fmt(o));
const px = (v) => v.toFixed(1);
/** Helle Streifen über Geschätztem (.ov-est); muss einmal auf der Seite stehen */
export const EST_PATTERN = '<pattern id="ov-esth" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="2.4" height="5" class="ov-esthat"/></pattern>';
const WIRED = 'Tired &amp; wired', STATE = { crash: 'Einbruch', wired: WIRED, dip: 'Dip', none: 'nein' };
/** Legende: Dip und „tired & wired“ nur, wenn sie vorkommen */
const stateKey = (days) => [['wired', WIRED], ['dip', 'Dip']].filter(([k]) => days.some((d) => d.state === k)).map(([k, l]) => `<span><i class="${k}"></i>${l}</span>`).join('');

/** Wählbare Zeiträume: nur bis zu dem, der alle Tage zeigt */
export function spansFor(n) {
  const i = OV_SPANS.findIndex(([d]) => d >= n);
  return i < 0 ? OV_SPANS : OV_SPANS.slice(0, i + 1).map(([d, l], j) => (j === i && i > 0 ? [d, 'Alles'] : [d, l]));
}
/** Gezeigter Zeitraum in Tagen und Tag, der beim Öffnen gewählt ist */
export function spanFor(days, want) { const s = spansFor(days.length), hit = s.find(([d]) => d === want) || s.at(want > s.at(-1)[0] ? -1 : 0); return { key: hit[0], n: Math.min(hit[0], days.length) }; }
export function defaultDay(days) { const i = lastIndex(days, (d) => d.crash); return i < 0 ? days.length - 1 : i; }

/** Ist der gezeigte Wert aus der Akte nachgetragen? Namen wie in den Verlaufszeilen */
const EST = { wb: 'befinden', load: 'act_levels' };
const estOf = (d, k) => (k === 'load' && d.scored ? false : k === 'well' ? (d.wb !== null && !!d.est?.has('befinden')) || (d.q?.[0] != null && !!d.est?.has(Q_ITEMS[0].col)) : !!d.est?.has(EST[k] || k));
/** Grenze eines belastenden Tages in Worten */
const heavyText = ({ heavy, scored }) => (scored ? `ab ${heavy} von 100` : `ab ${heavy} Punkten`);
const anyEst = (days) => days.some((d) => d.est?.size);
/** Linie über Werte mit Lücken; einzeln stehende Werte als Punkt. soft(i): geschätzt, dort blass und gestrichelt */
function path(vals, X, Y, cls, soft = null) {
  if (soft && vals.some((v, i) => v != null && soft(i))) {
    const xy = (i) => px(X(i)) + ' ' + px(Y(vals[i])); let a = '', b = '', dots = '';
    vals.forEach((v, i) => {
      if (v == null) return;
      if (vals[i - 1] != null) { const l = `M${xy(i - 1)}L${xy(i)}`; if (soft(i) || soft(i - 1)) b += l; else a += l; }
      else if (vals[i + 1] == null) dots += `<circle cx="${px(X(i))}" cy="${px(Y(v))}" r="2" class="${cls} solid${soft(i) ? ' est' : ''}"/>`;
    });
    return `<path d="${b}" class="${cls} line est"/><path d="${a}" class="${cls} line"/>${dots}`;
  }
  let p = '', pen = false, dots = '';
  vals.forEach((v, i) => {
    if (v == null) { pen = false; return; }
    p += (pen ? 'L' : 'M') + px(X(i)) + ' ' + px(Y(v));
    if (!pen && vals[i + 1] == null) dots += `<circle cx="${px(X(i))}" cy="${px(Y(v))}" r="2" class="${cls} solid"/>`;
    pen = true;
  });
  return `<path d="${p}" class="${cls} line"/>${dots}`;
}

// ------------------------------------------------------------------ Kopf und Kacheln
function headline(days, calc) {
  const N = days.length, i = lastIndex(days, (d) => d.crash), today = days[N - 1];
  if (i < 0) return { h: 'Überblick', p: 'Noch ist kein Tag mit der Frage „Dip oder Einbruch heute?“ beantwortet. Sie steht in der Abendabfrage im Tagebuch.' };
  let n = 0; while (days[i - n]?.crash === 1) n++;
  const ago = N - 1 - i, when = ago === 0 ? 'Heute' : ago === 1 ? 'Gestern' : dLong(days[i].date);
  const ord = ['', 'erster', 'zweiter', 'dritter', 'vierter', 'fünfter'][n] || n + '.', open = n && days[i - n]?.crash !== 0; // Tag davor unbekannt
  const h = !n ? (days[i].state === 'wired' ? `${when}: tired &amp; wired nach dem Einbruch` : days[i].state === 'dip' ? `${when}: Dip, kein Einbruch` : `${when}: kein Einbruch`) : open ? (n === 1 ? `${when}: Einbruch` : `${when}: mindestens ${ord} Tag mit Einbruch`) : `${when}: ${ord} Tag mit Einbruch`;
  return { h, p: (today.crash === null && !today.q ? 'Für heute fehlt noch die Abendabfrage.' : '') };
}
function spark(days, f, cls) {
  const off = Math.max(0, days.length - 14), v = days.slice(off).map((d, i) => f(d, off + i)), have = v.filter((x) => x != null);
  if (!have.length) return '';
  const lo = Math.min(...have), hi = Math.max(...have), X = (i) => 4 + (i + 14 - v.length) * (152 / 13), Y = (x) => (hi > lo ? 26 - (x - lo) / (hi - lo) * 20 : 16);
  const l = v.findLastIndex((x) => x != null);
  return `<svg class="ov-spark ovs" viewBox="0 0 160 32" preserveAspectRatio="xMinYMid meet" aria-hidden="true">${path(v, X, Y, cls)}<circle cx="${px(X(l))}" cy="${px(Y(v[l]))}" r="4" class="${cls} solid ring"/></svg>`;
}
function tilesHtml(days, calc) {
  const N = days.length;
  const tile = (name, f, unit, note, cls) => {
    const i = lastIndex(days, f);
    return `<div class="ov-tile"><div class="k">${name}<span>${i < 0 ? '' : relDay(N - 1 - i)}</span></div><b>${i < 0 ? '–' : fmt(f(days[i], i))}</b>${i < 0 ? '' : ` ${unit}`}<div class="c">${i < 0 ? 'noch kein Wert' : note(i)}</div>${spark(days, f, cls)}</div>`;
  };
  const avg = (f) => (i) => { const m = meanBefore(days, i, f); return m ? `Schnitt davor ${fmt(m.v, 1)} (${m.n} ${m.n === 1 ? 'Tag' : 'Tage'})` : 'erster Wert'; };
  const range = (r) => `${r.prelim ? 'vorläufig' : 'üblich'} ${fmt(r.lo)} bis ${fmt(r.hi)}`;
  const am = (r) => () => `${r.lo != null ? range(r) : r.all ? `bisher im Schnitt ${fmt(r.mean)} (${r.all} ${r.all === 1 ? 'Tag' : 'Tage'})` : 'erster Wert'}, Brustgurt`;
  const ex = (d) => d.q?.[0] ?? null, wb = (d) => d.wb;
  return `<div class="ov-tiles">${tile('Erschöpfung', ex, 'von 10', avg(ex), 'c-sym')}${tile('Befinden', wb, 'von 10', avg(wb), 'c-sym')}${calc.scored ? tile('Belastung', (d) => d.load, 'von 100', (i) => `${days[i].part ? 'bisher, ' : ''}50 = üblich`, 'c-sym') : tile('Belastung', (d, i) => sum3(days, i), 'Punkte', () => 'Summe über 3 Tage', 'c-sym')}
    ${tile('HRV nachts', (d) => d.night, 'ms', () => (calc.night.lo != null ? range(calc.night) + ', Garmin' : 'Garmin'), 'c-night')}${tile('HRV morgens', (d) => d.rmssd, 'ms', am(calc.rmssd), 'c-morn')}${tile('Puls morgens', (d) => d.pulse, '/min', am(calc.pulse), 'c-pulse')}</div>`;
}

// ------------------------------------------------------------------ Zeitachse
/** Achsengrenzen und höchstens 5 Striche */
function ticks(v, steps = [10, 20, 50, 100]) {
  const a = Math.min(...v), b = Math.max(...v);
  for (const st of steps) {
    const lo = Math.floor((a - 1) / st) * st, hi = Math.ceil((b + 1) / st) * st;
    if ((hi - lo) / st <= 4 || st === steps.at(-1)) return { lo, hi, at: Array.from({ length: Math.round((hi - lo) / st) + 1 }, (_, i) => lo + i * st) };
  }
}
/** Wert einer Beschwerde: { v, old } mit old = frühere Stufe 1–3 statt 0–10 */
const symptom = (d, j) => (d.q ? { v: d.q[j], old: false } : d.lv ? { v: d.lv[j], old: true } : { v: null, old: false });

const RIGHT = 28; // Platz für die Skala
/** Beginn der Tage und Breite eines Tages in der großen Grafik (CSS-Pixel) */
export function timelineGeom(width, span) { const left = width < 480 ? 122 : 150; return { left, bw: (width - left - RIGHT) / span }; }
/** Inhalt der großen Grafik: { inner, height } */
export function timelineSvg(days, calc, { width: W, span, sel }) {
  const F = days.length - span, A = days.slice(F), n = A.length, R = RIGHT, { left: L, bw } = timelineGeom(W, n), X = (i) => L + (i + 0.5) * bw, cur = days[sel];
  const pw = Math.max(bw - (bw > 6 ? 2 : 0.5), 1.5), top = 22;
  let s = '', y = top;
  const rule = () => { s += `<line x1="0" x2="${W}" y1="${y - 3}" y2="${y - 3}" class="ov-grid"/>`; };
  const gaps = (f, y0, h) => { // unbekannte Tage am Stück schraffieren
    let a = -1;
    for (let i = 0; i <= n; i++) {
      const u = i < n && f(A[i]) == null;
      if (u && a < 0) a = i;
      if (!u && a >= 0) { s += `<rect x="${px(X(a) - bw / 2 + 0.5)}" y="${y0}" width="${px(Math.max((i - a) * bw - 1, 1))}" height="${h}" rx="3" fill="url(#ov-hatch)"/>`; a = -1; }
    }
  };
  const lane = (h, name, value, sub, draw) => {
    const y0 = y + 6;
    s += `<text class="name" x="0" y="${y0 + 10}">${name}</text>${value !== null ? `<text class="val" x="0" y="${y0 + 34}">${value}</text>` : ''}${sub ? `<text x="0" y="${y0 + 52}">${sub}</text>` : ''}`;
    draw(y0, h); y = y0 + h + 12; rule();
  };
  const scale = (y0, h, lo, hi, at) => {
    const Y = (v) => y0 + h - (v - lo) / (hi - lo) * h;
    for (const t of at) s += `<line x1="${L}" x2="${W - R}" y1="${px(Y(t))}" y2="${px(Y(t))}" class="ov-grid"/><text x="${W - R + 5}" y="${px(Y(t) + 4)}">${t}</text>`;
    return Y;
  };
  const dots = (key, Y) => { const r = Math.min(4, Math.max(2.2, bw / 2)); A.forEach((d, i) => { if (d[key] != null) s += `<circle cx="${px(X(i))}" cy="${px(Y(d[key]))}" r="${px(r)}" class="${key === 'pulse' ? 'c-pulse' : 'c-morn'} solid${r > 3 ? ' ring' : ''}"/>`; }); };

  const step = [1, 2, 7, 14, 28].find((x) => x * bw >= 44) || 28;
  for (let i = n - 1; i >= 0; i -= step) s += `<text x="${px(X(i))}" y="12" text-anchor="middle">${dShort(A[i].date)}</text>`;

  lane(64, 'Befinden', fmt(cur.wb), '0 bis 10', (y0, h) => { gaps((d) => d.wb, y0, h); s += path(A.map((d) => d.wb), X, scale(y0, h, 0, 10, [0, 5, 10]), 'c-main', (i) => estOf(A[i], 'wb')); });

  { // Einbruch und sechs Beschwerden als Zeilen
    const rh = 20, y0 = y + 4, rows = ['Einbruch', ...Q_ITEMS.map((q) => q.label)];
    rows.forEach((name, j) => {
      const yy = y0 + j * rh, f = (d) => (j ? symptom(d, j - 1) : { v: d.crash }), box = (i, cls, more = '') => `<rect x="${px(X(i) - pw / 2)}" y="${yy + 1}" width="${px(pw)}" height="${rh - 2}" rx="${bw > 6 ? 3 : 0}" class="${cls}"${more}/>`;
      s += `<text x="0" y="${yy + 14}"${f(cur).v || (!j && ['wired', 'dip'].includes(cur.state)) ? ' class="on"' : ''}>${name}</text>`;
      gaps((d) => f(d).v, yy + 1, rh - 2);
      A.forEach((d, i) => {
        const { v, old } = f(d); if (v == null) return;
        s += box(i, 'ov-none');
        if (!j && d.state === 'wired') s += box(i, 'ov-wired');
        if (!j && d.state === 'dip') s += `<rect x="${px(X(i) - pw / 2)}" y="${yy + rh / 2}" width="${px(pw)}" height="${rh / 2 - 1}" class="ov-dip"/>`;
        const est = d.est?.has(j ? Q_ITEMS[j - 1].col : 'einbruch') && (v || (!j && ['wired', 'dip'].includes(d.state))) ? box(i, 'ov-est') : ''; // helle Streifen über der Farbe
        if (!v) { s += est; return; }
        if (!j) s += box(i, 'ov-crash');
        else if (old) s += `<circle cx="${px(X(i))}" cy="${yy + rh / 2}" r="${px(Math.min(pw / 2, [0, 2, 3.5, 5][v]))}" class="c-sym solid"/>`;
        else s += box(i, 'ov-sym', ` fill-opacity="${(v / 10).toFixed(2)}"`);
        s += est;
      });
    });
    const b = A.findIndex((d, i) => d.q && A.slice(0, i).some((x) => x.lv)); // Wechsel von Stufen auf 0–10
    if (b > 0) s += `<line x1="${px(X(b) - bw / 2)}" x2="${px(X(b) - bw / 2)}" y1="${y0 + rh}" y2="${y0 + rows.length * rh}" class="ov-switch"/>`;
    y = y0 + rows.length * rh + 10; rule();
  }

  const s3 = sum3(days, sel);
  lane(58, 'Belastung', fmt(cur.load), calc.scored ? (cur.part ? 'bisher' : 'von 100') : s3 !== null ? `3 Tage: ${s3}` : 'Punkte', (y0, h) => {
    gaps((d) => d.load, y0, h);
    const Y = scale(y0, h, 0, calc.scored ? 100 : Math.max(calc.heavy + 2, ...valuesOf(A, 'load')), [0, calc.heavy]), w = Math.min(24, Math.max(bw - 2, 1.6)), r = Math.min(4, w / 2);
    A.forEach((d, i) => { if (d.load) for (const c of [d.load >= calc.heavy ? 'ov-heavy' : 'ov-load', ...(estOf(d, 'load') ? ['ov-est'] : [])]) s += `<path d="M${px(X(i) - w / 2)} ${y0 + h}V${px(Y(d.load) + r)}q0 ${-r} ${r} ${-r}h${px(w - 2 * r)}q${r} 0 ${r} ${r}V${y0 + h}z" class="${c}"/>`; });
  });

  const bandRect = (b, lo, hi, Y) => { const cl = (x) => Math.max(lo, Math.min(hi, x)); if (b.lo != null && cl(b.hi) > cl(b.lo)) s += `<rect x="${L}" y="${px(Y(cl(b.hi)))}" width="${px(W - R - L)}" height="${px(Y(cl(b.lo)) - Y(cl(b.hi)))}" class="ov-band${b.prelim ? ' prelim' : ''}"/>`; };
  lane(92, 'HRV', null, '', (y0, h) => {
    const v = [...valuesOf(A, 'night'), ...valuesOf(A, 'rmssd')];
    if (v.length) {
      const { lo, hi, at } = ticks(v), Y = (x) => y0 + h - (x - lo) / (hi - lo) * h;
      if (valuesOf(A, 'night').length) bandRect(calc.night, lo, hi, Y);
      scale(y0, h, lo, hi, at); s += path(A.map((d) => d.night), X, Y, 'c-night'); dots('rmssd', Y);
    }
    [['night', 'nachts'], ['rmssd', 'morgens']].forEach(([k, name], j) => {
      const yy = y0 + 34 + j * 38;
      s += `<text class="val" x="0" y="${yy}">${fmt(cur[k])}<tspan class="unit"> ms</tspan></text>${j ? `<circle cx="5" cy="${yy + 11}" r="4.5" class="c-morn solid"/>` : `<rect x="0" y="${yy + 10}" width="11" height="3" class="c-night solid"/>`}<text x="16" y="${yy + 16}">${name}</text>`;
    });
  });
  if (!days.some((d) => d.sleep_hr != null)) lane(62, 'Puls morgens', fmt(cur.pulse), '/min', (y0, h) => { const v = valuesOf(A, 'pulse'); if (v.length) { const { lo, hi, at } = ticks(v); dots('pulse', scale(y0, h, lo, hi, at)); } });
  else lane(92, 'Puls', null, '', (y0, h) => { // nachts von der Uhr als Linie, morgens vom Gurt als Punkte
    const v = [...valuesOf(A, 'sleep_hr'), ...valuesOf(A, 'pulse')];
    if (v.length) { const { lo, hi, at } = ticks(v), Y = (x) => y0 + h - (x - lo) / (hi - lo) * h; if (valuesOf(A, 'sleep_hr').length) bandRect(calc.sleep_hr, lo, hi, Y); scale(y0, h, lo, hi, at); s += path(A.map((d) => d.sleep_hr), X, Y, 'c-night'); dots('pulse', Y); }
    [['sleep_hr', 'nachts'], ['pulse', 'morgens']].forEach(([k, name], j) => {
      const yy = y0 + 34 + j * 38;
      s += `<text class="val" x="0" y="${yy}">${fmt(cur[k])}<tspan class="unit"> /min</tspan></text>${j ? `<circle cx="5" cy="${yy + 11}" r="4.5" class="c-pulse solid"/>` : `<rect x="0" y="${yy + 10}" width="11" height="3" class="c-night solid"/>`}<text x="16" y="${yy + 16}">${name}</text>`;
    });
  });

  const bot = y - 3, sw = Math.max(bw, 6);
  const bg = A.map((d, i) => (d.crash === 1 ? `<rect x="${px(X(i) - bw / 2)}" y="${top}" width="${px(bw + 0.3)}" height="${bot - top}" class="ov-crashbg"/>` : '')).join('');
  return { height: bot + 2, inner: `<defs>${EST_PATTERN}<pattern id="ov-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="1.4" height="5" class="ov-hat"/></pattern></defs>${bg}${s}
    <rect x="${px(X(sel - F) - sw / 2)}" y="${top - 2}" width="${px(sw)}" height="${bot - top + 2}" rx="4" class="ov-sel"/>` };
}

/** Einzelheiten zum gewählten Tag */
export function dayHtml(days, sel, span) {
  const d = days[sel], N = days.length, no = '<span class="muted">nicht ausgefüllt</span>', item = (t, v) => `<div><dt>${t}</dt><dd>${v}</dd></div>`;
  const list = (o) => Object.entries(o).filter(([, v]) => v > 0).map(([k, v]) => `${esc(k)} (${LEVELS[v] || v})`).join(', ');
  const q = d.q ? Q_ITEMS.map((x, j) => (d.q[j] === null ? '' : `${x.label} ${d.q[j]}`)).filter(Boolean).join(', ') : '', syms = list(d.syms), acts = list(d.acts);
  const ev = d.events.map((e) => [Number(e.ev_duration_min) > 0 ? `${fmt(Number(e.ev_duration_min))} min` : '', evTypes(e).map((t) => EV_TYPES[t]).join(' und '), EV_STRENGTH[e.ev_strength] || ''].filter(Boolean).join(', ')).map(esc);
  return `<div class="day-nav"><button type="button" id="ov-prev" aria-label="Tag davor"${sel <= N - span ? ' disabled' : ''}>‹</button>
      <div class="day-title"><b>${dLong(d.date, 'short')}</b><span class="small muted">${relDay(N - 1 - sel)}${d.crash === 1 ? ', <strong class="ov-cr">Einbruch</strong>' : d.crash === null ? ', Einbruch unbekannt' : d.state === 'none' ? '' : `, ${STATE[d.state]}`}${d.infection ? ', Infekt oder Fieber' : ''}${d.est?.size ? ', nachgetragen (geschätzt)' : ''}</span></div>
      <button type="button" id="ov-next" aria-label="Tag danach"${sel >= N - 1 ? ' disabled' : ''}>›</button></div>
    <dl class="ov-dl">${item(q ? 'Beschwerden (0 bis 10)' : 'Beschwerden', [q, syms].filter(Boolean).join('<br>') || no)}
      ${item('Aktivitäten', [acts, ...ev.map((e) => `Fordernde Belastung: ${e}`), d.steps !== null ? `${d.steps.toLocaleString('de-DE')} Schritte` : ''].filter(Boolean).join('<br>') || no)}
      ${item('HRV und Puls', `Nachts ${[d.night !== null ? fmt(d.night) + ' ms' : '', d.sleep_hr != null ? `Puls ${fmt(d.sleep_hr)}` : ''].filter(Boolean).join(', ') || 'kein Wert'}<br>Morgens ${d.rmssd !== null ? `${fmt(d.rmssd)} ms, Puls ${fmt(d.pulse)}${d.lage ? ` (${esc(d.lage)})` : ''}` : 'keine Messung'}`)}
      ${d.note ? item('Notiz', esc(d.note)) : ''}</dl>
    <div class="btns"><button type="button" class="secondary small-btn" data-id="day-${d.date}" data-kind="day" data-date="${d.date}">Im Tagebuch öffnen</button></div>`;
}

// ------------------------------------------------------------------ Rund um Einbrüche
/** Beide Pulswerte der Uhr: Sie können bei einem Einbruch in verschiedene Richtungen gehen */
const WATCH_PULSE = [['sleep_hr', 'Nachtpuls'], ['rhr', 'Ruhepuls']];
function episodeTables(days, ep) {
  const rows = [['wb', 'Befinden'], ['load', 'Belastung'], ['night', 'HRV nachts'], ['rmssd', 'HRV morg.'], ['pulse', 'Puls morg.'], ...WATCH_PULSE.filter(([k]) => days.some((d) => d[k] != null))];
  return [...ep].reverse().map((i) => `<h3>Einbruch ab ${dShort(days[i].date)}</h3><table class="ov-ep"><tr><th scope="col">Tag</th>${OFFS.map((o) => `<th scope="col">${offLabel(o)}</th>`).join('')}</tr>
    ${rows.map(([k, name]) => `<tr><th scope="row">${name}</th>${OFFS.map((o) => { const d = days[i + o]; return !d ? '<td class="off"></td>' : d[k] == null ? '<td class="u" aria-label="unbekannt"></td>' : `<td${d.crash === 1 ? ' class="x"' : d.state === 'wired' ? ' class="w"' : ''}>${fmt(d[k])}</td>`; }).join('')}</tr>`).join('')}</table>`).join('');
}
function episodeCurves(days, ep, width) {
  const W = width >= 560 ? Math.floor((width - 40) / 3) : width, H = 168, T = 24, B = 24, X = (j) => 12 + j / 9 * (W - 28);
  return `<div class="ov-after">${[['wb', 'Befinden', '', 'c-main', 1], ['load', 'Belastung', '', 'c-sym', 1], ['night', 'HRV nachts', ' ms', 'c-night', 0],
    ...WATCH_PULSE.filter(([k]) => days.some((d) => d[k] != null)).map(([k, name]) => [k, name, '/min', k === 'rhr' ? 'c-pulse' : 'c-night', 0])].map(([k, name, unit, cls, nk]) => {
    const each = ep.map((i) => OFFS.map((o) => days[i + o]?.[k] ?? null)), all = each.flat().filter((v) => v !== null), c = episodeCurve(days, ep, k, OFFS);
    if (!c.some((v) => v !== null)) return `<div><h3>${name}</h3><p class="small muted">Zu wenige Werte: je Tag sind ${EP_MIN} nötig.</p></div>`;
    const lo = k === 'load' ? 0 : Math.min(...all), hi = Math.max(...all), Y = (v) => T + (hi > lo ? (hi - v) / (hi - lo) : 0.5) * (H - T - B);
    const at0 = c[4] !== null ? 4 : c.findIndex((v) => v !== null); // beschriftet ist der erste Einbruchstag, nicht der auffälligste Wert
    return `<div><h3>${name}</h3><svg viewBox="0 0 ${W} ${H}" class="ov-svg ovs" role="img" aria-label="${name}, Mittel je Tag: ${OFFS.map((o, j) => (c[j] === null ? '' : `Tag ${offLabel(o)}: ${fmt(c[j], nk)}`)).filter(Boolean).join(', ')}">
      <rect x="${px(X(4) - 9)}" y="${T - 4}" width="18" height="${H - T - B + 8}" rx="4" class="ov-crashbg"/>${each.map((v) => path(v, X, Y, 'c-each')).join('')}${path(c, X, Y, cls + ' thick')}
      <circle cx="${px(X(at0))}" cy="${px(Y(c[at0]))}" r="5" class="${cls} solid ring"/><text x="${px(X(at0))}" y="${px(Y(c[at0]) > H / 2 ? Y(c[at0]) - 11 : Y(c[at0]) + 20)}" text-anchor="middle" class="name halo">${fmt(c[at0], nk)}${unit}</text>
      ${OFFS.map((o, j) => (o % 2 ? '' : `<text x="${px(X(j))}" y="${H - 4}" text-anchor="middle">${offLabel(o)}</text>`)).join('')}</svg></div>`;
  }).join('')}</div>`;
}
function afterHtml(days, calc, width) {
  const { ep } = calc, n = ep.length, many = n >= EP_MIN;
  if (!n) return '';
  return `<div class="card" id="ov-after"><h2>${many ? `Verlauf rund um ${n} Einbrüche` : n === 1 ? 'Die Tage rund um den Einbruch' : 'Die Tage rund um jeden Einbruch'}</h2>
    <p class="small muted">${many ? '0 ist der erste Tag des Einbruchs. Kräftige Linie: Mittel. Dünne Linien: jeder einzelne Einbruch. Ein Muster ist keine Ursache.' : `Bisher ${n === 1 ? '1 Einbruch' : `${n} Einbrüche`}, zu wenig für ein Muster. 0 ist der erste Tag, rot sind Tage mit Einbruch, schraffiert heißt unbekannt.`}</p>
    ${many ? episodeCurves(days, ep, width) : episodeTables(days, ep)}</div>`;
}
/** Werte je Art von Tag, Baseline und Korridor aus normalen Tagen, der Schnitt der letzten 7 Tage dagegen; leer ohne Werte */
export function statesHtml(days) {
  const all = STATE_KEYS.map(([k, name, unit, nk]) => ({ k, name, unit, nk, r: compareStates(days, k) })).filter(({ k }) => days.some((d) => d[k] != null));
  if (!all.length) return '';
  const cols = [['calm', 'Normal'], ['crash', 'Einbruch'], ['dip', 'Dip'], ['wired', 'W&amp;T']].filter(([c], i) => i < 2 || all.some(({ r }) => r[c].n));
  const n1 = (v, nk) => fmt(v, nk), th = ({ name, unit }) => `<th scope="row">${name}${unit ? `<small>${unit}</small>` : ''}</th>`;
  // Schnitt der letzten 7 Tage gegen den engeren Bereich (weekBand). Liegt er gerundet auf der Grenze, obwohl er darüber hinausgeht, steht die Grenze eins weiter innen
  const pos = ({ r: { week, base }, nk }) => {
    const b = week.v === null ? null : weekBand(base); if (!b) return '';
    const q = (v) => Number(v.toFixed(nk)), u = 10 ** -nk, v = q(week.v), side = week.v < b.lo ? -1 : week.v > b.hi ? 1 : 0, lo = side < 0 && q(b.lo) === v ? v + u : q(b.lo), hi = Math.max(lo, side > 0 && q(b.hi) === v ? v - u : q(b.hi));
    return `<small>${side < 0 ? 'niedriger als sonst' : side ? 'höher als sonst' : 'wie sonst'}</small><small>üblich ${n1(lo, nk)}${n1(lo, nk) === n1(hi, nk) ? '' : ` bis ${n1(hi, nk)}`}</small>`;
  };
  const main = all[0], { calm, crash } = main.r, hrv = main.k === 'night' && calm.v !== null && crash.v !== null, c = hrv ? Math.round(crash.v) - Math.round(calm.v) : 0;
  const pulses = WATCH_PULSE.map(([k, l]) => ({ l, r: all.find((x) => x.k === k)?.r })).filter(({ r }) => r && r.calm.v !== null && r.crash.v !== null)
    .map(({ l, r }) => { const x = Math.round(r.crash.v - r.calm.v); return `${l} ${x ? `${Math.abs(x)}/min ${x < 0 ? 'unter' : 'über'} dem Wert` : 'gleichauf mit dem Wert'}`; });
  const ep = Math.max(...all.map(({ r }) => r.crash.ep)), unknown = Math.max(...all.map(({ r }) => r.unknown)), est = Math.max(...all.map(({ r }) => r.est));
  return `<div class="card" id="ov-states"><h2>Normale Tage und Einbrüche</h2>
    <h3>Baseline</h3><p class="small muted">Nur normale Tage der letzten ${BASE_SPAN} Tage, ohne Dips, Einbrüche, Infekte und „tired &amp; wired“.${all.some(({ r }) => r.base.prelim) ? ` „Vorläufig“: aus weniger als ${BAND_MIN} Tagen geschätzt, deshalb etwas breiter gerechnet.` : ''}</p>
    <table class="ov-st" id="ov-base"><tr><th></th><th scope="col">Baseline</th><th scope="col">ein Tag üblich</th><th scope="col">letzte 7 Tage</th></tr>
    ${all.map((x) => { const { base, week } = x.r; return `<tr>${th(x)}<td>${base.v === null ? `–<small>${base.n} von ${BASE_MIN} Tagen</small>` : `<b>${n1(base.v, x.nk)}</b><small>${base.n} Tage</small>`}</td><td>${base.lo == null ? '–' : `${n1(base.lo, x.nk)} bis ${n1(base.hi, x.nk)}${base.prelim ? '<small>vorläufig</small>' : ''}`}</td><td>${n1(week.v, x.nk)}${pos(x)}</td></tr>`; }).join('')}</table>
    <h3>Mittel je Art von Tag</h3><p class="small muted">Letzte 12 Monate, ab ${STATE_MIN} Tagen. Klein: Zahl der Tage.${cols.some(([k]) => k === 'wired') ? ' W&amp;T: tired &amp; wired.' : ''}</p>
    <table class="ov-st" id="ov-means"><tr><th></th>${cols.map(([, l]) => `<th scope="col">${l}</th>`).join('')}</tr>
    ${all.map((x) => `<tr>${th(x)}${cols.map(([k]) => `<td>${k === 'calm' ? `<b>${n1(x.r[k].v, x.nk)}</b>` : n1(x.r[k].v, x.nk)}<small>${x.r[k].n}</small></td>`).join('')}</tr>`).join('')}</table>
    ${hrv ? `<p class="small">An Einbruchstagen lag die Nacht-HRV im Mittel ${c ? `${Math.abs(c)} ms ${c < 0 ? 'unter' : 'über'} dem Wert` : 'gleichauf mit dem Wert'} an normalen Tagen.</p>` : ''}
    ${pulses.length ? `<p class="small">Puls der Uhr an Einbruchstagen: ${pulses.join(', ')} an normalen Tagen.</p>` : ''}
    ${ep && ep < EP_MIN ? `<p class="small">Die Werte bei Einbruch stammen erst aus ${ep === 1 ? 'einem Einbruch' : `${ep} Einbrüchen`}, das ist noch kein verlässliches Muster.</p>` : ''}
    ${est ? `<p class="small muted">Bei ${est} ${est === 1 ? 'Tag' : 'Tagen'} ist die Art des Tages nachgetragen und geschätzt, sie ${est === 1 ? 'zählt' : 'zählen'} mit.</p>` : ''}
    ${unknown ? `<p class="small muted">${unknown} ${unknown === 1 ? 'Tag' : 'Tage'} ohne Angabe zu Dip oder Einbruch ${unknown === 1 ? 'zählt' : 'zählen'} nicht mit.</p>` : ''}</div>`;
}
function needHtml(calc) {
  const { rmssd, night, ep } = calc;
  const all = [[night.n ? 'Endgültiger Bereich der HRV nachts' : '', night.n, BAND_MIN, 'normalen Nächten'], ['Endgültiger Bereich für HRV und Puls am Morgen', rmssd.n, BAND_MIN, 'normalen Tagen'],
    ['Gemeinsamer Verlauf rund um Einbrüche', ep.length, EP_MIN, 'Einbrüchen']].filter(([t, a, b]) => t && a < b);
  return all.length ? `<div class="card" id="ov-need"><h2>Was noch mehr Daten braucht</h2><p class="small muted">Bis dahin zeigt die Seite nur deine Werte und behauptet nichts darüber hinaus.</p>
    ${all.map(([t, a, b, w]) => `<div class="ov-need"><span>${t}</span><span class="muted">${a} von ${b} ${w}</span><progress max="${b}" value="${a}" aria-label="${t}"></progress></div>`).join('')}</div>` : '';
}
function tableHtml(days) {
  const FIRST = 60, rows = [...days].reverse(), sym = (d) => (d.q ? Q_ITEMS.map((q, j) => (d.q[j] === null ? '' : `${q.label} ${d.q[j]}`)) : d.lv ? Q_ITEMS.map((q, j) => (d.lv[j] ? `${q.label} (${LEVELS[d.lv[j]]})` : '')) : ['–']).filter(Boolean).join(', ');
  return `<details class="fold"><summary>Alle Tage als Tabelle</summary><div class="scroll"><table class="sticky1"><thead><tr><th>Datum</th><th>Einbruch</th><th>Befinden</th><th>Belastung</th><th>HRV nachts</th><th>HRV morgens</th><th>Puls morgens</th><th>Schritte</th><th>Beschwerden</th></tr></thead><tbody>
    ${rows.map((d, i) => `<tr${i >= FIRST ? ' data-more hidden' : ''} data-id="day-${d.date}" data-kind="day" data-date="${d.date}"><th scope="row">${dShort(d.date)}${d.est?.size ? ' <span class="muted small">geschätzt</span>' : ''}</th><td>${d.crash === 1 ? 'ja' : STATE[d.state] || '–'}</td>${['wb', 'load', 'night', 'rmssd', 'pulse'].map((k) => `<td>${fmt(d[k])}</td>`).join('')}<td>${d.steps !== null ? d.steps.toLocaleString('de-DE') : '–'}</td><td>${sym(d)}</td></tr>`).join('')}
    </tbody></table></div>${rows.length > FIRST ? `<button type="button" class="secondary small-btn" data-act="more-rows">Alle ${rows.length} Tage zeigen</button>` : ''}</details>`;
}
const howHtml = (calc) => `<details class="fold"><summary>So wird gerechnet</summary>
  <p class="small"><b>Einbruch:</b> in der Abendabfrage oder auf der Startseite „Einbruch“ gewählt, bei älteren Einträgen auch Crash/PEM in den Symptomen. Liegen zwischen zwei Einbruchstagen nur bis zu 3 unbekannte Tage oder Tage mit „tired &amp; wired“, zählt es als ein Einbruch.</p>
  <p class="small"><b>Dip und tired &amp; wired:</b> Ein Dip ist eine kurze Erschöpfung nach zu viel und zählt nicht als Einbruch. Tired &amp; wired sind Tage nach einem Einbruch, an denen der Körper noch erschöpft, der Kopf aber schon aktiviert ist; der Einbruch endet erst mit „Ende“.</p>
  <p class="small"><b>Belastung:</b> ${calc.scored ? `dieselbe Zahl wie „Gesamtbelastung“ auf der Startseite: der Puls der Uhr plus Kopfarbeit und Gefühle aus deinen Einträgen, 50 ist ein üblicher Tag. Körperliches zählt nur über den Puls. Für Kopf und Gefühle gilt an jedem Tag mindestens dein üblicher Wert, damit Tage ohne Einträge nicht leichter wirken. Tage ohne Puls oder mit großen Lücken sind unbekannt. Dunkle Balken ab ${calc.heavy}.` : `Summe der Stufen aller Aktivitäten eines Tages (leicht 1, mittel 2, schwer 3), ohne „Hinlegen/Pause“. Wer mehr einträgt, bekommt mehr Punkte. Dunkle Balken ab ${calc.heavy} Punkten; die Grenze änderst du unter „Mehr → Einstellungen“.`}</p>
  <p class="small"><b>Üblicher Bereich:</b> Mittel ± 1 Standardabweichung, ab ${BAND_MIN} Tagen und ohne heute; ab ${BASE_MIN} Tagen vorläufig und je nach Zahl der Tage 8 bis 16 % breiter, weil sich die Streuung dann nur grob schätzen lässt. Nachts und morgens gilt dasselbe: letzte 90 Tage, nur normale Tage, also ohne Dip, Einbruch, „tired &amp; wired“, Infekt und die 3 Tage nach einem Einbruch oder Infekt; Tage ohne Angabe zählen nicht. Die Ergebniskarte nach einer Messung lässt dieselben Tage aus, rechnet aber mit den letzten 60 Tagen und zählt Tage ohne Angabe mit. Ihre Zahlen können deshalb abweichen.</p>
  <p class="small"><b>Normale Tage und Einbrüche:</b> Eine Nacht gehört zu dem Tag, an dem sie endet; am ersten Einbruchstag ist das also die Nacht davor. Baseline ab ${BASE_MIN} normalen Tagen, Korridor ab ${BASE_MIN} vorläufig, ab ${BAND_MIN} regulär, ohne heute. Der Schnitt der letzten 7 Tage schwankt viel weniger als ein einzelner Tag, deshalb gilt für ihn nur die halbe Breite. HRV wird auf dem Logarithmus gerechnet. Schritte und Schlafdauer fehlen, weil sie davon abhängen, wie sehr du dich schonst.</p>
  <p class="small"><b>Morgens:</b> je Tag die erste Morgenmessung oder Ruhemessung am Morgen, nur in der Lage, in der du am häufigsten misst; ohne unsichere Messungen und ohne Messungen nach Essen oder Koffein.</p>
  <p class="small"><b>Unbekannt:</b> Ein Tag ohne Eintrag zählt nie als beschwerdefrei und nie als 0.</p></details>`;

export function overviewHtml(days, calc, { width = 360, span = 14, sel = days.length - 1, extra = '' } = {}) {
  if (!days.length) return '<div class="card"><p class="muted">Noch nichts für den Überblick. Er füllt sich mit Tagebuch, Abendabfrage, Uhrwerten und Morgenmessungen. Deine Messungen findest du in den anderen Reitern.</p></div>';
  const { h, p } = headline(days, calc), sp = spanFor(days, span), svg = timelineSvg(days, calc, { width, span: sp.n, sel }), spans = spansFor(days.length);
  return `<div class="card"><h2 class="ov-h" id="ov-finding">${h}</h2>${p ? `<p>${p}</p>` : ''}${tilesHtml(days, calc)}
      <p class="small muted">Ein einzelner Tag sagt wenig: Auch ohne echte Veränderung liegt etwa jeder dritte Wert außerhalb des üblichen Bereichs.</p></div>
    <div class="card"><div class="ov-head"><h2>Alles auf einer Zeitachse</h2>${spans.length > 1 ? `<div class="seg" role="radiogroup" aria-label="Zeitraum der Grafik">${spans.map(([d, l]) => `<button type="button" role="radio" data-ovspan="${d}" aria-checked="${d === sp.key}">${l}</button>`).join('')}</div>` : ''}</div>
      <div class="ov-key"><span><i class="crash"></i>Einbruch</span>${stateKey(days)}<span><i class="hatch"></i>unbekannt</span>${anyEst(days) ? '<span><i class="est"></i>nachgetragen, geschätzt</span>' : ''}<span><i class="grad"></i>Beschwerden 0 bis 10</span>${days.some((d) => d.lv) ? '<span><i class="old"></i>frühere Stufen leicht bis schwer</span>' : ''}<span><i class="heavy"></i>Belastung ${heavyText(calc)}</span><span><i class="night"></i>Garmin, nachts</span><span><i class="morn"></i>Brustgurt, morgens</span>${calc.night.lo != null ? `<span><i class="band${calc.night.prelim ? ' prelim' : ''}"></i>${calc.night.prelim ? 'vorläufiger' : 'üblicher'} Bereich nachts</span>` : ''}</div>
      <svg id="ov-big" class="ov-svg ovs" tabindex="0" role="img" aria-label="Befinden, Beschwerden, Belastung, HRV und Morgenpuls je Tag. Mit den Pfeiltasten den Tag wechseln." viewBox="0 0 ${width} ${svg.height}">${svg.inner}</svg>
      <div id="ov-day" aria-live="polite">${dayHtml(days, sel, sp.n)}</div></div>
    ${statesHtml(days)}${afterHtml(days, calc, width)}${extra}${needHtml(calc)}<div class="card">${tableHtml(days)}${howHtml(calc)}</div>`;
}

// ------------------------------------------------------------------ Startseite: zwei Graphen, einer davon sichtbar
const HOME_DAYS = 28, HOME_H = 150, HOME_R = 48; // Tage, Höhe, Platz für die Skala
export const HOME_TABS = [['befinden', 'Befinden'], ['hrv', 'HRV']];
/** Je Graph zwei Reihen: Schlüssel, Linienklasse, Farbfeld der Legende, Name, Einheit.
 * join: Linie auch über Tage ohne Messung, mit Punkt je Messung; zwischen verschiedenen Atemmustern keine Linie */
const HOME = {
  befinden: { aria: 'Gesamtbefinden und Belastung', series: [['well', 'c-main thick', 'wb', 'Befinden', () => 'von 10'], ['load', 'c-load', 'load', 'Belastung', (v, d) => (d.scored ? (d.part ? 'von 100, bisher' : 'von 100') : v === 1 ? 'Punkt' : 'Punkte')]] },
  hrv: { join: true, aria: 'HRV (RMSSD) am Morgen und bei der Atemübung', series: [['rmssd', 'c-morn', 'morn', 'Morgens', () => 'ms'], ['breath', 'c-morn dash', 'breath', 'Atemübung', () => 'ms']] },
};
const NO_DAY = { wb: null, q: null, crash: null, state: null, load: null, rmssd: null };
/** Gezeigte Tage eines Graphen: { kind, A }. A: höchstens 4 Wochen ab dem ersten Wert darin; leer, solange es keine zwei Tage mit Werten gibt */
export function homeTrend(kind, days, rows, today) {
  const by = new Map(days.map((d) => [d.date, d])), breath = breathDays(rows), has = homeHas(kind);
  const a = Array.from({ length: HOME_DAYS }, (_, i) => {
    const date = addDays(today, i + 1 - HOME_DAYS), d = by.get(date) || { ...NO_DAY, date }, b = breath.get(date);
    return { ...d, well: wellbeing(d), breath: b?.rmssd ?? null, pattern: b?.pattern ?? null };
  });
  return { kind, A: a.filter(has).length < 2 ? [] : a.slice(a.findIndex(has)) };
}
const homeHas = (kind) => (d) => HOME[kind].series.some(([k]) => d[k] !== null);
export const homeTrendDay = ({ kind, A }) => A.findLastIndex(homeHas(kind));
export const homeTrendGeom = (width, n) => ({ bw: (width - HOME_R) / n });
/** Skala für RMSSD in ms: logarithmisch wie im übrigen Verlauf, damit Morgen- und Atemwerte trotz verschiedener Höhe lesbar sind */
const MS_STEPS = [1, 2, 3, 5, 7, 10, 15, 20, 30, 40, 60, 80, 120, 160, 240, 320, 480];
export function msScale(v) {
  const lo = MS_STEPS.findLastIndex((x) => x < Math.min(...v)), hi = MS_STEPS.findIndex((x) => x > Math.max(...v)), i = Math.max(0, lo), j = hi < 0 ? MS_STEPS.length - 1 : hi;
  const at = MS_STEPS.slice(i, j + 1), every = Math.ceil((at.length - 1) / 4);
  return { lo: at[0], hi: at.at(-1), at: at.filter((_, k) => k % every === 0) };
}
/** Inhalt der Grafik */
export function homeTrendSvg({ kind, A }, { width: W, sel }) {
  const { join, series } = HOME[kind], { bw } = homeTrendGeom(W, A.length), X = (i) => (i + 0.5) * bw, top = 8, bot = HOME_H - 24, R = W - HOME_R;
  let Ys, scale;
  const line = (y) => `<line x1="0" x2="${R}" y1="${px(y)}" y2="${px(y)}" class="ov-grid"/>`, label = (y, t) => `<text x="${R + 6}" y="${px(y)}">${t}</text>`;
  if (kind === 'hrv') {
    const { lo, hi, at } = msScale([...valuesOf(A, 'rmssd'), ...valuesOf(A, 'breath')]), Y = (v) => bot - Math.log(v / lo) / Math.log(hi / lo) * (bot - top);
    Ys = [Y, Y]; scale = at.map((v) => line(Y(v)) + label(Y(v) + 4, v)).join('');
  } else { // Befinden 0 bis 10; Belastung 0 bis 100, als Punkte 0 bis 10 oder bis zum höchsten Tag
    const max = isScored(A.filter((d) => d.scored)) ? 100 : Math.max(10, ...valuesOf(A, 'load')), y = (m) => (v) => bot - v / m * (bot - top);
    Ys = [y(10), y(max)]; scale = [0, 5, 10].map((v) => line(Ys[0](v))).join('') + label(top + 6, 'hoch') + label(bot + 3, 'niedrig');
  }
  const crash = A.map((d, i) => (d.crash === 1 ? `<rect x="${px(i * bw)}" y="${top}" width="${px(bw + 0.3)}" height="${bot - top}" class="ov-crashbg"/><rect x="${px(i * bw)}" y="${bot}" width="${px(bw + 0.3)}" height="5" class="ov-crash"/>` : d.state === 'wired' || d.state === 'dip' ? `<rect x="${px(i * bw)}" y="${bot + (d.state === 'dip' ? 2 : 0)}" width="${px(bw + 0.3)}" height="${d.state === 'dip' ? 3 : 5}" class="ov-${d.state}"/>` : '')).join('');
  const step = [1, 2, 7, 14].find((x) => x * bw >= 44) || 14;
  let dates = ''; for (let i = A.length - 1; i >= 0; i -= step) if (X(i) >= 16) dates += `<text x="${px(X(i))}" y="${HOME_H - 4}" text-anchor="middle">${dShort(A[i].date)}</text>`;
  const curve = ([k, cls], j) => {
    if (!join) return path(A.map((d) => d[k]), X, Ys[j], cls, (i) => estOf(A[i], k));
    const p = A.map((d, i) => (d[k] === null ? null : [px(X(i)), px(Ys[j](d[k])), k === 'breath' ? d.pattern : ''])).filter(Boolean);
    return `<path d="${p.map(([x, y, m], i) => `${i && p[i - 1][2] === m ? 'L' : 'M'}${x} ${y}`).join('')}" class="${cls} line"/>${p.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3" class="${cls} pt"/>`).join('')}`;
  };
  const dot = ([k, cls], j) => (A[sel][k] === null ? '' : `<circle cx="${px(X(sel))}" cy="${px(Ys[j](A[sel][k]))}" r="5" class="${cls} solid ring"/>`);
  const back = [1, 0]; // die erste Reihe liegt oben
  return `${crash}${scale}${dates}<line x1="${px(X(sel))}" x2="${px(X(sel))}" y1="${top}" y2="${bot}" class="ht-sel"/>${back.map((j) => curve(series[j], j)).join('')}${back.map((j) => dot(series[j], j)).join('')}`;
}
/** Legende mit den Werten des gewählten Tages */
export function homeTrendKey({ kind, A }, sel) {
  const d = A[sel], val = (v) => (v === null ? '–' : fmt(v, kind === 'hrv' || Number.isInteger(v) ? 0 : 1));
  return `<b class="ht-day">${dLong(d.date, 'short')}</b>${HOME[kind].series.map(([k, , sw, name, unit]) => `<div class="ht-v"><span><i class="${sw}"></i>${name}</span><b>${val(d[k])}</b>${d[k] === null ? '' : `<small>${unit(d[k], d)}${estOf(d, k) ? ', geschätzt' : ''}</small>`}</div>`).join('')}
    <div class="ht-v">${d.state === 'dip' || d.state === 'wired' ? `<span><i class="${d.state}"></i>${STATE[d.state]}</span><b>ja</b>` : `<span><i class="crash"></i>Einbruch</span><b>${d.crash === 1 ? 'ja' : d.crash === 0 ? 'nein' : '–'}</b>`}</div>`;
}
export function homeTrendHtml(t, { width, sel }) {
  const other = HOME_TABS.find(([k]) => k !== t.kind)[1], name = HOME_TABS.find(([k]) => k === t.kind)[1];
  const body = !t.A.length ? `<p class="muted">${name}: noch zu wenige Werte.</p>` : `<div id="ht-key" class="ht-key" aria-live="polite">${homeTrendKey(t, sel)}</div>
    <svg id="ht-svg" class="ov-svg ovs" tabindex="0" role="img" aria-label="${HOME[t.kind].aria} je Tag, Einbrüche markiert. Mit den Pfeiltasten den Tag wechseln." viewBox="0 0 ${width} ${HOME_H}">${homeTrendSvg(t, { width, sel })}</svg>`;
  // Gewechselt wird durch Wischen; der Knopf ist nur für Tastatur und Screenreader da und sonst unsichtbar
  return `<div id="ht-box">${body}</div><button type="button" id="ht-flip" class="secondary small-btn">${other} zeigen</button>`;
}
