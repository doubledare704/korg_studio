import type { ModuleId } from './params.ts';

export type JackDirection = 'out' | 'in' | 'bidir';
export type SignalKind = 'audio' | 'cv' | 'gate' | 'any';

export interface JackSpec {
  readonly id: JackId;
  readonly label: string;
  readonly module: ModuleId;
  readonly dir: JackDirection;
  readonly signal: SignalKind;
  /** Default internal normalled source shown on the ARP 2600 silkscreen. */
  readonly normalledFrom?: string;
}

export const JACK_SPECS = [
  // --- VCO 1 ---
  { id: 'vco1_cv', label: 'KYBD CV', module: 'vco1', dir: 'in', signal: 'cv', normalledFrom: 'KYBD CV (LOW)' },
  { id: 'vco1_fm_sh', label: 'S/H', module: 'vco1', dir: 'in', signal: 'cv', normalledFrom: 'S/H OUT' },
  { id: 'vco1_fm_adsr', label: 'ADSR', module: 'vco1', dir: 'in', signal: 'cv', normalledFrom: 'ADSR OUT' },
  { id: 'vco1_fm_vco2', label: 'VCO-2', module: 'vco1', dir: 'in', signal: 'any', normalledFrom: 'VCO-2 SINE' },
  { id: 'vco1_saw', label: 'SAW', module: 'vco1', dir: 'out', signal: 'audio' },
  { id: 'vco1_sq', label: 'SQR', module: 'vco1', dir: 'out', signal: 'audio' },

  // --- VCO 2 ---
  { id: 'vco2_cv', label: 'KYBD CV', module: 'vco2', dir: 'in', signal: 'cv', normalledFrom: 'KYBD CV (HIGH)' },
  { id: 'vco2_fm_sh', label: 'S/H', module: 'vco2', dir: 'in', signal: 'cv', normalledFrom: 'S/H OUT' },
  { id: 'vco2_fm_adsr', label: 'ADSR', module: 'vco2', dir: 'in', signal: 'cv', normalledFrom: 'ADSR OUT' },
  { id: 'vco2_fm_vco1', label: 'VCO-1', module: 'vco2', dir: 'in', signal: 'any', normalledFrom: 'VCO-1 SQR' },
  { id: 'vco2_pwm', label: 'PWM', module: 'vco2', dir: 'in', signal: 'cv', normalledFrom: 'ADSR OUT' },
  { id: 'vco2_sine', label: 'SINE', module: 'vco2', dir: 'out', signal: 'audio' },
  { id: 'vco2_saw', label: 'SAW', module: 'vco2', dir: 'out', signal: 'audio' },
  { id: 'vco2_tri', label: 'TRI', module: 'vco2', dir: 'out', signal: 'audio' },
  { id: 'vco2_pulse', label: 'PULSE', module: 'vco2', dir: 'out', signal: 'audio' },

  // --- VCO 3 ---
  { id: 'vco3_cv', label: 'KYBD CV', module: 'vco3', dir: 'in', signal: 'cv', normalledFrom: 'KYBD CV (HIGH)' },
  { id: 'vco3_fm_sh', label: 'S/H', module: 'vco3', dir: 'in', signal: 'cv', normalledFrom: 'S/H OUT' },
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
  { id: 'vcf_cv_kbd', label: 'KYBD', module: 'vcf', dir: 'in', signal: 'cv', normalledFrom: 'KYBD CV' },
  { id: 'vcf_cv_adsr', label: 'ADSR', module: 'vcf', dir: 'in', signal: 'cv', normalledFrom: 'ADSR OUT' },
  { id: 'vcf_cv_vco2', label: 'VCO-2', module: 'vcf', dir: 'in', signal: 'any', normalledFrom: 'VCO-2 SINE' },
  { id: 'vcf_out', label: 'VCF OUT', module: 'vcf', dir: 'out', signal: 'audio' },

  // --- VCA ---
  { id: 'vca_in1', label: 'IN 1', module: 'vca', dir: 'in', signal: 'audio', normalledFrom: 'VCF OUT' },
  { id: 'vca_in2', label: 'IN 2', module: 'vca', dir: 'in', signal: 'audio', normalledFrom: 'RING OUT' },
  { id: 'vca_cv_ar', label: 'AR CV', module: 'vca', dir: 'in', signal: 'cv', normalledFrom: 'AR OUT' },
  { id: 'vca_cv_adsr', label: 'ADSR CV', module: 'vca', dir: 'in', signal: 'cv', normalledFrom: 'ADSR OUT' },
  { id: 'vca_out', label: 'VCA OUT', module: 'vca', dir: 'out', signal: 'audio' },

  // --- MIXER / REVERB / OUT ---
  { id: 'mix_in1', label: 'MIX 1', module: 'mixer', dir: 'in', signal: 'audio', normalledFrom: 'VCF OUT' },
  { id: 'mix_in2', label: 'MIX 2', module: 'mixer', dir: 'in', signal: 'audio', normalledFrom: 'VCA OUT' },
  { id: 'rev_in', label: 'REV IN', module: 'mixer', dir: 'in', signal: 'audio', normalledFrom: 'MIX SUM' },
  { id: 'rev_out', label: 'REV OUT', module: 'mixer', dir: 'out', signal: 'audio' },
  { id: 'left_in', label: 'L IN', module: 'mixer', dir: 'in', signal: 'audio', normalledFrom: 'PAN L + REV L' },
  { id: 'right_in', label: 'R IN', module: 'mixer', dir: 'in', signal: 'audio', normalledFrom: 'PAN R + REV R' },
  { id: 'left_out', label: 'L OUT', module: 'mixer', dir: 'out', signal: 'audio' },
  { id: 'right_out', label: 'R OUT', module: 'mixer', dir: 'out', signal: 'audio' },

  // --- PREAMP & ENVELOPE FOLLOWER ---
  { id: 'pre_in', label: 'PRE IN', module: 'preamp', dir: 'in', signal: 'audio', normalledFrom: 'EXT / TEST' },
  { id: 'pre_out', label: 'PRE OUT', module: 'preamp', dir: 'out', signal: 'audio' },
  { id: 'envfol_out', label: 'ENV FOL', module: 'preamp', dir: 'out', signal: 'cv' },

  // --- RING MODULATOR ---
  { id: 'ring_in1', label: 'IN 1', module: 'ring', dir: 'in', signal: 'any', normalledFrom: 'VCO-1 SAW' },
  { id: 'ring_in2', label: 'IN 2', module: 'ring', dir: 'in', signal: 'any', normalledFrom: 'VCO-2 SINE' },
  { id: 'ring_out', label: 'RM OUT', module: 'ring', dir: 'out', signal: 'any' },

  // --- SAMPLE & HOLD + CLOCK ---
  { id: 'sh_in', label: 'S/H IN', module: 'sh', dir: 'in', signal: 'any', normalledFrom: 'NOISE OUT' },
  { id: 'sh_clk_in', label: 'CLK IN', module: 'sh', dir: 'in', signal: 'gate', normalledFrom: 'INT CLOCK' },
  { id: 'clk_out', label: 'CLK OUT', module: 'sh', dir: 'out', signal: 'gate' },
  { id: 'sh_out', label: 'S/H OUT', module: 'sh', dir: 'out', signal: 'cv' },

  // --- ELECTRONIC SWITCH (BIDIRECTIONAL A / B / C) ---
  { id: 'esw_clk_in', label: 'CLK IN', module: 'esw', dir: 'in', signal: 'gate', normalledFrom: 'INT CLOCK' },
  { id: 'esw_a', label: 'A', module: 'esw', dir: 'bidir', signal: 'any' },
  { id: 'esw_b', label: 'B', module: 'esw', dir: 'bidir', signal: 'any' },
  { id: 'esw_c', label: 'C', module: 'esw', dir: 'bidir', signal: 'any' },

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

  // --- PASSIVE 4-WAY MULTIPLE ---
  { id: 'mult_1', label: 'M1', module: 'mult', dir: 'bidir', signal: 'any' },
  { id: 'mult_2', label: 'M2', module: 'mult', dir: 'bidir', signal: 'any' },
  { id: 'mult_3', label: 'M3', module: 'mult', dir: 'bidir', signal: 'any' },
  { id: 'mult_4', label: 'M4', module: 'mult', dir: 'bidir', signal: 'any' },

  // --- ADSR ---
  { id: 'adsr_gate_in', label: 'GATE IN', module: 'adsr', dir: 'in', signal: 'gate', normalledFrom: 'KYBD GATE' },
  { id: 'adsr_trig_in', label: 'TRIG IN', module: 'adsr', dir: 'in', signal: 'gate', normalledFrom: 'KYBD TRIG' },
  { id: 'adsr_out', label: 'ADSR', module: 'adsr', dir: 'out', signal: 'cv' },

  // --- AR & KEYBOARD BUS ---
  { id: 'ar_gate_in', label: 'GATE IN', module: 'ar', dir: 'in', signal: 'gate', normalledFrom: 'KYBD / CLK' },
  { id: 'ar_out', label: 'AR', module: 'ar', dir: 'out', signal: 'cv' },
  { id: 'kbd_cv_out', label: 'KBD CV', module: 'ar', dir: 'out', signal: 'cv' },
  { id: 'kbd_gate_out', label: 'GATE', module: 'ar', dir: 'out', signal: 'gate' },
  { id: 'kbd_trig_out', label: 'TRIG', module: 'ar', dir: 'out', signal: 'gate' },
] as const;

export type JackId = (typeof JACK_SPECS)[number]['id'];

export const JACK_COUNT = JACK_SPECS.length;

export const JACK_INDEX: Record<JackId, number> = Object.fromEntries(
  JACK_SPECS.map((spec, idx) => [spec.id, idx]),
) as Record<JackId, number>;

export const JACK_BY_ID: Record<JackId, JackSpec> = Object.fromEntries(
  JACK_SPECS.map((spec) => [spec.id, spec]),
) as Record<JackId, JackSpec>;

export interface PatchCable {
  readonly id: string;
  readonly from: JackId;
  readonly to: JackId;
  readonly color: string;
}

export const CABLE_COLORS = [
  { name: 'Orange', hex: '#ff6d1f' },
  { name: 'Yellow', hex: '#f4c430' },
  { name: 'Red', hex: '#e5484d' },
  { name: 'Cyan', hex: '#2ec4b6' },
  { name: 'Blue', hex: '#4a90e2' },
  { name: 'White', hex: '#e8e8ed' },
] as const;

/** Normalize a dragged pair so `from` is always the source/output when connecting out <-> in. */
export function normalizeCableEndpoints(a: JackId, b: JackId): [JackId, JackId] | null {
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
