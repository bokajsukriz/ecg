// Woche für Woche: Mittel der Abendabfrage, Vergleich mit der Vorwoche, Trend über 6 Wochen, Wochenfragebogen und
// Belastungsereignisse. Reine Rechnung. Leitgedanke: jede Woche zeigen, aber Zufall nicht als Besserung ausgeben.
import { Q_ITEMS, W_ITEMS, NA, addDays, mondayOf, dayOf, evTypes, weekLabel } from './survey.js';
import { firstPerDay, refUsable, rowMode } from './history.js';
import { fmt } from './analysis/format.js';

/** Ab so vielen ausgefüllten Tagen zählt eine Woche */
export const MIN_DAYS = 5;
/** Unterschied, der anfangs als größer als Zufall gilt (Punkte auf 0–10) */
export const START_LIMIT = 2;
/** Ab so vielen gültigen früheren Wochen gilt die eigene Schwankung statt START_LIMIT; nie unter MIN_LIMIT */
export const OWN_SD_WEEKS = 4, MIN_LIMIT = 1;
/** Aufschlag, weil Nachbartage einander ähneln (geschätzt, entspricht einer Korrelation von etwa 0,3–0,4) */
export const NEIGHBOUR = 1.4;
export const TREND_WEEKS = 6, TREND_MIN_WEEKS = 5, TREND_MIN_CHANGE = 1;
/** Schritte gelten erst ab diesem Unterschied der Wochenmittel als verändert */
export const LOAD_REL = 0.3;
/** Diese beiden entscheiden über das Urteil, der Rest ist Zusatzinformation */
export const MAIN = ['erschoepfung', 'denkprobleme'];
const LABEL = Object.fromEntries(Q_ITEMS.map((q) => [q.col, q.label]));
// zweiseitiges 95-%-Quantil der t-Verteilung nach Freiheitsgraden
const T95 = { 3: 3.182, 4: 2.776 };

const stat = (v) => {
  if (!v.length) return { n: 0, mean: null, varSum: 0 };
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  return { n: v.length, mean, varSum: v.reduce((a, b) => a + (b - mean) ** 2, 0) };
};

/** Kennzahlen einer Woche ab Montag; je Wert { n, mean }. RMSSD als geometrisches Mittel */
export function weekStats(rows, monday) {
  const end = addDays(monday, 6), inWeek = rows.filter((r) => r.datum >= monday && r.datum <= end);
  const days = inWeek.filter((r) => r.kind === 'day'), col = (k) => days.map((d) => d[k]).filter(Number.isFinite);
  const morning = firstPerDay(inWeek.filter((r) => rowMode(r) === 'morgen' && refUsable(r)));
  const ln = stat(morning.map((r) => r.ln_rmssd).filter(Number.isFinite));
  const load = { weniger: 0, ueblich: 0, mehr: 0 };
  for (const d of days) if (d.belastung_gefuehl in load) load[d.belastung_gefuehl]++;
  return {
    monday, end, q: Object.fromEntries(Q_ITEMS.map((q) => [q.col, stat(col(q.col))])),
    crash: col('einbruch').filter((v) => v > 0).length, dip: col('dip').filter((v) => v > 0).length, wired: col('tired_wired').filter((v) => v > 0).length,
    asked: col('dip').length, // Tage, an denen schon nach Dip und „tired & wired“ gefragt wurde
    est: days.filter((d) => d.est?.size).length, // Tage mit nachgetragenen, geschätzten Angaben
    infect: col('infekt').filter((v) => v > 0).length,
    short: col('schlechter_tag').filter((v) => v > 0).length, load,
    steps: stat(col('schritte')), pulse: stat(morning.map((r) => r.puls).filter(Number.isFinite)),
    rmssd: { n: ln.n, mean: ln.n ? Math.exp(ln.mean) : null },
  };
}

/** Letzte abgeschlossene Woche: eine Woche endet am Sonntag, sobald die Abendabfrage dieses Sonntags ausgefüllt ist */
export function lastWeek(rows, today) {
  const mon = mondayOf(today);
  const done = today === addDays(mon, 6) && rows.some((r) => r.kind === 'day' && r.datum === today && Number.isFinite(r.erschoepfung));
  return done ? mon : addDays(mon, -7);
}
/** Wochen von der ersten mit Tagebuch bis zur laufenden, höchstens `max`, älteste zuerst */
export function weekSeries(rows, today, max = 60) {
  const first = rows.filter((r) => r.kind === 'day').map((r) => r.datum).sort()[0];
  if (!first) return [];
  const last = mondayOf(today), out = [];
  for (let m = mondayOf(first); m <= last; m = addDays(m, 7)) out.push(m);
  return out.slice(-max).map((m) => weekStats(rows, m));
}

