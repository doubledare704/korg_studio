import type { OpConfig } from './algorithms.ts';
import type { ParamId, ParamState } from './params.ts';

export interface TelemetryFrame {
  readonly type: 'telemetry';
  readonly peakL: number;
  readonly peakR: number;
  readonly activeVoices: number;
  readonly opLevels: readonly number[];
  readonly algorithm: number;
}

export type MainToWorkletMessage =
  | { type: 'param'; id: ParamId; value: number }
  | { type: 'params'; state: ParamState }
  | { type: 'operator'; opIndex: number; config: Partial<OpConfig> }
  | { type: 'operators'; ops: OpConfig[] }
  | { type: 'noteOn'; midi: number; velocity: number }
  | { type: 'noteOff'; midi: number }
  | { type: 'allNotesOff' }
  | { type: 'pitchBend'; value: number }
  | { type: 'modWheel'; value: number }
  | { type: 'sustain'; down: boolean }
  | { type: 'panic' };

export type WorkletToMainMessage = TelemetryFrame;
