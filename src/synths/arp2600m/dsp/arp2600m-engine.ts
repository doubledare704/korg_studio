import {
  ARP2600M_PARAM_COUNT,
  ARP2600M_PARAM_SPECS,
  PARAM_INDEX,
  clampArp2600mParam,
  type Arp2600mParamId,
  type Arp2600mParamState,
} from '../shared/params.ts';
import {
  ARP2600M_JACK_COUNT,
  JACK_BY_ID,
  JACK_INDEX,
  type Arp2600mJackId,
  type Arp2600mPatchCable,
} from '../shared/patch-spec.ts';
import {
  ONE_VOLT_PER_OCT,
  arReleaseSec,
  envAttackSec,
  envDecaySec,
  envReleaseSec,
  lagTimeSec,
  midiToCv,
  modWheelToCv,
  portamentoSec,
  preampGainFactor,
  shClockHz,
  vcoBaseFreq,
  vcoFineSemitones,
  vcoPulseWidth,
  vcfBaseFreq,
  vcfResonanceK,
} from '../shared/scales.ts';
import type { Arp2600mTelemetryFrame } from '../shared/messages.ts';
import { ArpOscillator } from '../../../dsp/oscillator.ts';
import { ArpLadderFilter } from '../../../dsp/ladder-filter.ts';
import { AdsrEnvelope, ArEnvelope } from '../../../dsp/envelopes.ts';
import { ArpNoiseGenerator } from '../../../dsp/noise.ts';
import { SpringReverbTank } from '../../../dsp/spring-reverb.ts';

const TWO_PI = Math.PI * 2;
const MAX_HELD_NOTES = 16;
const MULT_BUS_SENTINEL = -1;
const INITIAL_CABLE_CAP = 128;

// Pre-resolved parameter indices for zero-lookup inner loops
const P_PREAMP_RANGE = PARAM_INDEX.preampRange;
const P_PREAMP_GAIN = PARAM_INDEX.preampGain;
const P_PREAMP_TEST_SOURCE = PARAM_INDEX.preampTestSource;
const P_ENV_FOL_LEVEL = PARAM_INDEX.envFolLevel;

const P_RING_MODE = PARAM_INDEX.ringMode;
const P_RING_IN1 = PARAM_INDEX.ringIn1;
const P_RING_IN2 = PARAM_INDEX.ringIn2;

const P_VCO1_FREQ = PARAM_INDEX.vco1Freq;
const P_VCO1_FINE = PARAM_INDEX.vco1Fine;
const P_VCO1_MODE = PARAM_INDEX.vco1Mode;
const P_VCO1_KBD = PARAM_INDEX.vco1Kbd;
const P_VCO1_FM_SH = PARAM_INDEX.vco1FmSh;
const P_VCO1_FM_ADSR = PARAM_INDEX.vco1FmAdsr;
const P_VCO1_FM_VCO2 = PARAM_INDEX.vco1FmVco2;

const P_VCO2_FREQ = PARAM_INDEX.vco2Freq;
const P_VCO2_FINE = PARAM_INDEX.vco2Fine;
const P_VCO2_MODE = PARAM_INDEX.vco2Mode;
const P_VCO2_KBD = PARAM_INDEX.vco2Kbd;
const P_VCO2_SYNC = PARAM_INDEX.vco2Sync;
const P_VCO2_PW = PARAM_INDEX.vco2Pw;
const P_VCO2_PWM = PARAM_INDEX.vco2Pwm;
const P_VCO2_FM_SH = PARAM_INDEX.vco2FmSh;
const P_VCO2_FM_ADSR = PARAM_INDEX.vco2FmAdsr;
const P_VCO2_FM_VCO1 = PARAM_INDEX.vco2FmVco1;

const P_VCO3_FREQ = PARAM_INDEX.vco3Freq;
const P_VCO3_FINE = PARAM_INDEX.vco3Fine;
const P_VCO3_MODE = PARAM_INDEX.vco3Mode;
const P_VCO3_KBD = PARAM_INDEX.vco3Kbd;
const P_VCO3_PW = PARAM_INDEX.vco3Pw;
const P_VCO3_PWM = PARAM_INDEX.vco3Pwm;
const P_VCO3_FM_SH = PARAM_INDEX.vco3FmSh;
const P_VCO3_FM_ADSR = PARAM_INDEX.vco3FmAdsr;
const P_VCO3_FM_VCO2 = PARAM_INDEX.vco3FmVco2;

const P_VCF_TYPE = PARAM_INDEX.vcfType;
const P_VCF_FREQ = PARAM_INDEX.vcfFreq;
const P_VCF_FINE = PARAM_INDEX.vcfFine;
const P_VCF_RES = PARAM_INDEX.vcfRes;
const P_VCF_IN_RING = PARAM_INDEX.vcfInRing;
const P_VCF_IN_VCO1 = PARAM_INDEX.vcfInVco1;
const P_VCF_IN_VCO2 = PARAM_INDEX.vcfInVco2;
const P_VCF_IN_VCO3 = PARAM_INDEX.vcfInVco3;
const P_VCF_IN_NOISE = PARAM_INDEX.vcfInNoise;
const P_VCF_CV_KBD = PARAM_INDEX.vcfCvKbd;
const P_VCF_CV_ADSR = PARAM_INDEX.vcfCvAdsr;
const P_VCF_CV_VCO2 = PARAM_INDEX.vcfCvVco2;

const P_ADSR_A = PARAM_INDEX.adsrA;
const P_ADSR_D = PARAM_INDEX.adsrD;
const P_ADSR_S = PARAM_INDEX.adsrS;
const P_ADSR_R = PARAM_INDEX.adsrR;

const P_AR_A = PARAM_INDEX.arA;
const P_AR_R = PARAM_INDEX.arR;
const P_AR_TRIG_SRC = PARAM_INDEX.arTrigSrc;

const P_VCA_INIT_GAIN = PARAM_INDEX.vcaInitGain;
const P_VCA_IN1 = PARAM_INDEX.vcaIn1;
const P_VCA_IN2 = PARAM_INDEX.vcaIn2;
const P_VCA_CV_AR = PARAM_INDEX.vcaCvAr;
const P_VCA_CV_ADSR = PARAM_INDEX.vcaCvAdsr;

const P_MIX_IN1 = PARAM_INDEX.mixIn1;
const P_MIX_IN2 = PARAM_INDEX.mixIn2;
const P_MIX_PAN = PARAM_INDEX.mixPan;
const P_REVERB_L = PARAM_INDEX.reverbL;
const P_REVERB_R = PARAM_INDEX.reverbR;
const P_LEFT_SPEAKER_VOL = PARAM_INDEX.leftSpeakerVol;
const P_RIGHT_SPEAKER_VOL = PARAM_INDEX.rightSpeakerVol;
const P_POWER_ON = PARAM_INDEX.powerOn;

const P_NOISE_COLOR = PARAM_INDEX.noiseColor;
const P_NOISE_LEVEL = PARAM_INDEX.noiseLevel;

const P_VP1_IN2 = PARAM_INDEX.vp1In2;
const P_VP1_IN3 = PARAM_INDEX.vp1In3;
const P_VP2_IN1 = PARAM_INDEX.vp2In1;
const P_LAG_TIME = PARAM_INDEX.lagTime;

const P_SH_LEVEL = PARAM_INDEX.shLevel;
const P_SH_CLOCK_RATE = PARAM_INDEX.shClockRate;

