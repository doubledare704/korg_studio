import { ExpAdsrEnvelope, PitchEnvelope } from '../../../dsp/digital/envelope.ts';
import { DigitalLfo } from '../../../dsp/digital/lfo.ts';
import { DigitalMultimodeFilter } from '../../../dsp/digital/multimode-filter.ts';
import { StereoFxRack, type StereoFxParams } from '../../../dsp/digital/stereo-fx.ts';
import { ArpNoiseGenerator } from '../../../dsp/noise.ts';
import {
  ALGORITHMS,
  OP_COUNT,
  clampOpConfig,
  createDefaultOperators,
  getAlgorithm,
  type OpConfig,
} from '../shared/algorithms.ts';
import {
  OP_LEVEL_IDS,
  OP_RATIO_IDS,
  PARAM_SPECS,
  clampParam,
  createDefaultParams,
  type ParamId,
  type ParamState,
} from '../shared/params.ts';

const TAU = Math.PI * 2;
const TABLE_SIZE = 2048;
const TABLE_MASK = TABLE_SIZE - 1;
const WAVE_TABLE_COUNT = 19; // 0..18 periodic wavetables; 19..22 are noise modes
const MAX_VOICES = 16;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function normalizeTable(table: Float32Array): Float32Array {
  let peak = 0;
  for (let i = 0; i < table.length; i++) {
    const a = Math.abs(table[i]!);
    if (a > peak) peak = a;
  }
  if (peak > 1e-6) {
    const inv = 1 / peak;
    for (let i = 0; i < table.length; i++) {
      table[i] = table[i]! * inv;
    }
  }
  return table;
}

function buildWavetables(): Float32Array[] {
  const tables: Float32Array[] = [];
  for (let w = 0; w < WAVE_TABLE_COUNT; w++) {
    const t = new Float32Array(TABLE_SIZE);
    for (let i = 0; i < TABLE_SIZE; i++) {
      const p = (i / TABLE_SIZE) * TAU;
      let s = 0;
      switch (w) {
        case 0: // Sine
          s = Math.sin(p);
          break;
        case 1: // Sine 12bit
          s = Math.round(Math.sin(p) * 2047) / 2047;
          break;
        case 2: // Sine 8bit
          s = Math.round(Math.sin(p) * 63) / 63;
          break;
        case 3: // Triangle (band-limited odd harmonics)
          for (let h = 1; h <= 25; h += 2) {
            const sign = ((h - 1) >> 1) & 1 ? -1 : 1;
            s += (sign / (h * h)) * Math.sin(h * p);
          }
          break;
        case 4: // Saw (warm 28 harmonics)
          for (let h = 1; h <= 28; h++) {
            s += (Math.sin(h * p) / h) * (1 - (h - 1) / 36);
          }
          break;
        case 5: // Saw HD (crisp 64 harmonics)
          for (let h = 1; h <= 64; h++) {
            s += Math.sin(h * p) / h;
          }
          break;
        case 6: // Square (warm 27 odd harmonics)
          for (let h = 1; h <= 27; h += 2) {
            s += (Math.sin(h * p) / h) * (1 - (h - 1) / 38);
          }
          break;
        case 7: // Square HD (crisp 63 odd harmonics)
          for (let h = 1; h <= 63; h += 2) {
            s += Math.sin(h * p) / h;
          }
          break;
        case 8: // Add Saw3
          s = Math.sin(p) + 0.5 * Math.sin(2 * p) + 0.333 * Math.sin(3 * p);
          break;
        case 9: // Add Sqr3
          s = Math.sin(p) + 0.333 * Math.sin(3 * p) + 0.2 * Math.sin(5 * p);
          break;
        case 10: // Add Tri3
          s = Math.sin(p) - 0.111 * Math.sin(3 * p) + 0.04 * Math.sin(5 * p);
          break;
        case 11: // Add 12345
          s =
            Math.sin(p) +
            0.8 * Math.sin(2 * p) +
            0.64 * Math.sin(3 * p) +
            0.5 * Math.sin(4 * p) +
            0.38 * Math.sin(5 * p);
          break;
        case 12: // Add 1+2
          s = Math.sin(p) + 0.72 * Math.sin(2 * p);
          break;
        case 13: // Add 1+3
          s = Math.sin(p) + 0.68 * Math.sin(3 * p);
          break;
        case 14: // Add 1+4
          s = Math.sin(p) + 0.64 * Math.sin(4 * p);
          break;
        case 15: // Add 1+5
          s = Math.sin(p) + 0.58 * Math.sin(5 * p);
          break;
        case 16: // Add 1+6
          s = Math.sin(p) + 0.52 * Math.sin(6 * p);
          break;
        case 17: // Add 1+7
          s = Math.sin(p) + 0.48 * Math.sin(7 * p);
          break;
        case 18: // Add 1+8
          s = Math.sin(p) + 0.44 * Math.sin(8 * p);
          break;
        default:
          s = Math.sin(p);
      }
      t[i] = s;
    }
    tables.push(normalizeTable(t));
  }
  return tables;
}

