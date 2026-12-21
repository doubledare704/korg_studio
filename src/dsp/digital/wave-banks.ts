/**
 * Procedural single-cycle wavetable bank generator for independent Korg-inspired
 * digital synthesizers (modwave & wavestate). These are original mathematically
 * generated waveforms — NOT Korg proprietary ROM samples or factory wavetables.
 */
const TAU = Math.PI * 2;
export const TABLE_SIZE = 512;
export const FRAMES_PER_BANK = 16;

function normalizeTable(buf: Float32Array): void {
  let max = 0;
  for (let i = 0; i < buf.length; i++) {
    const a = Math.abs(buf[i]!);
    if (a > max) max = a;
  }
  if (max > 1e-6) {
    const inv = 0.96 / max;
    for (let i = 0; i < buf.length; i++) {
      buf[i] = buf[i]! * inv;
    }
  }
}

export interface WavetableBank {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly frames: readonly Float32Array[]; // length FRAMES_PER_BANK, each TABLE_SIZE
}

function buildBank(
  id: string,
  name: string,
  category: string,
  harmonicFn: (harmonic: number, frameNorm: number) => number,
  maxHarmonic = 32,
): WavetableBank {
  const frames: Float32Array[] = [];
  for (let f = 0; f < FRAMES_PER_BANK; f++) {
    const t = f / (FRAMES_PER_BANK - 1);
    const tbl = new Float32Array(TABLE_SIZE);
    for (let h = 1; h <= maxHarmonic; h++) {
      const amp = harmonicFn(h, t);
      if (Math.abs(amp) < 1e-5) continue;
      // Gentle Gibbs damping at top harmonics to reduce aliasing
      const window = Math.cos(((h - 1) / (maxHarmonic + 1)) * (Math.PI * 0.45));
      const coeff = amp * window;
      for (let i = 0; i < TABLE_SIZE; i++) {
        tbl[i] = tbl[i]! + coeff * Math.sin((i / TABLE_SIZE) * TAU * h);
      }
    }
    normalizeTable(tbl);
    frames.push(tbl);
  }
  return { id, name, category, frames };
}

/**
 * 12 rich procedural wavetable banks (16 frames each = 192 morphed single-cycle shapes)
 * for Korg modwave-inspired wavetable synthesis.
 */
