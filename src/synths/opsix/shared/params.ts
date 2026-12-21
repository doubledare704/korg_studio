// Public parameters for the Korg opsix Altered FM Synthesizer.
// Preserves all original ParamIds (algorithm, op1..6Ratio, op1..6Level, volume,
// attack/decay/sustain/release, cutoff/resonance, lfoRate/lfoDepth) and expands
// to full Altered-FM synthesis (40 algorithms, 11-model filter, Filter/Pitch EGs,
// 3 LFOs, stereo unison, and studio Stereo FX rack).

export const PARAM_SPECS = [
  // Algorithm (0..39 displayed as 1..40)
  { id: 'algorithm', label: 'Algorithm', min: 0, max: 39, default: 0, step: 1 },

  // Operator quick-mixer params (mirrored with OpConfig[0..5])
  { id: 'op1Ratio', label: 'OP 1 Ratio', min: 0.25, max: 16, default: 1.0, step: 0.05 },
  { id: 'op2Ratio', label: 'OP 2 Ratio', min: 0.25, max: 16, default: 2.0, step: 0.05 },
  { id: 'op3Ratio', label: 'OP 3 Ratio', min: 0.25, max: 16, default: 3.0, step: 0.05 },
  { id: 'op4Ratio', label: 'OP 4 Ratio', min: 0.25, max: 16, default: 4.0, step: 0.05 },
  { id: 'op5Ratio', label: 'OP 5 Ratio', min: 0.25, max: 16, default: 5.0, step: 0.05 },
  { id: 'op6Ratio', label: 'OP 6 Ratio', min: 0.25, max: 16, default: 6.0, step: 0.05 },

  { id: 'op1Level', label: 'OP 1 Level', min: 0, max: 1, default: 0.78, step: 0.01 },
  { id: 'op2Level', label: 'OP 2 Level', min: 0, max: 1, default: 0.36, step: 0.01 },
  { id: 'op3Level', label: 'OP 3 Level', min: 0, max: 1, default: 0.28, step: 0.01 },
  { id: 'op4Level', label: 'OP 4 Level', min: 0, max: 1, default: 0.24, step: 0.01 },
  { id: 'op5Level', label: 'OP 5 Level', min: 0, max: 1, default: 0.26, step: 0.01 },
  { id: 'op6Level', label: 'OP 6 Level', min: 0, max: 1, default: 0.28, step: 0.01 },

  // Global Amp Envelope
  { id: 'attack', label: 'Attack', min: 0.001, max: 4, default: 0.008, step: 0.001 },
  { id: 'decay', label: 'Decay', min: 0.01, max: 5, default: 0.45, step: 0.01 },
  { id: 'sustain', label: 'Sustain', min: 0, max: 1, default: 0.78, step: 0.01 },
  { id: 'release', label: 'Release', min: 0.01, max: 7, default: 0.45, step: 0.01 },
  { id: 'ampVelSens', label: 'Vel Sens', min: 0, max: 1, default: 0.65, step: 0.01 },

  // Global 11-model Filter
  { id: 'filterType', label: 'Model', min: 0, max: 10, default: 0, step: 1 },
  { id: 'cutoff', label: 'Cutoff', min: 25, max: 18000, default: 12000, step: 1 },
  { id: 'resonance', label: 'Resonance', min: 0, max: 0.96, default: 0.08, step: 0.01 },
  { id: 'filterEnvAmt', label: 'EG Amt', min: -1, max: 1, default: 0.22, step: 0.01 },
  { id: 'filterKeyTrack', label: 'Key Track', min: 0, max: 1, default: 0.35, step: 0.01 },

  // Filter EG
  { id: 'fltAttack', label: 'Attack', min: 0.001, max: 5, default: 0.01, step: 0.001 },
  { id: 'fltDecay', label: 'Decay', min: 0.01, max: 6, default: 0.38, step: 0.01 },
  { id: 'fltSustain', label: 'Sustain', min: 0, max: 1, default: 0.32, step: 0.01 },
  { id: 'fltRelease', label: 'Release', min: 0.01, max: 8, default: 0.42, step: 0.01 },

  // Pitch EG
  { id: 'pitchEnvAmt', label: 'Amount', min: -24, max: 24, default: 0, step: 0.1 },
  { id: 'pitchEnvDecay', label: 'Decay', min: 0.005, max: 2.5, default: 0.08, step: 0.005 },

  // LFO 1 (Pitch / Vibrato)
  { id: 'lfo1Shape', label: 'Shape', min: 0, max: 6, default: 0, step: 1 },
  { id: 'lfoRate', label: 'Rate', min: 0.05, max: 20, default: 4.5, step: 0.01 },
  { id: 'lfoDepth', label: 'Depth', min: 0, max: 1, default: 0.05, step: 0.01 },

  // LFO 2 (Filter Cutoff)
  { id: 'lfo2Shape', label: 'Shape', min: 0, max: 6, default: 0, step: 1 },
  { id: 'lfo2Rate', label: 'Rate', min: 0.05, max: 20, default: 1.2, step: 0.01 },
  { id: 'lfo2Depth', label: 'Depth', min: 0, max: 1, default: 0, step: 0.01 },

  // LFO 3 (OP Index / Tremolo)
  { id: 'lfo3Shape', label: 'Shape', min: 0, max: 6, default: 0, step: 1 },
  { id: 'lfo3Rate', label: 'Rate', min: 0.05, max: 20, default: 2.4, step: 0.01 },
  { id: 'lfo3Depth', label: 'Depth', min: 0, max: 1, default: 0, step: 0.01 },

  // Unison & Output
  { id: 'unisonVoices', label: 'Unison', min: 1, max: 3, default: 1, step: 1 },
  { id: 'unisonDetune', label: 'Detune', min: 0, max: 45, default: 12, step: 0.5 },
  { id: 'stereoWidth', label: 'Width', min: 0, max: 1.5, default: 1.0, step: 0.01 },
  { id: 'volume', label: 'Volume', min: 0, max: 1, default: 0.72, step: 0.01 },

  // Stereo FX Rack
  { id: 'fxDrive', label: 'Drive', min: 0, max: 1, default: 0, step: 0.01 },
  { id: 'fxModType', label: 'Mod FX', min: 0, max: 3, default: 1, step: 1 },
  { id: 'fxModMix', label: 'Mod Mix', min: 0, max: 1, default: 0.16, step: 0.01 },
  { id: 'fxModRate', label: 'Mod Rate', min: 0.08, max: 6, default: 0.65, step: 0.01 },
  { id: 'fxDelayTime', label: 'Dly Time', min: 0.04, max: 1.1, default: 0.32, step: 0.01 },
  { id: 'fxDelayFb', label: 'Dly FB', min: 0, max: 0.84, default: 0.3, step: 0.01 },
  { id: 'fxDelayMix', label: 'Dly Mix', min: 0, max: 1, default: 0.12, step: 0.01 },
  { id: 'fxReverbSize', label: 'Rev Size', min: 0.1, max: 0.96, default: 0.62, step: 0.01 },
  { id: 'fxReverbMix', label: 'Rev Mix', min: 0, max: 1, default: 0.18, step: 0.01 },
] as const;

export type ParamSpec = (typeof PARAM_SPECS)[number];
export type ParamId = ParamSpec['id'];
export type ParamState = Record<ParamId, number>;

export const PARAM_BY_ID: Record<ParamId, ParamSpec> = Object.fromEntries(
  PARAM_SPECS.map((spec) => [spec.id, spec]),
) as Record<ParamId, ParamSpec>;

export const OP_RATIO_IDS: readonly ParamId[] = [
  'op1Ratio',
  'op2Ratio',
  'op3Ratio',
  'op4Ratio',
  'op5Ratio',
  'op6Ratio',
];

export const OP_LEVEL_IDS: readonly ParamId[] = [
  'op1Level',
  'op2Level',
  'op3Level',
  'op4Level',
  'op5Level',
  'op6Level',
];

export function createDefaultParams(): ParamState {
  return Object.fromEntries(PARAM_SPECS.map((s) => [s.id, s.default])) as ParamState;
}

export function clampParam(id: ParamId, value: number): number {
  const spec = PARAM_BY_ID[id];
  if (!spec) return 0;
  return Number.isFinite(value) ? Math.max(spec.min, Math.min(spec.max, value)) : spec.default;
}
