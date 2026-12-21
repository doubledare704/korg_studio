import {
  clampMs20Param,
  createDefaultMs20Params,
  type Ms20ParamId,
  type Ms20ParamState,
} from '../shared/params.ts';
import {
  MS20_CABLE_COLORS,
  type Ms20JackId,
  type Ms20PatchCable,
} from '../shared/patch-spec.ts';

export interface Ms20Preset {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly description: string;
  readonly patchTip: string;
  readonly params: Ms20ParamState;
  readonly cables: Ms20PatchCable[];
}

type CableInput = readonly [from: Ms20JackId, to: Ms20JackId, colorIdx?: number];

function roundNorm(value: number): number {
  return Math.max(0, Math.min(1, Math.round(value * 100000) / 100000));
}

function hzToFilterNorm(freqHz: number): number {
  // Inverse of 50 * 300^norm
  return roundNorm(Math.log(freqHz / 50) / Math.log(300));
}

function hzToMgNorm(freqHz: number): number {
  // Inverse of 0.1 * 200^norm
  return roundNorm(Math.log(freqHz / 0.1) / Math.log(200));
}

function stToVco2Pitch(semitones: number): number {
  // Inverse of bipolar * 12
  return Math.max(-1, Math.min(1, Math.round((semitones / 12) * 100000) / 100000));
}

/** Inverse of 0.0015 * (10 / 0.0015)^(0.4*c^2 + 0.6*c). */
function secToEgTimeNorm(sec: number): number {
  const target = Math.max(0, Math.min(1, Math.log(Math.max(0.0015, sec) / 0.0015) / Math.log(10 / 0.0015)));
  // Solve 0.4*c^2 + 0.6*c - target = 0 for c >= 0
  return roundNorm((-0.6 + Math.sqrt(0.36 + 1.6 * target)) / 0.8);
}

/** Inverse of 0.005 * (10 / 0.005)^(0.45*c^2 + 0.55*c). */
function secToEgDelayNorm(sec: number): number {
  if (sec <= 0.005) return 0;
  const target = Math.max(0, Math.min(1, Math.log(sec / 0.005) / Math.log(10 / 0.005)));
  return roundNorm((-0.55 + Math.sqrt(0.3025 + 1.8 * target)) / 0.9);
}

/** Inverse of 0.005 * (20 / 0.005)^(0.45*c^2 + 0.55*c). */
function secToEgHoldNorm(sec: number): number {
  if (sec <= 0.005) return 0;
  const target = Math.max(0, Math.min(1, Math.log(sec / 0.005) / Math.log(20 / 0.005)));
  return roundNorm((-0.55 + Math.sqrt(0.3025 + 1.8 * target)) / 0.9);
}

function secToPortamentoNorm(sec: number): number {
  if (sec <= 0.004) return 0;
  return roundNorm(Math.log(sec / 0.004) / Math.log(1.5 / 0.004));
}

function colorAt(index: number): string {
  const entry = MS20_CABLE_COLORS[index % MS20_CABLE_COLORS.length];
  return entry ? entry.hex : '#f5a623';
}

function makePreset(
  id: string,
  name: string,
  category: string,
  description: string,
  patchTip: string,
  overrides: Partial<Record<Ms20ParamId, number>>,
  cables: readonly CableInput[] = [],
): Ms20Preset {
  const params = createDefaultMs20Params();
  for (const [key, value] of Object.entries(overrides) as [Ms20ParamId, number | undefined][]) {
    if (value !== undefined) {
      params[key] = clampMs20Param(key, value);
    }
  }

  const builtCables: Ms20PatchCable[] = cables.map(([from, to, colorIdx], idx) => ({
    id: `${id}-c${idx + 1}`,
    from,
    to,
    color: colorAt(colorIdx ?? idx),
  }));

  return { id, name, category, description, patchTip, params, cables: builtCables };
}