interface Voice {
  active: boolean;
  released: boolean;
  sustained: boolean;
  note: number;
  baseFreq: number;
  velocity: number;
  age: number;
  detuneRatio: number;
  panL: number;
  panR: number;
  ampEnv: ExpAdsrEnvelope;
  fltEnv: ExpAdsrEnvelope;
  pitchEnv: PitchEnvelope;
  opEnv: ExpAdsrEnvelope[];
  phase: Float64Array;
  opOut: Float32Array;
  opPrev: Float32Array;
  fltIc1: Float32Array;
  fltIc2: Float32Array;
  shVal: Float32Array;
  fxHold: Float32Array;
  fxCounter: Int32Array;
  rng: number;
}

export interface OpsixTelemetry {
  peakL: number;
  peakR: number;
  activeVoices: number;
  opLevels: number[];
  algorithm: number;
}

// Independent Altered-FM engine inspired by Korg opsix documentation;
// not Korg firmware or factory SysEx patches.
export class SynthEngine {
  private readonly sampleRate: number;
  private readonly invSr: number;
  private readonly maxFc: number;
  private readonly waves: Float32Array[];
  private readonly voices: Voice[];
  private readonly noiseGen: ArpNoiseGenerator;
  private readonly lfo1: DigitalLfo;
  private readonly lfo2: DigitalLfo;
  private readonly lfo3: DigitalLfo;
  private readonly filterL: DigitalMultimodeFilter;
  private readonly filterR: DigitalMultimodeFilter;
  private readonly fxRack: StereoFxRack;
  private readonly fxParams: StereoFxParams = {
    drive: 0,
    modType: 1,
    modMix: 0.16,
    modRate: 0.65,
    delayTime: 0.32,
    delayFeedback: 0.3,
    delayMix: 0.12,
    reverbSize: 0.62,
    reverbMix: 0.18,
    stereoWidth: 1,
  };

  private params: ParamState = createDefaultParams();
  private operators: OpConfig[] = createDefaultOperators();
  private ageCounter = 1;
  private pitchBend = 0; // -1..1
  private modWheel = 0;  // 0..1
  private sustainDown = false;
  private prevWhite = 0;

  // Pre-allocated scratch / telemetry state (zero alloc in processBlock)
  private readonly opLevelAccum = new Float32Array(OP_COUNT);
  private readonly opLevelSmoothed = new Float32Array(OP_COUNT);
  private readonly opFreqs = new Float64Array(OP_COUNT);
  private readonly opDetuneMult = new Float64Array(OP_COUNT);
  private readonly telemetryOut: OpsixTelemetry = {
    peakL: 0,
    peakR: 0,
    activeVoices: 0,
    opLevels: [0, 0, 0, 0, 0, 0],
    algorithm: 0,
  };
  private peakL = 0;
  private peakR = 0;
  private activeVoiceCount = 0;
  private lastFilterNote = 60;
  private lastFilterEnv = 0;

