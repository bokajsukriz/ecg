// Auswertung einer EKG-Aufnahme (Messart „EKG“): Schläge und Muster aus ecgrhythm.js, dazu Sätze, Beispiele und gespürte Momente.
// Eigene Auswertung der App, nicht Teil von kardio_report.py. Keine Diagnose; Grenzwerte und Quellen: doku/RHYTHMUS.md.
import { median, mean, roundHalfEven, isNum } from './num.js';
import { fmt, fmtDur } from './format.js';
import { ecgRhythm, prepare } from './ecgrhythm.js';

export const SYMPTOM = 'gespürt';
/** Stand der EKG-Rechnung. Hochzählen, wenn ecgrhythm.js oder ectomodel.js andere Ergebnisse liefern: Alte EKG-Aufnahmen werden dann neu ausgewertet */
export const EKG_VERSION = 4;
/** SNIP: Beispiel reicht so weit (s) davor und danach; ARZT_*: ab hier „ärztlich zeigen“ */
export const EKG = { maxS: 1800, snipS: 5, perType: 3, feltBefore: 10, feltAfter: 2, usable: 80, minIrr: 100, manyPct: 5, longS: 30, restS: 300, pauseS: 3, slowest: 40, skips: 3 };
const EMERGENCY = 'Bei Brustschmerz, Ohnmacht oder starker Atemnot: 112.';
export const EKG_NOTE = `Keine Diagnose. ${EMERGENCY}`;
export const EKG_LIMITS = 'Ein Brustgurt zeigt das Herz nur aus einer Richtung. Einen Herzinfarkt, Durchblutungsstörungen, die QT-Zeit und die Art einer Rhythmusstörung kann die App nicht erkennen. '
  + 'Sie übersieht auch Auffälligkeiten, vor allem Extraschläge mit normaler Form und kurze Serien.';
/** Bezeichnung einer Stelle in Listen und über Ausschnitten */
export function spotLabel(e) {
  switch (e.type) {
    case 'extra': return e.wide ? 'früher Schlag, breiter' : 'früher Schlag';
    case 'paar': return 'zwei frühe Schläge';
    case 'serie': return `Serie: ${e.n} frühe Schläge${e.wide ? ', breiter' : ''}`;
    case 'bigeminus': return 'jeder zweite Schlag früh';
    case 'trigeminus': return 'jeder dritte Schlag früh';
    case 'pause': return `Pause ${fmt(e.s, 1)} s`;
    case 'auslasser': return `ausgelassener Schlag (${fmt(e.s, 1)} s)`;
    case 'unregelmaessig': return 'unregelmäßig';
    case 'schnell': return `schnell, etwa ${fmt(e.rate)}/min`;
    case 'langsam': return `langsam, etwa ${fmt(e.rate)}/min`;
    case 'form': return `${e.n} Schläge mit anderer Form`;
    default: return e.type;
  }
}
const times = (n) => (n === 1 ? 'einmal' : `${n}-mal`);
const beats = (n) => (n === 1 ? '1 Extraschlag' : `${n} Extraschläge`);

/**
 * Muster zu Sätzen: [{ key, title, text, level }], Wichtiges zuerst. level: 'zeigen' (ärztlich ansehen lassen), 'wdh' (wiederholen), 'info'.
 * o: { nBeats, extra, wide, usable (%) }
 */
