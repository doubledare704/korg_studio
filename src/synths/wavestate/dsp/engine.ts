import { ExpAdsrEnvelope, PitchEnvelope } from '../../../dsp/digital/envelope.ts';
import { DigitalLfo } from '../../../dsp/digital/lfo.ts';
import { DigitalMultimodeFilter } from '../../../dsp/digital/multimode-filter.ts';
import { StereoFxRack, type StereoFxParams } from '../../../dsp/digital/stereo-fx.ts';
import {
  createWavestateInstruments,
  sampleTable,
  type WavestateInstrument,
} from '../../../dsp/digital/wave-banks.ts';
import { ArpNoiseGenerator } from '../../../dsp/noise.ts';
import {
  clampLaneConfig,
  clampLayerConfig,
  clampParam,
  cloneLanes,
  cloneLayers,
  createDefaultLanes,
  createDefaultLayers,
  createDefaultParams,
  INSTRUMENT_COUNT,
  LAYER_COUNT,
  PARAM_SPECS,
  type LaneConfig,
  type LaneName,
  type LayerConfig,
  type ParamId,
  type ParamState,
  type WavestateLanes,
  type WavestateLayers,
} from '../shared/params.ts';
import { computeVectorWeights, quantizeSemitoneToScale } from '../shared/scales.ts';

const TAU = Math.PI * 2;
const VOICE_COUNT = 14;

export interface WavestateTelemetry {
  peak: number;
  rms: number;
  activeVoices: number;
  vectorX: number;
  vectorY: number;
  stepTiming: number;
  stepSample: number;
  stepPitch: number;
  stepShape: number;
  stepGate: number;
  stepMod: number;
}

interface Voice {
  note: number;
  velocity: number;
  frequency: number;
  active: boolean;
  held: boolean;
  sustained: boolean;
  age: number;

  // Per-voice independent Wave Sequencing 2.0 lane playheads
  stepTiming: number;
  stepSample: number;
  stepPitch: number;
  stepShape: number;
  stepGate: number;
  stepSeq: number;
  totalPulses: number;
  stepElapsedSec: number;
  stepDurationSec: number;
  stepActive: boolean; // false if skipped by probability
  stepGateGain: number;

  // Crossfade state for Sample lane
  currSampleInst: number;
  prevSampleInst: number;
  xfadePos: number; // 0 = prev, 1 = curr

  // Oscillator phase per layer (A, B, C, D)
  layerPhase: Float64Array;

  // Per-voice DSP blocks
  ampEnv: ExpAdsrEnvelope;
  filterEnv: ExpAdsrEnvelope;
  pitchEnv: PitchEnvelope;
  filterL: DigitalMultimodeFilter;
  filterR: DigitalMultimodeFilter;
  lfo1: DigitalLfo;
  lfo2: DigitalLfo;
  noise: ArpNoiseGenerator;

  // Smoothed step modulation value
  modSmoothed: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function nextIndexInLoop(curr: number, lane: LaneConfig): number {
  const next = curr + 1;
  if (next > lane.loopEnd || next >= lane.length) {
    return lane.loopStart;
  }
  return next;
}

/**
 * Korg wavestate-inspired Wave Sequencing 2.0 Synthesizer Engine.
 * Independent procedural approximation — NOT Korg firmware or ROM samples.
 * Zero heap allocations inside processBlock().
 */
export class SynthEngine {
  private readonly sampleRate: number;
  private readonly invSr: number;
  private readonly instruments: readonly WavestateInstrument[];
  private readonly voices: Voice[];
  private readonly fx: StereoFxRack;
  private readonly fxParams: StereoFxParams = {
    drive: 0,
    modType: 1,
    modMix: 0.25,
    modRate: 0.65,
    delayTime: 0.36,
    delayFeedback: 0.34,
    delayMix: 0.24,
    reverbSize: 0.68,
    reverbMix: 0.32,
    stereoWidth: 1.12,
  };

  private params: ParamState = createDefaultParams();
  private lanes: WavestateLanes = createDefaultLanes();
  private layers: WavestateLayers = createDefaultLayers();

  // Performance controllers
  private pitchBend = 0; // -1..+1 (±2 semitones)
  private modWheel = 0; // 0..1
  private sustainDown = false;
  private noteAgeCounter = 0;

