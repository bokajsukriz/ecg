// Blutdruck im Stehtest: Abfragezeitpunkte und Auswertung (Orthostase). Nur Einordnung, keine Diagnose.
// Maßstab: Konsensus-Definitionen (Freeman et al., Clin Auton Res 2011): orthostatische Hypotonie = Abfall systolisch ≥ 20 oder
// diastolisch ≥ 10 mmHg innerhalb von 3 min Stehen (später: verzögert); POTS = Pulsanstieg ≥ 30/min innerhalb von 10 min Stehen
// (≥ 40 bei 12–19 Jahren) ohne orthostatische Hypotonie, dazu Beschwerden über mindestens 3 Monate.
export const STAND_S = 600;   // Der Stehtest dauert immer 10 min
export const LIE_S = 300;     // liegend vor dem Aufstehen
export const OH_SYS = 20, OH_DIA = 10, HR_RISE = 30, HR_RISE_TEEN = 40;
/** Pulsschwelle nach Alter: 12–19 Jahre 40/min, sonst (auch ohne Angabe) 30/min */
export const hrRiseFor = (age) => (Number(age) >= 12 && Number(age) <= 19 ? HR_RISE_TEEN : HR_RISE);
/** Ein Abfall gilt als bestätigt, wenn ihn zwei Messungen im Stehen zeigen oder eine Messung deutlich darüber liegt; sonst „möglich“ */
export const OH_CLEAR_SYS = 30, OH_CLEAR_DIA = 15;
/** Empfohlene Blutdruck-Messungen: liegend zu Beginn und am Ende der Liegephase (Ende so früh, dass die Manschette vor dem Pulsfenster
 *  60–5 s vor dem Aufstehen fertig ist), im Stehen nach 1, 3, 5, 7 und 10 min. Empfohlen wird 30 s vor der Marke, weil das Messen so lange
 *  dauert. min −1 = liegend Anfang, 0 = liegend Ende (Bezug für die Änderungen), sonst Minuten Stehen. Der Marker „gemessen“ hält die Zeit fest. */
export const BP_PLAN = [
  { min: -1, label: 'liegend, Anfang', lead: 30, from: 'lie' },
  { min: 0, label: 'liegend, Ende', lead: 180, from: 'lie' },
  { min: 1, label: 'nach 1 min Stehen', lead: 30, from: 'stand' },
  { min: 3, label: 'nach 3 min Stehen', lead: 150, from: 'stand' },
  { min: 5, label: 'nach 5 min Stehen', lead: 270, from: 'stand' },
  { min: 7, label: 'nach 7 min Stehen', lead: 390, from: 'stand' },
  { min: 10, label: 'nach 10 min Stehen', lead: 570, from: 'stand' },
];
export const BP_MIN = { sys: 60, sysMax: 240, dia: 30, diaMax: 150 };
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);

/** Einzelwerte, die unabhängig von der Änderung im Stehen einen Hinweis brauchen (Grenzen vorsichtig gewählt, keine Diagnose) */
export const BP_HIGH_SYS = 180, BP_HIGH_DIA = 110, BP_LOW_SYS = 90;
export const BP_HIGH_TXT = 'Sehr hoher Blutdruck. Nach einigen Minuten Ruhe im Sitzen wiederholen. Bleibt er so hoch, noch heute ärztlich melden. Mit Brustschmerz, Atemnot, Lähmung, Seh- oder Sprachstörung: 112.';
export const BP_LOW_TXT = 'Niedriger Blutdruck im Stehen. Bei Schwindel, Schwarzwerden oder Schwäche hinlegen und ärztlich abklären lassen.';
/** → { high, low, msgs }: high/low = betroffene Zeilen */
export function bpExtremes(rows) {
  const high = rows.filter((r) => r.sys >= BP_HIGH_SYS || r.dia >= BP_HIGH_DIA), low = rows.filter((r) => r.min > 0 && r.sys < BP_LOW_SYS);
  const list = (x) => x.map((r) => `${r.sys}/${r.dia} ${r.label}`).join(', ');
  return { high, low, msgs: [...(high.length ? [`${BP_HIGH_TXT} (Gemessen: ${list(high)}.)`] : []), ...(low.length ? [`${BP_LOW_TXT} (Gemessen: ${list(low)}.)`] : [])] };
}