export function findings(events, o) {
  const of = (t, f = () => true) => events.filter((e) => e.type === t && f(e)), out = [], sum = (l, k) => l.reduce((a, e) => a + e[k], 0), top = (l, k) => l.reduce((a, e) => (e[k] > a[k] ? e : a));
  const add = (key, title, text, level = 'info') => out.push({ key, title, text, level });
  const wide = of('serie', (e) => e.wide), slim = of('serie', (e) => !e.wide);
  if (wide.length) {
    const m = top(wide, 'n');
    add('serie-breit', 'Serie breiterer Schläge', `${times(wide.length)[0].toUpperCase() + times(wide.length).slice(1)}, ${wide.length > 1 ? 'die längste mit ' : ''}${m.n} Schläge${wide.length > 1 ? 'n' : ''} hintereinander, etwa ${fmt(m.rate)}/min. Das kann auch eine Störung sein. ${m.s > EKG.longS ? 'Bitte rasch ärztlich abklären lassen.' : 'Bitte zeitnah ärztlich ansehen lassen.'} Mit Beschwerden: 112.`, 'zeigen');
  }
  const pause = of('pause');
  if (pause.length) {
    const m = top(pause, 's'), long = m.s > EKG.pauseS;
    add('pause', pause.length === 1 ? 'Pause' : `${pause.length} Pausen`, `${pause.length === 1 ? '' : 'Die längste dauert '}${fmt(m.s, 1)} s bei ${fmtDur(m.t0)}. Im EKG ist dort kein Herzschlag zu sehen${m.after ? ', davor lag ein Extraschlag' : ''}. ${long ? 'Bitte ärztlich abklären lassen.' : 'Kurze Pausen können harmlos sein. Kommen sie wieder, bitte ärztlich zeigen.'}`, long ? 'zeigen' : 'info');
  }
  const irr = of('unregelmaessig');
  if (irr.length) add('unregelmaessig', 'Auffällig unregelmäßig', `Etwa ${fmtDur(irr.reduce((a, e) => a + e.t1 - e.t0, 0))} min lang folgten die Schläge ohne erkennbares Muster aufeinander. Ursache können Störungen, viele Extraschläge oder ein unregelmäßiger Rhythmus sein. Bitte in Ruhe wiederholen. Bleibt es so, das EKG ärztlich ansehen lassen.`, irr.length > 1 || irr[0].t1 - irr[0].t0 >= EKG.restS / 2 ? 'zeigen' : 'wdh');
  for (const [type, title, word] of [['bigeminus', 'Jeder zweite Schlag früh', 'zweite'], ['trigeminus', 'Jeder dritte Schlag früh', 'dritte']]) {
    const l = of(type); if (!l.length) continue;
    const s = l.reduce((a, e) => a + e.t1 - e.t0, 0);
    add(type, title, `Zeitweise war jeder ${word} Schlag ein Extraschlag (${times(l.length)}, zusammen ${fmtDur(s)} min).${s >= EKG.longS ? ' Bitte beim nächsten Arztbesuch zeigen.' : ''}`, s >= EKG.longS ? 'zeigen' : 'info');
  }
  const pairs = of('paar'), pw = pairs.filter((e) => e.wide).length;
  if (pairs.length) add('paar', 'Zwei Extraschläge hintereinander', `${times(pairs.length)[0].toUpperCase() + times(pairs.length).slice(1)}${pw ? `, davon ${pw} breiter als normal. Bitte beim nächsten Arztbesuch zeigen.` : '.'}`, pw ? 'zeigen' : 'info');
  if (slim.length) {
    const m = top(slim, 'n');
    add('serie-schmal', 'Plötzlich schneller Puls', `${times(slim.length)[0].toUpperCase() + times(slim.length).slice(1)}, ${slim.length > 1 ? 'am längsten ' : ''}für ${m.n} Schläge, etwa ${fmt(m.rate)}/min. ${slim.length > 1 || m.s >= EKG.longS ? 'Bitte ärztlich zeigen.' : 'Kommt es wieder, bitte ärztlich zeigen.'}`, slim.length > 1 || m.s >= EKG.longS ? 'zeigen' : 'info');
  }
  if (o.extra) {
    const p = 100 * o.extra / o.nBeats, many = p >= EKG.manyPct && o.nBeats >= 100;
    add('extra', beats(o.extra), `${fmt(p, p < 1 ? 1 : 0)} % aller Schläge${o.wide ? `, ${o.wide === o.extra ? (o.extra === 1 ? 'breiter' : 'alle breiter') : `${o.wide} davon breiter`} als normal (eher aus der Kammer)` : ', Form wie normal (eher aus dem Vorhof)'}. ${many ? 'Das ist häufig. Bitte beim nächsten Arztbesuch zeigen.' : 'Einzelne Extraschläge kommen auch bei Gesunden häufig vor.'}`, many ? 'zeigen' : 'info');
  }
  const skip = of('auslasser');
  if (skip.length) add('auslasser', skip.length === 1 ? 'Ein ausgelassener Schlag' : `${skip.length} ausgelassene Schläge`, `Der Abstand war dort etwa doppelt so lang wie üblich, das EKG zeigt dazwischen keinen Herzschlag.${skip.length >= EKG.skips ? ' Bitte beim nächsten Arztbesuch zeigen.' : ''}`, skip.length >= EKG.skips ? 'zeigen' : 'info');
  const fast = of('schnell'), slow = of('langsam');
  if (fast.length) { const s = sum(fast, 's'), m = top(fast, 'rate'); add('schnell', 'Schneller Puls', `Zusammen ${fmtDur(s)} min über 100/min, bis etwa ${fmt(m.rate)}/min. Nach Bewegung ist das normal.${s >= EKG.restS ? ' Warst du in Ruhe, bitte nach 10 Minuten wiederholen. Bleibt er so hoch, ärztlich abklären lassen.' : ''}`, s >= EKG.restS ? 'wdh' : 'info'); }
  if (slow.length) { const s = sum(slow, 's'), m = slow.reduce((a, e) => (e.rate < a.rate ? e : a)), low = m.rate < EKG.slowest; add('langsam', 'Langsamer Puls', `Zusammen ${fmtDur(s)} min unter 50/min, bis etwa ${fmt(m.rate)}/min. Bei Trainierten oder mit Betablockern kann das normal sein.${low ? ' Unter 40/min im Wachen bitte ärztlich zeigen.' : ' Mit Schwindel oder Schwäche bitte abklären lassen.'}`, low ? 'zeigen' : 'info'); }
  const form = of('form');
  if (form.length) { const m = top(form, 'n'); add('form', 'Andere Schlagform', `${times(form.length)[0].toUpperCase() + times(form.length).slice(1)} sahen mehrere Schläge nacheinander anders aus als sonst (bis ${m.n}, etwa ${fmt(m.rate)}/min). Oft liegt das an einer anderen Körperlage oder am Gurt. Kommt es im ruhigen Liegen wieder, bitte ärztlich zeigen.`); }
  const rank = { zeigen: 0, wdh: 1, info: 2 };
  return out.map((f, i) => [f, i]).sort((a, b) => rank[a[0].level] - rank[b[0].level] || a[1] - b[1]).map(([f]) => f);
}
/** Muster, die zu einer Aussage gehören */
export const eventsOf = (key, events) => events.filter((e) => (key === 'serie-breit' ? e.type === 'serie' && e.wide : key === 'serie-schmal' ? e.type === 'serie' && !e.wide : e.type === key));

