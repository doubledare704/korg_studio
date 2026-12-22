import type { MainToWorkletMessage } from '../shared/messages.ts';
import { Arp2600Engine } from './arp2600-engine.ts';

// Minimal module-scoped AudioWorkletGlobalScope declarations (zero DOM/global conflicts)
declare const sampleRate: number;
declare function registerProcessor(
  name: string,
  processorCtor: new () => AudioWorkletProcessor,
): void;
declare abstract class AudioWorkletProcessor {
  readonly port: MessagePort;
  constructor();
  abstract process(
    inputs: Float32Array[][],
    outputs: Float32Array[][],
    parameters: Record<string, Float32Array>,
  ): boolean;
}

class Arp2600Processor extends AudioWorkletProcessor {
  private readonly engine: Arp2600Engine;
  private readonly telemetryIntervalSamples: number;
  private samplesSinceTelemetry = 0;
  private readonly scratchL = new Float32Array(128);
  private readonly scratchR = new Float32Array(128);

  constructor() {
    super();
    const sr = typeof sampleRate === 'number' && sampleRate > 0 ? sampleRate : 48000;
    this.engine = new Arp2600Engine(sr);
    this.telemetryIntervalSamples = Math.max(128, Math.round(sr / 25)); // ~25 Hz

    this.port.onmessage = (event: MessageEvent<MainToWorkletMessage>) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;
      switch (msg.type) {
        case 'param':
          this.engine.setParam(msg.id, msg.value);
          break;
        case 'params':
          this.engine.setParams(msg.state);
          break;
        case 'cables':
          this.engine.setCables(msg.cables);
          break;
        case 'noteOn':
          this.engine.noteOn(msg.midi, msg.velocity);
          break;
        case 'noteOff':
          this.engine.noteOff(msg.midi);
          break;
        case 'allNotesOff':
          this.engine.allNotesOff();
          break;
        case 'manualGate':
          this.engine.setManualGate(msg.down);
          break;
        case 'arpHold':
          // Arpeggiator drives individual noteOn/noteOff events from main thread.
          break;
        case 'panic':
          this.engine.panic();
          break;
      }
    };
  }

  public override process(
    inputs: Float32Array[][],
    outputs: Float32Array[][],
    _parameters: Record<string, Float32Array>,
  ): boolean {
    const outChannels = outputs[0];
    if (!outChannels || outChannels.length === 0) return true;

    const outL = outChannels[0];
    if (!outL) return true;
    const outR = outChannels[1] ?? (outL.length === this.scratchR.length ? this.scratchR : outL);
    const numSamples = outL.length;

    const inChannels = inputs[0];
    const extIn = inChannels && inChannels[0] ? inChannels[0] : null;

    if (outL.length === numSamples && outR.length === numSamples) {
      this.engine.processBlock(extIn, outL, outR, numSamples);
    } else if (numSamples <= this.scratchL.length) {
      this.engine.processBlock(extIn, this.scratchL, this.scratchR, numSamples);
      outL.set(this.scratchL.subarray(0, numSamples));
    }

    this.samplesSinceTelemetry += numSamples;
    if (this.samplesSinceTelemetry >= this.telemetryIntervalSamples) {
      this.samplesSinceTelemetry -= this.telemetryIntervalSamples;
      this.port.postMessage(this.engine.getTelemetry());
    }

    return true;
  }
}

registerProcessor('arp2600-processor', Arp2600Processor);
