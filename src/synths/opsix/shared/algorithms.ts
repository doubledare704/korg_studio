// Single source of truth for Korg opsix operator modes, 23 oscillator waveforms,
// per-operator config schema, and all 40 algorithm topologies (1–32 classic DX7
// topologies + 33–40 extended opsix topologies).
//
// Operator numbers inside AlgorithmDef (carriers, edges, feedbackOp, feedbackTarget,
// layout.op) are 1-indexed (1..6) matching hardware silkscreen labels.
// Helper functions accepting `opIndex` are 0-indexed (0..5).

export const OP_COUNT = 6;
export const ALGO_COUNT = 40;

export const OP_MODE_NAMES = [
  'FM',
  'Ring Mod',
  'Filter',
  'Filter FM',
  'Wave Folder',
  'Effect',
] as const;

export const OP_MODE_SHORT = ['FM', 'RM', 'FLT', 'FFM', 'WF', 'FX'] as const;

export const OP_MODE_COUNT = OP_MODE_NAMES.length;

export const OP_WAVE_NAMES = [
  'Sine',
  'Sine 12bit',
  'Sine 8bit',
  'Triangle',
  'Saw',
  'Saw HD',
  'Square',
  'Square HD',
  'Add Saw3',
  'Add Sqr3',
  'Add Tri3',
  'Add 12345',
  'Add 1+2',
  'Add 1+3',
  'Add 1+4',
  'Add 1+5',
  'Add 1+6',
  'Add 1+7',
  'Add 1+8',
  'Noise S/H',
  'Noise White',
  'Noise Pink',
  'Noise Blue',
] as const;

export const OP_WAVE_COUNT = OP_WAVE_NAMES.length;

export type OpRole = 'carrier' | 'modulator' | 'hybrid';

export interface OpConfig {
  mode: number;        // 0..5 (FM, Ring Mod, Filter, Filter FM, Wave Folder, Effect)
  wave: number;        // 0..22 (exact Korg opsix waveform list)
  ratio: number;       // 0.25..16
  fixedMode: 0 | 1;    // 0 = Ratio, 1 = Fixed Hz
  fixedHz: number;     // 1..4000 Hz
  detune: number;      // -100..100 cents
  level: number;       // 0..1
  feedback: number;    // 0..1
  velSens: number;     // 0..1
  attack: number;      // 0.001..5 s
  decay: number;       // 0.005..6 s
  sustain: number;     // 0..1
  release: number;     // 0.01..8 s
  mute: boolean;
}

export interface AlgoLayoutNode {
  readonly op: number; // 1..6
  readonly x: number;  // center X in 0..360 SVG viewBox
  readonly y: number;  // center Y in 0..176 SVG viewBox
}

export interface AlgorithmDef {
  readonly id: number;                                 // 1..40
  readonly name: string;
  readonly carriers: readonly number[];                // 1-indexed op numbers
  readonly edges: readonly (readonly [number, number])[]; // [fromOp, toOp] 1-indexed
  readonly feedbackOp: number;                         // 1-indexed source op
  readonly feedbackTarget?: number;                    // defaults to feedbackOp (self-fb)
  readonly layout: readonly AlgoLayoutNode[];
  readonly evalOrder: readonly number[];               // 0-indexed topological order
  readonly modInputs: readonly (readonly number[])[];  // 0-indexed incoming modulators per op
}

interface RawAlgoDef {
  readonly id: number;
  readonly name: string;
  readonly carriers: readonly number[];
  readonly edges: readonly (readonly [number, number])[];
  readonly feedbackOp: number;
  readonly feedbackTarget?: number;
  readonly layout: readonly AlgoLayoutNode[];
}

function n(op: number, x: number, y: number): AlgoLayoutNode {
  return { op, x, y };
}

