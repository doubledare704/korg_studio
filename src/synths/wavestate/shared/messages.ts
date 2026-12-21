import type {
  LaneConfig,
  LaneName,
  LayerConfig,
  ParamId,
  ParamState,
  WavestateLanes,
  WavestateLayers,
} from './params.ts';

export interface TelemetryFrame {
  readonly type: 'telemetry';
  readonly peak: number;
  readonly rms: number;
  readonly activeVoices: number;
  readonly vectorX: number;
  readonly vectorY: number;
  readonly stepTiming: number;
  readonly stepSample: number;
  readonly stepPitch: number;
  readonly stepShape: number;
  readonly stepGate: number;
  readonly stepMod: number;
}

export type MainToWorkletMessage =
  | { type: 'param'; id: ParamId; value: number }
  | { type: 'params'; state: ParamState }
  | { type: 'lane'; name: LaneName; config: LaneConfig }
  | { type: 'lanes'; lanes: WavestateLanes }
  | { type: 'layer'; index: number; config: LayerConfig }
  | { type: 'layers'; layers: WavestateLayers }
  | { type: 'vector'; x: number; y: number }
  | { type: 'noteOn'; midi: number; velocity: number }
  | { type: 'noteOff'; midi: number }
  | { type: 'allNotesOff' }
  | { type: 'pitchBend'; value: number }
  | { type: 'modWheel'; value: number }
  | { type: 'sustain'; down: boolean }
  | { type: 'panic' };

export type WorkletToMainMessage = TelemetryFrame;
