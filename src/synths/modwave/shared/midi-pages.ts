import type { MidiPageDef } from '../../../audio/midi-pager.ts';
import type { ParamId } from './params.ts';

/**
 * 4-row spatial MIDI pagination map for Korg modwave.
 * Knobs CC 22–28 control ONLY continuous range parameters (`knob` / `bipolar`) on the active page.
 * Buttons CC 104 (right), CC 105 (left), CC 106 (up), CC 107 (down) navigate across pages.
 *
 * Excluded discrete controls (15 select + 1 toggle):
 * - osc1Bank, osc1BankB, morphType, osc2Bank, subShape, subOctave, unisonVoices,
 *   filterType, lfoShape, lfoTarget, lfo2Shape, lfo2Target, kaossXDest, kaossYDest, fxModType (select)
 * - kaossEnabled (toggle)
 */
export const MODWAVE_MIDI_PAGES: readonly MidiPageDef<ParamId>[] = [
  // Row 0 — Centerpiece OLED strip (Motion Sequencing 2.0 knobs)
  {
    id: 'motion',
    label: 'MOTION SEQ 2.0',
    row: 0,
    col: 0,
    anchor: 3,
    params: ['motionRate', 'motionSteps', 'motionDepth', 'motionSmooth'],
  },

  // Row 1 — Panel Deck row 1
  {
    id: 'modknobs',
    label: 'MOD KNOBS',
    row: 1,
    col: 0,
    anchor: 0,
    params: ['modKnob1', 'modKnob2', 'modKnob3', 'modKnob4'],
  },
  {
    id: 'osc1',
    label: 'OSC 1',
    row: 1,
    col: 1,
    anchor: 1,
    params: ['position', 'blend', 'morphAmount'],
  },
  {
    id: 'osc2',
    label: 'OSC 2',
    row: 1,
    col: 2,
    anchor: 2,
    params: ['osc2Pos', 'osc2Octave', 'osc2Semi', 'detune'],
  },
  {
    id: 'mix',
    label: 'MIX / SUB / UNI',
    row: 1,
    col: 3,
    anchor: 3,
    params: ['oscMix', 'subLevel', 'noiseLevel', 'noiseColor', 'unisonDetune', 'portamento'],
  },

  // Row 2 — Panel Deck row 2
  {
    id: 'filter',
    label: 'FILTER',
    row: 2,
    col: 0,
    anchor: 0,
    params: ['cutoff', 'resonance', 'filterDrive', 'filterEnvAmt', 'filterKeyTrack'],
  },
  {
    id: 'ampEnv',
    label: 'AMP EG',
    row: 2,
    col: 1,
    anchor: 1,
    params: ['attack', 'decay', 'sustain', 'release'],
  },
  {
    id: 'filterEnv',
    label: 'FILTER EG',
    row: 2,
    col: 2,
    anchor: 2,
    params: ['filterAttack', 'filterDecay', 'filterSustain', 'filterRelease'],
  },
  {
    id: 'pitchEnv',
    label: 'PITCH EG',
    row: 2,
    col: 3,
    anchor: 3,
    params: ['pitchEnvAmt', 'pitchEnvDecay', 'velocitySens'],
  },

  // Row 3 — Panel Deck row 3 (STEREO FX split into 2 pages inside the same box)
  {
    id: 'lfo1',
    label: 'LFO 1',
    row: 3,
    col: 0,
    anchor: 0,
    params: ['lfoRate', 'lfoDepth'],
  },
  {
    id: 'lfo2',
    label: 'LFO 2',
    row: 3,
    col: 1,
    anchor: 1,
    params: ['lfo2Rate', 'lfo2Depth'],
  },
  {
    id: 'kaoss',
    label: 'KAOSS ENGINE',
    row: 3,
    col: 2,
    anchor: 2,
    params: ['kaossFriction', 'kaossGravity', 'kaossTilt', 'kaossBounce', 'kaossDepth'],
  },
  {
    id: 'fx_mod_dly',
    label: 'FX · MOD / DELAY',
    row: 3,
    col: 3,
    anchor: 3,
    params: ['fxDrive', 'fxModMix', 'fxModRate', 'fxDelayTime', 'fxDelayFb', 'fxDelayMix'],
  },
  {
    id: 'fx_rev_out',
    label: 'FX · REVERB / OUT',
    row: 3,
    col: 4,
    anchor: 3.2,
    params: ['fxRevSize', 'fxRevMix', 'stereoWidth', 'volume'],
  },
] as const;