// Clean grid coordinates for SVG viewBox="0 0 360 176"
// Rows (top -> bottom): y=28, y=68, y=108, y=148 (carriers sit on bottom row y=148)
const RAW_ALGORITHMS: readonly RawAlgoDef[] = [
  // --- Classic DX7 Topologies 1–32 ---
  {
    id: 1,
    name: 'Classic Stack 4+2',
    carriers: [1, 3],
    edges: [[6, 5], [5, 4], [4, 3], [2, 1]],
    feedbackOp: 6,
    layout: [n(6, 224, 28), n(5, 224, 68), n(4, 224, 108), n(3, 224, 148), n(2, 118, 108), n(1, 118, 148)],
  },
  {
    id: 2,
    name: 'Stack 4+2 (FB 2)',
    carriers: [1, 3],
    edges: [[6, 5], [5, 4], [4, 3], [2, 1]],
    feedbackOp: 2,
    layout: [n(6, 224, 28), n(5, 224, 68), n(4, 224, 108), n(3, 224, 148), n(2, 118, 108), n(1, 118, 148)],
  },
  {
    id: 3,
    name: 'Twin 3-Op Stacks',
    carriers: [1, 4],
    edges: [[6, 5], [5, 4], [3, 2], [2, 1]],
    feedbackOp: 6,
    layout: [n(3, 122, 52), n(2, 122, 100), n(1, 122, 148), n(6, 238, 52), n(5, 238, 100), n(4, 238, 148)],
  },
  {
    id: 4,
    name: 'Twin Stacks X-FB',
    carriers: [1, 4],
    edges: [[6, 5], [5, 4], [3, 2], [2, 1]],
    feedbackOp: 6,
    feedbackTarget: 4,
    layout: [n(3, 122, 52), n(2, 122, 100), n(1, 122, 148), n(6, 238, 52), n(5, 238, 100), n(4, 238, 148)],
  },
  {
    id: 5,
    name: 'Three FM Pairs',
    carriers: [1, 3, 5],
    edges: [[6, 5], [4, 3], [2, 1]],
    feedbackOp: 6,
    layout: [n(2, 86, 82), n(1, 86, 144), n(4, 180, 82), n(3, 180, 144), n(6, 274, 82), n(5, 274, 144)],
  },
  {
    id: 6,
    name: 'Three Pairs X-FB',
    carriers: [1, 3, 5],
    edges: [[6, 5], [4, 3], [2, 1]],
    feedbackOp: 6,
    feedbackTarget: 5,
    layout: [n(2, 86, 82), n(1, 86, 144), n(4, 180, 82), n(3, 180, 144), n(6, 274, 82), n(5, 274, 144)],
  },
  {
    id: 7,
    name: 'Y-Stack + Pair (FB 6)',
    carriers: [1, 3],
    edges: [[6, 5], [5, 3], [4, 3], [2, 1]],
    feedbackOp: 6,
    layout: [n(6, 256, 40), n(5, 256, 92), n(4, 186, 92), n(3, 221, 146), n(2, 102, 92), n(1, 102, 146)],
  },
  {
    id: 8,
    name: 'Y-Stack + Pair (FB 4)',
    carriers: [1, 3],
    edges: [[6, 5], [5, 3], [4, 3], [2, 1]],
    feedbackOp: 4,
    layout: [n(6, 256, 40), n(5, 256, 92), n(4, 186, 92), n(3, 221, 146), n(2, 102, 92), n(1, 102, 146)],
  },
  {
    id: 9,
    name: 'Y-Stack + Pair (FB 2)',
    carriers: [1, 3],
    edges: [[6, 5], [5, 3], [4, 3], [2, 1]],
    feedbackOp: 2,
    layout: [n(6, 256, 40), n(5, 256, 92), n(4, 186, 92), n(3, 221, 146), n(2, 102, 92), n(1, 102, 146)],
  },
  {
    id: 10,
    name: 'Stack 3 + Y-Pair (FB 3)',
    carriers: [1, 4],
    edges: [[3, 2], [2, 1], [6, 4], [5, 4]],
    feedbackOp: 3,
    layout: [n(3, 108, 40), n(2, 108, 92), n(1, 108, 146), n(5, 198, 92), n(6, 272, 92), n(4, 235, 146)],
  },
  {
    id: 11,
    name: 'Stack 3 + Y-Pair (FB 6)',
    carriers: [1, 4],
    edges: [[3, 2], [2, 1], [6, 4], [5, 4]],
    feedbackOp: 6,
    layout: [n(3, 108, 40), n(2, 108, 92), n(1, 108, 146), n(5, 198, 92), n(6, 272, 92), n(4, 235, 146)],
  },
  {
    id: 12,
    name: 'Pair + Tri-Mod (FB 2)',
    carriers: [1, 3],
    edges: [[2, 1], [6, 3], [5, 3], [4, 3]],
    feedbackOp: 2,
    layout: [n(2, 82, 82), n(1, 82, 146), n(4, 166, 82), n(5, 230, 82), n(6, 294, 82), n(3, 230, 146)],
  },
  {
    id: 13,
    name: 'Pair + Tri-Mod (FB 6)',
    carriers: [1, 3],
    edges: [[2, 1], [6, 3], [5, 3], [4, 3]],
    feedbackOp: 6,
    layout: [n(2, 82, 82), n(1, 82, 146), n(4, 166, 82), n(5, 230, 82), n(6, 294, 82), n(3, 230, 146)],
  },
  {
    id: 14,
    name: 'Pair + Fork 2->1 (FB 6)',
    carriers: [1, 3],
    edges: [[2, 1], [6, 4], [5, 4], [4, 3]],
    feedbackOp: 6,
    layout: [n(2, 98, 92), n(1, 98, 146), n(5, 192, 36), n(6, 268, 36), n(4, 230, 92), n(3, 230, 146)],
  },
  {
    id: 15,
    name: 'Pair + Fork 2->1 (FB 2)',
    carriers: [1, 3],
    edges: [[2, 1], [6, 4], [5, 4], [4, 3]],
    feedbackOp: 2,
    layout: [n(2, 98, 92), n(1, 98, 146), n(5, 192, 36), n(6, 268, 36), n(4, 230, 92), n(3, 230, 146)],
  },
  {
    id: 16,
    name: 'Single Trident (FB 6)',
    carriers: [1],
    edges: [[6, 5], [5, 1], [4, 3], [3, 1], [2, 1]],
    feedbackOp: 6,
    layout: [n(4, 180, 36), n(6, 262, 36), n(2, 98, 88), n(3, 180, 88), n(5, 262, 88), n(1, 180, 146)],
  },
  {
    id: 17,
    name: 'Single Trident (FB 2)',
    carriers: [1],
    edges: [[6, 5], [5, 1], [4, 3], [3, 1], [2, 1]],
    feedbackOp: 2,
    layout: [n(4, 180, 36), n(6, 262, 36), n(2, 98, 88), n(3, 180, 88), n(5, 262, 88), n(1, 180, 146)],
  },
  {
    id: 18,
    name: 'Tower + Twin (FB 3)',
    carriers: [1],
    edges: [[6, 5], [5, 4], [4, 1], [3, 1], [2, 1]],
    feedbackOp: 3,
    layout: [n(6, 264, 28), n(5, 264, 66), n(4, 264, 104), n(3, 180, 86), n(2, 96, 86), n(1, 180, 148)],
  },
  {
    id: 19,
    name: 'Fan-Out 6->5,4,3 + Pair',
    carriers: [1, 3, 4, 5],
    edges: [[6, 5], [6, 4], [6, 3], [2, 1]],
    feedbackOp: 6,
    layout: [n(2, 72, 82), n(1, 72, 146), n(6, 224, 62), n(3, 152, 146), n(4, 224, 146), n(5, 296, 146)],
  },
  {
    id: 20,
    name: 'Dual Fan + Y-Pair',
    carriers: [1, 2, 4],
    edges: [[3, 1], [3, 2], [5, 4], [6, 4]],
    feedbackOp: 3,
    layout: [n(3, 114, 68), n(1, 76, 146), n(2, 152, 146), n(5, 222, 68), n(6, 292, 68), n(4, 257, 146)],
  },
  {
    id: 21,
    name: 'Dual Fan-Out Pairs',
    carriers: [1, 2, 4, 5],
    edges: [[3, 1], [3, 2], [6, 4], [6, 5]],
    feedbackOp: 3,
    layout: [n(3, 112, 68), n(1, 74, 146), n(2, 150, 146), n(6, 248, 68), n(4, 210, 146), n(5, 286, 146)],
  },
  {
    id: 22,
    name: 'Fan + Stack + Pair',
    carriers: [1, 3, 4],
    edges: [[6, 5], [5, 4], [6, 3], [2, 1]],
    feedbackOp: 6,
    layout: [n(2, 76, 86), n(1, 76, 146), n(6, 232, 34), n(5, 276, 90), n(3, 176, 146), n(4, 276, 146)],
  },
  {
    id: 23,
    name: 'Solo + Pair + Fan',
    carriers: [1, 2, 4, 5],
    edges: [[3, 2], [6, 4], [6, 5]],
    feedbackOp: 6,
    layout: [n(1, 60, 146), n(3, 126, 72), n(2, 126, 146), n(6, 244, 68), n(4, 206, 146), n(5, 282, 146)],
  },
  {
    id: 24,
    name: 'Twin Solo + Tri-Fan',
    carriers: [1, 2, 3, 4, 5],
    edges: [[6, 3], [6, 4], [6, 5]],
    feedbackOp: 6,
    layout: [n(1, 50, 146), n(2, 108, 146), n(6, 238, 64), n(3, 176, 146), n(4, 238, 146), n(5, 300, 146)],
  },
  {
    id: 25,
    name: 'Triple Solo + Fan',
    carriers: [1, 2, 3, 4, 5],
    edges: [[6, 4], [6, 5]],
    feedbackOp: 6,
    layout: [n(1, 48, 146), n(2, 104, 146), n(3, 160, 146), n(6, 256, 66), n(4, 224, 146), n(5, 290, 146)],
  },
  {
    id: 26,
    name: 'Solo + Pair + Y (FB 6)',
    carriers: [1, 2, 4],
    edges: [[3, 2], [5, 4], [6, 4]],
    feedbackOp: 6,
    layout: [n(1, 62, 146), n(3, 130, 74), n(2, 130, 146), n(5, 212, 74), n(6, 284, 74), n(4, 248, 146)],
  },
  {
    id: 27,
    name: 'Solo + Pair + Y (FB 3)',
    carriers: [1, 2, 4],
    edges: [[3, 2], [5, 4], [6, 4]],
    feedbackOp: 3,
    layout: [n(1, 62, 146), n(3, 130, 74), n(2, 130, 146), n(5, 212, 74), n(6, 284, 74), n(4, 248, 146)],
  },
  {
    id: 28,
    name: 'Solo + Stack 3 + Pair',
    carriers: [1, 3, 6],
    edges: [[2, 1], [5, 4], [4, 3]],
    feedbackOp: 5,
    layout: [n(2, 92, 90), n(1, 92, 146), n(5, 188, 38), n(4, 188, 90), n(3, 188, 146), n(6, 278, 146)],
  },
  {
    id: 29,
    name: 'Twin Solo + 2 Pairs',
    carriers: [1, 2, 3, 5],
    edges: [[4, 3], [6, 5]],
    feedbackOp: 6,
    layout: [n(1, 62, 146), n(2, 126, 146), n(4, 198, 76), n(3, 198, 146), n(6, 278, 76), n(5, 278, 146)],
  },
  {
    id: 30,
    name: 'Tri-Solo + Stack 3',
    carriers: [1, 2, 3, 4],
    edges: [[6, 5], [5, 4]],
    feedbackOp: 6,
    layout: [n(1, 64, 146), n(2, 126, 146), n(3, 188, 146), n(6, 268, 40), n(5, 268, 92), n(4, 268, 146)],
  },
  {
    id: 31,
    name: 'Quad-Solo + FM Pair',
    carriers: [1, 2, 3, 4, 5],
    edges: [[6, 5]],
    feedbackOp: 6,
    layout: [n(1, 52, 146), n(2, 106, 146), n(3, 160, 146), n(4, 214, 146), n(6, 282, 74), n(5, 282, 146)],
  },
  {
    id: 32,
    name: 'Additive Parallel 6',
    carriers: [1, 2, 3, 4, 5, 6],
    edges: [],
    feedbackOp: 6,
    layout: [n(1, 46, 134), n(2, 100, 134), n(3, 154, 134), n(4, 208, 134), n(5, 262, 134), n(6, 316, 134)],
  },

  // --- Extended opsix Topologies 33–40 ---
  {
    id: 33,
    name: 'Full 6-Op Tower',
    carriers: [1],
    edges: [[6, 5], [5, 4], [4, 3], [3, 2], [2, 1]],
    feedbackOp: 6,
    layout: [n(6, 62, 34), n(5, 114, 62), n(4, 166, 90), n(3, 218, 90), n(2, 218, 138), n(1, 128, 146)],
  },
  {
    id: 34,
    name: 'Twin 3-Op Dual-FB',
    carriers: [1, 4],
    edges: [[6, 5], [5, 4], [3, 2], [2, 1]],
    feedbackOp: 6,
    feedbackTarget: 3,
    layout: [n(3, 118, 46), n(2, 118, 96), n(1, 118, 146), n(6, 242, 46), n(5, 242, 96), n(4, 242, 146)],
  },
  {
    id: 35,
    name: 'Diamond Cross-Mod',
    carriers: [1],
    edges: [[6, 5], [6, 4], [5, 3], [4, 3], [5, 2], [4, 2], [3, 1], [2, 1]],
    feedbackOp: 6,
    layout: [n(6, 180, 26), n(5, 116, 66), n(4, 244, 66), n(3, 116, 108), n(2, 244, 108), n(1, 180, 148)],
  },
  {
    id: 36,
    name: 'Double-Cross Matrix',
    carriers: [1, 3, 4],
    edges: [[6, 4], [5, 4], [6, 3], [5, 3], [2, 1]],
    feedbackOp: 6,
    feedbackTarget: 5,
    layout: [n(2, 82, 82), n(1, 82, 146), n(5, 194, 68), n(6, 276, 68), n(3, 194, 146), n(4, 276, 146)],
  },
  {
    id: 37,
    name: 'Cascade Pairs X-FB',
    carriers: [1, 3, 5],
    edges: [[6, 5], [4, 3], [2, 1], [5, 3], [3, 1]],
    feedbackOp: 6,
    feedbackTarget: 2,
    layout: [n(2, 86, 78), n(1, 86, 146), n(4, 180, 78), n(3, 180, 146), n(6, 274, 78), n(5, 274, 146)],
  },
  {
    id: 38,
    name: 'Pyramid 3-2-1',
    carriers: [1],
    edges: [[6, 3], [5, 3], [5, 2], [4, 2], [3, 1], [2, 1]],
    feedbackOp: 6,
    feedbackTarget: 4,
    layout: [n(6, 102, 38), n(5, 180, 38), n(4, 258, 38), n(3, 134, 94), n(2, 226, 94), n(1, 180, 148)],
  },
  {
    id: 39,
    name: 'Quad Cross-Carrier',
    carriers: [1, 3, 5],
    edges: [[6, 5], [4, 3], [2, 1], [6, 3], [4, 1]],
    feedbackOp: 6,
    layout: [n(2, 86, 78), n(1, 86, 146), n(4, 180, 78), n(3, 180, 146), n(6, 274, 78), n(5, 274, 146)],
  },
  {
    id: 40,
    name: 'Ring Cascade FB Loop',
    carriers: [1, 3, 5],
    edges: [[6, 5], [5, 4], [4, 3], [3, 2], [2, 1]],
    feedbackOp: 1,
    feedbackTarget: 6,
    layout: [n(6, 290, 44), n(5, 290, 142), n(4, 212, 44), n(3, 180, 142), n(2, 106, 44), n(1, 70, 142)],
  },
];

