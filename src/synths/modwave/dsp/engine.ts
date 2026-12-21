import { ExpAdsrEnvelope, PitchEnvelope, ENV_IDLE } from '../../../dsp/digital/envelope.ts';
import { DigitalLfo } from '../../../dsp/digital/lfo.ts';
import { DigitalMultimodeFilter } from '../../../dsp/digital/multimode-filter.ts';
import { StereoFxRack, type StereoFxParams } from '../../../dsp/digital/stereo-fx.ts';
import { createModwaveBanks, sampleBank, type WavetableBank } from '../../../dsp/digital/wave-banks.ts';
import { ArpNoiseGenerator } from '../../../dsp/noise.ts';
import { clampParam, createDefaultParams, PARAM_SPECS, type ParamId, type ParamState } from '../shared/params.ts';
import {
  createDefaultMotionLanes,
  MOTION_STEP_COUNT,
  type ModwaveTelemetryFrame,
  type MotionLaneId,
  type MotionLanes,
} from '../shared/messages.ts';

const TAU = Math.PI * 2;
const MAX_VOICES = 16;
const UNISON_PAN_2 = [-0.68, 0.68] as const;
const UNISON_PAN_3 = [-0.82, 0.0, 0.82] as const;
const UNISON_DET_2 = [-0.5, 0.5] as const;
const UNISON_DET_3 = [-1.0, 0.0, 1.0] as const;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Pure real-time wavetable morphing function shared between the DSP engine
 * and the 3D OLED Wavetable Morph Ribbon display so visuals match audio 1:1.
 *
 * Morph types:
 *  0 None · 1 Sync · 2 Win Sync · 3 Stretch · 4 Flip · 5 Mirror · 6 Mirr Stretch
 *  7 Narrow · 8 Nar Stretch · 9 Win Narrow · 10 W.NarStretch · 11 FM · 12 AM/Ring
 */
export function sampleMorphedWave(
  bank: WavetableBank,
  framePos: number,
  phase: number,
  morphType: number,
  morphAmt: number,
  modSample = 0,
): number {
  const p = phase - Math.floor(phase);
  const amt = clamp(morphAmt, 0, 1);
  const mt = Math.round(morphType);

  if (amt <= 0.001 || mt === 0) {
    return sampleBank(bank, framePos, p);
  }

  switch (mt) {
    case 1: { // Hard Sync
      const ratio = 1 + amt * 5.0;
      const wp = (p * ratio) % 1;
      return sampleBank(bank, framePos, wp);
    }
    case 2: { // Windowed Sync
      const ratio = 1 + amt * 5.0;
      const wp = (p * ratio) % 1;
      const win = 0.5 - 0.5 * Math.cos(TAU * p);
      const env = 1 - amt * 0.85 + amt * 0.85 * win;
      return sampleBank(bank, framePos, wp) * env;
    }
    case 3: { // Stretch (asymmetric phase bend)
      const exp = Math.pow(2, amt * 2.1);
      const wp = Math.pow(p, exp);
      return sampleBank(bank, framePos, wp);
    }
    case 4: { // Flip (smooth raised-cosine mid-cycle polarity flip)
      const raw = sampleBank(bank, framePos, p);
      const edge = 0.5 - amt * 0.42;
      const dist = Math.abs(p - 0.5);
      const zone = clamp((amt * 0.42 - dist) / 0.04, 0, 1);
      const sign = 1 - 2 * zone * amt;
      return raw * (edge >= 0 ? sign : 1);
    }
    case 5: { // Mirror (symmetrical phase foldback)
      const m = p < 0.5 ? p * 2 : 2 - p * 2;
      const wp = p + (m - p) * amt;
      return sampleBank(bank, framePos, wp);
    }
    case 6: { // Mirror Stretch
      const m = p < 0.5 ? p * 2 : 2 - p * 2;
      const exp = 1 + amt * 2.2;
      const ms = Math.pow(clamp(m, 0, 1), exp);
      const wp = p + (ms - p) * Math.min(1, amt * 1.15);
      return sampleBank(bank, framePos, wp);
    }
    case 7: { // Narrow (cycle compression + hold)
      const width = 1 - amt * 0.82;
      const wp = p < width ? p / width : 0.999;
      return sampleBank(bank, framePos, wp);
    }
    case 8: { // Narrow Stretch
      const width = 1 - amt * 0.78;
      const u = p < width ? p / width : 0.999;
      const wp = Math.pow(u, 1 + amt * 1.9);
      return sampleBank(bank, framePos, wp);
    }
    case 9: { // Windowed Narrow
      const width = 1 - amt * 0.78;
      if (p >= width) return 0;
      const u = p / width;
      const win = 0.5 - 0.5 * Math.cos(TAU * u);
      const s = sampleBank(bank, framePos, u);
      return s * (1 - amt * 0.9 + amt * 0.9 * win);
    }
    case 10: { // Windowed Narrow Stretch
      const width = 1 - amt * 0.76;
      if (p >= width) return 0;
      const u = p / width;
      const wu = Math.pow(u, 1 + amt * 2.0);
      const win = 0.5 - 0.5 * Math.cos(TAU * u);
      return sampleBank(bank, framePos, wu) * (1 - amt * 0.85 + amt * 0.85 * win);
    }
    case 11: { // FM (external modSample + mild self-FM fallback for OLED preview)
      const pm = p + modSample * amt * 0.65;
      return sampleBank(bank, framePos, pm);
    }
    case 12: { // AM / Ring
      const carrier = sampleBank(bank, framePos, p);
      const ring = carrier * (modSample !== 0 ? modSample : Math.sin(TAU * p * 2.0));
      return carrier * (1 - amt * 0.72) + ring * amt * 1.15;
    }
    default:
      return sampleBank(bank, framePos, p);
  }
}

