import { PARAM_BY_ID, type ParamId } from './params.ts';

function fmtPct(v: number): string {
  return `${Math.round(v * 100)}%`;
}

function fmtSignedPct(v: number): string {
  const n = Math.round(v * 100);
  return `${n > 0 ? '+' : ''}${n}%`;
}

function fmtSeconds(v: number): string {
  if (v < 1) return `${Math.round(v * 1000)} ms`;
  return `${v.toFixed(2)} s`;
}

function fmtHz(v: number): string {
  if (v >= 1000) return `${(v / 1000).toFixed(2)} kHz`;
  if (v >= 10) return `${Math.round(v)} Hz`;
  return `${v.toFixed(2)} Hz`;
}

export function formatParamValue(id: ParamId, value: number): string {
  const spec = PARAM_BY_ID[id];
  if (!spec) return Number.isFinite(value) ? value.toFixed(2) : '0';

  if (spec.options && spec.options.length > 0) {
    const idx = Math.max(0, Math.min(spec.options.length - 1, Math.round(value - spec.min)));
    return spec.options[idx] ?? '';
  }

  switch (id) {
    case 'kaossEnabled':
      return value >= 0.5 ? 'ON' : 'OFF';
    case 'modKnob1':
    case 'modKnob2':
    case 'modKnob3':
    case 'modKnob4': {
      const signed = Math.round((value - 0.5) * 200);
      return `${signed > 0 ? '+' : ''}${signed}%`;
    }
    case 'cutoff':
    case 'lfoRate':
    case 'lfo2Rate':
    case 'motionRate':
    case 'fxModRate':
      return fmtHz(value);
    case 'attack':
    case 'decay':
    case 'release':
    case 'filterAttack':
    case 'filterDecay':
    case 'filterRelease':
    case 'pitchEnvDecay':
    case 'fxDelayTime':
    case 'portamento':
      return value <= 0.0005 && id === 'portamento' ? 'Off' : fmtSeconds(value);
    case 'detune':
      return `${value > 0 ? '+' : ''}${value.toFixed(1)} ct`;
    case 'unisonDetune':
      return `${value.toFixed(1)} ct`;
    case 'osc2Octave': {
      const n = Math.round(value);
      return `${n > 0 ? '+' : ''}${n} oct`;
    }
    case 'osc2Semi':
    case 'pitchEnvAmt': {
      const n = Math.round(value * 2) / 2;
      return `${n > 0 ? '+' : ''}${n} st`;
    }
    case 'kaossTilt': {
      const n = Math.round(value);
      return `${n > 0 ? '+' : ''}${n}°`;
    }
    case 'motionSteps':
      return `${Math.round(value)} stp`;
    case 'filterEnvAmt':
      return fmtSignedPct(value);
    case 'stereoWidth':
      return `${Math.round(value * 100)}%`;
    case 'oscMix': {
      const b = Math.round(value * 100);
      return `${100 - b}/${b}`;
    }
    default:
      return fmtPct(value);
  }
}

export function formatMidiNoteName(midi: number): string {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const clamped = Math.max(0, Math.min(127, Math.round(midi)));
  const octave = Math.floor(clamped / 12) - 1;
  return `${names[clamped % 12] ?? 'C'}${octave}`;
}

/** Normalized logarithmic display helper for filter cutoff (25..18000 Hz) */
export function cutoffToNorm(hz: number): number {
  const c = Math.max(25, Math.min(18000, hz));
  return Math.log(c / 25) / Math.log(18000 / 25);
}

export function normToCutoff(norm: number): number {
  const t = Math.max(0, Math.min(1, norm));
  return Math.round(25 * Math.pow(18000 / 25, t));
}
