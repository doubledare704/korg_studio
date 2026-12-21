import { DIGITAL_FILTER_NAMES } from '../../../dsp/digital/multimode-filter.ts';
import { LFO_SHAPE_NAMES } from '../../../dsp/digital/lfo.ts';
import { MOD_FX_NAMES } from '../../../dsp/digital/stereo-fx.ts';

/**
 * Single source of truth for all Korg modwave-inspired synthesizer parameters.
 * Wave banks, morphs, and parameter scaling are original mathematical approximations
 * — not Korg proprietary firmware or ROM patch formats.
 */
export const WAVE_BANK_NAMES = [
  'Analog Sweep',
  'DW Classic',
  'Vocal Formant',
  'FM Crystal',
  'Metal Bell',
  'Acid PWM',
  'Warm Strings',
  'Brass Horn',
  'Organ Bars',
  'Sub Growl',
  'Shimmer Glass',
  'Overtone Step',
] as const;

export const MORPH_TYPE_NAMES = [
  'None',
  'Sync',
  'Win Sync',
  'Stretch',
  'Flip',
  'Mirror',
  'Mirr Stretch',
  'Narrow',
  'Nar Stretch',
  'Win Narrow',
  'W.NarStretch',
  'FM',
  'AM / Ring',
] as const;

export const KAOSS_X_DEST_NAMES = ['Cutoff', 'Position', 'Morph', 'Detune'] as const;
export const KAOSS_Y_DEST_NAMES = ['Resonance', 'Position', 'Morph', 'FX Mix', 'Drive'] as const;
export const LFO1_TARGET_NAMES = ['Cutoff', 'Pitch', 'Amp'] as const;
export const LFO2_TARGET_NAMES = ['Position', 'Morph', 'Pan'] as const;
export const SUB_SHAPE_NAMES = ['Sine', 'Square'] as const;
export const SUB_OCTAVE_NAMES = ['-1 Oct', '-2 Oct'] as const;
export const UNISON_NAMES = ['1 Voice', '2 Voices', '3 Voices'] as const;

export type ParamKind = 'knob' | 'select' | 'toggle' | 'bipolar';
export type ParamSection =
  | 'modknobs'
  | 'osc1'
  | 'osc2'
  | 'mix'
  | 'filter'
  | 'ampEnv'
  | 'filterEnv'
  | 'pitchEnv'
  | 'lfo1'
  | 'lfo2'
  | 'motion'
  | 'kaoss'
  | 'fx';

export interface ParamSpec {
  readonly id: ParamId;
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly default: number;
  readonly step: number;
  readonly unit?: string;
  readonly options?: readonly string[];
  readonly kind?: ParamKind;
  readonly section: ParamSection;
}