  // Vector envelope state
  private vecEnvPhase = 0;
  private vecEnvOneShotDone = false;
  private effVecX = 0.5;
  private effVecY = 0.5;
  private readonly vecWeights = new Float32Array(LAYER_COUNT);

  // Master Tilt EQ (1-pole crossover around ~900 Hz)
  private readonly tiltCoeff: number;
  private tiltLpL = 0;
  private tiltLpR = 0;

  // Deterministic PRNG for step probability
  private rng = 0x6d2b79f5;

  // Telemetry state
  private lastVoiceIndex = 0;
  private telemPeak = 0;
  private telemRmsSq = 0;
  private telemSamples = 0;
  private readonly telemetry: WavestateTelemetry = {
    peak: 0,
    rms: 0,
    activeVoices: 0,
    vectorX: 0.5,
    vectorY: 0.5,
    stepTiming: 0,
    stepSample: 0,
    stepPitch: 0,
    stepShape: 0,
    stepGate: 0,
    stepMod: 0,
  };

  constructor(sampleRate: number) {
    this.sampleRate = Number.isFinite(sampleRate) && sampleRate >= 8000 && sampleRate <= 384000 ? sampleRate : 48000;
    this.invSr = 1 / this.sampleRate;
    this.instruments = createWavestateInstruments();
    this.fx = new StereoFxRack(this.sampleRate);
    this.tiltCoeff = 1 - Math.exp((-TAU * 900) / this.sampleRate);

    this.voices = Array.from({ length: VOICE_COUNT }, (_, idx) => ({
      note: -1,
      velocity: 0,
      frequency: 440,
      active: false,
      held: false,
      sustained: false,
      age: 0,

      stepTiming: 0,
      stepSample: 0,
      stepPitch: 0,
      stepShape: 0,
      stepGate: 0,
      stepSeq: 0,
      totalPulses: 0,
      stepElapsedSec: 0,
      stepDurationSec: 0.5,
      stepActive: true,
      stepGateGain: 1,

      currSampleInst: 0,
      prevSampleInst: 0,
      xfadePos: 1,

      layerPhase: new Float64Array(LAYER_COUNT),

      ampEnv: new ExpAdsrEnvelope(this.sampleRate),
      filterEnv: new ExpAdsrEnvelope(this.sampleRate),
      pitchEnv: new PitchEnvelope(this.sampleRate),
      filterL: new DigitalMultimodeFilter(this.sampleRate),
      filterR: new DigitalMultimodeFilter(this.sampleRate),
      lfo1: new DigitalLfo(this.sampleRate, 0x9e3779b9 + idx * 7919),
      lfo2: new DigitalLfo(this.sampleRate, 0x243f6a88 + idx * 104729),
      noise: new ArpNoiseGenerator(this.sampleRate),

      modSmoothed: 0,
    }));

    this.effVecX = this.params.vectorX;
    this.effVecY = this.params.vectorY;
    computeVectorWeights(this.effVecX, this.effVecY, this.params.vectorCurve, this.vecWeights);
  }

  private rand01(): number {
    let x = this.rng;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rng = x >>> 0;
    return this.rng / 4294967295;
  }

  public setParam(id: ParamId, value: number): void {
    this.params[id] = clampParam(id, value);
    if (id === 'vectorX') this.effVecX = this.params.vectorX;
    if (id === 'vectorY') this.effVecY = this.params.vectorY;
  }

  public setParams(state: ParamState): void {
    for (let i = 0; i < PARAM_SPECS.length; i++) {
      const spec = PARAM_SPECS[i]!;
      const raw = state[spec.id];
      if (raw !== undefined) {
        this.params[spec.id] = clampParam(spec.id, raw);
      }
    }
    this.effVecX = this.params.vectorX;
    this.effVecY = this.params.vectorY;
  }

  public setLane(name: LaneName, config: Partial<LaneConfig>): void {
    this.lanes[name] = clampLaneConfig(name, { ...this.lanes[name], ...config });
  }

