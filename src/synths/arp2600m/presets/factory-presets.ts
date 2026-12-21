import {
  clampArp2600mParam,
  createDefaultArp2600mParams,
  type Arp2600mParamId,
  type Arp2600mParamState,
} from '../shared/params.ts';
import {
  ARP2600M_CABLE_COLORS,
  type Arp2600mJackId,
  type Arp2600mPatchCable,
} from '../shared/patch-spec.ts';
import { midiToFreq } from '../shared/scales.ts';

export interface Arp2600mPreset {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly description: string;
  readonly patchTip: string;
  readonly params: Arp2600mParamState;
  readonly cables: Arp2600mPatchCable[];
}

type CableInput = readonly [from: Arp2600mJackId, to: Arp2600mJackId, colorIdx?: number];

function hzToVcoNorm(freqHz: number, isLf = false): number {
  const base = isLf ? 0.03 : 10;
  const raw = Math.log10(freqHz / base) / 3;
  return Math.max(0, Math.min(1, Math.round(raw * 100000) / 100000));
}

function noteNorm(midi: number, isLf = false): number {
  return hzToVcoNorm(midiToFreq(midi), isLf);
}

function hzToVcfNorm(freqHz: number): number {
  const raw = Math.log(freqHz / 10) / Math.log(1600);
  return Math.max(0, Math.min(1, Math.round(raw * 100000) / 100000));
}

function colorAt(index: number): string {
  const entry = ARP2600M_CABLE_COLORS[index % ARP2600M_CABLE_COLORS.length];
  return entry ? entry.hex : '#7aa7e8';
}

function makePreset(
  id: string,
  name: string,
  category: string,
  description: string,
  patchTip: string,
  overrides: Partial<Record<Arp2600mParamId, number>>,
  cables: readonly CableInput[] = [],
): Arp2600mPreset {
  const params = createDefaultArp2600mParams();
  for (const [key, value] of Object.entries(overrides) as [Arp2600mParamId, number | undefined][]) {
    if (value !== undefined) {
      params[key] = clampArp2600mParam(key, value);
    }
  }

  const builtCables: Arp2600mPatchCable[] = cables.map(([from, to, colorIdx], idx) => ({
    id: `${id}-c${idx + 1}`,
    from,
    to,
    color: colorAt(colorIdx ?? idx),
  }));

  return { id, name, category, description, patchTip, params, cables: builtCables };
}

