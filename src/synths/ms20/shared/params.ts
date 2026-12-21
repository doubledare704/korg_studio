export type Ms20ParamKind = 'knob' | 'bipolar' | 'select' | 'toggle';

export type Ms20ModuleId =
  | 'vco1'
  | 'vco2'
  | 'mixer'
  | 'fm'
  | 'hpf'
  | 'lpf'
  | 'mg'
  | 'eg1'
  | 'eg2'
  | 'esp'
  | 'master'
  | 'kbd';

export interface Ms20ParamSpec {
  readonly id: Ms20ParamId;
  readonly label: string;
  readonly module: Ms20ModuleId;
  readonly kind: Ms20ParamKind;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly defaultValue: number;
  readonly options?: readonly string[];
}

export const MS20_PARAM_SPECS = [
  // --- MASTER / PORTAMENTO ---
  { id: 'masterTune', label: 'TUNE', module: 'master', kind: 'bipolar', min: -1, max: 1, step: 0.001, defaultValue: 0 },
  { id: 'portamento', label: 'PORTA', module: 'master', kind: 'knob', min: 0, max: 1, step: 0.001, defaultValue: 0 },
  { id: 'masterVol', label: 'VOLUME', module: 'master', kind: 'knob', min: 0, max: 1, step: 0.001, defaultValue: 0.72 },
  { id: 'filterRev', label: 'FILTER REV', module: 'master', kind: 'toggle', min: 0, max: 1, step: 1, defaultValue: 0, options: ['REV 1 · K35', 'REV 2 · OTA'] },

  // --- VCO 1 ---
  { id: 'vco1Scale', label: 'SCALE', module: 'vco1', kind: 'select', min: 0, max: 3, step: 1, defaultValue: 1, options: ["32'", "16'", "8'", "4'"] },
  { id: 'vco1Wave', label: 'WAVE', module: 'vco1', kind: 'select', min: 0, max: 3, step: 1, defaultValue: 1, options: ['TRI', 'SAW', 'PW', 'NOISE'] },
  { id: 'vco1Pw', label: 'PW', module: 'vco1', kind: 'knob', min: 0, max: 1, step: 0.001, defaultValue: 0.35 },

  // --- VCO 2 ---
  { id: 'vco2Scale', label: 'SCALE', module: 'vco2', kind: 'select', min: 0, max: 3, step: 1, defaultValue: 1, options: ["16'", "8'", "4'", "2'"] },
  { id: 'vco2Wave', label: 'WAVE', module: 'vco2', kind: 'select', min: 0, max: 3, step: 1, defaultValue: 0, options: ['SAW', 'SQR', 'PULSE', 'RING'] },
  { id: 'vco2Pitch', label: 'PITCH', module: 'vco2', kind: 'bipolar', min: -1, max: 1, step: 0.001, defaultValue: 0.012 },

  // --- VCO MIXER ---
  { id: 'mixVco1', label: 'VCO-1', module: 'mixer', kind: 'knob', min: 0, max: 1, step: 0.001, defaultValue: 0.8 },
  { id: 'mixVco2', label: 'VCO-2', module: 'mixer', kind: 'knob', min: 0, max: 1, step: 0.001, defaultValue: 0.55 },

  // --- FREQUENCY MODULATION ---
  { id: 'fmMg', label: 'MG / T.EXT', module: 'fm', kind: 'knob', min: 0, max: 1, step: 0.001, defaultValue: 0 },
  { id: 'fmEg1', label: 'EG1 / EXT', module: 'fm', kind: 'knob', min: 0, max: 1, step: 0.001, defaultValue: 0 },

  // --- HIGHPASS FILTER (HPF) ---
  { id: 'hpfCutoff', label: 'CUTOFF', module: 'hpf', kind: 'knob', min: 0, max: 1, step: 0.001, defaultValue: 0.04 },
  { id: 'hpfPeak', label: 'PEAK', module: 'hpf', kind: 'knob', min: 0, max: 1, step: 0.001, defaultValue: 0.2 },
  { id: 'hpfMg', label: 'MG / T.EXT', module: 'hpf', kind: 'knob', min: 0, max: 1, step: 0.001, defaultValue: 0 },
  { id: 'hpfEg2', label: 'EG2 / EXT', module: 'hpf', kind: 'knob', min: 0, max: 1, step: 0.001, defaultValue: 0 },

  // --- LOWPASS FILTER (LPF) ---
  { id: 'lpfCutoff', label: 'CUTOFF', module: 'lpf', kind: 'knob', min: 0, max: 1, step: 0.001, defaultValue: 0.52 },
  { id: 'lpfPeak', label: 'PEAK', module: 'lpf', kind: 'knob', min: 0, max: 1, step: 0.001, defaultValue: 0.48 },
  { id: 'lpfMg', label: 'MG / T.EXT', module: 'lpf', kind: 'knob', min: 0, max: 1, step: 0.001, defaultValue: 0 },
  { id: 'lpfEg2', label: 'EG2 / EXT', module: 'lpf', kind: 'knob', min: 0, max: 1, step: 0.001, defaultValue: 0.58 },

  // --- MODULATION GENERATOR (MG / LFO) ---
  { id: 'mgWave', label: 'WAVE', module: 'mg', kind: 'knob', min: 0, max: 1, step: 0.001, defaultValue: 0.5 },
  { id: 'mgFreq', label: 'FREQ', module: 'mg', kind: 'knob', min: 0, max: 1, step: 0.001, defaultValue: 0.52 },

  // --- EG-1 (DAR: Delay, Attack, Release) ---
  { id: 'eg1Delay', label: 'DELAY', module: 'eg1', kind: 'knob', min: 0, max: 1, step: 0.001, defaultValue: 0 },
  { id: 'eg1Attack', label: 'ATTACK', module: 'eg1', kind: 'knob', min: 0, max: 1, step: 0.001, defaultValue: 0.08 },
  { id: 'eg1Release', label: 'RELEASE', module: 'eg1', kind: 'knob', min: 0, max: 1, step: 0.001, defaultValue: 0.22 },

  // --- EG-2 (HADSR: Hold, Attack, Decay, Sustain, Release) ---
  { id: 'eg2Hold', label: 'HOLD', module: 'eg2', kind: 'knob', min: 0, max: 1, step: 0.001, defaultValue: 0 },
  { id: 'eg2Attack', label: 'ATTACK', module: 'eg2', kind: 'knob', min: 0, max: 1, step: 0.001, defaultValue: 0.05 },
  { id: 'eg2Decay', label: 'DECAY', module: 'eg2', kind: 'knob', min: 0, max: 1, step: 0.001, defaultValue: 0.34 },
  { id: 'eg2Sustain', label: 'SUSTAIN', module: 'eg2', kind: 'knob', min: 0, max: 1, step: 0.001, defaultValue: 0.52 },
  { id: 'eg2Release', label: 'RELEASE', module: 'eg2', kind: 'knob', min: 0, max: 1, step: 0.001, defaultValue: 0.26 },

  // --- EXTERNAL SIGNAL PROCESSOR (ESP) ---
  { id: 'espTestSource', label: 'INPUT SRC', module: 'esp', kind: 'select', min: 0, max: 2, step: 1, defaultValue: 0, options: ['EXT/MIC', 'DRUM', 'VOICE'] },
  { id: 'espGain', label: 'SIG LVL', module: 'esp', kind: 'knob', min: 0, max: 1, step: 0.001, defaultValue: 0.55 },
  { id: 'espLowCut', label: 'LOW CUT', module: 'esp', kind: 'knob', min: 0, max: 1, step: 0.001, defaultValue: 0.2 },
  { id: 'espHighCut', label: 'HIGH CUT', module: 'esp', kind: 'knob', min: 0, max: 1, step: 0.001, defaultValue: 0.72 },
  { id: 'espCvAdj', label: 'CV ADJ', module: 'esp', kind: 'knob', min: 0, max: 1, step: 0.001, defaultValue: 0.5 },
  { id: 'espThresh', label: 'THRESH', module: 'esp', kind: 'knob', min: 0, max: 1, step: 0.001, defaultValue: 0.35 },

  // --- KEYBOARD / WHEEL ---
  { id: 'kbdWheel', label: 'WHEEL', module: 'kbd', kind: 'bipolar', min: -1, max: 1, step: 0.001, defaultValue: 0 },
  { id: 'kbdOctave', label: 'OCTAVE', module: 'kbd', kind: 'select', min: -2, max: 2, step: 1, defaultValue: 0, options: ['-2', '-1', '0', '+1', '+2'] },
] as const;

export type Ms20ParamId = (typeof MS20_PARAM_SPECS)[number]['id'];

export type Ms20ParamState = Record<Ms20ParamId, number>;

export const MS20_PARAM_COUNT = MS20_PARAM_SPECS.length;

export const MS20_PARAM_INDEX: Record<Ms20ParamId, number> = Object.fromEntries(
  MS20_PARAM_SPECS.map((spec, idx) => [spec.id, idx]),
) as Record<Ms20ParamId, number>;

export const MS20_PARAM_BY_ID: Record<Ms20ParamId, Ms20ParamSpec> = Object.fromEntries(
  MS20_PARAM_SPECS.map((spec) => [spec.id, spec]),
) as Record<Ms20ParamId, Ms20ParamSpec>;

export function createDefaultMs20Params(): Ms20ParamState {
  const state = {} as Ms20ParamState;
  for (const spec of MS20_PARAM_SPECS) {
    state[spec.id] = spec.defaultValue;
  }
  return state;
}

export function clampMs20Param(id: Ms20ParamId, value: number): number {
  const spec = MS20_PARAM_BY_ID[id];
  if (!Number.isFinite(value)) return spec.defaultValue;
  return Math.max(spec.min, Math.min(spec.max, value));
}
