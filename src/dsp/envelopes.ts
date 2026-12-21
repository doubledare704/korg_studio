const ATTACK_TARGET = 1.3;
const ATTACK_LOG = Math.log(ATTACK_TARGET / (ATTACK_TARGET - 1.0)); // ~1.466337
const EXP_99 = 4.60517; // ln(100) for ~99% RC settle

/**
 * ARP 4020 ADSR envelope generator with exponential RC curves,
 * 1.3x snappy attack overshoot target, and rising-edge gate/trigger retriggering.
 * Output range: 0..1 (1.0 === +10 V).
 */
export class AdsrEnvelope {
  private readonly sampleRate: number;
  private stage: 0 | 1 | 2 | 3 | 4 = 0; // 0=idle, 1=attack, 2=decay, 3=sustain, 4=release
  private level = 0;
  private prevGateHigh = false;
  private prevTrigHigh = false;

  private lastAttackSec = -1;
  private lastDecaySec = -1;
  private lastReleaseSec = -1;
  private attackCoeff = 0;
  private decayCoeff = 0;
  private releaseCoeff = 0;
  private readonly sustainSmoothCoeff: number;

  constructor(sampleRate: number) {
    this.sampleRate = Number.isFinite(sampleRate) && sampleRate > 0 ? sampleRate : 48000;
    this.sustainSmoothCoeff = 1 - Math.exp(-1 / (0.004 * this.sampleRate));
  }

  public reset(): void {
    this.stage = 0;
    this.level = 0;
    this.prevGateHigh = false;
    this.prevTrigHigh = false;
  }

  private updateAttack(attackSec: number): void {
    const a = Number.isFinite(attackSec) && attackSec > 0.0002 ? attackSec : 0.0002;
    if (a !== this.lastAttackSec) {
      this.lastAttackSec = a;
      this.attackCoeff = 1 - Math.exp(-ATTACK_LOG / (a * this.sampleRate));
    }
  }

  private updateDecay(decaySec: number): void {
    const d = Number.isFinite(decaySec) && decaySec > 0.0005 ? decaySec : 0.0005;
    if (d !== this.lastDecaySec) {
      this.lastDecaySec = d;
      this.decayCoeff = 1 - Math.exp(-EXP_99 / (d * this.sampleRate));
    }
  }

  private updateRelease(releaseSec: number): void {
    const r = Number.isFinite(releaseSec) && releaseSec > 0.0005 ? releaseSec : 0.0005;
    if (r !== this.lastReleaseSec) {
      this.lastReleaseSec = r;
      this.releaseCoeff = 1 - Math.exp(-EXP_99 / (r * this.sampleRate));
    }
  }

  public process(
    gate: number,
    trig: number,
    attackSec: number,
    decaySec: number,
    sustain: number,
    releaseSec: number,
  ): number {
    const gateHigh = gate > 0.5;
    const trigHigh = trig > 0.5;
    const gateRise = gateHigh && !this.prevGateHigh;
    const trigRise = trigHigh && !this.prevTrigHigh;
    this.prevGateHigh = gateHigh;
    this.prevTrigHigh = trigHigh;

    const sus = Number.isFinite(sustain) ? (sustain < 0 ? 0 : sustain > 1 ? 1 : sustain) : 0;

    if (trigRise || (gateRise && this.stage !== 1)) {
      this.stage = 1;
    } else if (!gateHigh && this.stage !== 0 && this.stage !== 4) {
      this.stage = 4;
    }

    switch (this.stage) {
      case 1: {
        this.updateAttack(attackSec);
        this.level += (ATTACK_TARGET - this.level) * this.attackCoeff;
        if (this.level >= 1) {
          this.level = 1;
          this.stage = gateHigh ? 2 : 4;
        }
        break;
      }
      case 2: {
        this.updateDecay(decaySec);
        this.level += (sus - this.level) * this.decayCoeff;
        if (Math.abs(this.level - sus) < 1e-4) {
          this.level = sus;
          this.stage = 3;
        }
        break;
      }
      case 3: {
        this.level += (sus - this.level) * this.sustainSmoothCoeff;
        break;
      }
      case 4: {
        this.updateRelease(releaseSec);
        this.level -= this.level * this.releaseCoeff;
        if (this.level < 1e-4) {
          this.level = 0;
          this.stage = 0;
        }
        break;
      }
      default:
        this.level = 0;
        break;
    }

    return this.level;
  }
}

/**
 * ARP 2600 Attack-Release envelope generator with fast snappy 1.3x RC attack
 * and exponential release. Output range: 0..1 (1.0 === +10 V).
 */
export class ArEnvelope {
  private readonly sampleRate: number;
  private stage: 0 | 1 | 2 = 0; // 0=idle, 1=attack, 2=release
  private level = 0;

  private lastAttackSec = -1;
  private lastReleaseSec = -1;
  private attackCoeff = 0;
  private releaseCoeff = 0;

  constructor(sampleRate: number) {
    this.sampleRate = Number.isFinite(sampleRate) && sampleRate > 0 ? sampleRate : 48000;
  }

  public reset(): void {
    this.stage = 0;
    this.level = 0;
  }

  public process(gate: number, attackSec: number, releaseSec: number): number {
    const gateHigh = gate > 0.5;

    if (gateHigh) {
      if (this.stage === 0 || this.stage === 2) {
        this.stage = 1;
      }
    } else if (this.stage === 1) {
      this.stage = 2;
    }

    if (this.stage === 1) {
      const a = Number.isFinite(attackSec) && attackSec > 0.0002 ? attackSec : 0.0002;
      if (a !== this.lastAttackSec) {
        this.lastAttackSec = a;
        this.attackCoeff = 1 - Math.exp(-ATTACK_LOG / (a * this.sampleRate));
      }
      if (this.level < 1) {
        this.level += (ATTACK_TARGET - this.level) * this.attackCoeff;
        if (this.level >= 1) {
          this.level = 1;
        }
      }
    } else if (this.stage === 2) {
      const r = Number.isFinite(releaseSec) && releaseSec > 0.0005 ? releaseSec : 0.0005;
      if (r !== this.lastReleaseSec) {
        this.lastReleaseSec = r;
        this.releaseCoeff = 1 - Math.exp(-EXP_99 / (r * this.sampleRate));
      }
      this.level -= this.level * this.releaseCoeff;
      if (this.level < 1e-4) {
        this.level = 0;
        this.stage = 0;
      }
    }

    return this.level;
  }
}
