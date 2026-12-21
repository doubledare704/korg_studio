import {
  clampLaneConfig,
  clampLayerConfig,
  createDefaultParams,
  type LaneConfig,
  type LayerConfig,
  type ParamState,
  type WavestateLanes,
  type WavestateLayers,
} from '../shared/params.ts';

export interface Preset {
  name: string;
  category: string;
  description: string;
  params: ParamState;
  lanes: WavestateLanes;
  layers: WavestateLayers;
}

function makeLanes(cfg: {
  timing: Partial<LaneConfig>;
  sample: Partial<LaneConfig>;
  pitch: Partial<LaneConfig>;
  shape: Partial<LaneConfig>;
  gate: Partial<LaneConfig>;
  stepSeq: Partial<LaneConfig>;
}): WavestateLanes {
  return {
    timing: clampLaneConfig('timing', cfg.timing),
    sample: clampLaneConfig('sample', cfg.sample),
    pitch: clampLaneConfig('pitch', cfg.pitch),
    shape: clampLaneConfig('shape', cfg.shape),
    gate: clampLaneConfig('gate', cfg.gate),
    stepSeq: clampLaneConfig('stepSeq', cfg.stepSeq),
  };
}

function makeLayers(
  a: Partial<LayerConfig>,
  b: Partial<LayerConfig>,
  c: Partial<LayerConfig>,
  d: Partial<LayerConfig>,
): WavestateLayers {
  return [
    clampLayerConfig(a, 0),
    clampLayerConfig(b, 4),
    clampLayerConfig(c, 9),
    clampLayerConfig(d, 15),
  ];
}

function p(overrides: Partial<ParamState>): ParamState {
  return { ...createDefaultParams(), ...overrides };
}

/**
 * 14 original procedural Wave Sequencing 2.0 Performances.
 * Honestly labeled as original procedural approximations using synthesized
 * multi-wave instruments — NOT Korg factory multisample Performances.
 */
