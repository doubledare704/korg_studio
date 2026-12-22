import type { MidiPageDef } from '../../../audio/midi-pager.ts';
import type { ParamId } from './params.ts';

/**
 * 3-row spatial MIDI pagination map for Korg wavestate.
 * Knobs CC 22–28 control ONLY continuous range parameters on the active page.
 * Buttons CC 104 (right), CC 105 (left), CC 106 (up), CC 107 (down) navigate across pages.
 *
 * Excluded non-range / discrete header controls in PARAM_SPECS:
 * - Selects / toggles: scaleQuantize, stepSeqTarget, vectorCurve, vectorEnvMode,
 *   filterType, lfoShape, lfo2Shape, modType
 * - Numeric step/offset inputs (<input type="number">): sample, masterResetSteps, stepProbability
 */
export const WAVESTATE_MIDI_PAGES: readonly MidiPageDef<ParamId>[] = [
  // Row 0 — Hero band (Vector Joystick on right side of ws-hero-grid)
  {
    id: 'vector',
    label: 'VECTOR JOYSTICK',
    row: 0,
    col: 0,
    anchor: 9.6,
    params: ['vectorX', 'vectorY', 'vectorEnvRate', 'vectorEnvDepth'],
  },

  // Row 1 — Modules upper band (Mod Knobs [8 split into 3 + 5], Filter, Amp EG, Filter EG)
  {
    id: 'mod_seq',
    label: 'MOD · WAVE SEQ',
    row: 1,
    col: 0,
    anchor: 1.0,
    params: ['sequenceRate', 'crossfade', 'sequenceDepth'],
  },
  {
    id: 'mod_tone_fx',
    label: 'MOD · TONE & FX',
    row: 1,
    col: 1,
    anchor: 3.0,
    params: ['cutoff', 'resonance', 'drive', 'delayMix', 'reverbMix'],
  },
  {
    id: 'filter',
    label: 'FILTER',
    row: 1,
    col: 2,
    anchor: 5.5,
    params: ['filterDrive', 'filterEnvAmt', 'keyTrack'],
  },
  {
    id: 'amp_eg',
    label: 'AMP EG',
    row: 1,
    col: 3,
    anchor: 8.0,
    params: ['attack', 'decay', 'sustain', 'release'],
  },
  {
    id: 'filter_eg',
    label: 'FILTER EG',
    row: 1,
    col: 4,
    anchor: 10.5,
    params: ['filterAttack', 'filterDecay', 'filterSustain', 'filterRelease'],
  },

  // Row 2 — Modules lower band (LFO 1, LFO 2, Stereo FX Rack & Master [8 split into 4 + 4])
  {
    id: 'lfo1',
    label: 'LFO 1',
    row: 2,
    col: 0,
    anchor: 1.4,
    params: ['lfoRate', 'lfoDepth', 'lfoPitchAmt'],
  },
  {
    id: 'lfo2',
    label: 'LFO 2',
    row: 2,
    col: 1,
    anchor: 3.9,
    params: ['lfo2Rate', 'lfo2Depth'],
  },
  {
    id: 'fx_mod_dly',
    label: 'FX · MOD & DELAY',
    row: 2,
    col: 2,
    anchor: 6.75,
    params: ['modMix', 'modRate', 'delayTime', 'delayFeedback'],
  },
  {
    id: 'fx_space_master',
    label: 'FX · SPACE & MASTER',
    row: 2,
    col: 3,
    anchor: 10.25,
    params: ['reverbSize', 'stereoWidth', 'toneTilt', 'volume'],
  },
] as const;