const P_KBD_VOICE_MODE = PARAM_INDEX.kbdVoiceMode;
const P_KBD_PORTAMENTO = PARAM_INDEX.kbdPortamento;
const P_KBD_MOD_WHEEL = PARAM_INDEX.kbdModWheel;
const P_KBD_PITCH_BEND = PARAM_INDEX.kbdPitchBend;
const P_KBD_OCTAVE = PARAM_INDEX.kbdOctave;

// Pre-resolved jack indices for zero-lookup inner loops
const J_PRE_IN = JACK_INDEX.pre_in;
const J_PRE_OUT = JACK_INDEX.pre_out;
const J_ENVFOL_OUT = JACK_INDEX.envfol_out;

const J_RING_IN1 = JACK_INDEX.ring_in1;
const J_RING_IN2 = JACK_INDEX.ring_in2;
const J_RING_OUT = JACK_INDEX.ring_out;

const J_VCO1_CV = JACK_INDEX.vco1_cv;
const J_VCO1_FM_SH = JACK_INDEX.vco1_fm_sh;
const J_VCO1_FM_ADSR = JACK_INDEX.vco1_fm_adsr;
const J_VCO1_FM_VCO2 = JACK_INDEX.vco1_fm_vco2;
const J_VCO1_SAW = JACK_INDEX.vco1_saw;
const J_VCO1_SQ = JACK_INDEX.vco1_sq;

const J_VCO2_CV = JACK_INDEX.vco2_cv;
const J_VCO2_FM_SH = JACK_INDEX.vco2_fm_sh;
const J_VCO2_FM_ADSR = JACK_INDEX.vco2_fm_adsr;
const J_VCO2_FM_VCO1 = JACK_INDEX.vco2_fm_vco1;
const J_VCO2_PWM = JACK_INDEX.vco2_pwm;
const J_VCO2_TRI = JACK_INDEX.vco2_tri;
const J_VCO2_SAW = JACK_INDEX.vco2_saw;
const J_VCO2_SINE = JACK_INDEX.vco2_sine;
const J_VCO2_PULSE = JACK_INDEX.vco2_pulse;

const J_VCO3_CV = JACK_INDEX.vco3_cv;
const J_VCO3_FM_SH = JACK_INDEX.vco3_fm_sh;
const J_VCO3_FM_ADSR = JACK_INDEX.vco3_fm_adsr;
const J_VCO3_FM_VCO2 = JACK_INDEX.vco3_fm_vco2;
const J_VCO3_PWM = JACK_INDEX.vco3_pwm;
const J_VCO3_SAW = JACK_INDEX.vco3_saw;
const J_VCO3_PULSE = JACK_INDEX.vco3_pulse;

const J_VCF_IN_RING = JACK_INDEX.vcf_in_ring;
const J_VCF_IN_VCO1 = JACK_INDEX.vcf_in_vco1;
const J_VCF_IN_VCO2 = JACK_INDEX.vcf_in_vco2;
const J_VCF_IN_VCO3 = JACK_INDEX.vcf_in_vco3;
const J_VCF_IN_NOISE = JACK_INDEX.vcf_in_noise;
const J_VCF_CV_KBD = JACK_INDEX.vcf_cv_kbd;
const J_VCF_CV_ADSR = JACK_INDEX.vcf_cv_adsr;
const J_VCF_CV_VCO2 = JACK_INDEX.vcf_cv_vco2;
const J_VCF_OUT = JACK_INDEX.vcf_out;

const J_ADSR_GATE_IN = JACK_INDEX.adsr_gate_in;
const J_ADSR_TRIG_IN = JACK_INDEX.adsr_trig_in;
const J_ADSR_OUT = JACK_INDEX.adsr_out;

const J_AR_GATE_IN = JACK_INDEX.ar_gate_in;
const J_AR_OUT = JACK_INDEX.ar_out;
const J_KBD_GATE_OUT = JACK_INDEX.kbd_gate_out;
const J_KBD_TRIG_OUT = JACK_INDEX.kbd_trig_out;

const J_VCA_IN1 = JACK_INDEX.vca_in1;
const J_VCA_IN2 = JACK_INDEX.vca_in2;
const J_VCA_CV_AR = JACK_INDEX.vca_cv_ar;
const J_VCA_CV_ADSR = JACK_INDEX.vca_cv_adsr;
const J_VCA_OUT = JACK_INDEX.vca_out;

const J_MIX_IN1 = JACK_INDEX.mix_in1;
const J_MIX_IN2 = JACK_INDEX.mix_in2;
const J_REV_IN = JACK_INDEX.rev_in;
const J_REV_OUT = JACK_INDEX.rev_out;
const J_LEFT_IN = JACK_INDEX.left_in;
const J_RIGHT_IN = JACK_INDEX.right_in;
const J_LEFT_OUT = JACK_INDEX.left_out;
const J_RIGHT_OUT = JACK_INDEX.right_out;

const J_KBD_CV1_OUT = JACK_INDEX.kbd_cv1_out;
const J_KBD_CV2_OUT = JACK_INDEX.kbd_cv2_out;
const J_MOD_CV_OUT = JACK_INDEX.mod_cv_out;
const J_MULT_1 = JACK_INDEX.mult_1;
const J_MULT_2 = JACK_INDEX.mult_2;
const J_MULT_3 = JACK_INDEX.mult_3;
const J_MULT_4 = JACK_INDEX.mult_4;

const J_NOISE_OUT = JACK_INDEX.noise_out;

const J_VP1_IN1 = JACK_INDEX.vp1_in1;
const J_VP1_IN2 = JACK_INDEX.vp1_in2;
const J_VP1_IN3 = JACK_INDEX.vp1_in3;
const J_VP1_OUT = JACK_INDEX.vp1_out;
const J_VP2_IN1 = JACK_INDEX.vp2_in1;
const J_VP2_IN2 = JACK_INDEX.vp2_in2;
const J_VP2_OUT = JACK_INDEX.vp2_out;
const J_LAG_IN = JACK_INDEX.lag_in;
const J_LAG_OUT = JACK_INDEX.lag_out;

const J_SH_IN = JACK_INDEX.sh_in;
const J_CLK_OUT = JACK_INDEX.clk_out;
const J_SH_OUT = JACK_INDEX.sh_out;
const J_SH_CLK_IN = JACK_INDEX.sh_clk_in;

const J_ESW_A = JACK_INDEX.esw_a;
const J_ESW_B = JACK_INDEX.esw_b;
const J_ESW_C = JACK_INDEX.esw_c;
const J_ESW_CLK_IN = JACK_INDEX.esw_clk_in;

function isMultJack(id: Arp2600mJackId): boolean {
  return id === 'mult_1' || id === 'mult_2' || id === 'mult_3' || id === 'mult_4';
}

function isEswJack(id: Arp2600mJackId): boolean {
  return id === 'esw_a' || id === 'esw_b' || id === 'esw_c';
}

function isEswInput(id: Arp2600mJackId, mode: 0 | 1): boolean {
  return mode === 0 ? id === 'esw_a' || id === 'esw_b' : id === 'esw_c';
}

function clampFinite(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return 0;
  return value > max ? max : value < min ? min : value;
}

/**
 * Sample-accurate, zero-allocation-in-processBlock TypeScript DSP engine
 * modeling the Korg ARP 2600 M semi-modular synthesizer:
 * - Compact dual-spring reverb tank (`SpringReverbTank(..., 'compact')`)
 * - Front-panel MIDI-to-CV outputs (`kbd_cv1_out`, `kbd_cv2_out`, `mod_cv_out` 0..+7 V)
 * - Envelope follower output level slider (`envFolLevel`)
 * - Independent L/R speaker faders and click-free ON/STANDBY ramp (`powerOn`)
 * Internal voltage standard: 1.0 === 10 V, 0.1 === 1 V/oct.
 */
