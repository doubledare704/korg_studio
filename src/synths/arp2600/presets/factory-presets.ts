import {
  clampParam,
  createDefaultParams,
  type ParamId,
  type ParamState,
} from '../shared/params.ts';
import { CABLE_COLORS, type JackId, type PatchCable } from '../shared/patch-spec.ts';
import { midiToFreq } from '../shared/scales.ts';

export interface ArpPreset {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly description: string;
  readonly patchTip: string;
  readonly params: ParamState;
  readonly cables: PatchCable[];
}

type CableInput = readonly [from: JackId, to: JackId, colorIdx?: number];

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
  const entry = CABLE_COLORS[index % CABLE_COLORS.length];
  return entry ? entry.hex : '#ff6d1f';
}

function makePreset(
  id: string,
  name: string,
  category: string,
  description: string,
  patchTip: string,
  overrides: Partial<Record<ParamId, number>>,
  cables: readonly CableInput[] = [],
): ArpPreset {
  const params = createDefaultParams();
  for (const [key, value] of Object.entries(overrides) as [ParamId, number | undefined][]) {
    if (value !== undefined) {
      params[key] = clampParam(key, value);
    }
  }

  const builtCables: PatchCable[] = cables.map(([from, to, colorIdx], idx) => ({
    id: `${id}-c${idx + 1}`,
    from,
    to,
    color: colorAt(colorIdx ?? idx),
  }));

  return { id, name, category, description, patchTip, params, cables: builtCables };
}