export function createModwaveBanks(): readonly WavetableBank[] {
  return [
    // 0: Analog Sweep (Sine -> Tri -> Saw -> Pulse)
    buildBank('analog-sweep', 'Analog Sweep', 'Classic', (h, t) => {
      if (t < 0.33) {
        const u = t / 0.33;
        const tri = h % 2 === 1 ? ((h % 4 === 1 ? 1 : -1) / (h * h)) : 0;
        return (h === 1 ? 1 - u : 0) + tri * u;
      }
      if (t < 0.67) {
        const u = (t - 0.33) / 0.34;
        const tri = h % 2 === 1 ? ((h % 4 === 1 ? 1 : -1) / (h * h)) : 0;
        const saw = (1 / h) * (h % 2 === 0 ? -1 : 1);
        return tri * (1 - u) + saw * u;
      }
      const u = (t - 0.67) / 0.33;
      const saw = (1 / h) * (h % 2 === 0 ? -1 : 1);
      const pw = Math.sin(Math.PI * h * (0.5 - u * 0.36)) / h;
      return saw * (1 - u) + pw * u;
    }),
    // 1: DW-8000 Echoes (nod to Korg DWGS heritage)
    buildBank('dw-classic', 'DW Classic', 'Heritage', (h, t) => {
      const peak = 1 + t * 9;
      const env = Math.exp(-Math.pow((h - peak) / (1.8 + t * 2.5), 2));
      return (1 / Math.pow(h, 0.55)) * (0.35 + env * 1.1) * (h % 2 === 1 ? 1 : 0.65);
    }),
    // 2: Vocal Formant (Ah -> Eh -> Ee -> Oh -> Oo)
    buildBank('formant-vox', 'Vocal Formant', 'Vocal', (h, t) => {
      const f1 = 3.5 + Math.sin(t * TAU) * 1.8;
      const f2 = 12 - t * 6.5;
      const f3 = 18 + Math.cos(t * Math.PI) * 4;
      const b1 = Math.exp(-Math.pow((h - f1) / 1.4, 2));
      const b2 = 0.72 * Math.exp(-Math.pow((h - f2) / 2.2, 2));
      const b3 = 0.45 * Math.exp(-Math.pow((h - f3) / 2.6, 2));
      return (b1 + b2 + b3 + (h === 1 ? 0.55 : 0)) / Math.pow(h, 0.15);
    }),
    // 3: FM Crystal (evolving glassy sidebands)
    buildBank('fm-crystal', 'FM Crystal', 'Digital', (h, t) => {
      if (h === 1) return 1.0;
      const bell = Math.exp(-Math.pow((h - (2 + t * 14)) / 1.8, 2));
      const upper = h % 3 === 1 || h % 5 === 2 ? 0.55 * t : 0;
      const fifth = h === 3 ? 0.65 * (1 - t * 0.4) : h === 7 ? 0.5 * t : 0;
      return (bell * 0.9 + upper + fifth) / Math.pow(h, 0.35);
    }),
    // 4: Metallic Bell (inharmonic-feeling prime partials)
    buildBank('metal-bell', 'Metal Bell', 'Perc', (h, t) => {
      const isPrimeish = h === 1 || h === 2 || h === 3 || h === 5 || h === 7 || h === 11 || h === 13 || h === 17 || h === 19 || h === 23;
      if (!isPrimeish) return 0;
      return Math.pow(0.84 + t * 0.12, h - 1) * (h === 1 ? 1 : 0.4 + t * 0.65);
    }),
    // 5: Acid PWM (nasal resonant square/comb)
    buildBank('acid-pwm', 'Acid PWM', 'Bass', (h, t) => {
      const duty = 0.08 + t * 0.42;
      const peak = 2 + t * 14;
      const res = 1 + 1.6 * Math.exp(-Math.pow((h - peak) / 1.7, 2));
      return (Math.sin(Math.PI * h * duty) / h) * res;
    }),
    // 6: String Chorus (warm bowed harmonic tilt)
    buildBank('string-warm', 'Warm Strings', 'Pad', (h, t) => {
      const tilt = 0.75 + (1 - t) * 0.55;
      const notch = 1 - 0.55 * Math.exp(-Math.pow((h - (4 + t * 7)) / 1.5, 2));
      return (1 / Math.pow(h, tilt)) * notch;
    }),
    // 7: Brass Horn (brightening lip-buzz spectrum)
    buildBank('brass-horn', 'Brass Horn', 'Brass', (h, t) => {
      const cutoff = 2 + t * 18;
      const lp = 1 / (1 + Math.pow(h / cutoff, 2.2));
      return (1 / Math.pow(h, 0.4)) * lp * (h === 1 ? 0.95 : 1);
    }),
    // 8: Organ Drawbars (additive sine stacks)
    buildBank('organ-bars', 'Organ Bars', 'Keys', (h, t) => {
      const drawbars = [1, 2, 3, 4, 6, 8, 12, 16];
      if (!drawbars.includes(h)) return 0;
      const idx = drawbars.indexOf(h);
      return idx <= 2 ? 0.9 : Math.max(0, Math.sin(t * Math.PI * 1.4 - idx * 0.35) * 0.75 + 0.25);
    }),
    // 9: Sub Growl (aggressive dubstep/neuro harmonic comb)
    buildBank('sub-growl', 'Sub Growl', 'Bass', (h, t) => {
      if (h === 1) return 1.15;
      const f = 3 + Math.sin(t * Math.PI) * 11;
      const comb = 0.5 + 0.5 * Math.cos(h * (0.4 + t * 1.1));
      return comb * Math.exp(-Math.pow((h - f) / 4.2, 2)) * 0.95 + (0.25 / h);
    }),
    // 10: Shimmer Glass (airy high partials over pure sine)
    buildBank('shimmer-glass', 'Shimmer Glass', 'Pad', (h, t) => {
      if (h === 1) return 1;
      if (h === 2) return 0.35 + t * 0.4;
      if (h >= 5 && h <= 24) {
        return Math.exp(-Math.pow((h - (7 + t * 12)) / 2.2, 2)) * (0.35 + t * 0.55) * (h % 2 === 0 ? 0.7 : 1);
      }
      return 0;
    }),
    // 11: Harmonic Stepper (quantized rising overtone series)
    buildBank('harmonic-step', 'Overtone Step', 'Special', (h, t) => {
      const center = 1 + Math.round(t * 15);
      if (h === 1) return 0.75;
      if (h === center || h === center * 2) return 0.95;
      if (Math.abs(h - center) === 1) return 0.38;
      return 0.08 / h;
    }),
  ];
}