/** Grenze für „mehr als Zufall“ zwischen zwei Wochen. before: Wochen vor der verglichenen, für die eigene Tagesschwankung */
export function limitFor(key, n1, n2, before) {
  const ok = before.map((w) => w.q[key]).filter((s) => s.n >= MIN_DAYS);
  if (ok.length < OWN_SD_WEEKS) return { limit: START_LIMIT, own: false };
  const sd = Math.sqrt(ok.reduce((a, s) => a + s.varSum, 0) / ok.reduce((a, s) => a + s.n - 1, 0));
  return { limit: Math.max(MIN_LIMIT, 2 * sd * Math.sqrt(1 / n1 + 1 / n2) * NEIGHBOUR), own: true };
}

const loadChange = (a, b) => {
  if (!(a.n >= MIN_DAYS && b.n >= MIN_DAYS && a.mean > 0)) return null;
  const rel = b.mean / a.mean - 1;
  return rel <= -LOAD_REL ? 'weniger' : rel >= LOAD_REL ? 'mehr' : 'gleich';
};
/** Zwei Hauptwerte zusammenfassen: gegenläufig = gemischt */
const combine = (st) => (st.includes('besser') && st.includes('schlechter') ? 'gemischt' : st.includes('schlechter') ? 'schlechter' : st.includes('besser') ? 'besser' : 'gleich');

export const WEEK_TEXT = {
  wenig: 'Zu wenige Einträge für einen Vergleich. Das ist kein schlechtes Zeichen.',
  gemischt: 'Uneinheitlich: Ein Wert ist besser, der andere schlechter als in der Vorwoche.',
  gleich: (own) => `Kein Unterschied, der größer ist als ${own ? 'deine übliche Schwankung' : 'die übliche Schwankung'}.`,
  besser: {
    gleich: 'Weniger Beschwerden als in der Vorwoche, bei ähnlich vielen Schritten. Eine Woche allein ist noch kein Trend.',
    mehr: 'Weniger Beschwerden als in der Vorwoche, bei mehr Schritten. Eine Woche allein ist noch kein Trend.',
    weniger: 'Weniger Beschwerden, aber auch weniger gemacht. Ob du mehr verträgst, zeigt das nicht.',
    null: 'Weniger Beschwerden als in der Vorwoche. Ob die Belastung ähnlich war, ist nicht bekannt. Eine Woche allein ist noch kein Trend.',
  },
  schlechter: {
    mehr: 'Mehr geschafft, aber mehr Beschwerden als in der Vorwoche. Eine Woche allein ist noch kein Trend.',
    sonst: 'Mehr Beschwerden als in der Vorwoche. Eine Woche allein ist noch kein Trend.',
  },
  infekt: 'In einer der beiden Wochen ist ein Infekt oder Fieber eingetragen. Der Vergleich sagt dann wenig über den Verlauf.',
  kurz: 'An mehr Tagen als in der Vorwoche wurde nur die Erschöpfung eingetragen. „Denkprobleme“ zählt deshalb nicht als besser.',
};
/**
 * Woche `monday` gegen die Woche davor. series: weekSeries (älteste zuerst).
 * → { code: besser|schlechter|gleich|gemischt|wenig, text, notes, load, items: [{ key, label, diff, limit, state }] }
 */
export function compareWeeks(series, monday) {
  const i = series.findIndex((w) => w.monday === monday), cur = series[i], prev = series[i - 1];
  const need = [cur, prev].every((w) => w && w.q.erschoepfung.n >= MIN_DAYS);
  if (!need) return { code: 'wenig', text: WEEK_TEXT.wenig, notes: [], load: null, items: [], own: false };
  const before = series.slice(0, i), notes = [];
  const items = Q_ITEMS.map(({ col: key, label }) => {
    const a = prev.q[key], b = cur.q[key];
    if (!(a.n >= MIN_DAYS && b.n >= MIN_DAYS)) return { key, label, diff: null, limit: null, state: null };
    const diff = b.mean - a.mean, { limit, own } = limitFor(key, a.n, b.n, before);
    let state = diff <= -limit ? 'besser' : diff >= limit ? 'schlechter' : 'gleich';
    // An schlechten Tagen fehlen alle Werte außer Erschöpfung: ihr Mittel sinkt dann, ohne dass es besser geht
    if (state === 'besser' && key !== 'erschoepfung' && cur.short > prev.short) { state = 'gleich'; if (key === 'denkprobleme') notes.push(WEEK_TEXT.kurz); }
    return { key, label, diff, limit, own, state };
  });
  const main = items.filter((x) => MAIN.includes(x.key)), code = combine(main.map((x) => x.state));
  const load = loadChange(prev.steps, cur.steps), own = !!main[0].own;
  const text = code === 'gleich' ? WEEK_TEXT.gleich(own) : code === 'gemischt' ? WEEK_TEXT.gemischt
    : code === 'besser' ? WEEK_TEXT.besser[load] : WEEK_TEXT.schlechter[load === 'mehr' ? 'mehr' : 'sonst'];
  if (cur.infect || prev.infect) notes.push(WEEK_TEXT.infekt);
  return { code, text, notes, load, items, own };
}