export const FACTORY_PRESETS: readonly ArpPreset[] = [
  makePreset(
    'init',
    'Init (Classic Saw Bass)',
    'Bass',
    'Zero-cable normalled signal path: three stacked oscillators through the Type I 4012 ladder filter with a punchy exponential ADSR.',
    'Everything flows through internal normalling. Try raising VCO-2 FM or VCF Resonance to sculpt classic analog bite without a single cable.',
    {
      vco1Freq: noteNorm(48), // C3
      vco1Fine: 0,
      vco2Freq: noteNorm(48), // C3
      vco2Fine: 0.025,
      vco2Pw: 0.42,
      vco3Freq: noteNorm(48), // C3
      vco3Fine: -0.02,
      vcfType: 0,
      vcfFreq: hzToVcfNorm(280),
      vcfRes: 0.34,
      vcfInVco1: 0.56,
      vcfInVco2: 0.5,
      vcfInVco3: 0.72,
      vcfCvKbd: 0.55,
      vcfCvAdsr: 0.62,
      vcaIn1: 0.88,
      vcaIn2: 0,
      vcaCvAr: 0,
      vcaCvAdsr: 0.92,
      mixIn1: 0,
      mixIn2: 0.88,
      reverbL: 0.12,
      reverbR: 0.14,
      masterVol: 0.72,
      adsrA: 0.01,
      adsrD: 0.32,
      adsrS: 0.42,
      adsrR: 0.22,
    },
  ),

  makePreset(
    'trucker-bass',
    'Trucker Bass',
    'Bass',
    'Patch Book #3 classic: dual hard-driving sawtooth oscillators an octave apart hitting a snappy, resonant Type I 4012 filter sweep.',
    'Patch VCO-1 and VCO-2 SAW outputs straight into the VCF mixer to replace their normalled square/pulse waves. Sweep INIT FREQ for growling acid accents.',
    {
      vco1Freq: noteNorm(48), // C3
      vco1Fine: 0.012,
      vco2Freq: noteNorm(36), // C2 sub octave
      vco2Fine: -0.018,
      vco3Freq: noteNorm(48),
      vcfType: 0,
      vcfFreq: hzToVcfNorm(180),
      vcfRes: 0.68,
      vcfInVco1: 0.78,
      vcfInVco2: 0.72,
      vcfInVco3: 0,
      vcfCvKbd: 0.62,
      vcfCvAdsr: 0.76,
      vcaIn1: 0.9,
      vcaIn2: 0,
      vcaCvAr: 0,
      vcaCvAdsr: 0.94,
      mixIn1: 0,
      mixIn2: 0.9,
      reverbL: 0.06,
      reverbR: 0.07,
      masterVol: 0.72,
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
    'big-band-brass',
    'Big Band Brass',
    'Brass',
    'Patch Book #30 iconic triad stab: VCO-1 at C3, VCO-2 at F3, and VCO-3 at G3 soaring through a blooming brassy ADSR filter contour.',
    'Drop VCO-3 INIT FREQ down to G2 (~98 Hz) for a heavier trombone-anchored chord. Slow ADSR Attack slightly for swollen section hits.',
    {
      vco1Freq: noteNorm(48), // C3
      vco1Fine: 0,
      vco2Freq: noteNorm(53), // F3
      vco2Fine: 0.01,
      vco3Freq: noteNorm(55), // G3
      vco3Fine: -0.012,
      vcfType: 0,
      vcfFreq: hzToVcfNorm(320),
      vcfRes: 0.28,
      vcfInVco1: 0.62,
      vcfInVco2: 0.56,
      vcfInVco3: 0.58,
      vcfCvKbd: 0.65,
      vcfCvAdsr: 0.68,
      vcaIn1: 0.86,
      vcaIn2: 0,
      vcaCvAr: 0.25,
      vcaCvAdsr: 0.85,
      mixIn1: 0,
      mixIn2: 0.86,
      reverbL: 0.22,
      reverbR: 0.25,
      masterVol: 0.64,
      adsrA: 0.16,
      adsrD: 0.42,
      adsrS: 0.62,
      adsrR: 0.24,
      arA: 0.14,
      arR: 0.26,
      kbdLfoRate: 0.55,
      kbdLfoDepth: 0.08,
    },
    [
      ['vco1_saw', 'vcf_in_vco1', 0],
      ['vco2_saw', 'vcf_in_vco2', 1],
    ],
  ),

  makePreset(
    'string-sweetener',
    'String Sweetener',
    'Pad / Strings',
    'Patch Book #6 lush ensemble: detuned octaves with hollow PWM shimmer, slow linear AR swell, natural vibrato, and wide spring reverb.',
    'Linear AR envelope gives strings a gentler bow onset than exponential ADSR. Adjust KBD VIBRATO or REV L/R for intimate chamber vs hall width.',
    {
      vco1Freq: noteNorm(48), // C3
      vco1Fine: 0.018,
      vco2Freq: noteNorm(48), // C3
      vco2Fine: -0.024,
      vco2Pw: 0.32,
      vco2Pwm: 0.35,
      vco3Freq: noteNorm(60), // C4 shimmer octave
      vco3Fine: 0.012,
      vco3Pw: 0.48,
      vco3Pwm: 0.12,
      vcfType: 0,
      vcfFreq: hzToVcfNorm(1900),
      vcfRes: 0.14,
      vcfInRing: 0.25,
      vcfInVco1: 0.58,
      vcfInVco2: 0.52,
      vcfInVco3: 0.42,
      vcfCvKbd: 0.72,
      vcfCvAdsr: 0.24,
      vcaIn1: 0.88,
      vcaIn2: 0,
      vcaCvAr: 0.9,
      vcaCvAdsr: 0,
      mixIn1: 0,
      mixIn2: 0.86,
      reverbL: 0.42,
      reverbR: 0.46,
      masterVol: 0.64,
      adsrA: 0.52,
      adsrD: 0.5,
      adsrS: 0.72,
      adsrR: 0.6,
      arA: 0.56,
      arR: 0.62,
      kbdLfoRate: 0.52,
      kbdLfoWave: 0,
      kbdLfoDepth: 0.14,
    },
    [
      ['vco1_saw', 'vcf_in_vco1', 0],
      ['vco2_tri', 'vcf_in_ring', 3],
    ],
  ),

  makePreset(
    'r2d2-droid',
    'R2-D2 Droid Talk',
    'FX / Sci-Fi',
    'Expressive astromech chatter driven by S/H clock, slewed glides via Lag Processor, resonant VCF chirps, and AC-coupled Ring Mod overtones.',
    'Runs automatically via the S/H CLK -> AR & ADSR triggers, or hold Manual Gate / keys to pitch-shift the droid vocabulary. Tweak S/H RATE for speed.',
    {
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
      vcfInRing: 0.45,
      vcfInVco1: 0.55,
      vcfInVco2: 0.2,
      vcfInVco3: 0,
      vcfCvKbd: 0.4,
      vcfCvAdsr: 0.72,
      vcfCvVco2: 0.18,
      vcaIn1: 0.65,
      vcaIn2: 0.55,
      vcaCvAr: 0.78,
      vcaCvAdsr: 0.35,
      mixIn1: 0,
      mixIn2: 0.86,
      reverbL: 0.24,
      reverbR: 0.28,
      masterVol: 0.62,
      ringMode: 0,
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
      ['sh_out', 'vcf_cv_adsr', 3],
      ['sh_out', 'lag_in', 1],
      ['lag_out', 'vco1_fm_adsr', 0],
      ['clk_out', 'adsr_gate_in', 2],
    ],
  ),

  makePreset(
    'scifi-sh',
    'Sci-Fi Computer S&H',
    'FX / Sci-Fi',
    'Classic stepped random mainframe telemetry: S/H clock drives the AR envelope while the passive Multiple splits random CV to filter cutoff and PWM.',
    'Play low or high notes to transpose the whole random computer sequence. Push VCF RESONANCE past 80% for liquid singing pings in spring reverb.',
    {
      vco1Freq: noteNorm(55), // G3
      vco1Kbd: 1,
      vco1FmSh: 0.78,
      vco1FmVco2: 0.08,
      vco2Freq: noteNorm(67), // G4
      vco2Kbd: 1,
      vco2Pw: 0.35,
      vco2FmSh: 0.62,
      vco3Freq: noteNorm(43), // G2
      vco3Kbd: 1,
      vco3Pwm: 0.55,
      vco3FmSh: 0.35,
      vcfType: 0,
      vcfFreq: hzToVcfNorm(520),
      vcfRes: 0.8,
      vcfInVco1: 0.68,
      vcfInVco2: 0.45,
      vcfInVco3: 0.28,
      vcfCvKbd: 0.35,
      vcfCvAdsr: 0.66,
      vcaIn1: 0.85,
      vcaIn2: 0,
      vcaCvAr: 0.9,
      vcaCvAdsr: 0,
      mixIn1: 0,
      mixIn2: 0.86,
      reverbL: 0.46,
      reverbR: 0.5,
      masterVol: 0.62,
      shClockRate: 0.59,
      shLevel: 0.88,
      noiseColor: 1,
      noiseLevel: 0.9,
      arA: 0.015,
      arR: 0.3,
      arTrigSrc: 1, // S/H CLK
    },
    [
      ['sh_out', 'mult_1', 3],
      ['mult_2', 'vcf_cv_adsr', 1],
      ['mult_3', 'vco3_pwm', 4],
    ],
  ),

  makePreset(
    'metallic-bell',
    'Metallic Bell (Ring Mod)',
    'Percussion',
    'Crystalline inharmonic tubular bell using AC-coupled Ring Modulation (1 : 2.414 ratio) fed straight into VCA IN 2 with a long shimmering decay.',
    'VCA IN 1 is zeroed so only pure Ring Mod passes to the output. Slowly shift VCO-2 INIT FREQ to tune between church chimes, gamelan, and clangorous gongs.',
    {
      vco1Freq: noteNorm(60), // C4
      vco1Kbd: 1,
      vco1FmVco2: 0.12,
      vco2Freq: hzToVcoNorm(midiToFreq(60) * 2.414), // inharmonic tubular overtone
      vco2Kbd: 1,
      vco3Freq: noteNorm(60),
      vcfInVco1: 0,
      vcfInVco2: 0,
      vcfInVco3: 0,
      vcaIn1: 0,
      vcaIn2: 1,
      vcaCvAr: 0,
      vcaCvAdsr: 0.96,
      mixIn1: 0,
      mixIn2: 0.88,
      reverbL: 0.52,
      reverbR: 0.56,
      masterVol: 0.65,
      ringMode: 0, // AC-coupled AUDIO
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
    'thunder-surf',
    'Thunder & Surf (Noise)',
    'FX / Sci-Fi',
    'Low-frequency ocean noise sculpted by a glacial LF VCO-2 sine wave sweeping the resonant filter cutoff, with rolling thunder swells on key trigger.',
    'VCA INIT GAIN keeps gentle surf breathing continuously. Strike low keys for distant thunderclaps; nudge S/H LEVEL or VCO-2 LF speed for stormier swells.',
    {
      vco2Mode: 1, // LF mode
      vco2Freq: hzToVcoNorm(0.18, true),
      vco2Kbd: 0,
      vco2FmSh: 0.22,
      vcfType: 0,
      vcfFreq: hzToVcfNorm(240),
      vcfRes: 0.42,
      vcfInVco1: 0,
      vcfInVco2: 0,
      vcfInVco3: 0,
      vcfInNoise: 0.95,
      vcfCvKbd: 0.25,
      vcfCvAdsr: 0.45,
      vcfCvVco2: 0.52,
      vcaInitGain: 0.16,
      vcaIn1: 0.95,
      vcaIn2: 0,
      vcaCvAr: 0,
      vcaCvAdsr: 0.8,
      mixIn1: 0,
      mixIn2: 0.88,
      reverbL: 0.48,
      reverbR: 0.52,
      masterVol: 0.68,
      noiseColor: 0.34, // Low-Freq / Pink surf
      noiseLevel: 0.95,
      shClockRate: 0.22,
      shLevel: 0.65,
      adsrA: 0.42,
      adsrD: 0.68,
      adsrS: 0.55,
      adsrR: 0.78,
    },
    [
      ['vco2_sine', 'vcf_cv_vco2', 3],
      ['sh_out', 'vco2_fm_sh', 1],
    ],
  ),

  makePreset(
    'deep-kick',
    'Deep Kick Drum',
    'Percussion',
    'Instant analog bass drum: pure VCO-2 sine body hammered by an exponential ADSR pitch drop and a resonant 4012 low-end thump.',
    'KYBD tracking is OFF so every key fires the same tuned 48 Hz punch. Raise VCF NOISE slightly for sharper beater click, or AR RELEASE for 808 booms.',
    {
      vco1Freq: noteNorm(36),
      vco1Kbd: 0,
      vco2Freq: hzToVcoNorm(48), // 48 Hz sub kick
      vco2Kbd: 0,
      vco2FmAdsr: 0.48,
      vcfType: 0,
      vcfFreq: hzToVcfNorm(78),
      vcfRes: 0.72,
      vcfInVco1: 0,
      vcfInVco2: 0.95,
      vcfInVco3: 0,
      vcfInNoise: 0.08,
      vcfCvKbd: 0,
      vcfCvAdsr: 0.58,
      vcaIn1: 0.96,
      vcaIn2: 0,
      vcaCvAr: 0.92,
      vcaCvAdsr: 0,
      mixIn1: 0,
      mixIn2: 0.92,
      reverbL: 0.04,
      reverbR: 0.05,
      masterVol: 0.8,
      noiseColor: 0.72,
      noiseLevel: 0.35,
      adsrA: 0.001,
      adsrD: 0.24,
      adsrS: 0,
      adsrR: 0.14,
      arA: 0.001,
      arR: 0.3,
    },
    [
      ['vco2_sine', 'vcf_in_vco2', 0],
      ['adsr_out', 'vco2_fm_adsr', 2],
    ],
  ),

  makePreset(
    'sync-lead',
    'Sync Lead (Mod)',
    'Lead',
    'Biting hard-sync solo voice: VCO-1 locks VCO-2 phase while the exponential ADSR sweeps VCO-2 pitch across screaming harmonic bands.',
    'Engage PORTA and play legato runs to make the synced harmonics tear through the mix. Vary VCO-2 ADSR FM depth for subtle bite vs full laser roar.',
    {
      vco1Freq: noteNorm(48), // C3 master
      vco1Kbd: 1,
      vco2Freq: noteNorm(60), // C4 synced slave
      vco2Kbd: 1,
      vco2Sync: 1,
      vco2Pw: 0.46,
      vco2Pwm: 0.24,
      vco2FmAdsr: 0.62,
      vco3Freq: noteNorm(48), // C3 grounding saw
      vco3Fine: -0.018,
      vco3Kbd: 1,
      vcfType: 0,
      vcfFreq: hzToVcfNorm(1250),
      vcfRes: 0.38,
      vcfInVco1: 0.32,
      vcfInVco2: 0.85,
      vcfInVco3: 0.22,
      vcfCvKbd: 0.72,
      vcfCvAdsr: 0.42,
      vcaIn1: 0.9,
      vcaIn2: 0,
      vcaCvAr: 0,
      vcaCvAdsr: 0.92,
      mixIn1: 0,
      mixIn2: 0.88,
      reverbL: 0.22,
      reverbR: 0.26,
      masterVol: 0.66,
      adsrA: 0.008,
      adsrD: 0.42,
      adsrS: 0.32,
      adsrR: 0.24,
      kbdPortamento: 0.14,
      kbdLfoRate: 0.56,
      kbdLfoDepth: 0.12,
    },
    [
      ['vco2_saw', 'vcf_in_vco2', 0],
      ['adsr_out', 'vco2_fm_adsr', 2],
    ],
  ),

  makePreset(
    'autopan-switch',
    'Auto-Pan Switch',
    'Stereo / Motion',
    'Bidirectional Electronic Switch clocked by the internal S/H oscillator, alternating VCA OUT sharply between the left and right stereo bus inputs.',
    'Turn S/H RATE up into audio speeds for wild ring-like stereo tremolo, or down for hypnotic hard-panned dub chords across headphones.',
    {
      vco1Freq: noteNorm(48), // C3
      vco2Freq: noteNorm(55), // G3
      vco2Fine: 0.02,
      vco2Pwm: 0.3,
      vco3Freq: noteNorm(60), // C4
      vco3Fine: -0.02,
      vcfType: 1, // smooth 4072
      vcfFreq: hzToVcfNorm(780),
      vcfRes: 0.44,
      vcfInVco1: 0.55,
      vcfInVco2: 0.5,
      vcfInVco3: 0.48,
      vcfCvKbd: 0.65,
      vcfCvAdsr: 0.56,
      vcaIn1: 0.88,
      vcaIn2: 0,
      vcaCvAr: 0,
      vcaCvAdsr: 0.9,
      mixIn1: 0,
      mixIn2: 0.88,
      reverbL: 0.25,
      reverbR: 0.25,
      masterVol: 0.66,
      shClockRate: 0.54,
      adsrA: 0.02,
      adsrD: 0.38,
      adsrS: 0.68,
      adsrR: 0.36,
    },
    [
      ['vca_out', 'esw_c', 5],
      ['esw_a', 'left_in', 3],
      ['esw_b', 'right_in', 0],
    ],
  ),

  makePreset(
    'type2-warm-pad',
    'Type II Warm Pad',
    'Pad / Strings',
    'Silky duophonic pad featuring the ARP 4072 (Type II) band-limited filter, slow blooming envelopes, gentle vibrato, and stereo spring reverb.',
    'Play two-note intervals! In DUO mode, VCO-1 tracks your lowest held key while VCO-2 and VCO-3 track the highest key for expressive split harmony.',
    {
      vco1Freq: noteNorm(48), // C3 (low voice)
      vco1Fine: -0.015,
      vco2Freq: noteNorm(48), // C3 (high voice)
      vco2Fine: 0.022,
      vco2Pw: 0.42,
      vco2Pwm: 0.38,
      vco3Freq: noteNorm(60), // C4 (high voice octave)
      vco3Fine: -0.018,
      vco3Pw: 0.55,
      vco3Pwm: 0.16,
      vcfType: 1, // II · 4072
      vcfFreq: hzToVcfNorm(540),
      vcfRes: 0.22,
      vcfInRing: 0.28,
      vcfInVco1: 0.62,
      vcfInVco2: 0.48,
      vcfInVco3: 0.42,
      vcfCvKbd: 0.58,
      vcfCvAdsr: 0.46,
      vcaIn1: 0.85,
      vcaIn2: 0,
      vcaCvAr: 0,
      vcaCvAdsr: 0.88,
      mixIn1: 0,
      mixIn2: 0.86,
      reverbL: 0.48,
      reverbR: 0.54,
      masterVol: 0.62,
      adsrA: 0.48,
      adsrD: 0.56,
      adsrS: 0.68,
      adsrR: 0.68,
      arA: 0.44,
      arR: 0.66,
      kbdDuophonic: 1, // DUO
      kbdLfoRate: 0.46,
      kbdLfoWave: 0,
      kbdLfoDepth: 0.1,
    },
    [
      ['vco1_saw', 'vcf_in_vco1', 0],
      ['vco2_tri', 'vcf_in_ring', 3],
    ],
  ),
];
