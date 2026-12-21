import type { ParamId, ParamState } from './params.ts';

export type MotionLaneId = 'pitch' | 'shape' | 'mod';

export interface MotionLanes {
  pitch: number[]; // 16 values in [-12, +12] semitones
  shape: number[]; // 16 values in [-1, +1] wavetable pos / morph offset
  mod: number[];   // 16 values in [-1, +1] filter cutoff / morph offset
}

export const MOTION_STEP_COUNT = 16;

export function createDefaultMotionLanes(): MotionLanes {
  return {
    pitch: new Array<number>(MOTION_STEP_COUNT).fill(0),
    shape: [0, 0.15, 0.3, 0.45, 0.6, 0.45, 0.3, 0.15, 0, -0.15, -0.3, -0.2, 0.1, 0.35, 0.55, 0.25],
    mod: [0.4, 0.2, 0.65, 0.1, 0.5, 0.3, 0.8, 0.15, 0.35, 0.1, 0.6, 0.25, 0.45, 0.2, 0.75, 0.3],
  };
}

export interface ModwaveTelemetryFrame {
  readonly type: 'telemetry';
  readonly peak: number;
  readonly rms: number;
  readonly activeVoices: number;
  readonly kaossX: number;
  readonly kaossY: number;
  readonly kaossBounceFlash: number;
  readonly motionStep: number;
}

export type MainToWorkletMessage =
  | { type: 'param'; id: ParamId; value: number }
  | { type: 'params'; state: ParamState }
  | { type: 'noteOn'; midi: number; velocity: number }
  | { type: 'noteOff'; midi: number }
  | { type: 'allNotesOff' }
  | { type: 'panic' }
  | { type: 'pitchBend'; bipolar: number }
  | { type: 'modWheel'; norm: number }
  | { type: 'sustain'; down: boolean }
  | { type: 'kaoss'; x: number; y: number; vx?: number; vy?: number; triggerImpulse?: boolean }
  | { type: 'motionLane'; lane: MotionLaneId; steps: readonly number[] }
  | { type: 'motionLanes'; lanes: MotionLanes };

export type WorkletToMainMessage = ModwaveTelemetryFrame;
