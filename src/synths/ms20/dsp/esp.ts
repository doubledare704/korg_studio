const TWO_PI = Math.PI * 2;
const VOICE_NOTES_HZ = [110, 130.81278, 164.81378, 195.99772] as const;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Korg MS-20 External Signal Processor (ESP) with:
 *  - Optional internal synthetic test loops (1: 120 BPM drum groove,
 *    2: pulsed vocal-like formant melody) for zero-mic exploration
 *  - Preamp gain (0.5x..32x) with soft tanh saturation & Peak LED hold
 *  - 2-pole HPF -> 2-pole LPF bandpass filter
 *  - Fast-attack / smooth-release envelope follower
 *  - Hysteresis trigger threshold detector & Trig LED hold
 *  - Zero-crossing Frequency-to-Voltage (F->V) pitch tracker (0..1.6 CV)
 */
export class Ms20Esp {
  private readonly sampleRate: number;
  private readonly invSampleRate: number;
  private readonly maxCutoffHz: number;

  // Public output jacks & LEDs updated each sample
  public ampOut = 0;
  public bpfOut = 0;
  public envOut = 0;
  public trigOut = 0;
  public fvCvOut = 0;
  public peakLed = false;
  public trigLed = false;

  // Preamp / LED hold timers
  private peakHoldSamples = 0;
  private trigHoldSamples = 0;
  private readonly peakHoldDuration: number;
  private readonly trigHoldDuration: number;

  // 2-pole TPT HPF -> 2-pole TPT LPF bandpass states
  private hpS1 = 0;
  private hpS2 = 0;
  private lpS1 = 0;
  private lpS2 = 0;

  // Envelope follower & trigger hysteresis
  private readonly envAttackCoeff: number;
  private readonly envReleaseCoeff: number;
  private trigHigh = false;

  // Zero-crossing F->V pitch tracker
  private zcArmed = false;
  private samplesSinceCross = 0;
  private readonly minPeriodSamples: number;
  private readonly maxPeriodSamples: number;
  private targetFvNorm = 0.2;
  private readonly fvSmoothCoeff: number;
  private rawFvSmooth = 0.2;

  // Synthetic test loop state (zero allocation, deterministic PRNG)
  private prngState = 0xa53f12b7;
  private drumPhase = 0; // 0..1 over 16 sixteenth-note steps (2.0 s @ 120 BPM)
  private kickOscPhase = 0;
  private snareOscPhase = 0;
  private hatPrevWhite = 0;
  private voicePhase = 0; // 0..1 over 4-note phrase (2.0 s)
  private voiceOscPhase = 0;
  private voiceFormantPhase = 0;

  constructor(sampleRate: number) {
    const sr = Number.isFinite(sampleRate) && sampleRate > 0 ? sampleRate : 48000;
    this.sampleRate = sr;
    this.invSampleRate = 1 / sr;
    this.maxCutoffHz = sr * 0.42;
    this.peakHoldDuration = Math.round(sr * 0.08);
    this.trigHoldDuration = Math.round(sr * 0.045);

    this.envAttackCoeff = 1 - Math.exp(-this.invSampleRate / 0.003);
    this.envReleaseCoeff = 1 - Math.exp(-this.invSampleRate / 0.065);

    this.minPeriodSamples = sr / 2600;
    this.maxPeriodSamples = sr / 35;
    this.fvSmoothCoeff = 1 - Math.exp(-this.invSampleRate / 0.018);
  }

  public reset(): void {
    this.ampOut = 0;
    this.bpfOut = 0;
    this.envOut = 0;
    this.trigOut = 0;
    this.fvCvOut = 0;
    this.peakLed = false;
    this.trigLed = false;

    this.peakHoldSamples = 0;
    this.trigHoldSamples = 0;

    this.hpS1 = 0;
    this.hpS2 = 0;
    this.lpS1 = 0;
    this.lpS2 = 0;

    this.trigHigh = false;
    this.zcArmed = false;
    this.samplesSinceCross = 0;
    this.targetFvNorm = 0.2;
    this.rawFvSmooth = 0.2;

    this.prngState = 0xa53f12b7;
    this.drumPhase = 0;
    this.kickOscPhase = 0;
    this.snareOscPhase = 0;
    this.hatPrevWhite = 0;
    this.voicePhase = 0;
    this.voiceOscPhase = 0;
    this.voiceFormantPhase = 0;
  }

  private nextWhite(): number {
    let x = this.prngState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.prngState = x >>> 0;
    return (this.prngState / 4294967295) * 2 - 1;
  }