/** Gerade durch die Wochenmittel: Gesamtänderung über TREND_WEEKS mit 95-%-Bereich; null bei zu wenigen Wochen */
export function trendOf(pts) {
  const n = pts.length;
  if (n < TREND_MIN_WEEKS) return null;
  const mx = pts.reduce((a, p) => a + p.x, 0) / n, my = pts.reduce((a, p) => a + p.y, 0) / n;
  const sxx = pts.reduce((a, p) => a + (p.x - mx) ** 2, 0), b = pts.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0) / sxx;
  const sse = pts.reduce((a, p) => a + (p.y - my - b * (p.x - mx)) ** 2, 0), se = Math.sqrt(sse / (n - 2) / sxx), span = TREND_WEEKS - 1;
  return { n, change: b * span, lo: (b - T95[n - 2] * se) * span, hi: (b + T95[n - 2] * se) * span, first: my + b * (0 - mx) };
}
/** Trend über die 6 Wochen bis einschließlich `monday` → { code, text, notes, items } */
export function trendWeeks(series, monday) {
  const start = addDays(monday, -7 * (TREND_WEEKS - 1));
  const win = series.filter((w) => w.monday >= start && w.monday <= monday), x = (w) => Math.round((Date.parse(w.monday) - Date.parse(start)) / (7 * 86400000));
  const pts = (get) => win.map((w) => ({ x: x(w), s: get(w) })).filter((p) => p.s.n >= MIN_DAYS).map((p) => ({ x: p.x, y: p.s.mean }));
  const short = (from, to) => win.filter((w) => x(w) >= from && x(w) < to).reduce((a, w) => a + w.short, 0);
  const items = MAIN.map((key) => {
    const t = trendOf(pts((w) => w.q[key]));
    if (!t) return { key, label: LABEL[key], state: null };
    let state = Math.abs(t.change) < TREND_MIN_CHANGE || (t.lo <= 0 && t.hi >= 0) ? 'gleich' : t.change < 0 ? 'besser' : 'schlechter';
    if (state === 'besser' && key !== 'erschoepfung' && short(3, 6) > short(0, 3)) state = 'gleich';
    return { key, label: LABEL[key], state, ...t };
  });
  if (!items[0].state) return { code: 'wenig', text: 'Für einen Trend über mehrere Wochen gibt es noch zu wenige ausgefüllte Wochen.', notes: [], items };
  const code = combine(items.map((i) => i.state).filter(Boolean)), notes = [];
  const pt = (v) => `${v > 0 ? '+' : '−'}${fmt(Math.abs(v), 1)}`;
  const what = items.filter((i) => i.state === code).map((i) => `${i.label} ${pt(i.change)} Punkte`).join(', ');
  const st = trendOf(pts((w) => w.steps)), lessLoad = st && st.first > 0 && st.change / st.first <= -LOAD_REL;
  const text = code === 'gleich' ? 'Kein klarer Trend über die letzten 6 Wochen.' : code === 'gemischt' ? 'Über die letzten 6 Wochen uneinheitlich: Ein Wert wird besser, der andere schlechter.'
    : code === 'besser' ? `Über die letzten 6 Wochen nehmen die Beschwerden ab (${what}). Auch ohne echte Änderung kommt so etwas in etwa 1 von 20 Wochen vor.${lessLoad ? ' Du hast aber auch weniger gemacht. Ob du mehr verträgst, zeigt das nicht.' : st ? '' : ' Ob die Belastung ähnlich war, ist nicht bekannt.'}`
      : `Über die letzten 6 Wochen nehmen die Beschwerden zu (${what}). Sprich das ärztlich an, wenn es anhält.`;
  if (code !== 'gleich' && win.some((w) => w.infect)) notes.push('In diesem Zeitraum ist ein Infekt oder Fieber eingetragen. Er kann den Trend erklären.');
  return { code, text, notes, items };
}

