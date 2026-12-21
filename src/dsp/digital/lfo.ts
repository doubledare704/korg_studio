/**
 * Flexible multi-shape LFO for Korg digital synths (modwave, opsix, wavestate).
 * Shapes: 0 Sine, 1 Triangle, 2 Saw Down, 3 Saw Up, 4 Square, 5 S&H, 6 Smooth Random.
 */
const TAU = Math.PI * 2;

export const LFO_SHAPE_NAMES = [
  'Sine',
  'Tri',
  'Saw ↓',
  'Saw ↑',
  'Square',
  'S&H',
  'Random',
] as const;

export class DigitalLfo {
  private readonly invSampleRate: number;
  private phase = 0;
  private rng = 0xa341316c;
  private held = 0;
  private nextTarget = 0;
  private prevTarget = 0;
  private fade = 1;

  constructor(sampleRate: number, seed = 0xa341316c) {
    const sr = Number.isFinite(sampleRate) && sampleRate >= 8000 ? sampleRate : 48000;
    this.invSampleRate = 1 / sr;
    this.rng = (seed >>> 0) || 0xa341316c;
  }

  private randBipolar(): number {
    let x = this.rng;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rng = x >>> 0;
    return (this.rng / 4294967295) * 2 - 1;
  }

  public reset(withFade = false): void {
    this.phase = 0;
    this.prevTarget = this.held;
    this.nextTarget = this.randBipolar();
    this.held = this.nextTarget;
    this.fade = withFade ? 0 : 1;
  }

  public process(rateHz: number, shape: number, fadeSec = 0): number {
    const safeRate = Math.max(0.01, Math.min(40, Number.isFinite(rateHz) ? rateHz : 1));
    const inc = safeRate * this.invSampleRate;
    const prevPhase = this.phase;
    this.phase += inc;
    if (this.phase >= 1) {
      this.phase -= Math.floor(this.phase);
      this.prevTarget = this.nextTarget;
      this.nextTarget = this.randBipolar();
      this.held = this.nextTarget;
    } else if (prevPhase === 0 && this.held === 0) {
      this.held = this.randBipolar();
      this.nextTarget = this.held;
    }

    if (fadeSec > 0.002 && this.fade < 1) {
      this.fade = Math.min(1, this.fade + this.invSampleRate / fadeSec);
    } else {
      this.fade = 1;
    }

    const p = this.phase;
    const sh = Math.max(0, Math.min(6, Math.round(shape)));
    let raw = 0;
    switch (sh) {
      case 0: // Sine
        raw = Math.sin(p * TAU);
        break;
      case 1: // Triangle
        raw = p < 0.25 ? p * 4 : p < 0.75 ? 2 - p * 4 : p * 4 - 4;
        break;
      case 2: // Saw Down
        raw = 1 - p * 2;
        break;
      case 3: // Saw Up
        raw = p * 2 - 1;
        break;
      case 4: // Square
        raw = p < 0.5 ? 1 : -1;
        break;
      case 5: // S&H
        raw = this.held;
        break;
      case 6: { // Smooth cosine-interpolated random
        const t = 0.5 - 0.5 * Math.cos(Math.PI * p);
        raw = this.prevTarget + (this.nextTarget - this.prevTarget) * t;
        break;
      }
      default:
        raw = Math.sin(p * TAU);
    }

    return raw * this.fade;
  }
}