/**
 * 16 distinct synthesized sample-character instruments for Korg wavestate-inspired
 * Wave Sequencing 2.0 Sample Lane. Original procedural waveforms — NOT Korg PCM ROM.
 */
export interface WavestateInstrument {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly table: Float32Array;
  readonly attackTable: Float32Array;
  readonly brightness: number;
  readonly noiseBurst: number;
  readonly pitchDecay: number;
  readonly isPerc?: boolean;
}

function makeInst(
  id: string,
  name: string,
  category: string,
  fn: (h: number) => number,
  attackFn: (h: number) => number,
  brightness: number,
  noiseBurst: number,
  pitchDecay: number,
  isPerc = false,
): WavestateInstrument {
  const table = new Float32Array(TABLE_SIZE);
  const attackTable = new Float32Array(TABLE_SIZE);
  for (let h = 1; h <= 36; h++) {
    const a = fn(h);
    const aa = attackFn(h);
    const w = Math.cos(((h - 1) / 38) * Math.PI * 0.45);
    for (let i = 0; i < TABLE_SIZE; i++) {
      const ang = (i / TABLE_SIZE) * TAU * h;
      table[i] = table[i]! + a * w * Math.sin(ang);
      attackTable[i] = attackTable[i]! + aa * w * Math.sin(ang);
    }
  }
  normalizeTable(table);
  normalizeTable(attackTable);
  return { id, name, category, table, attackTable, brightness, noiseBurst, pitchDecay, isPerc };
}