/** Fester Start: die ersten START_WEEKS gültigen Wochen; verglichen werden die gültigen der letzten START_WEEKS Wochen */
export const START_WEEKS = 4, START_RECENT_MIN = 3;
const T_START = { 5: 2.571, 6: 2.447 };
/**
 * Letzte 4 Wochen gegen den festen Start. series: weekSeries ohne Kürzung, from: „Neuer Start ab“ oder null.
 * Grenze: 95 % aus der Streuung der Wochenmittel, nie unter MIN_LIMIT. → { code: offen|besser|schlechter|gleich|gemischt, text, items }
 */
export function compareStart(series, monday, from = null) {
  const ok = series.filter((w) => w.monday <= monday && (!from || w.monday >= from) && w.q.erschoepfung.n >= MIN_DAYS), A = ok.slice(0, START_WEEKS);
  if (A.length < START_WEEKS) return { code: 'offen', text: `Dein Start sind die ersten ${START_WEEKS} ausgefüllten Wochen (bisher ${A.length}). Danach zeigt die App, ob sich seitdem etwas geändert hat.`, items: [] };
  const span = `${weekLabel(A[0].monday).split('–')[0]}–${weekLabel(A[START_WEEKS - 1].monday).split('–')[1]}`;
  const B = ok.slice(START_WEEKS).filter((w) => w.monday > addDays(monday, -7 * START_WEEKS));
  if (B.length < START_RECENT_MIN) return { code: 'offen', text: `Dein Start steht fest (${span}). Der Vergleich erscheint, sobald aus den letzten 4 Wochen mindestens ${START_RECENT_MIN} ausgefüllte Wochen nach dem Start vorliegen.`, items: [] };
  const short = (ws) => ws.reduce((a, w) => a + w.short, 0) / ws.length;
  const items = MAIN.map((key) => {
    const [a, b] = [A, B].map((ws) => stat(ws.filter((w) => w.q[key].n >= MIN_DAYS).map((w) => w.q[key].mean)));
    if (a.n < START_WEEKS || b.n < START_RECENT_MIN) return { key, label: LABEL[key], diff: null, state: null };
    const df = a.n + b.n - 2, limit = Math.max(MIN_LIMIT, T_START[df] * Math.sqrt((a.varSum + b.varSum) / df * (1 / a.n + 1 / b.n))), diff = b.mean - a.mean;
    let state = diff <= -limit ? 'besser' : diff >= limit ? 'schlechter' : 'gleich';
    if (state === 'besser' && key !== 'erschoepfung' && short(B) > short(A)) state = 'gleich';
    return { key, label: LABEL[key], from: a.mean, to: b.mean, diff, limit, state };
  });
  const code = combine(items.map((i) => i.state).filter(Boolean)), n1 = (v) => fmt(v, 1);
  const what = items.filter((i) => i.diff != null).map((i) => `${i.label} ${n1(i.from)} → ${n1(i.to)}`).join(', ');
  const [sa, sb] = [A, B].map((ws) => stat(ws.map((w) => w.steps).filter((s) => s.n >= MIN_DAYS).map((s) => s.mean)));
  const load = sa.n >= START_RECENT_MIN && sb.n >= START_RECENT_MIN && sa.mean > 0 ? sb.mean / sa.mean - 1 : null;
  const verdict = { gleich: 'Kein Unterschied, der größer ist als deine Schwankung.', gemischt: 'Uneinheitlich: Ein Wert ist besser, der andere schlechter als am Start.',
    besser: `Weniger Beschwerden als am Start.${load == null ? ' Ob die Belastung ähnlich war, ist nicht bekannt.' : load <= -LOAD_REL ? ' Du hast aber auch weniger gemacht. Ob du mehr verträgst, zeigt das nicht.' : load >= LOAD_REL ? ' Und das bei mehr Schritten.' : ' Bei ähnlich vielen Schritten.'}`,
    schlechter: 'Mehr Beschwerden als am Start. Sprich das ärztlich an, wenn es anhält.' }[code];
  return { code, items, load, text: `Letzte 4 Wochen gegen deinen Start (${span}): ${what}. ${verdict}` };
}

