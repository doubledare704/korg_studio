import { ArpNoiseGenerator } from '../../../dsp/noise.ts';
import { ArpOscillator } from '../../../dsp/oscillator.ts';
import type { Ms20TelemetryFrame } from '../shared/messages.ts';
import {
  MS20_PARAM_COUNT,
  MS20_PARAM_INDEX,
  MS20_PARAM_SPECS,
  clampMs20Param,
  type Ms20ParamId,
  type Ms20ParamState,
} from '../shared/params.ts';
import {
  MS20_JACK_COUNT,
  MS20_JACK_INDEX,
  normalizeMs20CableEndpoints,
  type Ms20PatchCable,
} from '../shared/patch-spec.ts';
import {
  MS20_BASE_MIDI,
  espHighCutHz,
  espLowCutHz,
  filterCutoffHz,
  filterPeakK,
  masterTuneSemitones,
  mgFreqHz,
  midiToFreq,
  portamentoSec,
  vco1PulseWidth,
  vco1ScaleSemitones,
  vco2PitchSemitones,
  vco2ScaleSemitones,
} from '../shared/scales.ts';
import { Ms20Eg1, Ms20Eg2 } from './envelopes.ts';
import { Ms20Esp } from './esp.ts';
import { Ms20SallenKeyFilter } from './sallen-key-filter.ts';

// Precomputed parameter indices (zero string lookups in processBlock)
const P_MASTER_TUNE = MS20_PARAM_INDEX.masterTune;
const P_PORTAMENTO = MS20_PARAM_INDEX.portamento;
const P_MASTER_VOL = MS20_PARAM_INDEX.masterVol;
const P_FILTER_REV = MS20_PARAM_INDEX.filterRev;

const P_VCO1_SCALE = MS20_PARAM_INDEX.vco1Scale;
const P_VCO1_WAVE = MS20_PARAM_INDEX.vco1Wave;
const P_VCO1_PW = MS20_PARAM_INDEX.vco1Pw;

const P_VCO2_SCALE = MS20_PARAM_INDEX.vco2Scale;
const P_VCO2_WAVE = MS20_PARAM_INDEX.vco2Wave;
const P_VCO2_PITCH = MS20_PARAM_INDEX.vco2Pitch;

const P_MIX_VCO1 = MS20_PARAM_INDEX.mixVco1;
const P_MIX_VCO2 = MS20_PARAM_INDEX.mixVco2;

const P_FM_MG = MS20_PARAM_INDEX.fmMg;
const P_FM_EG1 = MS20_PARAM_INDEX.fmEg1;

const P_HPF_CUTOFF = MS20_PARAM_INDEX.hpfCutoff;
const P_HPF_PEAK = MS20_PARAM_INDEX.hpfPeak;
const P_HPF_MG = MS20_PARAM_INDEX.hpfMg;
const P_HPF_EG2 = MS20_PARAM_INDEX.hpfEg2;

const P_LPF_CUTOFF = MS20_PARAM_INDEX.lpfCutoff;
const P_LPF_PEAK = MS20_PARAM_INDEX.lpfPeak;
const P_LPF_MG = MS20_PARAM_INDEX.lpfMg;
const P_LPF_EG2 = MS20_PARAM_INDEX.lpfEg2;

const P_MG_WAVE = MS20_PARAM_INDEX.mgWave;
const P_MG_FREQ = MS20_PARAM_INDEX.mgFreq;

const P_EG1_DELAY = MS20_PARAM_INDEX.eg1Delay;
const P_EG1_ATTACK = MS20_PARAM_INDEX.eg1Attack;
const P_EG1_RELEASE = MS20_PARAM_INDEX.eg1Release;

const P_EG2_HOLD = MS20_PARAM_INDEX.eg2Hold;
const P_EG2_ATTACK = MS20_PARAM_INDEX.eg2Attack;
const P_EG2_DECAY = MS20_PARAM_INDEX.eg2Decay;
const P_EG2_SUSTAIN = MS20_PARAM_INDEX.eg2Sustain;
const P_EG2_RELEASE = MS20_PARAM_INDEX.eg2Release;

