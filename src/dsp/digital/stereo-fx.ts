/**
 * Pre-allocated studio-grade stereo FX rack shared by modwave, opsix, and wavestate.
 * Zero heap allocations inside process().
 *  - Pre FX: Warm Saturation / Overdrive / Bit-Decimator
 *  - Mod FX: Stereo Chorus / Ensemble (3-phase interpolated delay) / 4-stage Phaser
 *  - Delay: Stereo Ping-Pong Delay with low-pass feedback damping
 *  - Reverb: Lush 4-comb + 2-allpass modulated stereo hall tank
 */
const TAU = Math.PI * 2;

export const MOD_FX_NAMES = ['Off', 'Chorus', 'Ensemble', 'Phaser'] as const;

export interface StereoFxParams {
  drive: number;       // 0..1 warm saturation / overdrive
  modType: number;     // 0 Off, 1 Chorus, 2 Ensemble, 3 Phaser
  modMix: number;      // 0..1
  modRate: number;     // 0.08..6 Hz
  delayTime: number;   // 0.04..1.1 s
  delayFeedback: number; // 0..0.86
  delayMix: number;    // 0..1
  reverbSize: number;  // 0.1..0.96
  reverbMix: number;   // 0..1
  stereoWidth?: number; // 0..1.5
}

export class StereoFxRack {
  private readonly sampleRate: number;

  // Chorus / Ensemble buffer (60 ms)
  private readonly modBufL: Float32Array;
  private readonly modBufR: Float32Array;
  private modWrite = 0;
  private modPhase = 0;

  // 4-stage stereo Phaser states
  private readonly phL = new Float32Array(4);
  private readonly phR = new Float32Array(4);
  private phFbL = 0;
  private phFbR = 0;

  // Stereo Ping-Pong Delay buffers (max 1.2 s)
  private readonly dlyBufL: Float32Array;
  private readonly dlyBufR: Float32Array;
  private dlyWrite = 0;
  private dlyLpL = 0;
  private dlyLpR = 0;

  // Stereo Hall Reverb (4 parallel damped combs + 2 series allpass per channel)
  private readonly combBufL: Float32Array[];
  private readonly combBufR: Float32Array[];
  private readonly combIdxL = new Int32Array(4);
  private readonly combIdxR = new Int32Array(4);
  private readonly combLpL = new Float32Array(4);
  private readonly combLpR = new Float32Array(4);
  private readonly apBufL: Float32Array[];
  private readonly apBufR: Float32Array[];
  private readonly apIdxL = new Int32Array(2);
  private readonly apIdxR = new Int32Array(2);

  public outL = 0;
  public outR = 0;

  constructor(sampleRate: number) {
    const sr = Number.isFinite(sampleRate) && sampleRate >= 8000 ? sampleRate : 48000;
    this.sampleRate = sr;

    const modLen = Math.max(512, Math.ceil(sr * 0.065));
    this.modBufL = new Float32Array(modLen);
    this.modBufR = new Float32Array(modLen);

    const dlyLen = Math.max(1024, Math.ceil(sr * 1.25));
    this.dlyBufL = new Float32Array(dlyLen);
    this.dlyBufR = new Float32Array(dlyLen);

    const scale = sr / 44100;
    const combLensL = [1557, 1617, 1491, 1422].map((n) => Math.max(64, Math.round(n * scale)));
    const combLensR = [1580, 1640, 1514, 1445].map((n) => Math.max(64, Math.round(n * scale)));
    const apLensL = [225, 556].map((n) => Math.max(32, Math.round(n * scale)));
    const apLensR = [248, 579].map((n) => Math.max(32, Math.round(n * scale)));

    this.combBufL = combLensL.map((n) => new Float32Array(n));
    this.combBufR = combLensR.map((n) => new Float32Array(n));
    this.apBufL = apLensL.map((n) => new Float32Array(n));
    this.apBufR = apLensR.map((n) => new Float32Array(n));
  }

  public reset(): void {
    this.modBufL.fill(0);
    this.modBufR.fill(0);
    this.modWrite = 0;
    this.phL.fill(0);
    this.phR.fill(0);
    this.phFbL = 0;
    this.phFbR = 0;
    this.dlyBufL.fill(0);
    this.dlyBufR.fill(0);
    this.dlyWrite = 0;
    this.dlyLpL = 0;
    this.dlyLpR = 0;
    for (const b of this.combBufL) b.fill(0);
    for (const b of this.combBufR) b.fill(0);
    for (const b of this.apBufL) b.fill(0);
    for (const b of this.apBufR) b.fill(0);
    this.combIdxL.fill(0);
    this.combIdxR.fill(0);
    this.combLpL.fill(0);
    this.combLpR.fill(0);
    this.apIdxL.fill(0);
    this.apIdxR.fill(0);
    this.outL = 0;
    this.outR = 0;
  }