  public setLanes(lanes: WavestateLanes): void {
    this.lanes = {
      timing: clampLaneConfig('timing', lanes.timing),
      sample: clampLaneConfig('sample', lanes.sample),
      pitch: clampLaneConfig('pitch', lanes.pitch),
      shape: clampLaneConfig('shape', lanes.shape),
      gate: clampLaneConfig('gate', lanes.gate),
      stepSeq: clampLaneConfig('stepSeq', lanes.stepSeq),
    };
  }

  public getLanes(): WavestateLanes {
    return cloneLanes(this.lanes);
  }

  public setLayer(index: number, config: Partial<LayerConfig>): void {
    if (index < 0 || index >= LAYER_COUNT) return;
    const prev = this.layers[index]!;
    this.layers[index] = clampLayerConfig({ ...prev, ...config }, prev.instrument);
  }

  public setLayers(layers: WavestateLayers): void {
    this.layers = [
      clampLayerConfig(layers[0], 0),
      clampLayerConfig(layers[1], 4),
      clampLayerConfig(layers[2], 9),
      clampLayerConfig(layers[3], 15),
    ];
  }

  public getLayers(): WavestateLayers {
    return cloneLayers(this.layers);
  }

  public setVector(x: number, y: number): void {
    this.params.vectorX = clamp(Number.isFinite(x) ? x : 0.5, 0, 1);
    this.params.vectorY = clamp(Number.isFinite(y) ? y : 0.5, 0, 1);
    this.effVecX = this.params.vectorX;
    this.effVecY = this.params.vectorY;
  }

  public setPitchBend(value: number): void {
    this.pitchBend = Number.isFinite(value) ? clamp(value, -1, 1) : 0;
  }

  public setModWheel(value: number): void {
    this.modWheel = Number.isFinite(value) ? clamp(value, 0, 1) : 0;
  }

  public setSustain(down: boolean): void {
    const next = Boolean(down);
    if (this.sustainDown && !next) {
      for (let i = 0; i < VOICE_COUNT; i++) {
        const v = this.voices[i]!;
        if (v.active && v.sustained && !v.held) {
          v.sustained = false;
          v.ampEnv.release();
          v.filterEnv.release();
        }
      }
    }
    this.sustainDown = next;
  }

  public noteOn(midi: number, velocity = 0.85): void {
    if (!Number.isFinite(midi) || !Number.isFinite(velocity)) return;
    const note = Math.max(0, Math.min(127, Math.round(midi)));
    const vel = clamp(velocity, 0.01, 1);

    // Check if any voice is currently sounding (for One-Shot Vector Envelope retrigger)
    let anyHeld = false;
    for (let i = 0; i < VOICE_COUNT; i++) {
      if (this.voices[i]!.active && this.voices[i]!.held) {
        anyHeld = true;
        break;
      }
    }
    if (!anyHeld) {
      this.vecEnvPhase = 0;
      this.vecEnvOneShotDone = false;
    }

    // Re-use same note or pick idle voice; otherwise steal quietest/oldest
    let voiceIdx = -1;
    for (let i = 0; i < VOICE_COUNT; i++) {
      if (this.voices[i]!.active && this.voices[i]!.note === note) {
        voiceIdx = i;
        break;
      }
    }
    if (voiceIdx < 0) {
      for (let i = 0; i < VOICE_COUNT; i++) {
        if (!this.voices[i]!.active) {
          voiceIdx = i;
          break;
        }
      }
    }
    if (voiceIdx < 0) {
      let bestScore = Infinity;
      voiceIdx = 0;
      for (let i = 0; i < VOICE_COUNT; i++) {
        const v = this.voices[i]!;
        const score = v.ampEnv.getValue() * (v.held ? 4 : 1) + v.age * 1e-7;
        if (score < bestScore) {
          bestScore = score;
          voiceIdx = i;
        }
      }
    }

    const v = this.voices[voiceIdx]!;
    const retriggering = v.active;
    v.note = note;
    v.velocity = vel;
    v.frequency = 440 * Math.pow(2, (note - 69) / 12);
    v.active = true;
    v.held = true;
    v.sustained = false;
    v.age = ++this.noteAgeCounter;
    this.lastVoiceIndex = voiceIdx;

    // Reset all 6 Wave Sequence lanes to their own independent loopStart
    v.stepTiming = this.lanes.timing.loopStart;
    v.stepSample = this.lanes.sample.loopStart;
    v.stepPitch = this.lanes.pitch.loopStart;
    v.stepShape = this.lanes.shape.loopStart;
    v.stepGate = this.lanes.gate.loopStart;
    v.stepSeq = this.lanes.stepSeq.loopStart;
    v.totalPulses = 0;
    v.stepElapsedSec = 0;

    const timingMult = this.lanes.timing.steps[v.stepTiming] ?? 1;
    v.stepDurationSec = Math.max(0.02, timingMult / Math.max(0.25, this.params.sequenceRate));
    v.stepActive = this.rollStepProbability(v);
    v.stepGateGain = v.stepActive ? 1 : 0;

    const rawSample = this.lanes.sample.steps[v.stepSample] ?? 0;
    const initInst = (Math.round(rawSample) + Math.round(this.params.sample)) & (INSTRUMENT_COUNT - 1);
    v.currSampleInst = initInst;
    v.prevSampleInst = initInst;
    v.xfadePos = 1;
    v.modSmoothed = this.lanes.stepSeq.steps[v.stepSeq] ?? 0;

    if (!retriggering) {
      v.layerPhase.fill(0);
      v.filterL.reset();
      v.filterR.reset();
    }

    v.ampEnv.trigger(retriggering);
    v.filterEnv.trigger(retriggering);
    const inst = this.instruments[initInst]!;
    v.pitchEnv.trigger(Math.max(0, inst.pitchDecay));
    v.lfo1.reset(true);
    v.lfo2.reset(true);
  }

