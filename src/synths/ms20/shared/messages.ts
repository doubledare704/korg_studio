import type { Ms20ParamId, Ms20ParamState } from './params.ts';
import type { Ms20PatchCable } from './patch-spec.ts';

export interface Ms20TelemetryFrame {
  readonly type: 'telemetry';
  readonly peak: number;
  readonly mgOn: boolean;
  readonly eg1Level: number;
  readonly eg2Level: number;
  readonly espPeak: boolean;
  readonly espTrig: boolean;
  readonly gateOn: boolean;
  readonly activeNotes: number;
}

export type Ms20MainToWorkletMessage =
  | { type: 'param'; id: Ms20ParamId; value: number }
  | { type: 'params'; state: Ms20ParamState }
  | { type: 'cables'; cables: Ms20PatchCable[] }
  | { type: 'noteOn'; midi: number; velocity: number }
  | { type: 'noteOff'; midi: number }
  | { type: 'allNotesOff' }
  | { type: 'momentary'; down: boolean }
  | { type: 'panic' };

export type Ms20WorkletToMainMessage = Ms20TelemetryFrame;