const P_ESP_TEST_SOURCE = MS20_PARAM_INDEX.espTestSource;
const P_ESP_GAIN = MS20_PARAM_INDEX.espGain;
const P_ESP_LOW_CUT = MS20_PARAM_INDEX.espLowCut;
const P_ESP_HIGH_CUT = MS20_PARAM_INDEX.espHighCut;
const P_ESP_CV_ADJ = MS20_PARAM_INDEX.espCvAdj;
const P_ESP_THRESH = MS20_PARAM_INDEX.espThresh;

const P_KBD_WHEEL = MS20_PARAM_INDEX.kbdWheel;
const P_KBD_OCTAVE = MS20_PARAM_INDEX.kbdOctave;

// Precomputed jack indices
const J_VCO12_CV_IN = MS20_JACK_INDEX.vco12_cv_in;
const J_VCO2_CV_IN = MS20_JACK_INDEX.vco2_cv_in;
const J_FREQ_IN = MS20_JACK_INDEX.freq_in;
const J_TOTAL_EXT_IN = MS20_JACK_INDEX.total_ext_in;
const J_HPF_CV_IN = MS20_JACK_INDEX.hpf_cv_in;
const J_LPF_CV_IN = MS20_JACK_INDEX.lpf_cv_in;

const J_EXT_SIG_IN = MS20_JACK_INDEX.ext_sig_in;
const J_INIT_GAIN_IN = MS20_JACK_INDEX.init_gain_in;
const J_MAIN_OUT = MS20_JACK_INDEX.main_out;

const J_AUX_VCA_CV = MS20_JACK_INDEX.aux_vca_cv;
const J_AUX_VCA_IN = MS20_JACK_INDEX.aux_vca_in;
const J_AUX_VCA_OUT = MS20_JACK_INDEX.aux_vca_out;

const J_KBD_CV_OUT = MS20_JACK_INDEX.kbd_cv_out;
const J_KBD_TRIG_OUT = MS20_JACK_INDEX.kbd_trig_out;
const J_TRIG_IN = MS20_JACK_INDEX.trig_in;
const J_EG1_TRIG_IN = MS20_JACK_INDEX.eg1_trig_in;
const J_WHEEL_OUT = MS20_JACK_INDEX.wheel_out;
const J_BTN_OUT = MS20_JACK_INDEX.btn_out;

const J_MG_TRI_OUT = MS20_JACK_INDEX.mg_tri_out;
const J_MG_RECT_OUT = MS20_JACK_INDEX.mg_rect_out;
const J_NOISE_PINK_OUT = MS20_JACK_INDEX.noise_pink_out;
const J_NOISE_WHITE_OUT = MS20_JACK_INDEX.noise_white_out;

const J_EG1_OUT = MS20_JACK_INDEX.eg1_out;
const J_EG1_REV_OUT = MS20_JACK_INDEX.eg1_rev_out;
const J_EG2_OUT = MS20_JACK_INDEX.eg2_out;
const J_EG2_REV_OUT = MS20_JACK_INDEX.eg2_rev_out;

const J_SH_CLOCK_IN = MS20_JACK_INDEX.sh_clock_in;
const J_SH_IN = MS20_JACK_INDEX.sh_in;
const J_SH_OUT = MS20_JACK_INDEX.sh_out;

const J_ESP_SIG_IN = MS20_JACK_INDEX.esp_sig_in;
const J_ESP_AMP_OUT = MS20_JACK_INDEX.esp_amp_out;
const J_ESP_BPF_OUT = MS20_JACK_INDEX.esp_bpf_out;
const J_ESP_FV_OUT = MS20_JACK_INDEX.esp_fv_out;
const J_ESP_ENV_OUT = MS20_JACK_INDEX.esp_env_out;
const J_ESP_TRIG_OUT = MS20_JACK_INDEX.esp_trig_out;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Sample-accurate, zero-allocation-in-`processBlock` Korg MS-20 DSP engine.
 * Models dual VCOs (with Ring Mod), serial HPF -> LPF (Rev 1 Korg-35 & Rev 2 OTA),
 * continuous-morph MG/LFO, EG-1 DAR, EG-2 HADSR, S&H, Auxiliary VCA,
 * External Signal Processor (ESP), and full 35-jack normalled patchbay routing.
 */
