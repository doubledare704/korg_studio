/**
 * 2x oversampled ZDF/TPT Sallen-Key resonant filter modeling the Korg MS-20
 * serial filter pair:
 *  - LPF: 12 dB/oct (2-pole) Sallen-Key / Korg-35 topology
 *  - HPF: 6 dB/oct resonant peak (MS-20 Sallen-Key HPF topology with 2nd-order
 *    resonant peaking behavior and steep bass cut near cutoff)
 *  - Rev 1 (0): Korg-35 early revision with asymmetric diode-clipping feedback
 *    loop and signal-dependent cutoff modulation
 *  - Rev 2 (1): LM13600 OTA late revision with symmetrical tanh saturation,
 *    tighter resonance peak, and minimal cutoff drift
 */

const MIN_CUTOFF_HZ = 25;
const MAX_CUTOFF_CEIL_HZ = 15500;
const INV_DIODE_SLOPE = 1 / 1.45;
const INV_INPUT_DRIVE_SLOPE = 1 / 0.95;
const INV_OTA_SLOPE = 1 / 1.05;
const INV_OTA_IN_SLOPE = 1 / 0.45;
const DIODE_CLAMP = 2.4;
const INPUT_CLAMP = 2.5;

function clamp(value: number, lo: number, hi: number): number {
  return value < lo ? lo : value > hi ? hi : value;
}

/** Asymmetric monotonic diode clipper with unit slope at zero (Rev 1 feedback). */
function diodeClipRev1(z: number): number {
  const zc = clamp(z, -DIODE_CLAMP, DIODE_CLAMP);
  return Math.tanh(zc * 1.45 + 0.14 * zc * zc) * INV_DIODE_SLOPE;
}

function diodeClipRev1Deriv(z: number): number {
  if (z <= -DIODE_CLAMP || z >= DIODE_CLAMP) return 0;
  const p = z * 1.45 + 0.14 * z * z;
  const t = Math.tanh(p);
  return (1 - t * t) * (1.45 + 0.28 * z) * INV_DIODE_SLOPE;
}

/** Asymmetric soft input saturation for raw Korg-35 overdrive (Rev 1). */
function diodeInputRev1(x: number): number {
  const xc = clamp(x, -INPUT_CLAMP, INPUT_CLAMP);
  return Math.tanh(xc * 0.95 + 0.08 * xc * xc) * INV_INPUT_DRIVE_SLOPE;
}

/** Symmetrical OTA tanh saturation with unit slope at zero (Rev 2 feedback). */
function otaClipRev2(z: number): number {
  return Math.tanh(z * 1.05) * INV_OTA_SLOPE;
}

function otaClipRev2Deriv(z: number): number {
  const t = Math.tanh(z * 1.05);
  return 1 - t * t;
}

export class Ms20SallenKeyFilter {
  private readonly sampleRate: number;
  private readonly oversampledRate: number;
  private readonly maxCutoffHz: number;
  private readonly mode: 'hpf' | 'lpf';

  // TPT integrator states
  private s1 = 0;
  private s2 = 0;
  private s3 = 0;

  // Deterministic PRNG for tiny DC-free self-oscillation seed
  private seedState = 0x6d2b79f5;

  constructor(sampleRate: number, mode: 'hpf' | 'lpf') {
    const sr = Number.isFinite(sampleRate) && sampleRate > 0 ? sampleRate : 48000;
    this.sampleRate = sr;
    this.oversampledRate = sr * 2;
    this.maxCutoffHz = Math.min(MAX_CUTOFF_CEIL_HZ, sr * 0.42);
    this.mode = mode;
  }

  public reset(): void {
    this.s1 = 0;
    this.s2 = 0;
    this.s3 = 0;
    this.seedState = 0x6d2b79f5;
  }

  /** Tiny DC-free broadband seed (~-80 dB) so self-oscillation blooms with zero input. */
  private nextSeed(): number {
    let x = this.seedState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.seedState = x >>> 0;
    return ((this.seedState / 4294967295) * 2 - 1) * 1e-4;
  }

  public process(input: number, cutoffHz: number, peakK: number, rev: 0 | 1): number {
    const safeIn = Number.isFinite(input) ? input : 0;
    const safeFc = Number.isFinite(cutoffHz)
      ? clamp(cutoffHz, MIN_CUTOFF_HZ, this.maxCutoffHz)
      : 1000;
    const safePeakK = Number.isFinite(peakK) ? clamp(peakK, 0, 2.6) : 0;

    // Seed above peak > 0.85 (0.85 * 2.45 ≈ 2.0825) so self-oscillation sings smoothly.
    const seededIn = safePeakK > 2.08 ? safeIn + this.nextSeed() : safeIn;

    // Rev 1 hits slightly harder/earlier into aggressive diode self-oscillation;
    // Rev 2 stays tighter and cleaner while still self-oscillating cleanly above 0.85.
    const k = rev === 0 ? Math.min(2.58, safePeakK * 1.04) : Math.min(2.45, safePeakK);

    let out = 0;
    for (let sub = 0; sub < 2; sub++) {
      const drivenIn =
        rev === 0 ? diodeInputRev1(seededIn) : Math.tanh(seededIn * 0.45) * INV_OTA_IN_SLOPE;

      // Signal-dependent cutoff drift (pronounced on Rev 1 Korg-35, minimal on Rev 2 OTA).
      const modAmount =
        rev === 0
          ? clamp(drivenIn * 0.045 + this.s2 * 0.04, -0.18, 0.18)
          : clamp(this.s2 * 0.004, -0.02, 0.02);
      const fcMod = clamp(safeFc * (1 + modAmount), MIN_CUTOFF_HZ, this.maxCutoffHz);

      const g = Math.tan((Math.PI * fcMod) / this.oversampledRate);
      const G = g / (1 + g);

      out = this.mode === 'lpf'
        ? this.stepLpf(drivenIn, G, k, rev)
        : this.stepHpf(drivenIn, G, k, rev);

      if (!Number.isFinite(out) || !Number.isFinite(this.s1) || !Number.isFinite(this.s2) || !Number.isFinite(this.s3)) {
        this.reset();
        return 0;
      }
    }

    return clamp(out, -4, 4);
  }