interface Voice {
  note: number;
  targetNote: number;
  currentNote: number;
  velocity: number;
  held: boolean;
  sustained: boolean;
  age: number;
  panSeed: number;
  osc1Phase: Float64Array;
  osc2Phase: Float64Array;
  subPhase: number;
  prevOsc1: number;
  ampEnv: ExpAdsrEnvelope;
  fltEnv: ExpAdsrEnvelope;
  pitchEnv: PitchEnvelope;
  lfo1: DigitalLfo;
  lfo2: DigitalLfo;
  fltL: DigitalMultimodeFilter;
  fltR: DigitalMultimodeFilter;
}

export interface ModwaveEngineTelemetry extends Omit<ModwaveTelemetryFrame, 'type'> {
  readonly scopeL?: Float32Array;
  readonly scopeR?: Float32Array;
}

/**
 * Korg modwave-inspired dual-wavetable synthesizer DSP engine.
 * Zero heap allocations inside processBlock().
 * Independent approximation — NOT Korg firmware or proprietary ROM wavetables.
 */
export class SynthEngine {
  private readonly sampleRate: number;
  private readonly invSampleRate: number;
  private readonly banks: readonly WavetableBank[];
  private readonly voices: Voice[];
  private readonly noise: ArpNoiseGenerator;
  private readonly fx: StereoFxRack;
  private readonly fxParams: StereoFxParams;

  private params: ParamState = createDefaultParams();
  private readonly pitchLane = new Float32Array(MOTION_STEP_COUNT);
  private readonly shapeLane = new Float32Array(MOTION_STEP_COUNT);
  private readonly modLane = new Float32Array(MOTION_STEP_COUNT);

  private noteAgeCounter = 0;
  private pitchBend = 0; // -1..+1 (±2 semitones)
  private modWheel = 0;  // 0..1
  private sustainDown = false;

  // Motion Sequencing 2.0 playhead
  private motionPhase = 0;
  private motionStep = 0;

  // Kaoss Physics simulation state
  private kaossX = 0.5;
  private kaossY = 0.55;
  private kaossVx = 0.34;
  private kaossVy = 0.21;
  private kaossBounceFlash = 0;

  // Telemetry state
  private lastPeak = 0;
  private lastRms = 0;
  private lastActiveVoices = 0;

