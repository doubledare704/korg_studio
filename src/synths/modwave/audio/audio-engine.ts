import workletUrl from '../dsp/worklet-entry.ts?worker&url';
import { clampParam, createDefaultParams, type ParamId, type ParamState } from '../shared/params.ts';
import {
  createDefaultMotionLanes,
  type MainToWorkletMessage,
  type ModwaveTelemetryFrame,
  type MotionLaneId,
  type MotionLanes,
  type WorkletToMainMessage,
} from '../shared/messages.ts';

export type TelemetryListener = (frame: ModwaveTelemetryFrame) => void;

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private node: AudioWorkletNode | null = null;
  private analyserL: AnalyserNode | null = null;
  private analyserR: AnalyserNode | null = null;
  private splitter: ChannelSplitterNode | null = null;
  private initializing: Promise<void> | null = null;
  private disposed = false;

  private params: ParamState = createDefaultParams();
  private lanes: MotionLanes = createDefaultMotionLanes();
  private telemetryListeners = new Set<TelemetryListener>();
  private lastTelemetry: ModwaveTelemetryFrame = {
    type: 'telemetry',
    peak: 0,
    rms: 0,
    activeVoices: 0,
    kaossX: 0.5,
    kaossY: 0.55,
    kaossBounceFlash: 0,
    motionStep: 0,
  };

  public isRunning(): boolean {
    return this.ctx?.state === 'running';
  }

  public getState(): AudioContextState | 'idle' {
    return this.ctx?.state ?? 'idle';
  }

  public getLastTelemetry(): ModwaveTelemetryFrame {
    return this.lastTelemetry;
  }

  public onTelemetry(listener: TelemetryListener): () => void {
    this.telemetryListeners.add(listener);
    return () => {
      this.telemetryListeners.delete(listener);
    };
  }

  public getScopeData(leftOut: Float32Array<ArrayBuffer>, rightOut: Float32Array<ArrayBuffer>): boolean {
    if (!this.analyserL || !this.analyserR) {
      leftOut.fill(0);
      rightOut.fill(0);
      return false;
    }
    this.analyserL.getFloatTimeDomainData(leftOut);
    this.analyserR.getFloatTimeDomainData(rightOut);
    return true;
  }

  public async start(): Promise<void> {
    if (this.disposed) return;
    if (!this.initializing) {
      const pending = this.initialize();
      this.initializing = pending;
      void pending.catch(() => {
        if (this.initializing === pending) this.initializing = null;
      });
    }
    await this.initializing;
    const ctx = this.ctx;
    if (!this.disposed && ctx?.state === 'suspended') {
      await ctx.resume();
    }
  }

  public async suspend(): Promise<void> {
    if (this.ctx && this.ctx.state === 'running') {
      await this.ctx.suspend();
    }
  }

  private async initialize(): Promise<void> {
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    this.ctx = ctx;
    try {
      await ctx.audioWorklet.addModule(workletUrl);
      if (this.disposed || this.ctx !== ctx) return;

      const node = new AudioWorkletNode(ctx, 'modwave-processor', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        channelCount: 1,
        channelCountMode: 'explicit',
      });

      const splitter = ctx.createChannelSplitter(2);
      const analyserL = ctx.createAnalyser();
      const analyserR = ctx.createAnalyser();
      analyserL.fftSize = 1024;
      analyserR.fftSize = 1024;
      analyserL.smoothingTimeConstant = 0;
      analyserR.smoothingTimeConstant = 0;

      node.connect(ctx.destination);
      node.connect(splitter);
      splitter.connect(analyserL, 0);
      splitter.connect(analyserR, 1);

      node.port.onmessage = (event: MessageEvent<WorkletToMainMessage>) => {
        const msg = event.data;
        if (!msg || typeof msg !== 'object' || msg.type !== 'telemetry') return;
        this.lastTelemetry = msg;
        for (const fn of this.telemetryListeners) fn(msg);
      };

      this.node = node;
      this.splitter = splitter;
      this.analyserL = analyserL;
      this.analyserR = analyserR;

      this.post({ type: 'params', state: { ...this.params } });
      this.post({
        type: 'motionLanes',
        lanes: {
          pitch: [...this.lanes.pitch],
          shape: [...this.lanes.shape],
          mod: [...this.lanes.mod],
        },
      });
    } catch (error) {
      if (this.ctx === ctx) this.ctx = null;
      void ctx.close().catch(() => {});
      throw error;
    }
  }

  private post(message: MainToWorkletMessage): void {
    if (!this.disposed) this.node?.port.postMessage(message);
  }

  public setParam(id: ParamId, value: number): void {
    const v = clampParam(id, value);
    this.params[id] = v;
    this.post({ type: 'param', id, value: v });
  }

  public setParams(state: ParamState): void {
    const next = createDefaultParams();
    for (const id of Object.keys(next) as ParamId[]) {
      next[id] = clampParam(id, state[id]);
    }
    this.params = next;
    this.post({ type: 'params', state: { ...next } });
  }

  public setKaoss(x: number, y: number, vx?: number, vy?: number, triggerImpulse = false): void {
    this.post({ type: 'kaoss', x, y, vx, vy, triggerImpulse });
  }

  public setMotionLane(lane: MotionLaneId, steps: readonly number[]): void {
    const copy = steps.slice(0, 16);
    while (copy.length < 16) copy.push(0);
    this.lanes[lane] = copy;
    this.post({ type: 'motionLane', lane, steps: copy });
  }

  public setMotionLanes(lanes: MotionLanes): void {
    this.lanes = {
      pitch: lanes.pitch.slice(0, 16),
      shape: lanes.shape.slice(0, 16),
      mod: lanes.mod.slice(0, 16),
    };
    this.post({
      type: 'motionLanes',
      lanes: {
        pitch: [...this.lanes.pitch],
        shape: [...this.lanes.shape],
        mod: [...this.lanes.mod],
      },
    });
  }

  public setPitchBend(bipolar: number): void {
    if (Number.isFinite(bipolar)) this.post({ type: 'pitchBend', bipolar: Math.max(-1, Math.min(1, bipolar)) });
  }

  public setModWheel(norm: number): void {
    if (Number.isFinite(norm)) this.post({ type: 'modWheel', norm: Math.max(0, Math.min(1, norm)) });
  }

  public setSustain(down: boolean): void {
    this.post({ type: 'sustain', down });
  }

  public noteOn(midi: number, velocity = 0.8): void {
    if (Number.isFinite(midi) && Number.isFinite(velocity)) {
      this.post({
        type: 'noteOn',
        midi: Math.max(0, Math.min(127, Math.round(midi))),
        velocity: Math.max(0, Math.min(1, velocity)),
      });
    }
  }

  public noteOff(midi: number): void {
    if (Number.isFinite(midi)) {
      this.post({ type: 'noteOff', midi: Math.max(0, Math.min(127, Math.round(midi))) });
    }
  }

  public allNotesOff(): void {
    this.post({ type: 'allNotesOff' });
  }

  public panic(): void {
    this.post({ type: 'panic' });
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.telemetryListeners.clear();
    if (this.node) {
      this.node.port.onmessage = null;
      this.node.disconnect();
      this.node = null;
    }
    this.splitter?.disconnect();
    this.splitter = null;
    this.analyserL?.disconnect();
    this.analyserL = null;
    this.analyserR?.disconnect();
    this.analyserR = null;
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx) void ctx.close().catch(() => {});
  }
}