  constructor(sampleRate: number) {
    this.sampleRate =
      Number.isFinite(sampleRate) && sampleRate >= 8000 && sampleRate <= 384000 ? sampleRate : 48000;
    this.invSr = 1 / this.sampleRate;
    this.maxFc = Math.min(18000, this.sampleRate * 0.42);
    this.waves = buildWavetables();
    this.noiseGen = new ArpNoiseGenerator(this.sampleRate);
    this.lfo1 = new DigitalLfo(this.sampleRate, 0x13579bdf);
    this.lfo2 = new DigitalLfo(this.sampleRate, 0x2468ace1);
    this.lfo3 = new DigitalLfo(this.sampleRate, 0x9e3779b9);
    this.filterL = new DigitalMultimodeFilter(this.sampleRate);
    this.filterR = new DigitalMultimodeFilter(this.sampleRate);
    this.fxRack = new StereoFxRack(this.sampleRate);

    this.voices = Array.from({ length: MAX_VOICES }, (_, idx) => ({
      active: false,
      released: false,
      sustained: false,
      note: -1,
      baseFreq: 440,
      velocity: 0,
      age: 0,
      detuneRatio: 1,
      panL: 0.7071,
      panR: 0.7071,
      ampEnv: new ExpAdsrEnvelope(this.sampleRate),
      fltEnv: new ExpAdsrEnvelope(this.sampleRate),
      pitchEnv: new PitchEnvelope(this.sampleRate),
      opEnv: Array.from({ length: OP_COUNT }, () => new ExpAdsrEnvelope(this.sampleRate)),
      phase: new Float64Array(OP_COUNT),
      opOut: new Float32Array(OP_COUNT),
      opPrev: new Float32Array(OP_COUNT),
      fltIc1: new Float32Array(OP_COUNT),
      fltIc2: new Float32Array(OP_COUNT),
      shVal: new Float32Array(OP_COUNT),
      fxHold: new Float32Array(OP_COUNT),
      fxCounter: new Int32Array(OP_COUNT),
      rng: (0x6d2b79f5 ^ ((idx + 1) * 0x45d9f3b)) >>> 0,
    }));

    this.refreshDetuneCache();
    this.syncParamsFromOperators();
  }

  private refreshDetuneCache(): void {
    for (let op = 0; op < OP_COUNT; op++) {
      this.opDetuneMult[op] = Math.pow(2, this.operators[op]!.detune / 1200);
    }
  }

  private syncParamsFromOperators(): void {
    for (let op = 0; op < OP_COUNT; op++) {
      this.params[OP_RATIO_IDS[op]!] = clampParam(OP_RATIO_IDS[op]!, this.operators[op]!.ratio);
      this.params[OP_LEVEL_IDS[op]!] = clampParam(OP_LEVEL_IDS[op]!, this.operators[op]!.level);
    }
  }

  setParam(id: ParamId, value: number): void {
    const v = clampParam(id, value);
    this.params[id] = v;

    // Mirror quick-mixer ratio/level into OpConfig[0..5]
    for (let op = 0; op < OP_COUNT; op++) {
      if (id === OP_RATIO_IDS[op]) {
        this.operators[op]!.ratio = v;
        return;
      }
      if (id === OP_LEVEL_IDS[op]) {
        this.operators[op]!.level = v;
        return;
      }
    }
  }

  setParams(state: Partial<ParamState>): void {
    for (const s of PARAM_SPECS) {
      const next = state[s.id];
      if (typeof next === 'number' && Number.isFinite(next)) {
        this.setParam(s.id, next);
      }
    }
  }

  setOperator(opIndex: number, partial: Partial<OpConfig>): void {
    const idx = Math.max(0, Math.min(OP_COUNT - 1, Math.round(opIndex)));
    const next = clampOpConfig(partial, this.operators[idx]!);
    this.operators[idx] = next;
    this.opDetuneMult[idx] = Math.pow(2, next.detune / 1200);
    this.params[OP_RATIO_IDS[idx]!] = clampParam(OP_RATIO_IDS[idx]!, next.ratio);
    this.params[OP_LEVEL_IDS[idx]!] = clampParam(OP_LEVEL_IDS[idx]!, next.level);
  }

  setOperators(ops: readonly OpConfig[]): void {
    for (let i = 0; i < OP_COUNT; i++) {
      const src = ops[i];
      if (src) {
        this.setOperator(i, src);
      }
    }
  }

  getOperators(): OpConfig[] {
    return this.operators.map((op) => ({ ...op }));
  }

  setPitchBend(bipolar: number): void {
    this.pitchBend = Number.isFinite(bipolar) ? clamp(bipolar, -1, 1) : 0;
  }

  setModWheel(norm: number): void {
    this.modWheel = Number.isFinite(norm) ? clamp(norm, 0, 1) : 0;
  }

