import { Ms20SallenKeyFilter } from '../../synths/ms20/dsp/sallen-key-filter.ts';

/**
 * 11-model Korg digital synth filter suite shared across modwave, opsix, and wavestate.
 * Includes clean ZDF/TPT 2/4-pole SVF filters, the real 2x oversampled MS-20 Korg-35
 * Sallen-Key HPF & LPF, and a warm 4-pole Polysix-style ladder filter.
 */
export const DIGITAL_FILTER_NAMES = [
  'LPF 12',
  'LPF 24',
  'HPF 12',
  'HPF 24',
  'BPF 6',
  'BPF 12',
  'BRF 6',
  'BRF 12',
  'LPF MS-20',
  'HPF MS-20',
  'LPF POLY6',
] as const;

export const DIGITAL_FILTER_COUNT = DIGITAL_FILTER_NAMES.length;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

class TptSvfStage {
  private ic1eq = 0;
  private ic2eq = 0;

  public reset(): void {
    this.ic1eq = 0;
    this.ic2eq = 0;
  }

  public process(x: number, g: number, k: number, mode: 'lp' | 'hp' | 'bp' | 'br'): number {
    const a1 = 1 / (1 + g * (g + k));
    const a2 = g * a1;
    const a3 = g * a2;
    const v3 = x - this.ic2eq;
    const v1 = a1 * this.ic1eq + a2 * v3;
    const v2 = this.ic2eq + a2 * this.ic1eq + a3 * v3;
    this.ic1eq = 2 * v1 - this.ic1eq;
    this.ic2eq = 2 * v2 - this.ic2eq;
    if (!Number.isFinite(this.ic1eq) || !Number.isFinite(this.ic2eq)) {
      this.ic1eq = 0;
      this.ic2eq = 0;
      return 0;
    }
    switch (mode) {
      case 'lp':
        return v2;
      case 'bp':
        return v1;
      case 'hp':
        return x - k * v1 - v2;
      case 'br':
        return x - k * v1;
    }
  }
}

/** Smooth warm 4-pole ZDF/TPT Polysix-style ladder filter with gentle saturation. */
class PolysixLadder {
  private readonly invSr2: number;
  private readonly maxFc: number;
  private s1 = 0;
  private s2 = 0;
  private s3 = 0;
  private s4 = 0;
  private seed = 0x51a7f319;

  constructor(sampleRate: number) {
    this.invSr2 = 1 / (sampleRate * 2);
    this.maxFc = Math.min(18000, sampleRate * 0.42);
  }

  public reset(): void {
    this.s1 = 0;
    this.s2 = 0;
    this.s3 = 0;
    this.s4 = 0;
  }

  private tinySeed(): number {
    let x = this.seed;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.seed = x >>> 0;
    return ((this.seed / 4294967295) * 2 - 1) * 5e-5;
  }

  public process(x: number, cutoffHz: number, resNorm: number): number {
    const fc = clamp(cutoffHz, 22, this.maxFc);
    const g = Math.tan(Math.PI * fc * this.invSr2);
    const G = g / (1 + g);
    const G2 = G * G;
    const G3 = G2 * G;
    const G4 = G3 * G;
    const k = clamp(resNorm, 0, 1) * 3.92;
    const input = resNorm > 0.88 ? x + this.tinySeed() : x;

    let out = 0;
    for (let sub = 0; sub < 2; sub++) {
      const S = G3 * this.s1 + G2 * this.s2 + G * this.s3 + this.s4;
      const u = (Math.tanh(input * 1.15) - k * S) / (1 + k * G4);
      const y1 = Math.tanh((u - this.s1) * G + this.s1);
      this.s1 = 2 * y1 - this.s1;
      const y2 = (y1 - this.s2) * G + this.s2;
      this.s2 = 2 * y2 - this.s2;
      const y3 = (y2 - this.s3) * G + this.s3;
      this.s3 = 2 * y3 - this.s3;
      const y4 = (y3 - this.s4) * G + this.s4;
      this.s4 = 2 * y4 - this.s4;
      if (!Number.isFinite(this.s4)) {
        this.reset();
        return 0;
      }
      out = y4;
    }
    return out;
  }
}

