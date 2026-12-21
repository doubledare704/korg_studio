// Complete parameter and Wave Sequencing 2.0 contracts for the Korg wavestate-inspired
// synthesizer. Independent procedural approximation — NOT Korg firmware or ROM data.

export const MAX_STEPS = 8;
export const LAYER_COUNT = 4;
export const INSTRUMENT_COUNT = 16;

export const LANE_NAMES = ['timing', 'sample', 'pitch', 'shape', 'gate', 'stepSeq'] as const;
export type LaneName = (typeof LANE_NAMES)[number];

export const LANE_META: Record<
  LaneName,
  {
    readonly label: string;
    readonly shortLabel: string;
    readonly min: number;
    readonly max: number;
    readonly defaultVal: number;
    readonly step: number;
    readonly unit: string;
  }
> = {
  timing: {
    label: 'TIMING',
    shortLabel: 'TIME',
    min: 0.25,
    max: 4.0,
    defaultVal: 1.0,
    step: 0.25,
    unit: '×',
  },
  sample: {
    label: 'SAMPLE',
    shortLabel: 'SMPL',
    min: 0,
    max: INSTRUMENT_COUNT - 1,
    defaultVal: 0,
    step: 1,
    unit: '',
  },
  pitch: {
    label: 'PITCH',
    shortLabel: 'PTCH',
    min: -24,
    max: 24,
    defaultVal: 0,
    step: 1,
    unit: 'st',
  },
  shape: {
    label: 'SHAPE',
    shortLabel: 'SHAP',
    min: 0,
    max: 1,
    defaultVal: 0.5,
    step: 0.01,
    unit: '',
  },
  gate: {
    label: 'GATE',
    shortLabel: 'GATE',
    min: 0.05,
    max: 1.0,
    defaultVal: 0.85,
    step: 0.01,
    unit: '',
  },
  stepSeq: {
    label: 'STEP SEQ',
    shortLabel: 'MOD',
    min: -1,
    max: 1,
    defaultVal: 0,
    step: 0.01,
    unit: '',
  },
};

export const SCALE_NAMES = [
  'Off',
  'Major',
  'Minor',
  'Pentatonic',
  'Dorian',
  'Lydian',
  'Whole Tone',
] as const;

export const VECTOR_CURVE_NAMES = ['Smooth', 'Loud'] as const;
export const VECTOR_ENV_MODE_NAMES = ['Loop', '1-Shot'] as const;
export const STEP_SEQ_TARGET_NAMES = ['Cutoff', 'Vector', 'Pan'] as const;

export interface InstrumentMeta {
  readonly index: number;
  readonly id: string;
  readonly name: string;
  readonly short: string;
  readonly category: string;
}

export const INSTRUMENT_CATALOG: readonly InstrumentMeta[] = [
  { index: 0, id: 'warm-strings', name: 'Warm Strings', short: 'STR', category: 'Pad' },
  { index: 1, id: 'grand-keys', name: 'Piano Synth', short: 'PNO', category: 'Keys' },
  { index: 2, id: 'ep-tine', name: 'FM Tine EP', short: 'EP', category: 'Keys' },
  { index: 3, id: 'brass-ens', name: 'Brass Ens', short: 'BRS', category: 'Brass' },
  { index: 4, id: 'vocal-choir', name: 'Vocal Choir', short: 'CHR', category: 'Vocal' },
  { index: 5, id: 'crystal-bell', name: 'Crystal Bell', short: 'BEL', category: 'Bell' },
  { index: 6, id: 'marimba', name: 'Wood Marimba', short: 'MRM', category: 'Mallet' },
  { index: 7, id: 'pluck-harp', name: 'Pluck Harp', short: 'HRP', category: 'Pluck' },
  { index: 8, id: 'pipe-organ', name: 'Pipe Organ', short: 'ORG', category: 'Keys' },
  { index: 9, id: 'glass-pad', name: 'Glass Shimmer', short: 'GLS', category: 'Pad' },
  { index: 10, id: 'sub-bass', name: 'Sub Bass', short: 'SUB', category: 'Bass' },
  { index: 11, id: 'analog-saw', name: 'Analog Saw', short: 'SAW', category: 'Synth' },
  { index: 12, id: 'hollow-flute', name: 'Breath Flute', short: 'FLT', category: 'Wind' },
  { index: 13, id: 'metal-gong', name: 'Metal Hit', short: 'MTL', category: 'Perc' },
  { index: 14, id: 'kick-perc', name: 'Drum Pulse', short: 'DRM', category: 'Perc' },
  { index: 15, id: 'ocean-air', name: 'Air Texture', short: 'AIR', category: 'Noise' },
] as const;