  setSustain(down: boolean): void {
    const wasDown = this.sustainDown;
    this.sustainDown = Boolean(down);
    if (wasDown && !this.sustainDown) {
      for (let i = 0; i < MAX_VOICES; i++) {
        const v = this.voices[i]!;
        if (v.active && v.sustained) {
          v.sustained = false;
          v.released = true;
          v.ampEnv.release();
          v.fltEnv.release();
          for (let op = 0; op < OP_COUNT; op++) v.opEnv[op]!.release();
        }
      }
    }
  }

  private allocateVoice(midi: number): Voice {
    // 1. Free inactive slot
    for (let i = 0; i < MAX_VOICES; i++) {
      const v = this.voices[i]!;
      if (!v.active) return v;
    }
    // 2. Retrigger identical releasing note if present
    for (let i = 0; i < MAX_VOICES; i++) {
      const v = this.voices[i]!;
      if (v.note === midi && v.released) return v;
    }
    // 3. Steal quietest releasing voice
    let best: Voice | null = null;
    let bestScore = Infinity;
    for (let i = 0; i < MAX_VOICES; i++) {
      const v = this.voices[i]!;
      if (v.released) {
        const score = v.ampEnv.getValue();
        if (score < bestScore) {
          bestScore = score;
          best = v;
        }
      }
    }
    if (best) return best;
    // 4. Steal oldest held voice
    let oldest = this.voices[0]!;
    for (let i = 1; i < MAX_VOICES; i++) {
      const v = this.voices[i]!;
      if (v.age < oldest.age) oldest = v;
    }
    return oldest;
  }

  noteOn(midi: number, velocity = 0.85): void {
    if (!Number.isFinite(midi) || !Number.isFinite(velocity)) return;
    const note = Math.max(0, Math.min(127, Math.round(midi)));
    const vel = clamp(velocity, 0.01, 1);
    const unison = Math.max(1, Math.min(3, Math.round(this.params.unisonVoices)));
    const detuneCents = this.params.unisonDetune;
    const baseFreq = 440 * Math.pow(2, (note - 69) / 12);
    const firstActive = this.activeVoiceCount === 0;
    if (firstActive) {
      this.lfo1.reset(false);
    }

    this.lastFilterNote = note;

    for (let u = 0; u < unison; u++) {
      const v = this.allocateVoice(note);
      const isRetrigger = v.active && v.note === note;
      let detuneOffset = 0;
      let pan = 0;
      if (unison === 2) {
        detuneOffset = u === 0 ? -detuneCents * 0.5 : detuneCents * 0.5;
        pan = u === 0 ? -0.68 : 0.68;
      } else if (unison === 3) {
        detuneOffset = u === 0 ? -detuneCents : u === 1 ? 0 : detuneCents;
        pan = u === 0 ? -0.78 : u === 1 ? 0 : 0.78;
      }

      const angle = (pan * 0.5 + 0.5) * (Math.PI * 0.5);
      v.active = true;
      v.released = false;
      v.sustained = false;
      v.note = note;
      v.baseFreq = baseFreq;
      v.velocity = vel;
      v.age = this.ageCounter++;
      v.detuneRatio = Math.pow(2, detuneOffset / 1200);
      v.panL = Math.cos(angle);
      v.panR = Math.sin(angle);

      if (!isRetrigger) {
        v.phase.fill(0);
        v.opOut.fill(0);
        v.opPrev.fill(0);
        v.fltIc1.fill(0);
        v.fltIc2.fill(0);
        v.fxHold.fill(0);
        v.fxCounter.fill(0);
      }

      v.ampEnv.trigger(isRetrigger);
      v.fltEnv.trigger(isRetrigger);
      v.pitchEnv.trigger(1);
      for (let op = 0; op < OP_COUNT; op++) {
        v.opEnv[op]!.trigger(isRetrigger);
      }
    }
  }

  noteOff(midi: number): void {
    const note = Math.max(0, Math.min(127, Math.round(midi)));
    for (let i = 0; i < MAX_VOICES; i++) {
      const v = this.voices[i]!;
      if (!v.active || v.note !== note || v.released) continue;
      if (this.sustainDown) {
        v.sustained = true;
      } else {
        v.released = true;
        v.ampEnv.release();
        v.fltEnv.release();
        for (let op = 0; op < OP_COUNT; op++) v.opEnv[op]!.release();
      }
    }
  }