  private readMod(buf: Float32Array, delaySamples: number): number {
    const len = buf.length;
    const safeDly = Math.max(0, Math.min(len - 1, Number.isFinite(delaySamples) ? delaySamples : 0));
    let rp = this.modWrite - safeDly;
    while (rp < 0) rp += len;
    if (rp >= len) rp -= len;
    const base = Math.floor(rp);
    const i0 = base >= len ? 0 : base < 0 ? 0 : base;
    const i1 = i0 + 1 >= len ? 0 : i0 + 1;
    const frac = Math.max(0, Math.min(1, rp - base));
    return buf[i0]! + (buf[i1]! - buf[i0]!) * frac;
  }

  private readDelay(buf: Float32Array, delaySamples: number): number {
    const len = buf.length;
    const safeDly = Math.max(1, Math.min(len - 2, Number.isFinite(delaySamples) ? delaySamples : 1));
    let rp = this.dlyWrite - safeDly;
    if (rp < 0) rp += len;
    // IEEE-754 edge case: when rp = -1e-12, rp + len rounds to exact len (OOB -> undefined -> NaN).
    if (rp >= len) rp -= len;
    const base = Math.floor(rp);
    const i0 = base >= len ? 0 : base < 0 ? 0 : base;
    const i1 = i0 + 1 >= len ? 0 : i0 + 1;
    const frac = Math.max(0, Math.min(1, rp - base));
    return buf[i0]! + (buf[i1]! - buf[i0]!) * frac;
  }