export interface LaneConfig {
  length: number;
  loopStart: number;
  loopEnd: number;
  steps: number[];
  probability: number[];
}

export type WavestateLanes = Record<LaneName, LaneConfig>;

export interface LayerConfig {
  enabled: boolean;
  instrument: number;
  octave: number;
  detune: number;
  pan: number;
  level: number;
  cutoffOffset: number;
}

export type WavestateLayers = [LayerConfig, LayerConfig, LayerConfig, LayerConfig];

export interface ParamSpec {
  readonly id: ParamId;
  readonly label: string;
  readonly shortLabel: string;
  readonly min: number;
  readonly max: number;
  readonly default: number;
  readonly step: number;
  readonly bipolar?: boolean;
  readonly options?: readonly string[];
}

const RAW_PARAM_SPECS = [
  // Wave Sequence & Mod Knobs
  { id: 'sample', label: 'Sample Shift', shortLabel: 'SMPL SHIFT', min: 0, max: 15, default: 0, step: 1 },
  { id: 'sequenceRate', label: 'Seq Rate', shortLabel: 'SEQ RATE', min: 0.25, max: 12, default: 2.0, step: 0.05 },
  { id: 'sequenceDepth', label: 'Seq Depth', shortLabel: 'SEQ DEPTH', min: 0, max: 1, default: 0.75, step: 0.01 },
  { id: 'crossfade', label: 'Crossfade', shortLabel: 'XFADE', min: 0, max: 1, default: 0.35, step: 0.01 },
  { id: 'scaleQuantize', label: 'Fit to Scale', shortLabel: 'SCALE', min: 0, max: 6, default: 0, step: 1, options: SCALE_NAMES },
  { id: 'stepSeqTarget', label: 'Step Seq Dest', shortLabel: 'SEQ DEST', min: 0, max: 2, default: 0, step: 1, options: STEP_SEQ_TARGET_NAMES },
  { id: 'masterResetSteps', label: 'Master Reset', shortLabel: 'RST STEPS', min: 0, max: 32, default: 0, step: 1 },
  { id: 'stepProbability', label: 'Step Prob', shortLabel: 'PROB', min: 0, max: 100, default: 100, step: 1 },

  // Vector Synthesis
  { id: 'vectorX', label: 'Vector X', shortLabel: 'VEC X', min: 0, max: 1, default: 0.5, step: 0.01, bipolar: true },
  { id: 'vectorY', label: 'Vector Y', shortLabel: 'VEC Y', min: 0, max: 1, default: 0.5, step: 0.01, bipolar: true },
  { id: 'vectorCurve', label: 'Vector Curve', shortLabel: 'CURVE', min: 0, max: 1, default: 0, step: 1, options: VECTOR_CURVE_NAMES },
  { id: 'vectorEnvRate', label: 'Vec Env Rate', shortLabel: 'ENV RATE', min: 0.02, max: 4, default: 0.2, step: 0.01 },
  { id: 'vectorEnvDepth', label: 'Vec Env Depth', shortLabel: 'ENV DEPTH', min: 0, max: 1, default: 0.25, step: 0.01 },
  { id: 'vectorEnvMode', label: 'Vec Env Mode', shortLabel: 'ENV MODE', min: 0, max: 1, default: 0, step: 1, options: VECTOR_ENV_MODE_NAMES },

  // Filter (11 shared models)
  { id: 'filterType', label: 'Filter Model', shortLabel: 'MODEL', min: 0, max: 10, default: 1, step: 1 },
  { id: 'cutoff', label: 'Cutoff', shortLabel: 'CUTOFF', min: 30, max: 18000, default: 7200, step: 1 },
  { id: 'resonance', label: 'Resonance', shortLabel: 'RESO', min: 0, max: 0.95, default: 0.14, step: 0.01 },
  { id: 'filterDrive', label: 'Filter Drive', shortLabel: 'F.DRIVE', min: 0, max: 1, default: 0.08, step: 0.01 },
  { id: 'filterEnvAmt', label: 'Filter Env Amt', shortLabel: 'EG AMT', min: -1, max: 1, default: 0.28, step: 0.01, bipolar: true },
  { id: 'keyTrack', label: 'Key Track', shortLabel: 'KEY TRK', min: 0, max: 1, default: 0.35, step: 0.01 },

  // Amp EG
  { id: 'attack', label: 'Amp Attack', shortLabel: 'ATTACK', min: 0.001, max: 4, default: 0.04, step: 0.001 },
  { id: 'decay', label: 'Amp Decay', shortLabel: 'DECAY', min: 0.01, max: 4, default: 0.45, step: 0.01 },
  { id: 'sustain', label: 'Amp Sustain', shortLabel: 'SUSTAIN', min: 0, max: 1, default: 0.82, step: 0.01 },
  { id: 'release', label: 'Amp Release', shortLabel: 'RELEASE', min: 0.01, max: 6, default: 0.75, step: 0.01 },

  // Filter EG
  { id: 'filterAttack', label: 'Filter Attack', shortLabel: 'F.ATK', min: 0.001, max: 4, default: 0.02, step: 0.001 },
  { id: 'filterDecay', label: 'Filter Decay', shortLabel: 'F.DCY', min: 0.01, max: 4, default: 0.6, step: 0.01 },
  { id: 'filterSustain', label: 'Filter Sustain', shortLabel: 'F.SUS', min: 0, max: 1, default: 0.45, step: 0.01 },
  { id: 'filterRelease', label: 'Filter Release', shortLabel: 'F.REL', min: 0.01, max: 6, default: 0.8, step: 0.01 },

  // LFO 1 (Cutoff / Pitch)
  { id: 'lfoRate', label: 'LFO 1 Rate', shortLabel: 'RATE', min: 0.05, max: 20, default: 1.4, step: 0.01 },
  { id: 'lfoDepth', label: 'LFO 1 Cutoff', shortLabel: 'CUT AMT', min: 0, max: 1, default: 0.14, step: 0.01 },
  { id: 'lfoShape', label: 'LFO 1 Shape', shortLabel: 'SHAPE', min: 0, max: 6, default: 0, step: 1 },
  { id: 'lfoPitchAmt', label: 'LFO 1 Pitch', shortLabel: 'VIBRATO', min: 0, max: 1, default: 0.05, step: 0.01 },

  // LFO 2 (Vector / Pan)
  { id: 'lfo2Rate', label: 'LFO 2 Rate', shortLabel: 'RATE', min: 0.05, max: 15, default: 0.35, step: 0.01 },
  { id: 'lfo2Depth', label: 'LFO 2 Vec/Pan', shortLabel: 'DEPTH', min: 0, max: 1, default: 0.2, step: 0.01 },
  { id: 'lfo2Shape', label: 'LFO 2 Shape', shortLabel: 'SHAPE', min: 0, max: 6, default: 0, step: 1 },

  // Stereo FX Rack & Master
  { id: 'drive', label: 'Pre Drive', shortLabel: 'DRIVE', min: 0, max: 1, default: 0.06, step: 0.01 },
  { id: 'modType', label: 'Mod FX', shortLabel: 'MOD FX', min: 0, max: 3, default: 1, step: 1 },
  { id: 'modMix', label: 'Mod Mix', shortLabel: 'MOD MIX', min: 0, max: 1, default: 0.25, step: 0.01 },
  { id: 'modRate', label: 'Mod Rate', shortLabel: 'MOD RATE', min: 0.08, max: 6, default: 0.65, step: 0.01 },
  { id: 'delayTime', label: 'Delay Time', shortLabel: 'DLY TIME', min: 0.04, max: 1.1, default: 0.36, step: 0.01 },
  { id: 'delayFeedback', label: 'Delay FB', shortLabel: 'DLY FB', min: 0, max: 0.84, default: 0.34, step: 0.01 },
  { id: 'delayMix', label: 'Delay Mix', shortLabel: 'DLY MIX', min: 0, max: 1, default: 0.24, step: 0.01 },
  { id: 'reverbSize', label: 'Reverb Size', shortLabel: 'REV SIZE', min: 0.1, max: 0.96, default: 0.68, step: 0.01 },
  { id: 'reverbMix', label: 'Reverb Mix', shortLabel: 'REV MIX', min: 0, max: 1, default: 0.32, step: 0.01 },
  { id: 'stereoWidth', label: 'Stereo Width', shortLabel: 'WIDTH', min: 0, max: 1.5, default: 1.12, step: 0.01 },
  { id: 'toneTilt', label: 'Tone Tilt', shortLabel: 'TILT', min: -1, max: 1, default: 0.05, step: 0.01, bipolar: true },
  { id: 'volume', label: 'Master Vol', shortLabel: 'VOLUME', min: 0, max: 1, default: 0.72, step: 0.01 },
] as const;

