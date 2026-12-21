import { createDefaultParams, type ParamState } from '../shared/params.ts';
import { createDefaultMotionLanes, type MotionLanes } from '../shared/messages.ts';

export interface KaossSeed {
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
}

export interface Preset {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly description: string;
  readonly params: ParamState;
  readonly motionLanes?: MotionLanes;
  readonly kaossInit?: KaossSeed;
}

function makeParams(overrides: Partial<ParamState>): ParamState {
  return { ...createDefaultParams(), ...overrides };
}

function makeLanes(overrides: Partial<MotionLanes>): MotionLanes {
  const base = createDefaultMotionLanes();
  return {
    pitch: overrides.pitch ? [...overrides.pitch] : base.pitch,
    shape: overrides.shape ? [...overrides.shape] : base.shape,
    mod: overrides.mod ? [...overrides.mod] : base.mod,
  };
}

/**
 * 14 original factory presets demonstrating dual wavetable A/B blending,
 * all 13 morph types, 11 filter models, Kaoss physics, Motion Sequencing 2.0,
 * and stereo FX. Original mathematical patches — NOT Korg proprietary ROM presets.
 */
export const PRESETS: readonly Preset[] = [
  {
    id: 'init-analog-sweep',
    name: 'Init Analog Sweep',
    category: 'Init',
    description: 'Classic dual-oscillator analog-sweep wavetable with gentle chorus and slow Kaoss orbit.',
    params: makeParams({
      osc1Bank: 0, osc1BankB: 0, position: 0.56, blend: 0.2, morphType: 0, morphAmount: 0,
      osc2Bank: 0, osc2Pos: 0.65, detune: 8, oscMix: 0.45, subLevel: 0.18,
      filterType: 1, cutoff: 4200, resonance: 0.16, filterDrive: 0.08, filterEnvAmt: 0.38,
      attack: 0.012, decay: 0.38, sustain: 0.78, release: 0.45,
      filterAttack: 0.01, filterDecay: 0.5, filterSustain: 0.35, filterRelease: 0.42,
      motionRate: 1.2, motionDepth: 0.18, motionSmooth: 0.6,
      kaossEnabled: 1, kaossFriction: 0.12, kaossGravity: 0.04, kaossBounce: 0.9, kaossDepth: 0.25,
      fxModType: 1, fxModMix: 0.24, fxDelayMix: 0.14, fxRevMix: 0.2,
    }),
    motionLanes: makeLanes({
      shape: [0, 0.12, 0.25, 0.38, 0.42, 0.35, 0.2, 0.05, -0.08, -0.15, -0.1, 0, 0.15, 0.3, 0.22, 0.1],
      mod: [0.1, 0.15, 0.22, 0.18, 0.25, 0.15, 0.1, 0.05, 0.12, 0.2, 0.28, 0.22, 0.15, 0.1, 0.08, 0.05],
    }),
    kaossInit: { x: 0.52, y: 0.48, vx: 0.26, vy: 0.19 },
  },
  {
    id: 'red-glass-morph',
    name: 'Red Glass Morph',
    category: 'Pad',
    description: 'Shimmer Glass blended with FM Crystal, Mirror-morphed into a wide stereo atmospheric pad.',
    params: makeParams({
      osc1Bank: 10, osc1BankB: 3, position: 0.44, blend: 0.48, morphType: 5, morphAmount: 0.52,
      osc2Bank: 3, osc2Pos: 0.62, osc2Octave: 1, detune: 11, oscMix: 0.38, subLevel: 0.08,
      unisonVoices: 3, unisonDetune: 18,
      filterType: 0, cutoff: 3400, resonance: 0.22, filterEnvAmt: 0.45, filterKeyTrack: 0.5,
      attack: 0.65, decay: 1.2, sustain: 0.85, release: 2.2,
      filterAttack: 0.9, filterDecay: 1.5, filterSustain: 0.55, filterRelease: 2.0,
      lfo2Shape: 0, lfo2Rate: 0.28, lfo2Depth: 0.42, lfo2Target: 1,
      motionRate: 0.65, motionDepth: 0.38, motionSmooth: 0.9,
      kaossEnabled: 1, kaossFriction: 0.08, kaossGravity: 0.1, kaossTilt: 42, kaossBounce: 0.92,
      kaossXDest: 1, kaossYDest: 3, kaossDepth: 0.55,
      fxModType: 2, fxModMix: 0.42, fxDelayTime: 0.42, fxDelayFb: 0.48, fxDelayMix: 0.32,
      fxRevSize: 0.86, fxRevMix: 0.48, stereoWidth: 1.35,
    }),
    kaossInit: { x: 0.32, y: 0.62, vx: 0.42, vy: -0.28 },
  },
  {
    id: 'vocal-formant-pad',
    name: 'Vocal Formant Pad',
    category: 'Vocal',
    description: 'Swelling formant choir morphed across vowels with Warm Strings and 3-phase Ensemble.',
    params: makeParams({
      osc1Bank: 2, osc1BankB: 6, position: 0.3, blend: 0.35, morphType: 3, morphAmount: 0.36,
      osc2Bank: 2, osc2Pos: 0.72, detune: -9, oscMix: 0.5, subLevel: 0.1,
      unisonVoices: 2, unisonDetune: 14,
      filterType: 5, cutoff: 1450, resonance: 0.34, filterEnvAmt: 0.32, filterKeyTrack: 0.65,
      attack: 0.85, decay: 0.9, sustain: 0.9, release: 1.9,
      filterAttack: 0.75, filterDecay: 1.2, filterSustain: 0.68, filterRelease: 1.8,
      lfoShape: 0, lfoRate: 4.8, lfoDepth: 0.06, lfoTarget: 1,
      lfo2Shape: 6, lfo2Rate: 0.4, lfo2Depth: 0.55, lfo2Target: 0,
      motionRate: 0.8, motionDepth: 0.45, motionSmooth: 0.95,
      fxModType: 2, fxModMix: 0.5, fxDelayMix: 0.25, fxRevSize: 0.82, fxRevMix: 0.44, stereoWidth: 1.3,
    }),
    motionLanes: makeLanes({
      shape: [-0.6, -0.45, -0.2, 0.1, 0.35, 0.6, 0.75, 0.6, 0.35, 0.1, -0.15, -0.4, -0.65, -0.5, -0.25, 0.05],
      mod: [0.0, 0.1, 0.25, 0.4, 0.3, 0.15, -0.1, -0.2, -0.05, 0.15, 0.35, 0.25, 0.1, -0.05, -0.15, 0.0],
    }),
  },
  {
    id: 'sync-screamer-lead',
    name: 'Sync Screamer Lead',
    category: 'Lead',
    description: 'Cutting hard-sync wavetable lead with subtle glide, warm drive, and ping-pong delay.',
    params: makeParams({
      osc1Bank: 0, osc1BankB: 7, position: 0.62, blend: 0.4, morphType: 1, morphAmount: 0.58,
      osc2Bank: 7, osc2Pos: 0.82, detune: 6, oscMix: 0.32, subLevel: 0.25, subShape: 1,
      unisonVoices: 2, unisonDetune: 11, portamento: 0.16,
      filterType: 1, cutoff: 2600, resonance: 0.36, filterDrive: 0.42, filterEnvAmt: 0.56, filterKeyTrack: 0.6,
      attack: 0.008, decay: 0.26, sustain: 0.82, release: 0.28,
      filterAttack: 0.005, filterDecay: 0.28, filterSustain: 0.42, filterRelease: 0.25,
      pitchEnvAmt: 1.5, pitchEnvDecay: 0.04,
      lfoShape: 0, lfoRate: 5.8, lfoDepth: 0.05, lfoTarget: 1,
      motionRate: 3.0, motionDepth: 0.2, motionSmooth: 0.5,
      kaossXDest: 2, kaossYDest: 4, kaossDepth: 0.5, kaossFriction: 0.3,
      fxDrive: 0.34, fxModType: 1, fxModMix: 0.18, fxDelayTime: 0.28, fxDelayFb: 0.4, fxDelayMix: 0.28,
      fxRevSize: 0.55, fxRevMix: 0.2,
    }),
    kaossInit: { x: 0.55, y: 0.42, vx: 0.55, vy: 0.25 },
  },
  {
    id: 'ms20-sub-growl',
    name: 'MS-20 Sub Growl',
    category: 'Bass',
    description: 'Aggressive Sub Growl table pushed through the 2x oversampled MS-20 Korg-35 LPF.',
    params: makeParams({
      osc1Bank: 9, osc1BankB: 5, position: 0.48, blend: 0.42, morphType: 6, morphAmount: 0.48,
      osc2Bank: 9, osc2Pos: 0.3, osc2Octave: -1, detune: 12, oscMix: 0.46, subLevel: 0.58, subShape: 1, subOctave: 0,
      filterType: 8, cutoff: 640, resonance: 0.56, filterDrive: 0.55, filterEnvAmt: 0.72, filterKeyTrack: 0.35,
      attack: 0.004, decay: 0.32, sustain: 0.72, release: 0.16,
      filterAttack: 0.004, filterDecay: 0.26, filterSustain: 0.22, filterRelease: 0.18,
      pitchEnvAmt: 4, pitchEnvDecay: 0.035,
      motionRate: 4.0, motionDepth: 0.42, motionSmooth: 0.35,
      kaossEnabled: 1, kaossFriction: 0.16, kaossGravity: 0.25, kaossBounce: 0.88, kaossDepth: 0.48,
      kaossXDest: 1, kaossYDest: 0,
      fxDrive: 0.42, fxModType: 0, fxModMix: 0, fxDelayMix: 0.06, fxRevMix: 0.08, stereoWidth: 0.9,
      volume: 0.68,
    }),
    motionLanes: makeLanes({
      shape: [-0.5, 0.2, 0.75, -0.3, 0.45, 0.9, -0.6, 0.1, 0.6, -0.2, 0.85, 0.3, -0.4, 0.5, 0.7, -0.1],
      mod: [0.6, 0.1, -0.3, 0.8, 0.2, -0.2, 0.5, 0.0, 0.7, 0.2, -0.4, 0.6, 0.3, -0.1, 0.85, 0.1],
    }),
    kaossInit: { x: 0.45, y: 0.58, vx: 0.85, vy: -0.45 },
  },
  {
    id: 'mirror-choir-drift',
    name: 'Mirror Choir Drift',
    category: 'Pad',
    description: 'Flipped-polarity vocal spectra fused with Shimmer Glass and slow phaser movement.',
    params: makeParams({
      osc1Bank: 2, osc1BankB: 10, position: 0.55, blend: 0.52, morphType: 4, morphAmount: 0.65,
      osc2Bank: 6, osc2Pos: 0.42, detune: -13, oscMix: 0.4, subLevel: 0.05,
      unisonVoices: 3, unisonDetune: 22,
      filterType: 0, cutoff: 2900, resonance: 0.18, filterEnvAmt: 0.28,
      attack: 1.1, decay: 1.4, sustain: 0.82, release: 2.6,
      filterAttack: 1.3, filterDecay: 1.6, filterSustain: 0.48, filterRelease: 2.2,
      lfo2Shape: 0, lfo2Rate: 0.35, lfo2Depth: 0.65, lfo2Target: 2,
      motionRate: 0.45, motionDepth: 0.5, motionSmooth: 1.0,
      fxModType: 3, fxModMix: 0.36, fxModRate: 0.28, fxDelayTime: 0.55, fxDelayFb: 0.5, fxDelayMix: 0.34,
      fxRevSize: 0.9, fxRevMix: 0.52, stereoWidth: 1.4,
    }),
  },
  {
    id: 'fm-crystal-keys',
    name: 'FM Crystal Keys',
    category: 'Keys',
    description: 'Osc 1 cross-FM modulating Osc 2 for glassy velocity-sensitive electric tine keys.',
    params: makeParams({
      osc1Bank: 3, osc1BankB: 4, position: 0.28, blend: 0.3, morphType: 11, morphAmount: 0.46,
      osc2Bank: 0, osc2Pos: 0.05, osc2Octave: 1, detune: 3.5, oscMix: 0.64, subLevel: 0.14,
      filterType: 0, cutoff: 6800, resonance: 0.1, filterEnvAmt: 0.35, filterKeyTrack: 0.55,
      attack: 0.004, decay: 1.1, sustain: 0.18, release: 0.85,
      filterAttack: 0.003, filterDecay: 0.55, filterSustain: 0.28, filterRelease: 0.7,
      velocitySens: 0.85,
      motionRate: 1.4, motionDepth: 0.16, motionSmooth: 0.7,
      fxModType: 1, fxModMix: 0.32, fxModRate: 0.68, fxDelayTime: 0.32, fxDelayFb: 0.34, fxDelayMix: 0.2,
      fxRevSize: 0.72, fxRevMix: 0.32,
    }),
  },
  {
    id: 'kaoss-bounce-arp',
    name: 'Kaoss Bounce Arp',
    category: 'Motion',
    description: 'Lively bouncing physics ball + stepped 16-step pitch/mod sequence built for arpeggios.',
    params: makeParams({
      osc1Bank: 11, osc1BankB: 3, position: 0.4, blend: 0.38, morphType: 2, morphAmount: 0.62,
      osc2Bank: 5, osc2Pos: 0.32, osc2Octave: -1, detune: 9, oscMix: 0.4, subLevel: 0.22,
      filterType: 1, cutoff: 1100, resonance: 0.46, filterDrive: 0.2, filterEnvAmt: 0.64,
      attack: 0.004, decay: 0.18, sustain: 0.25, release: 0.22,
      filterAttack: 0.003, filterDecay: 0.16, filterSustain: 0.15, filterRelease: 0.2,
      motionRate: 6.5, motionSteps: 16, motionDepth: 0.72, motionSmooth: 0.12,
      kaossEnabled: 1, kaossFriction: 0.04, kaossGravity: 0.42, kaossTilt: 28, kaossBounce: 0.96,
      kaossXDest: 0, kaossYDest: 2, kaossDepth: 0.72,
      fxModType: 1, fxModMix: 0.2, fxDelayTime: 0.22, fxDelayFb: 0.48, fxDelayMix: 0.32,
      fxRevSize: 0.58, fxRevMix: 0.22,
    }),
    motionLanes: makeLanes({
      pitch: [0, 0, 7, 12, 0, 3, 7, 10, 0, 12, 7, 5, 3, 0, -5, 7],
      shape: [-0.4, 0.2, 0.6, 0.9, -0.2, 0.4, 0.8, 0.1, -0.6, 0.3, 0.7, 0.2, -0.1, 0.5, 0.8, -0.3],
      mod: [0.8, 0.1, 0.4, 0.9, -0.2, 0.6, 0.2, 0.75, 0.5, 0.0, 0.85, 0.3, -0.1, 0.7, 0.4, 0.2],
    }),
    kaossInit: { x: 0.2, y: 0.82, vx: 1.45, vy: -0.95 },
  },
  {
    id: 'dw-heritage-strings',
    name: 'DW Heritage Strings',
    category: 'Strings',
    description: 'Homage to classic Korg DW-8000 additive harmonics layered over warm string chorus.',
    params: makeParams({
      osc1Bank: 1, osc1BankB: 6, position: 0.45, blend: 0.55, morphType: 0, morphAmount: 0,
      osc2Bank: 6, osc2Pos: 0.6, detune: 12, oscMix: 0.5, subLevel: 0.08,
      unisonVoices: 3, unisonDetune: 15,
      filterType: 10, cutoff: 3800, resonance: 0.14, filterEnvAmt: 0.24, filterKeyTrack: 0.45,
      attack: 0.48, decay: 0.8, sustain: 0.88, release: 1.65,
      filterAttack: 0.55, filterDecay: 0.9, filterSustain: 0.65, filterRelease: 1.4,
      lfoShape: 0, lfoRate: 5.2, lfoDepth: 0.04, lfoTarget: 1,
      fxModType: 2, fxModMix: 0.48, fxModRate: 0.62, fxDelayMix: 0.14, fxRevSize: 0.76, fxRevMix: 0.38,
      stereoWidth: 1.28,
    }),
  },
  {
    id: 'brass-horizon',
    name: 'Brass Horizon',
    category: 'Brass',
    description: 'Warm swelling brass section powered by Brass Horn wavetable and Polysix ladder filter.',
    params: makeParams({
      osc1Bank: 7, osc1BankB: 0, position: 0.72, blend: 0.28, morphType: 8, morphAmount: 0.24,
      osc2Bank: 7, osc2Pos: 0.52, detune: 9.5, oscMix: 0.48, subLevel: 0.15,
      unisonVoices: 2, unisonDetune: 12,
      filterType: 10, cutoff: 820, resonance: 0.22, filterDrive: 0.24, filterEnvAmt: 0.68, filterKeyTrack: 0.5,
      attack: 0.085, decay: 0.42, sustain: 0.82, release: 0.38,
      filterAttack: 0.11, filterDecay: 0.55, filterSustain: 0.42, filterRelease: 0.36,
      pitchEnvAmt: -0.5, pitchEnvDecay: 0.04,
      fxModType: 1, fxModMix: 0.26, fxDelayMix: 0.12, fxRevSize: 0.68, fxRevMix: 0.26,
    }),
  },
  {
    id: 'acid-window-pwm',
    name: 'Acid Window PWM',
    category: 'Bass',
    description: 'Windowed Narrow PWM morph driving a squelchy resonant MS-20 filter sequence.',
    params: makeParams({
      osc1Bank: 5, osc1BankB: 0, position: 0.55, blend: 0.2, morphType: 9, morphAmount: 0.58,
      osc2Bank: 5, osc2Pos: 0.22, osc2Octave: -1, detune: -4, oscMix: 0.28, subLevel: 0.36, subShape: 1,
      portamento: 0.09,
      filterType: 8, cutoff: 480, resonance: 0.72, filterDrive: 0.48, filterEnvAmt: 0.82, filterKeyTrack: 0.42,
      attack: 0.003, decay: 0.24, sustain: 0.28, release: 0.16,
      filterAttack: 0.003, filterDecay: 0.22, filterSustain: 0.08, filterRelease: 0.15,
      motionRate: 7.5, motionSteps: 8, motionDepth: 0.52, motionSmooth: 0.18,
      fxDrive: 0.38, fxModType: 0, fxModMix: 0, fxDelayTime: 0.26, fxDelayFb: 0.42, fxDelayMix: 0.22,
      fxRevMix: 0.1,
    }),
    motionLanes: makeLanes({
      pitch: [0, 0, 12, 0, 3, 0, 7, -5, 0, 0, 12, 0, 3, 0, 7, -5],
      shape: [0.2, -0.3, 0.7, 0.1, 0.85, -0.2, 0.4, 0.6, 0.2, -0.3, 0.7, 0.1, 0.85, -0.2, 0.4, 0.6],
      mod: [0.7, 0.1, 0.9, -0.2, 0.4, 0.0, 0.85, 0.2, 0.7, 0.1, 0.9, -0.2, 0.4, 0.0, 0.85, 0.2],
    }),
  },
  {
    id: 'shimmer-cathedral',
    name: 'Shimmer Cathedral',
    category: 'Pad',
    description: 'Organ drawbars and Shimmer Glass with Windowed Narrow Stretch into a cavernous hall.',
    params: makeParams({
      osc1Bank: 8, osc1BankB: 10, position: 0.65, blend: 0.58, morphType: 10, morphAmount: 0.42,
      osc2Bank: 10, osc2Pos: 0.85, osc2Octave: 1, detune: 8, oscMix: 0.42, subLevel: 0.16,
      unisonVoices: 3, unisonDetune: 16,
      filterType: 2, cutoff: 180, resonance: 0.12, filterEnvAmt: 0.1,
      attack: 0.72, decay: 1.5, sustain: 0.92, release: 2.8,
      filterAttack: 0.8, filterDecay: 1.2, filterSustain: 0.6, filterRelease: 2.4,
      lfo2Shape: 0, lfo2Rate: 0.22, lfo2Depth: 0.45, lfo2Target: 0,
      fxModType: 2, fxModMix: 0.46, fxDelayTime: 0.62, fxDelayFb: 0.52, fxDelayMix: 0.36,
      fxRevSize: 0.94, fxRevMix: 0.62, stereoWidth: 1.42,
    }),
  },
  {
    id: 'metallic-bell-seq',
    name: 'Metallic Bell Seq',
    category: 'Perc',
    description: 'AM/Ring-morphed inharmonic bells animated by a 16-step Overtone motion sequence.',
    params: makeParams({
      osc1Bank: 4, osc1BankB: 11, position: 0.5, blend: 0.45, morphType: 12, morphAmount: 0.62,
      osc2Bank: 4, osc2Pos: 0.35, osc2Semi: 7, detune: -6, oscMix: 0.54, subLevel: 0,
      filterType: 6, cutoff: 2200, resonance: 0.4, filterEnvAmt: 0.45,
      attack: 0.002, decay: 0.48, sustain: 0.12, release: 0.9,
      filterAttack: 0.002, filterDecay: 0.35, filterSustain: 0.25, filterRelease: 0.6,
      motionRate: 5.5, motionSteps: 12, motionDepth: 0.55, motionSmooth: 0.22,
      kaossEnabled: 1, kaossFriction: 0.14, kaossGravity: 0.18, kaossBounce: 0.9, kaossDepth: 0.42,
      kaossXDest: 2, kaossYDest: 3,
      fxModType: 3, fxModMix: 0.24, fxDelayTime: 0.3, fxDelayFb: 0.52, fxDelayMix: 0.34,
      fxRevSize: 0.78, fxRevMix: 0.38,
    }),
    motionLanes: makeLanes({
      pitch: [0, 7, 12, 0, 5, 12, 3, 7, 0, 10, 7, 3, 0, 0, 0, 0],
      shape: [0.8, -0.4, 0.2, 0.9, -0.6, 0.4, 0.1, 0.7, -0.3, 0.6, -0.5, 0.3, 0, 0, 0, 0],
      mod: [0.9, 0.2, 0.6, -0.2, 0.8, 0.1, 0.5, 0.7, 0.0, 0.85, 0.3, 0.6, 0, 0, 0, 0],
    }),
    kaossInit: { x: 0.64, y: 0.5, vx: -0.75, vy: 0.65 },
  },
  {
    id: 'polysix-velvet-bass',
    name: 'Polysix Velvet Bass',
    category: 'Bass',
    description: 'Deep warm analog-style wave through the saturated 4-pole Polysix ladder filter.',
    params: makeParams({
      osc1Bank: 0, osc1BankB: 1, position: 0.48, blend: 0.25, morphType: 7, morphAmount: 0.22,
      osc2Bank: 0, osc2Pos: 0.58, osc2Octave: -1, detune: 5, oscMix: 0.4, subLevel: 0.48, subShape: 0,
      unisonVoices: 2, unisonDetune: 9,
      filterType: 10, cutoff: 420, resonance: 0.32, filterDrive: 0.28, filterEnvAmt: 0.58, filterKeyTrack: 0.32,
      attack: 0.006, decay: 0.42, sustain: 0.62, release: 0.24,
      filterAttack: 0.005, filterDecay: 0.36, filterSustain: 0.16, filterRelease: 0.22,
      motionRate: 0.9, motionDepth: 0.1, motionSmooth: 0.8,
      kaossEnabled: 0,
      fxDrive: 0.16, fxModType: 1, fxModMix: 0.14, fxDelayMix: 0.05, fxRevMix: 0.1, stereoWidth: 0.95,
    }),
  },
];
