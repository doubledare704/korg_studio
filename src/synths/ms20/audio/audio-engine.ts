import workletUrl from '../dsp/worklet-entry.ts?worker&url';
import type {
  Ms20MainToWorkletMessage,
  Ms20TelemetryFrame,
  Ms20WorkletToMainMessage,
} from '../shared/messages.ts';
import {
  clampMs20Param,
  createDefaultMs20Params,
  type Ms20ParamId,
  type Ms20ParamState,
} from '../shared/params.ts';
import type { Ms20PatchCable } from '../shared/patch-spec.ts';

const WORKLET_PROCESSOR_NAME = 'ms20-processor';
const ANALYSER_FFT_SIZE = 2048;
const OUTPUT_HEADROOM_GAIN = 0.92;

export type Ms20TelemetryListener = (frame: Ms20TelemetryFrame) => void;

export class Ms20AudioEngine {
  private ctx: AudioContext | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private splitterNode: ChannelSplitterNode | null = null;
  private analyserL: AnalyserNode | null = null;
  private analyserR: AnalyserNode | null = null;
  private outputGain: GainNode | null = null;

  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;

  private initPromise: Promise<void> | null = null;
  private disposed = false;

  private latestParams: Ms20ParamState = createDefaultMs20Params();
  private latestCables: Ms20PatchCable[] = [];
  private telemetryListeners = new Set<Ms20TelemetryListener>();

  private readonly scratchL = new Float32Array(ANALYSER_FFT_SIZE);
  private readonly scratchR = new Float32Array(ANALYSER_FFT_SIZE);

  async start(): Promise<void> {
    if (this.disposed) return;

    if (!this.initPromise) {
      this.initPromise = this.initialize().catch((err: unknown) => {
        this.initPromise = null;
        throw err;
      });
    }

    await this.initPromise;

    if (this.ctx && this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
  }

  async suspend(): Promise<void> {
    if (this.ctx && this.ctx.state === 'running') {
      await this.ctx.suspend();
    }
  }

  isRunning(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  getSampleRate(): number {
    return this.ctx?.sampleRate ?? 48_000;
  }

  setParam(id: Ms20ParamId, value: number): void {
    const clamped = clampMs20Param(id, value);
    this.latestParams[id] = clamped;
    this.post({ type: 'param', id, value: clamped });
  }

  setParams(state: Ms20ParamState): void {
    const next = createDefaultMs20Params();
    for (const key of Object.keys(next) as Ms20ParamId[]) {
      next[key] = clampMs20Param(key, state[key]);
    }
    this.latestParams = next;
    this.post({ type: 'params', state: { ...next } });
  }

  setCables(cables: readonly Ms20PatchCable[]): void {
    this.latestCables = cables.map((cable) => ({ ...cable }));
    this.post({ type: 'cables', cables: this.latestCables.map((cable) => ({ ...cable })) });
  }

  noteOn(midi: number, velocity = 0.9): void {
    if (!Number.isFinite(midi)) return;
    const clampedVel = Math.max(0.01, Math.min(1, Number.isFinite(velocity) ? velocity : 0.9));
    this.post({ type: 'noteOn', midi: Math.round(midi), velocity: clampedVel });
  }

  noteOff(midi: number): void {
    if (!Number.isFinite(midi)) return;
    this.post({ type: 'noteOff', midi: Math.round(midi) });
  }

  allNotesOff(): void {
    this.post({ type: 'allNotesOff' });
  }

  setMomentary(down: boolean): void {
    this.post({ type: 'momentary', down });
  }

  panic(): void {
    this.post({ type: 'panic' });
  }

  async setMicEnabled(enabled: boolean): Promise<boolean> {
    if (!enabled) {
      this.disableMic();
      return false;
    }

    if (this.disposed) return false;
    if (this.micStream && this.micSource) return true;

    const mediaDevices = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    if (!mediaDevices || typeof mediaDevices.getUserMedia !== 'function') {
      return false;
    }

    try {
      await this.start();
    } catch {
      return false;
    }

    if (this.disposed || !this.ctx || !this.workletNode) {
      return false;
    }

    try {
      const stream = await mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        video: false,
      });

      if (this.disposed || !this.ctx || !this.workletNode) {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        return false;
      }

      const source = this.ctx.createMediaStreamSource(stream);
      source.connect(this.workletNode, 0, 0);
      this.micStream = stream;
      this.micSource = source;
      return true;
    } catch {
      this.disableMic();
      return false;
    }
  }

