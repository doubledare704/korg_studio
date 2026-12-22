import {
  ONE_VOLT_PER_OCT,
  KBD_BASE_MIDI,
  arReleaseSec,
  envAttackSec,
  envDecaySec,
  envReleaseSec,
  formatFreq,
  formatParamValue as formatBaseParamValue,
  lagTimeSec,
  midiToCv,
  midiToFreq,
  portamentoSec,
  preampGainFactor,
  shClockHz,
  vcoBaseFreq,
  vcoFineSemitones,
  vcoPulseWidth,
  vcfBaseFreq,
  vcfResonanceK,
} from '../../../shared/arp-scales.ts';

export {
  ONE_VOLT_PER_OCT,
  KBD_BASE_MIDI,
  arReleaseSec,
  envAttackSec,
  envDecaySec,
  envReleaseSec,
  formatFreq,
  lagTimeSec,
  midiToCv,
  midiToFreq,
  portamentoSec,
  preampGainFactor,
  shClockHz,
  vcoBaseFreq,
  vcoFineSemitones,
  vcoPulseWidth,
  vcfBaseFreq,
  vcfResonanceK,
};

/**
 * Korg ARP 2600 M MIDI CC#01 Mod Wheel CV scaling: 0..1 -> 0 V..+7 V (0.0..0.7 internal units).
 */
export const MOD_CV_MAX_VOLTS = 7.0;
export const MOD_CV_MAX_UNIT = 0.7;

export function modWheelToCv(norm: number): number {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(norm) ? norm : 0));
  return clamped * MOD_CV_MAX_UNIT;
}

export function formatArp2600mParamValue(
  id: string,
  value: number,
  extra?: { vco1Mode?: number; vco2Mode?: number; vco3Mode?: number },
): string {
  switch (id) {
    case 'kbdModWheel':
      return `+${(Math.max(0, Math.min(1, value)) * MOD_CV_MAX_VOLTS).toFixed(1)} V`;
    case 'leftSpeakerVol':
    case 'rightSpeakerVol':
    case 'envFolLevel':
      return `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;
    default:
      return formatBaseParamValue(id, value, extra);
  }
}