  constructor(sampleRate: number) {
    const sr = Number.isFinite(sampleRate) && sampleRate >= 8000 && sampleRate <= 384000 ? sampleRate : 48000;
    this.sampleRate = sr;
    this.invSampleRate = 1 / sr;
    this.banks = createModwaveBanks();
    this.noise = new ArpNoiseGenerator(sr);
    this.fx = new StereoFxRack(sr);
    this.fxParams = {
      drive: 0,
      modType: 1,
      modMix: 0.2,
      modRate: 0.5,
      delayTime: 0.34,
      delayFeedback: 0.32,
      delayMix: 0.16,
      reverbSize: 0.62,
      reverbMix: 0.22,
      stereoWidth: 1.1,
    };

    const defLanes = createDefaultMotionLanes();
    this.setMotionLane('pitch', defLanes.pitch);
    this.setMotionLane('shape', defLanes.shape);
    this.setMotionLane('mod', defLanes.mod);

    this.voices = Array.from({ length: MAX_VOICES }, (_, idx) => ({
      note: -1,
      targetNote: 60,
      currentNote: 60,
      velocity: 0,
      held: false,
      sustained: false,
      age: 0,
      panSeed: ((idx % 5) - 2) * 0.08,
      osc1Phase: new Float64Array(3),
      osc2Phase: new Float64Array(3),
      subPhase: 0,
      prevOsc1: 0,
      ampEnv: new ExpAdsrEnvelope(sr),
      fltEnv: new ExpAdsrEnvelope(sr),
      pitchEnv: new PitchEnvelope(sr),
      lfo1: new DigitalLfo(sr, 0x9e3779b9 + idx * 7919),
      lfo2: new DigitalLfo(sr, 0x51a7f319 + idx * 6271),
      fltL: new DigitalMultimodeFilter(sr),
      fltR: new DigitalMultimodeFilter(sr),
    }));
  }

  public getBanks(): readonly WavetableBank[] {
    return this.banks;
  }

  public setParam(id: ParamId, value: number): void {
    this.params[id] = clampParam(id, value);
  }

  public setParams(state: ParamState): void {
    for (const s of PARAM_SPECS) {
      if (state[s.id] !== undefined) {
        this.params[s.id] = clampParam(s.id, state[s.id]);
      }
    }
  }

  public setPitchBend(bipolar: number): void {
    if (Number.isFinite(bipolar)) {
      this.pitchBend = clamp(bipolar, -1, 1);
    }
  }

  public setModWheel(norm: number): void {
    if (Number.isFinite(norm)) {
      this.modWheel = clamp(norm, 0, 1);
    }
  }

  public setSustain(down: boolean): void {
    const next = Boolean(down);
    if (this.sustainDown && !next) {
      for (const v of this.voices) {
        if (v.sustained && !v.held && v.ampEnv.isActive()) {
          v.sustained = false;
          v.ampEnv.release();
          v.fltEnv.release();
        }
      }
    }
    this.sustainDown = next;
  }

  public setKaoss(x: number, y: number, vx?: number, vy?: number, triggerImpulse = false): void {
    if (Number.isFinite(x)) this.kaossX = clamp(x, 0, 1);
    if (Number.isFinite(y)) this.kaossY = clamp(y, 0, 1);
    if (vx !== undefined && Number.isFinite(vx)) this.kaossVx = clamp(vx, -5, 5);
    if (vy !== undefined && Number.isFinite(vy)) this.kaossVy = clamp(vy, -5, 5);
    if (triggerImpulse) {
      this.kaossBounceFlash = Math.min(1, this.kaossBounceFlash + 0.65);
      if (vx === undefined) this.kaossVx = (this.kaossX > 0.5 ? -1 : 1) * 1.15;
      if (vy === undefined) this.kaossVy = 0.92;
    }
  }

  public setMotionLane(lane: MotionLaneId, steps: readonly number[]): void {
    const dst = lane === 'pitch' ? this.pitchLane : lane === 'shape' ? this.shapeLane : this.modLane;
    const min = lane === 'pitch' ? -12 : -1;
    const max = lane === 'pitch' ? 12 : 1;
    for (let i = 0; i < MOTION_STEP_COUNT; i++) {
      const val = steps[i] ?? 0;
      dst[i] = Number.isFinite(val) ? clamp(val, min, max) : 0;
    }
  }

  public setMotionLanes(lanes: MotionLanes): void {
    this.setMotionLane('pitch', lanes.pitch);
    this.setMotionLane('shape', lanes.shape);
    this.setMotionLane('mod', lanes.mod);
  }

