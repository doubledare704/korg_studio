import { egDelaySec, egHoldSec, egTimeSec } from '../shared/scales.ts';

const LN_ATTACK_TARGET = Math.log(1.3 / 0.3); // Reaches 1.0 in attackSec aiming at 1.3
const DECAY_TIME_DIV = 4.6; // ~99% transition in specified time
const SNAP_EPS = 1e-5;

const EG1_IDLE = 0;
const EG1_DELAY = 1;
const EG1_ATTACK = 2;
const EG1_SUSTAIN = 3;
const EG1_RELEASE = 4;

const EG2_IDLE = 0;
const EG2_ATTACK = 1;
const EG2_HOLD = 2;
const EG2_DECAY = 3;
const EG2_SUSTAIN = 4;
const EG2_RELEASE = 5;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Korg MS-20 EG-1 (DAR: Delay, Attack, Release).
 * Waits during delaySec while gate is high, charges exponentially toward 1.3
 * snapping cleanly at 1.0, holds at 1.0 while gate remains high, and releases
 * exponentially to 0 on gate drop.
 */
export class Ms20Eg1 {
  private readonly sampleRate: number;
  private readonly invSampleRate: number;
  private stage: number = EG1_IDLE;
  private level = 0;
  private delayElapsed = 0;
  private prevGate = false;

  constructor(sampleRate: number) {
    const sr = Number.isFinite(sampleRate) && sampleRate > 0 ? sampleRate : 48000;
    this.sampleRate = sr;
    this.invSampleRate = 1 / sr;
  }

  public reset(): void {
    this.stage = EG1_IDLE;
    this.level = 0;
    this.delayElapsed = 0;
    this.prevGate = false;
  }

  public process(
    gate: boolean,
    delayNorm: number,
    attackNorm: number,
    releaseNorm: number,
  ): number {
    const delaySec = egDelaySec(delayNorm);
    const attackSec = egTimeSec(attackNorm);
    const releaseSec = egTimeSec(releaseNorm);

    if (gate && !this.prevGate) {
      this.delayElapsed = 0;
      this.stage = delaySec > 0.0005 ? EG1_DELAY : EG1_ATTACK;
    } else if (!gate && this.prevGate) {
      this.stage = EG1_RELEASE;
    }
    this.prevGate = gate;

    switch (this.stage) {
      case EG1_IDLE:
        this.level = 0;
        break;

      case EG1_DELAY: {
        // Continue decaying smoothly if retriggered mid-release during delay.
        if (this.level > SNAP_EPS) {
          const relTau = Math.max(0.0003, releaseSec / DECAY_TIME_DIV);
          const relCoeff = 1 - Math.exp(-this.invSampleRate / relTau);
          this.level -= this.level * relCoeff;
          if (this.level < SNAP_EPS) this.level = 0;
        }
        this.delayElapsed += this.invSampleRate;
        if (this.delayElapsed >= delaySec) {
          this.stage = EG1_ATTACK;
        }
        break;
      }

      case EG1_ATTACK: {
        const atkTau = Math.max(0.0003, attackSec / LN_ATTACK_TARGET);
        const atkCoeff = 1 - Math.exp(-this.invSampleRate / atkTau);
        this.level += (1.3 - this.level) * atkCoeff;
        if (this.level >= 1.0) {
          this.level = 1.0;
          this.stage = EG1_SUSTAIN;
        }
        break;
      }

      case EG1_SUSTAIN:
        this.level = 1.0;
        break;

      case EG1_RELEASE: {
        const relTau = Math.max(0.0003, releaseSec / DECAY_TIME_DIV);
        const relCoeff = 1 - Math.exp(-this.invSampleRate / relTau);
        this.level -= this.level * relCoeff;
        if (this.level < SNAP_EPS) {
          this.level = 0;
          this.stage = EG1_IDLE;
        }
        break;
      }
    }

    if (!Number.isFinite(this.level)) {
      this.reset();
      return 0;
    }
    return this.level;
  }

