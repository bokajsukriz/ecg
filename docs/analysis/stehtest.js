// Einordnung des Stehtests (NASA-Lean-Test-Prinzip): Puls und Blutdruck gegen die üblichen Schwellen, dazu Verlauf und Zusatzwerte.
// Nur Einordnung, keine Diagnose. Schwellen: Freeman et al., Clin Auton Res 2011 (siehe orthostase.js); 30:15-Quotient: Ewing 1978.
import { F, cumsum } from './num.js';
import { timeDomain } from './hrv.js';
import { orthoBp, bpExtremes, OH_SYS, OH_DIA, HR_RISE, BP_PLAN, STAND_S } from './orthostase.js';

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const sgn = (v, d = 0) => (Number.isFinite(v) ? (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v).toFixed(d).replace('.', ',') : '–');

/** Geglätteter Puls (Mittel ±15 s, alle 5 s) mit Zeit relativ zum Aufstehen; bis STAND_S + 20 s. mask: Schläge in Signallücken auslassen */
export function smoothHr(rrClean, standAt, half = 15, step = 5, mask = null) {
  const rr = F(rrClean), t = cumsum(rr).map((v) => v / 1000), hr = rr.map((v) => 60000 / v), out = { t: [], hr: [] };
  if (!t.length) return out;
  const end = Math.min(t[t.length - 1], standAt + STAND_S + 20);
  for (let g = Math.ceil(half); g <= end; g += step) {
    let s = 0, n = 0;
    for (let i = 0; i < t.length; i++) if (t[i] >= g - half && t[i] < g + half && !(mask && mask[i])) { s += hr[i]; n++; }
    if (n >= 3) { out.t.push(g - standAt); out.hr.push(s / n); }
  }
  return out;
}

/** 30:15-Quotient: nicht bestimmbar, wenn in den Schlägen 1–40 nach dem Aufstehen ein roher RR darüber liegt (ms) … */
export const R3015_RAW_MAX_MS = 2000;
/** … oder der Quotient darüber liegt (physiologisch kaum möglich, Ewing: normal ab 1,04) */
export const R3015_MAX = 2.0;
export const R3015_TXT = {
  luecke: '30:15-Quotient nicht bestimmbar (Signal direkt nach dem Aufstehen unterbrochen).',
  unplausibel: '30:15-Quotient nicht bestimmbar (Wert über 2,0: vermutlich eine Störung direkt nach dem Aufstehen).',
};

/**
 * 30:15-Quotient (Ewing): längster RR um Schlag 30 geteilt durch kürzesten um Schlag 15 nach dem Aufstehen.
 * raw = { t_ms, rr_ms, flagged: Set } (Roh-RR und korrigierte Indizes), mask = gapMask der bereinigten Folge.
 * → { value, reason }: reason 'kurz' (zu wenig Schläge), 'luecke' (roher RR über 2000 ms, korrigierter Schlag oder
 * Signallücke in den Schlägen 1–40), 'unplausibel' (über 2,0); sonst null.
 */
export function ratio3015Info(rrClean, standAt, raw = null, mask = null) {
  const rr = F(rrClean), t = cumsum(rr).map((v) => v / 1000);
  const k0 = t.findIndex((v) => v > standAt);
  if (k0 < 0 || rr.length < k0 + 40) return { value: NaN, reason: 'kurz' };
  if (mask) for (let k = k0; k < k0 + 40; k++) if (mask[k]) return { value: NaN, reason: 'luecke' };
  if (raw) {
    const j0 = raw.t_ms.findIndex((v) => v / 1000 > standAt);
    if (j0 >= 0) for (let j = j0; j < Math.min(j0 + 40, raw.rr_ms.length); j++) if (raw.rr_ms[j] > R3015_RAW_MAX_MS || raw.flagged?.has(j)) return { value: NaN, reason: 'luecke' };
  }
  const b = (n) => rr[k0 + n - 1];
  let sIdx = 5, sv = Infinity;
  for (let n = 5; n <= 25; n++) if (b(n) < sv) { sv = b(n); sIdx = n; }
  let lv = 0;
  for (let n = sIdx; n <= 40; n++) if (b(n) > lv) lv = b(n);
  const v = lv / sv;
  return v > R3015_MAX ? { value: NaN, reason: 'unplausibel' } : { value: v, reason: null };
}
/** nur der Wert (NaN, wenn nicht bestimmbar) */
export const ratio3015 = (rrClean, standAt, raw = null, mask = null) => ratio3015Info(rrClean, standAt, raw, mask).value;

