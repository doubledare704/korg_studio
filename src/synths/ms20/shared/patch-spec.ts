export type Ms20JackDirection = 'out' | 'in';
export type Ms20SignalKind = 'audio' | 'cv' | 'trig' | 'any';

export type Ms20JackGroup =
  | 'mod'
  | 'audio'
  | 'aux'
  | 'kbd'
  | 'sources'
  | 'eg'
  | 'sh'
  | 'esp';

export interface Ms20JackSpec {
  readonly id: Ms20JackId;
  readonly label: string;
  readonly group: Ms20JackGroup;
  readonly dir: Ms20JackDirection;
  readonly signal: Ms20SignalKind;
  readonly normalledFrom?: string;
}

/** Complete 35-jack Korg MS-20 patchbay specification. */
export const MS20_JACK_SPECS = [
  // --- Mod & Filter Inputs (6) ---
  { id: 'vco12_cv_in', label: 'VCO1+2 CV', group: 'mod', dir: 'in', signal: 'cv', normalledFrom: 'KBD CV' },
  { id: 'vco2_cv_in', label: 'VCO2 CV', group: 'mod', dir: 'in', signal: 'cv', normalledFrom: 'KBD CV' },
  { id: 'freq_in', label: 'FREQ', group: 'mod', dir: 'in', signal: 'any', normalledFrom: 'EG-1 OUT' },
  { id: 'total_ext_in', label: 'TOTAL', group: 'mod', dir: 'in', signal: 'any', normalledFrom: 'MG TRI' },
  { id: 'hpf_cv_in', label: 'HPF CUT', group: 'mod', dir: 'in', signal: 'any', normalledFrom: 'EG-2 OUT' },
  { id: 'lpf_cv_in', label: 'LPF CUT', group: 'mod', dir: 'in', signal: 'any', normalledFrom: 'EG-2 OUT' },

  // --- Audio & Main VCA (3) ---
  { id: 'ext_sig_in', label: 'EXT IN', group: 'audio', dir: 'in', signal: 'audio' },
  { id: 'init_gain_in', label: 'INIT GAIN', group: 'audio', dir: 'in', signal: 'cv', normalledFrom: 'EG-2 OUT' },
  { id: 'main_out', label: 'MAIN OUT', group: 'audio', dir: 'out', signal: 'audio' },

  // --- Auxiliary Patchable VCA (3) ---
  { id: 'aux_vca_cv', label: 'VCA CV', group: 'aux', dir: 'in', signal: 'cv' },
  { id: 'aux_vca_in', label: 'VCA IN', group: 'aux', dir: 'in', signal: 'any' },
  { id: 'aux_vca_out', label: 'VCA OUT', group: 'aux', dir: 'out', signal: 'any' },

  // --- Keyboard, Triggers & Controllers (6) ---
  { id: 'kbd_cv_out', label: 'KBD CV', group: 'kbd', dir: 'out', signal: 'cv' },
  { id: 'kbd_trig_out', label: 'KBD TRIG', group: 'kbd', dir: 'out', signal: 'trig' },
  { id: 'trig_in', label: 'TRIG IN', group: 'kbd', dir: 'in', signal: 'trig', normalledFrom: 'KBD TRIG' },
  { id: 'eg1_trig_in', label: 'EG1 TRIG', group: 'kbd', dir: 'in', signal: 'trig', normalledFrom: 'KBD TRIG' },
  { id: 'wheel_out', label: 'WHEEL', group: 'kbd', dir: 'out', signal: 'cv' },
  { id: 'btn_out', label: 'SW OUT', group: 'kbd', dir: 'out', signal: 'trig' },

  // --- MG & Noise Sources (4) ---
  { id: 'mg_tri_out', label: 'MG TRI', group: 'sources', dir: 'out', signal: 'any' },
  { id: 'mg_rect_out', label: 'MG RECT', group: 'sources', dir: 'out', signal: 'any' },
  { id: 'noise_pink_out', label: 'PINK', group: 'sources', dir: 'out', signal: 'any' },
  { id: 'noise_white_out', label: 'WHITE', group: 'sources', dir: 'out', signal: 'any' },

  // --- Envelope Generators (4) ---
  { id: 'eg1_out', label: 'EG1 OUT', group: 'eg', dir: 'out', signal: 'cv' },
  { id: 'eg1_rev_out', label: 'EG1 REV', group: 'eg', dir: 'out', signal: 'cv' },
  { id: 'eg2_out', label: 'EG2 OUT', group: 'eg', dir: 'out', signal: 'cv' },
  { id: 'eg2_rev_out', label: 'EG2 REV', group: 'eg', dir: 'out', signal: 'cv' },

  // --- Sample & Hold (3) ---
  { id: 'sh_clock_in', label: 'S&H CLK', group: 'sh', dir: 'in', signal: 'trig' },
  { id: 'sh_in', label: 'S&H IN', group: 'sh', dir: 'in', signal: 'any' },
  { id: 'sh_out', label: 'S&H OUT', group: 'sh', dir: 'out', signal: 'cv' },

  // --- External Signal Processor (6) ---
  { id: 'esp_sig_in', label: 'SIG IN', group: 'esp', dir: 'in', signal: 'audio', normalledFrom: 'EXT / TEST' },
  { id: 'esp_amp_out', label: 'AMP OUT', group: 'esp', dir: 'out', signal: 'audio' },
  { id: 'esp_bpf_out', label: 'BPF OUT', group: 'esp', dir: 'out', signal: 'audio' },
  { id: 'esp_fv_out', label: 'F→V CV', group: 'esp', dir: 'out', signal: 'cv' },
  { id: 'esp_env_out', label: 'ENV OUT', group: 'esp', dir: 'out', signal: 'cv' },
  { id: 'esp_trig_out', label: 'TRIG OUT', group: 'esp', dir: 'out', signal: 'trig' },
] as const;

export type Ms20JackId = (typeof MS20_JACK_SPECS)[number]['id'];

export const MS20_JACK_COUNT = MS20_JACK_SPECS.length;

export const MS20_JACK_INDEX: Record<Ms20JackId, number> = Object.fromEntries(
  MS20_JACK_SPECS.map((spec, idx) => [spec.id, idx]),
) as Record<Ms20JackId, number>;

export const MS20_JACK_BY_ID: Record<Ms20JackId, Ms20JackSpec> = Object.fromEntries(
  MS20_JACK_SPECS.map((spec) => [spec.id, spec]),
) as Record<Ms20JackId, Ms20JackSpec>;

export interface Ms20PatchCable {
  readonly id: string;
  readonly from: Ms20JackId;
  readonly to: Ms20JackId;
  readonly color: string;
}

export const MS20_CABLE_COLORS = [
  { name: 'Amber', hex: '#f5a623' },
  { name: 'Red', hex: '#e5484d' },
  { name: 'White', hex: '#e6e8ec' },
  { name: 'Cyan', hex: '#2ec4b6' },
  { name: 'Lime', hex: '#8ac926' },
  { name: 'Blue', hex: '#4a90e2' },
] as const;

export function normalizeMs20CableEndpoints(
  a: Ms20JackId,
  b: Ms20JackId,
): [Ms20JackId, Ms20JackId] | null {
  if (a === b) return null;
  const specA = MS20_JACK_BY_ID[a];
  const specB = MS20_JACK_BY_ID[b];
  if (specA.dir === specB.dir) return null;
  return specA.dir === 'out' ? [a, b] : [b, a];
}
