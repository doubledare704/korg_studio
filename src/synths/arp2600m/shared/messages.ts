import type { Arp2600mParamId, Arp2600mParamState } from './params.ts';
import type { Arp2600mPatchCable } from './patch-spec.ts';

export interface Arp2600mTelemetryFrame {
  readonly type: 'telemetry';
  readonly peakL: number;
  readonly peakR: number;
  readonly envFolLevel: number;
  readonly clockOn: boolean;
  readonly eswState: 0 | 1; // 0 = C<->A, 1 = C<->B
  readonly gateOn: boolean;
  readonly powerOn: boolean;
  readonly modCv: number;
  readonly activeNotes: number;
}

export type MainToWorkletMessage =
  | { type: 'param'; id: Arp2600mParamId; value: number }
  | { type: 'params'; state: Arp2600mParamState }
  | { type: 'cables'; cables: Arp2600mPatchCable[] }
  | { type: 'noteOn'; midi: number; velocity: number }
  | { type: 'noteOff'; midi: number }
  | { type: 'allNotesOff' }
  | { type: 'manualGate'; down: boolean }
  | { type: 'panic' };

export type WorkletToMainMessage = Arp2600mTelemetryFrame;
