/**
 * Control scaling laws matching Korg MS-20 hardware specifications.
 * Internal CV normalization: 1.0 === 5 V (with pitch CV inputs tracking ~1 V/oct internally).
 */

export const MS20_BASE_MIDI = 48; // C3 (~130.81 Hz at 8')

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Octave offset relative to 8' (scale index 2 for VCO-1, 1 for VCO-2). */
export function vco1ScaleSemitones(scaleIdx: number): number {
  // 0: 32' (-24), 1: 16' (-12), 2: 8' (0), 3: 4' (+12)
  return (Math.max(0, Math.min(3, Math.round(scaleIdx))) - 2) * 12;
}

export function vco2ScaleSemitones(scaleIdx: number): number {
  // 0: 16' (-12), 1: 8' (0), 2: 4' (+12), 3: 2' (+24)
  return (Math.max(0, Math.min(3, Math.round(scaleIdx))) - 1) * 12;
}

export function vco1PulseWidth(norm: number): number {
  // 1:1 square (0.50) down to narrow pulse (~0.06)
  return 0.5 - Math.max(0, Math.min(1, norm)) * 0.44;
}

export function masterTuneSemitones(bipolar: number): number {
  return Math.max(-1, Math.min(1, bipolar)) * 2; // ±2 st
}

export function vco2PitchSemitones(bipolar: number): number {
  return Math.max(-1, Math.min(1, bipolar)) * 12; // ±1 octave
}

export function filterCutoffHz(norm: number): number {
  // MS-20 official spec: 50 Hz ~ 15,000 Hz
  return 50 * Math.pow(300, Math.max(0, Math.min(1, norm)));
}

export function filterPeakK(norm: number): number {
  // Sallen-Key self-oscillation starts near k = 2.0
  return Math.max(0, Math.min(1, norm)) * 2.45;
}

export function mgFreqHz(norm: number): number {
  // MS-20 official spec: 0.1 Hz ~ 20 Hz
  return 0.1 * Math.pow(200, Math.max(0, Math.min(1, norm)));
}

export function egDelaySec(norm: number): number {
  const c = Math.max(0, Math.min(1, norm));
  if (c <= 0.004) return 0;
  return 0.005 * Math.pow(10 / 0.005, c * c * 0.45 + c * 0.55);
}

export function egHoldSec(norm: number): number {
  const c = Math.max(0, Math.min(1, norm));
  if (c <= 0.004) return 0;
  return 0.005 * Math.pow(20 / 0.005, c * c * 0.45 + c * 0.55);
}

export function egTimeSec(norm: number): number {
  // Attack/Decay/Release: 1.5 ms ~ 10 s
  const c = Math.max(0, Math.min(1, norm));
  return 0.0015 * Math.pow(10 / 0.0015, c * c * 0.4 + c * 0.6);
}

export function portamentoSec(norm: number): number {
  if (norm <= 0.003) return 0;
  return 0.004 * Math.pow(1.5 / 0.004, Math.max(0, Math.min(1, norm)));
}

export function espLowCutHz(norm: number): number {
  // 50 Hz ~ 2,500 Hz
  return 50 * Math.pow(50, Math.max(0, Math.min(1, norm)));
}

export function espHighCutHz(norm: number): number {
  // 100 Hz ~ 5,000 Hz
  return 100 * Math.pow(50, Math.max(0, Math.min(1, norm)));
}

export function formatFreq(hz: number): string {
  if (hz >= 1000) return `${(hz / 1000).toFixed(2)} kHz`;
  if (hz >= 10) return `${hz.toFixed(1)} Hz`;
  return `${hz.toFixed(2)} Hz`;
}

export function formatTime(sec: number): string {
  if (sec <= 0.0005) return '0 ms';
  if (sec < 1) return `${Math.round(sec * 1000)} ms`;
  return `${sec.toFixed(2)} s`;
}

export function formatMs20ParamValue(id: string, value: number): string {
  switch (id) {
    case 'masterTune':
      return `${value >= 0 ? '+' : ''}${masterTuneSemitones(value).toFixed(2)} st`;
    case 'vco2Pitch':
      return `${value >= 0 ? '+' : ''}${vco2PitchSemitones(value).toFixed(2)} st`;
    case 'vco1Pw':
      return `${Math.round(vco1PulseWidth(value) * 100)}%`;
    case 'portamento':
      return value <= 0.003 ? 'OFF' : formatTime(portamentoSec(value));
    case 'hpfCutoff':
    case 'lpfCutoff':
      return formatFreq(filterCutoffHz(value));
    case 'mgFreq':
      return formatFreq(mgFreqHz(value));
    case 'mgWave':
      if (value < 0.15) return 'SAW ↓';
      if (value > 0.85) return 'SAW ↑';
      if (Math.abs(value - 0.5) < 0.08) return 'TRI';
      return `${Math.round(value * 100)}%`;
    case 'eg1Delay':
      return formatTime(egDelaySec(value));
    case 'eg2Hold':
      return formatTime(egHoldSec(value));
    case 'eg1Attack':
    case 'eg1Release':
    case 'eg2Attack':
    case 'eg2Decay':
    case 'eg2Release':
      return formatTime(egTimeSec(value));
    case 'espLowCut':
      return formatFreq(espLowCutHz(value));
    case 'espHighCut':
      return formatFreq(espHighCutHz(value));
    case 'kbdWheel':
      return `${value >= 0 ? '+' : ''}${(value * 5).toFixed(1)} V`;
    default:
      return `${Math.round(value * 100)}%`;
  }
}