export const PARAM_SPECS = [
  // Mod Knobs (4 performance macro controls, centered neutral at 0.5)
  { id: 'modKnob1', label: 'Brightness', min: 0, max: 1, default: 0.5, step: 0.005, kind: 'bipolar', section: 'modknobs' },
  { id: 'modKnob2', label: 'Morph', min: 0, max: 1, default: 0.5, step: 0.005, kind: 'bipolar', section: 'modknobs' },
  { id: 'modKnob3', label: 'Motion', min: 0, max: 1, default: 0.5, step: 0.005, kind: 'bipolar', section: 'modknobs' },
  { id: 'modKnob4', label: 'Space', min: 0, max: 1, default: 0.5, step: 0.005, kind: 'bipolar', section: 'modknobs' },

  // Oscillator 1 (Dual Table A/B + 13 Real-Time Morphs)
  { id: 'osc1Bank', label: 'Bank A', min: 0, max: 11, default: 0, step: 1, options: WAVE_BANK_NAMES, kind: 'select', section: 'osc1' },
  { id: 'osc1BankB', label: 'Bank B', min: 0, max: 11, default: 3, step: 1, options: WAVE_BANK_NAMES, kind: 'select', section: 'osc1' },
  { id: 'position', label: 'Position', min: 0, max: 1, default: 0.35, step: 0.005, kind: 'knob', section: 'osc1' },
  { id: 'blend', label: 'A/B Blend', min: 0, max: 1, default: 0.25, step: 0.005, kind: 'knob', section: 'osc1' },
  { id: 'morphType', label: 'Morph Type', min: 0, max: 12, default: 0, step: 1, options: MORPH_TYPE_NAMES, kind: 'select', section: 'osc1' },
  { id: 'morphAmount', label: 'Morph Amt', min: 0, max: 1, default: 0, step: 0.005, kind: 'knob', section: 'osc1' },

  // Oscillator 2
  { id: 'osc2Bank', label: 'Bank', min: 0, max: 11, default: 0, step: 1, options: WAVE_BANK_NAMES, kind: 'select', section: 'osc2' },
  { id: 'osc2Pos', label: 'Position', min: 0, max: 1, default: 0.5, step: 0.005, kind: 'knob', section: 'osc2' },
  { id: 'osc2Octave', label: 'Octave', min: -2, max: 2, default: 0, step: 1, unit: 'oct', kind: 'bipolar', section: 'osc2' },
  { id: 'osc2Semi', label: 'Semitone', min: -12, max: 12, default: 0, step: 1, unit: 'st', kind: 'bipolar', section: 'osc2' },
  { id: 'detune', label: 'Detune', min: -50, max: 50, default: 7, step: 0.5, unit: 'ct', kind: 'bipolar', section: 'osc2' },

  // Mixer / Sub / Noise / Unison
  { id: 'oscMix', label: 'Osc 1/2', min: 0, max: 1, default: 0.42, step: 0.005, kind: 'knob', section: 'mix' },
  { id: 'subLevel', label: 'Sub', min: 0, max: 1, default: 0.16, step: 0.005, kind: 'knob', section: 'mix' },
  { id: 'subShape', label: 'Sub Shape', min: 0, max: 1, default: 0, step: 1, options: SUB_SHAPE_NAMES, kind: 'select', section: 'mix' },
  { id: 'subOctave', label: 'Sub Oct', min: 0, max: 1, default: 0, step: 1, options: SUB_OCTAVE_NAMES, kind: 'select', section: 'mix' },
  { id: 'noiseLevel', label: 'Noise', min: 0, max: 1, default: 0, step: 0.005, kind: 'knob', section: 'mix' },
  { id: 'noiseColor', label: 'Noise Col', min: 0, max: 1, default: 0.7, step: 0.01, kind: 'knob', section: 'mix' },
  { id: 'unisonVoices', label: 'Unison', min: 1, max: 3, default: 1, step: 1, options: UNISON_NAMES, kind: 'select', section: 'mix' },
  { id: 'unisonDetune', label: 'Uni Det', min: 0, max: 50, default: 14, step: 0.5, unit: 'ct', kind: 'knob', section: 'mix' },
  { id: 'portamento', label: 'Glide', min: 0, max: 1, default: 0, step: 0.005, kind: 'knob', section: 'mix' },

  // Multimode Filter (11 models)
  { id: 'filterType', label: 'Model', min: 0, max: 10, default: 1, step: 1, options: DIGITAL_FILTER_NAMES, kind: 'select', section: 'filter' },
  { id: 'cutoff', label: 'Cutoff', min: 25, max: 18000, default: 5200, step: 1, unit: 'Hz', kind: 'knob', section: 'filter' },
  { id: 'resonance', label: 'Resonance', min: 0, max: 0.95, default: 0.16, step: 0.005, kind: 'knob', section: 'filter' },
  { id: 'filterDrive', label: 'Drive', min: 0, max: 1, default: 0.08, step: 0.005, kind: 'knob', section: 'filter' },
  { id: 'filterEnvAmt', label: 'EG Int', min: -1, max: 1, default: 0.35, step: 0.005, kind: 'bipolar', section: 'filter' },
  { id: 'filterKeyTrack', label: 'Key Track', min: 0, max: 1, default: 0.35, step: 0.01, kind: 'knob', section: 'filter' },

  // Amp Envelope
  { id: 'attack', label: 'Attack', min: 0.001, max: 4, default: 0.015, step: 0.001, unit: 's', kind: 'knob', section: 'ampEnv' },
  { id: 'decay', label: 'Decay', min: 0.01, max: 4, default: 0.35, step: 0.005, unit: 's', kind: 'knob', section: 'ampEnv' },
  { id: 'sustain', label: 'Sustain', min: 0, max: 1, default: 0.78, step: 0.005, kind: 'knob', section: 'ampEnv' },
  { id: 'release', label: 'Release', min: 0.01, max: 6, default: 0.45, step: 0.005, unit: 's', kind: 'knob', section: 'ampEnv' },

  // Filter Envelope
  { id: 'filterAttack', label: 'Attack', min: 0.001, max: 4, default: 0.01, step: 0.001, unit: 's', kind: 'knob', section: 'filterEnv' },
  { id: 'filterDecay', label: 'Decay', min: 0.01, max: 4, default: 0.45, step: 0.005, unit: 's', kind: 'knob', section: 'filterEnv' },
  { id: 'filterSustain', label: 'Sustain', min: 0, max: 1, default: 0.35, step: 0.005, kind: 'knob', section: 'filterEnv' },
  { id: 'filterRelease', label: 'Release', min: 0.01, max: 6, default: 0.4, step: 0.005, unit: 's', kind: 'knob', section: 'filterEnv' },

  // Pitch Envelope & Velocity
  { id: 'pitchEnvAmt', label: 'Pitch EG', min: -24, max: 24, default: 0, step: 0.5, unit: 'st', kind: 'bipolar', section: 'pitchEnv' },
  { id: 'pitchEnvDecay', label: 'EG Decay', min: 0.005, max: 1.5, default: 0.08, step: 0.005, unit: 's', kind: 'knob', section: 'pitchEnv' },
  { id: 'velocitySens', label: 'Vel Sens', min: 0, max: 1, default: 0.65, step: 0.01, kind: 'knob', section: 'pitchEnv' },

  // LFO 1
  { id: 'lfoShape', label: 'Shape', min: 0, max: 6, default: 0, step: 1, options: LFO_SHAPE_NAMES, kind: 'select', section: 'lfo1' },
  { id: 'lfoRate', label: 'Rate', min: 0.05, max: 20, default: 1.6, step: 0.01, unit: 'Hz', kind: 'knob', section: 'lfo1' },
  { id: 'lfoDepth', label: 'Depth', min: 0, max: 1, default: 0.12, step: 0.005, kind: 'knob', section: 'lfo1' },
  { id: 'lfoTarget', label: 'Target', min: 0, max: 2, default: 0, step: 1, options: LFO1_TARGET_NAMES, kind: 'select', section: 'lfo1' },

  // LFO 2
  { id: 'lfo2Shape', label: 'Shape', min: 0, max: 6, default: 0, step: 1, options: LFO_SHAPE_NAMES, kind: 'select', section: 'lfo2' },
  { id: 'lfo2Rate', label: 'Rate', min: 0.05, max: 20, default: 0.65, step: 0.01, unit: 'Hz', kind: 'knob', section: 'lfo2' },
  { id: 'lfo2Depth', label: 'Depth', min: 0, max: 1, default: 0.18, step: 0.005, kind: 'knob', section: 'lfo2' },
  { id: 'lfo2Target', label: 'Target', min: 0, max: 2, default: 0, step: 1, options: LFO2_TARGET_NAMES, kind: 'select', section: 'lfo2' },

  // Motion Sequencing 2.0
  { id: 'motionRate', label: 'Rate', min: 0.1, max: 16, default: 2, step: 0.05, unit: 'Hz', kind: 'knob', section: 'motion' },
  { id: 'motionSteps', label: 'Steps', min: 1, max: 16, default: 16, step: 1, kind: 'knob', section: 'motion' },
  { id: 'motionDepth', label: 'Depth', min: 0, max: 1, default: 0.25, step: 0.005, kind: 'knob', section: 'motion' },
  { id: 'motionSmooth', label: 'Smooth', min: 0, max: 1, default: 0.35, step: 0.01, kind: 'knob', section: 'motion' },

  // Kaoss Physics
  { id: 'kaossEnabled', label: 'Active', min: 0, max: 1, default: 1, step: 1, kind: 'toggle', section: 'kaoss' },
  { id: 'kaossFriction', label: 'Friction', min: 0, max: 1, default: 0.2, step: 0.01, kind: 'knob', section: 'kaoss' },
  { id: 'kaossGravity', label: 'Gravity', min: 0, max: 1, default: 0.15, step: 0.01, kind: 'knob', section: 'kaoss' },
  { id: 'kaossTilt', label: 'Tilt', min: -180, max: 180, default: 24, step: 1, unit: '°', kind: 'bipolar', section: 'kaoss' },
  { id: 'kaossBounce', label: 'Bounce', min: 0, max: 1, default: 0.84, step: 0.01, kind: 'knob', section: 'kaoss' },
  { id: 'kaossXDest', label: 'X Dest', min: 0, max: 3, default: 0, step: 1, options: KAOSS_X_DEST_NAMES, kind: 'select', section: 'kaoss' },
  { id: 'kaossYDest', label: 'Y Dest', min: 0, max: 4, default: 0, step: 1, options: KAOSS_Y_DEST_NAMES, kind: 'select', section: 'kaoss' },
  { id: 'kaossDepth', label: 'Depth', min: 0, max: 1, default: 0.42, step: 0.01, kind: 'knob', section: 'kaoss' },

  // Stereo FX Rack & Master
  { id: 'fxDrive', label: 'Drive', min: 0, max: 1, default: 0.06, step: 0.005, kind: 'knob', section: 'fx' },
  { id: 'fxModType', label: 'Mod FX', min: 0, max: 3, default: 1, step: 1, options: MOD_FX_NAMES, kind: 'select', section: 'fx' },
  { id: 'fxModMix', label: 'Mod Mix', min: 0, max: 1, default: 0.22, step: 0.005, kind: 'knob', section: 'fx' },
  { id: 'fxModRate', label: 'Mod Rate', min: 0.08, max: 6, default: 0.55, step: 0.01, unit: 'Hz', kind: 'knob', section: 'fx' },
  { id: 'fxDelayTime', label: 'Delay', min: 0.04, max: 1.1, default: 0.34, step: 0.005, unit: 's', kind: 'knob', section: 'fx' },
  { id: 'fxDelayFb', label: 'Feedback', min: 0, max: 0.84, default: 0.32, step: 0.005, kind: 'knob', section: 'fx' },
  { id: 'fxDelayMix', label: 'Delay Mix', min: 0, max: 1, default: 0.16, step: 0.005, kind: 'knob', section: 'fx' },
  { id: 'fxRevSize', label: 'Rev Size', min: 0.1, max: 0.96, default: 0.62, step: 0.005, kind: 'knob', section: 'fx' },
  { id: 'fxRevMix', label: 'Rev Mix', min: 0, max: 1, default: 0.22, step: 0.005, kind: 'knob', section: 'fx' },
  { id: 'stereoWidth', label: 'Width', min: 0, max: 1.5, default: 1.1, step: 0.01, kind: 'knob', section: 'fx' },
  { id: 'volume', label: 'Master', min: 0, max: 1, default: 0.72, step: 0.005, kind: 'knob', section: 'fx' },
] as const;