export type ParamId = (typeof RAW_PARAM_SPECS)[number]['id'];
export type ParamState = Record<ParamId, number>;
export const PARAM_SPECS: readonly ParamSpec[] = RAW_PARAM_SPECS;

export const PARAM_BY_ID: Record<ParamId, ParamSpec> = Object.fromEntries(
  RAW_PARAM_SPECS.map((s) => [s.id, s]),
) as Record<ParamId, ParamSpec>;

export function createDefaultParams(): ParamState {
  return Object.fromEntries(RAW_PARAM_SPECS.map((s) => [s.id, s.default])) as ParamState;
}

export function clampParam(id: ParamId, value: number): number {
  const spec = PARAM_BY_ID[id];
  if (!spec) return 0;
  return Number.isFinite(value) ? Math.max(spec.min, Math.min(spec.max, value)) : spec.default;
}

function clampNum(v: number, lo: number, hi: number, fallback: number): number {
  return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fallback;
}

export function clampLaneConfig(name: LaneName, raw: Partial<LaneConfig>): LaneConfig {
  const meta = LANE_META[name];
  const length = Math.round(clampNum(raw.length ?? MAX_STEPS, 1, MAX_STEPS, MAX_STEPS));
  const loopStart = Math.round(clampNum(raw.loopStart ?? 0, 0, length - 1, 0));
  const loopEnd = Math.round(clampNum(raw.loopEnd ?? length - 1, loopStart, length - 1, length - 1));
  const steps: number[] = [];
  const probability: number[] = [];
  for (let i = 0; i < MAX_STEPS; i++) {
    const val = raw.steps?.[i] ?? meta.defaultVal;
    const clamped = clampNum(val, meta.min, meta.max, meta.defaultVal);
    steps.push(name === 'sample' || name === 'pitch' ? Math.round(clamped) : clamped);
    const pVal = raw.probability?.[i] ?? 100;
    probability.push(Math.round(clampNum(pVal, 0, 100, 100)));
  }
  return { length, loopStart, loopEnd, steps, probability };
}