function computeEvalOrder(edges: readonly (readonly [number, number])[]): {
  evalOrder: number[];
  modInputs: number[][];
} {
  const modInputs: number[][] = Array.from({ length: OP_COUNT }, () => []);
  const indeg = new Int32Array(OP_COUNT);
  for (const [from, to] of edges) {
    const f = from - 1;
    const t = to - 1;
    if (f >= 0 && f < OP_COUNT && t >= 0 && t < OP_COUNT) {
      modInputs[t]!.push(f);
      indeg[t] = (indeg[t] ?? 0) + 1;
    }
  }
  const order: number[] = [];
  const used = new Uint8Array(OP_COUNT);
  for (let step = 0; step < OP_COUNT; step++) {
    let pick = -1;
    // Prefer higher op numbers first (DX7 convention: 6 -> 5 -> ... -> 1)
    for (let op = OP_COUNT - 1; op >= 0; op--) {
      if (!used[op] && indeg[op] === 0) {
        pick = op;
        break;
      }
    }
    if (pick === -1) {
      for (let op = OP_COUNT - 1; op >= 0; op--) {
        if (!used[op]) {
          pick = op;
          break;
        }
      }
    }
    if (pick === -1) break;
    used[pick] = 1;
    order.push(pick);
    for (const [from, to] of edges) {
      if (from - 1 === pick) {
        indeg[to - 1] = Math.max(0, (indeg[to - 1] ?? 0) - 1);
      }
    }
  }
  return { evalOrder: order, modInputs };
}

