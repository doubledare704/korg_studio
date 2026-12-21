import { DIGITAL_FILTER_NAMES } from '../../../dsp/digital/multimode-filter.ts';
import { LFO_SHAPE_NAMES } from '../../../dsp/digital/lfo.ts';
import { MOD_FX_NAMES } from '../../../dsp/digital/stereo-fx.ts';
import type { OpConfig } from './algorithms.ts';
import type { ParamId } from './params.ts';

function fmtHz(hz: number): string {
  if (hz >= 1000) return `${(hz / 1000).toFixed(hz >= 10000 ? 1 : 2)} kHz`;
  return `${Math.round(hz)} Hz`;
}

function fmtTime(sec: number): string {
  if (sec < 1) return `${Math.round(sec * 1000)} ms`;
  return `${sec.toFixed(2)} s`;
}

function fmtPct(norm: number): string {
  return `${Math.round(norm * 100)}%`;
}

export function fmtSeconds(sec: number): string {
  return fmtTime(sec);
}

export function fmtRatio(ratio: number): string {
  const rounded = Math.round(ratio * 100) / 100;
  return Number.isInteger(rounded) ? `${rounded}.0x` : `${rounded.toFixed(2)}x`;
}

export function formatOpRatioDisplay(op: OpConfig): string {
  if (op.fixedMode === 1) return fmtHz(op.fixedHz);
  return fmtRatio(op.ratio);
}

export function formatParamValue(id: ParamId, value: number): string {
  switch (id) {
    case 'algorithm':
      return `ALGO ${Math.max(1, Math.min(40, Math.round(value) + 1))}`;
    case 'op1Ratio':
    case 'op2Ratio':
    case 'op3Ratio':
    case 'op4Ratio':
    case 'op5Ratio':
    case 'op6Ratio':
      return fmtRatio(value);
    case 'op1Level':
    case 'op2Level':
    case 'op3Level':
    case 'op4Level':
    case 'op5Level':
    case 'op6Level':
    case 'sustain':
    case 'fltSustain':
    case 'ampVelSens':
    case 'resonance':
    case 'filterKeyTrack':
    case 'lfoDepth':
    case 'lfo2Depth':
    case 'lfo3Depth':
    case 'volume':
    case 'fxDrive':
    case 'fxModMix':
    case 'fxDelayFb':
    case 'fxDelayMix':
    case 'fxReverbSize':
    case 'fxReverbMix':
      return fmtPct(value);
    case 'filterEnvAmt': {
      const p = Math.round(value * 100);
      return `${p > 0 ? '+' : ''}${p}%`;
    }
    case 'cutoff':
      return fmtHz(value);
    case 'filterType':
      return DIGITAL_FILTER_NAMES[Math.max(0, Math.min(DIGITAL_FILTER_NAMES.length - 1, Math.round(value)))] ?? 'LPF 12';
    case 'attack':
    case 'decay':
    case 'release':
    case 'fltAttack':
    case 'fltDecay':
    case 'fltRelease':
    case 'pitchEnvDecay':
    case 'fxDelayTime':
      return fmtTime(value);
    case 'pitchEnvAmt': {
      const v = Number(value.toFixed(1));
      return `${v > 0 ? '+' : ''}${v} st`;
    }
    case 'lfo1Shape':
    case 'lfo2Shape':
    case 'lfo3Shape':
      return LFO_SHAPE_NAMES[Math.max(0, Math.min(LFO_SHAPE_NAMES.length - 1, Math.round(value)))] ?? 'Sine';
    case 'lfoRate':
    case 'lfo2Rate':
    case 'lfo3Rate':
    case 'fxModRate':
      return `${value.toFixed(value >= 10 ? 1 : 2)} Hz`;
    case 'unisonVoices': {
      const v = Math.max(1, Math.min(3, Math.round(value)));
      return v === 1 ? '1 Voice' : `${v} Voices`;
    }
    case 'unisonDetune':
      return `${value.toFixed(1)} ¢`;
    case 'stereoWidth':
      return `${Math.round(value * 100)}%`;
    case 'fxModType':
      return MOD_FX_NAMES[Math.max(0, Math.min(MOD_FX_NAMES.length - 1, Math.round(value)))] ?? 'Off';
    default:
      return Number(value.toFixed(2)).toString();
  }
}

/** Exponential knob curve helper for frequencies (cutoff, fixedHz). */
export function normToExp(norm: number, min: number, max: number): number {
  const n = Math.max(0, Math.min(1, norm));
  return min * Math.pow(max / min, n);
}

export function expToNorm(val: number, min: number, max: number): number {
  const safe = Math.max(min, Math.min(max, val));
  return Math.log(safe / min) / Math.log(max / min);
}