  public noteOn(midi: number, velocity = 0.8): void {
    if (!Number.isFinite(midi) || !Number.isFinite(velocity)) return;
    const note = clamp(Math.round(midi), 0, 127);
    const vel = clamp(velocity, 0.01, 1);

    // Pick idle voice first, then oldest matching note, else lowest envelope value
    let chosen: Voice | null = null;
    for (const v of this.voices) {
      if (v.note === note && v.ampEnv.isActive()) {
        chosen = v;
        break;
      }
    }
    if (!chosen) {
      for (const v of this.voices) {
        if (!v.ampEnv.isActive()) {
          chosen = v;
          break;
        }
      }
    }
    if (!chosen) {
      let bestEnv = 2;
      let bestAge = Infinity;
      for (const v of this.voices) {
        const val = v.ampEnv.getValue();
        if (val < bestEnv - 0.01 || (Math.abs(val - bestEnv) <= 0.01 && v.age < bestAge)) {
          bestEnv = val;
          bestAge = v.age;
          chosen = v;
        }
      }
    }
    if (!chosen) return;

    const wasActive = chosen.ampEnv.isActive();
    const hadAnyActive = this.voices.some((v) => v.ampEnv.isActive());

    if (!hadAnyActive) {
      this.motionPhase = 0;
      this.motionStep = 0;
    }

    chosen.note = note;
    chosen.targetNote = note;
    if (!wasActive || this.params.portamento < 0.002) {
      chosen.currentNote = note;
    }
    chosen.velocity = vel;
    chosen.held = true;
    chosen.sustained = false;
    chosen.age = ++this.noteAgeCounter;
    if (!wasActive) {
      // Spread initial unison phases slightly for lush analog feel without comb pop
      chosen.osc1Phase[0] = 0;
      chosen.osc1Phase[1] = 0.27;
      chosen.osc1Phase[2] = 0.61;
      chosen.osc2Phase[0] = 0.13;
      chosen.osc2Phase[1] = 0.49;
      chosen.osc2Phase[2] = 0.83;
      chosen.subPhase = 0;
      chosen.prevOsc1 = 0;
      chosen.fltL.reset();
      chosen.fltR.reset();
      chosen.lfo1.reset(false);
      chosen.lfo2.reset(false);
    }
    chosen.ampEnv.trigger(wasActive);
    chosen.fltEnv.trigger(wasActive);
    chosen.pitchEnv.trigger(1);

    // Gently keep Kaoss ball alive if gravity/bounce are active and ball came to rest
    if (this.params.kaossEnabled >= 0.5 && this.params.kaossGravity > 0.2 && this.params.kaossBounce > 0.5) {
      const speed = Math.hypot(this.kaossVx, this.kaossVy);
      if (speed < 0.05) {
        const dir = (note % 2 === 0 ? 1 : -1) * 0.52;
        this.kaossVx = dir;
        this.kaossVy = 0.48;
      }
    }
  }

  public noteOff(midi: number): void {
    if (!Number.isFinite(midi)) return;
    const note = clamp(Math.round(midi), 0, 127);
    for (const v of this.voices) {
      if (v.note === note && v.ampEnv.isActive()) {
        v.held = false;
        if (this.sustainDown) {
          v.sustained = true;
        } else {
          v.ampEnv.release();
          v.fltEnv.release();
        }
      }
    }
  }

  public allNotesOff(): void {
    this.sustainDown = false;
    for (const v of this.voices) {
      v.held = false;
      v.sustained = false;
      v.ampEnv.release();
      v.fltEnv.release();
    }
  }

  public panic(): void {
    this.sustainDown = false;
    this.fx.reset();
    this.noise.reset();
    this.kaossBounceFlash = 0;
    this.lastActiveVoices = 0;
    this.lastPeak = 0;
    this.lastRms = 0;
    for (const v of this.voices) {
      v.note = -1;
      v.held = false;
      v.sustained = false;
      v.ampEnv.reset();
      v.fltEnv.reset();
      v.pitchEnv.reset();
      v.fltL.reset();
      v.fltR.reset();
    }
  }

  public getTelemetry(): ModwaveEngineTelemetry {
    return {
      peak: this.lastPeak,
      rms: this.lastRms,
      activeVoices: this.lastActiveVoices,
      kaossX: this.kaossX,
      kaossY: this.kaossY,
      kaossBounceFlash: this.kaossBounceFlash,
      motionStep: this.motionStep,
    };
  }

  private sampleLane(lane: Float32Array, stepLen: number, smooth: number): number {
    const s0 = Math.floor(this.motionPhase) % stepLen;
    const v0 = lane[s0] ?? 0;
    if (smooth <= 0.01 || stepLen <= 1) return v0;
    const frac = this.motionPhase - Math.floor(this.motionPhase);
    const s1 = (s0 + 1) % stepLen;
    const v1 = lane[s1] ?? 0;
    const blendStart = 1 - smooth;
    if (frac <= blendStart) return v0;
    const t = (frac - blendStart) / Math.max(1e-4, smooth);
    const ease = 0.5 - 0.5 * Math.cos(Math.PI * t);
    return v0 + (v1 - v0) * ease;
  }