export const ALGORITHMS: readonly AlgorithmDef[] = RAW_ALGORITHMS.map((raw) => {
  const { evalOrder, modInputs } = computeEvalOrder(raw.edges);
  return {
    ...raw,
    evalOrder,
    modInputs,
  };
});

export function getAlgorithm(index: number): AlgorithmDef {
  const safe = Math.max(0, Math.min(ALGO_COUNT - 1, Math.round(Number.isFinite(index) ? index : 0)));
  return ALGORITHMS[safe]!;
}

/**
 * Returns the operator role for UI LED coloring:
 * - 'carrier' (Red): sends directly to output only
 * - 'modulator' (Blue): modulates another operator only
 * - 'hybrid' (Purple): both carrier & modulator, or feedback source/target
 */
export function getOpRole(algo: AlgorithmDef, opIndex: number): OpRole {
  const opNum = opIndex + 1;
  const isCarrier = algo.carriers.includes(opNum);
  const isMod = algo.edges.some(([from]) => from === opNum);
  const isFb = algo.feedbackOp === opNum || algo.feedbackTarget === opNum;
  if (isCarrier && (isMod || isFb)) return 'hybrid';
  if (isFb) return 'hybrid';
  if (isCarrier) return 'carrier';
  return 'modulator';
}

/** Non-color accessible badge text paired with the tri-color LED system. */
export function getOpRoleBadge(algo: AlgorithmDef, opIndex: number): string {
  const opNum = opIndex + 1;
  const isCarrier = algo.carriers.includes(opNum);
  const isMod = algo.edges.some(([from]) => from === opNum);
  const isFb = algo.feedbackOp === opNum || algo.feedbackTarget === opNum;
  if (isCarrier && isMod) return 'C+M';
  if (isCarrier && isFb) return 'C·FB';
  if (isCarrier) return 'C';
  if (isFb) return 'M·FB';
  return 'M';
}

