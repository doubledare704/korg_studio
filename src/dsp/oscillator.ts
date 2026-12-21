const TWO_PI = Math.PI * 2;

/** 2-sample PolyBLEP residual for canceling a unit-scaled (+2) step discontinuity at t = 0. */
function polyBlep(t: number, dt: number): number {
  if (dt <= 1e-8) return 0;
  if (t < dt) {
    const u = t / dt;
    return u + u - u * u - 1;
  }
  if (t > 1 - dt) {
    const u = (t - 1) / dt;
    return u * u + u + u + 1;
  }
  return 0;
}

/**
 * 2-sample PolyBLAMP residual (integral of PolyBLEP) for smoothing triangle slope corners.
 * Cancels a slope jump of +2 when added with coefficient +1.
 */
function polyBlamp(t: number, dt: number): number {
  if (dt <= 1e-8) return 0;
  if (t < dt) {
    const u = 1 - t / dt;
    return (dt * u * u * u) / 3;
  }
  if (t > 1 - dt) {
    const u = 1 + (t - 1) / dt;
    return (dt * u * u * u) / 3;
  }
  return 0;
}

/**
 * Anti-aliased ARP 4027-1 oscillator core with PolyBLEP saw/square/pulse,
 * PolyBLAMP triangle, pure sine, hard sync, and safe negative-frequency support.
 */
export class ArpOscillator {
  private readonly invSampleRate: number;
  private readonly maxFreq: number;
  private phase = 0;

  public saw = 0;
  public square = 0;
  public pulse = 0;
  public tri = 0;
  public sine = 0;

  constructor(sampleRate: number) {
    const sr = Number.isFinite(sampleRate) && sampleRate > 0 ? sampleRate : 48000;
    this.invSampleRate = 1 / sr;
    this.maxFreq = sr * 0.45;
  }

  public reset(): void {
    this.phase = 0;
    this.saw = 0;
    this.square = 0;
    this.pulse = 0;
    this.tri = 0;
    this.sine = 0;
  }

  /**
   * Advance the oscillator by one sample and update public waveform fields.
   * Returns `true` when the phase wrapped across 0/1 (for driving VCO-2 hard sync).
   */
  public step(freqHz: number, pulseWidth: number, syncReset: boolean): boolean {
    if (syncReset) {
      this.phase = 0;
    }

    const safeFreq = Number.isFinite(freqHz) ? freqHz : 0;
    const f = safeFreq > this.maxFreq ? this.maxFreq : safeFreq < -this.maxFreq ? -this.maxFreq : safeFreq;
    const pw = pulseWidth < 0.05 ? 0.05 : pulseWidth > 0.95 ? 0.95 : pulseWidth;
    const dt = Math.abs(f) * this.invSampleRate;
    const t = this.phase;

    // PolyBLEP sawtooth (-1 -> +1 ramp, -2 drop at phase = 0)
    this.saw = 2 * t - 1 - polyBlep(t, dt);

    // PolyBLEP 50% square (+1 on [0, 0.5), -1 on [0.5, 1))
    const tHalf = t >= 0.5 ? t - 0.5 : t + 0.5;
    let sq = t < 0.5 ? 1 : -1;
    sq += polyBlep(t, dt);
    sq -= polyBlep(tHalf, dt);
    this.square = sq;

    // PolyBLEP variable PWM pulse (duty 5%..95%)
    let pwShift = t - pw;
    if (pwShift < 0) pwShift += 1;
    let pls = t < pw ? 1 : -1;
    pls += polyBlep(t, dt);
    pls -= polyBlep(pwShift, dt);
    this.pulse = pls;

    // PolyBLAMP triangle (zero DC, zero phase lag, C1-continuous corners)
    let tri = t < 0.5 ? 4 * t - 1 : 3 - 4 * t;
    tri += 4 * polyBlamp(t, dt);
    tri -= 4 * polyBlamp(tHalf, dt);
    this.tri = tri;

    // Pure sine
    this.sine = Math.sin(TWO_PI * t);

    // Advance phase safely for both positive and negative frequencies
    let nextPhase = t + f * this.invSampleRate;
    let wrapped = false;
    if (nextPhase >= 1) {
      nextPhase -= Math.floor(nextPhase);
      wrapped = true;
    } else if (nextPhase < 0) {
      nextPhase -= Math.floor(nextPhase);
      if (nextPhase >= 1) nextPhase -= 1;
      wrapped = true;
    }
    this.phase = nextPhase;

    return wrapped;
  }
}