  /** Punchy 120 BPM drum groove (2.0 s 16-step bar: kick, snare, tight hi-hats). */
  private stepDrumLoop(): number {
    const stepDur = 0.125; // 16th note at 120 BPM
    const barPos = this.drumPhase * 16;
    const step = Math.floor(barPos) & 15;
    const stepTime = (barPos - Math.floor(barPos)) * stepDur;

    // Kick on 0, 8, and syncopated 10
    let kick = 0;
    if (step === 0 || step === 8 || step === 10) {
      const kickFreq = 46 + 122 * Math.exp(-stepTime * 36);
      this.kickOscPhase += kickFreq * this.invSampleRate;
      if (this.kickOscPhase >= 1) this.kickOscPhase -= 1;
      const kickEnv = Math.exp(-stepTime * 19);
      const click = Math.exp(-stepTime * 280) * 0.22;
      kick = (Math.sin(TWO_PI * this.kickOscPhase) * kickEnv + click) * 0.34;
    } else {
      this.kickOscPhase = 0;
    }

    // Snare on 4, 12
    const white = this.nextWhite();
    let snare = 0;
    if (step === 4 || step === 12) {
      this.snareOscPhase += 195 * this.invSampleRate;
      if (this.snareOscPhase >= 1) this.snareOscPhase -= 1;
      const body = Math.sin(TWO_PI * this.snareOscPhase) * Math.exp(-stepTime * 34);
      const noise = white * Math.exp(-stepTime * 24);
      snare = (body * 0.45 + noise * 0.55) * 0.28;
    } else {
      this.snareOscPhase = 0;
    }

    // Tight hi-hat on 8th offbeats (2, 6, 14) and softer ghost 16ths (3, 7, 11, 15)
    let hat = 0;
    const hatHp = white - this.hatPrevWhite;
    this.hatPrevWhite = white;
    if (step === 2 || step === 6 || step === 14) {
      hat = hatHp * Math.exp(-stepTime * 68) * 0.14;
    } else if (step === 3 || step === 7 || step === 11 || step === 15) {
      hat = hatHp * Math.exp(-stepTime * 90) * 0.08;
    }

    this.drumPhase += 0.5 * this.invSampleRate; // 1 bar per 2.0 s
    if (this.drumPhase >= 1) this.drumPhase -= 1;

    return kick + snare + hat;
  }

  /** Pulsed vocal-like formant melody sweep with clear fundamental for F->V tracking. */
  private stepVoiceLoop(): number {
    const noteDur = 0.5;
    const phrasePos = this.voicePhase * 4;
    const noteIdx = Math.floor(phrasePos) & 3;
    const noteTime = (phrasePos - Math.floor(phrasePos)) * noteDur;
    const baseHz = VOICE_NOTES_HZ[noteIdx] ?? 110;

    // Gentle vibrato + syllable attack/decay envelope
    this.voiceFormantPhase += 5.2 * this.invSampleRate;
    if (this.voiceFormantPhase >= 1) this.voiceFormantPhase -= 1;
    const vibrato = 1 + 0.012 * Math.sin(TWO_PI * this.voiceFormantPhase);
    const freq = baseHz * vibrato;

    this.voiceOscPhase += freq * this.invSampleRate;
    if (this.voiceOscPhase >= 1) this.voiceOscPhase -= 1;
    const ph = TWO_PI * this.voiceOscPhase;

    // Strong fundamental keeps zero-crossing F->V locked; formant sweep adds vowel tone
    const formantSweep = 0.25 + 0.22 * Math.sin(TWO_PI * this.voicePhase * 2);
    const sample =
      Math.sin(ph) * 0.72 +
      Math.sin(2 * ph) * formantSweep * 0.45 +
      Math.sin(3 * ph) * (0.28 - formantSweep * 0.35);

    const env = Math.min(1, noteTime / 0.028) * Math.exp(-Math.max(0, noteTime - 0.05) * 3.8);

    this.voicePhase += 0.5 * this.invSampleRate; // 4-note phrase per 2.0 s
    if (this.voicePhase >= 1) this.voicePhase -= 1;

    return sample * env * 0.32;
  }

