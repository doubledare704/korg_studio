import type { Arp2600mModuleId } from './params.ts';

export type JackDirection = 'out' | 'in' | 'bidir';
export type SignalKind = 'audio' | 'cv' | 'gate' | 'any';

export interface Arp2600mJackSpec {
  readonly id: Arp2600mJackId;
  readonly label: string;
  readonly module: Arp2600mModuleId;
  readonly dir: JackDirection;
  readonly signal: SignalKind;
  readonly normalledFrom?: string;
}

/**
 * Complete Korg ARP 2600 M patchbay (82 jacks).
 * Exposes KBD CV-1 (lower/mono), KBD CV-2 (upper/duo), and MOD CV (0..+7 V MIDI CC#01)
 * directly on the front panel above the 4-way passive MULTIPLE.
 */
export const ARP2600M_JACK_SPECS = [
  // --- PREAMP & ENVELOPE FOLLOWER ---
  { id: 'pre_in', label: 'PRE IN', module: 'preamp', dir: 'in', signal: 'audio', normalledFrom: 'EXT / TEST' },
  { id: 'pre_out', label: 'OUTPUT', module: 'preamp', dir: 'out', signal: 'audio' },
  { id: 'envfol_out', label: 'ENV FOL', module: 'preamp', dir: 'out', signal: 'cv' },

  // --- RING MODULATOR ---
  { id: 'ring_in1', label: 'VCO-1', module: 'ring', dir: 'in', signal: 'any', normalledFrom: 'VCO-1 SAW' },
  { id: 'ring_in2', label: 'VCO-2', module: 'ring', dir: 'in', signal: 'any', normalledFrom: 'VCO-2 SINE' },
  { id: 'ring_out', label: 'OUTPUT', module: 'ring', dir: 'out', signal: 'any' },

  // --- VCO 1 ---
  { id: 'vco1_cv', label: 'KBD CV', module: 'vco1', dir: 'in', signal: 'cv', normalledFrom: 'KBD CV-1' },
  { id: 'vco1_fm_sh', label: 'S/H OUT', module: 'vco1', dir: 'in', signal: 'cv', normalledFrom: 'S/H OUT' },
  { id: 'vco1_fm_adsr', label: 'ADSR', module: 'vco1', dir: 'in', signal: 'cv', normalledFrom: 'ADSR OUT' },
  { id: 'vco1_fm_vco2', label: 'VCO-2', module: 'vco1', dir: 'in', signal: 'any', normalledFrom: 'VCO-2 SINE' },
  { id: 'vco1_saw', label: 'SAW', module: 'vco1', dir: 'out', signal: 'audio' },
  { id: 'vco1_sq', label: 'SQR', module: 'vco1', dir: 'out', signal: 'audio' },

  // --- VCO 2 ---
  { id: 'vco2_cv', label: 'KBD CV', module: 'vco2', dir: 'in', signal: 'cv', normalledFrom: 'KBD CV-2' },
  { id: 'vco2_fm_sh', label: 'S/H OUT', module: 'vco2', dir: 'in', signal: 'cv', normalledFrom: 'S/H OUT' },
  { id: 'vco2_fm_adsr', label: 'ADSR', module: 'vco2', dir: 'in', signal: 'cv', normalledFrom: 'ADSR OUT' },
  { id: 'vco2_fm_vco1', label: 'VCO-1', module: 'vco2', dir: 'in', signal: 'any', normalledFrom: 'VCO-1 SQR' },
  { id: 'vco2_pwm', label: 'PWM', module: 'vco2', dir: 'in', signal: 'cv', normalledFrom: 'ADSR OUT' },
  { id: 'vco2_tri', label: 'TRI', module: 'vco2', dir: 'out', signal: 'audio' },
  { id: 'vco2_saw', label: 'SAW', module: 'vco2', dir: 'out', signal: 'audio' },
  { id: 'vco2_sine', label: 'SINE', module: 'vco2', dir: 'out', signal: 'audio' },
  { id: 'vco2_pulse', label: 'PULSE', module: 'vco2', dir: 'out', signal: 'audio' },

  // --- VCO 3 ---
  { id: 'vco3_cv', label: 'KBD CV', module: 'vco3', dir: 'in', signal: 'cv', normalledFrom: 'KBD CV-2' },
  { id: 'vco3_fm_sh', label: 'S/H OUT', module: 'vco3', dir: 'in', signal: 'cv', normalledFrom: 'S/H OUT' },
  { id: 'vco3_fm_adsr', label: 'ADSR', module: 'vco3', dir: 'in', signal: 'cv', normalledFrom: 'ADSR OUT' },
  { id: 'vco3_fm_vco2', label: 'VCO-2', module: 'vco3', dir: 'in', signal: 'any', normalledFrom: 'VCO-2 SINE' },
  { id: 'vco3_pwm', label: 'PWM', module: 'vco3', dir: 'in', signal: 'cv', normalledFrom: 'NOISE OUT' },
  { id: 'vco3_saw', label: 'SAW', module: 'vco3', dir: 'out', signal: 'audio' },
  { id: 'vco3_pulse', label: 'PULSE', module: 'vco3', dir: 'out', signal: 'audio' },

  // --- VCF ---
  { id: 'vcf_in_ring', label: 'RING', module: 'vcf', dir: 'in', signal: 'audio', normalledFrom: 'RING OUT' },
  { id: 'vcf_in_vco1', label: 'VCO-1', module: 'vcf', dir: 'in', signal: 'audio', normalledFrom: 'VCO-1 SQR' },
  { id: 'vcf_in_vco2', label: 'VCO-2', module: 'vcf', dir: 'in', signal: 'audio', normalledFrom: 'VCO-2 PULSE' },
  { id: 'vcf_in_vco3', label: 'VCO-3', module: 'vcf', dir: 'in', signal: 'audio', normalledFrom: 'VCO-3 SAW' },
  { id: 'vcf_in_noise', label: 'NOISE', module: 'vcf', dir: 'in', signal: 'audio', normalledFrom: 'NOISE OUT' },
  { id: 'vcf_cv_kbd', label: 'KBD CV', module: 'vcf', dir: 'in', signal: 'cv', normalledFrom: 'KBD CV-2' },
  { id: 'vcf_cv_adsr', label: 'ADSR', module: 'vcf', dir: 'in', signal: 'cv', normalledFrom: 'ADSR OUT' },
  { id: 'vcf_cv_vco2', label: 'VCO-2', module: 'vcf', dir: 'in', signal: 'any', normalledFrom: 'VCO-2 SINE' },
  { id: 'vcf_out', label: 'OUTPUT', module: 'vcf', dir: 'out', signal: 'audio' },

  // --- ADSR ---
  { id: 'adsr_gate_in', label: 'GATE', module: 'adsr', dir: 'in', signal: 'gate', normalledFrom: 'KBD GATE' },
  { id: 'adsr_trig_in', label: 'TRIG', module: 'adsr', dir: 'in', signal: 'gate', normalledFrom: 'KBD TRIG' },
  { id: 'adsr_out', label: 'OUTPUT', module: 'adsr', dir: 'out', signal: 'cv' },

  // --- AR & KEYBOARD GATE/TRIG ---
  { id: 'ar_gate_in', label: 'S/H GATE', module: 'ar', dir: 'in', signal: 'gate', normalledFrom: 'KYBD / CLK' },
  { id: 'ar_out', label: 'OUTPUT', module: 'ar', dir: 'out', signal: 'cv' },
  { id: 'kbd_gate_out', label: 'GATE', module: 'ar', dir: 'out', signal: 'gate' },
  { id: 'kbd_trig_out', label: 'TRIG', module: 'ar', dir: 'out', signal: 'gate' },

  // --- VCA ---
  { id: 'vca_in1', label: 'VCF', module: 'vca', dir: 'in', signal: 'audio', normalledFrom: 'VCF OUT' },
  { id: 'vca_in2', label: 'RING', module: 'vca', dir: 'in', signal: 'audio', normalledFrom: 'RING OUT' },
  { id: 'vca_cv_ar', label: 'AR', module: 'vca', dir: 'in', signal: 'cv', normalledFrom: 'AR OUT' },
  { id: 'vca_cv_adsr', label: 'ADSR', module: 'vca', dir: 'in', signal: 'cv', normalledFrom: 'ADSR OUT' },
  { id: 'vca_out', label: 'OUTPUT', module: 'vca', dir: 'out', signal: 'audio' },

  // --- MIXER / REVERB / OUTPUT ---
  { id: 'mix_in1', label: 'VCF', module: 'mixer', dir: 'in', signal: 'audio', normalledFrom: 'VCF OUT' },
  { id: 'mix_in2', label: 'VCA', module: 'mixer', dir: 'in', signal: 'audio', normalledFrom: 'VCA OUT' },
  { id: 'rev_in', label: 'MIXER OUT', module: 'mixer', dir: 'in', signal: 'audio', normalledFrom: 'MIX SUM' },
  { id: 'rev_out', label: 'REV OUT', module: 'mixer', dir: 'out', signal: 'audio' },
  { id: 'left_in', label: 'L IN', module: 'mixer', dir: 'in', signal: 'audio', normalledFrom: 'PAN L + REV L' },
  { id: 'right_in', label: 'R IN', module: 'mixer', dir: 'in', signal: 'audio', normalledFrom: 'PAN R + REV R' },
  { id: 'left_out', label: 'L OUT', module: 'mixer', dir: 'out', signal: 'audio' },
  { id: 'right_out', label: 'R OUT', module: 'mixer', dir: 'out', signal: 'audio' },

  // --- FRONT-PANEL MIDI-TO-CV OUTPUTS & 4-WAY MULTIPLE (Signature 2600 M Left Rail) ---
  { id: 'kbd_cv1_out', label: 'KBD CV-1', module: 'mult', dir: 'out', signal: 'cv' },
  { id: 'kbd_cv2_out', label: 'KBD CV-2', module: 'mult', dir: 'out', signal: 'cv' },
  { id: 'mod_cv_out', label: 'MOD CV', module: 'mult', dir: 'out', signal: 'cv' },
  { id: 'mult_1', label: 'M1', module: 'mult', dir: 'bidir', signal: 'any' },
  { id: 'mult_2', label: 'M2', module: 'mult', dir: 'bidir', signal: 'any' },
  { id: 'mult_3', label: 'M3', module: 'mult', dir: 'bidir', signal: 'any' },
  { id: 'mult_4', label: 'M4', module: 'mult', dir: 'bidir', signal: 'any' },

  // --- NOISE ---
  { id: 'noise_out', label: 'NOISE', module: 'noise', dir: 'out', signal: 'any' },

  // --- VOLTAGE PROCESSORS ---
  { id: 'vp1_in1', label: 'IN 1', module: 'vp', dir: 'in', signal: 'any' },
  { id: 'vp1_in2', label: 'IN 2', module: 'vp', dir: 'in', signal: 'any' },
  { id: 'vp1_in3', label: '-10V', module: 'vp', dir: 'in', signal: 'any', normalledFrom: '-10V REF' },
  { id: 'vp1_out', label: 'VP1 OUT', module: 'vp', dir: 'out', signal: 'any' },
  { id: 'vp2_in1', label: '+10V', module: 'vp', dir: 'in', signal: 'any', normalledFrom: '+10V REF' },
  { id: 'vp2_in2', label: 'IN 2', module: 'vp', dir: 'in', signal: 'any' },
  { id: 'vp2_out', label: 'VP2 OUT', module: 'vp', dir: 'out', signal: 'any' },
  { id: 'lag_in', label: 'LAG IN', module: 'vp', dir: 'in', signal: 'any', normalledFrom: 'ENV FOL' },
  { id: 'lag_out', label: 'LAG OUT', module: 'vp', dir: 'out', signal: 'any' },

  // --- SAMPLE & HOLD + INTERNAL CLOCK ---
  { id: 'sh_in', label: 'NOISE GEN', module: 'sh', dir: 'in', signal: 'any', normalledFrom: 'NOISE OUT' },
  { id: 'clk_out', label: 'INT CLK', module: 'sh', dir: 'out', signal: 'gate' },
  { id: 'sh_out', label: 'S/H OUT', module: 'sh', dir: 'out', signal: 'cv' },
  { id: 'sh_clk_in', label: 'EXT CLK', module: 'sh', dir: 'in', signal: 'gate', normalledFrom: 'INT CLOCK' },

  // --- ELECTRONIC SWITCH ---
  { id: 'esw_a', label: 'A', module: 'esw', dir: 'bidir', signal: 'any' },
  { id: 'esw_b', label: 'B', module: 'esw', dir: 'bidir', signal: 'any' },
  { id: 'esw_c', label: 'C', module: 'esw', dir: 'bidir', signal: 'any' },
  { id: 'esw_clk_in', label: 'CLK IN', module: 'esw', dir: 'in', signal: 'gate', normalledFrom: 'INT CLOCK' },
] as const;