export class Arp2600mEngine {
  private readonly sampleRate: number;
  private readonly invSampleRate: number;
  private readonly trigSamples: number;

  // Pre-allocated control and patch-bay signal buffers
  private readonly params = new Float32Array(ARP2600M_PARAM_COUNT);
  private readonly jackCurr = new Float32Array(ARP2600M_JACK_COUNT);
  private readonly jackPrev = new Float32Array(ARP2600M_JACK_COUNT);

  // CSR-style patch routing tables (zero allocation inside processBlock)
  private readonly inPatched = new Uint8Array(ARP2600M_JACK_COUNT);
  private readonly dstOffsets = new Int32Array(ARP2600M_JACK_COUNT + 1);
  private dstSources = new Int32Array(INITIAL_CABLE_CAP);
  private multSources = new Int32Array(INITIAL_CABLE_CAP);
  private multSrcCount = 0;

  // Electronic switch mode: 0 = 2->1 mux (A/B -> C), 1 = 1->2 demux (C -> A/B)
  private eswMode: 0 | 1 = 0;
  private eswState: 0 | 1 = 0;
  private prevEswClk = 0;

  // Shared core DSP modules
  private readonly vco1: ArpOscillator;
  private readonly vco2: ArpOscillator;
  private readonly vco3: ArpOscillator;
  private readonly vcf: ArpLadderFilter;
  private readonly adsr: AdsrEnvelope;
  private readonly ar: ArEnvelope;
  private readonly noise: ArpNoiseGenerator;
  private readonly reverb: SpringReverbTank;

  // USB/MIDI controller voice stack (mono last-note / duophonic low-high split)
  private readonly heldNotes = new Int16Array(MAX_HELD_NOTES);
  private heldCount = 0;
  private manualGate = false;
  private trigCounter = 0;
  private targetCvLow = 0.1; // C3 (MIDI 48)
  private targetCvHigh = 0.1;
  private slewCvLow = 0.1;
  private slewCvHigh = 0.1;
  private lastPortaSec = -1;
  private portaCoeff = 1;

  // MOD CV (MIDI CC#01 -> 0..+7 V) and ON/STANDBY click-free smoothing
  private readonly modCvSmoothCoeff: number;
  private modCvSmoothed = 0;
  private readonly powerSmoothCoeff: number;
  private powerGain = 1;

  // Internal clock & S/H
  private clockPhase = 0;
  private clockOn = false;
  private prevShClk = 0;
  private shLatched = 0;

  // Ring modulator AC-coupling DC blockers
  private readonly rmHpCoeff: number;
  private rm1PrevIn = 0;
  private rm1PrevOut = 0;
  private rm2PrevIn = 0;
  private rm2PrevOut = 0;

  // Envelope follower & preamp test source
  private readonly envFolAttackCoeff: number;
  private readonly envFolReleaseCoeff: number;
  private envFol = 0;
  private envFolOut = 0;
  private testBeatPhase = 0;
  private testKickPhase = 0;
  private testSnarePhase = 0;
  private testPulsePhase = 0;
  private testNoiseState = 0x51a7c3d9;
  private testHatHpPrev = 0;

  // Lag processor
  private lagState = 0;
  private lastLagSec = -1;
  private lagCoeff = 1;

  // Telemetry state
  private peakL = 0;
  private peakR = 0;
  private gateOn = false;

  constructor(sampleRate: number) {
    this.sampleRate = Number.isFinite(sampleRate) && sampleRate > 0 ? sampleRate : 48000;
    this.invSampleRate = 1 / this.sampleRate;
    this.trigSamples = Math.max(1, Math.round(this.sampleRate * 0.002));

    for (let i = 0; i < ARP2600M_PARAM_COUNT; i++) {
      const spec = ARP2600M_PARAM_SPECS[i];
      if (spec) this.params[i] = spec.defaultValue;
    }

    this.vco1 = new ArpOscillator(this.sampleRate);
    this.vco2 = new ArpOscillator(this.sampleRate);
    this.vco3 = new ArpOscillator(this.sampleRate);
    this.vcf = new ArpLadderFilter(this.sampleRate);
    this.adsr = new AdsrEnvelope(this.sampleRate);
    this.ar = new ArEnvelope(this.sampleRate);
    this.noise = new ArpNoiseGenerator(this.sampleRate);
    this.reverb = new SpringReverbTank(this.sampleRate, 'compact');

    this.modCvSmoothCoeff = 1 - Math.exp(-1 / (0.005 * this.sampleRate));
    this.powerSmoothCoeff = 1 - Math.exp(-1 / (0.015 * this.sampleRate));
    this.powerGain = (this.params[P_POWER_ON] ?? 1) >= 0.5 ? 1 : 0;

    this.rmHpCoeff = Math.exp((-2 * Math.PI * 16) / this.sampleRate);
    this.envFolAttackCoeff = 1 - Math.exp(-1 / (0.003 * this.sampleRate));
    this.envFolReleaseCoeff = 1 - Math.exp(-1 / (0.065 * this.sampleRate));
  }

  public setParam(id: Arp2600mParamId, value: number): void {
    const idx = PARAM_INDEX[id];
    this.params[idx] = clampArp2600mParam(id, value);
  }

  public setParams(state: Arp2600mParamState): void {
    for (let i = 0; i < ARP2600M_PARAM_COUNT; i++) {
      const spec = ARP2600M_PARAM_SPECS[i];
      if (spec) {
        this.params[i] = clampArp2600mParam(spec.id, state[spec.id]);
      }
    }
  }