  allNotesOff(): void {
    for (let i = 0; i < MAX_VOICES; i++) {
      const v = this.voices[i]!;
      v.active = false;
      v.released = false;
      v.sustained = false;
      v.note = -1;
      v.ampEnv.reset();
      v.fltEnv.reset();
      v.pitchEnv.reset();
      v.opOut.fill(0);
      v.opPrev.fill(0);
      v.fltIc1.fill(0);
      v.fltIc2.fill(0);
      for (let op = 0; op < OP_COUNT; op++) v.opEnv[op]!.reset();
    }
    this.activeVoiceCount = 0;
  }

  panic(): void {
    this.sustainDown = false;
    this.pitchBend = 0;
    this.allNotesOff();
    this.filterL.reset();
    this.filterR.reset();
    this.fxRack.reset();
    this.opLevelAccum.fill(0);
    this.opLevelSmoothed.fill(0);
    this.peakL = 0;
    this.peakR = 0;
  }

  getTelemetry(): OpsixTelemetry {
    this.telemetryOut.peakL = this.peakL;
    this.telemetryOut.peakR = this.peakR;
    this.telemetryOut.activeVoices = this.activeVoiceCount;
    this.telemetryOut.algorithm = Math.round(this.params.algorithm);
    for (let op = 0; op < OP_COUNT; op++) {
      this.telemetryOut.opLevels[op] = this.opLevelSmoothed[op]!;
    }
    this.peakL *= 0.85;
    this.peakR *= 0.85;
    return this.telemetryOut;
  }

  private samplePeriodic(waveIdx: number, phase: number): number {
    const tbl = this.waves[waveIdx]!;
    let p = phase - Math.floor(phase);
    if (p < 0) p += 1;
    const pos = p * TABLE_SIZE;
    const i0 = pos | 0;
    const i1 = (i0 + 1) & TABLE_MASK;
    const frac = pos - i0;
    return tbl[i0]! + (tbl[i1]! - tbl[i0]!) * frac;
  }

  private nextVoiceRand(v: Voice): number {
    let x = v.rng;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    v.rng = x >>> 0;
    return (v.rng / 4294967295) * 2 - 1;
  }

  private processOpSvf(
    v: Voice,
    op: number,
    input: number,
    cutoffHz: number,
    resNorm: number,
    bandpassMix: number,
  ): number {
    const fc = clamp(cutoffHz, 35, this.maxFc);
    const g = Math.tan(Math.PI * fc * this.invSr);
    const k = Math.max(0.08, 2 - clamp(resNorm, 0, 0.95) * 1.9);
    const a1 = 1 / (1 + g * (g + k));
    const a2 = g * a1;
    const a3 = g * a2;
    const ic1 = v.fltIc1[op]!;
    const ic2 = v.fltIc2[op]!;
    const v3 = input - ic2;
    const v1 = a1 * ic1 + a2 * v3;
    const v2 = ic2 + a2 * ic1 + a3 * v3;
    const next1 = 2 * v1 - ic1;
    const next2 = 2 * v2 - ic2;
    if (!Number.isFinite(next1) || !Number.isFinite(next2)) {
      v.fltIc1[op] = 0;
      v.fltIc2[op] = 0;
      return 0;
    }
    v.fltIc1[op] = next1;
    v.fltIc2[op] = next2;
    return v2 * (1 - bandpassMix) + v1 * bandpassMix * 1.45;
  }