export const ARP2600M_FACTORY_PRESETS: readonly Arp2600mPreset[] = [
  makePreset(
    'init',
    'Init (Blue Marvin 4012)',
    'Bass',
    'Zero-cable normalled 2600 M signal path: three stacked oscillators into the Type I 4012 ladder filter with punchy exponential ADSR and a hint of compact spring reverb.',
    'Everything routes through internal normalling. Toggle VCF TYPE between I · 4012 and II · 4072 or nudge the stereo L/R speaker levels to shape the room.',
    {
      powerOn: 1,
      vco1Freq: noteNorm(48), // C3
      vco1Fine: 0,
      vco2Freq: noteNorm(48), // C3
      vco2Fine: 0.024,
      vco2Pw: 0.44,
      vco3Freq: noteNorm(48), // C3
      vco3Fine: -0.02,
      vcfType: 0,
      vcfFreq: hzToVcfNorm(300),
      vcfRes: 0.34,
      vcfInVco1: 0.56,
      vcfInVco2: 0.5,
      vcfInVco3: 0.68,
      vcfCvKbd: 0.55,
      vcfCvAdsr: 0.62,
      vcaIn1: 0.86,
      vcaIn2: 0,
      vcaCvAr: 0,
      vcaCvAdsr: 0.92,
      mixIn1: 0,
      mixIn2: 0.86,
      reverbL: 0.14,
      reverbR: 0.16,
      leftSpeakerVol: 0.72,
      rightSpeakerVol: 0.72,
      adsrA: 0.01,
      adsrD: 0.32,
      adsrS: 0.44,
      adsrR: 0.22,
    },
  ),

  makePreset(
    'trucker-bass',
    'Trucker Bass M',
    'Bass',
    'Dual sawtooth oscillators an octave apart patched directly into the VCF mixer, driving a snappy, resonant Type I 4012 bass sweep.',
    'VCO-1 and VCO-2 SAW outputs override their normalled square/pulse waves. Push VCF RESONANCE slightly higher for aggressive rubbery acid accents.',
    {
      powerOn: 1,
      vco1Freq: noteNorm(48), // C3
      vco1Fine: 0.012,
      vco2Freq: noteNorm(36), // C2 sub octave
      vco2Fine: -0.018,
      vco3Freq: noteNorm(48),
      vcfType: 0,
      vcfFreq: hzToVcfNorm(185),
      vcfRes: 0.66,
      vcfInVco1: 0.76,
      vcfInVco2: 0.72,
      vcfInVco3: 0,
      vcfCvKbd: 0.62,
      vcfCvAdsr: 0.76,
      vcaIn1: 0.88,
      vcaIn2: 0,
      vcaCvAr: 0,
      vcaCvAdsr: 0.92,
      mixIn1: 0,
      mixIn2: 0.88,
      reverbL: 0.08,
      reverbR: 0.09,
      leftSpeakerVol: 0.74,
      rightSpeakerVol: 0.74,
      adsrA: 0.005,
      adsrD: 0.24,
      adsrS: 0.26,
      adsrR: 0.16,
      kbdPortamento: 0.08,
    },
    [
      ['vco1_saw', 'vcf_in_vco1', 0],
      ['vco2_saw', 'vcf_in_vco2', 1],
    ],
  ),

  makePreset(
    'mod-wheel-lead',
    'Mod Wheel Lead',
    'Lead',
    'Showcases the 2600 M front-panel MOD CV (0..+7 V MIDI CC#01) split via the 4-way passive MULTIPLE to sweep both VCF cutoff and VCO-2 pulse width simultaneously.',
    'Play with MOD WHEEL parked around 45% or sweep it live from 0 to +7 V to bloom from a warm woody pulse lead into a wide singing solo.',
    {
      powerOn: 1,
      vco1Freq: noteNorm(48), // C3
      vco1Fine: 0.01,
      vco2Freq: noteNorm(48), // C3
      vco2Fine: -0.016,
      vco2Pw: 0.34,
      vco2Pwm: 0.62,
      vco3Freq: noteNorm(60), // C4 brilliance
      vco3Fine: 0.014,
      vcfType: 0,
      vcfFreq: hzToVcfNorm(360),
      vcfRes: 0.42,
      vcfInVco1: 0.62,
      vcfInVco2: 0.66,
      vcfInVco3: 0.28,
      vcfCvKbd: 0.68,
      vcfCvAdsr: 0.42,
      vcfCvVco2: 0.72,
      vcaIn1: 0.88,
      vcaIn2: 0,
      vcaCvAr: 0,
      vcaCvAdsr: 0.92,
      mixIn1: 0,
      mixIn2: 0.88,
      reverbL: 0.24,
      reverbR: 0.28,
      leftSpeakerVol: 0.72,
      rightSpeakerVol: 0.72,
      adsrA: 0.008,
      adsrD: 0.36,
      adsrS: 0.62,
      adsrR: 0.28,
      kbdPortamento: 0.1,
      kbdModWheel: 0.45,
    },
    [
      ['mod_cv_out', 'mult_1', 3],
      ['mult_2', 'vcf_cv_vco2', 0],
      ['mult_3', 'vco2_pwm', 1],
      ['vco1_saw', 'vcf_in_vco1', 5],
    ],
  ),

  makePreset(
    'duo-split-fifth',
    'Duo Split Fifths',
    'Duophonic',
    'Classic ARP 2600 M duophonic voice split: KBD CV-1 steers VCO-1 on the lowest held note while KBD CV-2 drives VCO-2 tuned a fifth up in warm compact spring reverb.',
    'Play single notes for a bold fifth+octave interval stack, or hold two keys to split bass and melody independently across VCO-1 and VCO-2/VCO-3.',
    {
      powerOn: 1,
      kbdVoiceMode: 1, // DUO
      vco1Freq: noteNorm(48), // C3 (low voice)
      vco1Fine: -0.012,
      vco2Freq: noteNorm(55), // G3 (upper voice +5th)
      vco2Fine: 0.015,
      vco2Pw: 0.46,
      vco3Freq: noteNorm(60), // C4 (upper voice octave shimmer)
      vco3Fine: -0.014,
      vcfType: 0,
      vcfFreq: hzToVcfNorm(620),
      vcfRes: 0.26,
      vcfInRing: 0.22,
      vcfInVco1: 0.68,
      vcfInVco2: 0.56,
      vcfInVco3: 0.26,
      vcfCvKbd: 0.6,
      vcfCvAdsr: 0.52,
      vcaIn1: 0.86,
      vcaIn2: 0,
      vcaCvAr: 0,
      vcaCvAdsr: 0.9,
      mixIn1: 0,
      mixIn2: 0.86,
      reverbL: 0.34,
      reverbR: 0.38,
      leftSpeakerVol: 0.68,
      rightSpeakerVol: 0.68,
      adsrA: 0.06,
      adsrD: 0.4,
      adsrS: 0.66,
      adsrR: 0.42,
    },
    [
      ['kbd_cv1_out', 'vco1_cv', 0],
      ['kbd_cv2_out', 'vco2_cv', 4],
      ['vco1_saw', 'vcf_in_vco1', 1],
      ['vco2_tri', 'vcf_in_ring', 3],
    ],
  ),

  makePreset(
    'big-band-brass',
    'Compact Brass Trio',
    'Brass',
    'Iconic three-oscillator brass triad (C3, F3, G3) soaring through a blooming Type I 4012 filter envelope and tight compact spring ambience.',
    'Drop VCO-3 INIT FREQ down an octave to G2 (~98 Hz) for a heavier horn section hit, or lengthen ADSR ATTACK for lush cinematic swells.',
    {
      powerOn: 1,
      vco1Freq: noteNorm(48), // C3
      vco1Fine: 0,
      vco2Freq: noteNorm(53), // F3
      vco2Fine: 0.01,
      vco3Freq: noteNorm(55), // G3
      vco3Fine: -0.012,
      vcfType: 0,
      vcfFreq: hzToVcfNorm(320),
      vcfRes: 0.28,
      vcfInVco1: 0.6,
      vcfInVco2: 0.54,
      vcfInVco3: 0.56,
      vcfCvKbd: 0.65,
      vcfCvAdsr: 0.68,
      vcaIn1: 0.84,
      vcaIn2: 0,
      vcaCvAr: 0.24,
      vcaCvAdsr: 0.84,
      mixIn1: 0,
      mixIn2: 0.84,
      reverbL: 0.22,
      reverbR: 0.25,
      leftSpeakerVol: 0.66,
      rightSpeakerVol: 0.66,
      adsrA: 0.16,
      adsrD: 0.42,
      adsrS: 0.62,
      adsrR: 0.24,
      arA: 0.14,
      arR: 0.26,
    },
    [
      ['vco1_saw', 'vcf_in_vco1', 0],
      ['vco2_saw', 'vcf_in_vco2', 1],
    ],
  ),

  makePreset(
    'type2-woody-lead',
    '4072 Woody Lead',
    'Lead',
    'Band-limited Type II 4072 (~9.4 kHz ceiling) filter paired with hard-synced VCO-2, portamento glide, and front-panel MOD CV routed straight to VCO-2 FM.',
    'Engage legato runs and sweep the MOD WHEEL to pull the synced slave oscillator across creamy, woody harmonic formants.',
    {
      powerOn: 1,
      vco1Freq: noteNorm(48), // C3 master
      vco1Kbd: 1,
      vco2Freq: noteNorm(55), // G3 synced slave base
      vco2Kbd: 1,
      vco2Sync: 1,
      vco2Pw: 0.46,
      vco2FmAdsr: 0.55,
      vco3Freq: noteNorm(48), // C3 grounding saw
      vco3Fine: -0.016,
      vco3Kbd: 1,
      vcfType: 1, // II · 4072
      vcfFreq: hzToVcfNorm(1150),
      vcfRes: 0.36,
      vcfInVco1: 0.34,
      vcfInVco2: 0.82,
      vcfInVco3: 0.24,
      vcfCvKbd: 0.72,
      vcfCvAdsr: 0.42,
      vcaIn1: 0.88,
      vcaIn2: 0,
      vcaCvAr: 0,
      vcaCvAdsr: 0.92,
      mixIn1: 0,
      mixIn2: 0.88,
      reverbL: 0.22,
      reverbR: 0.26,
      leftSpeakerVol: 0.68,
      rightSpeakerVol: 0.68,
      adsrA: 0.008,
      adsrD: 0.42,
      adsrS: 0.48,
      adsrR: 0.26,
      kbdPortamento: 0.14,
      kbdModWheel: 0.35,
    },
    [
      ['vco2_saw', 'vcf_in_vco2', 0],
      ['mod_cv_out', 'vco2_fm_adsr', 2],
    ],
  ),

  makePreset(
    'string-ensemble',
    'Chamber Strings',
    'Pad / Strings',
    'Detuned octaves with hollow PWM shimmer, bowed linear AR envelope, and wide stereo compact spring reverb for intimate chamber warmth.',
    'Linear AR gives strings a smoother bow onset than exponential ADSR. Balance REV L and REV R or try toggling VCF TYPE II · 4072 for darker silk.',
    {
      powerOn: 1,
      vco1Freq: noteNorm(48), // C3
      vco1Fine: 0.018,
      vco2Freq: noteNorm(48), // C3
      vco2Fine: -0.024,
      vco2Pw: 0.32,
      vco2Pwm: 0.36,
      vco3Freq: noteNorm(60), // C4 shimmer octave
      vco3Fine: 0.012,
      vco3Pw: 0.48,
      vco3Pwm: 0.18,
      vcfType: 0,
      vcfFreq: hzToVcfNorm(1850),
      vcfRes: 0.14,
      vcfInRing: 0.24,
      vcfInVco1: 0.56,
      vcfInVco2: 0.5,
      vcfInVco3: 0.4,
      vcfCvKbd: 0.72,
      vcfCvAdsr: 0.24,
      vcaIn1: 0.86,
      vcaIn2: 0,
      vcaCvAr: 0.9,
      vcaCvAdsr: 0,
      mixIn1: 0,
      mixIn2: 0.84,
      reverbL: 0.44,
      reverbR: 0.48,
      leftSpeakerVol: 0.66,
      rightSpeakerVol: 0.66,
      adsrA: 0.52,
      adsrD: 0.5,
      adsrS: 0.72,
      adsrR: 0.6,
      arA: 0.56,
      arR: 0.62,
    },
    [
      ['vco1_saw', 'vcf_in_vco1', 0],
      ['vco2_tri', 'vcf_in_ring', 3],
    ],
  ),

  makePreset(
    'r2d2-droid',
    'Droid Chatter (S&H)',
    'FX / Sci-Fi',
    'Self-running astromech chatter: S/H random CV splits through the Multiple to chirp the VCF and slew VCO-1 pitch via Lag while AC Ring Mod adds robotic overtones.',
    'Runs continuously on the S/H CLK -> AR & ADSR triggers, or play keys to transpose the droid vocabulary. Adjust S/H RATE and LAG TIME for cadence.',
    {
      powerOn: 1,
      vco1Freq: noteNorm(67), // G4
      vco1Kbd: 1,
      vco1FmSh: 0.68,
      vco1FmAdsr: 0.36,
      vco1FmVco2: 0.28,
      vco2Freq: noteNorm(79), // G5
      vco2Kbd: 0,
      vco2FmSh: 0.42,
      vco2FmVco1: 0.32,
      vco3Freq: noteNorm(60),
      vcfType: 0,
      vcfFreq: hzToVcfNorm(900),
      vcfRes: 0.74,
      vcfInRing: 0.44,
      vcfInVco1: 0.54,
      vcfInVco2: 0.2,
      vcfInVco3: 0,
      vcfCvKbd: 0.4,
      vcfCvAdsr: 0.72,
      vcfCvVco2: 0.18,
      vcaIn1: 0.65,
      vcaIn2: 0.52,
      vcaCvAr: 0.78,
      vcaCvAdsr: 0.35,
      mixIn1: 0,
      mixIn2: 0.84,
      reverbL: 0.24,
      reverbR: 0.28,
      leftSpeakerVol: 0.65,
      rightSpeakerVol: 0.65,
      ringMode: 0, // AUDIO
      ringIn1: 0.9,
      ringIn2: 0.85,
      shClockRate: 0.66,
      shLevel: 0.92,
      noiseColor: 1,
      noiseLevel: 0.85,
      lagTime: 0.28,
      adsrA: 0.01,
      adsrD: 0.14,
      adsrS: 0.15,
      adsrR: 0.18,
      arA: 0.04,
      arR: 0.24,
      arTrigSrc: 1, // S/H CLK
    },
    [
      ['sh_out', 'mult_1', 3],
      ['mult_2', 'vcf_cv_adsr', 1],
      ['mult_3', 'lag_in', 4],
      ['lag_out', 'vco1_fm_adsr', 0],
      ['clk_out', 'adsr_gate_in', 2],
    ],
  ),

  makePreset(
    'ring-mod-bells',
    'Ring Mod Bells',
    'Percussion / Bells',
    'Inharmonic tubular bell built with AC-coupled Ring Modulation (1 : 2.414 ratio) fed straight into VCA IN 2 through crisp compact spring reverb.',
    'VCA IN 1 is muted so only pure Ring Mod passes through. Nudge VCO-2 INIT FREQ to morph between church chimes, gamelan, and clangorous gongs.',
    {
      powerOn: 1,
      vco1Freq: noteNorm(60), // C4
      vco1Kbd: 1,
      vco1FmVco2: 0.12,
      vco2Freq: hzToVcoNorm(midiToFreq(60) * 2.414), // metallic overtone ratio
      vco2Kbd: 1,
      vco3Freq: noteNorm(60),
      vcfInVco1: 0,
      vcfInVco2: 0,
      vcfInVco3: 0,
      vcaIn1: 0,
      vcaIn2: 0.95,
      vcaCvAr: 0,
      vcaCvAdsr: 0.94,
      mixIn1: 0,
      mixIn2: 0.86,
      reverbL: 0.48,
      reverbR: 0.52,
      leftSpeakerVol: 0.68,
      rightSpeakerVol: 0.68,
      ringMode: 0, // AUDIO
      ringIn1: 1,
      ringIn2: 1,
      adsrA: 0.002,
      adsrD: 0.72,
      adsrS: 0.08,
      adsrR: 0.74,
    },
    [
      ['vco1_sq', 'ring_in1', 1],
      ['vco2_tri', 'ring_in2', 4],
    ],
  ),

  makePreset(
    'esw-trance-gate',
    'E-Switch Rhythm',
    'Sequence / Gate',
    'Bidirectional Electronic Switch clocked by the Internal Clock, alternating between VCO-1 sawtooth and metallic Ring Mod into the pulsing 4012 filter.',
    'Adjust S/H RATE to lock the rhythmic gate to slow dub pulses or rapid pseudo-arpeggios; hold keys for brighter accented stabs.',
    {
      powerOn: 1,
      vco1Freq: noteNorm(48), // C3
      vco1Kbd: 1,
      vco2Freq: noteNorm(55), // G3
      vco2Kbd: 1,
      vco3Freq: noteNorm(36), // C2 subtle grounding tone
      vco3Kbd: 1,
      ringMode: 0,
      ringIn1: 0.9,
      ringIn2: 0.85,
      vcfType: 0,
      vcfFreq: hzToVcfNorm(360),
      vcfRes: 0.54,
      vcfInRing: 0,
      vcfInVco1: 0.84,
      vcfInVco2: 0,
      vcfInVco3: 0.22,
      vcfCvKbd: 0.58,
      vcfCvAdsr: 0.52,
      vcaInitGain: 0.14,
      vcaIn1: 0.88,
      vcaIn2: 0,
      vcaCvAr: 0.86,
      vcaCvAdsr: 0.28,
      mixIn1: 0,
      mixIn2: 0.86,
      reverbL: 0.28,
      reverbR: 0.32,
      leftSpeakerVol: 0.68,
      rightSpeakerVol: 0.68,
      shClockRate: 0.56,
      adsrA: 0.008,
      adsrD: 0.22,
      adsrS: 0.42,
      adsrR: 0.2,
      arA: 0.006,
      arR: 0.18,
      arTrigSrc: 1, // S/H CLK
    },
    [
      ['vco1_saw', 'esw_a', 0],
      ['ring_out', 'esw_b', 2],
      ['esw_c', 'vcf_in_vco1', 5],
    ],
  ),

  makePreset(
    'sci-fi-noise-wind',
    'Desert Wind & Surf',
    'FX / Ambient',
    'Continuous filtered pink noise sculpted by Lag-slewed Sample & Hold gusts and a glacial LF VCO-2 sine wave drifting through wide compact spring reverb.',
    'Self-playing via VCA INIT GAIN. Strike low notes to swell distant thunder gusts, or tweak NOISE COLOR from Low Freq surf toward whistling white wind.',
    {
      powerOn: 1,
      vco2Mode: 1, // LF mode
      vco2Freq: hzToVcoNorm(0.16, true),
      vco2Kbd: 0,
      vcfType: 0,
      vcfFreq: hzToVcfNorm(320),
      vcfRes: 0.58,
      vcfInVco1: 0,
      vcfInVco2: 0,
      vcfInVco3: 0,
      vcfInNoise: 0.95,
      vcfCvKbd: 0.22,
      vcfCvAdsr: 0.42,
      vcfCvVco2: 0.48,
      vcaInitGain: 0.34,
      vcaIn1: 0.92,
      vcaIn2: 0,
      vcaCvAr: 0,
      vcaCvAdsr: 0.55,
      mixIn1: 0,
      mixIn2: 0.86,
      reverbL: 0.5,
      reverbR: 0.54,
      leftSpeakerVol: 0.7,
      rightSpeakerVol: 0.7,
      noiseColor: 0.36, // Pink / Low-Freq wind
      noiseLevel: 0.95,
      shClockRate: 0.24,
      shLevel: 0.82,
      lagTime: 0.82,
      adsrA: 0.45,
      adsrD: 0.68,
      adsrS: 0.58,
      adsrR: 0.76,
    },
    [
      ['sh_out', 'lag_in', 3],
      ['lag_out', 'vcf_cv_vco2', 1],
      ['vco2_sine', 'vcf_cv_adsr', 0],
    ],
  ),

  makePreset(
    'env-fol-drums',
    'Env Follower Groove',
    'External / ESP',
    'Built-in 120 BPM drum loop routed through the 2600 M preamp and Envelope Follower, splitting dynamics via the Multiple to wah the VCF and pump the VCA.',
    'Self-grooving with zero mic needed. Hold keys to play pulsing synth bass carved by the drum transients, or switch TEST SRC to PULSE or EXT/MIC.',
    {
      powerOn: 1,
      preampTestSource: 1, // DRUM
      preampRange: 0, // x10
      preampGain: 0.65,
      envFolLevel: 0.9,
      vco1Freq: noteNorm(36), // C2 punchy bass layer
      vco1Kbd: 1,
      vco2Freq: noteNorm(48), // C3 octave layer
      vco2Fine: 0.015,
      vco2Kbd: 1,
      vco3Freq: noteNorm(36),
      vcfType: 0,
      vcfFreq: hzToVcfNorm(240),
      vcfRes: 0.56,
      vcfInRing: 0,
      vcfInVco1: 0.42,
      vcfInVco2: 0.32,
      vcfInVco3: 0,
      vcfInNoise: 0.78,
      vcfCvKbd: 0.35,
      vcfCvAdsr: 0.78,
      vcaInitGain: 0.14,
      vcaIn1: 0.9,
      vcaIn2: 0,
      vcaCvAr: 0.92,
      vcaCvAdsr: 0.25,
      mixIn1: 0,
      mixIn2: 0.86,
      reverbL: 0.16,
      reverbR: 0.18,
      leftSpeakerVol: 0.7,
      rightSpeakerVol: 0.7,
      lagTime: 0.24,
      adsrA: 0.008,
      adsrD: 0.26,
      adsrS: 0.38,
      adsrR: 0.2,
    },
    [
      ['pre_out', 'vcf_in_noise', 2],
      ['envfol_out', 'mult_1', 3],
      ['mult_2', 'vcf_cv_adsr', 1],
      ['mult_3', 'lag_in', 4],
      ['lag_out', 'vca_cv_ar', 0],
    ],
  ),
];