  public setCables(cables: Arp2600mPatchCable[]): void {
    // Pass 1: infer electronic switch direction (2->1 mux vs 1->2 demux)
    let multHasOut = false;
    let aOrBHasOut = false;
    let cHasOut = false;
    let aOrBHasMult = false;
    let cHasMult = false;

    for (let i = 0; i < cables.length; i++) {
      const cable = cables[i];
      if (!cable) continue;
      const from = cable.from;
      const to = cable.to;
      if (from === to) continue;

      const fromMult = isMultJack(from);
      const toMult = isMultJack(to);
      if (fromMult && toMult) continue;

      const fromSpec = JACK_BY_ID[from];
      const toSpec = JACK_BY_ID[to];

      if (fromMult && toSpec.dir === 'out') multHasOut = true;
      if (toMult && fromSpec.dir === 'out') multHasOut = true;

      if (from === 'esw_a' || from === 'esw_b') {
        if (toSpec.dir === 'out') aOrBHasOut = true;
        if (toMult) aOrBHasMult = true;
      }
      if (to === 'esw_a' || to === 'esw_b') {
        if (fromSpec.dir === 'out') aOrBHasOut = true;
        if (fromMult) aOrBHasMult = true;
      }
      if (from === 'esw_c') {
        if (toSpec.dir === 'out') cHasOut = true;
        if (toMult) cHasMult = true;
      }
      if (to === 'esw_c') {
        if (fromSpec.dir === 'out') cHasOut = true;
        if (fromMult) cHasMult = true;
      }
    }

    if (aOrBHasOut) {
      this.eswMode = 0;
    } else if (cHasOut) {
      this.eswMode = 1;
    } else if (aOrBHasMult && multHasOut) {
      this.eswMode = 0;
    } else if (cHasMult && multHasOut) {
      this.eswMode = 1;
    } else {
      this.eswMode = 0;
    }

    // Pass 2: collect directed edges into flat CSR tables (allocates only if capacity exceeded)
    const maxEdges = Math.max(INITIAL_CABLE_CAP, cables.length * 2);
    if (this.dstSources.length < maxEdges) {
      this.dstSources = new Int32Array(maxEdges);
    }
    if (this.multSources.length < maxEdges) {
      this.multSources = new Int32Array(maxEdges);
    }

    const counts = new Int32Array(ARP2600M_JACK_COUNT);
    const edgeSrc: number[] = [];
    const edgeDst: number[] = [];
    let multCount = 0;

    for (let i = 0; i < cables.length; i++) {
      const cable = cables[i];
      if (!cable) continue;
      const a = cable.from;
      const b = cable.to;
      if (a === b) continue;

      const aMult = isMultJack(a);
      const bMult = isMultJack(b);
      if (aMult && bMult) continue;

      if (aMult || bMult) {
        const other = aMult ? b : a;
        const otherSpec = JACK_BY_ID[other];
        const otherIdx = JACK_INDEX[other];
        if (otherSpec.dir === 'out') {
          this.multSources[multCount++] = otherIdx;
        } else if (otherSpec.dir === 'in') {
          edgeSrc.push(MULT_BUS_SENTINEL);
          edgeDst.push(otherIdx);
          counts[otherIdx] = (counts[otherIdx] ?? 0) + 1;
        } else if (isEswJack(other)) {
          if (isEswInput(other, this.eswMode)) {
            edgeSrc.push(MULT_BUS_SENTINEL);
            edgeDst.push(otherIdx);
            counts[otherIdx] = (counts[otherIdx] ?? 0) + 1;
          } else {
            this.multSources[multCount++] = otherIdx;
          }
        }
        continue;
      }

      const pair = this.orientCableEdge(a, b);
      if (!pair) continue;
      const [srcIdx, dstIdx] = pair;
      edgeSrc.push(srcIdx);
      edgeDst.push(dstIdx);
      counts[dstIdx] = (counts[dstIdx] ?? 0) + 1;
    }

    this.multSrcCount = multCount;
    this.inPatched.fill(0);
    let offset = 0;
    for (let j = 0; j < ARP2600M_JACK_COUNT; j++) {
      const c = counts[j] ?? 0;
      this.dstOffsets[j] = offset;
      this.inPatched[j] = c > 0 ? 1 : 0;
      offset += c;
    }
    this.dstOffsets[ARP2600M_JACK_COUNT] = offset;

    const writeCursor = new Int32Array(this.dstOffsets);
    for (let e = 0; e < edgeSrc.length; e++) {
      const d = edgeDst[e] ?? 0;
      const pos = writeCursor[d] ?? 0;
      this.dstSources[pos] = edgeSrc[e] ?? 0;
      writeCursor[d] = pos + 1;
    }

    // Clear ESW jacks so mode transitions leave no stale charge
    this.jackCurr[J_ESW_A] = 0;
    this.jackCurr[J_ESW_B] = 0;
    this.jackCurr[J_ESW_C] = 0;
    this.jackPrev[J_ESW_A] = 0;
    this.jackPrev[J_ESW_B] = 0;
    this.jackPrev[J_ESW_C] = 0;
  }

  private orientCableEdge(a: Arp2600mJackId, b: Arp2600mJackId): [number, number] | null {
    const specA = JACK_BY_ID[a];
    const specB = JACK_BY_ID[b];
    if (specA.dir === 'out' && specB.dir === 'out') return null;
    if (specA.dir === 'in' && specB.dir === 'in') return null;

    if (specA.dir === 'out') return [JACK_INDEX[a], JACK_INDEX[b]];
    if (specB.dir === 'out') return [JACK_INDEX[b], JACK_INDEX[a]];

    if (isEswJack(a) && specB.dir === 'in') return [JACK_INDEX[a], JACK_INDEX[b]];
    if (isEswJack(b) && specA.dir === 'in') return [JACK_INDEX[b], JACK_INDEX[a]];

    if (isEswJack(a) && isEswJack(b)) {
      const aIn = isEswInput(a, this.eswMode);
      const bIn = isEswInput(b, this.eswMode);
      if (aIn === bIn) return null;
      return aIn ? [JACK_INDEX[b], JACK_INDEX[a]] : [JACK_INDEX[a], JACK_INDEX[b]];
    }

    return [JACK_INDEX[a], JACK_INDEX[b]];
  }

  public noteOn(midi: number, _velocity: number): void {
    if (!Number.isFinite(midi)) return;
    const note = Math.max(0, Math.min(127, Math.round(midi)));

    // Remove existing occurrence to keep last-note priority at top of stack
    let writeIdx = 0;
    for (let i = 0; i < this.heldCount; i++) {
      const n = this.heldNotes[i] ?? 0;
      if (n !== note) {
        this.heldNotes[writeIdx++] = n;
      }
    }
    this.heldCount = writeIdx;

    if (this.heldCount >= MAX_HELD_NOTES) {
      for (let i = 1; i < MAX_HELD_NOTES; i++) {
        this.heldNotes[i - 1] = this.heldNotes[i] ?? 0;
      }
      this.heldCount = MAX_HELD_NOTES - 1;
    }

    this.heldNotes[this.heldCount++] = note;
    this.trigCounter = this.trigSamples;
    this.updateTargetNoteCvs();
  }

  public noteOff(midi: number): void {
    if (!Number.isFinite(midi)) return;
    const note = Math.max(0, Math.min(127, Math.round(midi)));

    let writeIdx = 0;
    for (let i = 0; i < this.heldCount; i++) {
      const n = this.heldNotes[i] ?? 0;
      if (n !== note) {
        this.heldNotes[writeIdx++] = n;
      }
    }
    this.heldCount = writeIdx;
    if (this.heldCount > 0) {
      this.updateTargetNoteCvs();
    }
  }

  public allNotesOff(): void {
    this.heldCount = 0;
  }

  public setManualGate(down: boolean): void {
    if (down && !this.manualGate) {
      this.trigCounter = this.trigSamples;
    }
    this.manualGate = down;
  }

  public panic(): void {
    this.heldCount = 0;
    this.manualGate = false;
    this.trigCounter = 0;
    this.vco1.reset();
    this.vco2.reset();
    this.vco3.reset();
    this.vcf.reset();
    this.adsr.reset();
    this.ar.reset();
    this.noise.reset();
    this.reverb.reset();
    this.jackCurr.fill(0);
    this.jackPrev.fill(0);
    this.modCvSmoothed = 0;
    this.powerGain = (this.params[P_POWER_ON] ?? 1) >= 0.5 ? 1 : 0;
    this.shLatched = 0;
    this.prevShClk = 0;
    this.prevEswClk = 0;
    this.eswState = 0;
    this.envFol = 0;
    this.envFolOut = 0;
    this.lagState = 0;
    this.rm1PrevIn = 0;
    this.rm1PrevOut = 0;
    this.rm2PrevIn = 0;
    this.rm2PrevOut = 0;
    this.peakL = 0;
    this.peakR = 0;
    this.gateOn = false;
  }