export function createWavestateInstruments(): readonly WavestateInstrument[] {
  return [
    makeInst('warm-strings', 'Warm Strings', 'Pad', (h) => 1 / Math.pow(h, 0.95), (h) => 1 / Math.pow(h, 0.72), 0.7, 0.04, 0),
    makeInst('grand-keys', 'Piano Synth', 'Keys', (h) => (1 / Math.pow(h, 1.35)) * (h % 7 === 0 ? 0.35 : 1), (h) => 1 / Math.pow(h, 0.65), 0.85, 0.14, 0.02),
    makeInst('ep-tine', 'FM Tine EP', 'Keys', (h) => (h === 1 ? 1 : h === 2 ? 0.25 : 0.06 / h), (h) => (h === 1 ? 0.8 : h === 7 ? 0.65 : h === 13 ? 0.35 : 0.12 / h), 0.82, 0.03, 0.015),
    makeInst('brass-ens', 'Brass Ens', 'Brass', (h) => (1 / Math.pow(h, 0.55)) / (1 + Math.pow(h / 10, 2.2)), (h) => 1 / Math.pow(h, 0.45), 0.95, 0.07, 0.04),
    makeInst('vocal-choir', 'Vocal Choir', 'Vocal', (h) => Math.exp(-Math.pow((h - 3) / 1.5, 2)) + 0.55 * Math.exp(-Math.pow((h - 9) / 2, 2)) + (h === 1 ? 0.5 : 0), (h) => 1 / Math.pow(h, 0.9), 0.62, 0.12, 0),
    makeInst('crystal-bell', 'Crystal Bell', 'Bell', (h) => (h === 1 ? 0.9 : h === 4 ? 0.65 : h === 7 ? 0.42 : h === 11 ? 0.28 : 0), (h) => (h === 1 ? 0.5 : h === 4 ? 0.7 : h === 9 ? 0.6 : h === 16 ? 0.5 : h === 23 ? 0.35 : 0), 1.0, 0.06, 0.01),
    makeInst('marimba', 'Wood Marimba', 'Mallet', (h) => (h === 1 ? 1 : h === 4 ? 0.18 : 0), (h) => (h === 1 ? 0.9 : h === 4 ? 0.75 : h === 10 ? 0.32 : 0), 0.72, 0.18, 0.025, true),
    makeInst('pluck-harp', 'Pluck Harp', 'Pluck', (h) => (h % 5 === 0 ? 0.2 : 1) / Math.pow(h, 1.25), (h) => 1 / Math.pow(h, 0.48), 0.92, 0.1, 0.012),
    makeInst('pipe-organ', 'Pipe Organ', 'Keys', (h) => (h === 1 ? 0.95 : h === 2 ? 0.85 : h === 3 ? 0.5 : h === 4 ? 0.7 : h === 6 ? 0.35 : h === 8 ? 0.4 : 0), (h) => 1 / Math.pow(h, 0.75), 0.88, 0.08, 0),
    makeInst('glass-pad', 'Glass Shimmer', 'Pad', (h) => (h === 1 ? 0.9 : h === 3 ? 0.28 : h >= 8 && h <= 18 ? 0.32 * Math.exp(-Math.pow((h - 12) / 3, 2)) : 0), (h) => (h === 1 ? 0.7 : h >= 6 ? 0.45 : 0.1), 0.96, 0.05, 0),
    makeInst('sub-bass', 'Sub Bass', 'Bass', (h) => (h === 1 ? 1 : h === 2 ? 0.42 : h === 3 ? 0.22 : 0), (h) => 1 / Math.pow(h, 0.65), 0.58, 0.04, 0.05),
    makeInst('analog-saw', 'Analog Saw', 'Synth', (h) => (1 / h) * (h % 2 === 0 ? -1 : 1), (h) => (1 / h) * (h % 2 === 0 ? -1 : 1), 1.0, 0.0, 0),
    makeInst('hollow-flute', 'Breath Flute', 'Wind', (h) => (h === 1 ? 1 : h === 2 ? 0.28 : h === 3 ? 0.12 : 0), (h) => (h % 2 === 1 ? 0.8 / h : 0.2 / h), 0.58, 0.26, 0.02),
    makeInst('metal-gong', 'Metal Hit', 'Perc', (h) => (h === 1 ? 0.7 : h === 3 ? 0.65 : h === 7 ? 0.5 : h === 13 ? 0.42 : h === 19 ? 0.38 : h === 29 ? 0.22 : 0), (h) => (h % 2 === 1 ? 0.65 : 0.35), 1.0, 0.25, 0.08, true),
    makeInst('kick-perc', 'Drum Pulse', 'Perc', (h) => (h === 1 ? 1 : h === 2 ? 0.15 : 0), (h) => (h === 1 ? 1 : h === 2 ? 0.5 : 0.25 / h), 0.52, 0.35, 0.9, true),
    makeInst('ocean-air', 'Air Texture', 'Noise', (h) => (h % 3 === 1 ? 0.3 : 0.12) / Math.pow(h, 0.45), (h) => 0.35 / Math.pow(h, 0.35), 0.65, 0.88, 0),
  ];
}

/** Sample a single-cycle table using linear interpolation. */
export function sampleTable(table: Float32Array, phase: number): number {
  const p = phase - Math.floor(phase);
  const idxF = p * TABLE_SIZE;
  const i0 = Math.floor(idxF) & (TABLE_SIZE - 1);
  const i1 = (i0 + 1) & (TABLE_SIZE - 1);
  const frac = idxF - Math.floor(idxF);
  return table[i0]! + (table[i1]! - table[i0]!) * frac;
}

/** Sample a wavetable bank frame with smooth linear frame interpolation. */
export function sampleBank(bank: WavetableBank, framePosNorm: number, phase: number): number {
  const pos = Math.max(0, Math.min(1, framePosNorm)) * (FRAMES_PER_BANK - 1);
  const f0 = Math.floor(pos);
  const f1 = Math.min(FRAMES_PER_BANK - 1, f0 + 1);
  const frac = pos - f0;
  const s0 = sampleTable(bank.frames[f0]!, phase);
  if (frac <= 1e-4 || f0 === f1) return s0;
  const s1 = sampleTable(bank.frames[f1]!, phase);
  return s0 + (s1 - s0) * frac;
}