export class DigitalMultimodeFilter {
  private readonly sampleRate: number;
  private readonly maxCutoffHz: number;
  private readonly svfA = new TptSvfStage();
  private readonly svfB = new TptSvfStage();
  private readonly ms20Lpf: Ms20SallenKeyFilter;
  private readonly ms20Hpf: Ms20SallenKeyFilter;
  private readonly polysix: PolysixLadder;

  constructor(sampleRate: number) {
    const sr = Number.isFinite(sampleRate) && sampleRate >= 8000 ? sampleRate : 48000;
    this.sampleRate = sr;
    this.maxCutoffHz = Math.min(18500, sr * 0.43);
    this.ms20Lpf = new Ms20SallenKeyFilter(sr, 'lpf');
    this.ms20Hpf = new Ms20SallenKeyFilter(sr, 'hpf');
    this.polysix = new PolysixLadder(sr);
  }

  public reset(): void {
    this.svfA.reset();
    this.svfB.reset();
    this.ms20Lpf.reset();
    this.ms20Hpf.reset();
    this.polysix.reset();
  }

  public process(input: number, filterType: number, cutoffHz: number, resNorm: number): number {
    const x = Number.isFinite(input) ? clamp(input, -8, 8) : 0;
    const fc = clamp(Number.isFinite(cutoffHz) ? cutoffHz : 1000, 22, this.maxCutoffHz);
    const res = clamp(Number.isFinite(resNorm) ? resNorm : 0, 0, 0.99);
    const type = clamp(Math.round(filterType), 0, DIGITAL_FILTER_COUNT - 1);

    if (type === 8) {
      // LPF MS-20 (Korg-35 Rev 1 aggressive resonant diode clip)
      return this.ms20Lpf.process(x * 0.85, fc, res * 2.38, 0) * 1.1;
    }
    if (type === 9) {
      // HPF MS-20
      return this.ms20Hpf.process(x * 0.85, fc, res * 2.35, 0) * 1.1;
    }
    if (type === 10) {
      // LPF POLY6
      return this.polysix.process(x * 0.92, fc, res) * (1 + res * 0.45);
    }

    const g = Math.tan((Math.PI * fc) / this.sampleRate);
    // k = 2 -> Q=0.5 (flat Butterworth), k -> 0.05 -> screaming resonance
    const k = Math.max(0.06, 2 - res * 1.94);

    switch (type) {
      case 0: // LPF 12
        return this.svfA.process(x, g, k, 'lp');
      case 1: { // LPF 24
        const kSoft = Math.max(0.18, 2 - res * 1.72);
        const s1 = this.svfA.process(x, g, kSoft, 'lp');
        return this.svfB.process(Math.tanh(s1 * 1.1), g, Math.max(0.12, kSoft * 0.72), 'lp');
      }
      case 2: // HPF 12
        return this.svfA.process(x, g, k, 'hp');
      case 3: { // HPF 24
        const kSoft = Math.max(0.2, 2 - res * 1.65);
        const s1 = this.svfA.process(x, g, kSoft, 'hp');
        return this.svfB.process(s1, g, Math.max(0.15, kSoft * 0.78), 'hp');
      }
      case 4: // BPF 6
        return this.svfA.process(x, g, Math.max(0.12, 1.8 - res * 1.68), 'bp') * (1.2 + res * 0.4);
      case 5: { // BPF 12
        const kb = Math.max(0.16, 1.8 - res * 1.62);
        const s1 = this.svfA.process(x, g, kb, 'bp');
        return this.svfB.process(s1, g, Math.max(0.2, kb * 0.9), 'bp') * 1.5;
      }
      case 6: // BRF 6
        return this.svfA.process(x, g, Math.max(0.15, 2 - res * 1.85), 'br');
      case 7: { // BRF 12
        const s1 = this.svfA.process(x, g, Math.max(0.2, 2 - res * 1.75), 'br');
        return this.svfB.process(s1, g, Math.max(0.25, 2 - res * 1.6), 'br');
      }
      default:
        return this.svfA.process(x, g, k, 'lp');
    }
  }
}