  public noteOff(midi: number): void {
    if (!Number.isFinite(midi)) return;
    const note = Math.max(0, Math.min(127, Math.round(midi)));
    for (let i = 0; i < VOICE_COUNT; i++) {
      const v = this.voices[i]!;
      if (v.active && v.note === note) {
        v.held = false;
        if (this.sustainDown) {
          v.sustained = true;
        } else {
          v.ampEnv.release();
          v.filterEnv.release();
        }
      }
    }
  }

  public allNotesOff(): void {
    for (let i = 0; i < VOICE_COUNT; i++) {
      const v = this.voices[i]!;
      v.held = false;
      v.sustained = false;
      if (v.active) {
        v.ampEnv.release();
        v.filterEnv.release();
      }
    }
  }

  public panic(): void {
    this.sustainDown = false;
    this.pitchBend = 0;
    this.modWheel = 0;
    this.tiltLpL = 0;
    this.tiltLpR = 0;
    this.fx.reset();
    for (let i = 0; i < VOICE_COUNT; i++) {
      const v = this.voices[i]!;
      v.active = false;
      v.held = false;
      v.sustained = false;
      v.note = -1;
      v.layerPhase.fill(0);
      v.ampEnv.reset();
      v.filterEnv.reset();
      v.pitchEnv.reset();
      v.filterL.reset();
      v.filterR.reset();
    }
  }

  private rollStepProbability(v: Voice): boolean {
    const gProb = this.params.stepProbability;
    const tProb = this.lanes.timing.probability[v.stepTiming] ?? 100;
    const sProb = this.lanes.sample.probability[v.stepSample] ?? 100;
    const combined = (gProb * tProb * sProb) / 10000;
    if (combined >= 99.9) return true;
    if (combined <= 0.1) return false;
    return this.rand01() * 100 <= combined;
  }