  public getSampleRate(): number {
    return this.sampleRate;
  }
}

/**
 * Korg MS-20 EG-2 (HADSR: Hold, Attack, Decay, Sustain, Release).
 * Charges exponentially toward 1.3 snapping at 1.0, holds at peak 1.0 for
 * holdSec while gate is high, decays exponentially to sustain, and releases
 * exponentially to 0 on gate drop.
 */
export class Ms20Eg2 {
  private readonly sampleRate: number;
  private readonly invSampleRate: number;
  private readonly sustainSlewCoeff: number;
  private stage: number = EG2_IDLE;
  private level = 0;
  private holdElapsed = 0;
  private prevGate = false;

  constructor(sampleRate: number) {
    const sr = Number.isFinite(sampleRate) && sampleRate > 0 ? sampleRate : 48000;
    this.sampleRate = sr;
    this.invSampleRate = 1 / sr;
    this.sustainSlewCoeff = 1 - Math.exp(-this.invSampleRate / 0.002);
  }

  public reset(): void {
    this.stage = EG2_IDLE;
    this.level = 0;
    this.holdElapsed = 0;
    this.prevGate = false;
  }

  public process(
    gate: boolean,
    holdNorm: number,
    attackNorm: number,
    decayNorm: number,
    sustainNorm: number,
    releaseNorm: number,
  ): number {
    const holdSec = egHoldSec(holdNorm);
    const attackSec = egTimeSec(attackNorm);
    const decaySec = egTimeSec(decayNorm);
    const sustain = Number.isFinite(sustainNorm) ? clamp01(sustainNorm) : 0;
    const releaseSec = egTimeSec(releaseNorm);

    if (gate && !this.prevGate) {
      this.holdElapsed = 0;
      this.stage = EG2_ATTACK;
    } else if (!gate && this.prevGate) {
      this.stage = EG2_RELEASE;
    }
    this.prevGate = gate;

    switch (this.stage) {
      case EG2_IDLE:
        this.level = 0;
        break;

      case EG2_ATTACK: {
        const atkTau = Math.max(0.0003, attackSec / LN_ATTACK_TARGET);
        const atkCoeff = 1 - Math.exp(-this.invSampleRate / atkTau);
        this.level += (1.3 - this.level) * atkCoeff;
        if (this.level >= 1.0) {
          this.level = 1.0;
          this.holdElapsed = 0;
          this.stage = holdSec > 0.0005 ? EG2_HOLD : EG2_DECAY;
        }
        break;
      }

      case EG2_HOLD: {
        this.level = 1.0;
        this.holdElapsed += this.invSampleRate;
        if (this.holdElapsed >= holdSec) {
          this.stage = EG2_DECAY;
        }
        break;
      }

      case EG2_DECAY: {
        const decTau = Math.max(0.0003, decaySec / DECAY_TIME_DIV);
        const decCoeff = 1 - Math.exp(-this.invSampleRate / decTau);
        this.level += (sustain - this.level) * decCoeff;
        if (Math.abs(this.level - sustain) < SNAP_EPS) {
          this.level = sustain;
          this.stage = EG2_SUSTAIN;
        }
        break;
      }

      case EG2_SUSTAIN: {
        this.level += (sustain - this.level) * this.sustainSlewCoeff;
        break;
      }

      case EG2_RELEASE: {
        const relTau = Math.max(0.0003, releaseSec / DECAY_TIME_DIV);
        const relCoeff = 1 - Math.exp(-this.invSampleRate / relTau);
        this.level -= this.level * relCoeff;
        if (this.level < SNAP_EPS) {
          this.level = 0;
          this.stage = EG2_IDLE;
        }
        break;
      }
    }

    if (!Number.isFinite(this.level)) {
      this.reset();
      return 0;
    }
    return this.level;
  }

  public getSampleRate(): number {
    return this.sampleRate;
  }
}