export const MS20_FACTORY_PRESETS: readonly Ms20Preset[] = [
  makePreset(
    'init',
    'Init (Raw Saw Bass)',
    'Bass',
    'Zero-cable normalled signal path: punchy dual-VCO sawtooth bass routed through the Rev 1 Korg-35 highpass and lowpass filters.',
    'All modulation runs through internal normalling. Sweep HPF PEAK near 60 Hz for classic MS-20 low-end weight, or push LPF PEAK for resonant grit.',
    {
      filterRev: 0,
      vco1Scale: 1, // 16'
      vco1Wave: 1, // SAW
      vco2Scale: 1, // 8'
      vco2Wave: 0, // SAW
      vco2Pitch: stToVco2Pitch(0.14),
      mixVco1: 0.86,
      mixVco2: 0.62,
      hpfCutoff: hzToFilterNorm(62),
      hpfPeak: 0.28,
      lpfCutoff: hzToFilterNorm(380),
      lpfPeak: 0.44,
      lpfEg2: 0.62,
      eg1Attack: secToEgTimeNorm(0.025),
      eg1Release: secToEgTimeNorm(0.16),
      eg2Hold: 0,
      eg2Attack: secToEgTimeNorm(0.004),
      eg2Decay: secToEgTimeNorm(0.28),
      eg2Sustain: 0.38,
      eg2Release: secToEgTimeNorm(0.18),
      masterVol: 0.72,
    },
  ),

  makePreset(
    'korg35-acid',
    'Screaming Korg-35 Bass',
    'Bass',
    'Early Rev 1 Korg-35 acid growl: aggressive diode-clipping resonance paired with a snappy EG-2 filter envelope and subtle glide.',
    'Toggle FILTER REV to hear the bite of the early Korg-35 vs. the smoother Rev 2 OTA. Raise LPF EG2/EXT while playing short staccato notes.',
    {
      filterRev: 0,
      portamento: secToPortamentoNorm(0.028),
      vco1Scale: 1, // 16'
      vco1Wave: 1, // SAW
      vco2Scale: 0, // 16'
      vco2Wave: 0, // SAW
      vco2Pitch: stToVco2Pitch(0.18),
      mixVco1: 0.92,
      mixVco2: 0.54,
      hpfCutoff: hzToFilterNorm(82),
      hpfPeak: 0.46,
      lpfCutoff: hzToFilterNorm(190),
      lpfPeak: 0.84,
      lpfEg2: 0.86,
      eg1Attack: secToEgTimeNorm(0.015),
      eg1Release: secToEgTimeNorm(0.1),
      eg2Hold: 0,
      eg2Attack: secToEgTimeNorm(0.002),
      eg2Decay: secToEgTimeNorm(0.21),
      eg2Sustain: 0.12,
      eg2Release: secToEgTimeNorm(0.14),
      masterVol: 0.66,
    },
  ),

  makePreset(
    'ota-punch-bass',
    'Rev 2 OTA Punch Bass',
    'Bass',
    'Later Rev 2 OTA filter circuit delivering a tighter, cleaner, and deeper resonant sub-bass thump without losing low-end energy.',
    'Narrow VCO-1 PW further for hollow woody punch, or nudge VCO-2 down an octave by setting PITCH to -12 st for massive stacked weight.',
    {
      filterRev: 1,
      vco1Scale: 1, // 16'
      vco1Wave: 2, // PW
      vco1Pw: 0.4,
      vco2Scale: 0, // 16'
      vco2Wave: 0, // SAW
      vco2Pitch: stToVco2Pitch(-0.09),
      mixVco1: 0.88,
      mixVco2: 0.72,
      hpfCutoff: hzToFilterNorm(56),
      hpfPeak: 0.34,
      lpfCutoff: hzToFilterNorm(220),
      lpfPeak: 0.68,
      lpfEg2: 0.74,
      eg1Attack: secToEgTimeNorm(0.02),
      eg1Release: secToEgTimeNorm(0.12),
      eg2Hold: secToEgHoldNorm(0.012),
      eg2Attack: secToEgTimeNorm(0.002),
      eg2Decay: secToEgTimeNorm(0.26),
      eg2Sustain: 0.24,
      eg2Release: secToEgTimeNorm(0.16),
      masterVol: 0.74,
    },
  ),

  makePreset(
    'industrial-lead',
    'Industrial Buzz Lead',
    'Lead',
    'Detuned saw and square oscillators pushed into a biting Korg-35 filter with pink-noise grit, keyboard-tracked HPF punch, and expressive glide.',
    'KBD CV tracks HPF CUT so the resonant low-end bump follows your melody. Push PINK → EXT IN or raise HPF PEAK for harsher industrial edge.',
    {
      filterRev: 0,
      portamento: secToPortamentoNorm(0.055),
      vco1Scale: 2, // 8'
      vco1Wave: 1, // SAW
      vco2Scale: 1, // 8'
      vco2Wave: 1, // SQR
      vco2Pitch: stToVco2Pitch(0.26),
      mixVco1: 0.86,
      mixVco2: 0.78,
      fmMg: 0.08,
      hpfCutoff: hzToFilterNorm(115),
      hpfPeak: 0.72,
      hpfEg2: 0.38,
      lpfCutoff: hzToFilterNorm(1350),
      lpfPeak: 0.58,
      lpfEg2: 0.52,
      mgWave: 0.5,
      mgFreq: hzToMgNorm(5.8),
      eg1Attack: secToEgTimeNorm(0.04),
      eg1Release: secToEgTimeNorm(0.2),
      eg2Hold: 0,
      eg2Attack: secToEgTimeNorm(0.008),
      eg2Decay: secToEgTimeNorm(0.24),
      eg2Sustain: 0.74,
      eg2Release: secToEgTimeNorm(0.22),
      masterVol: 0.66,
    },
    [
      ['kbd_cv_out', 'hpf_cv_in', 0],
      ['noise_pink_out', 'ext_sig_in', 1],
    ],
  ),

  makePreset(
    'ring-mod-clang',
    'Ring Mod Bell / Clang',
    'Perc / FX',
    'Metallic chimes and clangorous strikes built from VCO-2 RING mode tuned to a glassy non-octave ratio against a pure VCO-1 triangle.',
    'Tune VCO-2 PITCH slowly around +5.35 st to morph from tubular bells into industrial gongs. Keep LPF PEAK modest to preserve shimmering partials.',
    {
      filterRev: 1,
      vco1Scale: 2, // 8'
      vco1Wave: 0, // TRI
      vco2Scale: 2, // 4'
      vco2Wave: 3, // RING
      vco2Pitch: stToVco2Pitch(5.35),
      mixVco1: 0.26,
      mixVco2: 0.94,
      fmEg1: 0.06,
      hpfCutoff: hzToFilterNorm(260),
      hpfPeak: 0.28,
      lpfCutoff: hzToFilterNorm(880),
      lpfPeak: 0.42,
      lpfEg2: 0.78,
      eg1Delay: 0,
      eg1Attack: secToEgTimeNorm(0.003),
      eg1Release: secToEgTimeNorm(0.08),
      eg2Hold: 0,
      eg2Attack: secToEgTimeNorm(0.002),
      eg2Decay: secToEgTimeNorm(0.65),
      eg2Sustain: 0.06,
      eg2Release: secToEgTimeNorm(0.75),
      masterVol: 0.7,
    },
  ),

  makePreset(
    'helicopter',
    'Helicopter (Classic Sheet)',
    'FX / Noise',
    'Classic MS-20 Setting Sheet patch: VCO-1 noise chopped autonomously by MG RECT into TRIG IN while S&H modulates the resonant lowpass filter.',
    'No keys required — MG RECT continuously triggers the blades. Sweep MG FREQ from 3 Hz to 12 Hz to accelerate the rotor speed.',
    {
      filterRev: 0,
      vco1Wave: 3, // NOISE
      mixVco1: 0.9,
      mixVco2: 0,
      hpfCutoff: hzToFilterNorm(95),
      hpfPeak: 0.72,
      lpfCutoff: hzToFilterNorm(360),
      lpfPeak: 0.74,
      lpfMg: 0.56,
      lpfEg2: 0.34,
      mgWave: 0.46,
      mgFreq: hzToMgNorm(7.5),
      eg2Hold: 0,
      eg2Attack: secToEgTimeNorm(0.008),
      eg2Decay: secToEgTimeNorm(0.11),
      eg2Sustain: 0.14,
      eg2Release: secToEgTimeNorm(0.09),
      masterVol: 0.64,
    },
    [
      ['mg_rect_out', 'trig_in', 1],
      ['noise_pink_out', 'sh_in', 2],
      ['mg_rect_out', 'sh_clock_in', 0],
      ['sh_out', 'lpf_cv_in', 3],
    ],
  ),

  makePreset(
    'ocean-wind',
    'Wind & Surf',
    'FX / Noise',
    'Rolling ocean surf and whistling wind sculpted from VCO-1 white noise plus extra pink noise into dual high-resonance filters swept by a slow MG.',
    'Hold any note (or latch the sustain) to hear the slow 4-second tide swell. Adjust HPF PEAK and LPF PEAK to shift between gentle surf and howling gale.',
    {
      filterRev: 0,
      vco1Wave: 3, // NOISE
      mixVco1: 0.88,
      mixVco2: 0,
      hpfCutoff: hzToFilterNorm(180),
      hpfPeak: 0.84,
      hpfMg: 0.52,
      hpfEg2: 0.25,
      lpfCutoff: hzToFilterNorm(680),
      lpfPeak: 0.8,
      lpfMg: 0.62,
      lpfEg2: 0.35,
      mgWave: 0.5,
      mgFreq: hzToMgNorm(0.24),
      eg2Hold: 0,
      eg2Attack: secToEgTimeNorm(0.65),
      eg2Decay: secToEgTimeNorm(0.85),
      eg2Sustain: 0.72,
      eg2Release: secToEgTimeNorm(1.4),
      masterVol: 0.6,
    },
    [['noise_pink_out', 'ext_sig_in', 5]],
  ),

  makePreset(
    'kick-drum',
    'Analog Kick Thump',
    'Perc / FX',
    'Punchy analog bass drum: VCO-1 triangle at 32\' gets a sharp downward pitch transient from EG-1 REV patched into FREQ while HPF PEAK boosts the sub.',
    'Shorten EG1 ATTACK for a tight techno click, or lengthen EG2 DECAY for a booming 808-style tail. Play lower keys around C2–C3.',
    {
      filterRev: 0,
      vco1Scale: 0, // 32'
      vco1Wave: 0, // TRI
      mixVco1: 0.96,
      mixVco2: 0,
      fmEg1: 0.76,
      hpfCutoff: hzToFilterNorm(55),
      hpfPeak: 0.58,
      lpfCutoff: hzToFilterNorm(160),
      lpfPeak: 0.52,
      lpfEg2: 0.75,
      eg1Delay: 0,
      eg1Attack: secToEgTimeNorm(0.038),
      eg1Release: secToEgTimeNorm(0.015),
      eg2Hold: 0,
      eg2Attack: secToEgTimeNorm(0.002),
      eg2Decay: secToEgTimeNorm(0.24),
      eg2Sustain: 0,
      eg2Release: secToEgTimeNorm(0.18),
      masterVol: 0.78,
    },
    [['eg1_rev_out', 'freq_in', 1]],
  ),

  makePreset(
    'esp-drum-wah',
    'ESP Drum Auto-Wah',
    'ESP / Groove',
    'Self-grooving External Signal Processor patch: the built-in drum loop drives the ESP bandpass filter, envelope follower, and trigger extractor.',
    'Press Start Audio and it grooves immediately! Tweak ESP THRESH to gate softer ghost notes and sweep LPF CUTOFF for dubby auto-wah filter peaks.',
    {
      filterRev: 0,
      espTestSource: 1, // DRUM
      espGain: 0.72,
      espLowCut: 0.22,
      espHighCut: 0.68,
      espCvAdj: 0.55,
      espThresh: 0.34,
      mixVco1: 0,
      mixVco2: 0,
      hpfCutoff: hzToFilterNorm(65),
      hpfPeak: 0.36,
      lpfCutoff: hzToFilterNorm(260),
      lpfPeak: 0.8,
      lpfEg2: 0.78,
      eg2Hold: 0,
      eg2Attack: secToEgTimeNorm(0.004),
      eg2Decay: secToEgTimeNorm(0.18),
      eg2Sustain: 0.24,
      eg2Release: secToEgTimeNorm(0.12),
      masterVol: 0.72,
    },
    [
      ['esp_bpf_out', 'ext_sig_in', 3],
      ['esp_env_out', 'lpf_cv_in', 4],
      ['esp_trig_out', 'trig_in', 1],
    ],
  ),

  makePreset(
    'sh-bouncer',
    'S&H Bouncing Filter',
    'Arp / Seq',
    'Clocked Sample & Hold steps white noise into random resonant Korg-35 filter cutoffs synced to the Modulation Generator square wave.',
    'Hold a bass note and ride MG FREQ for rhythmic stepped acid grooves. Move white noise to PINK → S&H IN for tighter, less extreme filter jumps.',
    {
      filterRev: 0,
      vco1Scale: 1, // 16'
      vco1Wave: 1, // SAW
      vco2Scale: 1, // 8'
      vco2Wave: 1, // SQR
      vco2Pitch: stToVco2Pitch(0.18),
      mixVco1: 0.82,
      mixVco2: 0.58,
      hpfCutoff: hzToFilterNorm(72),
      hpfPeak: 0.32,
      lpfCutoff: hzToFilterNorm(520),
      lpfPeak: 0.82,
      lpfEg2: 0.8,
      mgWave: 0.5,
      mgFreq: hzToMgNorm(6.2),
      eg2Hold: 0,
      eg2Attack: secToEgTimeNorm(0.005),
      eg2Decay: secToEgTimeNorm(0.45),
      eg2Sustain: 0.78,
      eg2Release: secToEgTimeNorm(0.28),
      masterVol: 0.68,
    },
    [
      ['mg_rect_out', 'sh_clock_in', 0],
      ['noise_white_out', 'sh_in', 2],
      ['sh_out', 'lpf_cv_in', 3],
    ],
  ),

  makePreset(
    'robot-siren',
    'Self-Osc Korg-35 Siren',
    'FX / Noise',
    'Zero-oscillator pure filter singing: both HPF and LPF are pushed into self-oscillation and swept by MG TRI to create classic sci-fi sirens.',
    'Play any key to open the VCA without constant idle drone. Turn HPF CUTOFF and LPF CUTOFF together to tune screaming dual-sine harmonics.',
    {
      filterRev: 0,
      mixVco1: 0,
      mixVco2: 0,
      hpfCutoff: hzToFilterNorm(480),
      hpfPeak: 0.96,
      hpfMg: 0.38,
      lpfCutoff: hzToFilterNorm(1150),
      lpfPeak: 0.94,
      lpfMg: 0.55,
      lpfEg2: 0.36,
      mgWave: 0.5,
      mgFreq: hzToMgNorm(1.4),
      eg2Hold: 0,
      eg2Attack: secToEgTimeNorm(0.045),
      eg2Decay: secToEgTimeNorm(0.35),
      eg2Sustain: 0.92,
      eg2Release: secToEgTimeNorm(0.32),
      masterVol: 0.54,
    },
    [['mg_tri_out', 'lpf_cv_in', 4]],
  ),

  makePreset(
    'vintage-brass',
    'Delayed Brass Sweep',
    'Brass / Pad',
    'Classic MS-20 delayed vibrato patch: EG-1 opens the auxiliary VCA after a short delay, smoothly fading MG triangle vibrato into held brass notes.',
    'Hold chords/notes long enough for EG-1 DELAY (~320 ms) to bloom vibrato in. Raise FM MG/T.EXT for lush expression or shorten EG-2 ATTACK for stabs.',
    {
      filterRev: 1,
      vco1Scale: 2, // 8'
      vco1Wave: 1, // SAW
      vco2Scale: 1, // 8'
      vco2Wave: 0, // SAW
      vco2Pitch: stToVco2Pitch(0.16),
      mixVco1: 0.8,
      mixVco2: 0.72,
      fmMg: 0.14,
      hpfCutoff: hzToFilterNorm(72),
      hpfPeak: 0.18,
      lpfCutoff: hzToFilterNorm(360),
      lpfPeak: 0.3,
      lpfMg: 0.06,
      lpfEg2: 0.64,
      mgWave: 0.5,
      mgFreq: hzToMgNorm(5.2),
      eg1Delay: secToEgDelayNorm(0.32),
      eg1Attack: secToEgTimeNorm(0.42),
      eg1Release: secToEgTimeNorm(0.45),
      eg2Hold: 0,
      eg2Attack: secToEgTimeNorm(0.11),
      eg2Decay: secToEgTimeNorm(0.55),
      eg2Sustain: 0.68,
      eg2Release: secToEgTimeNorm(0.42),
      masterVol: 0.72,
    },
    [
      ['eg1_out', 'aux_vca_cv', 4],
      ['mg_tri_out', 'aux_vca_in', 0],
      ['aux_vca_out', 'total_ext_in', 3],
    ],
  ),
];
