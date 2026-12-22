import type { MidiPageDef } from '../../../audio/midi-pager.ts';
import type { Ms20ParamId } from './params.ts';

/**
 * 4-row spatial MIDI pagination map for Korg MS-20.
 * Knobs CC 22–28 control ONLY range parameters (knob / bipolar) on the active page.
 * Buttons CC 104 (right), CC 105 (left), CC 106 (up), CC 107 (down) navigate across pages.
 * Excludes switches/selectors (`filterRev`, `vco1Scale`, `vco1Wave`, `vco2Scale`, `vco2Wave`, `espTestSource`)
 * and keyboard parameters (`kbdWheel`, `kbdOctave`).
 */
export const MS20_MIDI_PAGES: readonly MidiPageDef<Ms20ParamId>[] = [
  // Row 0 — Top synthesis band (MASTER | VCO-1 | VCO-2 | VCO MIXER)
  { id: 'master', label: 'MASTER', row: 0, col: 0, anchor: 0.16, params: ['masterTune', 'portamento', 'masterVol'] },
  { id: 'vco1', label: 'VCO-1', row: 0, col: 1, anchor: 0.43, params: ['vco1Pw'] },
  { id: 'vco2', label: 'VCO-2', row: 0, col: 2, anchor: 0.67, params: ['vco2Pitch'] },
  { id: 'mixer', label: 'VCO MIXER', row: 0, col: 3, anchor: 0.90, params: ['mixVco1', 'mixVco2'] },

  // Row 1 — Filter & FM band (FREQ MOD | HPF | LPF)
  { id: 'fm', label: 'FREQ MOD', row: 1, col: 0, anchor: 0.11, params: ['fmMg', 'fmEg1'] },
  { id: 'hpf', label: 'HPF (6 dB/oct)', row: 1, col: 1, anchor: 0.41, params: ['hpfCutoff', 'hpfPeak', 'hpfMg', 'hpfEg2'] },
  { id: 'lpf', label: 'LPF (12 dB/oct)', row: 1, col: 2, anchor: 0.80, params: ['lpfCutoff', 'lpfPeak', 'lpfMg', 'lpfEg2'] },

  // Row 2 — Modulation & Envelope band (MG | EG-1 | EG-2)
  { id: 'mg', label: 'MG (LFO)', row: 2, col: 0, anchor: 0.11, params: ['mgWave', 'mgFreq'] },
  { id: 'eg1', label: 'EG-1 (DAR)', row: 2, col: 1, anchor: 0.36, params: ['eg1Delay', 'eg1Attack', 'eg1Release'] },
  {
    id: 'eg2',
    label: 'EG-2 (HADSR)',
    row: 2,
    col: 2,
    anchor: 0.76,
    params: ['eg2Hold', 'eg2Attack', 'eg2Decay', 'eg2Sustain', 'eg2Release'],
  },

  // Row 3 — External Signal Processor strip (ESP)
  {
    id: 'esp',
    label: 'ESP',
    row: 3,
    col: 0,
    anchor: 0.50,
    params: ['espGain', 'espLowCut', 'espHighCut', 'espCvAdj', 'espThresh'],
  },
] as const;
