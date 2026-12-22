import type { MidiPageDef } from '../../../audio/midi-pager.ts';
import type { ParamId } from './params.ts';

/**
 * 3-row spatial MIDI pagination map for Korg opsix.
 * Knobs CC 22–28 control ONLY continuous range parameters (knobs / faders / bipolar)
 * on the active page; discrete selects/toggles (algorithm, filterType, lfo1–3Shape,
 * unisonVoices, fxModType) are excluded.
 * Buttons CC 104 (right), CC 105 (left), CC 106 (up), CC 107 (down) navigate across pages.
 */
export const OPSIX_MIDI_PAGES: readonly MidiPageDef<ParamId>[] = [
  // Row 0 — Operator Mixer (split into Ratios and Levels, 6 controls each)
  {
    id: 'op_ratios',
    label: 'OP RATIOS',
    row: 0,
    col: 0,
    anchor: 0,
    params: ['op1Ratio', 'op2Ratio', 'op3Ratio', 'op4Ratio', 'op5Ratio', 'op6Ratio'],
  },
  {
    id: 'op_levels',
    label: 'OP LEVELS',
    row: 0,
    col: 1,
    anchor: 1,
    params: ['op1Level', 'op2Level', 'op3Level', 'op4Level', 'op5Level', 'op6Level'],
  },

  // Row 1 — Global Synthesis Row (Filter, Filter/Pitch EG, LFO 1–3, Amp EG, Unison/Output)
  {
    id: 'filter',
    label: 'FILTER',
    row: 1,
    col: 0,
    anchor: 0,
    params: ['cutoff', 'resonance', 'filterEnvAmt', 'filterKeyTrack'],
  },
  {
    id: 'egs',
    label: 'FILTER / PITCH EG',
    row: 1,
    col: 1,
    anchor: 1,
    params: ['fltAttack', 'fltDecay', 'fltSustain', 'fltRelease', 'pitchEnvAmt', 'pitchEnvDecay'],
  },
  {
    id: 'lfos',
    label: 'LFO 1–3',
    row: 1,
    col: 2,
    anchor: 2,
    params: ['lfoRate', 'lfoDepth', 'lfo2Rate', 'lfo2Depth', 'lfo3Rate', 'lfo3Depth'],
  },
  {
    id: 'amp_eg',
    label: 'AMP EG',
    row: 1,
    col: 3,
    anchor: 3,
    params: ['attack', 'decay', 'sustain', 'release'],
  },
  {
    id: 'output',
    label: 'UNISON / OUTPUT',
    row: 1,
    col: 4,
    anchor: 3.6,
    params: ['unisonDetune', 'stereoWidth', 'ampVelSens', 'volume'],
  },

  // Row 2 — Stereo FX Rack (split into Drive/Mod and Delay/Reverb)
  {
    id: 'fx_drive_mod',
    label: 'FX DRIVE / MOD',
    row: 2,
    col: 0,
    anchor: 0.3,
    params: ['fxDrive', 'fxModMix', 'fxModRate'],
  },
  {
    id: 'fx_dly_rev',
    label: 'FX DELAY / REVERB',
    row: 2,
    col: 1,
    anchor: 1.3,
    params: ['fxDelayTime', 'fxDelayFb', 'fxDelayMix', 'fxReverbSize', 'fxReverbMix'],
  },
] as const;