/** Schwankt der Puls weich auf und ab wie beim Atmen? Mittlere Spanne je 10 s ab 8/min, ohne Sprünge */
export function softSwing(B) {
  const n = B.filter((b, k) => b.dt && b.c === 'N' && B[k - 1].c === 'N'); if (n.length < 40) return null;
  let jump = 0, turn = 0; const hub = [];
  for (let k = 1; k < n.length; k++) if (Math.abs(n[k].dt - n[k - 1].dt) > 0.15 * n[k].dt) jump++;
  for (let k = 1; k < n.length - 1; k++) if ((n[k].dt - n[k - 1].dt) * (n[k + 1].dt - n[k].dt) < 0) turn++;
  for (let t = n[0].t; t < n[n.length - 1].t - 10; t += 10) { const h = n.filter((b) => b.t >= t && b.t < t + 10).map((b) => 60 / b.dt); if (h.length > 4) hub.push(Math.max(...h) - Math.min(...h)); }
  const m = hub.length ? median(hub) : 0;
  return m >= 8 && jump / n.length < 0.2 && turn / n.length < 0.5 ? m : null;
}

/** Ausschnitt [von, bis) in Plätzen: ganze µV, Lücken null; marks: [[Platz im Ausschnitt, Klasse]] */
function cut(S, B, p, before, after) {
  const a = Math.max(0, roundHalfEven(p - before * S.fs)), b = Math.min(S.n, roundHalfEven(p + after * S.fs));
  return { fs: S.fs, t0: a / S.fs, at: p - a, v: Array.from(S.xm.subarray(a, b), (v) => (Number.isFinite(v) ? roundHalfEven(v) : null)), marks: B.filter((x) => x.p >= a && x.p < b && x.c !== 'N').map((x) => [x.p - a, x.c]) };
}
/** Gefiltertes EKG für die Ansicht der ganzen Aufnahme */
export function ekgSignal(rec) { const { fs, nom } = rates(rec.meta); return prepare(rec.ecg, nom, fs); }
function rates(meta) { const nom = Number(meta.ecg_sampling_rate_hz || 130); return { nom, fs: Number(meta.ecg_sampling_rate_estimated_hz || nom) }; }
/** Bewegte Sekunden aus study_meta: [[von, bis), …] */
const movingSet = (l) => { const s = new Set(); for (const [a, b] of Array.isArray(l) ? l : []) for (let k = Math.floor(a); k < Math.min(b, a + 7200); k++) s.add(k); return s; };
function felt(markers, fs) {
  if (!markers) return [];
  const jl = markers.header.indexOf('label'), js = markers.header.indexOf('ecg_sample'), ju = markers.header.indexOf('uncertain');
  return markers.rows.filter((r) => r[jl] === SYMPTOM && Number.isFinite(Number(r[js]))).map((r) => ({ p: Number(r[js]), t: Number(r[js]) / fs, unsure: r[ju] === '1' }));
}