  onTelemetry(cb: Ms20TelemetryListener): () => void {
    this.telemetryListeners.add(cb);
    return () => {
      this.telemetryListeners.delete(cb);
    };
  }

  getScopeData(outL: Float32Array, outR: Float32Array): void {
    const lenL = Math.min(outL.length, this.scratchL.length);
    const lenR = Math.min(outR.length, this.scratchR.length);

    if (!this.analyserL || !this.analyserR) {
      outL.fill(0);
      outR.fill(0);
      return;
    }

    this.analyserL.getFloatTimeDomainData(this.scratchL);
    this.analyserR.getFloatTimeDomainData(this.scratchR);

    outL.set(this.scratchL.subarray(0, lenL), 0);
    if (lenL < outL.length) outL.fill(0, lenL);

    outR.set(this.scratchR.subarray(0, lenR), 0);
    if (lenR < outR.length) outR.fill(0, lenR);
  }

  dispose(): void {
    this.disposed = true;
    this.disableMic();
    this.telemetryListeners.clear();

    if (this.workletNode) {
      this.workletNode.port.onmessage = null;
      this.workletNode.disconnect();
      this.workletNode = null;
    }

    this.splitterNode?.disconnect();
    this.splitterNode = null;
    this.analyserL?.disconnect();
    this.analyserL = null;
    this.analyserR?.disconnect();
    this.analyserR = null;
    this.outputGain?.disconnect();
    this.outputGain = null;

    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.initPromise = null;
  }

  private async initialize(): Promise<void> {
    const AudioCtx = globalThis.AudioContext;
    if (typeof AudioCtx !== 'function') {
      throw new Error('Web Audio API is unavailable in this browser.');
    }

    const ctx = new AudioCtx({ latencyHint: 'interactive' });
    this.ctx = ctx;

    await ctx.audioWorklet.addModule(workletUrl);
    if (this.disposed || this.ctx !== ctx) {
      void ctx.close().catch(() => {});
      return;
    }

    const workletNode = new AudioWorkletNode(ctx, WORKLET_PROCESSOR_NAME, {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      channelCount: 1,
      channelCountMode: 'explicit',
    });

    const splitterNode = ctx.createChannelSplitter(2);
    const analyserL = ctx.createAnalyser();
    const analyserR = ctx.createAnalyser();
    const outputGain = ctx.createGain();

    analyserL.fftSize = ANALYSER_FFT_SIZE;
    analyserR.fftSize = ANALYSER_FFT_SIZE;
    analyserL.smoothingTimeConstant = 0.2;
    analyserR.smoothingTimeConstant = 0.2;

    outputGain.gain.value = OUTPUT_HEADROOM_GAIN;

    // Stereo audio path -> safe output gain -> speakers
    workletNode.connect(outputGain);
    outputGain.connect(ctx.destination);

    // Parallel analysis taps (discrete L/R)
    workletNode.connect(splitterNode);
    splitterNode.connect(analyserL, 0);
    splitterNode.connect(analyserR, 1);

    workletNode.port.onmessage = (event: MessageEvent<Ms20WorkletToMainMessage>) => {
      const msg = event.data;
      if (!msg || msg.type !== 'telemetry') return;
      for (const listener of this.telemetryListeners) {
        listener(msg);
      }
    };

    this.workletNode = workletNode;
    this.splitterNode = splitterNode;
    this.analyserL = analyserL;
    this.analyserR = analyserR;
    this.outputGain = outputGain;

    // Replay any params/cables set before the AudioContext started.
    this.post({ type: 'params', state: { ...this.latestParams } });
    this.post({ type: 'cables', cables: this.latestCables.map((cable) => ({ ...cable })) });
  }

  private disableMic(): void {
    if (this.micSource) {
      this.micSource.disconnect();
      this.micSource = null;
    }
    if (this.micStream) {
      for (const track of this.micStream.getTracks()) {
        track.stop();
      }
      this.micStream = null;
    }
  }

  private post(message: Ms20MainToWorkletMessage): void {
    if (!this.workletNode || this.disposed) return;
    this.workletNode.port.postMessage(message);
  }
}
