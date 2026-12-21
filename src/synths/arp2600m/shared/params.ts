export type Arp2600mParamKind = 'slider' | 'knob' | 'bipolar' | 'toggle' | 'select';

export type Arp2600mModuleId =
  | 'preamp'
  | 'ring'
  | 'vco1'
  | 'vco2'
  | 'vco3'
  | 'vcf'
  | 'adsr'
  | 'ar'
  | 'vca'
  | 'mixer'
  | 'noise'
  | 'vp'
  | 'sh'
  | 'esw'
  | 'mult'
  | 'kbd';

export interface Arp2600mParamSpec {
  readonly id: Arp2600mParamId;
  readonly label: string;
  readonly module: Arp2600mModuleId;
  readonly kind: Arp2600mParamKind;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly defaultValue: number;
  readonly options?: readonly string[];
  readonly description?: string;
}

export const ARP2600M_PARAM_SPECS = [
  // --- PREAMPLIFIER & ENVELOPE FOLLOWER ---
  { id: 'preampGain', label: 'GAIN', module: 'preamp', kind: 'knob', min: 0, max: 1, step: 0.001, defaultValue: 0.5 },
  { id: 'preampRange', label: 'RANGE', module: 'preamp', kind: 'select', min: 0, max: 2, step: 1, defaultValue: 0, options: ['×10', '×100', '×1000'] },
  { id: 'preampTestSource', label: 'TEST SRC', module: 'preamp', kind: 'select', min: 0, max: 2, step: 1, defaultValue: 0, options: ['EXT/MIC', 'DRUM', 'PULSE'] },
  { id: 'envFolLevel', label: 'ENV FOL', module: 'preamp', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0.85 },

  // --- RING MODULATOR ---
  { id: 'ringMode', label: 'COUPLING', module: 'ring', kind: 'toggle', min: 0, max: 1, step: 1, defaultValue: 0, options: ['AUDIO', 'DC'] },
  { id: 'ringIn1', label: 'VCO-1', module: 'ring', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 1 },
  { id: 'ringIn2', label: 'VCO-2', module: 'ring', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 1 },

  // --- VCO 1 (4027-1) ---
  { id: 'vco1Freq', label: 'INIT FREQ', module: 'vco1', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0.372 },
  { id: 'vco1Fine', label: 'FINE TUNE', module: 'vco1', kind: 'bipolar', min: -1, max: 1, step: 0.001, defaultValue: 0 },
  { id: 'vco1Mode', label: 'RANGE', module: 'vco1', kind: 'toggle', min: 0, max: 1, step: 1, defaultValue: 0, options: ['AUDIO', 'LF'] },
  { id: 'vco1Kbd', label: 'KYBD', module: 'vco1', kind: 'toggle', min: 0, max: 1, step: 1, defaultValue: 1, options: ['OFF', 'ON'] },
  { id: 'vco1FmSh', label: 'S/H FM', module: 'vco1', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0 },
  { id: 'vco1FmAdsr', label: 'ADSR FM', module: 'vco1', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0 },
  { id: 'vco1FmVco2', label: 'VCO-2 FM', module: 'vco1', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0 },

  // --- VCO 2 (4027-1) ---
  { id: 'vco2Freq', label: 'INIT FREQ', module: 'vco2', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0.472 },
  { id: 'vco2Fine', label: 'FINE TUNE', module: 'vco2', kind: 'bipolar', min: -1, max: 1, step: 0.001, defaultValue: 0.02 },
  { id: 'vco2Mode', label: 'RANGE', module: 'vco2', kind: 'toggle', min: 0, max: 1, step: 1, defaultValue: 0, options: ['AUDIO', 'LF'] },
  { id: 'vco2Kbd', label: 'KYBD', module: 'vco2', kind: 'toggle', min: 0, max: 1, step: 1, defaultValue: 1, options: ['OFF', 'ON'] },
  { id: 'vco2Sync', label: 'SYNC', module: 'vco2', kind: 'toggle', min: 0, max: 1, step: 1, defaultValue: 0, options: ['OFF', 'VCO-1'] },
  { id: 'vco2Pw', label: 'PULSE W', module: 'vco2', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0.5 },
  { id: 'vco2Pwm', label: 'PWM', module: 'vco2', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0 },
  { id: 'vco2FmSh', label: 'S/H FM', module: 'vco2', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0 },
  { id: 'vco2FmAdsr', label: 'ADSR FM', module: 'vco2', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0 },
  { id: 'vco2FmVco1', label: 'VCO-1 FM', module: 'vco2', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0 },

  // --- VCO 3 (4027-1) ---
  { id: 'vco3Freq', label: 'INIT FREQ', module: 'vco3', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0.372 },
  { id: 'vco3Fine', label: 'FINE TUNE', module: 'vco3', kind: 'bipolar', min: -1, max: 1, step: 0.001, defaultValue: -0.02 },
  { id: 'vco3Mode', label: 'RANGE', module: 'vco3', kind: 'toggle', min: 0, max: 1, step: 1, defaultValue: 0, options: ['AUDIO', 'LF'] },
  { id: 'vco3Kbd', label: 'KYBD', module: 'vco3', kind: 'toggle', min: 0, max: 1, step: 1, defaultValue: 1, options: ['OFF', 'ON'] },
  { id: 'vco3Pw', label: 'PULSE W', module: 'vco3', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0.5 },
  { id: 'vco3Pwm', label: 'PWM', module: 'vco3', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0 },
  { id: 'vco3FmSh', label: 'S/H FM', module: 'vco3', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0 },
  { id: 'vco3FmAdsr', label: 'ADSR FM', module: 'vco3', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0 },
  { id: 'vco3FmVco2', label: 'VCO-2 FM', module: 'vco3', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0 },

  // --- VCF (Switchable Type I 4012 / Type II 4072) ---
  { id: 'vcfType', label: 'TYPE', module: 'vcf', kind: 'toggle', min: 0, max: 1, step: 1, defaultValue: 0, options: ['I · 4012', 'II · 4072'] },
  { id: 'vcfFreq', label: 'INIT FREQ', module: 'vcf', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0.52 },
  { id: 'vcfFine', label: 'FINE TUNE', module: 'vcf', kind: 'bipolar', min: -1, max: 1, step: 0.001, defaultValue: 0 },
  { id: 'vcfRes', label: 'RESONANCE', module: 'vcf', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0.34 },
  { id: 'vcfInRing', label: 'RING MOD', module: 'vcf', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0 },
  { id: 'vcfInVco1', label: 'VCO-1', module: 'vcf', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0.65 },
  { id: 'vcfInVco2', label: 'VCO-2', module: 'vcf', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0.55 },
  { id: 'vcfInVco3', label: 'VCO-3', module: 'vcf', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0.45 },
  { id: 'vcfInNoise', label: 'NOISE', module: 'vcf', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0 },
  { id: 'vcfCvKbd', label: 'KYBD CV', module: 'vcf', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0.52 },
  { id: 'vcfCvAdsr', label: 'ADSR', module: 'vcf', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0.56 },
  { id: 'vcfCvVco2', label: 'VCO-2', module: 'vcf', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0 },

  // --- ADSR (4020) ---
  { id: 'adsrA', label: 'ATTACK', module: 'adsr', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0.04 },
  { id: 'adsrD', label: 'DECAY', module: 'adsr', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0.32 },
  { id: 'adsrS', label: 'SUSTAIN', module: 'adsr', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0.5 },
  { id: 'adsrR', label: 'RELEASE', module: 'adsr', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0.26 },

  // --- AR ---
  { id: 'arA', label: 'ATTACK', module: 'ar', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0.06 },
  { id: 'arR', label: 'RELEASE', module: 'ar', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0.3 },
  { id: 'arTrigSrc', label: 'GATE/TRIG', module: 'ar', kind: 'toggle', min: 0, max: 1, step: 1, defaultValue: 0, options: ['KYBD', 'S/H CLK'] },

  // --- VCA (4019) ---
  { id: 'vcaInitGain', label: 'INIT GAIN', module: 'vca', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0 },
  { id: 'vcaIn1', label: 'VCF IN', module: 'vca', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0.86 },
  { id: 'vcaIn2', label: 'RING IN', module: 'vca', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0 },
  { id: 'vcaCvAr', label: 'AR (LIN)', module: 'vca', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0 },
  { id: 'vcaCvAdsr', label: 'ADSR (EXP)', module: 'vca', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0.92 },

  // --- MIXER / COMPACT SPRING REVERB / L & R SPEAKERS / POWER ---
  { id: 'mixIn1', label: 'VCF', module: 'mixer', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0 },
  { id: 'mixIn2', label: 'VCA', module: 'mixer', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0.86 },
  { id: 'mixPan', label: 'PAN', module: 'mixer', kind: 'bipolar', min: -1, max: 1, step: 0.001, defaultValue: 0 },
  { id: 'reverbL', label: 'REV L', module: 'mixer', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0.2 },
  { id: 'reverbR', label: 'REV R', module: 'mixer', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0.22 },
  { id: 'leftSpeakerVol', label: 'LEFT SPEAKER', module: 'mixer', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0.72 },
  { id: 'rightSpeakerVol', label: 'RIGHT SPEAKER', module: 'mixer', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0.72 },
  { id: 'powerOn', label: 'POWER', module: 'mixer', kind: 'toggle', min: 0, max: 1, step: 1, defaultValue: 1, options: ['STANDBY', 'ON'] },

  // --- NOISE GENERATOR ---
  { id: 'noiseColor', label: 'COLOR', module: 'noise', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 1 },
  { id: 'noiseLevel', label: 'LEVEL', module: 'noise', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0.7 },

  // --- VOLTAGE PROCESSORS ---
  { id: 'vp1In2', label: 'INV IN 2', module: 'vp', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0 },
  { id: 'vp1In3', label: '-10V', module: 'vp', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0 },
  { id: 'vp2In1', label: '+10V', module: 'vp', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0 },
  { id: 'lagTime', label: 'LAG TIME', module: 'vp', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0.25 },

  // --- SAMPLE & HOLD + INTERNAL CLOCK ---
  { id: 'shLevel', label: 'LEVEL', module: 'sh', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 1 },
  { id: 'shClockRate', label: 'RATE', module: 'sh', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0.45 },

  // --- USB / MIDI CONTROLLER (microKEY-37 Companion) ---
  { id: 'kbdVoiceMode', label: 'VOICE', module: 'kbd', kind: 'toggle', min: 0, max: 1, step: 1, defaultValue: 0, options: ['MONO', 'DUO'] },
  { id: 'kbdPortamento', label: 'PORTA', module: 'kbd', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0 },
  { id: 'kbdModWheel', label: 'MOD WHEEL', module: 'kbd', kind: 'slider', min: 0, max: 1, step: 0.001, defaultValue: 0 },
  { id: 'kbdPitchBend', label: 'BEND', module: 'kbd', kind: 'bipolar', min: -1, max: 1, step: 0.001, defaultValue: 0 },
  { id: 'kbdOctave', label: 'OCTAVE', module: 'kbd', kind: 'select', min: -2, max: 2, step: 1, defaultValue: 0, options: ['-2', '-1', '0', '+1', '+2'] },
] as const;

