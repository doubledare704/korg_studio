import { DIGITAL_FILTER_NAMES } from '../../../dsp/digital/multimode-filter.ts';
import { LFO_SHAPE_NAMES } from '../../../dsp/digital/lfo.ts';
import { MOD_FX_NAMES } from '../../../dsp/digital/stereo-fx.ts';
import {
  INSTRUMENT_CATALOG,
  SCALE_NAMES,
  STEP_SEQ_TARGET_NAMES,
  VECTOR_CURVE_NAMES,
  VECTOR_ENV_MODE_NAMES,
  type ParamId,
} from './params.ts';

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

export function midiToNoteName(midi: number): string {
  const m = Math.max(0, Math.min(127, Math.round(midi)));
  const octave = Math.floor(m / 12) - 1;
  return `${NOTE_NAMES[m % 12] ?? 'C'}${octave}`;
}

/**
 * Semitone pitch classes for Fit-to-Scale quantization matching SCALE_NAMES:
 * 0 Off, 1 Major, 2 Minor, 3 Pentatonic, 4 Dorian, 5 Lydian, 6 Whole Tone
 */
const SCALE_INTERVALS: readonly (readonly number[])[] = [
  [],
  [0, 2, 4, 5, 7, 9, 11],
  [0, 2, 3, 5, 7, 8, 10],
  [0, 2, 4, 7, 9],
  [0, 2, 3, 5, 7, 9, 10],
  [0, 2, 4, 6, 7, 9, 11],
  [0, 2, 4, 6, 8, 10],
];

export function quantizeSemitoneToScale(rawSemitone: number, scaleIndex: number): number {
  const idx = Math.max(0, Math.min(SCALE_INTERVALS.length - 1, Math.round(scaleIndex)));
  const intervals = SCALE_INTERVALS[idx];
  if (!intervals || intervals.length === 0) return rawSemitone;
  const rounded = Math.round(rawSemitone);
  const oct = Math.floor(rounded / 12);
  const pc = ((rounded % 12) + 12) % 12;
  let best = intervals[0]!;
  let bestDist = 99;
  for (let i = 0; i < intervals.length; i++) {
    const candidate = intervals[i]!;
    const dist = Math.abs(candidate - pc);
    if (dist < bestDist) {
      bestDist = dist;
      best = candidate;
    }
  }
  // Check wrap-around to next octave's root (12)
  if (Math.abs(12 - pc) < bestDist) {
    return oct * 12 + 12;
  }
  return oct * 12 + best;
}

/**
 * Shared Vector A/B/C/D corner weight calculation used identically by DSP and UI.
 * Corners: A (top-left: x=0,y=0), B (top-right: x=1,y=0),
 *          C (bottom-right: x=1,y=1), D (bottom-left: x=0,y=1).
 * curve: 0 = Smooth (equal-power sqrt taper), 1 = Loud (constant peak headroom).
 */
export function computeVectorWeights(
  x: number,
  y: number,
  curve: number,
  out?: Float32Array,
): [number, number, number, number] {
  const cx = Number.isFinite(x) ? (x < 0 ? 0 : x > 1 ? 1 : x) : 0.5;
  const cy = Number.isFinite(y) ? (y < 0 ? 0 : y > 1 ? 1 : y) : 0.5;
  const wA = (1 - cx) * (1 - cy);
  const wB = cx * (1 - cy);
  const wC = cx * cy;
  const wD = (1 - cx) * cy;

  let gA: number;
  let gB: number;
  let gC: number;
  let gD: number;

  if (Math.round(curve) === 1) {
    // Loud curve: boosted mid/center presence for punchy layered headroom
    const maxW = Math.max(0.001, wA, wB, wC, wD);
    gA = Math.min(1, 0.5 * Math.sqrt(wA) + 0.44 * (wA / maxW));
    gB = Math.min(1, 0.5 * Math.sqrt(wB) + 0.44 * (wB / maxW));
    gC = Math.min(1, 0.5 * Math.sqrt(wC) + 0.44 * (wC / maxW));
    gD = Math.min(1, 0.5 * Math.sqrt(wD) + 0.44 * (wD / maxW));
  } else {
    // Smooth curve: classic equal-power Wavestation crossfade (RMS === 1.0)
    gA = Math.sqrt(wA);
    gB = Math.sqrt(wB);
    gC = Math.sqrt(wC);
    gD = Math.sqrt(wD);
  }

  if (out && out.length >= 4) {
    out[0] = gA;
    out[1] = gB;
    out[2] = gC;
    out[3] = gD;
  }
  return [gA, gB, gC, gD];
}