  public process(
    extIn: number,
    testSource: number,
    gainNorm: number,
    lowCutHz: number,
    highCutHz: number,
    cvAdjNorm: number,
    threshNorm: number,
  ): void {
    const mode = Math.round(testSource);
    let src = 0;
    if (mode === 1) {
      src = this.stepDrumLoop();
    } else if (mode === 2) {
      src = this.stepVoiceLoop();
    } else {
      src = Number.isFinite(extIn) ? extIn : 0;
    }

    // 1. Preamp gain (0.5x .. 32x) with soft saturation & Peak LED hold
    const gain = 0.5 * Math.pow(64, clamp01(Number.isFinite(gainNorm) ? gainNorm : 0.5));
    const amp = Math.tanh(src * gain);
    this.ampOut = amp;

    if (Math.abs(amp) > 0.72) {
      this.peakHoldSamples = this.peakHoldDuration;
    } else if (this.peakHoldSamples > 0) {
      this.peakHoldSamples--;
    }
    this.peakLed = this.peakHoldSamples > 0;

    // 2. Bandpass filter: 2-pole TPT HPF -> 2-pole TPT LPF
    const lc = Number.isFinite(lowCutHz) ? clamp(lowCutHz, 40, this.maxCutoffHz) : 120;
    const hc = Number.isFinite(highCutHz) ? clamp(highCutHz, 80, this.maxCutoffHz) : 2500;

    const gHp = Math.tan((Math.PI * lc) / this.sampleRate);
    const GHp = gHp / (1 + gHp);
    const hpV1 = (amp - this.hpS1) * GHp;
    const hpLp1 = hpV1 + this.hpS1;
    this.hpS1 = hpLp1 + hpV1;
    const hpOut1 = amp - hpLp1;
    const hpV2 = (hpOut1 - this.hpS2) * GHp;
    const hpLp2 = hpV2 + this.hpS2;
    this.hpS2 = hpLp2 + hpV2;
    const hpOut = hpOut1 - hpLp2;

    const gLp = Math.tan((Math.PI * hc) / this.sampleRate);
    const GLp = gLp / (1 + gLp);
    const lpV1 = (hpOut - this.lpS1) * GLp;
    const lp1 = lpV1 + this.lpS1;
    this.lpS1 = lp1 + lpV1;
    const lpV2 = (lp1 - this.lpS2) * GLp;
    const bpf = lpV2 + this.lpS2;
    this.lpS2 = bpf + lpV2;

    if (!Number.isFinite(bpf)) {
      this.hpS1 = 0;
      this.hpS2 = 0;
      this.lpS1 = 0;
      this.lpS2 = 0;
      this.bpfOut = 0;
    } else {
      this.bpfOut = bpf;
    }

    // 3. Envelope follower (fast attack, smooth release)
    const rect = Math.min(1, Math.abs(this.bpfOut) * 1.25);
    const envCoeff = rect > this.envOut ? this.envAttackCoeff : this.envReleaseCoeff;
    this.envOut += (rect - this.envOut) * envCoeff;
    if (!Number.isFinite(this.envOut)) this.envOut = 0;

    // 4. Trigger threshold detector with hysteresis
    const thresh = 0.05 + clamp01(Number.isFinite(threshNorm) ? threshNorm : 0.35) * 0.85;
    if (!this.trigHigh && this.envOut >= thresh) {
      this.trigHigh = true;
      this.trigHoldSamples = this.trigHoldDuration;
    } else if (this.trigHigh && this.envOut <= thresh * 0.72) {
      this.trigHigh = false;
    }
    if (this.trigHoldSamples > 0) this.trigHoldSamples--;
    this.trigOut = this.trigHigh ? 1 : 0;
    this.trigLed = this.trigHigh || this.trigHoldSamples > 0;

    // 5. Zero-crossing F->V pitch tracker (1 V/oct normalized: 1.0 === 5 octaves above 55 Hz)
    this.samplesSinceCross++;
    if (this.bpfOut < -0.025) {
      this.zcArmed = true;
    } else if (this.zcArmed && this.bpfOut > 0.025) {
      this.zcArmed = false;
      const period = this.samplesSinceCross;
      this.samplesSinceCross = 0;
      if (period >= this.minPeriodSamples && period <= this.maxPeriodSamples) {
        const instHz = this.sampleRate / period;
        // 55 Hz (A1) = 0.0 CV, +0.2 per octave (matches internal 1.0 === 5 V / 5 oct)
        this.targetFvNorm = clamp(Math.log2(instHz / 55) / 5, 0, 1.2);
      }
    }
    if (this.samplesSinceCross > this.maxPeriodSamples * 4) {
      this.samplesSinceCross = Math.ceil(this.maxPeriodSamples * 4);
    }

    this.rawFvSmooth += (this.targetFvNorm - this.rawFvSmooth) * this.fvSmoothCoeff;
    const cvScale = 0.2 + clamp01(Number.isFinite(cvAdjNorm) ? cvAdjNorm : 0.5) * 1.6;
    this.fvCvOut = clamp(this.rawFvSmooth * cvScale, 0, 1.6);
  }
}