/** ctx: { when, kontext, notiz, tz, row (leere Zeile), version } */
export function analyseEkg(rec, { when, kontext, notiz, tz, row, version }) {
  const { meta, ecg } = rec, { nom, fs } = rates(meta);
  if (!ecg?.ecg_uV?.length) throw new Error('Kein EKG in der Aufnahme');
  const moving = movingSet(meta.motion_seconds), R = ecgRhythm(ecg, nom, fs, { moving });
  if (!R) throw new Error('Im EKG war kein klarer Herzschlag zu finden. Gurt anfeuchten, fester anlegen und wiederholen');
  const { S, mask, events } = R, B = R.beats, dur = S.n / fs, ok = B.filter((b) => b.c !== 'X');
  const lost = mask.reduce((a, m) => a + Math.min(dur, m.b) - Math.max(0, m.a), 0), usable = Math.max(0, 100 * (1 - lost / dur));
  const dts = B.filter((b, k) => b.dt && b.c !== 'X' && B[k - 1].c !== 'X').map((b) => b.dt), hr = dts.length ? 60 / mean(dts) : null;
  const ten = []; for (let k = 9; k < dts.length; k++) ten.push(60 / mean(dts.slice(k - 9, k + 1)));
  const E = B.filter((b) => b.c === 'S' || b.c === 'V'), V = E.filter((b) => b.c === 'V').length, unclear = B.filter((b) => b.c === 'U').length;
  const irregular = events.some((e) => e.type === 'unregelmaessig'), pauses = events.filter((e) => e.type === 'pause');
  const found = findings(events, { nBeats: ok.length, extra: E.length, wide: V }), swing = irregular ? null : softSwing(B);
  const spots = [];
  for (const f of found) {
    const l = eventsOf(f.key, events), size = (e) => (e.s || 0) + (e.n || 0);
    f.n = l.length;
    for (const e of [...l].sort((a, b) => size(b) - size(a)).slice(0, EKG.perType).sort((a, b) => a.t0 - b.t0)) spots.push({ key: f.key, t: e.t0, label: spotLabel(e), snip: cut(S, B, B[e.i0].p, EKG.snipS, EKG.snipS) });
  }
  const strips = new Set(['extra', 'paar', 'serie', 'bigeminus', 'trigeminus', 'pause', 'auslasser', 'unregelmaessig', 'form']);
  const sym = felt(rec.markers, fs).slice(0, 40).map((m) => ({
    ...m, snip: cut(S, B, Math.min(S.n - 1, m.p), 8, 2), noisy: mask.some((x) => x.a < m.t + 1 && x.b > m.t - 8),
    with: [...new Set(events.filter((e) => strips.has(e.type) && e.t0 <= m.t + EKG.feltAfter && e.t1 >= m.t - EKG.feltBefore).map(spotLabel))],
  }));
  const msgs = [];
  if (usable < EKG.usable) msgs.push(`Nur ${fmt(usable)} % des EKG waren auswertbar. Bitte wiederholen: Gurt anfeuchten, fester anlegen und ruhig liegen.`);
  msgs.push(...found.map((f) => `${f.title}: ${f.text}`));
  if (!found.length) msgs.push('Keine der geprüften Auffälligkeiten gefunden. Das schließt eine Herzerkrankung nicht aus.');
  if (swing) msgs.push('Der Puls schwankt weich auf und ab, wie es beim Atmen normal ist.');
  if (ok.length < EKG.minIrr) msgs.push('Für eine Aussage zur Regelmäßigkeit war die Aufnahme zu kurz (unter 100 Schläge).');
  const form = { S: 'eher Vorhof (Form wie normal)', V: 'eher Kammer (breiter als normal)' }, nz = (v) => (isNum(v) ? v : null);
  const ectoRows = E.map((b, k) => ({ i: null, t: b.t, ecg_s: b.p / nom, coupling_ms: b.dt ? 1000 * b.dt : null, usual_ms: b.ref ? 1000 * b.ref : null, kind: b.c === 'V' ? 'kammer' : 'vorhof', form: form[b.c],
    snip: k < 3 || k >= E.length - 3 ? (({ v, at }) => ({ fs, at, v }))(cut(S, B, b.p, 2, 2)) : null }));
  Object.assign(row, {
    study_id: meta.study_id, datum: when.datum, uhrzeit: when.uhrzeit, lage: meta.posture || 'liegend', kontext, notiz, dauer_s: nz(meta.actual_duration_seconds), puls: nz(hr),
    extraschlaege: E.length, extraschlaege_kammer: V, extraschlaege_vorhof: E.length - V, unklare_abstaende: unclear, protokoll: 'ekg', strecke: '', quelle: meta.source || meta.app || '', qualitaet: '', rohdaten: 1,
    symptome: Array.isArray(meta.symptoms) ? meta.symptoms.join('; ') : '', analysis_version: version, modus: 'ekg', qualitaet_unsicher: usable < EKG.usable ? 1 : 0,
    rhythmus_unregelmaessig: irregular ? 1 : 0, pausen: pauses.length, laengste_pause_s: pauses.length ? Math.max(...pauses.map((p) => p.s)) : null, schnelle_serien: events.filter((e) => e.type === 'serie').length,
    ekg_auffaellig: found.filter((f) => !['schnell', 'langsam'].includes(f.key)).length, ekg_gespuert: sym.length,
  });
  const t = [], h = []; B.forEach((b, k) => { t.push(b.t); h.push(b.dt && b.c !== 'X' && B[k - 1].c !== 'X' ? 60 / b.dt : null); });
  return {
    analysis_version: version, ekg_version: EKG_VERSION, reference: 'eigene Auswertung der App', computed: new Date().toISOString(), timeZone: tz, kind: 'ekg', study_id: meta.study_id, row, msgs, notes: [], fs,
    beats: { unclear: B.map((b, k) => (b.c === 'U' ? k : -1)).filter((k) => k >= 0) }, ecto_rows: ectoRows,
    ekg: {
      dur, usable, hr, hr_min: ten.length ? Math.min(...ten) : null, hr_max: ten.length ? Math.max(...ten) : null, n: ok.length, findings: found, spots, felt: sym, swing, moved: moving.size,
      events: events.slice(0, 1000).map(({ i0, i1, ...e }) => e), mask, p: B.map((b) => b.p), c: B.map((b) => b.c).join(''),
    },
    plot: { hr: { t, hr: h }, hr_range: ten.length ? [Math.min(...ten), Math.max(...ten)] : [NaN, NaN] },
  };
}