export function createDefaultLanes(): WavestateLanes {
  return {
    timing: clampLaneConfig('timing', {
      length: 5,
      loopStart: 0,
      loopEnd: 4,
      steps: [1, 1, 0.5, 1.5, 1, 1, 1, 1],
    }),
    sample: clampLaneConfig('sample', {
      length: 4,
      loopStart: 0,
      loopEnd: 3,
      steps: [0, 4, 9, 15, 0, 4, 9, 15],
    }),
    pitch: clampLaneConfig('pitch', {
      length: 6,
      loopStart: 0,
      loopEnd: 5,
      steps: [0, 0, 7, 0, 12, 7, 0, 0],
    }),
    shape: clampLaneConfig('shape', {
      length: 3,
      loopStart: 0,
      loopEnd: 2,
      steps: [0.55, 0.72, 0.45, 0.5, 0.5, 0.5, 0.5, 0.5],
    }),
    gate: clampLaneConfig('gate', {
      length: 4,
      loopStart: 0,
      loopEnd: 3,
      steps: [0.95, 0.85, 0.9, 0.75, 0.85, 0.85, 0.85, 0.85],
    }),
    stepSeq: clampLaneConfig('stepSeq', {
      length: 5,
      loopStart: 0,
      loopEnd: 4,
      steps: [0.2, 0.55, -0.15, 0.35, -0.3, 0, 0, 0],
    }),
  };
}