  private stepKaossPhysics(dt: number): void {
    const p = this.params;
    this.kaossBounceFlash *= Math.exp(-dt * 6.5);
    if (this.kaossBounceFlash < 0.002) this.kaossBounceFlash = 0;

    if (p.kaossEnabled < 0.5) return;

    const tiltRad = (p.kaossTilt * Math.PI) / 180;
    const gravity = p.kaossGravity * 2.15;
    const ax = Math.sin(tiltRad) * gravity;
    const ay = -Math.cos(tiltRad) * gravity;
    const damping = Math.exp(-dt * (0.08 + p.kaossFriction * 4.2));
    const restitution = 0.12 + p.kaossBounce * 0.87;

    this.kaossVx = (this.kaossVx + ax * dt) * damping;
    this.kaossVy = (this.kaossVy + ay * dt) * damping;
    this.kaossVx = clamp(this.kaossVx, -4.5, 4.5);
    this.kaossVy = clamp(this.kaossVy, -4.5, 4.5);

    this.kaossX += this.kaossVx * dt;
    this.kaossY += this.kaossVy * dt;

    let bouncedSpeed = 0;
    if (this.kaossX < 0) {
      this.kaossX = -this.kaossX;
      bouncedSpeed = Math.max(bouncedSpeed, Math.abs(this.kaossVx));
      this.kaossVx = Math.abs(this.kaossVx) * restitution;
    } else if (this.kaossX > 1) {
      this.kaossX = 2 - this.kaossX;
      bouncedSpeed = Math.max(bouncedSpeed, Math.abs(this.kaossVx));
      this.kaossVx = -Math.abs(this.kaossVx) * restitution;
    }
    if (this.kaossY < 0) {
      this.kaossY = -this.kaossY;
      bouncedSpeed = Math.max(bouncedSpeed, Math.abs(this.kaossVy));
      this.kaossVy = Math.abs(this.kaossVy) * restitution;
    } else if (this.kaossY > 1) {
      this.kaossY = 2 - this.kaossY;
      bouncedSpeed = Math.max(bouncedSpeed, Math.abs(this.kaossVy));
      this.kaossVy = -Math.abs(this.kaossVy) * restitution;
    }

    this.kaossX = clamp(this.kaossX, 0, 1);
    this.kaossY = clamp(this.kaossY, 0, 1);

    if (bouncedSpeed > 0.08) {
      this.kaossBounceFlash = Math.min(1, this.kaossBounceFlash + clamp(bouncedSpeed * 0.55, 0.15, 0.9));
    }
  }

