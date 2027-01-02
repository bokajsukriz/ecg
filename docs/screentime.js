// Bildschirmzeit in der Android-App: Zeiten je App holen (Usage.java), aufheben, je Tag zusammenfassen, mit Tagebuch und Nacht-HRV vergleichen.
// Eigene Datenbank wie bei den Garmin-Daten: lässt sich für sich allein löschen, kommt ins Vollbackup, nie ins Chat-Paket.
// Gespeichert werden die Abschnitte je Tag, nicht nur Summen: So wirkt eine geänderte Auswahl der Apps auch rückwirkend auf Abend und längste Phase.
import { STATE_MIN, compareStates, episodes } from './overview.js';
import { addDays } from './survey.js';
const DB = 'ekg-bildschirm';
/** Später Abend: ab 21 Uhr bis 4 Uhr früh, gehört zum Tag, an dem er beginnt. Pause: ab 5 min ohne Bildschirm. Lange Phase: ab 30 min */
export const EVE_FROM = 21, EVE_TO = 4, PAUSE_MS = 5 * 60000, LONG_MS = 30 * 60000;
/** So viele Tage zurück fragt der erste Abruf. Android hebt die Ereignisse rund 10 Tage auf */
export const FIRST_DAYS = 12;

const at = (k, h = 0) => new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8), h).getTime(); // Ortszeit, auch bei Zeitumstellung
export const dayKey = (ms) => { const d = new Date(ms), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
/** Ab wann die Werte eines Tages feststehen: Tagessumme um Mitternacht, Abend und längste Phase um 4 Uhr früh */
export const totalDone = (d) => d.at >= at(addDays(d.date, 1));
export const eveDone = (d) => d.at >= at(addDays(d.date, 1), EVE_TO);

/** Apps, die von Anfang an nicht mitzählen: Der Bildschirm ist an, ohne dass man hinsieht. Dazu PAISPace selbst */
const SKIP = new Set(['com.getsomeheadspace.android', 'de.sevenmind.android']);
/** Zählt die App nicht mit? skip: eigene Auswahl { Paket: true/false } */
export const isSkipped = (pkg, skip = {}) => skip[pkg] ?? (SKIP.has(pkg) || /^de\.(paispace|ekglogger)(\.|$)/.test(pkg));

/**
 * Antwort von Android { first, now, on: [[von, bis, Paket], …] } → gespeicherte Tage { date, at, seg: [[Beginn, Dauer, Paket], …] }, Sekunden ab Mitternacht.
 * Nur Tage, zu deren Beginn Android schon aufgezeichnet hat; der erste ist sonst unvollständig.
 */
export function toDays({ first, now, on }) {
  const out = [];
  if (!first) return out;
  let i = 0;
  for (let k = dayKey(first); at(k) <= now; k = addDays(k, 1)) {
    const a = at(k), b = at(addDays(k, 1)), seg = [], s = (ms) => Math.round((ms - a) / 1000);
    while (i < on.length && on[i][1] <= a) i++;
    for (let j = i; j < on.length && on[j][0] < b; j++) {
      const x = s(Math.max(on[j][0], a)), y = s(Math.min(on[j][1], b)), p = on[j][2], l = seg.at(-1);
      if (y <= x) continue;
      if (l && l[2] === p && x - l[0] - l[1] <= 1) l[1] = y - l[0]; else seg.push([x, y - x, p]);
    }
    if (first <= a) out.push({ date: k, at: now, seg });
  }
  return out;
}
/**
 * Gespeicherte Tage → Werte je Tag in Sekunden: { date, at, total, eve, long (längste Phase ohne Pause), longs (Zahl langer Phasen), skipped (nicht mitgezählt), apps: { Paket: Sekunden } }.
 * out(Paket): zählt nicht mit. Solche Zeit wirkt wie Bildschirm aus, ab 5 min also als Pause. Eine Phase zählt zum Tag, an dem sie beginnt.
 */
export function perDay(days, out = () => false) {
  const res = days.map((d) => ({ date: d.date, at: d.at, total: 0, eve: 0, long: 0, longs: 0, skipped: 0, apps: {} })), by = new Map(res.map((r) => [r.date, r]));
  let ph = null; // laufende Phase: aktive Zeit, kurze Unterbrechungen zählen nicht mit
  const close = () => { if (ph) { ph.r.long = Math.max(ph.r.long, ph.s); if (ph.s * 1000 >= LONG_MS) ph.r.longs++; } ph = null; };
  days.forEach((d, i) => {
    const r = res[i], a = at(d.date), early = (at(d.date, EVE_TO) - a) / 1000, late = (at(d.date, EVE_FROM) - a) / 1000, prev = by.get(addDays(d.date, -1));
    for (const [x, len, p] of d.seg) {
      r.apps[p] = (r.apps[p] || 0) + len;
      if (out(p)) { r.skipped += len; continue; }
      const y = x + len, from = a + x * 1000;
      r.total += len; r.eve += Math.max(0, y - Math.max(x, late));
      if (prev) prev.eve += Math.max(0, Math.min(y, early) - x);
      if (ph && from - ph.end < PAUSE_MS) { ph.s += len; ph.end = from + len * 1000; } else { close(); ph = { r, s: len, end: from + len * 1000 }; }
    }
  });
  close();
  return res;
}
/** Zeit je App über die Tage: [{ pkg, s (Summe), skip }], längste zuerst */
export function byApp(rows, out = () => false) {
  const sum = {};
  for (const r of rows) for (const [p, s] of Object.entries(r.apps)) sum[p] = (sum[p] || 0) + s;
  return Object.entries(sum).map(([pkg, s]) => ({ pkg, s, skip: out(pkg) })).sort((a, b) => b.s - a.s);
}

// ---------------------------------------------------------------- Vergleich
/** Tage aus overviewDays um die Bildschirmzeit in Minuten ergänzen; nur abgeschlossene Werte */
export function withScreen(days, screen) {
  const by = new Map(screen.map((s) => [s.date, s]));
  return days.map((d) => { const s = by.get(d.date), e = s && eveDone(s); return { ...d, scr: s && totalDone(s) ? s.total / 60 : null, scr_eve: e ? s.eve / 60 : null, scr_long: e ? s.long / 60 : null }; });
}
/** Üblicher Bereich in Minuten, nie unter 0 */
const baseOf = (list, k) => { const b = compareStates(list, k).base; return b.lo == null ? b : { ...b, lo: Math.max(0, b.lo) }; };
/**
 * Heute bis zum letzten Abruf gegen normale Tage bis zur selben Uhrzeit, in Minuten: So sagt der Vergleich schon mittags etwas, nicht erst am Abend.
 * diary: Tage aus overviewDays, der letzte ist heute. Jeder Tag endet dabei zur Uhrzeit des Abrufs und beginnt um Mitternacht. full: Bereich ganzer Tage, part: die Tage bis zur selben Uhrzeit. null ohne Werte für heute
 */
export function screenNow(days, diary, out = () => false) {
  const now = days.at(-1), today = diary.at(-1)?.date;
  if (!now || now.date !== today) return null;
  const sec = Math.max(0, Math.min(86400, Math.round((now.at - at(today)) / 1000)));
  const cut = days.filter((d) => d === now || totalDone(d)).map((d) => ({ ...d, seg: d.seg.filter(([x]) => x < sec).map(([x, len, p]) => [x, Math.min(len, sec - x), p]) }));
  const by = new Map(cut.map((d) => [d.date, perDay([d], out)[0]])); // jeder Tag für sich, sonst zählte eine Phase über Mitternacht zum Vortag
  const part = diary.map((d) => { const r = by.get(d.date); return { ...d, scr: r ? r.total / 60 : null, scr_long: r ? r.long / 60 : null }; }), whole = withScreen(diary, perDay(days, out));
  return { at: now.at, part, total: part.at(-1).scr, long: part.at(-1).scr_long, base: { total: baseOf(part, 'scr'), long: baseOf(part, 'scr_long') }, full: { total: baseOf(whole, 'scr'), long: baseOf(whole, 'scr_long') } };
}
/** Ein früherer Tag gegen ganze normale Tage, in Minuten; total und long null, solange sie nicht feststehen. null ohne Tag */
export function screenOn(days, diary, out, day) {
  const whole = withScreen(diary, perDay(days, out)), d = whole.find((x) => x.date === day);
  return d ? { total: d.scr, long: d.scr_long, base: { total: baseOf(whole, 'scr'), long: baseOf(whole, 'scr_long') } } : null;
}
/** Bildschirmzeit über den Tag: je volle Stunde die Summe bis dahin, heute (bis zum Abruf) und als Bereich normaler Tage, in Minuten. null ohne Werte für heute */
export function dayCurve(days, diary, out = () => false) {
  const now = days.at(-1), today = diary.at(-1)?.date;
  if (!now || now.date !== today) return null;
  const upTo = (d, sec) => d.seg.reduce((s, [x, len, p]) => s + (out(p) ? 0 : Math.max(0, Math.min(len, sec - x))), 0) / 60;
  const end = Math.min(24, (now.at - at(today)) / 3600000), by = new Map(days.filter(totalDone).map((d) => [d.date, d])), hours = Array.from({ length: 25 }, (_, h) => h);
  const band = hours.map((h) => { const b = compareStates(diary.map((d) => ({ ...d, cum: by.has(d.date) ? upTo(by.get(d.date), h * 3600) : null })), 'cum').base; return b.lo == null ? null : { h, lo: Math.max(0, b.lo), hi: Math.max(0, b.hi) }; });
  return { today: [...hours.filter((h) => h < end), end].map((h) => ({ h, v: upTo(now, h * 3600) })), band: band[0] ? band : null };
}
/** Phasen eines Tages ab min Minuten, Pausen wie in perDay: [{ from (Sekunden ab Mitternacht), s (aktive Zeit) }] in zeitlicher Folge */
export function phases(day, out = () => false, min = 10) {
  const list = [];
  for (const [x, len, p] of day.seg) {
    if (out(p)) continue;
    const l = list.at(-1);
    if (l && (x - l.end) * 1000 < PAUSE_MS) { l.s += len; l.end = x + len; } else list.push({ from: x, s: len, end: x + len });
  }
  return list.filter((l) => l.s >= min * 60).map(({ from, s }) => ({ from, s }));
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
export const SCREEN_KEYS = [['scr', 'Pro Tag'], ['scr_eve', 'Später Abend'], ['scr_long', 'Längste Phase']];
/** Je Wert das Mittel an normalen Tagen, bei Einbruch, Dip, „tired & wired“ und an den 3 Tagen vor einem Einbruch */
export function screenStates(days) {
  const start = episodes(days);
  return SCREEN_KEYS.map(([key, name]) => {
    const r = compareStates(days, key), pre = [...new Set(start.flatMap((i) => [i - 3, i - 2, i - 1]))].map((i) => days[i]).filter((d) => d && d.crash !== 1 && d.state !== 'wired' && d[key] !== null).map((d) => d[key]);
    return { key, name, calm: r.calm, before: { n: pre.length, v: pre.length >= STATE_MIN ? mean(pre) : null }, crash: r.crash, dip: r.dip, wired: r.wired };
  });
}
/** Abende je Gruppe, ab denen die Nacht-HRV verglichen wird */
export const EVE_MIN = 7;
/**
 * Nacht-HRV nach Abenden mit viel und wenig Bildschirm, geteilt am eigenen Median. Die Nacht steht beim Tag, an dem sie endet, also am Folgetag.
 * Ohne Abende, an denen schon Dip, Einbruch oder „tired & wired“ war: Dann ändern sich HRV und Verhalten gemeinsam. HRV auf dem Logarithmus.
 */
export function eveningHrv(days) {
  const p = days.slice(0, -1).map((d, i) => ({ eve: d.scr_eve, hrv: days[i + 1].night, s: d.state })).filter((x) => x.eve !== null && x.hrv > 0 && !['crash', 'dip', 'wired'].includes(x.s));
  const s = p.map((x) => x.eve).sort((a, b) => a - b), n = s.length, cut = n ? (s[(n - 1) >> 1] + s[n >> 1]) / 2 : null;
  const part = (f) => { const a = p.filter(f); return { n: a.length, hrv: a.length ? Math.exp(mean(a.map((x) => Math.log(x.hrv)))) : null }; };
  const more = part((x) => x.eve > cut), less = part((x) => x.eve <= cut);
  return { n, cut, more, less, ok: more.n >= EVE_MIN && less.n >= EVE_MIN };
}

// ---------------------------------------------------------------- Datenbank und Vollbackup (bildschirm.json, IMPORT_FORMAT.md)
const rq = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
let dbp = null;
const db = () => (dbp ??= (async () => {
  const o = indexedDB.open(DB, 1);
  o.onupgradeneeded = () => { o.result.createObjectStore('days', { keyPath: 'date' }); o.result.createObjectStore('meta'); };
  const d = await rq(o);
  d.onversionchange = () => { d.close(); dbp = null; };
  return d;
})().catch((e) => { dbp = null; throw e; }));
async function tx(mode, fn) {
  const t = (await db()).transaction(['days', 'meta'], mode), done = new Promise((res, rej) => { t.oncomplete = res; t.onerror = t.onabort = () => rej(t.error ?? new Error('Bildschirmzeit nicht gespeichert')); });
  const [v] = await Promise.all([fn(t.objectStore('days'), t.objectStore('meta')), done]);
  return v;
}
/** { days: gespeicherte Tage, ältester zuerst, apps: { Paket: Name }, skip: eigene Auswahl { Paket: true/false } } */
export const load = () => tx('readonly', async (s, m) => { const [days, apps, skip] = await Promise.all([rq(s.getAll()), rq(m.get('apps')), rq(m.get('skip'))]); return { days, apps: apps || {}, skip: skip || {} }; });
/** Löscht Zeiten und App-Namen; die Auswahl der Apps geht mit */
export const wipe = () => tx('readwrite', (s, m) => { s.clear(); m.clear(); });
export const setSkip = (pkg, v) => tx('readwrite', async (s, m) => { m.put({ ...((await rq(m.get('skip'))) || {}), [pkg]: v }, 'skip'); });
/** Speichern: Ein jüngerer Stand desselben Tages bleibt. skip nur, wo hier noch nichts gewählt ist */
export const merge = ({ days, apps = {}, skip = {} }) => tx('readwrite', async (s, m) => {
  const [old, a, k] = await Promise.all([rq(s.getAll()), rq(m.get('apps')), rq(m.get('skip'))]), have = new Map(old.map((d) => [d.date, d.at]));
  for (const d of days) if (!(have.get(d.date) > d.at)) s.put(d);
  m.put({ ...a, ...apps }, 'apps'); m.put({ ...skip, ...k }, 'skip');
});

export const BACKUP_FORMAT = 'bildschirmzeit';
export async function exportBackup() { const o = await load(); return o.days.length ? { format: BACKUP_FORMAT, format_version: 1, ...o } : null; }
/** Nur Bekanntes in der erwarteten Form kommt weiter */
export function parseBackup(json) {
  const o = JSON.parse(json), sec = (v) => Number.isInteger(v) && v >= 0 && v <= 90000, pkg = (p) => typeof p === 'string' && /^[\w.]{0,255}$/.test(p) && p !== '__proto__';
  if (o?.format !== BACKUP_FORMAT || o.format_version !== 1 || !Array.isArray(o.days)) throw new Error('unbekanntes Format');
  const pick = (x, ok) => Object.fromEntries(Object.entries(x && typeof x === 'object' ? x : {}).filter(([k, v]) => pkg(k) && ok(v)));
  return {
    days: o.days.filter((d) => d && /^\d{4}-\d\d-\d\d$/.test(d.date) && !isNaN(Date.parse(d.date)) && d.at > 0 && d.at <= Date.now() && Array.isArray(d.seg))
      .map((d) => ({ date: d.date, at: d.at, seg: d.seg.filter((x) => Array.isArray(x) && sec(x[0]) && sec(x[1]) && pkg(x[2])).map(([a, b, p]) => [a, b, p]) })),
    apps: pick(o.apps, (v) => typeof v === 'string' && v.length <= 200), skip: pick(o.skip, (v) => typeof v === 'boolean'),
  };
}

// ---------------------------------------------------------------- Abruf
const N = () => globalThis.ekgNative;
export const status = () => N().call('usage.status');
/** Warnung nach langer Handyzeit (Pause.java), läuft in Android weiter, auch wenn PAISPace zu ist. Zur Wahl stehen diese Minuten am Stück */
export const WARN_MINS = [5, 10, 15, 20, 30], WARN_MIN = 10;
/** { notes: Hinweis erlaubt, over: darf den ganzen Bildschirm überlagern }. ask fragt Android, nach zweimal „Nicht zulassen“ kommt keine Frage mehr */
export const warnAllowed = () => N().call('pause.status');
export const warnAsk = () => N().call('pause.ask');
export const warnSettings = () => N().call('pause.open');
export const warnOver = () => N().call('pause.over');
/** Ein- und ausschalten; quiet: bis dahin (ms) Ruhe; talks: Messenger-Anrufe merken (calls.js); dieselbe Auswahl der Apps wie bei der Bildschirmzeit geht mit */
export const warnSet = async (on, min, quiet = 0, talks = false) => N().call('pause.set', { on, min, quiet, talks, skip: { ...Object.fromEntries([...SKIP].map((p) => [p, true])), ...(await load()).skip } });
export const openAccess = (info = false) => N().call('usage.open', { info });
/** Neues holen. Zwei Tage vor dem jüngsten gespeicherten beginnen: Der erste Tag der Abfrage liefert nur den Anschluss, der Vorabend kann noch offen gewesen sein */
export async function sync(now = Date.now()) {
  const last = (await load()).days.at(-1)?.date, first = addDays(dayKey(now), -FIRST_DAYS), from = last ? addDays(last, -2) : first;
  const r = await N().call('usage.get', { from: at(from > first ? from : first) }), days = toDays(r);
  if (days.length) await merge({ days, apps: r.apps });
  return days.length;
}
