import workletUrl from '../dsp/worklet-entry.ts?worker&url';
import {
  clampLaneConfig,
  clampLayerConfig,
  clampParam,
  cloneLanes,
  cloneLayers,
  createDefaultLanes,
  createDefaultLayers,
  createDefaultParams,
  type LaneConfig,
  type LaneName,
  type LayerConfig,
  type ParamId,
  type ParamState,
  type WavestateLanes,
  type WavestateLayers,
} from '../shared/params.ts';
import type { MainToWorkletMessage, TelemetryFrame, WorkletToMainMessage } from '../shared/messages.ts';

export type TelemetryListener = (frame: TelemetryFrame) => void;

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private node: AudioWorkletNode | null = null;
  private splitter: ChannelSplitterNode | null = null;
  private analyserL: AnalyserNode | null = null;
  private analyserR: AnalyserNode | null = null;
  private initializing: Promise<void> | null = null;
  private disposed = false;

  private params: ParamState = createDefaultParams();
  private lanes: WavestateLanes = createDefaultLanes();
  private layers: WavestateLayers = createDefaultLayers();
  private telemetryListeners = new Set<TelemetryListener>();

  async start(): Promise<void> {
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

  async suspend(): Promise<void> {
    if (this.disposed || !this.ctx) return;
    if (this.ctx.state === 'running') {
      await this.ctx.suspend();
    }
  }

  isRunning(): boolean {
    return !this.disposed && this.ctx?.state === 'running';
  }

  getSampleRate(): number {
    return this.ctx?.sampleRate ?? 48000;
  }

  onTelemetry(listener: TelemetryListener): () => void {
    this.telemetryListeners.add(listener);
    return () => {
      this.telemetryListeners.delete(listener);
    };
  }

  getScopeData(outL: Float32Array<ArrayBuffer>, outR: Float32Array<ArrayBuffer>): boolean {
    if (!this.analyserL || !this.analyserR || this.disposed) {
      outL.fill(0);
      outR.fill(0);
      return false;
    }
    this.analyserL.getFloatTimeDomainData(outL);
    this.analyserR.getFloatTimeDomainData(outR);
    return true;
  }

  private async initialize(): Promise<void> {
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    this.ctx = ctx;
    try {
      await ctx.audioWorklet.addModule(workletUrl);
      if (this.disposed || this.ctx !== ctx) return;

      const node = new AudioWorkletNode(ctx, 'wavestate-processor', {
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
        if (msg && msg.type === 'telemetry') {
          for (const listener of this.telemetryListeners) {
            listener(msg);
          }
        }
      };

      this.node = node;
      this.splitter = splitter;
      this.analyserL = analyserL;
      this.analyserR = analyserR;

      // Sync complete engine state on startup
      this.post({ type: 'params', state: { ...this.params } });
      this.post({ type: 'lanes', lanes: cloneLanes(this.lanes) });
      this.post({ type: 'layers', layers: cloneLayers(this.layers) });
    } catch (error) {
      if (this.ctx === ctx) this.ctx = null;
      void ctx.close().catch(() => {});
      throw error;
    }
  }

  private post(message: MainToWorkletMessage): void {
    if (!this.disposed) {
      this.node?.port.postMessage(message);
    }
  }

  setParam(id: ParamId, value: number): void {
    const v = clampParam(id, value);
    this.params[id] = v;
    this.post({ type: 'param', id, value: v });
  }

  setParams(state: ParamState): void {
    const next = createDefaultParams();
    for (const id of Object.keys(next) as ParamId[]) {
      next[id] = clampParam(id, state[id]);
    }
    this.params = next;
    this.post({ type: 'params', state: { ...next } });
  }

  setLane(name: LaneName, config: LaneConfig): void {
    const safe = clampLaneConfig(name, config);
    this.lanes[name] = safe;
    this.post({ type: 'lane', name, config: safe });
  }

  setLanes(lanes: WavestateLanes): void {
    const safe: WavestateLanes = {
      timing: clampLaneConfig('timing', lanes.timing),
      sample: clampLaneConfig('sample', lanes.sample),
      pitch: clampLaneConfig('pitch', lanes.pitch),
      shape: clampLaneConfig('shape', lanes.shape),
      gate: clampLaneConfig('gate', lanes.gate),
      stepSeq: clampLaneConfig('stepSeq', lanes.stepSeq),
    };
    this.lanes = safe;
    this.post({ type: 'lanes', lanes: cloneLanes(safe) });
  }

  setLayer(index: number, config: LayerConfig): void {
    if (index < 0 || index >= 4) return;
    const safe = clampLayerConfig(config, this.layers[index]!.instrument);
    this.layers[index] = safe;
    this.post({ type: 'layer', index, config: safe });
  }

  setLayers(layers: WavestateLayers): void {
    const safe: WavestateLayers = [
      clampLayerConfig(layers[0], 0),
      clampLayerConfig(layers[1], 4),
      clampLayerConfig(layers[2], 9),
      clampLayerConfig(layers[3], 15),
    ];
    this.layers = safe;
    this.post({ type: 'layers', layers: cloneLayers(safe) });
  }

  setVector(x: number, y: number): void {
    const cx = Math.max(0, Math.min(1, Number.isFinite(x) ? x : 0.5));
    const cy = Math.max(0, Math.min(1, Number.isFinite(y) ? y : 0.5));
    this.params.vectorX = cx;
    this.params.vectorY = cy;
    this.post({ type: 'vector', x: cx, y: cy });
  }

  noteOn(midi: number, velocity = 0.85): void {
    if (Number.isFinite(midi) && Number.isFinite(velocity)) {
      this.post({
        type: 'noteOn',
        midi: Math.max(0, Math.min(127, Math.round(midi))),
        velocity: Math.max(0.01, Math.min(1, velocity)),
      });
    }
  }

  noteOff(midi: number): void {
    if (Number.isFinite(midi)) {
      this.post({ type: 'noteOff', midi: Math.max(0, Math.min(127, Math.round(midi))) });
    }
  }

  allNotesOff(): void {
    this.post({ type: 'allNotesOff' });
  }

  setPitchBend(value: number): void {
    if (Number.isFinite(value)) {
      this.post({ type: 'pitchBend', value: Math.max(-1, Math.min(1, value)) });
    }
  }

  setModWheel(value: number): void {
    if (Number.isFinite(value)) {
      this.post({ type: 'modWheel', value: Math.max(0, Math.min(1, value)) });
    }
  }

  setSustain(down: boolean): void {
    this.post({ type: 'sustain', down: Boolean(down) });
  }

  panic(): void {
    this.post({ type: 'panic' });
  }

  dispose(): void {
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
    if (ctx) {
      void ctx.close().catch(() => {});
    }
  }
}