export class Ms20Engine {
  private readonly invSampleRate: number;

  // Flat pre-allocated DSP buffers
  private readonly params = new Float32Array(MS20_PARAM_COUNT);
  private readonly jackCurr = new Float32Array(MS20_JACK_COUNT);
  private readonly jackPrev = new Float32Array(MS20_JACK_COUNT);

  // CSR patch routing graph (rebuilt only in setCables)
  private readonly inputCounts = new Int32Array(MS20_JACK_COUNT);
  private readonly inputOffsets = new Int32Array(MS20_JACK_COUNT + 1);
  private readonly inputCursor = new Int32Array(MS20_JACK_COUNT);
  private inputSources = new Int32Array(64);
  private tempCap = 64;
  private tempFromArr = new Int32Array(64);
  private tempToArr = new Int32Array(64);

  // Mono last-note priority stack
  private readonly heldNotes = new Int16Array(16);
  private heldCount = 0;
  private currentMidi = MS20_BASE_MIDI;
  private currentPitchCv = 0;
  private momentaryDown = false;

  // Core DSP modules
  private readonly vco1: ArpOscillator;
  private readonly vco2: ArpOscillator;
  private readonly noisePink: ArpNoiseGenerator;
  private readonly noiseWhite: ArpNoiseGenerator;
  private readonly hpf: Ms20SallenKeyFilter;
  private readonly lpf: Ms20SallenKeyFilter;
  private readonly eg1: Ms20Eg1;
  private readonly eg2: Ms20Eg2;
  private readonly esp: Ms20Esp;

  // Modulation Generator & Sample & Hold state
  private mgPhase = 0;
  private mgRectHigh = false;
  private shValue = 0;
  private shPrevClockHigh = false;

  // Telemetry state
  private peakSinceTelemetry = 0;
  private lastEg1Level = 0;
  private lastEg2Level = 0;

  constructor(sampleRate: number) {
    const sr = Number.isFinite(sampleRate) && sampleRate > 0 ? sampleRate : 48000;
    this.invSampleRate = 1 / sr;

    for (let i = 0; i < MS20_PARAM_SPECS.length; i++) {
      this.params[i] = MS20_PARAM_SPECS[i]!.defaultValue;
    }

    this.vco1 = new ArpOscillator(sr);
    this.vco2 = new ArpOscillator(sr);
    this.noisePink = new ArpNoiseGenerator(sr);
    this.noiseWhite = new ArpNoiseGenerator(sr);
    // Decorrelate pink and white PRNG streams
    this.noisePink.process(0.5);

    this.hpf = new Ms20SallenKeyFilter(sr, 'hpf');
    this.lpf = new Ms20SallenKeyFilter(sr, 'lpf');
    this.eg1 = new Ms20Eg1(sr);
    this.eg2 = new Ms20Eg2(sr);
    this.esp = new Ms20Esp(sr);
  }

  public setParam(id: Ms20ParamId, value: number): void {
    const idx = MS20_PARAM_INDEX[id];
    if (idx !== undefined) {
      this.params[idx] = clampMs20Param(id, value);
    }
  }

  public setParams(state: Ms20ParamState): void {
    for (let i = 0; i < MS20_PARAM_SPECS.length; i++) {
      const spec = MS20_PARAM_SPECS[i]!;
      this.params[i] = clampMs20Param(spec.id, state[spec.id]);
    }
  }