export function cleanBp(list) {
  if (!Array.isArray(list)) return [];
  return list.map((x) => ({ min: num(x.min), sys: num(x.sys), dia: num(x.dia), label: x.label || '', t: num(x.t_s ?? x.t) }))
    .filter((x) => x.min != null && x.sys > 0 && x.dia > 0 && x.sys > x.dia);
}

/** list = [{ min: 0|1|3|5|10, sys, dia }], stand = Ergebnis von standTest (oder null) → Tabelle, Einordnung, Hinweise */
export function orthoBp(list, stand = null, limit = HR_RISE) {
  const L = cleanBp(list), rows = [];
  if (!L.length) return null;
  // Bezug: liegend am Ende (kurz vor dem Aufstehen), sonst liegend am Anfang
  const base = L.find((x) => x.min === 0) || L.find((x) => x.min === -1), hasStart = L.some((x) => x.min === -1);
  for (const x of [...L].sort((a, b) => a.min - b.min)) {
    const lie = x.min <= 0;
    rows.push({ min: x.min, t: x.t, label: x.min === -1 ? 'liegend, Anfang' : x.min === 0 ? (hasStart ? 'liegend, Ende' : 'liegend') : `nach ${x.min} min`, sys: x.sys, dia: x.dia,
      dsys: base && !lie ? x.sys - base.sys : null, ddia: base && !lie ? x.dia - base.dia : null });
  }
  const drop = (r) => r.dsys != null && (r.dsys <= -OH_SYS || r.ddia <= -OH_DIA);
  const drops = rows.filter(drop), first = drops[0], inTime = first && first.min <= 3;
  const sure = drops.length > 1 || drops.some((r) => r.dsys <= -OH_CLEAR_SYS || r.ddia <= -OH_CLEAR_DIA);
  const early = !!(sure && inTime), late = !!(sure && !inTime), maybe = !!first && !sure;
  const msgs = [];
  if (!base) msgs.push('Kein Blutdruck im Liegen: Veränderungen im Stehen lassen sich nicht beurteilen.');
  else if (!rows.some((r) => r.min > 0)) msgs.push('Kein Blutdruck im Stehen eingetragen.');
  if (early) msgs.push(`Blutdruck fiel im Stehen innerhalb von 3 Minuten um mindestens ${OH_SYS} (systolisch) oder ${OH_DIA} mmHg (diastolisch): erfüllt die übliche Schwelle für eine orthostatische Hypotonie. Ärztlich abklären lassen, besonders mit Schwindel oder Schwarzwerden vor Augen. Keine Diagnose.`);
  else if (late) msgs.push(`Blutdruck fiel erst nach mehr als 3 Minuten Stehen um mindestens ${OH_SYS}/${OH_DIA} mmHg (verzögerte orthostatische Hypotonie). Ärztlich abklären lassen. Keine Diagnose.`);
  else if (maybe) msgs.push(`Möglicher Blutdruckabfall: nur ein Wert (${first.sys}/${first.dia}, ${first.label}) liegt knapp über der üblichen Schwelle (${OH_SYS}/${OH_DIA} mmHg). Das kommt oft allein durch die Messung. Bitte an einem anderen Tag wiederholen oder ärztlich nachmessen lassen. Mit Schwindel oder Schwarzwerden ärztlich abklären. Keine Diagnose.`);
  else if (base && rows.some((r) => r.min > 0)) msgs.push('In den eingetragenen Werten kein Blutdruckabfall über der üblichen Schwelle (systolisch 20, diastolisch 10 mmHg).');
  const rise = stand && [stand.anstieg_letzte3, stand.anstieg_10min].find(Number.isFinite);
  const potsHr = Number.isFinite(rise) && rise >= limit;
  if (potsHr && base && !first) msgs.push(`Pulsanstieg von mindestens ${limit}/min ohne Blutdruckabfall: das ist das Pulskriterium, das bei POTS verwendet wird. Dafür braucht es außerdem Beschwerden über mehrere Monate und eine ärztliche Abklärung. Keine Diagnose.`);
  else if (potsHr && (early || late)) msgs.push('Pulsanstieg und Blutdruckabfall zusammen: das spricht gegen die Einordnung „POTS“ (dort fällt der Blutdruck nicht ab). Ärztlich abklären lassen.');
  return { rows, oh: early ? 'frueh' : late ? 'verzoegert' : null, maybe, potsHr, msgs };
}