/** Beschwerden zum Ankreuzen vor, während und nach dem Stehen; „keine“ ist eine Antwort, eine leere Liste heißt „nicht gefragt“ */
export const STAND_SYMPTOMS = ['keine', 'Schwindel', 'Schwarzwerden', 'Herzrasen', 'Übelkeit', 'Schwäche', 'Denkprobleme'];
const symList = (v) => (Array.isArray(v) ? v : typeof v === 'string' && v ? v.split(/;\s*/) : []).filter((s) => s && s !== 'keine');

/** Spitze davor (s nach dem Aufstehen) gehört zur normalen Umstellung */
export const EARLY_S = 120;

/** Rascher Pulsabfall im Stehen: ab der 2. Minute fällt der geglättete Puls innerhalb von 60 s um mindestens so viel … */
export const DROP_BPM = 20;
/** … oder er liegt um mindestens so viel unter dem Puls im Liegen */
export const DROP_BELOW_LIE = 5;
/** sm = smoothHr(), base = Puls liegend → { drop, at } (Schläge/min, s nach dem Aufstehen) oder null */
export function pulseDrop(sm, base) {
  const p = sm.t.map((t, i) => ({ t, hr: sm.hr[i] })).filter((x) => x.t >= 60 && x.t <= STAND_S);
  let best = null;
  for (const x of p) {
    const top = Math.max(...p.filter((y) => y.t <= x.t && y.t >= x.t - 60).map((y) => y.hr)), drop = top - x.hr;
    if ((drop >= DROP_BPM || (Number.isFinite(base) && x.hr <= base - DROP_BELOW_LIE)) && !(best && drop <= best.drop)) best = { drop, at: x.t, hr: x.hr };
  }
  return best;
}

/**
 * rrClean: bereinigte RR (ms), standAt: Aufstehzeitpunkt (s, RR-Achse), stand: standTest(), bpList: meta.orthostatic_bp, rmssdLie: aus dem Liegefenster.
 * sym: { before, during, after } (Listen aus STAND_SYMPTOMS), abort: 'beschwerden', wenn der Test deshalb beendet wurde.
 * raw: { t_ms, rr_ms, flagged } für den 30:15-Quotienten, mask: gapMask (Schläge in Signallücken zählen nicht als Puls).
 * → { status: ok | grenz | auff | offen, badge, headline, alerts, checks, extras, plot, r3015, r3015_reason }
 */