  public setCables(cables: readonly Ms20PatchCable[]): void {
    this.inputCounts.fill(0);
    const total = cables.length;
    if (total > this.tempCap) {
      const nextCap = Math.max(total, this.tempCap * 2);
      this.tempCap = nextCap;
      this.tempFromArr = new Int32Array(nextCap);
      this.tempToArr = new Int32Array(nextCap);
      this.inputSources = new Int32Array(nextCap);
    }

    let validCount = 0;
    for (let i = 0; i < total; i++) {
      const cable = cables[i];
      if (!cable) continue;
      const pair = normalizeMs20CableEndpoints(cable.from, cable.to);
      if (!pair) continue;
      const fromIdx = MS20_JACK_INDEX[pair[0]];
      const toIdx = MS20_JACK_INDEX[pair[1]];
      if (fromIdx === undefined || toIdx === undefined) continue;
      this.tempFromArr[validCount] = fromIdx;
      this.tempToArr[validCount] = toIdx;
      this.inputCounts[toIdx] = (this.inputCounts[toIdx] ?? 0) + 1;
      validCount++;
    }

    let offset = 0;
    for (let j = 0; j < MS20_JACK_COUNT; j++) {
      this.inputOffsets[j] = offset;
      this.inputCursor[j] = offset;
      offset += this.inputCounts[j] ?? 0;
    }
    this.inputOffsets[MS20_JACK_COUNT] = offset;

    for (let i = 0; i < validCount; i++) {
      const toIdx = this.tempToArr[i]!;
      const pos = this.inputCursor[toIdx]!;
      this.inputSources[pos] = this.tempFromArr[i]!;
      this.inputCursor[toIdx] = pos + 1;
    }
  }

  public noteOn(midi: number, velocity: number): void {
    if (!Number.isFinite(midi) || !Number.isFinite(velocity)) return;
    if (velocity <= 0) {
      this.noteOff(midi);
      return;
    }
    const note = Math.round(clamp(midi, 0, 127));

    // Remove existing duplicate so re-pressed note moves to top of priority stack
    let writeIdx = 0;
    for (let i = 0; i < this.heldCount; i++) {
      const existing = this.heldNotes[i]!;
      if (existing !== note) {
        this.heldNotes[writeIdx++] = existing;
      }
    }
    this.heldCount = writeIdx;

    if (this.heldCount >= this.heldNotes.length) {
      for (let i = 1; i < this.heldNotes.length; i++) {
        this.heldNotes[i - 1] = this.heldNotes[i]!;
      }
      this.heldCount = this.heldNotes.length - 1;
    }

    this.heldNotes[this.heldCount++] = note;
    this.currentMidi = note;
  }

  public noteOff(midi: number): void {
    if (!Number.isFinite(midi)) return;
    const note = Math.round(clamp(midi, 0, 127));

    let writeIdx = 0;
    for (let i = 0; i < this.heldCount; i++) {
      const existing = this.heldNotes[i]!;
      if (existing !== note) {
        this.heldNotes[writeIdx++] = existing;
      }
    }
    this.heldCount = writeIdx;

    if (this.heldCount > 0) {
      this.currentMidi = this.heldNotes[this.heldCount - 1]!;
    }
  }

  public allNotesOff(): void {
    this.heldCount = 0;
  }

  public setMomentary(down: boolean): void {
    this.momentaryDown = Boolean(down);
  }

  public panic(): void {
    this.heldCount = 0;
    this.momentaryDown = false;
    this.currentMidi = MS20_BASE_MIDI;
    this.currentPitchCv = 0;
    this.jackCurr.fill(0);
    this.jackPrev.fill(0);
    this.vco1.reset();
    this.vco2.reset();
    this.noisePink.reset();
    this.noiseWhite.reset();
    this.noisePink.process(0.5);
    this.hpf.reset();
    this.lpf.reset();
    this.eg1.reset();
    this.eg2.reset();
    this.esp.reset();
    this.mgPhase = 0;
    this.mgRectHigh = false;
    this.shValue = 0;
    this.shPrevClockHigh = false;
    this.peakSinceTelemetry = 0;
    this.lastEg1Level = 0;
    this.lastEg2Level = 0;
  }

  private readInput(destIdx: number, normalValue: number): number {
    const count = this.inputCounts[destIdx] ?? 0;
    if (count === 0) return normalValue;
    const start = this.inputOffsets[destIdx] ?? 0;
    let sum = 0;
    for (let i = 0; i < count; i++) {
      sum += this.jackPrev[this.inputSources[start + i]!] ?? 0;
    }
    return Number.isFinite(sum) ? sum : 0;
  }