  private updateTargetNoteCvs(): void {
    if (this.heldCount <= 0) return;
    const octShift = Math.round(this.params[P_KBD_OCTAVE] ?? 0) * 12;
    const duophonic = (this.params[P_KBD_VOICE_MODE] ?? 0) >= 0.5;

    if (!duophonic) {
      const last = (this.heldNotes[this.heldCount - 1] ?? 48) + octShift;
      const cv = midiToCv(last);
      this.targetCvLow = cv;
      this.targetCvHigh = cv;
      return;
    }

    let low = this.heldNotes[0] ?? 48;
    let high = low;
    for (let i = 1; i < this.heldCount; i++) {
      const n = this.heldNotes[i] ?? low;
      if (n < low) low = n;
      if (n > high) high = n;
    }
    this.targetCvLow = midiToCv(low + octShift);
    this.targetCvHigh = midiToCv(high + octShift);
  }

  private readMultBus(): number {
    let sum = 0;
    const count = this.multSrcCount;
    const srcs = this.multSources;
    const jc = this.jackCurr;
    for (let i = 0; i < count; i++) {
      sum += jc[srcs[i] ?? 0] ?? 0;
    }
    return sum;
  }

  private readJack(dstIdx: number, normalled: number): number {
    if ((this.inPatched[dstIdx] ?? 0) === 0) {
      return normalled;
    }
    const start = this.dstOffsets[dstIdx] ?? 0;
    const end = this.dstOffsets[dstIdx + 1] ?? start;
    let sum = 0;
    const ds = this.dstSources;
    const jc = this.jackCurr;
    for (let k = start; k < end; k++) {
      const src = ds[k] ?? 0;
      if (src === MULT_BUS_SENTINEL) {
        sum += this.readMultBus();
      } else {
        sum += jc[src] ?? 0;
      }
    }
    return sum;
  }

  private nextTestNoise(): number {
    let x = this.testNoiseState;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.testNoiseState = x >>> 0;
    return (this.testNoiseState / 4294967295) * 2 - 1;
  }

  private synthDrumTestSource(): number {
    // 120 BPM = 2 beats/sec, 4-beat pattern
    const invSr = this.invSampleRate;
    const barPos = this.testBeatPhase;
    const beat = Math.floor(barPos);
    const beatFrac = barPos - beat;
    const subPos = barPos * 2;
    const subFrac = subPos - Math.floor(subPos);
    let sig = 0;

    // Kick on every beat (0, 1, 2, 3)
    const kickTime = beatFrac * 0.5;
    if (kickTime < 0.22) {
      const pitchEnv = Math.exp(-kickTime * 34);
      const kickFreq = 46 + 125 * pitchEnv;
      this.testKickPhase += kickFreq * invSr;
      if (this.testKickPhase >= 1) this.testKickPhase -= Math.floor(this.testKickPhase);
      const kickEnv = Math.exp(-kickTime * 18);
      sig += Math.sin(TWO_PI * this.testKickPhase) * kickEnv * 0.85;
    }

    // Snare on beats 1 and 3
    if (beat === 1 || beat === 3) {
      if (kickTime < 0.16) {
        const snNoise = this.nextTestNoise();
        const snEnv = Math.exp(-kickTime * 28);
        this.testSnarePhase += 188 * invSr;
        if (this.testSnarePhase >= 1) this.testSnarePhase -= Math.floor(this.testSnarePhase);
        sig += (snNoise * 0.55 + Math.sin(TWO_PI * this.testSnarePhase) * 0.35) * snEnv * 0.72;
      }
    }

    // Closed hi-hat on 8th-note offbeats
    if (Math.floor(subPos) % 2 === 1) {
      const hatTime = subFrac * 0.25;
      if (hatTime < 0.06) {
        const raw = this.nextTestNoise();
        const hp = raw - this.testHatHpPrev;
        this.testHatHpPrev = raw;
        sig += hp * Math.exp(-hatTime * 75) * 0.24;
      }
    }

    this.testBeatPhase += 2 * invSr;
    if (this.testBeatPhase >= 4) {
      this.testBeatPhase -= 4;
      this.testKickPhase = 0;
      this.testSnarePhase = 0;
    }
    return sig;
  }

  private synthPulseTestSource(): number {
    // Warm rhythmic harmonic swell at 120 BPM for Envelope Follower auditioning
    const invSr = this.invSampleRate;
    const beatFrac = this.testBeatPhase - Math.floor(this.testBeatPhase);
    const swell = Math.sin(Math.PI * Math.min(1, beatFrac * 1.15));
    const env = swell * swell;

    this.testPulsePhase += 110 * invSr;
    if (this.testPulsePhase >= 1) this.testPulsePhase -= Math.floor(this.testPulsePhase);
    const ph = TWO_PI * this.testPulsePhase;
    const chord =
      0.5 * Math.sin(ph) + 0.3 * Math.sin(ph * 1.5) + 0.2 * Math.sin(ph * 2) + 0.1 * Math.sin(ph * 3);

    this.testBeatPhase += 2 * invSr;
    if (this.testBeatPhase >= 4) this.testBeatPhase -= 4;
    return chord * env * 0.85;
  }

