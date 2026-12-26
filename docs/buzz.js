// Vibration. Android (ab 13) behandelt web-ausgelöste Vibrationen bis 1000 ms als Tast-Rückmeldung und unterdrückt sie, wenn
// diese in den Handy-Einstellungen aus ist (VibratorManagerService: USAGE_UNKNOWN + isHapticFeedbackCandidate → USAGE_TOUCH; erst
// neuere Chrome-Versionen kennzeichnen sie anders). Deshalb wird jeder Impuls länger als 1000 ms angefordert und nach der
// gewünschten Zeit abgebrochen. Nicht umgehbar: Lautlos-Modus, Energiesparmodus und abgeschaltete Vibration.
export const BUZZ_HOLD_MS = 1100;

let timers = [];
/** pattern wie bei navigator.vibrate: Dauer oder [an, aus, an, …] in ms. false = der Browser kann oder darf nicht vibrieren */
export function buzz(pattern) {
  timers.forEach(clearTimeout); timers = [];
  if (!navigator.vibrate) return false;
  let at = 0, ok = true;
  [].concat(pattern).forEach((ms, i) => {
    if (i % 2 === 0) {
      const on = () => navigator.vibrate(Math.max(ms, BUZZ_HOLD_MS));
      if (at) timers.push(setTimeout(on, at)); else ok = on();
      if (ms < BUZZ_HOLD_MS) timers.push(setTimeout(() => navigator.vibrate(0), at + ms));
    }
    at += ms;
  });
  return ok;
}

/** Hinweise unterwegs: im Gehen durch die Hosentasche spürbar, am Rhythmus unterscheidbar (Puls: zweimal lang, α1: dreimal kurz) */
export const BUZZ = { pulse: [500, 200, 500], alpha: [200, 150, 200, 150, 200] };