function fmtTime(sec: number): string {
  if (sec < 1) return `${Math.round(sec * 1000)} ms`;
  return `${sec.toFixed(2)} s`;
}

function fmtHz(hz: number): string {
  if (hz >= 1000) return `${(hz / 1000).toFixed(hz >= 10000 ? 1 : 2)} kHz`;
  return `${Math.round(hz)} Hz`;
}

export function formatParamValue(id: ParamId, value: number): string {
  if (!Number.isFinite(value)) return '—';
  switch (id) {
    case 'sample':
      return value === 0 ? 'Lane' : `+${Math.round(value)}`;
    case 'sequenceRate':
      return `${value.toFixed(2)} Hz`;
    case 'cutoff':
      return fmtHz(value);
    case 'lfoRate':
    case 'lfo2Rate':
    case 'modRate':
    case 'vectorEnvRate':
      return `${value.toFixed(2)} Hz`;
    case 'attack':
    case 'decay':
    case 'release':
    case 'filterAttack':
    case 'filterDecay':
    case 'filterRelease':
    case 'delayTime':
      return fmtTime(value);
    case 'filterType':
      return DIGITAL_FILTER_NAMES[Math.max(0, Math.min(DIGITAL_FILTER_NAMES.length - 1, Math.round(value)))] ?? 'LPF 24';
    case 'lfoShape':
    case 'lfo2Shape':
      return LFO_SHAPE_NAMES[Math.max(0, Math.min(LFO_SHAPE_NAMES.length - 1, Math.round(value)))] ?? 'Sine';
    case 'modType':
      return MOD_FX_NAMES[Math.max(0, Math.min(MOD_FX_NAMES.length - 1, Math.round(value)))] ?? 'Off';
    case 'scaleQuantize':
      return SCALE_NAMES[Math.max(0, Math.min(SCALE_NAMES.length - 1, Math.round(value)))] ?? 'Off';
    case 'vectorCurve':
      return VECTOR_CURVE_NAMES[Math.round(value) === 1 ? 1 : 0];
    case 'vectorEnvMode':
      return VECTOR_ENV_MODE_NAMES[Math.round(value) === 1 ? 1 : 0];
    case 'stepSeqTarget':
      return STEP_SEQ_TARGET_NAMES[Math.max(0, Math.min(2, Math.round(value)))] ?? 'Cutoff';
    case 'masterResetSteps':
      return Math.round(value) <= 0 ? 'Off' : `${Math.round(value)} st`;
    case 'stepProbability':
      return `${Math.round(value)}%`;
    case 'filterEnvAmt':
    case 'toneTilt': {
      const pct = Math.round(value * 100);
      return pct > 0 ? `+${pct}%` : `${pct}%`;
    }
    case 'vectorX':
    case 'vectorY':
      return `${Math.round((value - 0.5) * 200)}%`;
    case 'stereoWidth':
      return `${Math.round(value * 100)}%`;
    case 'sequenceDepth':
    case 'crossfade':
    case 'vectorEnvDepth':
    case 'resonance':
    case 'filterDrive':
    case 'keyTrack':
    case 'sustain':
    case 'filterSustain':
    case 'lfoDepth':
    case 'lfoPitchAmt':
    case 'lfo2Depth':
    case 'drive':
    case 'modMix':
    case 'delayFeedback':
    case 'delayMix':
    case 'reverbSize':
    case 'reverbMix':
    case 'volume':
      return `${Math.round(value * 100)}%`;
    default:
      return Number(value.toFixed(2)).toString();
  }
}

export function formatInstrumentShort(index: number): string {
  const idx = Math.max(0, Math.min(INSTRUMENT_CATALOG.length - 1, Math.round(index)));
  return INSTRUMENT_CATALOG[idx]?.short ?? 'STR';
}

export function formatInstrumentName(index: number): string {
  const idx = Math.max(0, Math.min(INSTRUMENT_CATALOG.length - 1, Math.round(index)));
  return INSTRUMENT_CATALOG[idx]?.name ?? 'Warm Strings';
}