export type ParamId =
  | 'modKnob1' | 'modKnob2' | 'modKnob3' | 'modKnob4'
  | 'osc1Bank' | 'osc1BankB' | 'position' | 'blend' | 'morphType' | 'morphAmount'
  | 'osc2Bank' | 'osc2Pos' | 'osc2Octave' | 'osc2Semi' | 'detune'
  | 'oscMix' | 'subLevel' | 'subShape' | 'subOctave' | 'noiseLevel' | 'noiseColor'
  | 'unisonVoices' | 'unisonDetune' | 'portamento'
  | 'filterType' | 'cutoff' | 'resonance' | 'filterDrive' | 'filterEnvAmt' | 'filterKeyTrack'
  | 'attack' | 'decay' | 'sustain' | 'release'
  | 'filterAttack' | 'filterDecay' | 'filterSustain' | 'filterRelease'
  | 'pitchEnvAmt' | 'pitchEnvDecay' | 'velocitySens'
  | 'lfoShape' | 'lfoRate' | 'lfoDepth' | 'lfoTarget'
  | 'lfo2Shape' | 'lfo2Rate' | 'lfo2Depth' | 'lfo2Target'
  | 'motionRate' | 'motionSteps' | 'motionDepth' | 'motionSmooth'
  | 'kaossEnabled' | 'kaossFriction' | 'kaossGravity' | 'kaossTilt' | 'kaossBounce'
  | 'kaossXDest' | 'kaossYDest' | 'kaossDepth'
  | 'fxDrive' | 'fxModType' | 'fxModMix' | 'fxModRate'
  | 'fxDelayTime' | 'fxDelayFb' | 'fxDelayMix'
  | 'fxRevSize' | 'fxRevMix' | 'stereoWidth' | 'volume';

export type ParamState = Record<ParamId, number>;

const PARAM_MAP = new Map<ParamId, ParamSpec>();
for (const spec of PARAM_SPECS) {
  PARAM_MAP.set(spec.id, spec as ParamSpec);
}

export const PARAM_BY_ID: Readonly<Record<ParamId, ParamSpec>> = Object.fromEntries(
  PARAM_SPECS.map((s) => [s.id, s as ParamSpec]),
) as Record<ParamId, ParamSpec>;

export function createDefaultParams(): ParamState {
  const state = {} as ParamState;
  for (const spec of PARAM_SPECS) {
    state[spec.id] = spec.default;
  }
  return state;
}

export function clampParam(id: ParamId, value: number): number {
  const spec = PARAM_MAP.get(id);
  if (!spec) return 0;
  if (!Number.isFinite(value)) return spec.default;
  return Math.max(spec.min, Math.min(spec.max, value));
}