  private advanceVoiceStep(v: Voice): void {
    const lanes = this.lanes;
    v.stepElapsedSec -= v.stepDurationSec;
    if (v.stepElapsedSec < 0) v.stepElapsedSec = 0;
    v.totalPulses += 1;

    const resetSteps = Math.round(this.params.masterResetSteps);
    if (resetSteps > 0 && v.totalPulses >= resetSteps) {
      v.totalPulses = 0;
      v.stepTiming = lanes.timing.loopStart;
      v.stepSample = lanes.sample.loopStart;
      v.stepPitch = lanes.pitch.loopStart;
      v.stepShape = lanes.shape.loopStart;
      v.stepGate = lanes.gate.loopStart;
      v.stepSeq = lanes.stepSeq.loopStart;
    } else {
      v.stepTiming = nextIndexInLoop(v.stepTiming, lanes.timing);
      v.stepSample = nextIndexInLoop(v.stepSample, lanes.sample);
      v.stepPitch = nextIndexInLoop(v.stepPitch, lanes.pitch);
      v.stepShape = nextIndexInLoop(v.stepShape, lanes.shape);
      v.stepGate = nextIndexInLoop(v.stepGate, lanes.gate);
      v.stepSeq = nextIndexInLoop(v.stepSeq, lanes.stepSeq);
    }

    const timingMult = lanes.timing.steps[v.stepTiming] ?? 1;
    v.stepDurationSec = Math.max(0.02, timingMult / Math.max(0.25, this.params.sequenceRate));
    v.stepActive = this.rollStepProbability(v);

    if (v.stepActive) {
      v.prevSampleInst = v.currSampleInst;
      const rawSample = lanes.sample.steps[v.stepSample] ?? 0;
      v.currSampleInst = (Math.round(rawSample) + Math.round(this.params.sample)) & (INSTRUMENT_COUNT - 1);
      v.xfadePos = this.params.crossfade <= 0.01 ? 1 : 0;
      const nextInst = this.instruments[v.currSampleInst]!;
      if (nextInst.pitchDecay > 0.01) {
        v.pitchEnv.trigger(nextInst.pitchDecay);
      }
    }
  }

  private sampleInstrument(
    inst: WavestateInstrument,
    phase: number,
    attackBlend: number,
    noiseVal: number,
  ): number {
    const body = sampleTable(inst.table, phase);
    let sig = body;
    if (attackBlend > 0.005) {
      const atk = sampleTable(inst.attackTable, phase);
      sig = body + (atk - body) * attackBlend * 0.68;
    }
    if (inst.noiseBurst > 0.005) {
      // Air Texture sustains breathy noise continuously; others get a punchy onset transient
      const noiseAmt = inst.id === 'ocean-air'
        ? inst.noiseBurst * (0.28 + 0.55 * attackBlend)
        : inst.noiseBurst * attackBlend * 0.58;
      sig += noiseVal * noiseAmt;
    }
    return sig;
  }