export function leanTest({ rrClean, standAt, stand, bpList, rmssdLie = NaN, raw = null, mask = null, sym = null, abort = null, limit = HR_RISE, morning = false }) {
  const ob = orthoBp(bpList, stand, limit);
  const rr = F(rrClean), t = cumsum(rr).map((v) => v / 1000);
  const hrAt = (a, b) => { const x = []; for (let i = 0; i < t.length; i++) if (t[i] >= a && t[i] < b && !(mask && mask[i])) x.push(60000 / rr[i]); return x; };
  const sm = smoothHr(rrClean, standAt, 15, 5, mask), base = stand.puls_liegend;
  // Puls: Mittel der letzten 3 min (Kriterium), sonst das letzte erreichte Fenster
  const sus = [stand.anstieg_letzte3, stand.anstieg_10min, stand.anstieg_5min, stand.anstieg_3min, stand.anstieg_1min].find(Number.isFinite);
  let peak = NaN, peakT = NaN;
  sm.t.forEach((x, i) => { if (x >= 20 && !(sm.hr[i] - base <= peak)) { peak = sm.hr[i] - base; peakT = x; } });
  // Ohne das Mittel der letzten 3 min (mindestens 590 s Stehen) ist der Test unvollständig und nie „unter den Schwellen“
  const standS = Math.max(0, Math.min(t.length ? t[t.length - 1] : 0, standAt + STAND_S) - standAt), full = Number.isFinite(stand.anstieg_letzte3);
  const drop = pulseDrop(sm, base), felt = [...new Set([...symList(sym?.during), ...symList(sym?.after)])];
  let hrState = 'na';
  if (Number.isFinite(sus)) hrState = sus >= limit ? 'warn' : (sus >= limit - 5 || (peak >= limit && peakT >= EARLY_S)) ? 'grenz' : 'ok';
  // kurze Spitze gleich nach dem Aufstehen: üblich, nur erwähnen
  const spike = hrState === 'ok' && peak >= limit ? ` Anfangs stieg er kurz höher (${sgn(peak)} bei ${mmss(peakT)}) und fiel danach ab.` : '';
  let bpState = 'na';
  const standRows = ob ? ob.rows.filter((r) => r.min > 0 && r.dsys != null) : [];
  // „kein Abfall“ nur mit einem Wert bis 3 min und einem späteren; ein einzelner Wert genügt nicht
  if (ob && standRows.length) bpState = ob.oh ? 'warn' : ob.maybe ? 'grenz' : standRows.some((r) => r.min <= 3) && standRows.some((r) => r.min > 3) ? 'ok' : 'teil';
  const ext = ob ? bpExtremes(ob.rows) : { high: [], low: [], msgs: [] };
  const checks = [];
  checks.push({ label: 'Puls im Stehen (Mittel letzte 3 min)', value: Number.isFinite(stand.anstieg_letzte3) ? `${sgn(stand.anstieg_letzte3)}/min` : Number.isFinite(sus) ? `${sgn(sus)}/min (kürzer gestanden)` : '–', limit: `Schwelle +${limit}/min`, state: hrState });
  if (Number.isFinite(peak)) checks.push({ label: 'Höchster Pulsanstieg (geglättet)', value: `${sgn(peak)}/min bei ${mmss(peakT)}`, limit: `Schwelle +${limit}/min`, state: peak >= limit && !spike ? 'grenz' : 'ok' });
  if (standRows.length) {
    const d3 = standRows.filter((r) => r.min <= 3), dl = standRows.filter((r) => r.min > 3);
    const worst = (rows) => rows.reduce((a, r) => ({ s: Math.min(a.s, r.dsys), d: Math.min(a.d, r.ddia) }), { s: Infinity, d: Infinity });
    const over = (rows) => rows.some((r) => r.dsys <= -OH_SYS || r.ddia <= -OH_DIA);
    if (d3.length) { const w = worst(d3); checks.push({ label: 'Blutdruck bis 3 min Stehen, größter Abfall', value: `${sgn(Math.min(w.s, 0))}/${sgn(Math.min(w.d, 0))} mmHg`, limit: `Schwelle −${OH_SYS}/−${OH_DIA}`, state: ob.oh === 'frueh' ? 'warn' : ob.maybe && over(d3) ? 'grenz' : 'ok' }); }
    if (dl.length) { const w = worst(dl); checks.push({ label: 'Blutdruck nach 3 min Stehen, größter Abfall', value: `${sgn(Math.min(w.s, 0))}/${sgn(Math.min(w.d, 0))} mmHg`, limit: `Schwelle −${OH_SYS}/−${OH_DIA}`, state: ob.oh === 'verzoegert' ? 'warn' : ob.maybe && over(dl) ? 'grenz' : 'ok' }); }
  }
  // Zusatzwerte
  const extras = [];
  const base0 = ob && (ob.rows.find((r) => r.min === 0) || ob.rows.find((r) => r.min === -1));
  if (ob && base0 && standRows.length) {
    const maxS = standRows.reduce((a, r) => (r.dsys > a.dsys ? r : a));
    if (maxS.dsys >= 10) extras.push(`Systolisch stieg der Blutdruck im Stehen um bis zu ${maxS.dsys} mmHg (${maxS.label}): ein leichter Anstieg ist normal.`);
    const pp0 = base0.sys - base0.dia, ppS = mean(standRows.map((r) => r.sys - r.dia));
    extras.push(`Pulsdruck (systolisch − diastolisch): liegend ${pp0}, im Stehen Ø ${Math.round(ppS)} mmHg. Wird er im Stehen deutlich kleiner, kann das auf ein geringeres Schlagvolumen hindeuten.`);
  }
  const miss = BP_PLAN.filter((b) => !(ob?.rows || []).some((r) => r.min === b.min)).map((b) => b.label);
  if (miss.length && ob) extras.push(`Nicht eingetragen: ${miss.join(', ')}.`);
  const r3 = ratio3015Info(rrClean, standAt, raw, mask), r3015 = r3.value;
  if (R3015_TXT[r3.reason]) extras.push(R3015_TXT[r3.reason]);
  if (Number.isFinite(r3015)) extras.push(`30:15-Quotient ${r3015.toFixed(2).replace('.', ',')} (Pulsantwort der ersten Schläge nach dem Aufstehen; ab 1,04 normal, 1,01–1,03 grenzwertig, bis 1,00 vermindert). Grobe Näherung: hängt am genauen Aufstehzeitpunkt.`);
  // RMSSD im Stehen: Abschnitt mit Signallücke nicht zusammenstückeln, dann lieber kein Wert
  const stRmssd = (() => { const x = []; let gap = false; for (let i = 0; i < t.length; i++) if (t[i] >= standAt + 60 && t[i] < standAt + STAND_S) { if (mask && mask[i]) gap = true; x.push(rr[i]); } return x.length > 30 && !gap ? timeDomain(x).rmssd : NaN; })();
  if (Number.isFinite(stRmssd) && Number.isFinite(rmssdLie)) extras.push(`RMSSD liegend ${Math.round(rmssdLie)} ms, stehend ${Math.round(stRmssd)} ms (Minute 2–10): Im Stehen sinkt er normalerweise, weil der Vagus zurücktritt.`);
  const m5 = mean(hrAt(standAt + 240, standAt + 300)), m10 = mean(hrAt(standAt + 540, standAt + 600));
  if (Number.isFinite(m5) && Number.isFinite(m10) && m10 - m5 >= 5) extras.push(`Der Puls stieg zwischen Minute 5 und 10 weiter an (${sgn(m10 - m5)}/min): kein Einpendeln.`);

  // Gesamteinordnung
  const sI = Number.isFinite(sus) ? sgn(sus) : '–';
  const later = 'Das schließt eine Kreislaufstörung im Stehen nicht aus.';
  let status, headline, badge = null, single = false; // single: nur der Puls, ohne Beschwerden; auffällig erst, wenn es sich wiederholt (leanBlock)
  if (abort === 'beschwerden') { status = 'auff'; headline = `Nach ${mmss(standS)} min wegen Beschwerden beendet. Das war richtig und ist selbst ein auffälliges Ergebnis, unabhängig von Puls und Blutdruck. Bitte ärztlich abklären lassen und den Test bis dahin nicht wiederholen. Keine Diagnose.`; }
  else if (bpState === 'warn') { status = 'auff'; headline = `Blutdruckabfall über der üblichen Schwelle (${ob.oh === 'frueh' ? 'innerhalb von 3 min' : 'verzögert'}); Puls ${sI}/min. Ärztlich abklären lassen, besonders mit Schwindel oder Schwarzwerden vor Augen. Keine Diagnose.`; }
  else if (hrState === 'warn') { single = !felt.length && !ext.high.length && bpState !== 'grenz'; status = single ? 'grenz' : 'auff'; if (single) badge = 'bitte wiederholen'; headline = `Pulsanstieg ${sI}/min (Schwelle ${limit}) ${bpState === 'ok' ? 'ohne Blutdruckabfall: das ist das Pulskriterium, das bei POTS verwendet wird' : bpState === 'grenz' ? 'mit möglichem Blutdruckabfall (nur ein Wert)' : '(Blutdruck nicht beurteilbar)'}. ${morning ? 'Morgens erreicht das auch etwa jeder dritte Gesunde. ' : ''}Wiederhole den Test an einem anderen Tag zur selben Uhrzeit; Beschwerden im Stehen zählen mehr als die Zahl. Das ist ein Hinweis, keine Diagnose: Dafür braucht es Beschwerden über Monate und eine ärztliche Abklärung.`; }
  else if (ext.high.length) { status = 'auff'; headline = `Sehr hoher Blutdruck gemessen (siehe Hinweis); Puls ${sI}/min.`; }
  else if (drop) { status = 'grenz'; badge = 'Pulsabfall'; headline = `Der Puls fiel im Stehen rasch ab (bei ${mmss(drop.at)} auf ${Math.round(drop.hr)}/min). Hattest du dich schon gesetzt, ist das normal. Wenn nicht, kann es einer Ohnmacht vorausgehen: Test nicht allein wiederholen und ärztlich ansprechen.`; }
  else if (hrState === 'na') { status = 'offen'; headline = 'Zu kurz gestanden für eine Einordnung des Pulses.'; }
  else if (!full) { status = 'offen'; badge = 'nicht vollständig'; headline = `Nach ${mmss(standS)} von 10 min beendet, Puls bis dahin ${sI}/min. Ein kürzerer Test lässt sich nicht einordnen und ist keine Entwarnung.`; }
  else if (bpState === 'grenz') { status = 'grenz'; badge = 'bitte wiederholen'; headline = `Möglicher Blutdruckabfall, aber nur in einer Messung; Puls ${sI}/min (Schwelle ${limit}). ${felt.length ? `Du hattest Beschwerden (${felt.join(', ')}): bitte ärztlich abklären lassen.` : 'Bitte an einem anderen Tag wiederholen oder ärztlich nachmessen lassen.'} Keine Diagnose.`; }
  else if (felt.length) { status = 'grenz'; badge = 'Beschwerden'; headline = `Beschwerden beim Stehen: ${felt.join(', ')}. Puls ${sI}/min (Schwelle ${limit})${bpState === 'ok' ? ', kein Blutdruckabfall über der Schwelle' : ''}. Die Beschwerden zählen auch ohne auffällige Werte: bitte ärztlich ansprechen.`; }
  else if (bpState === 'na' || bpState === 'teil') { status = hrState === 'grenz' ? 'grenz' : 'offen'; headline = `Puls ${sI}/min (Schwelle ${limit}), ${hrState === 'grenz' ? 'nahe an der Schwelle' : 'darunter'}. ${bpState === 'na' ? 'Ohne Blutdruck im Stehen' : 'Mit nur einem Teil der Blutdruckwerte (nötig: liegend, bis 3 min und später im Stehen)'} lässt sich der Test nicht vollständig einordnen.`; }
  else if (ext.low.length) { status = 'grenz'; headline = `Niedriger Blutdruck im Stehen (siehe Hinweis), aber kein Abfall über der Schwelle; Puls ${sI}/min.`; }
  else if (hrState === 'grenz') { status = 'grenz'; headline = `Kein Blutdruckabfall; Puls ${sI}/min, nahe an der Schwelle von ${limit} (zwischendurch ${Number.isFinite(peak) ? sgn(peak) : '–'}).`; }
  else { status = 'ok'; headline = `Puls und Blutdruck blieben unter den üblichen Schwellen (Puls ${sI}/min, Schwelle ${limit}).${spike} ${later}${symList(sym?.during).length || sym?.during?.length ? '' : ' Hattest du Beschwerden, zählen sie auch bei diesem Ergebnis.'}`; }

  const bp = ob ? ob.rows.filter((r) => Number.isFinite(r.t) || r.min !== null).map((r) => ({ t: Number.isFinite(r.t) ? r.t - standAt : (r.min <= 0 ? -30 : r.min * 60 - 30), sys: r.sys, dia: r.dia, min: r.min })) : [];
  return { status, badge, single, headline, alerts: ext.msgs, checks, extras, limit, plot: { t: sm.t, hr: sm.hr, bp, base, hrRise: limit }, r3015: Number.isFinite(r3015) ? r3015 : null, r3015_reason: r3.reason };
}
