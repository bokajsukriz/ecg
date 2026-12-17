// Synthetische Einkanal-EKG-Signale für Audit-Skripte (keine echten Daten). Deterministisch (Seed).
export function rng(seed = 1) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }
export function gauss(r) { let v = 0; for (let i = 0; i < 12; i++) v += r(); return v - 6; }
/**
 * dur_s, fs, hr (bpm), breathBpm (Atemfrequenz), rsa (s Amplitude der RR-Modulation, 0 = keine), edrAmp (relative R-Amplituden-Modulation durch Atmung),
 * coupledRr: false → RR-Modulation mit unabhängiger Phase/Frequenz (nicht an die Atmung gekoppelt)
 */
export function makeEcg({ dur = 300, fs = 129.755, hr = 65, breathBpm = 12, rsa = 0.04, edrAmp = 0.15, coupled = true, seed = 1, noiseUv = 12, gaps = [] } = {}) {
  const r = rng(seed), fb = breathBpm / 60, beats = [];
  let t = 0.4;
  const phi0 = r() * 6.28, fOther = 0.23 + 0.05 * r();
  while (t < dur + 1) {
    beats.push(t);
    const mod = coupled ? Math.sin(2 * Math.PI * fb * t + phi0) : Math.sin(2 * Math.PI * fOther * t + phi0);
    t += 60 / hr + rsa * mod + 0.008 * gauss(r) / 3;
  }
  const n = Math.round(dur * fs), x = new Float64Array(n), g = (d, a, w) => a * Math.exp(-d * d / (2 * w * w));
  for (let i = 0; i < n; i++) {
    const ti = i / fs; let v = 40 * Math.sin(2 * Math.PI * ti / 9) - 300;
    for (const b of beats) {
      const d = ti - b; if (d < -0.4) break; if (d > 0.7) continue;
      const amp = 1 + edrAmp * Math.sin(2 * Math.PI * fb * b);
      v += g(d + 0.16, 90, 0.025) + g(d + 0.025, -120, 0.008) + g(d, 1750 * amp, 0.011) + g(d - 0.025, -600 * amp, 0.01) + g(d - 0.23, 160, 0.045);
    }
    x[i] = Math.round(v + noiseUv * gauss(r) / 3);
  }
  return { x, beats, fs };
}