export type Arp2600mParamId = (typeof ARP2600M_PARAM_SPECS)[number]['id'];

export type Arp2600mParamState = Record<Arp2600mParamId, number>;

export const ARP2600M_PARAM_COUNT = ARP2600M_PARAM_SPECS.length;

export const PARAM_INDEX: Record<Arp2600mParamId, number> = Object.fromEntries(
  ARP2600M_PARAM_SPECS.map((spec, idx) => [spec.id, idx]),
) as Record<Arp2600mParamId, number>;

export const PARAM_BY_ID: Record<Arp2600mParamId, Arp2600mParamSpec> = Object.fromEntries(
  ARP2600M_PARAM_SPECS.map((spec) => [spec.id, spec]),
) as Record<Arp2600mParamId, Arp2600mParamSpec>;

export function createDefaultArp2600mParams(): Arp2600mParamState {
  const state = {} as Arp2600mParamState;
  for (const spec of ARP2600M_PARAM_SPECS) {
    state[spec.id] = spec.defaultValue;
  }
  return state;
}

export function clampArp2600mParam(id: Arp2600mParamId, value: number): number {
  const spec = PARAM_BY_ID[id];
  if (!Number.isFinite(value)) return spec.defaultValue;
  return Math.max(spec.min, Math.min(spec.max, value));
}
