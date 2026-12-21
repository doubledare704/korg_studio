import type { ParamId } from './params.ts';

// This digital Wave Sequencing instrument has no physical audio/CV patchbay.
export const JACK_SPECS = [] as const;

export const LAYER_LABELS = ['A', 'B', 'C', 'D'] as const;

export const LAYER_CORNERS = [
  { index: 0, label: 'A', corner: 'Top-Left', color: '#5ea8ff' },
  { index: 1, label: 'B', corner: 'Top-Right', color: '#45d4c5' },
  { index: 2, label: 'C', corner: 'Bottom-Right', color: '#a084ff' },
  { index: 3, label: 'D', corner: 'Bottom-Left', color: '#f5b557' },
] as const;

/** The 8 primary front-panel Performance Mod Knobs (inspired by wavestate's 8 Mod Knobs). */
export const MOD_KNOB_IDS: readonly ParamId[] = [
  'sequenceRate',
  'crossfade',
  'sequenceDepth',
  'cutoff',
  'resonance',
  'drive',
  'delayMix',
  'reverbMix',
];