export function cloneLanes(lanes: WavestateLanes): WavestateLanes {
  return {
    timing: { ...lanes.timing, steps: [...lanes.timing.steps], probability: [...lanes.timing.probability] },
    sample: { ...lanes.sample, steps: [...lanes.sample.steps], probability: [...lanes.sample.probability] },
    pitch: { ...lanes.pitch, steps: [...lanes.pitch.steps], probability: [...lanes.pitch.probability] },
    shape: { ...lanes.shape, steps: [...lanes.shape.steps], probability: [...lanes.shape.probability] },
    gate: { ...lanes.gate, steps: [...lanes.gate.steps], probability: [...lanes.gate.probability] },
    stepSeq: { ...lanes.stepSeq, steps: [...lanes.stepSeq.steps], probability: [...lanes.stepSeq.probability] },
  };
}

export function clampLayerConfig(raw: Partial<LayerConfig>, fallbackInst = 0): LayerConfig {
  return {
    enabled: raw.enabled !== undefined ? Boolean(raw.enabled) : true,
    instrument: Math.round(clampNum(raw.instrument ?? fallbackInst, 0, INSTRUMENT_COUNT - 1, fallbackInst)),
    octave: Math.round(clampNum(raw.octave ?? 0, -2, 2, 0)),
    detune: Math.round(clampNum(raw.detune ?? 0, -50, 50, 0)),
    pan: clampNum(raw.pan ?? 0, -1, 1, 0),
    level: clampNum(raw.level ?? 0.85, 0, 1, 0.85),
    cutoffOffset: clampNum(raw.cutoffOffset ?? 0, -1, 1, 0),
  };
}

export function createDefaultLayers(): WavestateLayers {
  return [
    clampLayerConfig({ enabled: true, instrument: 0, octave: 0, detune: -4, pan: -0.35, level: 0.9, cutoffOffset: 0.05 }, 0),
    clampLayerConfig({ enabled: true, instrument: 4, octave: 0, detune: 5, pan: 0.35, level: 0.82, cutoffOffset: -0.1 }, 4),
    clampLayerConfig({ enabled: true, instrument: 9, octave: 1, detune: 7, pan: 0.55, level: 0.72, cutoffOffset: 0.25 }, 9),
    clampLayerConfig({ enabled: true, instrument: 15, octave: 0, detune: -6, pan: -0.55, level: 0.65, cutoffOffset: 0.1 }, 15),
  ];
}

export function cloneLayers(layers: WavestateLayers): WavestateLayers {
  return [
    { ...layers[0] },
    { ...layers[1] },
    { ...layers[2] },
    { ...layers[3] },
  ];
}