  public processBlock(
    extIn: Float32Array | null,
    outL: Float32Array,
    outR: Float32Array,
    numSamples: number,
  ): void {
    const p = this.params;
    const jCurr = this.jackCurr;
    const jPrev = this.jackPrev;
    const invSr = this.invSampleRate;

    // Hoist block-constant parameter reads (zero allocations)
    const tuneSt = masterTuneSemitones(p[P_MASTER_TUNE]!);
    const portaSec = portamentoSec(p[P_PORTAMENTO]!);
    const portaCoeff = portaSec > 0.0005 ? 1 - Math.exp(-invSr / (portaSec * 0.35)) : 1;
    const masterVol = p[P_MASTER_VOL]!;
    const rev: 0 | 1 = p[P_FILTER_REV]! >= 0.5 ? 1 : 0;

    const vco1ScaleSt = vco1ScaleSemitones(p[P_VCO1_SCALE]!);
    const vco1WaveIdx = Math.round(p[P_VCO1_WAVE]!);
    const vco1Pw = vco1PulseWidth(p[P_VCO1_PW]!);

    const vco2ScaleSt = vco2ScaleSemitones(p[P_VCO2_SCALE]!);
    const vco2WaveIdx = Math.round(p[P_VCO2_WAVE]!);
    const vco2PitchSt = vco2PitchSemitones(p[P_VCO2_PITCH]!);

    const mixVco1 = p[P_MIX_VCO1]!;
    const mixVco2 = p[P_MIX_VCO2]!;

    const fmMg = p[P_FM_MG]!;
    const fmEg1 = p[P_FM_EG1]!;

    const hpfBaseHz = filterCutoffHz(p[P_HPF_CUTOFF]!);
    const hpfPeak = filterPeakK(p[P_HPF_PEAK]!);
    const hpfMg = p[P_HPF_MG]!;
    const hpfEg2 = p[P_HPF_EG2]!;

    const lpfBaseHz = filterCutoffHz(p[P_LPF_CUTOFF]!);
    const lpfPeak = filterPeakK(p[P_LPF_PEAK]!);
    const lpfMg = p[P_LPF_MG]!;
    const lpfEg2 = p[P_LPF_EG2]!;

    const mgMorph = clamp(p[P_MG_WAVE]!, 0.001, 0.999);
    const mgInc = mgFreqHz(p[P_MG_FREQ]!) * invSr;

    const eg1Delay = p[P_EG1_DELAY]!;
    const eg1Attack = p[P_EG1_ATTACK]!;
    const eg1Release = p[P_EG1_RELEASE]!;

    const eg2Hold = p[P_EG2_HOLD]!;
    const eg2Attack = p[P_EG2_ATTACK]!;
    const eg2Decay = p[P_EG2_DECAY]!;
    const eg2Sustain = p[P_EG2_SUSTAIN]!;
    const eg2Release = p[P_EG2_RELEASE]!;

    const espTestSrcParam = Math.round(p[P_ESP_TEST_SOURCE]!);
    const espGain = p[P_ESP_GAIN]!;
    const espLowHz = espLowCutHz(p[P_ESP_LOW_CUT]!);
    const espHighHz = espHighCutHz(p[P_ESP_HIGH_CUT]!);
    const espCvAdj = p[P_ESP_CV_ADJ]!;
    const espThresh = p[P_ESP_THRESH]!;
    const espPatched = (this.inputCounts[J_ESP_SIG_IN] ?? 0) > 0;

    const wheelVal = p[P_KBD_WHEEL]!;
    const kbdOctSt = Math.round(p[P_KBD_OCTAVE]!) * 12;
    const btnVal = this.momentaryDown ? 1 : 0;

    const extLen = extIn ? extIn.length : 0;

    for (let i = 0; i < numSamples; i++) {
      // 1. Keyboard CV (1.0 === 5 V / 5 octaves) & Gate
      const targetMidi = this.currentMidi + kbdOctSt;
      const targetCv = (targetMidi - MS20_BASE_MIDI) / 60;
      if (portaCoeff >= 1) {
        this.currentPitchCv = targetCv;
      } else {
        this.currentPitchCv += (targetCv - this.currentPitchCv) * portaCoeff;
      }
      const kbdCv = this.currentPitchCv;
      const kbdTrig = this.heldCount > 0 ? 1 : 0;

      // 2. Modulation Generator (continuous morph falling saw -> tri -> rising saw)
      const ph = this.mgPhase;
      const mgTri =
        ph < mgMorph
          ? -1 + (2 * ph) / mgMorph
          : 1 - (2 * (ph - mgMorph)) / (1 - mgMorph);
      const mgRect = ph < mgMorph ? 1 : 0;
      this.mgRectHigh = mgRect > 0.5;
      let nextMgPhase = ph + mgInc;
      if (nextMgPhase >= 1) nextMgPhase -= Math.floor(nextMgPhase);
      this.mgPhase = nextMgPhase;

      // 3. Noise sources
      const pink = this.noisePink.process(0.5);
      const white = this.noiseWhite.process(1.0);

      // 4. Envelopes (normalled from kbd_trig_out)
      const trigIn = this.readInput(J_TRIG_IN, kbdTrig);
      const eg1TrigIn = this.readInput(J_EG1_TRIG_IN, kbdTrig);
      const eg1 = this.eg1.process(eg1TrigIn > 0.4, eg1Delay, eg1Attack, eg1Release);
      const eg2 = this.eg2.process(trigIn > 0.4, eg2Hold, eg2Attack, eg2Decay, eg2Sustain, eg2Release);
      this.lastEg1Level = eg1;
      this.lastEg2Level = eg2;

      // 5. External Signal Processor (ESP)
      const extSample = extIn && i < extLen ? extIn[i]! : 0;
      const espSig = this.readInput(J_ESP_SIG_IN, extSample);
      const espMode = espPatched ? 0 : espTestSrcParam;
      this.esp.process(espSig, espMode, espGain, espLowHz, espHighHz, espCvAdj, espThresh);

      // 6. VCO-1 & VCO-2 (normalled pitch/FM inputs)
      const vco12Cv = this.readInput(J_VCO12_CV_IN, kbdCv);
      const vco2Cv = this.readInput(J_VCO2_CV_IN, vco12Cv);
      const totalExt = this.readInput(J_TOTAL_EXT_IN, mgTri);
      const freqIn = this.readInput(J_FREQ_IN, eg1);

      const fmSt = totalExt * fmMg * 12 + freqIn * fmEg1 * 36;
      const vco1Midi = clamp(MS20_BASE_MIDI + vco12Cv * 60 + vco1ScaleSt + tuneSt + fmSt, -24, 150);
      const vco2Midi = clamp(
        MS20_BASE_MIDI + vco2Cv * 60 + vco2ScaleSt + vco2PitchSt + tuneSt + fmSt,
        -24,
        150,
      );
      const freq1 = midiToFreq(vco1Midi);
      const freq2 = midiToFreq(vco2Midi);

      this.vco1.step(freq1, vco1Pw, false);
      this.vco2.step(freq2, 0.22, false);

      let vco1Audio: number;
      if (vco1WaveIdx === 0) vco1Audio = this.vco1.tri;
      else if (vco1WaveIdx === 1) vco1Audio = this.vco1.saw;
      else if (vco1WaveIdx === 2) vco1Audio = this.vco1.pulse;
      else vco1Audio = white;

      let vco2Audio: number;
      if (vco2WaveIdx === 0) vco2Audio = this.vco2.saw;
      else if (vco2WaveIdx === 1) vco2Audio = this.vco2.square;
      else if (vco2WaveIdx === 2) vco2Audio = this.vco2.pulse;
      else vco2Audio = vco1Audio * this.vco2.saw; // Authentic MS-20 Ring Mod

      // 7. Mixer + External Signal Input -> HPF -> LPF
      const extAudio = this.readInput(J_EXT_SIG_IN, 0);
      const mixOut = (vco1Audio * mixVco1 + vco2Audio * mixVco2) * 0.52 + extAudio * 0.72;

      const hpfCv = this.readInput(J_HPF_CV_IN, eg2);
      const lpfCv = this.readInput(J_LPF_CV_IN, eg2);

      const hpfModOct = clamp(totalExt * hpfMg * 4.5 + hpfCv * hpfEg2 * 6.5, -8, 10);
      const lpfModOct = clamp(totalExt * lpfMg * 4.5 + lpfCv * lpfEg2 * 6.5, -8, 10);
      const hpfHz = hpfBaseHz * Math.pow(2, hpfModOct);
      const lpfHz = lpfBaseHz * Math.pow(2, lpfModOct);

      const hpfOut = this.hpf.process(mixOut, hpfHz, hpfPeak, rev);
      const lpfOut = this.lpf.process(hpfOut, lpfHz, lpfPeak, rev);

      // 8. Auxiliary Patchable VCA
      const auxIn = this.readInput(J_AUX_VCA_IN, 0);
      const auxCv = clamp(this.readInput(J_AUX_VCA_CV, 0), 0, 1);
      const auxOut = auxIn * auxCv;

      // 9. Sample & Hold (un-normalled clock, authentic MS-20)
      const shClock = this.readInput(J_SH_CLOCK_IN, 0);
      const shIn = this.readInput(J_SH_IN, 0);
      const shClockHigh = shClock > 0.5;
      if (shClockHigh && !this.shPrevClockHigh) {
        this.shValue = shIn;
      }
      this.shPrevClockHigh = shClockHigh;

      // 10. Main VCA (normalled from eg2_out) + Soft Limiter
      const initGainCv = clamp(this.readInput(J_INIT_GAIN_IN, eg2), 0, 1);
      const mainRaw = lpfOut * initGainCv * masterVol;
      const limited = clamp(Math.tanh(mainRaw * 1.15), -0.98, 0.98);
      const safeOut = Number.isFinite(limited) ? limited : 0;

      outL[i] = safeOut;
      outR[i] = safeOut;

      const absOut = Math.abs(safeOut);
      if (absOut > this.peakSinceTelemetry) {
        this.peakSinceTelemetry = absOut;
      }

      // 11. Publish all output jacks (and commit prev frame for 1-sample cycle safety)
      jCurr[J_MAIN_OUT] = safeOut;
      jCurr[J_AUX_VCA_OUT] = auxOut;
      jCurr[J_KBD_CV_OUT] = kbdCv;
      jCurr[J_KBD_TRIG_OUT] = kbdTrig;
      jCurr[J_WHEEL_OUT] = wheelVal;
      jCurr[J_BTN_OUT] = btnVal;
      jCurr[J_MG_TRI_OUT] = mgTri;
      jCurr[J_MG_RECT_OUT] = mgRect;
      jCurr[J_NOISE_PINK_OUT] = pink;
      jCurr[J_NOISE_WHITE_OUT] = white;
      jCurr[J_EG1_OUT] = eg1;
      jCurr[J_EG1_REV_OUT] = 1 - eg1;
      jCurr[J_EG2_OUT] = eg2;
      jCurr[J_EG2_REV_OUT] = 1 - eg2;
      jCurr[J_SH_OUT] = this.shValue;
      jCurr[J_ESP_AMP_OUT] = this.esp.ampOut;
      jCurr[J_ESP_BPF_OUT] = this.esp.bpfOut;
      jCurr[J_ESP_FV_OUT] = this.esp.fvCvOut;
      jCurr[J_ESP_ENV_OUT] = this.esp.envOut;
      jCurr[J_ESP_TRIG_OUT] = this.esp.trigOut;

      jPrev.set(jCurr);
    }
  }

  public getTelemetry(): Ms20TelemetryFrame {
    const peak = this.peakSinceTelemetry;
    this.peakSinceTelemetry = 0;
    return {
      type: 'telemetry',
      peak,
      mgOn: this.mgRectHigh,
      eg1Level: this.lastEg1Level,
      eg2Level: this.lastEg2Level,
      espPeak: this.esp.peakLed,
      espTrig: this.esp.trigLed,
      gateOn: this.heldCount > 0,
      activeNotes: this.heldCount,
    };
  }
}