  public processBlock(outL: Float32Array, outR: Float32Array): void {
    const count = Math.min(outL.length, outR.length);
    if (outL.length > count) outL.fill(0, count);
    if (outR.length > count) outR.fill(0, count);
    if (count === 0) return;

    const p = this.params;
    const invSr = this.invSr;
    const layers = this.layers;
    const lanes = this.lanes;
    const insts = this.instruments;
    const vecW = this.vecWeights;

    const seqDepth = p.sequenceDepth;
    const xfadeAmt = p.crossfade;
    const scaleIdx = Math.round(p.scaleQuantize);
    const seqTarget = Math.round(p.stepSeqTarget);
    const filterType = Math.round(p.filterType);
    const filterDriveGain = 1 + p.filterDrive * 3.8;
    const filterDriveNorm = p.filterDrive > 0.01 ? 1 / Math.tanh(filterDriveGain * 0.85) : 1;

    // Update FX params in place (zero allocation)
    const fxP = this.fxParams;
    fxP.drive = p.drive;
    fxP.modType = p.modType;
    fxP.modMix = p.modMix;
    fxP.modRate = p.modRate;
    fxP.delayTime = p.delayTime;
    fxP.delayFeedback = p.delayFeedback;
    fxP.delayMix = p.delayMix;
    fxP.reverbSize = p.reverbSize;
    fxP.reverbMix = p.reverbMix;
    fxP.stereoWidth = p.stereoWidth;

    const tiltLowGain = 1 - p.toneTilt * 0.38;
    const tiltHighGain = 1 + p.toneTilt * 0.42;
    const tiltC = this.tiltCoeff;
    const masterGain = p.volume * 0.42;
    const bendRatio = Math.pow(2, (this.pitchBend * 2) / 12);
    const sampleShift = Math.round(p.sample);
    const layer0InstOverride = layers[0].instrument !== Math.round(lanes.sample.steps[0] ?? 0);

    // Precompute layer pitch ratios & pan gains once per block
    const lOct0 = Math.pow(2, layers[0].octave + layers[0].detune / 1200);
    const lOct1 = Math.pow(2, layers[1].octave + layers[1].detune / 1200);
    const lOct2 = Math.pow(2, layers[2].octave + layers[2].detune / 1200);
    const lOct3 = Math.pow(2, layers[3].octave + layers[3].detune / 1200);

    let peakBlock = 0;
    let rmsBlockSq = 0;

    for (let i = 0; i < count; i++) {
      // Advance Vector Envelope (smooth orbit around joystick position)
      let baseVecX = p.vectorX;
      let baseVecY = p.vectorY;
      if (p.vectorEnvDepth > 0.005) {
        const modeOneShot = Math.round(p.vectorEnvMode) === 1;
        if (!(modeOneShot && this.vecEnvOneShotDone)) {
          this.vecEnvPhase += p.vectorEnvRate * invSr;
          if (this.vecEnvPhase >= 1) {
            if (modeOneShot) {
              this.vecEnvPhase = 1;
              this.vecEnvOneShotDone = true;
            } else {
              this.vecEnvPhase -= Math.floor(this.vecEnvPhase);
            }
          }
        }
        const ang = this.vecEnvPhase * TAU;
        const rad = p.vectorEnvDepth * 0.46;
        baseVecX = clamp(baseVecX + Math.sin(ang) * rad, 0, 1);
        baseVecY = clamp(baseVecY - Math.cos(ang * (modeOneShot ? 1 : 0.9999)) * rad * 0.92, 0, 1);
      }

      let sumL = 0;
      let sumR = 0;
      let activeCount = 0;

      for (let vi = 0; vi < VOICE_COUNT; vi++) {
        const v = this.voices[vi]!;
        if (!v.active) continue;

        const amp = v.ampEnv.process(p.attack, p.decay, p.sustain, p.release);
        if (!v.ampEnv.isActive()) {
          v.active = false;
          v.held = false;
          v.sustained = false;
          continue;
        }
        activeCount++;
        const fEnv = v.filterEnv.process(p.filterAttack, p.filterDecay, p.filterSustain, p.filterRelease);
        const pEnv = v.pitchEnv.process(0.065);

        // Advance Wave Sequence 2.0 clock
        v.stepElapsedSec += invSr;
        if (v.stepElapsedSec >= v.stepDurationSec) {
          this.advanceVoiceStep(v);
        }

        const stepFrac = clamp(v.stepElapsedSec / Math.max(0.02, v.stepDurationSec), 0, 1);
        const attackBlend = Math.exp(-v.stepElapsedSec / 0.042);

        // Advance Sample lane crossfade smoothly
        if (v.xfadePos < 1) {
          const xfSec = Math.max(0.004, xfadeAmt * v.stepDurationSec * 0.78);
          v.xfadePos = Math.min(1, v.xfadePos + invSr / xfSec);
        }

        // Shape lane contour (0 pluck -> 0.5 flat -> 1 reverse swell)
        const shapeVal = lanes.shape.steps[v.stepShape] ?? 0.5;
        let shapeGain = 1;
        if (shapeVal < 0.38) {
          const exp = 1.4 + (0.38 - shapeVal) * 7.5;
          shapeGain = Math.pow(1 - stepFrac, exp);
        } else if (shapeVal > 0.62) {
          const exp = 1.1 + (shapeVal - 0.62) * 6.5;
          shapeGain = Math.pow(stepFrac, exp);
        }
        // Subtle 3ms de-click edge smoothing
        if (stepFrac < 0.02) shapeGain *= stepFrac / 0.02;
        const stepEnv = 1 + (shapeGain - 1) * seqDepth;

        // Gate lane chop vs sustain (smoothed to avoid clicks)
        const gateLen = lanes.gate.steps[v.stepGate] ?? 0.85;
        const gateTarget = v.stepActive
          ? (seqDepth < 0.05 || stepFrac <= gateLen ? 1 : 0)
          : 0;
        const gCoeff = gateTarget > v.stepGateGain ? 0.025 : 0.006;
        v.stepGateGain += (gateTarget - v.stepGateGain) * gCoeff;

        // Step Seq modulation smoothed (~3 ms)
        const rawMod = lanes.stepSeq.steps[v.stepSeq] ?? 0;
        v.modSmoothed += (rawMod - v.modSmoothed) * 0.008;
        const modVal = v.modSmoothed * seqDepth;

        // LFO 1 & LFO 2
        const lfo1 = v.lfo1.process(p.lfoRate, p.lfoShape, 0.05);
        const lfo2 = v.lfo2.process(p.lfo2Rate, p.lfo2Shape, 0.08);

        // Vector coordinates for this voice (Joystick + Vector Env + LFO 2 + optional Step Seq)
        let vx = baseVecX + lfo2 * p.lfo2Depth * 0.24;
        let vy = baseVecY - lfo2 * p.lfo2Depth * 0.18;
        if (seqTarget === 1) {
          vx += modVal * 0.36;
          vy -= modVal * 0.28;
        }
        vx = clamp(vx, 0, 1);
        vy = clamp(vy, 0, 1);
        if (vi === this.lastVoiceIndex) {
          this.effVecX = vx;
          this.effVecY = vy;
        }
        computeVectorWeights(vx, vy, p.vectorCurve, vecW);

        // Pitch lane + Fit-to-Scale + Vibrato + Pitch Bend + Step Pitch Transient
        const rawPitchSt = (lanes.pitch.steps[v.stepPitch] ?? 0) * seqDepth;
        const pitchSt = scaleIdx > 0 ? quantizeSemitoneToScale(rawPitchSt, scaleIdx) : rawPitchSt;
        const vibratoSt = lfo1 * (p.lfoPitchAmt * 2 + this.modWheel * 0.45);
        const transientSt = pEnv * 16;
        const baseFreq = v.frequency * bendRatio * Math.pow(2, (pitchSt + vibratoSt + transientSt) / 12);

        const noiseVal = v.noise.process(0.88);
        const currInst = insts[v.currSampleInst]!;
        const prevInst = insts[v.prevSampleInst]!;

        let vL = 0;
        let vR = 0;
        let cutOffSum = 0;
        let weightSum = 0;

        const panMod = (seqTarget === 2 ? modVal * 0.65 : 0) + lfo2 * p.lfo2Depth * 0.2;

        // Layer A (0): Wave Sequence Sample Lane (+ Layer A override blend if changed)
        const octRatios0 = lOct0;
        const octRatios1 = lOct1;
        const octRatios2 = lOct2;
        const octRatios3 = lOct3;

        for (let li = 0; li < LAYER_COUNT; li++) {
          const lay = layers[li]!;
          const w = vecW[li]! * lay.level;
          if (!lay.enabled || w <= 0.002) continue;

          const ratio = li === 0 ? octRatios0 : li === 1 ? octRatios1 : li === 2 ? octRatios2 : octRatios3;
          let ph = v.layerPhase[li]! + baseFreq * ratio * invSr;
          if (ph >= 1) ph -= Math.floor(ph);
          v.layerPhase[li] = ph;

          let s: number;
          if (li === 0) {
            const sCurr = this.sampleInstrument(currInst, ph, attackBlend, noiseVal);
            if (v.xfadePos < 0.999) {
              const sPrev = this.sampleInstrument(prevInst, ph, 0, noiseVal);
              s = sPrev + (sCurr - sPrev) * v.xfadePos;
            } else {
              s = sCurr;
            }
            if (layer0InstOverride && sampleShift === 0) {
              const baseLayInst = insts[lay.instrument]!;
              const sLay = this.sampleInstrument(baseLayInst, ph, attackBlend, noiseVal);
              s = s * 0.6 + sLay * 0.4;
            }
          } else {
            const lInst = insts[lay.instrument]!;
            s = this.sampleInstrument(lInst, ph, attackBlend, noiseVal);
          }

          const pan = clamp(lay.pan + panMod * (li % 2 === 0 ? 1 : -0.7), -1, 1);
          const angle = (pan + 1) * 0.78539816339; // pi/4 * (pan+1)
          const pL = Math.cos(angle);
          const pR = Math.sin(angle);
          const gain = s * w;
          vL += gain * pL;
          vR += gain * pR;
          cutOffSum += lay.cutoffOffset * w;
          weightSum += w;
        }

        // Apply Step Shape & Gate contour
        const voiceEnv = amp * v.velocity * stepEnv * v.stepGateGain;
        if (voiceEnv <= 1e-6) continue;

        if (p.filterDrive > 0.01) {
          vL = Math.tanh(vL * filterDriveGain) * filterDriveNorm;
          vR = Math.tanh(vR * filterDriveGain) * filterDriveNorm;
        }

        // Compute dynamic stereo filter cutoff
        const keyTrackOct = ((v.note - 60) / 12) * p.keyTrack;
        const envOct = fEnv * p.filterEnvAmt * 4.5;
        const lfoOct = lfo1 * p.lfoDepth * 2.5;
        const modOct = seqTarget === 0 ? modVal * 3.0 : 0;
        const layCutOct = weightSum > 0.001 ? (cutOffSum / weightSum) * 2.5 : 0;
        const wheelOct = this.modWheel * 1.4;
        const cutoffHz = clamp(
          p.cutoff * Math.pow(2, keyTrackOct + envOct + lfoOct + modOct + layCutOct + wheelOct),
          28,
          this.sampleRate * 0.43,
        );

        const filtL = v.filterL.process(vL, filterType, cutoffHz, p.resonance);
        const filtR = v.filterR.process(vR, filterType, cutoffHz, p.resonance);
        sumL += filtL * voiceEnv;
        sumR += filtR * voiceEnv;
      }

      // Scale down by poly headroom and send through Stereo FX Rack
      const preL = sumL * masterGain;
      const preR = sumR * masterGain;
      this.fx.process(preL, preR, fxP);
      let finalL = this.fx.outL;
      let finalR = this.fx.outR;

      // Master Tilt EQ
      if (Math.abs(p.toneTilt) > 0.01) {
        this.tiltLpL += tiltC * (finalL - this.tiltLpL);
        this.tiltLpR += tiltC * (finalR - this.tiltLpR);
        const hpL = finalL - this.tiltLpL;
        const hpR = finalR - this.tiltLpR;
        finalL = this.tiltLpL * tiltLowGain + hpL * tiltHighGain;
        finalR = this.tiltLpR * tiltLowGain + hpR * tiltHighGain;
      }

      // Safe limiting (<= 0.96 peak, NaN-proof)
      finalL = Number.isFinite(finalL) ? Math.tanh(finalL * 1.05) * 0.96 : 0;
      finalR = Number.isFinite(finalR) ? Math.tanh(finalR * 1.05) * 0.96 : 0;

      outL[i] = finalL;
      outR[i] = finalR;

      const absPeak = Math.max(Math.abs(finalL), Math.abs(finalR));
      if (absPeak > peakBlock) peakBlock = absPeak;
      rmsBlockSq += 0.5 * (finalL * finalL + finalR * finalR);

      if (i === count - 1) {
        this.telemetry.activeVoices = activeCount;
      }
    }

    // Update running telemetry
    this.telemPeak = Math.max(peakBlock, this.telemPeak * 0.88);
    this.telemRmsSq += rmsBlockSq;
    this.telemSamples += count;
    if (this.telemSamples >= 512) {
      this.telemetry.rms = Math.sqrt(this.telemRmsSq / this.telemSamples);
      this.telemRmsSq = 0;
      this.telemSamples = 0;
    }
    this.telemetry.peak = this.telemPeak;
    this.telemetry.vectorX = this.effVecX;
    this.telemetry.vectorY = this.effVecY;

    const lv = this.voices[this.lastVoiceIndex]!;
    if (lv.active) {
      this.telemetry.stepTiming = lv.stepTiming;
      this.telemetry.stepSample = lv.stepSample;
      this.telemetry.stepPitch = lv.stepPitch;
      this.telemetry.stepShape = lv.stepShape;
      this.telemetry.stepGate = lv.stepGate;
      this.telemetry.stepMod = lv.stepSeq;
    } else {
      this.telemetry.stepTiming = this.lanes.timing.loopStart;
      this.telemetry.stepSample = this.lanes.sample.loopStart;
      this.telemetry.stepPitch = this.lanes.pitch.loopStart;
      this.telemetry.stepShape = this.lanes.shape.loopStart;
      this.telemetry.stepGate = this.lanes.gate.loopStart;
      this.telemetry.stepMod = this.lanes.stepSeq.loopStart;
    }
  }

  public getTelemetry(): WavestateTelemetry {
    return { ...this.telemetry };
  }
}