  public processBlock(outL: Float32Array, outR: Float32Array): void {
    const count = Math.min(outL.length, outR.length);
    if (outL.length > count) outL.fill(0, count);
    if (outR.length > count) outR.fill(0, count);
    if (count === 0) return;

    const p = this.params;
    const sr = this.sampleRate;
    const invSr = this.invSampleRate;
    const dtBlock = count * invSr;

    // 1. Update Kaoss Physics simulation once per block
    this.stepKaossPhysics(dtBlock);

    // 2. Macro Mod Knobs (bipolar centered at 0.5)
    const mod1 = (p.modKnob1 - 0.5) * 2; // Brightness (cutoff + pos)
    const mod2 = (p.modKnob2 - 0.5) * 2; // Morph (morphAmt + detune)
    const mod3 = (p.modKnob3 - 0.5) * 2; // Motion (motionDepth + lfo1Depth)
    const mod4 = (p.modKnob4 - 0.5) * 2; // Space (delay + reverb)

    // 3. Kaoss Modulation Offsets
    const kActive = p.kaossEnabled >= 0.5 ? p.kaossDepth : 0;
    const kXb = (this.kaossX - 0.5) * 2 * kActive;
    const kYb = (this.kaossY - 0.5) * 2 * kActive;
    const kBounceSpark = this.kaossBounceFlash * kActive * 0.18;

    const kXDest = Math.round(p.kaossXDest);
    const kYDest = Math.round(p.kaossYDest);
    const kCutoffOct = (kXDest === 0 ? kXb * 1.45 : 0) + kBounceSpark;
    const kPosOff = (kXDest === 1 ? kXb * 0.45 : 0) + (kYDest === 1 ? kYb * 0.45 : 0);
    const kMorphOff = (kXDest === 2 ? kXb * 0.65 : 0) + (kYDest === 2 ? kYb * 0.65 : 0);
    const kDetuneOff = kXDest === 3 ? kXb * 26 : 0;
    const kResOff = kYDest === 0 ? kYb * 0.35 : 0;
    const kFxOff = kYDest === 3 ? (this.kaossY - 0.35) * kActive * 0.55 : 0;
    const kDriveOff = kYDest === 4 ? this.kaossY * kActive * 0.55 : 0;

    // 4. Advance Motion Sequencing 2.0 master playhead
    const stepLen = Math.max(1, Math.min(MOTION_STEP_COUNT, Math.round(p.motionSteps)));
    const effectiveMotionDepth = clamp(p.motionDepth + mod3 * 0.45, 0, 1);

    const bank1A = this.banks[clamp(Math.round(p.osc1Bank), 0, this.banks.length - 1)]!;
    const bank1B = this.banks[clamp(Math.round(p.osc1BankB), 0, this.banks.length - 1)]!;
    const bank2 = this.banks[clamp(Math.round(p.osc2Bank), 0, this.banks.length - 1)]!;

    const blend = p.blend;
    const oscMix = p.oscMix;
    const osc1Gain = Math.cos(oscMix * Math.PI * 0.5);
    const osc2Gain = Math.sin(oscMix * Math.PI * 0.5);
    const subLevel = p.subLevel;
    const subSq = Math.round(p.subShape) === 1;
    const subDiv = Math.round(p.subOctave) === 1 ? 0.25 : 0.5;
    const noiseLevel = p.noiseLevel;
    const noiseColor = p.noiseColor;
    const morphType = Math.round(p.morphType);
    const unisonN = clamp(Math.round(p.unisonVoices), 1, 3);
    const unisonNorm = 1 / Math.sqrt(unisonN);
    const uniDetCents = p.unisonDetune;
    const filterType = Math.round(p.filterType);
    const filterDriveGain = 1 + clamp(p.filterDrive + kDriveOff, 0, 1.4) * 3.2;
    const filterDriveNorm = 1 / Math.tanh(filterDriveGain * 0.85);
    const filterEnvAmt = p.filterEnvAmt;
    const filterKeyTrack = p.filterKeyTrack;
    const pitchEnvAmt = p.pitchEnvAmt;
    const pitchEnvDecay = p.pitchEnvDecay;
    const velSens = p.velocitySens;
    const lfo1Shape = Math.round(p.lfoShape);
    const lfo1Rate = p.lfoRate;
    const lfo1Depth = clamp(p.lfoDepth + mod3 * 0.35 + this.modWheel * 0.45, 0, 1);
    const lfo1Target = Math.round(p.lfoTarget);
    const lfo2Shape = Math.round(p.lfo2Shape);
    const lfo2Rate = p.lfo2Rate;
    const lfo2Depth = p.lfo2Depth;
    const lfo2Target = Math.round(p.lfo2Target);
    const osc2BaseSemi = p.osc2Octave * 12 + p.osc2Semi + (p.detune + mod2 * 18 + kDetuneOff) * 0.01;
    const bendSemi = this.pitchBend * 2;
    const glideCoeff = p.portamento < 0.002 ? 1 : 1 - Math.exp(-1 / (Math.max(0.003, p.portamento * 0.45) * sr));
    const maxFc = Math.min(18500, sr * 0.43);

    // Pre-update FX struct (zero alloc!)
    this.fxParams.drive = clamp(p.fxDrive + kDriveOff * 0.5, 0, 1);
    this.fxParams.modType = Math.round(p.fxModType);
    this.fxParams.modMix = clamp(p.fxModMix + kFxOff * 0.4, 0, 1);
    this.fxParams.modRate = p.fxModRate;
    this.fxParams.delayTime = p.fxDelayTime;
    this.fxParams.delayFeedback = p.fxDelayFb;
    this.fxParams.delayMix = clamp(p.fxDelayMix + mod4 * 0.35 + kFxOff * 0.65, 0, 1);
    this.fxParams.reverbSize = p.fxRevSize;
    this.fxParams.reverbMix = clamp(p.fxRevMix + mod4 * 0.42 + kFxOff * 0.75, 0, 1);
    this.fxParams.stereoWidth = p.stereoWidth;

    const masterVol = p.volume * 0.58;
    let blockPeak = 0;
    let blockSq = 0;
    let activeCount = 0;

    for (let i = 0; i < count; i++) {
      this.motionPhase += p.motionRate * invSr;
      if (this.motionPhase >= stepLen) {
        this.motionPhase -= Math.floor(this.motionPhase / stepLen) * stepLen;
      }
      const mPitch = this.sampleLane(this.pitchLane, stepLen, p.motionSmooth) * effectiveMotionDepth;
      const mShape = this.sampleLane(this.shapeLane, stepLen, p.motionSmooth) * effectiveMotionDepth;
      const mMod = this.sampleLane(this.modLane, stepLen, p.motionSmooth) * effectiveMotionDepth;

      let sumL = 0;
      let sumR = 0;
      let sampleActive = 0;

      for (let vi = 0; vi < MAX_VOICES; vi++) {
        const v = this.voices[vi]!;
        if (v.ampEnv.getStage() === ENV_IDLE) continue;
        sampleActive++;

        const amp = v.ampEnv.process(p.attack, p.decay, p.sustain, p.release);
        if (v.ampEnv.getStage() === ENV_IDLE) continue;
        const fltE = v.fltEnv.process(p.filterAttack, p.filterDecay, p.filterSustain, p.filterRelease);
        const pEnv = pitchEnvAmt !== 0 ? v.pitchEnv.process(pitchEnvDecay) * pitchEnvAmt : 0;

        const l1 = lfo1Depth > 0.002 ? v.lfo1.process(lfo1Rate, lfo1Shape, 0.02) * lfo1Depth : 0;
        const l2 = lfo2Depth > 0.002 ? v.lfo2.process(lfo2Rate, lfo2Shape, 0.04) * lfo2Depth : 0;

        if (glideCoeff >= 1) {
          v.currentNote = v.targetNote;
        } else {
          v.currentNote += (v.targetNote - v.currentNote) * glideCoeff;
        }

        const lfoPitch = lfo1Target === 1 ? l1 * 1.5 : 0;
        const notePitch = v.currentNote + bendSemi + pEnv + lfoPitch + mPitch;
        const baseFreq = 440 * Math.pow(2, (notePitch - 69) / 12);
        const inc1Base = baseFreq * invSr;
        const inc2Base = baseFreq * Math.pow(2, osc2BaseSemi / 12) * invSr;

        const pos1 = clamp(p.position + mod1 * 0.28 + kPosOff + mShape * 0.65 + (lfo2Target === 0 ? l2 * 0.42 : 0), 0, 1);
        const pos2 = clamp(p.osc2Pos + mod1 * 0.16 + mShape * 0.45 + (lfo2Target === 0 ? l2 * 0.3 : 0), 0, 1);
        const morphAmt = clamp(p.morphAmount + mod2 * 0.55 + kMorphOff + mMod * 0.55 + (lfo2Target === 1 ? l2 * 0.55 : 0), 0, 1);

        let vL = 0;
        let vR = 0;

        for (let u = 0; u < unisonN; u++) {
          const detFactor =
            unisonN === 1
              ? 1
              : unisonN === 2
                ? Math.pow(2, (UNISON_DET_2[u]! * uniDetCents) / 1200)
                : Math.pow(2, (UNISON_DET_3[u]! * uniDetCents) / 1200);
          const pan =
            unisonN === 1
              ? v.panSeed + (lfo2Target === 2 ? l2 * 0.72 : 0)
              : (unisonN === 2 ? UNISON_PAN_2[u]! : UNISON_PAN_3[u]!) + (lfo2Target === 2 ? l2 * 0.4 : 0);
          const panClamped = clamp(pan, -0.95, 0.95);
          const panL = Math.cos((panClamped + 1) * Math.PI * 0.25);
          const panR = Math.sin((panClamped + 1) * Math.PI * 0.25);

          const p1 = v.osc1Phase[u]!;
          const p2 = v.osc2Phase[u]!;

          // FM/AM cross-mod reads Oscillator 1 sample first when morph 11/12 active
          let o1A: number;
          let o1B: number;
          if (morphType === 11) {
            o1A = sampleMorphedWave(bank1A, pos1, p1, 11, morphAmt * 0.42, v.prevOsc1);
            o1B = blend > 0.005 ? sampleMorphedWave(bank1B, pos1, p1, 11, morphAmt * 0.42, v.prevOsc1) : 0;
          } else if (morphType === 12) {
            o1A = sampleMorphedWave(bank1A, pos1, p1, 12, morphAmt * 0.48, 0);
            o1B = blend > 0.005 ? sampleMorphedWave(bank1B, pos1, p1, 12, morphAmt * 0.48, 0) : 0;
          } else {
            o1A = sampleMorphedWave(bank1A, pos1, p1, morphType, morphAmt, 0);
            o1B = blend > 0.005 ? sampleMorphedWave(bank1B, pos1, p1, morphType, morphAmt, 0) : 0;
          }
          const o1 = o1A * (1 - blend) + o1B * blend;
          v.prevOsc1 = o1;

          // Oscillator 2: gets real Osc1 -> Osc2 FM (type 11) or AM/Ring (type 12)
          let o2: number;
          if (morphType === 11) {
            o2 = sampleMorphedWave(bank2, pos2, p2, 11, morphAmt, o1);
          } else if (morphType === 12) {
            o2 = sampleMorphedWave(bank2, pos2, p2, 12, morphAmt, o1);
          } else {
            o2 = sampleBank(bank2, pos2, p2);
          }

          const s = (o1 * osc1Gain + o2 * osc2Gain) * unisonNorm;
          vL += s * panL;
          vR += s * panR;

          let np1 = p1 + inc1Base * detFactor;
          if (np1 >= 1) np1 -= Math.floor(np1);
          v.osc1Phase[u] = np1;

          let np2 = p2 + inc2Base * detFactor;
          if (np2 >= 1) np2 -= Math.floor(np2);
          v.osc2Phase[u] = np2;
        }

        // Sub oscillator + Noise
        if (subLevel > 0.004) {
          const subVal = subSq ? (v.subPhase < 0.5 ? 0.85 : -0.85) : Math.sin(v.subPhase * TAU);
          v.subPhase += inc1Base * subDiv;
          if (v.subPhase >= 1) v.subPhase -= Math.floor(v.subPhase);
          const subSig = subVal * subLevel * 0.65;
          vL += subSig;
          vR += subSig;
        }
        if (noiseLevel > 0.004) {
          const nz = this.noise.process(noiseColor) * noiseLevel * 0.42;
          vL += nz;
          vR += nz;
        }

        // Filter drive saturation
        if (filterDriveGain > 1.05) {
          vL = Math.tanh(vL * filterDriveGain) * filterDriveNorm;
          vR = Math.tanh(vR * filterDriveGain) * filterDriveNorm;
        }

        // Cutoff with mod knob, envelope, LFO 1, Motion mod lane, Kaoss, and key tracking
        const lfoCutOct = lfo1Target === 0 ? l1 * 2.2 : 0;
        const keyOct = ((v.currentNote - 60) / 12) * filterKeyTrack;
        const octOffset =
          mod1 * 2.4 +
          filterEnvAmt * fltE * 4.2 +
          lfoCutOct +
          mMod * 2.3 +
          kCutoffOct +
          keyOct;
        const fc = clamp(p.cutoff * Math.pow(2, octOffset), 22, maxFc);
        const res = clamp(p.resonance + kResOff, 0, 0.96);

        const yL = v.fltL.process(vL, filterType, fc, res);
        const yR = v.fltR.process(vR, filterType, fc, res);

        const velGain = 1 - velSens + velSens * v.velocity;
        const ampLfo = lfo1Target === 2 ? 1 - Math.abs(lfo1Depth) * 0.48 + l1 * 0.48 : 1;
        const gain = amp * velGain * Math.max(0, ampLfo);

        sumL += yL * gain;
        sumR += yR * gain;
      }

      if (sampleActive > activeCount) activeCount = sampleActive;

      // 5. Stereo FX Rack
      this.fx.process(sumL * 0.72, sumR * 0.72, this.fxParams);
      const oL = Math.tanh(this.fx.outL * masterVol) * 0.96;
      const oR = Math.tanh(this.fx.outR * masterVol) * 0.96;
      const safeL = Number.isFinite(oL) ? oL : 0;
      const safeR = Number.isFinite(oR) ? oR : 0;
      outL[i] = safeL;
      outR[i] = safeR;

      const absMax = Math.max(Math.abs(safeL), Math.abs(safeR));
      if (absMax > blockPeak) blockPeak = absMax;
      blockSq += (safeL * safeL + safeR * safeR) * 0.5;
    }

    this.motionStep = Math.floor(this.motionPhase) % stepLen;
    this.lastPeak = blockPeak;
    this.lastRms = Math.sqrt(blockSq / count);
    this.lastActiveVoices = activeCount;
  }
}
