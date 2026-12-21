/**
 * Deterministic ARP 2600 noise generator with xorshift32 PRNG,
 * Paul Kellet 7-stage pink noise filter, and 2-pole low-frequency rumble (<30 Hz) filter.
 * Output normalized around ±0.6 amplitude.
 */
export class ArpNoiseGenerator {
  private prngState = 0x9e3779b9;

  // Paul Kellet refined pink noise filter state
  private b0 = 0;
  private b1 = 0;
  private b2 = 0;
  private b3 = 0;
  private b4 = 0;
  private b5 = 0;
  private b6 = 0;

  // 2-pole TPT low-frequency rumble (<30 Hz) filter state
  private readonly rumbleG: number;
  private readonly rumbleGain: number;
  private r0 = 0;
  private r1 = 0;

  constructor(sampleRate: number) {
    const sr = Number.isFinite(sampleRate) && sampleRate > 0 ? sampleRate : 48000;
    const fc = Math.min(26, sr * 0.2);
    const g = Math.tan((Math.PI * fc) / sr);
    this.rumbleG = g / (1 + g);
    // Boost narrow <30 Hz noise band so rumble matches pink/white perceived amplitude
    this.rumbleGain = Math.sqrt(sr / 180);
  }

  public reset(): void {
    this.prngState = 0x9e3779b9;
    this.b0 = 0;
    this.b1 = 0;
    this.b2 = 0;
    this.b3 = 0;
    this.b4 = 0;
    this.b5 = 0;
    this.b6 = 0;
    this.r0 = 0;
    this.r1 = 0;
  }

  /**
   * Smoothly crossfades LOW FREQ (0.0) -> PINK (0.5) -> WHITE (1.0).
   */
  public process(colorNorm: number): number {
    // Deterministic xorshift32 -> uniform [-1, 1]
    let x = this.prngState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.prngState = x >>> 0;
    const white = (this.prngState / 4294967295) * 2 - 1;

    // Paul Kellet 7-stage pink noise filter
    this.b0 = 0.99886 * this.b0 + white * 0.0555179;
    this.b1 = 0.99332 * this.b1 + white * 0.0750759;
    this.b2 = 0.969 * this.b2 + white * 0.153852;
    this.b3 = 0.8665 * this.b3 + white * 0.3104856;
    this.b4 = 0.55 * this.b4 + white * 0.5329522;
    this.b5 = -0.7616 * this.b5 - white * 0.016898;
    const pinkRaw =
      (this.b0 + this.b1 + this.b2 + this.b3 + this.b4 + this.b5 + this.b6 + white * 0.5362) * 0.11;
    this.b6 = white * 0.115926;

    // 2-pole low-frequency rumble filter (<30 Hz)
    const v0 = (white - this.r0) * this.rumbleG;
    const y0 = v0 + this.r0;
    this.r0 = y0 + v0;
    const v1 = (y0 - this.r1) * this.rumbleG;
    const y1 = v1 + this.r1;
    this.r1 = y1 + v1;

    const c = Number.isFinite(colorNorm) ? (colorNorm < 0 ? 0 : colorNorm > 1 ? 1 : colorNorm) : 1;

    const whiteOut = white * 0.6;
    const pinkOut = pinkRaw * 1.05;
    if (c >= 0.5) {
      const t = (c - 0.5) * 2;
      return pinkOut + (whiteOut - pinkOut) * t;
    }
    const lowOut = 0.65 * Math.tanh(y1 * this.rumbleGain);
    const t = c * 2;
    return lowOut + (pinkOut - lowOut) * t;
  }
}
