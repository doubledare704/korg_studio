export type SpringTankSize = 'full' | 'compact';

/**
 * Stereo dual-spring physical-model reverb tank matching the ARP 2600 Accutronics spring unit
 * (`'full'` for FS) or the shorter, brighter scaled-down tank in the ARP 2600 M (`'compact'`):
 * 4 cascaded dispersive all-pass filters (spring chirp) feeding two cross-coupled damped
 * comb delay lines with one-pole tank damping and DC high-pass filtering.
 */
export class SpringReverbTank {
  // 4 cascaded dispersive all-pass filters
  private readonly apBuf0: Float32Array;
  private readonly apBuf1: Float32Array;
  private readonly apBuf2: Float32Array;
  private readonly apBuf3: Float32Array;
  private apIdx0 = 0;
  private apIdx1 = 0;
  private apIdx2 = 0;
  private apIdx3 = 0;

  // Dual cross-coupled damped comb delay lines
  private readonly combBufL: Float32Array;
  private readonly combBufR: Float32Array;
  private combIdxL = 0;
  private combIdxR = 0;

  // Tank damping (1-pole LPF), DC blocker (1-pole HPF), and feedback parameters
  private readonly dampCoeff: number;
  private readonly hpCoeff: number;
  private readonly feedback: number;
  private readonly crossCoupling: number;
  private readonly allpassG: readonly [number, number, number, number];
  private dampL = 0;
  private dampR = 0;
  private hpPrevInL = 0;
  private hpPrevOutL = 0;
  private hpPrevInR = 0;
  private hpPrevOutR = 0;

  public outL = 0;
  public outR = 0;

  constructor(sampleRate: number, size: SpringTankSize = 'full') {
    const sr = Number.isFinite(sampleRate) && sampleRate > 0 ? sampleRate : 48000;
    const isCompact = size === 'compact';

    // Full: prime-ish dispersion (~3.1–9.3ms), comb (~34.7ms L, ~41.9ms R), darker ~3.6 kHz damping.
    // Compact (2600 M): shorter spring path (~1.9–5.7ms), comb (~21.9ms L, ~26.7ms R), brighter ~5.2 kHz, tighter decay.
    this.apBuf0 = new Float32Array(Math.max(8, Math.round(sr * (isCompact ? 0.00193 : 0.00313))));
    this.apBuf1 = new Float32Array(Math.max(8, Math.round(sr * (isCompact ? 0.00289 : 0.00467))));
    this.apBuf2 = new Float32Array(Math.max(8, Math.round(sr * (isCompact ? 0.00421 : 0.00689))));
    this.apBuf3 = new Float32Array(Math.max(8, Math.round(sr * (isCompact ? 0.00571 : 0.00931))));

    this.combBufL = new Float32Array(Math.max(32, Math.round(sr * (isCompact ? 0.02189 : 0.03473))));
    this.combBufR = new Float32Array(Math.max(32, Math.round(sr * (isCompact ? 0.02671 : 0.04189))));

    const dampFc = Math.min(isCompact ? 5200 : 3600, sr * 0.35);
    this.dampCoeff = 1 - Math.exp((-2 * Math.PI * dampFc) / sr);

    const hpFc = Math.min(isCompact ? 95 : 55, sr * 0.05);
    this.hpCoeff = Math.exp((-2 * Math.PI * hpFc) / sr);

    this.feedback = isCompact ? 0.64 : 0.72;
    this.crossCoupling = isCompact ? 0.16 : 0.18;
    this.allpassG = isCompact ? [0.6, 0.56, 0.52, 0.49] : [0.62, 0.58, 0.55, 0.52];
  }

  public reset(): void {
    this.apBuf0.fill(0);
    this.apBuf1.fill(0);
    this.apBuf2.fill(0);
    this.apBuf3.fill(0);
    this.apIdx0 = 0;
    this.apIdx1 = 0;
    this.apIdx2 = 0;
    this.apIdx3 = 0;

    this.combBufL.fill(0);
    this.combBufR.fill(0);
    this.combIdxL = 0;
    this.combIdxR = 0;

    this.dampL = 0;
    this.dampR = 0;
    this.hpPrevInL = 0;
    this.hpPrevOutL = 0;
    this.hpPrevInR = 0;
    this.hpPrevOutR = 0;
    this.outL = 0;
    this.outR = 0;
  }

  private stepAllpass(buf: Float32Array, idx: number, input: number, g: number): number {
    const delayed = buf[idx] ?? 0;
    const v = input - g * delayed;
    buf[idx] = v;
    return delayed + g * v;
  }

  public process(input: number): void {
    const safeIn = Number.isFinite(input) ? Math.tanh(input * 0.85) * 0.85 : 0;

    // 4 cascaded dispersive all-pass stages for metallic spring chirp
    let x = this.stepAllpass(this.apBuf0, this.apIdx0, safeIn, this.allpassG[0]);
    this.apIdx0 = (this.apIdx0 + 1) % this.apBuf0.length;

    x = this.stepAllpass(this.apBuf1, this.apIdx1, x, this.allpassG[1]);
    this.apIdx1 = (this.apIdx1 + 1) % this.apBuf1.length;

    x = this.stepAllpass(this.apBuf2, this.apIdx2, x, this.allpassG[2]);
    this.apIdx2 = (this.apIdx2 + 1) % this.apBuf2.length;

    x = this.stepAllpass(this.apBuf3, this.apIdx3, x, this.allpassG[3]);
    this.apIdx3 = (this.apIdx3 + 1) % this.apBuf3.length;

    // Read dual spring comb lines
    const rawL = this.combBufL[this.combIdxL] ?? 0;
    const rawR = this.combBufR[this.combIdxR] ?? 0;

    // One-pole tank damping
    this.dampL += (rawL - this.dampL) * this.dampCoeff;
    this.dampR += (rawR - this.dampR) * this.dampCoeff;

    // DC high-pass filter per tank leg
    const hpL = this.hpCoeff * (this.hpPrevOutL + this.dampL - this.hpPrevInL);
    this.hpPrevInL = this.dampL;
    this.hpPrevOutL = hpL;

    const hpR = this.hpCoeff * (this.hpPrevOutR + this.dampR - this.hpPrevInR);
    this.hpPrevInR = this.dampR;
    this.hpPrevOutR = hpR;

    // Cross-coupled feedback (stable for both full 0.72/0.18 and compact 0.64/0.16 tanks)
    const fb = this.feedback;
    const cross = this.crossCoupling;
    const nextL = Math.tanh(x * 0.7 + fb * (hpL + cross * hpR));
    const nextR = Math.tanh(x * 0.66 + fb * (hpR - cross * hpL));

    this.combBufL[this.combIdxL] = nextL;
    this.combBufR[this.combIdxR] = nextR;
    this.combIdxL = (this.combIdxL + 1) % this.combBufL.length;
    this.combIdxR = (this.combIdxR + 1) % this.combBufR.length;

    this.outL = Number.isFinite(hpL) ? hpL : 0;
    this.outR = Number.isFinite(hpR) ? hpR : 0;
  }
}
