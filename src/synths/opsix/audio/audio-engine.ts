import workletUrl from '../dsp/worklet-entry.ts?worker&url';
import {
  OP_COUNT,
  clampOpConfig,
  createDefaultOperators,
  type OpConfig,
} from '../shared/algorithms.ts';
import {
  OP_LEVEL_IDS,
  OP_RATIO_IDS,
  clampParam,
  createDefaultParams,
  type ParamId,
  type ParamState,
} from '../shared/params.ts';
import type { MainToWorkletMessage, TelemetryFrame, WorkletToMainMessage } from '../shared/messages.ts';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private node: AudioWorkletNode | null = null;
  private splitter: ChannelSplitterNode | null = null;
  private analyserL: AnalyserNode | null = null;
  private analyserR: AnalyserNode | null = null;
  private initializing: Promise<void> | null = null;
  private disposed = false;

  private params: ParamState = createDefaultParams();
  private operators: OpConfig[] = createDefaultOperators();
  private telemetryListeners = new Set<(frame: TelemetryFrame) => void>();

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
    const ctx = this.ctx;
    if (ctx && ctx.state === 'running') {
      await ctx.suspend().catch(() => {});
    }
  }

  isRunning(): boolean {
    return this.ctx?.state === 'running';
  }

  private async initialize(): Promise<void> {
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    this.ctx = ctx;
    try {
      await ctx.audioWorklet.addModule(workletUrl);
      if (this.disposed || this.ctx !== ctx) return;

      const node = new AudioWorkletNode(ctx, 'opsix-processor', {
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
      analyserL.smoothingTimeConstant = 0.72;
      analyserR.smoothingTimeConstant = 0.72;

      node.connect(ctx.destination);
      node.connect(splitter);
      splitter.connect(analyserL, 0);
      splitter.connect(analyserR, 1);

      node.port.onmessage = (event: MessageEvent<WorkletToMainMessage>) => {
        const msg = event.data;
        if (msg && msg.type === 'telemetry') {
          for (const cb of this.telemetryListeners) cb(msg);
        }
      };

      this.node = node;
      this.splitter = splitter;
      this.analyserL = analyserL;
      this.analyserR = analyserR;

      this.post({ type: 'params', state: { ...this.params } });
      this.post({ type: 'operators', ops: this.operators.map((op) => ({ ...op })) });
    } catch (error) {
      if (this.ctx === ctx) this.ctx = null;
      void ctx.close().catch(() => {});
      throw error;
    }
  }

  private post(message: MainToWorkletMessage): void {
    if (!this.disposed) this.node?.port.postMessage(message);
  }

  onTelemetry(listener: (frame: TelemetryFrame) => void): () => void {
    this.telemetryListeners.add(listener);
    return () => {
      this.telemetryListeners.delete(listener);
    };
  }

  getScopeData(outL: Float32Array<ArrayBuffer>, outR: Float32Array<ArrayBuffer>): boolean {
    if (!this.analyserL || !this.analyserR) return false;
    this.analyserL.getFloatTimeDomainData(outL);
    this.analyserR.getFloatTimeDomainData(outR);
    return true;
  }

  getSpectrumData(out: Uint8Array<ArrayBuffer>): boolean {
    if (!this.analyserL) return false;
    this.analyserL.getByteFrequencyData(out);
    return true;
  }

  setParam(id: ParamId, value: number): void {
    const v = clampParam(id, value);
    this.params[id] = v;
    for (let op = 0; op < OP_COUNT; op++) {
      if (id === OP_RATIO_IDS[op]) {
        this.operators[op]!.ratio = v;
        break;
      }
      if (id === OP_LEVEL_IDS[op]) {
        this.operators[op]!.level = v;
        break;
      }
    }
    this.post({ type: 'param', id, value: v });
  }

  setParams(state: ParamState): void {
    const next = createDefaultParams();
    for (const id of Object.keys(next) as ParamId[]) {
      next[id] = clampParam(id, state[id]);
    }
    this.params = next;
    for (let op = 0; op < OP_COUNT; op++) {
      this.operators[op]!.ratio = next[OP_RATIO_IDS[op]!];
      this.operators[op]!.level = next[OP_LEVEL_IDS[op]!];
    }
    this.post({ type: 'params', state: { ...next } });
  }

  setOperator(opIndex: number, partial: Partial<OpConfig>): void {
    const idx = Math.max(0, Math.min(OP_COUNT - 1, Math.round(opIndex)));
    const next = clampOpConfig(partial, this.operators[idx]!);
    this.operators[idx] = next;
    this.params[OP_RATIO_IDS[idx]!] = clampParam(OP_RATIO_IDS[idx]!, next.ratio);
    this.params[OP_LEVEL_IDS[idx]!] = clampParam(OP_LEVEL_IDS[idx]!, next.level);
    this.post({ type: 'operator', opIndex: idx, config: { ...next } });
  }

  setOperators(ops: readonly OpConfig[]): void {
    const nextOps = this.operators.map((base, i) => clampOpConfig(ops[i], base));
    this.operators = nextOps;
    for (let op = 0; op < OP_COUNT; op++) {
      this.params[OP_RATIO_IDS[op]!] = clampParam(OP_RATIO_IDS[op]!, nextOps[op]!.ratio);
      this.params[OP_LEVEL_IDS[op]!] = clampParam(OP_LEVEL_IDS[op]!, nextOps[op]!.level);
    }
    this.post({ type: 'operators', ops: nextOps.map((o) => ({ ...o })) });
  }

  noteOn(midi: number, velocity = 0.82): void {
    if (Number.isFinite(midi) && Number.isFinite(velocity)) {
      this.post({
        type: 'noteOn',
        midi: Math.max(0, Math.min(127, Math.round(midi))),
        velocity: Math.max(0, Math.min(1, velocity)),
      });
    }
  }

  noteOff(midi: number): void {
    if (Number.isFinite(midi)) {
      this.post({
        type: 'noteOff',
        midi: Math.max(0, Math.min(127, Math.round(midi))),
      });
    }
  }

  setPitchBend(bipolar: number): void {
    if (Number.isFinite(bipolar)) {
      this.post({ type: 'pitchBend', value: Math.max(-1, Math.min(1, bipolar)) });
    }
  }

  setModWheel(norm: number): void {
    if (Number.isFinite(norm)) {
      this.post({ type: 'modWheel', value: Math.max(0, Math.min(1, norm)) });
    }
  }

  setSustain(down: boolean): void {
    this.post({ type: 'sustain', down: Boolean(down) });
  }

  allNotesOff(): void {
    this.post({ type: 'allNotesOff' });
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
    this.analyserR?.disconnect();
    this.analyserL = null;
    this.analyserR = null;
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx) void ctx.close().catch(() => {});
  }
}