  public process(inL: number, inR: number, p: StereoFxParams): void {
    let l = Number.isFinite(inL) ? inL : 0;
    let r = Number.isFinite(inR) ? inR : 0;

    // 1. Pre FX: Warm analog-style soft saturation
    if (p.drive > 0.01) {
      const gain = 1 + p.drive * 4.5;
      const norm = 1 / Math.tanh(gain * 0.85);
      l = Math.tanh(l * gain) * norm * 0.88 + l * (1 - p.drive) * 0.12;
      r = Math.tanh(r * gain) * norm * 0.88 + r * (1 - p.drive) * 0.12;
    }

    // 2. Mod FX
    const sr = this.sampleRate;
    const modLen = this.modBufL.length;
    this.modBufL[this.modWrite] = l;
    this.modBufR[this.modWrite] = r;
    const modType = Math.round(p.modType);
    const modMix = Math.max(0, Math.min(1, p.modMix));
    const modRate = Math.max(0.08, Math.min(6, p.modRate));
    this.modPhase += modRate / sr;
    if (this.modPhase >= 1) this.modPhase -= 1;

    if (modType > 0 && modMix > 0.005) {
      if (modType === 1) {
        // Stereo Chorus
        const dBase = 0.012 * sr;
        const depth = 0.0045 * sr;
        const wl = this.readMod(this.modBufL, dBase + Math.sin(this.modPhase * TAU) * depth);
        const wr = this.readMod(this.modBufR, dBase + Math.sin((this.modPhase + 0.35) * TAU) * depth);
        l = l * (1 - modMix * 0.45) + wl * modMix * 0.72;
        r = r * (1 - modMix * 0.45) + wr * modMix * 0.72;
      } else if (modType === 2) {
        // 3-phase String Ensemble
        const dBase = 0.016 * sr;
        const d1 = 0.0055 * sr;
        const p0 = Math.sin(this.modPhase * TAU);
        const p1 = Math.sin((this.modPhase + 0.333) * TAU);
        const p2 = Math.sin((this.modPhase + 0.667) * TAU);
        const wl = (this.readMod(this.modBufL, dBase + p0 * d1) + this.readMod(this.modBufR, dBase + p1 * d1)) * 0.5;
        const wr = (this.readMod(this.modBufR, dBase + p1 * d1) + this.readMod(this.modBufL, dBase + p2 * d1)) * 0.5;
        l = l * (1 - modMix * 0.5) + wl * modMix * 0.85;
        r = r * (1 - modMix * 0.5) + wr * modMix * 0.85;
      } else if (modType === 3) {
        // 4-stage stereo Phaser
        const lfoL = 0.5 + 0.5 * Math.sin(this.modPhase * TAU);
        const lfoR = 0.5 + 0.5 * Math.sin((this.modPhase + 0.25) * TAU);
        const fcL = 220 + lfoL * 2400;
        const fcR = 220 + lfoR * 2400;
        const aL = (fcL / sr - 0.1) / (fcL / sr + 0.1);
        const aR = (fcR / sr - 0.1) / (fcR / sr + 0.1);
        let xl = l + this.phFbL * 0.42;
        let xr = r + this.phFbR * 0.42;
        for (let s = 0; s < 4; s++) {
          const yl = -aL * xl + this.phL[s]!;
          this.phL[s] = xl + aL * yl;
          xl = yl;
          const yr = -aR * xr + this.phR[s]!;
          this.phR[s] = xr + aR * yr;
          xr = yr;
        }
        this.phFbL = Number.isFinite(xl) ? xl : 0;
        this.phFbR = Number.isFinite(xr) ? xr : 0;
        l = l * (1 - modMix * 0.5) + this.phFbL * modMix * 0.7;
        r = r * (1 - modMix * 0.5) + this.phFbR * modMix * 0.7;
      }
    }
    this.modWrite = (this.modWrite + 1) % modLen;

    // 3. Stereo Ping-Pong Delay with feedback low-pass damping
    const dlyMix = Math.max(0, Math.min(1, p.delayMix));
    const dlyFb = Math.max(0, Math.min(0.84, p.delayFeedback));
    const dlySamples = Math.max(32, Math.min(this.dlyBufL.length - 4, p.delayTime * sr));
    const tapL = this.readDelay(this.dlyBufL, dlySamples);
    const tapR = this.readDelay(this.dlyBufR, dlySamples * 0.75);
    this.dlyLpL += 0.34 * (tapL - this.dlyLpL);
    this.dlyLpR += 0.34 * (tapR - this.dlyLpR);
    if (!Number.isFinite(this.dlyLpL)) this.dlyLpL = 0;
    if (!Number.isFinite(this.dlyLpR)) this.dlyLpR = 0;
    this.dlyBufL[this.dlyWrite] = l * 0.7 + this.dlyLpR * dlyFb;
    this.dlyBufR[this.dlyWrite] = r * 0.7 + this.dlyLpL * dlyFb;
    this.dlyWrite = (this.dlyWrite + 1) % this.dlyBufL.length;

    l += tapL * dlyMix * 0.78;
    r += tapR * dlyMix * 0.78;

    // 4. Stereo Algorithmic Hall Reverb (4 damped combs + 2 allpass per side)
    const revMix = Math.max(0, Math.min(1, p.reverbMix));
    if (revMix > 0.004) {
      const fb = 0.62 + Math.max(0, Math.min(1, p.reverbSize)) * 0.28;
      const damp = 0.32;
      const revIn = (l + r) * 0.24;
      let accL = 0;
      let accR = 0;
      for (let c = 0; c < 4; c++) {
        const bL = this.combBufL[c]!;
        const iL = this.combIdxL[c]!;
        const yL = bL[iL]!;
        let lpL = yL * (1 - damp) + this.combLpL[c]! * damp;
        if (!Number.isFinite(lpL)) lpL = 0;
        this.combLpL[c] = lpL;
        bL[iL] = revIn + lpL * fb;
        this.combIdxL[c] = iL + 1 >= bL.length ? 0 : iL + 1;
        accL += yL;

        const bR = this.combBufR[c]!;
        const iR = this.combIdxR[c]!;
        const yR = bR[iR]!;
        let lpR = yR * (1 - damp) + this.combLpR[c]! * damp;
        if (!Number.isFinite(lpR)) lpR = 0;
        this.combLpR[c] = lpR;
        bR[iR] = revIn + lpR * fb;
        this.combIdxR[c] = iR + 1 >= bR.length ? 0 : iR + 1;
        accR += yR;
      }

      for (let a = 0; a < 2; a++) {
        const bL = this.apBufL[a]!;
        const iL = this.apIdxL[a]!;
        const bufOutL = bL[iL]!;
        bL[iL] = accL + bufOutL * 0.5;
        accL = bufOutL - accL * 0.5;
        this.apIdxL[a] = iL + 1 >= bL.length ? 0 : iL + 1;

        const bR = this.apBufR[a]!;
        const iR = this.apIdxR[a]!;
        const bufOutR = bR[iR]!;
        bR[iR] = accR + bufOutR * 0.5;
        accR = bufOutR - accR * 0.5;
        this.apIdxR[a] = iR + 1 >= bR.length ? 0 : iR + 1;
      }

      l = l * (1 - revMix * 0.35) + accL * revMix * 0.65;
      r = r * (1 - revMix * 0.35) + accR * revMix * 0.65;
    }

    // Optional stereo M/S width control
    const width = p.stereoWidth ?? 1;
    if (Math.abs(width - 1) > 0.01) {
      const mid = 0.5 * (l + r);
      const side = 0.5 * (l - r) * width;
      l = mid + side;
      r = mid - side;
    }

    this.outL = Number.isFinite(l) ? l : 0;
    this.outR = Number.isFinite(r) ? r : 0;
  }
}