export function createDefaultOpConfig(opIndex: number): OpConfig {
  const ratios = [1, 2, 3, 4, 5, 6];
  const levels = [0.78, 0.36, 0.28, 0.24, 0.26, 0.28];
  const feedbacks = [0, 0.16, 0, 0, 0, 0.34];
  const idx = Math.max(0, Math.min(OP_COUNT - 1, opIndex));
  return {
    mode: 0,
    wave: 0,
    ratio: ratios[idx]!,
    fixedMode: 0,
    fixedHz: 440,
    detune: 0,
    level: levels[idx]!,
    feedback: feedbacks[idx]!,
    velSens: idx === 0 ? 0.65 : 0.45,
    attack: 0.008,
    decay: idx % 2 === 0 ? 0.85 : 0.42,
    sustain: idx % 2 === 0 ? 0.72 : 0.38,
    release: 0.45,
    mute: false,
  };
}

export function createDefaultOperators(): OpConfig[] {
  return Array.from({ length: OP_COUNT }, (_, i) => createDefaultOpConfig(i));
}

function clampNum(v: unknown, lo: number, hi: number, fallback: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
  return n < lo ? lo : n > hi ? hi : n;
}

export function clampOpConfig(partial: Partial<OpConfig> | null | undefined, base: OpConfig): OpConfig {
  const src = partial ?? {};
  return {
    mode: Math.round(clampNum(src.mode, 0, OP_MODE_COUNT - 1, base.mode)),
    wave: Math.round(clampNum(src.wave, 0, OP_WAVE_COUNT - 1, base.wave)),
    ratio: Number(clampNum(src.ratio, 0.25, 16, base.ratio).toFixed(4)),
    fixedMode: (clampNum(src.fixedMode, 0, 1, base.fixedMode) >= 0.5 ? 1 : 0),
    fixedHz: Number(clampNum(src.fixedHz, 1, 4000, base.fixedHz).toFixed(2)),
    detune: clampNum(src.detune, -100, 100, base.detune),
    level: clampNum(src.level, 0, 1, base.level),
    feedback: clampNum(src.feedback, 0, 1, base.feedback),
    velSens: clampNum(src.velSens, 0, 1, base.velSens),
    attack: clampNum(src.attack, 0.001, 5, base.attack),
    decay: clampNum(src.decay, 0.005, 6, base.decay),
    sustain: clampNum(src.sustain, 0, 1, base.sustain),
    release: clampNum(src.release, 0.01, 8, base.release),
    mute: typeof src.mute === 'boolean' ? src.mute : base.mute,
  };
}
