import type { MidiPageDef } from '../../../audio/midi-pager.ts';
import type { Arp2600mParamId } from './params.ts';

/**
 * 3-row spatial MIDI pagination map for Korg ARP 2600 M.
 * Knobs CC 22–28 control ONLY range parameters (knob / slider / bipolar) on the active page.
 * Buttons CC 104 (right), CC 105 (left), CC 106 (up), CC 107 (down) navigate across pages.
 */
export const ARP2600M_MIDI_PAGES: readonly MidiPageDef<Arp2600mParamId>[] = [
  // Row 0 — Upper top band (Preamp rotary knob, horizontal sliders, ADSR, VCA init, Output pan)
  { id: 'preamp', label: 'PREAMPLIFIER', row: 0, col: 0, anchor: 0, params: ['preampGain'] },
  { id: 'vco1', label: 'VCO-1', row: 0, col: 1, anchor: 1, params: ['vco1Freq', 'vco1Fine'] },
  { id: 'vco2', label: 'VCO-2', row: 0, col: 2, anchor: 2, params: ['vco2Freq', 'vco2Fine', 'vco2Pw'] },
  { id: 'vco3', label: 'VCO-3', row: 0, col: 3, anchor: 3, params: ['vco3Freq', 'vco3Fine', 'vco3Pw'] },
  { id: 'vcf', label: 'VCF', row: 0, col: 4, anchor: 4.5, params: ['vcfFreq', 'vcfFine', 'vcfRes'] },
  { id: 'adsr', label: 'ADSR', row: 0, col: 5, anchor: 6, params: ['adsrA', 'adsrD', 'adsrS', 'adsrR'] },
  { id: 'vca', label: 'VCA', row: 0, col: 6, anchor: 7, params: ['vcaInitGain'] },
  { id: 'pan', label: 'OUTPUT PAN', row: 0, col: 7, anchor: 8, params: ['mixPan'] },

  // Row 1 — Upper bottom band (Env Fol, Ring Mod, FM/PWM, VCF Audio/Control, AR, VCA In/CV, Mixer/Reverb)
  { id: 'envfol', label: 'ENVELOPE FOLLOWER', row: 1, col: 0, anchor: 0, params: ['envFolLevel'] },
  { id: 'ring', label: 'RING MODULATOR', row: 1, col: 1, anchor: 0.45, params: ['ringIn1', 'ringIn2'] },
  { id: 'vco1_fm', label: 'VCO-1 FM', row: 1, col: 2, anchor: 1, params: ['vco1FmSh', 'vco1FmAdsr', 'vco1FmVco2'] },
  { id: 'vco2_fm', label: 'VCO-2 FM · PWM', row: 1, col: 3, anchor: 2, params: ['vco2FmSh', 'vco2FmAdsr', 'vco2FmVco1', 'vco2Pwm'] },
  { id: 'vco3_fm', label: 'VCO-3 FM · PWM', row: 1, col: 4, anchor: 3, params: ['vco3FmSh', 'vco3FmAdsr', 'vco3FmVco2', 'vco3Pwm'] },
  {
    id: 'vcf_audio',
    label: 'VCF AUDIO',
    row: 1,
    col: 5,
    anchor: 4.2,
    params: ['vcfInRing', 'vcfInVco1', 'vcfInVco2', 'vcfInVco3', 'vcfInNoise'],
  },
  { id: 'vcf_ctrl', label: 'VCF CONTROL', row: 1, col: 6, anchor: 5.2, params: ['vcfCvKbd', 'vcfCvAdsr', 'vcfCvVco2'] },
  { id: 'ar', label: 'AR', row: 1, col: 7, anchor: 6, params: ['arA', 'arR'] },
  { id: 'vca_cv', label: 'VCA IN / CV', row: 1, col: 8, anchor: 7, params: ['vcaIn1', 'vcaIn2', 'vcaCvAr', 'vcaCvAdsr'] },
  { id: 'mix_rev', label: 'MIXER / REVERB', row: 1, col: 9, anchor: 8, params: ['mixIn1', 'mixIn2', 'reverbL', 'reverbR'] },

  // Row 2 — Lower band
  { id: 'left_spk', label: 'LEFT SPEAKER', row: 2, col: 0, anchor: 0, params: ['leftSpeakerVol'] },
  { id: 'noise', label: 'NOISE GENERATOR', row: 2, col: 1, anchor: 1.5, params: ['noiseColor', 'noiseLevel'] },
  { id: 'vp', label: 'VOLTAGE PROCESSORS', row: 2, col: 2, anchor: 4, params: ['vp1In2', 'vp1In3', 'vp2In1', 'lagTime'] },
  { id: 'sh', label: 'SAMPLE & HOLD', row: 2, col: 3, anchor: 6.5, params: ['shLevel', 'shClockRate'] },
  { id: 'right_spk', label: 'RIGHT SPEAKER', row: 2, col: 4, anchor: 8, params: ['rightSpeakerVol'] },
] as const;
