/**
 * Analog-curved exponential ADSR envelope generator with clean de-click release,
 * velocity sensitivity, and zero allocations per sample.
 */
export const ENV_IDLE = 0;
export const ENV_ATTACK = 1;
export const ENV_DECAY = 2;
export const ENV_SUSTAIN = 3;
export const ENV_RELEASE = 4;

export class ExpAdsrEnvelope {
  private readonly sampleRate: number;
  private stage = ENV_IDLE;
  private value = 0;
  private attackCoeff = 0;
  private decayCoeff = 0;
  private releaseCoeff = 0;
  private lastAttack = -1;
  private lastDecay = -1;
  private lastRelease = -1;

  constructor(sampleRate: number) {
    this.sampleRate = Number.isFinite(sampleRate) && sampleRate >= 8000 ? sampleRate : 48000;
  }

  public getStage(): number {
    return this.stage;
  }

  public getValue(): number {
    return this.value;
  }

  public isActive(): boolean {
    return this.stage !== ENV_IDLE;
  }

  public reset(): void {
    this.stage = ENV_IDLE;
    this.value = 0;
  }

  /**
   * Triggers attack. If `retriggerFromCurrent` is true (default), starts from the
   * current envelope level to avoid clicks when voice-stealing or legato-retriggering.
   */
  public trigger(retriggerFromCurrent = true): void {
    if (!retriggerFromCurrent) {
      this.value = 0;
    }
    this.stage = ENV_ATTACK;
  }

  public release(): void {
    if (this.stage !== ENV_IDLE) {
      this.stage = ENV_RELEASE;
    }
  }

  private calcCoeff(seconds: number, ratio = 4.60517018599): number {
    // ratio = ln(100) ≈ 4.605 so target settles to 99% in `seconds`
    const s = Math.max(0.0005, Math.min(20, Number.isFinite(seconds) ? seconds : 0.05));
    return 1 - Math.exp(-ratio / (s * this.sampleRate));
  }

  public process(attackSec: number, decaySec: number, sustainLevel: number, releaseSec: number): number {
    if (this.stage === ENV_IDLE) return 0;

    const sus = sustainLevel < 0 ? 0 : sustainLevel > 1 ? 1 : sustainLevel;

    if (this.stage === ENV_ATTACK) {
      if (attackSec !== this.lastAttack) {
        this.lastAttack = attackSec;
        // RC overshoot target = 1.25 for punchy exponential curve
        this.attackCoeff = this.calcCoeff(attackSec, 1.60943791243);
      }
      this.value += (1.25 - this.value) * this.attackCoeff;
      if (this.value >= 1) {
        this.value = 1;
        this.stage = ENV_DECAY;
      }
      return this.value;
    }

    if (this.stage === ENV_DECAY) {
      if (decaySec !== this.lastDecay) {
        this.lastDecay = decaySec;
        this.decayCoeff = this.calcCoeff(decaySec, 5.29831736655);
      }
      this.value += (sus - this.value) * this.decayCoeff;
      if (Math.abs(this.value - sus) < 0.0005) {
        this.value = sus;
        this.stage = sus <= 0.0001 ? ENV_IDLE : ENV_SUSTAIN;
        if (this.stage === ENV_IDLE) this.value = 0;
      }
      return this.value;
    }

    if (this.stage === ENV_SUSTAIN) {
      this.value += (sus - this.value) * 0.01;
      return this.value;
    }

    // ENV_RELEASE
    if (releaseSec !== this.lastRelease) {
      this.lastRelease = releaseSec;
      this.releaseCoeff = this.calcCoeff(releaseSec, 6.21460809842);
    }
    this.value += (0 - this.value) * this.releaseCoeff;
    if (this.value < 0.00015) {
      this.value = 0;
      this.stage = ENV_IDLE;
    }
    return this.value;
  }
}

/**
 * Simple bipolar pitch envelope (Start -> Attack -> Peak -> Decay -> 0).
 * Outputs normalized value in [-1, 1] scaled by caller depth in semitones.
 */
export class PitchEnvelope {
  private readonly sampleRate: number;
  private stage = 0; // 0 idle, 1 attack, 2 decay
  private value = 0;

  constructor(sampleRate: number) {
    this.sampleRate = Number.isFinite(sampleRate) && sampleRate >= 8000 ? sampleRate : 48000;
  }

  public reset(): void {
    this.stage = 0;
    this.value = 0;
  }

  public trigger(startLevel = 1): void {
    this.value = Math.max(-1, Math.min(1, Number.isFinite(startLevel) ? startLevel : 1));
    this.stage = 2; // Start directly at punchy pitch transient and decay to 0
  }

  public process(decaySec: number): number {
    if (this.stage === 0) return 0;
    const s = Math.max(0.002, Math.min(5, Number.isFinite(decaySec) ? decaySec : 0.08));
    const coeff = 1 - Math.exp(-5.0 / (s * this.sampleRate));
    this.value += (0 - this.value) * coeff;
    if (Math.abs(this.value) < 0.0005) {
      this.value = 0;
      this.stage = 0;
    }
    return this.value;
  }
}