  processBlock(outL: Float32Array, outR: Float32Array): void {
    const count = Math.min(outL.length, outR.length);
    if (outL.length > count) outL.fill(0, count);
    if (outR.length > count) outR.fill(0, count);
    if (count === 0) return;

    const p = this.params;
    const ops = this.operators;
    const algoIdx = Math.max(0, Math.min(ALGORITHMS.length - 1, Math.round(p.algorithm)));
    const algo = getAlgorithm(algoIdx);
    const evalOrder = algo.evalOrder;
    const modInputs = algo.modInputs;
    const carriers = algo.carriers;
    const carrierCount = carriers.length || 1;
    const carrierNorm = 1 / Math.sqrt(carrierCount);
    const fbSrc = algo.feedbackOp - 1;
    const fbDst = (algo.feedbackTarget ?? algo.feedbackOp) - 1;

    const unison = Math.max(1, Math.min(3, Math.round(p.unisonVoices)));
    const unisonNorm = 1 / Math.sqrt(unison);
    const bendMult = Math.pow(2, (this.pitchBend * 2) / 12);
    const vibSemis = p.lfoDepth * 0.45 + this.modWheel * 1.05;
    const ampVelSens = p.ampVelSens;
    const volGain = p.volume * 0.78 * unisonNorm;

    const fxP = this.fxParams;
    fxP.drive = p.fxDrive;
    fxP.modType = p.fxModType;
    fxP.modMix = p.fxModMix;
    fxP.modRate = p.fxModRate;
    fxP.delayTime = p.fxDelayTime;
    fxP.delayFeedback = p.fxDelayFb;
    fxP.delayMix = p.fxDelayMix;
    fxP.reverbSize = p.fxReverbSize;
    fxP.reverbMix = p.fxReverbMix;
    fxP.stereoWidth = p.stereoWidth;

    const opLevelAccum = this.opLevelAccum;
    opLevelAccum.fill(0);
    const opFreqs = this.opFreqs;
    const opDetuneMult = this.opDetuneMult;
    const invSr = this.invSr;

    let blockPeakL = 0;
    let blockPeakR = 0;
    let activeNow = 0;

    for (let s = 0; s < count; s++) {
      const lfo1Val = this.lfo1.process(p.lfoRate, p.lfo1Shape, 0);
      const lfo2Val = this.lfo2.process(p.lfo2Rate, p.lfo2Shape, 0);
      const lfo3Val = this.lfo3.process(p.lfo3Rate, p.lfo3Shape, 0);

      const pitchLfoMult = vibSemis > 0.001 ? Math.pow(2, (lfo1Val * vibSemis) / 12) : 1;
      const modTremolo = p.lfo3Depth > 0.001 ? 1 + lfo3Val * p.lfo3Depth * 0.65 : 1;
      const whiteNoise = this.noiseGen.process(1.0);
      const pinkNoise = this.noiseGen.process(0.5);
      const blueNoise = clamp((whiteNoise - this.prevWhite) * 0.72, -1, 1);
      this.prevWhite = whiteNoise;

      let busL = 0;
      let busR = 0;
      let maxFltEnv = 0;
      let sampleActiveVoices = 0;

      for (let vi = 0; vi < MAX_VOICES; vi++) {
        const v = this.voices[vi]!;
        if (!v.active) continue;

        const mEnv = v.ampEnv.process(p.attack, p.decay, p.sustain, p.release);
        if (!v.ampEnv.isActive()) {
          v.active = false;
          v.released = false;
          v.sustained = false;
          v.note = -1;
          continue;
        }
        sampleActiveVoices++;

        const fEnv = v.fltEnv.process(p.fltAttack, p.fltDecay, p.fltSustain, p.fltRelease);
        if (fEnv > maxFltEnv) maxFltEnv = fEnv;

        const pEnv = p.pitchEnvAmt !== 0 ? v.pitchEnv.process(p.pitchEnvDecay) : 0;
        const pEnvMult = pEnv !== 0 ? Math.pow(2, (pEnv * p.pitchEnvAmt) / 12) : 1;
        const noteFreq = v.baseFreq * v.detuneRatio * bendMult * pitchLfoMult * pEnvMult;

        // Precompute operator frequencies & advance phases
        for (let op = 0; op < OP_COUNT; op++) {
          const cfg = ops[op]!;
          const f = cfg.fixedMode === 1 ? cfg.fixedHz * opDetuneMult[op]! : noteFreq * cfg.ratio * opDetuneMult[op]!;
          opFreqs[op] = clamp(f, 0.5, this.sampleRate * 0.45);
        }

        const velAmp = 1 - ampVelSens + ampVelSens * v.velocity;
        const opOut = v.opOut;
        const opPrev = v.opPrev;
        const phaseArr = v.phase;

        // Evaluate operators in topological order
        for (let orderIdx = 0; orderIdx < OP_COUNT; orderIdx++) {
          const op = evalOrder[orderIdx]!;
          const cfg = ops[op]!;
          const oe = v.opEnv[op]!.process(cfg.attack, cfg.decay, cfg.sustain, cfg.release);

          if (cfg.mute || oe <= 1e-6) {
            opOut[op] = 0;
            // Keep phase advancing smoothly so unmuting has no jump
            phaseArr[op] = (phaseArr[op]! + opFreqs[op]! * invSr) % 1;
            continue;
          }

          const inc = opFreqs[op]! * invSr;
          const prevPh = phaseArr[op]!;
          const nextPh = prevPh + inc;
          const wrapped = nextPh >= 1;
          const curPh = wrapped ? nextPh - Math.floor(nextPh) : nextPh;
          phaseArr[op] = curPh;
          if (wrapped) {
            v.shVal[op] = this.nextVoiceRand(v);
          }

          const incoming = modInputs[op]!;
          const hasMod = incoming.length > 0;
          let modSum = 0;
          for (let mi = 0; mi < incoming.length; mi++) {
            modSum += opOut[incoming[mi]!]!;
          }

          let fbIn = 0;
          if (op === fbDst) {
            fbIn = opPrev[fbSrc]! * ops[fbSrc]!.feedback;
          } else if (cfg.feedback > 0.001 && cfg.mode !== 2 && cfg.mode !== 3 && cfg.mode !== 5) {
            // Subtle local self-feedback on non-routed ops for Filter/FM/WF richness
            fbIn = opPrev[op]! * cfg.feedback * 0.35;
          }

          const velOp = 1 - cfg.velSens + cfg.velSens * v.velocity;
          const effLevel = cfg.level * velOp;
          const waveIdx = cfg.wave;
          let sig = 0;

          if (cfg.mode === 0) {
            // 0: FM (Phase Modulation + Feedback)
            const pmPhase = curPh + modSum * 0.58 * modTremolo + fbIn * 0.44;
            if (waveIdx < WAVE_TABLE_COUNT) {
              sig = this.samplePeriodic(waveIdx, pmPhase);
            } else if (waveIdx === 19) {
              sig = v.shVal[op]!;
            } else if (waveIdx === 20) {
              sig = whiteNoise;
            } else if (waveIdx === 21) {
              sig = pinkNoise;
            } else {
              sig = blueNoise;
            }
            sig *= oe * effLevel;
          } else {
            // Raw oscillator sample for Altered modes (1..5)
            const oscPh = curPh + fbIn * 0.25;
            let oscVal = 0;
            if (waveIdx < WAVE_TABLE_COUNT) {
              oscVal = this.samplePeriodic(waveIdx, oscPh);
            } else if (waveIdx === 19) {
              oscVal = v.shVal[op]!;
            } else if (waveIdx === 20) {
              oscVal = whiteNoise;
            } else if (waveIdx === 21) {
              oscVal = pinkNoise;
            } else {
              oscVal = blueNoise;
            }

            if (cfg.mode === 1) {
              // 1: Ring Mod (osc * mod with dry/wet feedback control)
              if (hasMod) {
                const dryBlend = cfg.feedback * 0.45;
                sig = oscVal * (dryBlend + modSum * 1.95 * modTremolo);
              } else {
                sig = oscVal * (0.42 + 0.78 * Math.abs(opPrev[op]! + cfg.feedback * 0.5));
              }
              sig = Math.tanh(sig * 1.2) * oe * effLevel;
            } else if (cfg.mode === 2) {
              // 2: Filter (per-op resonant TPT SVF)
              const fc = opFreqs[op]! * (0.65 + effLevel * 7.5);
              const filterIn = hasMod ? modSum * 1.25 + oscVal * 0.28 : oscVal * 0.95;
              const bpMix = clamp((cfg.ratio - 1) * 0.08, 0, 0.75);
              sig = Math.tanh(this.processOpSvf(v, op, filterIn, fc, cfg.feedback, bpMix) * 1.25) * oe * (0.28 + effLevel * 0.85);
            } else if (cfg.mode === 3) {
              // 3: Filter FM (mod audio-rate sweeps per-op TPT filter cutoff!)
              const baseFc = opFreqs[op]! * (1.1 + effLevel * 4.8);
              const sweep = Math.pow(2, clamp(modSum * (2.2 + cfg.feedback * 2.8) * modTremolo, -4.5, 4.5));
              const filterIn = oscVal * 0.95 + modSum * 0.25 + opPrev[op]! * cfg.feedback * 0.3;
              sig = Math.tanh(this.processOpSvf(v, op, filterIn, baseFc * sweep, clamp(0.25 + cfg.feedback * 0.68, 0, 0.94), 0.22) * 1.35) * oe * (0.3 + effLevel * 0.82);
            } else if (cfg.mode === 4) {
              // 4: Wave Folder (West-Coast multi-stage sine wavefolder)
              const drive = 1 + effLevel * 3.4;
              const foldIn = oscVal * drive + modSum * 1.9 * modTremolo + fbIn * 1.2;
              sig = (Math.sin(foldIn * 2.05) * 0.82 + Math.sin(foldIn * 4.1) * 0.18) * oe * Math.min(1, 0.35 + effLevel * 0.75);
            } else {
              // 5: Effect (Distortion / Bit-decimator / Soft waveshaper)
              const src = hasMod ? modSum * 0.95 + oscVal * 0.55 : oscVal;
              const holdN = Math.max(1, Math.min(24, Math.round(1 + (16 - cfg.ratio) * 0.45 + cfg.feedback * 8)));
              let ctr = v.fxCounter[op]! + 1;
              if (ctr >= holdN) {
                ctr = 0;
                v.fxHold[op] = src;
              }
              v.fxCounter[op] = ctr;
              const crushed = cfg.feedback > 0.08 ? src * (1 - cfg.feedback * 0.65) + v.fxHold[op]! * (cfg.feedback * 0.65) : src;
              const bitSteps = 4 + Math.round((1 - cfg.feedback) * 60);
              const q = Math.round(crushed * bitSteps) / bitSteps;
              const driveGain = 1.2 + effLevel * 5.2 + cfg.feedback * 3.5;
              sig = Math.tanh(q * driveGain) * oe * (0.25 + effLevel * 0.78);
            }
          }

          if (!Number.isFinite(sig)) sig = 0;
          opOut[op] = sig;
          const absSig = Math.abs(sig);
          if (absSig > opLevelAccum[op]!) opLevelAccum[op] = absSig;
        }

        // Copy outputs to opPrev for next sample's feedback / cross-feedback
        for (let op = 0; op < OP_COUNT; op++) {
          opPrev[op] = opOut[op]!;
        }

        // Sum carrier operators
        let carrierMix = 0;
        for (let ci = 0; ci < carriers.length; ci++) {
          carrierMix += opOut[carriers[ci]! - 1]!;
        }
        const voiceSig = carrierMix * carrierNorm * mEnv * velAmp;
        busL += voiceSig * v.panL;
        busR += voiceSig * v.panR;
      }

      activeNow = sampleActiveVoices;
      if (sampleActiveVoices > 0) {
        this.lastFilterEnv += (maxFltEnv - this.lastFilterEnv) * 0.015;
      } else {
        this.lastFilterEnv *= 0.995;
      }

      // Global 11-model stereo filter
      const ktOct = ((this.lastFilterNote - 60) / 12) * p.filterKeyTrack;
      const envOct = this.lastFilterEnv * p.filterEnvAmt * 5.2;
      const lfoOct = lfo2Val * p.lfo2Depth * 3.8;
      const fltCutoff = clamp(p.cutoff * Math.pow(2, ktOct + envOct + lfoOct), 25, this.maxFc);
      const fltL = this.filterL.process(busL, p.filterType, fltCutoff, p.resonance);
      const fltR = this.filterR.process(busR, p.filterType, fltCutoff, p.resonance);

      // Stereo FX Rack (Drive -> Mod FX -> Ping-Pong Delay -> Hall Reverb -> Width)
      this.fxRack.process(fltL * 0.9, fltR * 0.9, fxP);

      const finalL = Math.tanh(this.fxRack.outL * volGain) * 0.96;
      const finalR = Math.tanh(this.fxRack.outR * volGain) * 0.96;
      const safeL = Number.isFinite(finalL) ? finalL : 0;
      const safeR = Number.isFinite(finalR) ? finalR : 0;
      outL[s] = safeL;
      outR[s] = safeR;

      const absL = Math.abs(safeL);
      const absR = Math.abs(safeR);
      if (absL > blockPeakL) blockPeakL = absL;
      if (absR > blockPeakR) blockPeakR = absR;
    }

    this.activeVoiceCount = activeNow;
    if (blockPeakL > this.peakL) this.peakL = blockPeakL;
    if (blockPeakR > this.peakR) this.peakR = blockPeakR;
    for (let op = 0; op < OP_COUNT; op++) {
      const target = opLevelAccum[op]!;
      const prev = this.opLevelSmoothed[op]!;
      this.opLevelSmoothed[op] = target > prev ? target : prev * 0.86 + target * 0.14;
    }
  }
}