export type Arp2600mJackId = (typeof ARP2600M_JACK_SPECS)[number]['id'];

export const ARP2600M_JACK_COUNT = ARP2600M_JACK_SPECS.length;

export const JACK_INDEX: Record<Arp2600mJackId, number> = Object.fromEntries(
  ARP2600M_JACK_SPECS.map((spec, idx) => [spec.id, idx]),
) as Record<Arp2600mJackId, number>;

export const JACK_BY_ID: Record<Arp2600mJackId, Arp2600mJackSpec> = Object.fromEntries(
  ARP2600M_JACK_SPECS.map((spec) => [spec.id, spec]),
) as Record<Arp2600mJackId, Arp2600mJackSpec>;

export interface Arp2600mPatchCable {
  readonly id: string;
  readonly from: Arp2600mJackId;
  readonly to: Arp2600mJackId;
  readonly color: string;
}

export const ARP2600M_CABLE_COLORS = [
  { name: 'Steel', hex: '#7aa7e8' },
  { name: 'Amber', hex: '#f4c430' },
  { name: 'Red', hex: '#ef5350' },
  { name: 'Mint', hex: '#3dd6c2' },
  { name: 'Orange', hex: '#ff7a2b' },
  { name: 'White', hex: '#e8edf5' },
] as const;

export function normalizeArp2600mCableEndpoints(
  a: Arp2600mJackId,
  b: Arp2600mJackId,
): [Arp2600mJackId, Arp2600mJackId] | null {
  if (a === b) return null;
  const specA = JACK_BY_ID[a];
  const specB = JACK_BY_ID[b];
  if (specA.dir === 'out' && specB.dir === 'out') return null;
  if (specA.dir === 'in' && specB.dir === 'in') return null;
  if (specA.dir === 'in' || (specB.dir === 'out' && specA.dir === 'bidir')) {
    return [b, a];
  }
  return [a, b];
}