export const PRESETS: readonly Preset[] = [
  // 1. Horizon Wave Pad
  {
    name: 'Horizon Wave Pad',
    category: 'Pad',
    description: 'Lush crossfading Strings, Choir, Glass, and Air orbiting gently across 4 stereo layers.',
    params: p({
      sample: 0, sequenceRate: 1.1, sequenceDepth: 0.72, crossfade: 0.88,
      scaleQuantize: 5, stepSeqTarget: 0, vectorX: 0.48, vectorY: 0.46,
      vectorCurve: 0, vectorEnvRate: 0.14, vectorEnvDepth: 0.48, vectorEnvMode: 0,
      filterType: 1, cutoff: 4200, resonance: 0.16, filterDrive: 0.05, filterEnvAmt: 0.34,
      attack: 0.24, decay: 0.9, sustain: 0.86, release: 1.85,
      filterAttack: 0.32, filterDecay: 1.2, filterSustain: 0.55, filterRelease: 1.9,
      lfoRate: 0.75, lfoDepth: 0.18, lfoShape: 0, lfoPitchAmt: 0.06,
      lfo2Rate: 0.19, lfo2Depth: 0.28, lfo2Shape: 0,
      drive: 0.04, modType: 2, modMix: 0.42, modRate: 0.48,
      delayTime: 0.44, delayFeedback: 0.38, delayMix: 0.26,
      reverbSize: 0.82, reverbMix: 0.48, stereoWidth: 1.28, toneTilt: 0.08, volume: 0.76,
    }),
    lanes: makeLanes({
      timing: { length: 5, loopStart: 0, loopEnd: 4, steps: [2, 1.5, 2.5, 1, 2, 1, 1, 1] },
      sample: { length: 4, loopStart: 0, loopEnd: 3, steps: [0, 4, 9, 15, 0, 4, 9, 15] },
      pitch: { length: 7, loopStart: 0, loopEnd: 6, steps: [0, 7, 12, 5, 0, 12, 9, 0] },
      shape: { length: 3, loopStart: 0, loopEnd: 2, steps: [0.62, 0.78, 0.52, 0.5, 0.5, 0.5, 0.5, 0.5] },
      gate: { length: 4, loopStart: 0, loopEnd: 3, steps: [1, 0.96, 1, 0.9, 1, 1, 1, 1] },
      stepSeq: { length: 6, loopStart: 0, loopEnd: 5, steps: [0.22, 0.55, 0.12, -0.18, 0.4, -0.1, 0, 0] },
    }),
    layers: makeLayers(
      { enabled: true, instrument: 0, octave: 0, detune: -6, pan: -0.45, level: 0.92, cutoffOffset: 0.0 },
      { enabled: true, instrument: 4, octave: 0, detune: 5, pan: 0.42, level: 0.86, cutoffOffset: -0.12 },
      { enabled: true, instrument: 9, octave: 1, detune: 8, pan: 0.65, level: 0.76, cutoffOffset: 0.25 },
      { enabled: true, instrument: 15, octave: 0, detune: -4, pan: -0.6, level: 0.58, cutoffOffset: 0.18 },
    ),
  },

  // 2. Kinetic Pulse Groove
  {
    name: 'Kinetic Pulse Groove',
    category: 'Wave Seq',
    description: 'Polyrhythmic 5/4/7 independent lanes locking Marimba, Harp, Saw, and Drum Pulse together.',
    params: p({
      sample: 0, sequenceRate: 4.5, sequenceDepth: 0.95, crossfade: 0.12,
      scaleQuantize: 2, stepSeqTarget: 0, vectorX: 0.36, vectorY: 0.32,
      vectorCurve: 1, vectorEnvRate: 0.5, vectorEnvDepth: 0.32, vectorEnvMode: 0,
      filterType: 0, cutoff: 2600, resonance: 0.36, filterDrive: 0.18, filterEnvAmt: 0.55,
      attack: 0.008, decay: 0.32, sustain: 0.68, release: 0.45,
      filterAttack: 0.005, filterDecay: 0.28, filterSustain: 0.32, filterRelease: 0.4,
      lfoRate: 2.2, lfoDepth: 0.15, lfoShape: 2, lfoPitchAmt: 0.0,
      lfo2Rate: 0.75, lfo2Depth: 0.26, lfo2Shape: 1,
      drive: 0.14, modType: 1, modMix: 0.22, modRate: 0.9,
      delayTime: 0.28, delayFeedback: 0.48, delayMix: 0.34,
      reverbSize: 0.56, reverbMix: 0.24, stereoWidth: 1.22, toneTilt: 0.12, volume: 0.74,
    }),
    lanes: makeLanes({
      timing: { length: 5, loopStart: 0, loopEnd: 4, steps: [0.5, 0.5, 1, 0.5, 0.75, 1, 1, 1] },
      sample: { length: 4, loopStart: 0, loopEnd: 3, steps: [6, 7, 11, 14, 6, 7, 11, 14] },
      pitch: { length: 7, loopStart: 0, loopEnd: 6, steps: [0, 3, 7, 12, 5, 10, -5, 0] },
      shape: { length: 4, loopStart: 0, loopEnd: 3, steps: [0.16, 0.28, 0.12, 0.48, 0.2, 0.2, 0.2, 0.2] },
      gate: { length: 6, loopStart: 0, loopEnd: 5, steps: [0.52, 0.34, 0.78, 0.42, 0.65, 0.25, 0.5, 0.5] },
      stepSeq: { length: 5, loopStart: 0, loopEnd: 4, steps: [0.75, -0.25, 0.45, -0.55, 0.9, 0, 0, 0] },
    }),
    layers: makeLayers(
      { enabled: true, instrument: 6, octave: 0, detune: 0, pan: -0.32, level: 0.95, cutoffOffset: 0.12 },
      { enabled: true, instrument: 7, octave: 1, detune: 6, pan: 0.44, level: 0.78, cutoffOffset: 0.22 },
      { enabled: true, instrument: 11, octave: -1, detune: -5, pan: -0.22, level: 0.72, cutoffOffset: -0.18 },
      { enabled: true, instrument: 14, octave: -1, detune: 0, pan: 0.15, level: 0.62, cutoffOffset: -0.1 },
    ),
  },

  // 3. Starlight Bell Cascade
  {
    name: 'Starlight Bell Cascade',
    category: 'Bell / Arp',
    description: 'Crystal Bell, Harp, Glass, and Marimba cascading across a Fit-to-Scale pentatonic matrix.',
    params: p({
      sample: 0, sequenceRate: 3.6, sequenceDepth: 1.0, crossfade: 0.22,
      scaleQuantize: 3, stepSeqTarget: 2, vectorX: 0.44, vectorY: 0.38,
      vectorCurve: 0, vectorEnvRate: 0.28, vectorEnvDepth: 0.42, vectorEnvMode: 0,
      filterType: 0, cutoff: 8800, resonance: 0.14, filterDrive: 0.02, filterEnvAmt: 0.25,
      attack: 0.004, decay: 0.75, sustain: 0.62, release: 1.9,
      filterAttack: 0.004, filterDecay: 0.6, filterSustain: 0.45, filterRelease: 1.6,
      lfoRate: 1.1, lfoDepth: 0.08, lfoShape: 0, lfoPitchAmt: 0.04,
      lfo2Rate: 0.34, lfo2Depth: 0.24, lfo2Shape: 6,
      drive: 0.0, modType: 1, modMix: 0.32, modRate: 0.55,
      delayTime: 0.38, delayFeedback: 0.56, delayMix: 0.44,
      reverbSize: 0.86, reverbMix: 0.52, stereoWidth: 1.35, toneTilt: 0.26, volume: 0.88,
    }),
    lanes: makeLanes({
      timing: { length: 6, loopStart: 0, loopEnd: 5, steps: [0.5, 0.5, 0.75, 0.5, 1.0, 0.75, 1, 1] },
      sample: { length: 5, loopStart: 0, loopEnd: 4, steps: [5, 7, 9, 6, 5, 7, 9, 6] },
      pitch: { length: 8, loopStart: 0, loopEnd: 7, steps: [0, 7, 12, 14, 19, 12, 7, 4] },
      shape: { length: 3, loopStart: 0, loopEnd: 2, steps: [0.1, 0.22, 0.16, 0.2, 0.2, 0.2, 0.2, 0.2] },
      gate: { length: 5, loopStart: 0, loopEnd: 4, steps: [0.7, 0.55, 0.88, 0.45, 0.92, 0.7, 0.7, 0.7] },
      stepSeq: { length: 7, loopStart: 0, loopEnd: 6, steps: [-0.8, 0.8, -0.45, 0.55, -0.9, 0.3, 0.75, 0] },
    }),
    layers: makeLayers(
      { enabled: true, instrument: 5, octave: 1, detune: -4, pan: -0.5, level: 0.9, cutoffOffset: 0.3 },
      { enabled: true, instrument: 7, octave: 0, detune: 3, pan: 0.48, level: 0.8, cutoffOffset: 0.12 },
      { enabled: true, instrument: 9, octave: 1, detune: 8, pan: 0.7, level: 0.74, cutoffOffset: 0.35 },
      { enabled: true, instrument: 6, octave: 0, detune: -2, pan: -0.22, level: 0.68, cutoffOffset: -0.05 },
    ),
  },

  // 4. Cinematic Brass Swell
  {
    name: 'Cinematic Brass Swell',
    category: 'Brass',
    description: 'Four-layer Brass, Strings, Organ, and Sub Bass blossoming with a one-shot Vector swell.',
    params: p({
      sample: 0, sequenceRate: 0.85, sequenceDepth: 0.48, crossfade: 0.92,
      scaleQuantize: 0, stepSeqTarget: 0, vectorX: 0.52, vectorY: 0.58,
      vectorCurve: 1, vectorEnvRate: 0.32, vectorEnvDepth: 0.58, vectorEnvMode: 1,
      filterType: 1, cutoff: 1450, resonance: 0.18, filterDrive: 0.22, filterEnvAmt: 0.68,
      attack: 0.28, decay: 0.9, sustain: 0.88, release: 1.5,
      filterAttack: 0.38, filterDecay: 1.1, filterSustain: 0.62, filterRelease: 1.4,
      lfoRate: 4.4, lfoDepth: 0.08, lfoShape: 0, lfoPitchAmt: 0.08,
      lfo2Rate: 0.22, lfo2Depth: 0.15, lfo2Shape: 0,
      drive: 0.18, modType: 2, modMix: 0.36, modRate: 0.42,
      delayTime: 0.42, delayFeedback: 0.28, delayMix: 0.18,
      reverbSize: 0.78, reverbMix: 0.42, stereoWidth: 1.18, toneTilt: -0.05, volume: 0.76,
    }),
    lanes: makeLanes({
      timing: { length: 4, loopStart: 0, loopEnd: 3, steps: [2, 2, 1.5, 2.5, 1, 1, 1, 1] },
      sample: { length: 4, loopStart: 0, loopEnd: 3, steps: [3, 0, 8, 3, 3, 0, 8, 3] },
      pitch: { length: 4, loopStart: 0, loopEnd: 3, steps: [0, 0, 0, 12, 0, 0, 0, 0] },
      shape: { length: 3, loopStart: 0, loopEnd: 2, steps: [0.76, 0.68, 0.55, 0.5, 0.5, 0.5, 0.5, 0.5] },
      gate: { length: 2, loopStart: 0, loopEnd: 1, steps: [1, 0.95, 1, 1, 1, 1, 1, 1] },
      stepSeq: { length: 5, loopStart: 0, loopEnd: 4, steps: [-0.2, 0.25, 0.65, 0.4, 0.1, 0, 0, 0] },
    }),
    layers: makeLayers(
      { enabled: true, instrument: 3, octave: 0, detune: -5, pan: -0.4, level: 0.95, cutoffOffset: 0.08 },
      { enabled: true, instrument: 0, octave: 0, detune: 6, pan: 0.42, level: 0.85, cutoffOffset: 0.0 },
      { enabled: true, instrument: 8, octave: 1, detune: 3, pan: 0.15, level: 0.68, cutoffOffset: 0.18 },
      { enabled: true, instrument: 10, octave: -1, detune: 0, pan: 0, level: 0.88, cutoffOffset: -0.25 },
    ),
  },

  // 5. Midnight E-Piano Drift
  {
    name: 'Midnight E-Piano Drift',
    category: 'Keys',
    description: 'FM Tine electric piano cushioned by warm Vocal Choir and shimmering stereo delay.',
    params: p({
      sample: 0, sequenceRate: 1.5, sequenceDepth: 0.42, crossfade: 0.78,
      scaleQuantize: 0, stepSeqTarget: 1, vectorX: 0.34, vectorY: 0.36,
      vectorCurve: 0, vectorEnvRate: 0.16, vectorEnvDepth: 0.36, vectorEnvMode: 0,
      filterType: 10, cutoff: 4800, resonance: 0.12, filterDrive: 0.08, filterEnvAmt: 0.32,
      attack: 0.01, decay: 1.15, sustain: 0.56, release: 1.35,
      filterAttack: 0.008, filterDecay: 0.85, filterSustain: 0.42, filterRelease: 1.1,
      lfoRate: 3.1, lfoDepth: 0.1, lfoShape: 0, lfoPitchAmt: 0.05,
      lfo2Rate: 0.25, lfo2Depth: 0.28, lfo2Shape: 0,
      drive: 0.07, modType: 1, modMix: 0.38, modRate: 0.82,
      delayTime: 0.39, delayFeedback: 0.4, delayMix: 0.3,
      reverbSize: 0.72, reverbMix: 0.38, stereoWidth: 1.18, toneTilt: 0.06, volume: 0.76,
    }),
    lanes: makeLanes({
      timing: { length: 4, loopStart: 0, loopEnd: 3, steps: [1.5, 1.5, 1, 2, 1, 1, 1, 1] },
      sample: { length: 4, loopStart: 0, loopEnd: 3, steps: [2, 2, 1, 9, 2, 2, 1, 9] },
      pitch: { length: 4, loopStart: 0, loopEnd: 3, steps: [0, 0, 0, 0, 0, 0, 0, 0] },
      shape: { length: 4, loopStart: 0, loopEnd: 3, steps: [0.46, 0.52, 0.42, 0.65, 0.5, 0.5, 0.5, 0.5] },
      gate: { length: 3, loopStart: 0, loopEnd: 2, steps: [0.95, 0.88, 0.96, 0.9, 0.9, 0.9, 0.9, 0.9] },
      stepSeq: { length: 5, loopStart: 0, loopEnd: 4, steps: [-0.35, 0.2, 0.6, -0.15, 0.45, 0, 0, 0] },
    }),
    layers: makeLayers(
      { enabled: true, instrument: 2, octave: 0, detune: -3, pan: -0.25, level: 0.96, cutoffOffset: 0.1 },
      { enabled: true, instrument: 4, octave: 0, detune: 5, pan: 0.4, level: 0.68, cutoffOffset: -0.12 },
      { enabled: true, instrument: 9, octave: 1, detune: 9, pan: 0.58, level: 0.52, cutoffOffset: 0.25 },
      { enabled: true, instrument: 1, octave: 0, detune: 2, pan: -0.45, level: 0.55, cutoffOffset: -0.05 },
    ),
  },

  // 6. Cathedral Choir Vector
  {
    name: 'Cathedral Choir Vector',
    category: 'Vocal',
    description: 'Sacred Vocal Choir, Pipe Organ, Strings, and Air suspended in a huge modulated hall.',
    params: p({
      sample: 0, sequenceRate: 0.72, sequenceDepth: 0.52, crossfade: 0.95,
      scaleQuantize: 0, stepSeqTarget: 0, vectorX: 0.48, vectorY: 0.42,
      vectorCurve: 0, vectorEnvRate: 0.09, vectorEnvDepth: 0.44, vectorEnvMode: 0,
      filterType: 0, cutoff: 3600, resonance: 0.1, filterDrive: 0.02, filterEnvAmt: 0.22,
      attack: 0.18, decay: 1.2, sustain: 0.9, release: 2.8,
      filterAttack: 0.22, filterDecay: 1.4, filterSustain: 0.65, filterRelease: 2.5,
      lfoRate: 0.45, lfoDepth: 0.14, lfoShape: 0, lfoPitchAmt: 0.07,
      lfo2Rate: 0.12, lfo2Depth: 0.3, lfo2Shape: 0,
      drive: 0.0, modType: 2, modMix: 0.48, modRate: 0.36,
      delayTime: 0.52, delayFeedback: 0.34, delayMix: 0.2,
      reverbSize: 0.94, reverbMix: 0.68, stereoWidth: 1.38, toneTilt: -0.06, volume: 0.88,
    }),
    lanes: makeLanes({
      timing: { length: 4, loopStart: 0, loopEnd: 3, steps: [2.5, 2, 3, 2.5, 1, 1, 1, 1] },
      sample: { length: 5, loopStart: 0, loopEnd: 4, steps: [4, 8, 0, 4, 15, 4, 8, 0] },
      pitch: { length: 3, loopStart: 0, loopEnd: 2, steps: [0, 0, 12, 0, 0, 0, 0, 0] },
      shape: { length: 3, loopStart: 0, loopEnd: 2, steps: [0.68, 0.54, 0.74, 0.5, 0.5, 0.5, 0.5, 0.5] },
      gate: { length: 2, loopStart: 0, loopEnd: 1, steps: [1, 1, 1, 1, 1, 1, 1, 1] },
      stepSeq: { length: 4, loopStart: 0, loopEnd: 3, steps: [0.1, 0.42, 0.05, -0.22, 0, 0, 0, 0] },
    }),
    layers: makeLayers(
      { enabled: true, instrument: 4, octave: 0, detune: -4, pan: -0.5, level: 0.95, cutoffOffset: 0.0 },
      { enabled: true, instrument: 8, octave: 0, detune: 3, pan: 0.45, level: 0.78, cutoffOffset: -0.1 },
      { enabled: true, instrument: 0, octave: 0, detune: 6, pan: 0.65, level: 0.76, cutoffOffset: 0.08 },
      { enabled: true, instrument: 15, octave: 0, detune: -5, pan: -0.68, level: 0.48, cutoffOffset: 0.2 },
    ),
  },

  // 7. Desert Pluck Arp
  {
    name: 'Desert Pluck Arp',
    category: 'Wave Seq',
    description: 'Mystical Dorian Harp, Marimba, and Breath Flute sequence dancing across ping-pong echoes.',
    params: p({
      sample: 0, sequenceRate: 5.2, sequenceDepth: 1.0, crossfade: 0.08,
      scaleQuantize: 4, stepSeqTarget: 0, vectorX: 0.4, vectorY: 0.35,
      vectorCurve: 1, vectorEnvRate: 0.36, vectorEnvDepth: 0.38, vectorEnvMode: 0,
      filterType: 1, cutoff: 3400, resonance: 0.28, filterDrive: 0.14, filterEnvAmt: 0.48,
      attack: 0.005, decay: 0.42, sustain: 0.72, release: 0.85,
      filterAttack: 0.005, filterDecay: 0.32, filterSustain: 0.35, filterRelease: 0.65,
      lfoRate: 1.8, lfoDepth: 0.12, lfoShape: 1, lfoPitchAmt: 0.04,
      lfo2Rate: 0.55, lfo2Depth: 0.2, lfo2Shape: 0,
      drive: 0.12, modType: 3, modMix: 0.2, modRate: 0.42,
      delayTime: 0.34, delayFeedback: 0.52, delayMix: 0.42,
      reverbSize: 0.74, reverbMix: 0.36, stereoWidth: 1.26, toneTilt: 0.15, volume: 0.76,
    }),
    lanes: makeLanes({
      timing: { length: 5, loopStart: 0, loopEnd: 4, steps: [0.5, 0.75, 0.5, 0.5, 1, 1, 1, 1] },
      sample: { length: 4, loopStart: 0, loopEnd: 3, steps: [7, 6, 12, 7, 7, 6, 12, 7] },
      pitch: { length: 7, loopStart: 0, loopEnd: 6, steps: [0, 3, 5, 7, 10, 12, 7, 0] },
      shape: { length: 3, loopStart: 0, loopEnd: 2, steps: [0.08, 0.24, 0.14, 0.2, 0.2, 0.2, 0.2, 0.2] },
      gate: { length: 4, loopStart: 0, loopEnd: 3, steps: [0.55, 0.38, 0.82, 0.48, 0.5, 0.5, 0.5, 0.5] },
      stepSeq: { length: 6, loopStart: 0, loopEnd: 5, steps: [0.65, 0.1, -0.35, 0.85, -0.15, 0.4, 0, 0] },
    }),
    layers: makeLayers(
      { enabled: true, instrument: 7, octave: 0, detune: -3, pan: -0.42, level: 0.96, cutoffOffset: 0.18 },
      { enabled: true, instrument: 6, octave: 0, detune: 2, pan: 0.38, level: 0.78, cutoffOffset: 0.05 },
      { enabled: true, instrument: 12, octave: 1, detune: 5, pan: 0.52, level: 0.65, cutoffOffset: -0.12 },
      { enabled: true, instrument: 10, octave: -1, detune: 0, pan: 0, level: 0.58, cutoffOffset: -0.3 },
    ),
  },

  // 8. Analog Wave Sequence
  {
    name: 'Analog Wave Sequence',
    category: 'Synth',
    description: 'Gritty MS-20 LPF biting into rhythmic Analog Saw and Sub Bass steps with punchy drive.',
    params: p({
      sample: 0, sequenceRate: 4.8, sequenceDepth: 0.96, crossfade: 0.05,
      scaleQuantize: 2, stepSeqTarget: 0, vectorX: 0.38, vectorY: 0.3,
      vectorCurve: 1, vectorEnvRate: 0.4, vectorEnvDepth: 0.22, vectorEnvMode: 0,
      filterType: 8, cutoff: 1350, resonance: 0.52, filterDrive: 0.36, filterEnvAmt: 0.62,
      attack: 0.004, decay: 0.28, sustain: 0.74, release: 0.32,
      filterAttack: 0.003, filterDecay: 0.24, filterSustain: 0.28, filterRelease: 0.28,
      lfoRate: 1.5, lfoDepth: 0.12, lfoShape: 4, lfoPitchAmt: 0.0,
      lfo2Rate: 0.65, lfo2Depth: 0.18, lfo2Shape: 2,
      drive: 0.24, modType: 1, modMix: 0.26, modRate: 1.1,
      delayTime: 0.25, delayFeedback: 0.42, delayMix: 0.28,
      reverbSize: 0.48, reverbMix: 0.16, stereoWidth: 1.1, toneTilt: 0.04, volume: 0.72,
    }),
    lanes: makeLanes({
      timing: { length: 4, loopStart: 0, loopEnd: 3, steps: [0.5, 0.5, 0.5, 0.75, 1, 1, 1, 1] },
      sample: { length: 3, loopStart: 0, loopEnd: 2, steps: [11, 10, 11, 3, 11, 10, 11, 3] },
      pitch: { length: 6, loopStart: 0, loopEnd: 5, steps: [0, 0, 12, 7, 10, 3, 0, 0] },
      shape: { length: 4, loopStart: 0, loopEnd: 3, steps: [0.22, 0.14, 0.32, 0.1, 0.2, 0.2, 0.2, 0.2] },
      gate: { length: 5, loopStart: 0, loopEnd: 4, steps: [0.62, 0.35, 0.85, 0.42, 0.28, 0.5, 0.5, 0.5] },
      stepSeq: { length: 8, loopStart: 0, loopEnd: 7, steps: [0.9, -0.4, 0.4, 0.8, -0.6, 0.25, 0.7, -0.2] },
    }),
    layers: makeLayers(
      { enabled: true, instrument: 11, octave: 0, detune: -8, pan: -0.35, level: 0.96, cutoffOffset: 0.12 },
      { enabled: true, instrument: 11, octave: 0, detune: 9, pan: 0.35, level: 0.82, cutoffOffset: 0.08 },
      { enabled: true, instrument: 3, octave: 0, detune: 4, pan: 0.2, level: 0.65, cutoffOffset: -0.05 },
      { enabled: true, instrument: 10, octave: -1, detune: 0, pan: 0, level: 0.92, cutoffOffset: -0.22 },
    ),
  },

  // 9. Glacier Breath Flute
  {
    name: 'Glacier Breath Flute',
    category: 'Wind',
    description: 'Airy Breath Flute, Ocean Air, and Glass Shimmer circling slowly over icy echoes.',
    params: p({
      sample: 0, sequenceRate: 0.9, sequenceDepth: 0.62, crossfade: 0.9,
      scaleQuantize: 5, stepSeqTarget: 1, vectorX: 0.42, vectorY: 0.48,
      vectorCurve: 0, vectorEnvRate: 0.16, vectorEnvDepth: 0.52, vectorEnvMode: 0,
      filterType: 0, cutoff: 5200, resonance: 0.15, filterDrive: 0.0, filterEnvAmt: 0.24,
      attack: 0.12, decay: 0.8, sustain: 0.84, release: 2.2,
      filterAttack: 0.18, filterDecay: 1.0, filterSustain: 0.58, filterRelease: 2.0,
      lfoRate: 4.8, lfoDepth: 0.06, lfoShape: 0, lfoPitchAmt: 0.12,
      lfo2Rate: 0.22, lfo2Depth: 0.34, lfo2Shape: 0,
      drive: 0.0, modType: 1, modMix: 0.35, modRate: 0.45,
      delayTime: 0.48, delayFeedback: 0.54, delayMix: 0.38,
      reverbSize: 0.88, reverbMix: 0.58, stereoWidth: 1.36, toneTilt: 0.22, volume: 0.9,
    }),
    lanes: makeLanes({
      timing: { length: 5, loopStart: 0, loopEnd: 4, steps: [2, 1.5, 2.5, 1.25, 2, 1, 1, 1] },
      sample: { length: 4, loopStart: 0, loopEnd: 3, steps: [12, 15, 9, 5, 12, 15, 9, 5] },
      pitch: { length: 5, loopStart: 0, loopEnd: 4, steps: [0, 7, 12, 6, 0, 0, 0, 0] },
      shape: { length: 3, loopStart: 0, loopEnd: 2, steps: [0.68, 0.52, 0.82, 0.5, 0.5, 0.5, 0.5, 0.5] },
      gate: { length: 3, loopStart: 0, loopEnd: 2, steps: [1, 0.92, 0.98, 0.9, 0.9, 0.9, 0.9, 0.9] },
      stepSeq: { length: 5, loopStart: 0, loopEnd: 4, steps: [-0.45, 0.35, 0.75, -0.25, 0.15, 0, 0, 0] },
    }),
    layers: makeLayers(
      { enabled: true, instrument: 12, octave: 0, detune: -3, pan: -0.35, level: 0.94, cutoffOffset: 0.1 },
      { enabled: true, instrument: 15, octave: 0, detune: 0, pan: 0.5, level: 0.66, cutoffOffset: 0.24 },
      { enabled: true, instrument: 9, octave: 1, detune: 7, pan: 0.62, level: 0.78, cutoffOffset: 0.3 },
      { enabled: true, instrument: 5, octave: 1, detune: -5, pan: -0.58, level: 0.56, cutoffOffset: 0.22 },
    ),
  },

  // 10. Poly Brass Stabs
  {
    name: 'Poly Brass Stabs',
    category: 'Brass',
    description: 'Warm Polysix 4-pole LPF over layered Brass, Saw, Organ, and Piano punchy chords.',
    params: p({
      sample: 0, sequenceRate: 3.2, sequenceDepth: 0.35, crossfade: 0.25,
      scaleQuantize: 0, stepSeqTarget: 0, vectorX: 0.45, vectorY: 0.42,
      vectorCurve: 1, vectorEnvRate: 0.4, vectorEnvDepth: 0.14, vectorEnvMode: 0,
      filterType: 10, cutoff: 1900, resonance: 0.24, filterDrive: 0.2, filterEnvAmt: 0.65,
      attack: 0.008, decay: 0.36, sustain: 0.58, release: 0.48,
      filterAttack: 0.006, filterDecay: 0.28, filterSustain: 0.32, filterRelease: 0.42,
      lfoRate: 1.9, lfoDepth: 0.06, lfoShape: 0, lfoPitchAmt: 0.04,
      lfo2Rate: 0.3, lfo2Depth: 0.12, lfo2Shape: 0,
      drive: 0.16, modType: 1, modMix: 0.4, modRate: 0.92,
      delayTime: 0.28, delayFeedback: 0.32, delayMix: 0.2,
      reverbSize: 0.62, reverbMix: 0.28, stereoWidth: 1.24, toneTilt: 0.05, volume: 0.86,
    }),
    lanes: makeLanes({
      timing: { length: 4, loopStart: 0, loopEnd: 3, steps: [1, 1, 0.5, 1.5, 1, 1, 1, 1] },
      sample: { length: 3, loopStart: 0, loopEnd: 2, steps: [3, 11, 1, 3, 11, 1, 3, 11] },
      pitch: { length: 2, loopStart: 0, loopEnd: 1, steps: [0, 0, 0, 0, 0, 0, 0, 0] },
      shape: { length: 3, loopStart: 0, loopEnd: 2, steps: [0.32, 0.44, 0.28, 0.4, 0.4, 0.4, 0.4, 0.4] },
      gate: { length: 3, loopStart: 0, loopEnd: 2, steps: [0.78, 0.88, 0.7, 0.8, 0.8, 0.8, 0.8, 0.8] },
      stepSeq: { length: 4, loopStart: 0, loopEnd: 3, steps: [0.4, 0.15, 0.6, 0.05, 0, 0, 0, 0] },
    }),
    layers: makeLayers(
      { enabled: true, instrument: 3, octave: 0, detune: -6, pan: -0.45, level: 0.96, cutoffOffset: 0.1 },
      { enabled: true, instrument: 11, octave: 0, detune: 8, pan: 0.48, level: 0.86, cutoffOffset: 0.08 },
      { enabled: true, instrument: 8, octave: 0, detune: -3, pan: 0.15, level: 0.58, cutoffOffset: -0.05 },
      { enabled: true, instrument: 1, octave: 0, detune: 2, pan: -0.18, level: 0.54, cutoffOffset: 0.16 },
    ),
  },

  // 11. Percussion Matrix
  {
    name: 'Percussion Matrix',
    category: 'Perc',
    description: 'Polyrhythmic Drum Pulse, Metal Hit, Wood Marimba, and Sub Bass beat generator.',
    params: p({
      sample: 0, sequenceRate: 6.0, sequenceDepth: 1.0, crossfade: 0.04,
      scaleQuantize: 0, stepSeqTarget: 2, vectorX: 0.35, vectorY: 0.34,
      vectorCurve: 1, vectorEnvRate: 0.45, vectorEnvDepth: 0.3, vectorEnvMode: 0,
      filterType: 0, cutoff: 6400, resonance: 0.2, filterDrive: 0.28, filterEnvAmt: 0.45,
      attack: 0.002, decay: 0.25, sustain: 0.72, release: 0.36,
      filterAttack: 0.002, filterDecay: 0.2, filterSustain: 0.4, filterRelease: 0.32,
      lfoRate: 2.0, lfoDepth: 0.05, lfoShape: 5, lfoPitchAmt: 0.0,
      lfo2Rate: 0.5, lfo2Depth: 0.18, lfo2Shape: 5,
      drive: 0.22, modType: 0, modMix: 0, modRate: 0.5,
      delayTime: 0.24, delayFeedback: 0.44, delayMix: 0.32,
      reverbSize: 0.45, reverbMix: 0.22, stereoWidth: 1.28, toneTilt: 0.1, volume: 0.74,
    }),
    lanes: makeLanes({
      timing: { length: 7, loopStart: 0, loopEnd: 6, steps: [0.5, 0.5, 0.75, 0.5, 0.5, 1, 0.5, 1] },
      sample: { length: 5, loopStart: 0, loopEnd: 4, steps: [14, 13, 6, 14, 10, 14, 13, 6] },
      pitch: { length: 6, loopStart: 0, loopEnd: 5, steps: [0, 12, 7, -12, 5, 0, 0, 0] },
      shape: { length: 4, loopStart: 0, loopEnd: 3, steps: [0.06, 0.12, 0.04, 0.2, 0.1, 0.1, 0.1, 0.1] },
      gate: { length: 5, loopStart: 0, loopEnd: 4, steps: [0.32, 0.22, 0.45, 0.65, 0.25, 0.3, 0.3, 0.3] },
      stepSeq: { length: 8, loopStart: 0, loopEnd: 7, steps: [0, -0.75, 0.85, -0.35, 0.6, -0.8, 0.35, 0.9] },
    }),
    layers: makeLayers(
      { enabled: true, instrument: 14, octave: -1, detune: 0, pan: 0, level: 0.98, cutoffOffset: -0.08 },
      { enabled: true, instrument: 13, octave: 1, detune: 12, pan: 0.52, level: 0.72, cutoffOffset: 0.32 },
      { enabled: true, instrument: 6, octave: 0, detune: -4, pan: -0.45, level: 0.76, cutoffOffset: 0.14 },
      { enabled: true, instrument: 10, octave: -1, detune: 0, pan: -0.1, level: 0.72, cutoffOffset: -0.25 },
    ),
  },

  // 12. Glass Shimmer Orbit
  {
    name: 'Glass Shimmer Orbit',
    category: 'Ambient',
    description: 'Long crossfaded harmonic glass, bell, choir, and air waves drifting through stereo space.',
    params: p({
      sample: 0, sequenceRate: 0.65, sequenceDepth: 0.78, crossfade: 1.0,
      scaleQuantize: 3, stepSeqTarget: 0, vectorX: 0.5, vectorY: 0.5,
      vectorCurve: 0, vectorEnvRate: 0.12, vectorEnvDepth: 0.68, vectorEnvMode: 0,
      filterType: 0, cutoff: 5800, resonance: 0.22, filterDrive: 0.04, filterEnvAmt: 0.32,
      attack: 0.14, decay: 1.3, sustain: 0.85, release: 3.2,
      filterAttack: 0.22, filterDecay: 1.5, filterSustain: 0.65, filterRelease: 2.8,
      lfoRate: 0.38, lfoDepth: 0.26, lfoShape: 0, lfoPitchAmt: 0.05,
      lfo2Rate: 0.14, lfo2Depth: 0.42, lfo2Shape: 6,
      drive: 0.02, modType: 2, modMix: 0.5, modRate: 0.32,
      delayTime: 0.62, delayFeedback: 0.62, delayMix: 0.48,
      reverbSize: 0.92, reverbMix: 0.64, stereoWidth: 1.45, toneTilt: 0.28, volume: 0.88,
    }),
    lanes: makeLanes({
      timing: { length: 5, loopStart: 0, loopEnd: 4, steps: [2.5, 3, 2, 3.5, 2, 1, 1, 1] },
      sample: { length: 5, loopStart: 0, loopEnd: 4, steps: [9, 5, 4, 15, 9, 9, 5, 4] },
      pitch: { length: 7, loopStart: 0, loopEnd: 6, steps: [0, 12, 7, 19, 14, 12, 5, 0] },
      shape: { length: 4, loopStart: 0, loopEnd: 3, steps: [0.58, 0.52, 0.68, 0.48, 0.6, 0.6, 0.6, 0.6] },
      gate: { length: 2, loopStart: 0, loopEnd: 1, steps: [1, 1, 1, 1, 1, 1, 1, 1] },
      stepSeq: { length: 6, loopStart: 0, loopEnd: 5, steps: [0.4, -0.3, 0.7, 0.1, -0.45, 0.55, 0, 0] },
    }),
    layers: makeLayers(
      { enabled: true, instrument: 9, octave: 1, detune: -6, pan: -0.62, level: 0.94, cutoffOffset: 0.28 },
      { enabled: true, instrument: 5, octave: 1, detune: 8, pan: 0.62, level: 0.84, cutoffOffset: 0.34 },
      { enabled: true, instrument: 4, octave: 0, detune: -3, pan: 0.22, level: 0.7, cutoffOffset: -0.05 },
      { enabled: true, instrument: 15, octave: 0, detune: 5, pan: -0.35, level: 0.58, cutoffOffset: 0.2 },
    ),
  },

  // 13. Sub Rhythm Bass
  {
    name: 'Sub Rhythm Bass',
    category: 'Bass',
    description: 'Fat driven Sub Bass and Analog Saw chopped by a tight Gate Lane and resonant MS-20 filter.',
    params: p({
      sample: 0, sequenceRate: 4.2, sequenceDepth: 0.9, crossfade: 0.05,
      scaleQuantize: 2, stepSeqTarget: 0, vectorX: 0.28, vectorY: 0.25,
      vectorCurve: 1, vectorEnvRate: 0.2, vectorEnvDepth: 0.1, vectorEnvMode: 0,
      filterType: 8, cutoff: 780, resonance: 0.44, filterDrive: 0.42, filterEnvAmt: 0.72,
      attack: 0.003, decay: 0.22, sustain: 0.78, release: 0.26,
      filterAttack: 0.002, filterDecay: 0.18, filterSustain: 0.22, filterRelease: 0.2,
      lfoRate: 1.2, lfoDepth: 0.06, lfoShape: 0, lfoPitchAmt: 0.0,
      lfo2Rate: 0.35, lfo2Depth: 0.08, lfo2Shape: 0,
      drive: 0.32, modType: 0, modMix: 0, modRate: 0.4,
      delayTime: 0.19, delayFeedback: 0.24, delayMix: 0.12,
      reverbSize: 0.34, reverbMix: 0.1, stereoWidth: 0.85, toneTilt: -0.18, volume: 0.76,
    }),
    lanes: makeLanes({
      timing: { length: 4, loopStart: 0, loopEnd: 3, steps: [0.5, 0.5, 0.5, 0.5, 1, 1, 1, 1] },
      sample: { length: 4, loopStart: 0, loopEnd: 3, steps: [10, 11, 10, 14, 10, 11, 10, 14] },
      pitch: { length: 8, loopStart: 0, loopEnd: 7, steps: [0, 0, 12, 0, 3, 0, -2, 0] },
      shape: { length: 4, loopStart: 0, loopEnd: 3, steps: [0.22, 0.12, 0.34, 0.16, 0.2, 0.2, 0.2, 0.2] },
      gate: { length: 6, loopStart: 0, loopEnd: 5, steps: [0.7, 0.42, 0.9, 0.35, 0.6, 0.48, 0.5, 0.5] },
      stepSeq: { length: 5, loopStart: 0, loopEnd: 4, steps: [0.85, -0.3, 0.45, 0.95, -0.5, 0, 0, 0] },
    }),
    layers: makeLayers(
      { enabled: true, instrument: 10, octave: -1, detune: 0, pan: 0, level: 0.98, cutoffOffset: -0.15 },
      { enabled: true, instrument: 11, octave: -1, detune: -7, pan: -0.22, level: 0.78, cutoffOffset: 0.15 },
      { enabled: true, instrument: 11, octave: 0, detune: 8, pan: 0.22, level: 0.52, cutoffOffset: 0.08 },
      { enabled: true, instrument: 14, octave: -1, detune: 0, pan: 0, level: 0.45, cutoffOffset: -0.2 },
    ),
  },

  // 14. Swell String Orchestra
  {
    name: 'Swell String Orchestra',
    category: 'Strings',
    description: 'Four detuned orchestral layers — Strings, Flute, Choir, and Brass — in a warm lush hall.',
    params: p({
      sample: 0, sequenceRate: 0.78, sequenceDepth: 0.36, crossfade: 0.96,
      scaleQuantize: 0, stepSeqTarget: 0, vectorX: 0.46, vectorY: 0.48,
      vectorCurve: 0, vectorEnvRate: 0.11, vectorEnvDepth: 0.36, vectorEnvMode: 0,
      filterType: 10, cutoff: 4600, resonance: 0.1, filterDrive: 0.04, filterEnvAmt: 0.22,
      attack: 0.26, decay: 0.95, sustain: 0.9, release: 2.2,
      filterAttack: 0.32, filterDecay: 1.2, filterSustain: 0.68, filterRelease: 2.0,
      lfoRate: 5.2, lfoDepth: 0.06, lfoShape: 0, lfoPitchAmt: 0.08,
      lfo2Rate: 0.18, lfo2Depth: 0.22, lfo2Shape: 0,
      drive: 0.02, modType: 2, modMix: 0.52, modRate: 0.52,
      delayTime: 0.44, delayFeedback: 0.24, delayMix: 0.16,
      reverbSize: 0.86, reverbMix: 0.54, stereoWidth: 1.32, toneTilt: 0.04, volume: 0.78,
    }),
    lanes: makeLanes({
      timing: { length: 4, loopStart: 0, loopEnd: 3, steps: [2, 2.5, 2, 3, 1, 1, 1, 1] },
      sample: { length: 4, loopStart: 0, loopEnd: 3, steps: [0, 0, 4, 12, 0, 0, 4, 12] },
      pitch: { length: 2, loopStart: 0, loopEnd: 1, steps: [0, 0, 0, 0, 0, 0, 0, 0] },
      shape: { length: 3, loopStart: 0, loopEnd: 2, steps: [0.64, 0.54, 0.7, 0.55, 0.55, 0.55, 0.55, 0.55] },
      gate: { length: 2, loopStart: 0, loopEnd: 1, steps: [1, 1, 1, 1, 1, 1, 1, 1] },
      stepSeq: { length: 4, loopStart: 0, loopEnd: 3, steps: [0.05, 0.3, 0.12, -0.1, 0, 0, 0, 0] },
    }),
    layers: makeLayers(
      { enabled: true, instrument: 0, octave: 0, detune: -9, pan: -0.58, level: 0.96, cutoffOffset: 0.08 },
      { enabled: true, instrument: 12, octave: 1, detune: 5, pan: 0.36, level: 0.68, cutoffOffset: 0.16 },
      { enabled: true, instrument: 4, octave: 0, detune: 7, pan: 0.6, level: 0.76, cutoffOffset: -0.06 },
      { enabled: true, instrument: 3, octave: -1, detune: -4, pan: -0.22, level: 0.7, cutoffOffset: -0.18 },
    ),
  },
];
