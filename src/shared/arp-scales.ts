/**
 * Exponential and linear control scaling laws matching Korg ARP 2600 hardware specifications.
 * Internal CV standard: 1.0 === 10 V, so 0.1 === 1 V (1 V/octave).
 */

export const VOLTS_PER_UNIT = 10.0;
export const ONE_VOLT_PER_OCT = 0.1;

/** Reference MIDI note 0 frequency scaling: C2 (MIDI 36) === 0.0 V, A4 (MIDI 69) === 2.75 V (440 Hz). */
export const KBD_BASE_MIDI = 36; // C2 (~65.41 Hz)

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function midiToCv(midi: number): number {
  return ((midi - KBD_BASE_MIDI) / 12) * ONE_VOLT_PER_OCT;
}

export function vcoBaseFreq(norm: number, isLf: boolean): number {
  const clamped = Math.max(0, Math.min(1, norm));
  if (isLf) {
    // 0.03 Hz to 30 Hz (3 decades)
    return 0.03 * Math.pow(1000, clamped);
  }
  // 10 Hz to 10,000 Hz (3 decades)
  return 10 * Math.pow(1000, clamped);
}

export function vcoFineSemitones(bipolar: number): number {
  return Math.max(-1, Math.min(1, bipolar)) * 6; // ±6 semitones
}

export function vcoPulseWidth(norm: number): number {
  return 0.05 + Math.max(0, Math.min(1, norm)) * 0.9; // 5% to 95%
}

export function vcfBaseFreq(norm: number): number {
  // 10 Hz to 16,000 Hz exponential sweep
  return 10 * Math.pow(1600, Math.max(0, Math.min(1, norm)));
}

export function vcfResonanceK(norm: number): number {
  // Ladder loop feedback k; self-oscillation starts at k = 4.0 (scaled to 4.18 for singing self-osc)
  return Math.max(0, Math.min(1, norm)) * 4.18;
}

export function envAttackSec(norm: number): number {
  // ARP 4020 calibrated: 1.5 ms to 5.0 s
  const c = Math.max(0, Math.min(1, norm));
  return 0.0015 * Math.pow(5.0 / 0.0015, c * c * 0.35 + c * 0.65);
}

export function envDecaySec(norm: number): number {
  // 5 ms to 8.0 s
  const c = Math.max(0, Math.min(1, norm));
  return 0.005 * Math.pow(8.0 / 0.005, c * c * 0.35 + c * 0.65);
}

export function envReleaseSec(norm: number): number {
  // 5 ms to 10.0 s
  const c = Math.max(0, Math.min(1, norm));
  return 0.005 * Math.pow(10.0 / 0.005, c * c * 0.35 + c * 0.65);
}

export function arReleaseSec(norm: number): number {
  // 5 ms to 8.0 s
  const c = Math.max(0, Math.min(1, norm));
  return 0.005 * Math.pow(8.0 / 0.005, c * c * 0.35 + c * 0.65);
}

export function shClockHz(norm: number): number {
  // 0.2 Hz to 50 Hz
  return 0.2 * Math.pow(250, Math.max(0, Math.min(1, norm)));
}

export function lagTimeSec(norm: number): number {
  // 0.5 ms to 500 ms
  return 0.0005 * Math.pow(1000, Math.max(0, Math.min(1, norm)));
}

export function portamentoSec(norm: number): number {
  if (norm <= 0.002) return 0;
  return 0.003 * Math.pow(1.5 / 0.003, Math.max(0, Math.min(1, norm)));
}

export function lfoHz(norm: number): number {
  return 0.2 * Math.pow(100, Math.max(0, Math.min(1, norm)));
}

export function preampGainFactor(rangeIdx: number, gainNorm: number): number {
  const mult = rangeIdx === 2 ? 100 : rangeIdx === 1 ? 25 : 6;
  return 0.25 + gainNorm * gainNorm * mult;
}

export function formatFreq(hz: number): string {
  if (hz >= 1000) return `${(hz / 1000).toFixed(2)} kHz`;
  if (hz >= 10) return `${hz.toFixed(1)} Hz`;
  return `${hz.toFixed(2)} Hz`;
}

export function formatTime(sec: number): string {
  if (sec < 1) return `${Math.round(sec * 1000)} ms`;
  return `${sec.toFixed(2)} s`;
}

export function formatParamValue(
  id: string,
  value: number,
  extra?: { vco1Mode?: number; vco2Mode?: number; vco3Mode?: number },
): string {
  switch (id) {
    case 'vco1Freq':
      return formatFreq(vcoBaseFreq(value, (extra?.vco1Mode ?? 0) >= 0.5));
    case 'vco2Freq':
      return formatFreq(vcoBaseFreq(value, (extra?.vco2Mode ?? 0) >= 0.5));
    case 'vco3Freq':
      return formatFreq(vcoBaseFreq(value, (extra?.vco3Mode ?? 0) >= 0.5));
    case 'vco1Fine':
    case 'vco2Fine':
    case 'vco3Fine':
      return `${value >= 0 ? '+' : ''}${vcoFineSemitones(value).toFixed(2)} st`;
    case 'vco2Pw':
    case 'vco3Pw':
      return `${Math.round(vcoPulseWidth(value) * 100)}%`;
    case 'vcfFreq':
      return formatFreq(vcfBaseFreq(value));
    case 'vcfFine':
      return `${value >= 0 ? '+' : ''}${(value * 12).toFixed(1)} st`;
    case 'adsrA':
    case 'arA':
      return formatTime(envAttackSec(value));
    case 'adsrD':
      return formatTime(envDecaySec(value));
    case 'adsrR':
      return formatTime(envReleaseSec(value));
    case 'arR':
      return formatTime(arReleaseSec(value));
    case 'shClockRate':
      return formatFreq(shClockHz(value));
    case 'lagTime':
      return formatTime(lagTimeSec(value));
    case 'kbdPortamento':
      return value <= 0.002 ? 'OFF' : formatTime(portamentoSec(value));
    case 'kbdLfoRate':
      return formatFreq(lfoHz(value));
    case 'kbdPitchBend':
      return `${value >= 0 ? '+' : ''}${(value * 2).toFixed(2)} st`;
    case 'mixPan':
      if (Math.abs(value) < 0.03) return 'CENTER';
      return value < 0 ? `L ${Math.round(-value * 100)}` : `R ${Math.round(value * 100)}`;
    case 'noiseColor':
      if (value < 0.3) return 'LOW FREQ';
      if (value < 0.7) return 'PINK';
      return 'WHITE';
    case 'vp1In3':
      return `+${(value * 10).toFixed(1)} V`;
    case 'vp2In1':
      return `-${(value * 10).toFixed(1)} V`;
    case 'adsrS':
      return `${(value * 10).toFixed(1)} V`;
    default:
      return `${Math.round(value * 100)}%`;
  }
}
