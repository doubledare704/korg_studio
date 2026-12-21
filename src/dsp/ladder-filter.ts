/**
 * Zero-Delay Feedback (ZDF / TPT) 4-pole (24 dB/oct) transistor ladder filter
 * with 2x oversampling, modeling both the ARP 4012 (Type I) and ARP 4072 (Type II).
 */
export class ArpLadderFilter {
  private readonly osRate: number;
  private readonly maxFcType1: number;
  private readonly type2Knee: number;
  private readonly type2Ceil: number;
  private readonly type2Span: number;
  private readonly postLpG: number;

  private s0 = 0;
  private s1 = 0;
  private s2 = 0;
  private s3 = 0;
  private postLp = 0;
  private prevInput = 0;
  private seedState = 0x13579bdf;

  constructor(sampleRate: number) {
    const sr = Number.isFinite(sampleRate) && sampleRate > 0 ? sampleRate : 48000;
    this.osRate = sr * 2;
    this.maxFcType1 = Math.min(16500, sr * 0.42);
    this.type2Ceil = Math.min(9400, this.maxFcType1);
    this.type2Knee = Math.min(7200, this.type2Ceil * 0.78);
    this.type2Span = Math.max(100, this.type2Ceil - this.type2Knee);

    const shelfFc = Math.min(10500, sr * 0.42);
    const shelfG = Math.tan((Math.PI * shelfFc) / sr);
    this.postLpG = shelfG / (1 + shelfG);
  }

  public reset(): void {
    this.s0 = 0;
    this.s1 = 0;
    this.s2 = 0;
    this.s3 = 0;
    this.postLp = 0;
    this.prevInput = 0;
  }

  private nextSeed(): number {
    let x = this.seedState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.seedState = x >>> 0;
    return ((this.seedState / 4294967295) * 2 - 1) * 1e-6;
  }

  /** Asymmetric soft saturation for Type II (4072) woody even-harmonic character; unity small-signal gain. */
  private asymSat(v: number): number {
    return v >= 0 ? Math.tanh(v * 1.12) / 1.12 : Math.tanh(v * 0.9) / 0.9;
  }

  public process(input: number, cutoffHz: number, resonanceK: number, filterType: 0 | 1): number {
    const safeIn = Number.isFinite(input) ? (input > 8 ? 8 : input < -8 ? -8 : input) : 0;
    const k = Number.isFinite(resonanceK)
      ? resonanceK < 0
        ? 0
        : resonanceK > 4.35
          ? 4.35
          : resonanceK
      : 0;

    let fc = Number.isFinite(cutoffHz) ? cutoffHz : 1000;
    if (fc < 12) fc = 12;

    if (filterType === 0) {
      if (fc > this.maxFcType1) fc = this.maxFcType1;
    } else {
      // Authentic ARP 4072 quirk: smooth ceiling near ~9.4 kHz
      if (fc > this.type2Knee) {
        fc = this.type2Knee + this.type2Span * Math.tanh((fc - this.type2Knee) / this.type2Span);
      }
      if (fc > this.type2Ceil) fc = this.type2Ceil;
    }

    const g = Math.tan((Math.PI * fc) / this.osRate);
    const G = g / (1 + g);
    const oneMinusG = 1 - G;
    const G2 = G * G;
    const G3 = G2 * G;
    const G4 = G2 * G2;
    const invDen = 1 / (1 + k * G4);

    // Gentle bass compensation keeps low end punchy as resonance increases (input scaling only)
    const bassComp = 1 + k * 0.14;
    const addSeed = k > 3.6;

    const x0 = 0.5 * (this.prevInput + safeIn);
    const x1 = safeIn;
    this.prevInput = safeIn;

    let ySum = 0;

    for (let os = 0; os < 2; os++) {
      let x = (os === 0 ? x0 : x1) * bassComp;
      if (addSeed) x += this.nextSeed();

      const S0 = this.s0 * oneMinusG;
      const S1 = this.s1 * oneMinusG;
      const S2 = this.s2 * oneMinusG;
      const S3 = this.s3 * oneMinusG;
      const S = G3 * S0 + G2 * S1 + G * S2 + S3;

      let uSat: number;
      if (filterType === 0) {
        // Type I (4012): rich symmetric tanh saturation; singing clean self-oscillation above k >= 3.85.
        // Scale u saturation by 1/0.35 so the 4-pole output (u/4 at -180°) sings at full musical level.
        const xSat = Math.tanh(x);
        const sSat = Math.tanh(S);
        const u = (xSat - k * sSat) * invDen;
        uSat = (1.04 / 0.35) * Math.tanh(u * 0.35);
      } else {
        // Type II (4072): darker woody asymmetric saturation
        const xSat = this.asymSat(x * 0.96);
        const sSat = this.asymSat(S);
        const u = (xSat - k * sSat) * invDen;
        uSat = (1.03 / 0.35) * this.asymSat(u * 0.35);
      }

      const v0 = (uSat - this.s0) * G;
      const y0 = v0 + this.s0;
      this.s0 = y0 + v0;

      const v1 = (y0 - this.s1) * G;
      const y1 = v1 + this.s1;
      this.s1 = y1 + v1;

      const v2 = (y1 - this.s2) * G;
      const y2 = v2 + this.s2;
      this.s2 = y2 + v2;

      const v3 = (y2 - this.s3) * G;
      const y3 = v3 + this.s3;
      this.s3 = y3 + v3;

      ySum += y3;
    }

    let out = ySum * 0.5;

    if (filterType === 1) {
      // Gentle post-ladder 1-pole low-pass shelf around ~10.5 kHz for the 4072 voicing
      const pv = (out - this.postLp) * this.postLpG;
      out = pv + this.postLp;
      this.postLp = out + pv;
    }

    if (
      !Number.isFinite(out) ||
      !Number.isFinite(this.s0) ||
      !Number.isFinite(this.s1) ||
      !Number.isFinite(this.s2) ||
      !Number.isFinite(this.s3) ||
      !Number.isFinite(this.postLp)
    ) {
      this.reset();
      return 0;
    }

    return out > 4 ? 4 : out < -4 ? -4 : out;
  }
}