  public processBlock(
    extIn: Float32Array | null,
    outL: Float32Array,
    outR: Float32Array,
    numSamples: number,
  ): void {
    const p = this.params;
    const jc = this.jackCurr;
    const jp = this.jackPrev;
    const sr = this.sampleRate;
    const invSr = this.invSampleRate;

    // Cache block-constant parameter reads
    const preRange = Math.round(p[P_PREAMP_RANGE] ?? 0);
    const preGain = preampGainFactor(preRange, p[P_PREAMP_GAIN] ?? 0.5);
    const preTestMode = Math.round(p[P_PREAMP_TEST_SOURCE] ?? 0);
    const envFolLevel = p[P_ENV_FOL_LEVEL] ?? 0.85;

    const ringAcCoupled = (p[P_RING_MODE] ?? 0) < 0.5;
    const ringIn1Amt = p[P_RING_IN1] ?? 1;
    const ringIn2Amt = p[P_RING_IN2] ?? 1;

    const vco1Base = vcoBaseFreq(p[P_VCO1_FREQ] ?? 0.372, (p[P_VCO1_MODE] ?? 0) >= 0.5);
    const vco1FineOct = vcoFineSemitones(p[P_VCO1_FINE] ?? 0) / 12;
    const vco1KbdOn = (p[P_VCO1_KBD] ?? 1) >= 0.5;
    const vco1FmShAmt = (p[P_VCO1_FM_SH] ?? 0) * 1.0 * 10; // ~1 V/oct -> ±5 oct
    const vco1FmAdsrAmt = (p[P_VCO1_FM_ADSR] ?? 0) * 0.43 * 10; // ~2.3 V/oct -> +4.3 oct
    const vco1FmVco2Amt = (p[P_VCO1_FM_VCO2] ?? 0) * 0.2 * 10; // ~4.9 V/oct -> ±2 oct

    const vco2Base = vcoBaseFreq(p[P_VCO2_FREQ] ?? 0.472, (p[P_VCO2_MODE] ?? 0) >= 0.5);
    const vco2FineOct = vcoFineSemitones(p[P_VCO2_FINE] ?? 0) / 12;
    const vco2KbdOn = (p[P_VCO2_KBD] ?? 1) >= 0.5;
    const vco2SyncOn = (p[P_VCO2_SYNC] ?? 0) >= 0.5;
    const vco2PwBase = vcoPulseWidth(p[P_VCO2_PW] ?? 0.5);
    const vco2PwmAmt = (p[P_VCO2_PWM] ?? 0) * 0.42;
    const vco2FmShAmt = (p[P_VCO2_FM_SH] ?? 0) * 1.0 * 10;
    const vco2FmAdsrAmt = (p[P_VCO2_FM_ADSR] ?? 0) * 0.43 * 10;
    const vco2FmVco1Amt = (p[P_VCO2_FM_VCO1] ?? 0) * 0.2 * 10;

    const vco3Base = vcoBaseFreq(p[P_VCO3_FREQ] ?? 0.372, (p[P_VCO3_MODE] ?? 0) >= 0.5);
    const vco3FineOct = vcoFineSemitones(p[P_VCO3_FINE] ?? 0) / 12;
    const vco3KbdOn = (p[P_VCO3_KBD] ?? 1) >= 0.5;
    const vco3PwBase = vcoPulseWidth(p[P_VCO3_PW] ?? 0.5);
    const vco3PwmAmt = (p[P_VCO3_PWM] ?? 0) * 0.42;
    const vco3FmShAmt = (p[P_VCO3_FM_SH] ?? 0) * 1.0 * 10;
    const vco3FmAdsrAmt = (p[P_VCO3_FM_ADSR] ?? 0) * 0.43 * 10;
    const vco3FmVco2Amt = (p[P_VCO3_FM_VCO2] ?? 0) * 0.2 * 10;

    const vcfType: 0 | 1 = (p[P_VCF_TYPE] ?? 0) >= 0.5 ? 1 : 0;
    const vcfBase = vcfBaseFreq(p[P_VCF_FREQ] ?? 0.52);
    const vcfFineOct = p[P_VCF_FINE] ?? 0; // ±12 st = ±1 oct
    const vcfResK = vcfResonanceK(p[P_VCF_RES] ?? 0.34);
    const vcfInRingAmt = p[P_VCF_IN_RING] ?? 0;
    const vcfInVco1Amt = p[P_VCF_IN_VCO1] ?? 0.65;
    const vcfInVco2Amt = p[P_VCF_IN_VCO2] ?? 0.55;
    const vcfInVco3Amt = p[P_VCF_IN_VCO3] ?? 0.45;
    const vcfInNoiseAmt = p[P_VCF_IN_NOISE] ?? 0;
    const vcfCvKbdAmt = p[P_VCF_CV_KBD] ?? 0.52;
    const vcfCvAdsrAmt = (p[P_VCF_CV_ADSR] ?? 0.56) * 6.5;
    const vcfCvVco2Amt = (p[P_VCF_CV_VCO2] ?? 0) * 3.5;

    const adsrASec = envAttackSec(p[P_ADSR_A] ?? 0.04);
    const adsrDSec = envDecaySec(p[P_ADSR_D] ?? 0.32);
    const adsrSus = p[P_ADSR_S] ?? 0.5;
    const adsrRSec = envReleaseSec(p[P_ADSR_R] ?? 0.26);

    const arASec = envAttackSec(p[P_AR_A] ?? 0.06);
    const arRSec = arReleaseSec(p[P_AR_R] ?? 0.3);
    const arClkTrig = (p[P_AR_TRIG_SRC] ?? 0) >= 0.5;

    const vcaInit = p[P_VCA_INIT_GAIN] ?? 0;
    const vcaIn1Amt = p[P_VCA_IN1] ?? 0.86;
    const vcaIn2Amt = p[P_VCA_IN2] ?? 0;
    const vcaCvArAmt = p[P_VCA_CV_AR] ?? 0;
    const vcaCvAdsrAmt = p[P_VCA_CV_ADSR] ?? 0.92;

    const mixIn1Amt = p[P_MIX_IN1] ?? 0;
    const mixIn2Amt = p[P_MIX_IN2] ?? 0.86;
    const panAngle = ((p[P_MIX_PAN] ?? 0) + 1) * 0.25 * Math.PI;
    const panGainL = Math.cos(panAngle);
    const panGainR = Math.sin(panAngle);
    const revAmtL = p[P_REVERB_L] ?? 0.2;
    const revAmtR = p[P_REVERB_R] ?? 0.22;
    const leftSpeakerGain = (p[P_LEFT_SPEAKER_VOL] ?? 0.72) * 1.15;
    const rightSpeakerGain = (p[P_RIGHT_SPEAKER_VOL] ?? 0.72) * 1.15;
    const powerTarget = (p[P_POWER_ON] ?? 1) >= 0.5 ? 1 : 0;

    const noiseColor = p[P_NOISE_COLOR] ?? 1;
    const noiseLevel = p[P_NOISE_LEVEL] ?? 0.7;

    const vp1In2Amt = p[P_VP1_IN2] ?? 0;
    const vp1In3Amt = p[P_VP1_IN3] ?? 0;
    const vp2In1Amt = p[P_VP2_IN1] ?? 0;

    const lagSec = lagTimeSec(p[P_LAG_TIME] ?? 0.25);
    if (lagSec !== this.lastLagSec) {
      this.lastLagSec = lagSec;
      this.lagCoeff = 1 - Math.exp(-1 / (Math.max(0.0001, lagSec * 0.25) * sr));
    }

    const shLevel = p[P_SH_LEVEL] ?? 1;
    const clkInc = shClockHz(p[P_SH_CLOCK_RATE] ?? 0.45) * invSr;

    const portaSec = portamentoSec(p[P_KBD_PORTAMENTO] ?? 0);
    if (portaSec !== this.lastPortaSec) {
      this.lastPortaSec = portaSec;
      this.portaCoeff = portaSec <= 0 ? 1 : 1 - Math.exp(-1 / (Math.max(0.0001, portaSec * 0.25) * sr));
    }
    const modCvTarget = modWheelToCv(p[P_KBD_MOD_WHEEL] ?? 0);
    const bendCv = (p[P_KBD_PITCH_BEND] ?? 0) * (2 / 12) * ONE_VOLT_PER_OCT;

    this.updateTargetNoteCvs();

    let peakL = this.peakL;
    let peakR = this.peakR;
    let lastGateOn = false;

    for (let i = 0; i < numSamples; i++) {
      // Preserve previous frame snapshot for cycle-safe feedback patches
      jp.set(jc);

      // --- 1. USB/MIDI Keyboard CV-1 (low/mono), CV-2 (high/duo), MOD CV (0..+7 V) ---
      if (this.portaCoeff >= 1) {
        this.slewCvLow = this.targetCvLow;
        this.slewCvHigh = this.targetCvHigh;
      } else {
        this.slewCvLow += (this.targetCvLow - this.slewCvLow) * this.portaCoeff;
        this.slewCvHigh += (this.targetCvHigh - this.slewCvHigh) * this.portaCoeff;
      }

      this.modCvSmoothed += (modCvTarget - this.modCvSmoothed) * this.modCvSmoothCoeff;
      const safeModCv = Number.isFinite(this.modCvSmoothed) ? this.modCvSmoothed : 0;

      const kbdCvLow = this.slewCvLow + bendCv;
      const kbdCvHigh = this.slewCvHigh + bendCv;

      const kbdGate = this.heldCount > 0 || this.manualGate ? 1 : 0;
      const kbdTrig = this.trigCounter > 0 ? 1 : 0;
      if (this.trigCounter > 0) this.trigCounter--;
      lastGateOn = kbdGate > 0.5;

      jc[J_KBD_CV1_OUT] = kbdCvLow;
      jc[J_KBD_CV2_OUT] = kbdCvHigh;
      jc[J_MOD_CV_OUT] = safeModCv;
      jc[J_KBD_GATE_OUT] = kbdGate;
      jc[J_KBD_TRIG_OUT] = kbdTrig;

      // --- 2. Internal Clock, Noise, Sample & Hold, ESW Clock ---
      const clkPh = this.clockPhase;
      const clockOut = clkPh < 0.5 ? 1 : 0;
      this.clockOn = clockOut > 0.5;
      let nextClk = clkPh + clkInc;
      if (nextClk >= 1) nextClk -= Math.floor(nextClk);
      this.clockPhase = nextClk;
      jc[J_CLK_OUT] = clockOut;

      const noiseOut = this.noise.process(noiseColor) * noiseLevel;
      jc[J_NOISE_OUT] = noiseOut;

      const shClkSig = this.readJack(J_SH_CLK_IN, clockOut);
      if (shClkSig > 0.5 && this.prevShClk <= 0.5) {
        const shSample = this.readJack(J_SH_IN, noiseOut);
        this.shLatched = Number.isFinite(shSample) ? shSample : 0;
      }
      this.prevShClk = shClkSig;
      const shOut = this.shLatched * shLevel;
      jc[J_SH_OUT] = shOut;

      const eswClkSig = this.readJack(J_ESW_CLK_IN, clockOut);
      if (eswClkSig > 0.5 && this.prevEswClk <= 0.5) {
        this.eswState = this.eswState === 0 ? 1 : 0;
      }
      this.prevEswClk = eswClkSig;

      // --- 3. Preamp & Envelope Follower (with 2600 M ENV FOL level slider) ---
      let preDefault = 0;
      if (preTestMode === 0) {
        preDefault = extIn !== null ? (extIn[i] ?? 0) : 0;
      } else if (preTestMode === 1) {
        preDefault = this.synthDrumTestSource();
      } else {
        preDefault = this.synthPulseTestSource();
      }
      const preIn = this.readJack(J_PRE_IN, preDefault);
      const safePreIn = Number.isFinite(preIn) ? preIn : 0;
      const preOut = Math.tanh(safePreIn * preGain * 0.5) * 0.9;
      const rect = Math.abs(preOut);
      const efCoeff = rect > this.envFol ? this.envFolAttackCoeff : this.envFolReleaseCoeff;
      this.envFol += (rect - this.envFol) * efCoeff;
      if (!Number.isFinite(this.envFol)) this.envFol = 0;
      const envFolRaw = this.envFol * envFolLevel * 1.25;
      const envFolOut = envFolRaw > 1 ? 1 : envFolRaw < 0 ? 0 : envFolRaw;
      this.envFolOut = envFolOut;
      jc[J_PRE_OUT] = preOut;
      jc[J_ENVFOL_OUT] = envFolOut;

      // --- 4. Envelopes (ADSR 4020 & AR) ---
      const adsrGate = this.readJack(J_ADSR_GATE_IN, kbdGate);
      const adsrTrig = this.readJack(J_ADSR_TRIG_IN, kbdTrig);
      const adsrOut = this.adsr.process(adsrGate, adsrTrig, adsrASec, adsrDSec, adsrSus, adsrRSec);
      jc[J_ADSR_OUT] = adsrOut;

      const arGate = this.readJack(J_AR_GATE_IN, arClkTrig ? clockOut : kbdGate);
      const arOut = this.ar.process(arGate, arASec, arRSec);
      jc[J_AR_OUT] = arOut;

      // --- 5. VCO-1, VCO-2, VCO-3 (ARP 4027-1) ---
      // Concert-pitch reference: cv = 0.1 (C3, MIDI 48) yields baseFreq exactly.
      // Normalled routing: VCO-1 tracks KBD CV-1 (low/mono); VCO-2 & VCO-3 track KBD CV-2 (high/duo).
      const v1Cv = this.readJack(J_VCO1_CV, vco1KbdOn ? kbdCvLow : 0.1);
      const v1OctRaw =
        (v1Cv - 0.1) * 10 +
        vco1FineOct +
        this.readJack(J_VCO1_FM_SH, shOut) * vco1FmShAmt +
        this.readJack(J_VCO1_FM_ADSR, adsrOut) * vco1FmAdsrAmt +
        this.readJack(J_VCO1_FM_VCO2, this.vco2.sine) * vco1FmVco2Amt;
      const v1Oct = clampFinite(v1OctRaw, -12, 12);
      const vco1Wrapped = this.vco1.step(vco1Base * Math.pow(2, v1Oct), 0.5, false);
      jc[J_VCO1_SAW] = this.vco1.saw;
      jc[J_VCO1_SQ] = this.vco1.square;

      const v2Cv = this.readJack(J_VCO2_CV, vco2KbdOn ? kbdCvHigh : 0.1);
      const v2OctRaw =
        (v2Cv - 0.1) * 10 +
        vco2FineOct +
        this.readJack(J_VCO2_FM_SH, shOut) * vco2FmShAmt +
        this.readJack(J_VCO2_FM_ADSR, adsrOut) * vco2FmAdsrAmt +
        this.readJack(J_VCO2_FM_VCO1, this.vco1.square) * vco2FmVco1Amt;
      const v2Oct = clampFinite(v2OctRaw, -12, 12);
      const v2Pw = vco2PwBase + this.readJack(J_VCO2_PWM, adsrOut) * vco2PwmAmt;
      this.vco2.step(vco2Base * Math.pow(2, v2Oct), v2Pw, vco2SyncOn && vco1Wrapped);
      jc[J_VCO2_SINE] = this.vco2.sine;
      jc[J_VCO2_SAW] = this.vco2.saw;
      jc[J_VCO2_TRI] = this.vco2.tri;
      jc[J_VCO2_PULSE] = this.vco2.pulse;

      const v3Cv = this.readJack(J_VCO3_CV, vco3KbdOn ? kbdCvHigh : 0.1);
      const v3OctRaw =
        (v3Cv - 0.1) * 10 +
        vco3FineOct +
        this.readJack(J_VCO3_FM_SH, shOut) * vco3FmShAmt +
        this.readJack(J_VCO3_FM_ADSR, adsrOut) * vco3FmAdsrAmt +
        this.readJack(J_VCO3_FM_VCO2, this.vco2.sine) * vco3FmVco2Amt;
      const v3Oct = clampFinite(v3OctRaw, -12, 12);
      const v3Pw = vco3PwBase + this.readJack(J_VCO3_PWM, noiseOut) * vco3PwmAmt;
      this.vco3.step(vco3Base * Math.pow(2, v3Oct), v3Pw, false);
      jc[J_VCO3_SAW] = this.vco3.saw;
      jc[J_VCO3_PULSE] = this.vco3.pulse;

      // --- 6. Ring Modulator ---
      const rm1Raw = this.readJack(J_RING_IN1, this.vco1.saw) * ringIn1Amt;
      const rm2Raw = this.readJack(J_RING_IN2, this.vco2.sine) * ringIn2Amt;
      let rm1 = Number.isFinite(rm1Raw) ? rm1Raw : 0;
      let rm2 = Number.isFinite(rm2Raw) ? rm2Raw : 0;
      if (ringAcCoupled) {
        const y1 = this.rmHpCoeff * (this.rm1PrevOut + rm1 - this.rm1PrevIn);
        this.rm1PrevIn = rm1;
        this.rm1PrevOut = Number.isFinite(y1) ? y1 : 0;
        rm1 = this.rm1PrevOut;

        const y2 = this.rmHpCoeff * (this.rm2PrevOut + rm2 - this.rm2PrevIn);
        this.rm2PrevIn = rm2;
        this.rm2PrevOut = Number.isFinite(y2) ? y2 : 0;
        rm2 = this.rm2PrevOut;
      }
      const ringOut = clampFinite(rm1 * rm2, -4, 4);
      jc[J_RING_OUT] = ringOut;

      // --- 7. Voltage Processors & Lag Processor ---
      const vp1Sum =
        this.readJack(J_VP1_IN1, 0) +
        this.readJack(J_VP1_IN2, 0) * vp1In2Amt +
        this.readJack(J_VP1_IN3, -1) * vp1In3Amt;
      jc[J_VP1_OUT] = clampFinite(-vp1Sum, -2, 2);

      const vp2Sum = this.readJack(J_VP2_IN1, 1) * vp2In1Amt + this.readJack(J_VP2_IN2, 0);
      jc[J_VP2_OUT] = clampFinite(-vp2Sum, -2, 2);

      const lagInRaw = this.readJack(J_LAG_IN, envFolOut);
      const lagIn = Number.isFinite(lagInRaw) ? lagInRaw : 0;
      this.lagState += (lagIn - this.lagState) * this.lagCoeff;
      if (!Number.isFinite(this.lagState)) this.lagState = 0;
      jc[J_LAG_OUT] = this.lagState;

      // --- 8. Electronic Switch (bidirectional 2->1 mux / 1->2 demux) ---
      if (this.eswMode === 0) {
        const inA = this.readJack(J_ESW_A, 0);
        const inB = this.readJack(J_ESW_B, 0);
        jc[J_ESW_C] = this.eswState === 0 ? inA : inB;
      } else {
        const inC = this.readJack(J_ESW_C, 0);
        jc[J_ESW_A] = this.eswState === 0 ? inC : 0;
        jc[J_ESW_B] = this.eswState === 1 ? inC : 0;
      }

      // Mirror passive multiple bus value onto mult_1..4 slots
      if (this.multSrcCount > 0) {
        const mVal = this.readMultBus();
        const safeMult = Number.isFinite(mVal) ? mVal : 0;
        jc[J_MULT_1] = safeMult;
        jc[J_MULT_2] = safeMult;
        jc[J_MULT_3] = safeMult;
        jc[J_MULT_4] = safeMult;
      }

      // --- 9. VCF (Switchable Type I 4012 / Type II 4072) ---
      const vcfIn =
        (this.readJack(J_VCF_IN_RING, ringOut) * vcfInRingAmt +
          this.readJack(J_VCF_IN_VCO1, this.vco1.square) * vcfInVco1Amt +
          this.readJack(J_VCF_IN_VCO2, this.vco2.pulse) * vcfInVco2Amt +
          this.readJack(J_VCF_IN_VCO3, this.vco3.saw) * vcfInVco3Amt +
          this.readJack(J_VCF_IN_NOISE, noiseOut) * vcfInNoiseAmt) *
        0.58;

      const vcfOctRaw =
        vcfFineOct +
        (this.readJack(J_VCF_CV_KBD, kbdCvHigh) - 0.1) * 10 * vcfCvKbdAmt +
        this.readJack(J_VCF_CV_ADSR, adsrOut) * vcfCvAdsrAmt +
        this.readJack(J_VCF_CV_VCO2, this.vco2.sine) * vcfCvVco2Amt;
      const vcfOct = clampFinite(vcfOctRaw, -8, 10);
      const vcfOut = this.vcf.process(
        Number.isFinite(vcfIn) ? vcfIn : 0,
        vcfBase * Math.pow(2, vcfOct),
        vcfResK,
        vcfType,
      );
      jc[J_VCF_OUT] = vcfOut;

      // --- 10. VCA (4019) ---
      const vcaSig =
        this.readJack(J_VCA_IN1, vcfOut) * vcaIn1Amt +
        this.readJack(J_VCA_IN2, ringOut) * vcaIn2Amt;
      const arRaw = this.readJack(J_VCA_CV_AR, arOut);
      const adsrRaw = this.readJack(J_VCA_CV_ADSR, adsrOut);
      const arLin = (Number.isFinite(arRaw) && arRaw > 0 ? arRaw : 0) * vcaCvArAmt;
      const adsrClamped = Number.isFinite(adsrRaw) ? (adsrRaw > 2 ? 2 : adsrRaw > 0 ? adsrRaw : 0) : 0;
      const adsrExp = Math.pow(adsrClamped, 1.3) * vcaCvAdsrAmt;
      const vcaGainRaw = vcaInit + arLin + adsrExp;
      const vcaGain = vcaGainRaw > 1.5 ? 1.5 : vcaGainRaw;
      const vcaOut = Number.isFinite(vcaSig) ? vcaSig * vcaGain : 0;
      jc[J_VCA_OUT] = vcaOut;

      // --- 11. Mixer, Compact Spring Reverb, Stereo Speaker Faders & ON/STANDBY Ramp ---
      const mixSum =
        this.readJack(J_MIX_IN1, vcfOut) * mixIn1Amt +
        this.readJack(J_MIX_IN2, vcaOut) * mixIn2Amt;

      const revIn = this.readJack(J_REV_IN, mixSum);
      this.reverb.process(Number.isFinite(revIn) ? revIn : 0);
      jc[J_REV_OUT] = 0.5 * (this.reverb.outL + this.reverb.outR);

      const dryL = mixSum * panGainL + this.reverb.outL * revAmtL;
      const dryR = mixSum * panGainR + this.reverb.outR * revAmtR;

      const rawL = this.readJack(J_LEFT_IN, dryL);
      const rawR = this.readJack(J_RIGHT_IN, dryR);

      // Click-free ~15 ms power ON/STANDBY ramp
      this.powerGain += (powerTarget - this.powerGain) * this.powerSmoothCoeff;
      if (powerTarget === 0 && this.powerGain < 1e-6) {
        this.powerGain = 0;
      } else if (powerTarget === 1 && this.powerGain > 1 - 1e-6) {
        this.powerGain = 1;
      }

      const limL = Number.isFinite(rawL) ? Math.tanh(rawL * leftSpeakerGain) * 0.96 : 0;
      const limR = Number.isFinite(rawR) ? Math.tanh(rawR * rightSpeakerGain) * 0.96 : 0;
      let outLSample = limL * this.powerGain;
      let outRSample = limR * this.powerGain;
      if (outLSample > 0.98) outLSample = 0.98;
      else if (outLSample < -0.98) outLSample = -0.98;
      if (outRSample > 0.98) outRSample = 0.98;
      else if (outRSample < -0.98) outRSample = -0.98;

      jc[J_LEFT_OUT] = outLSample;
      jc[J_RIGHT_OUT] = outRSample;

      outL[i] = outLSample;
      outR[i] = outRSample;

      const absL = Math.abs(outLSample);
      const absR = Math.abs(outRSample);
      if (absL > peakL) peakL = absL;
      if (absR > peakR) peakR = absR;
    }

    this.peakL = peakL;
    this.peakR = peakR;
    this.gateOn = lastGateOn;
  }

  public getTelemetry(): Arp2600mTelemetryFrame {
    const frame: Arp2600mTelemetryFrame = {
      type: 'telemetry',
      peakL: this.peakL,
      peakR: this.peakR,
      envFolLevel: this.envFolOut,
      clockOn: this.clockOn,
      eswState: this.eswState,
      gateOn: this.gateOn,
      powerOn: (this.params[P_POWER_ON] ?? 1) >= 0.5,
      modCv: this.modCvSmoothed,
      activeNotes: this.heldCount,
    };
    this.peakL = 0;
    this.peakR = 0;
    return frame;
  }
}