  /**
   * 12 dB/oct 2-pole Korg-35 / Sallen-Key LPF:
   *   y2 / x = 1 / (s'^2 + (2 - k) s' + 1)
   * Nonlinearity sits on the HPF feedback branch feeding into stage 2.
   */
  private stepLpf(x: number, G: number, k: number, rev: 0 | 1): number {
    const oneMinusG = 1 - G;

    // Stage 1: feedforward 1-pole TPT LPF
    const v1 = (x - this.s1) * G;
    const y1 = v1 + this.s1;
    this.s1 = y1 + v1;

    // Solve implicit feedback loop: y2 = base + k*G*nl((1-G)*(y2 - s3))
    const base = G * y1 + oneMinusG * this.s2;
    const kG = k * G;
    const c = kG * oneMinusG;
    let y2 = clamp((base - c * this.s3) / (1 - c), -6, 6);

    if (rev === 0) {
      for (let iter = 0; iter < 3; iter++) {
        const fbArg = oneMinusG * (y2 - this.s3);
        const fVal = y2 - (base + kG * diodeClipRev1(fbArg));
        const fDeriv = 1 - c * diodeClipRev1Deriv(fbArg);
        y2 -= fVal / fDeriv;
      }
      const fbArg = oneMinusG * (y2 - this.s3);
      const u2 = y1 + k * diodeClipRev1(fbArg);
      const v2 = (u2 - this.s2) * G;
      y2 = v2 + this.s2;
      this.s2 = y2 + v2;
    } else {
      for (let iter = 0; iter < 3; iter++) {
        const fbArg = oneMinusG * (y2 - this.s3);
        const fVal = y2 - (base + kG * otaClipRev2(fbArg));
        const fDeriv = 1 - c * otaClipRev2Deriv(fbArg);
        y2 -= fVal / fDeriv;
      }
      const fbArg = oneMinusG * (y2 - this.s3);
      const u2 = y1 + k * otaClipRev2(fbArg);
      const v2 = (u2 - this.s2) * G;
      y2 = v2 + this.s2;
      this.s2 = y2 + v2;
    }

    // Update feedback LPF state (HPF feedback signal is y2 - y3)
    const v3 = (y2 - this.s3) * G;
    const y3 = v3 + this.s3;
    this.s3 = y3 + v3;

    return y2;
  }

  /**
   * MS-20 resonant 6 dB/oct Sallen-Key HPF:
   *   y_hp / x = s' (1 + s') / (s'^2 + (2 - k) s' + 1)
   * Pure 6 dB/oct rolloff at k = 0 that sharpens into a 2nd-order resonant
   * peak and self-oscillates cleanly at k >= 2.0.
   */
  private stepHpf(x: number, G: number, k: number, rev: 0 | 1): number {
    const oneMinusG = 1 - G;
    const k1mG = k * oneMinusG;
    const c = k1mG * G;
    const base = oneMinusG * (x - this.s1);
    const fbBase = oneMinusG * this.s2;

    let y = clamp((base + k1mG * fbBase) / (1 - c), -6, 6);
    let u: number;

    if (rev === 0) {
      for (let iter = 0; iter < 3; iter++) {
        const fbArg = G * y + fbBase;
        const fVal = y - (base + k1mG * diodeClipRev1(fbArg));
        const fDeriv = 1 - c * diodeClipRev1Deriv(fbArg);
        y -= fVal / fDeriv;
      }
      u = x + k * diodeClipRev1(G * y + fbBase);
    } else {
      for (let iter = 0; iter < 3; iter++) {
        const fbArg = G * y + fbBase;
        const fVal = y - (base + k1mG * otaClipRev2(fbArg));
        const fDeriv = 1 - c * otaClipRev2Deriv(fbArg);
        y -= fVal / fDeriv;
      }
      u = x + k * otaClipRev2(G * y + fbBase);
    }

    // Update HPF1 state (stored as complement LPF1 state)
    const v1 = (u - this.s1) * G;
    const yLp1 = v1 + this.s1;
    this.s1 = yLp1 + v1;
    const yOut = u - yLp1;

    // Update feedback LPF1 state
    const v2 = (yOut - this.s2) * G;
    const yFb = v2 + this.s2;
    this.s2 = yFb + v2;

    return yOut;
  }
}