// ------------------------------------------------------------------ Wochenfragebogen
/** Änderungen, die in zwei aufeinanderfolgenden Wochen bestehen. weeks: weeksOf(entries), älteste zuerst */
export function surveyChanges(weeks) {
  const last = weeks[weeks.length - 1]; if (!last) return [];
  const by = Object.fromEntries(weeks.map((w) => [w.week_start, w])), at = (n) => by[addDays(last.week_start, -7 * n)];
  const [c, b, a] = [last, at(1), at(2)];
  if (!a || !b) return [];
  return W_ITEMS.map((it) => {
    const [x, y, z] = [a, b, c].map((w) => w[it.f]);
    if (![x, y, z].every(Number.isInteger)) return null;
    const dir = y > x && z > x ? 'mehr' : y < x && z < x ? 'weniger' : null;
    return dir ? { f: it.f, label: it.label, dir, from: it.levels[x], to: it.levels[z] } : null;
  }).filter(Boolean);
}
export { NA };

// ------------------------------------------------------------------ Belastungsereignisse
export const EV_GAP_H = 72, EV_MIN = 8, EV_ENOUGH = 15;
/** Beginn der Verschlechterung, gerechnet ab Ende der Belastung */
export const ONSET = { sofort: 'währenddessen oder bis 1 h danach', spaeter: '1 bis 12 h danach', verzoegert: 'mehr als 12 h danach', keine: 'keine Verschlechterung' };
/**
 * Je Ereignis: Beginn, Dauer bis „wieder wie vorher“ und ob es auswertbar ist. Nicht auswertbar: Folge offen, eine weitere
 * mittlere oder schwere Belastung innerhalb von 3 Tagen davor oder danach, oder Infekt/Fieber bis 3 Tage danach.
 */
export function evalEvents(events, rows) {
  const H = 3600000, sick = new Set(rows.filter((r) => r.kind === 'day' && r.infekt > 0).map((r) => r.datum));
  return events.map((e) => {
    const t = Date.parse(e.datetime), end = t + (e.ev_duration_min || 0) * 60000, day = dayOf(t);
    const worse = e.ev_worse === 'ja' ? Date.parse(e.ev_worse_at) : NaN, rec = Date.parse(e.ev_recovered_at);
    const onset = e.ev_worse === 'nein' ? 'keine' : !Number.isFinite(worse) ? null : worse - end <= H ? 'sofort' : worse - end <= 12 * H ? 'spaeter' : 'verzoegert';
    const overlap = events.some((o) => o !== e && (o.ev_strength || 0) >= 2 && Math.abs(Date.parse(o.datetime) - t) < EV_GAP_H * H);
    const ill = [0, 1, 2, 3].some((n) => sick.has(addDays(day, n)));
    const why = overlap ? 'überlappt mit einer anderen Belastung innerhalb von 3 Tagen' : ill ? 'Infekt oder Fieber im Zeitraum' : !onset ? 'Folge noch offen' : null;
    return { e, types: evTypes(e), onset, recovery_h: Number.isFinite(worse) && rec >= worse ? (rec - worse) / H : null, usable: !why, why };
  });
}
/** Zusammenfassung; nennt nie, wie viele Belastungen „noch fehlen“ */
export function eventSummary(ev) {
  const ok = ev.filter((x) => x.usable), n = ok.length;
  if (n < EV_MIN) return { n, text: `Ob Beschwerden nach Belastung sofort oder verzögert kommen, ist noch nicht beurteilbar (auswertbar: ${n} von ${ev.length}). Das ergibt sich mit der Zeit von selbst; mach dafür nichts extra.` };
  const c = Object.fromEntries(Object.keys(ONSET).map((k) => [k, ok.filter((x) => x.onset === k).length]));
  const rec = ok.map((x) => x.recovery_h).filter(Number.isFinite).sort((a, b) => a - b), med = rec.length ? (rec[(rec.length - 1) >> 1] + rec[rec.length >> 1]) / 2 : null;
  return { n, counts: c, text: `${n < EV_ENOUGH ? 'Vorläufig: ' : ''}${n} auswertbare Belastungen. Schlechter wurde es ${c.sofort}-mal ${ONSET.sofort}, ${c.spaeter}-mal ${ONSET.spaeter}, ${c.verzoegert}-mal ${ONSET.verzoegert}; ${c.keine}-mal gar nicht.`
    + (med != null ? ` Bis „wieder wie vorher“ dauerte es im Mittel (Median) ${med < 48 ? `${fmt(med)} Stunden` : `${fmt(med / 24, 1)} Tage`}.` : '') + ' Das beschreibt nur deine Einträge und beweist keine Ursache.' };
}
