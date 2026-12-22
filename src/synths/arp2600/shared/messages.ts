import type { ArpMode } from '../../../shared/messages.ts';
import type { ParamId, ParamState } from './params.ts';
import type { PatchCable } from './patch-spec.ts';

export type { ArpMode };

export interface TelemetryFrame {
  readonly type: 'telemetry';
  readonly peakL: number;
  readonly peakR: number;
  readonly envFolLevel: number;
  readonly clockOn: boolean;
  readonly eswState: 0 | 1; // 0 = C<->A, 1 = C<->B
  readonly gateOn: boolean;
  readonly activeNotes: number;
}

export type MainToWorkletMessage =
  | { type: 'param'; id: ParamId; value: number }
  | { type: 'params'; state: ParamState }
  | { type: 'cables'; cables: PatchCable[] }
  | { type: 'noteOn'; midi: number; velocity: number }
  | { type: 'noteOff'; midi: number }
  | { type: 'allNotesOff' }
  | { type: 'manualGate'; down: boolean }
  | { type: 'arpHold'; activeNotes: number[] }
  | { type: 'panic' };

export type WorkletToMainMessage = TelemetryFrame;
