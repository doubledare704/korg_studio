import { SynthEngine } from './engine.ts';
import type { MainToWorkletMessage, TelemetryFrame } from '../shared/messages.ts';

declare const sampleRate: number;
declare function registerProcessor(name: string, ctor: new () => AudioWorkletProcessor): void;
declare abstract class AudioWorkletProcessor {
  readonly port: MessagePort;
  abstract process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean;
}

class WavestateProcessor extends AudioWorkletProcessor {
  private readonly engine = new SynthEngine(sampleRate);
  private telemetryCounter = 0;
  private readonly telemetryInterval = Math.max(512, Math.round(sampleRate / 25));

  constructor() {
    super();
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
        case 'lane':
          this.engine.setLane(msg.name, msg.config);
          break;
        case 'lanes':
          this.engine.setLanes(msg.lanes);
          break;
        case 'layer':
          this.engine.setLayer(msg.index, msg.config);
          break;
        case 'layers':
          this.engine.setLayers(msg.layers);
          break;
        case 'vector':
          this.engine.setVector(msg.x, msg.y);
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
        case 'pitchBend':
          this.engine.setPitchBend(msg.value);
          break;
        case 'modWheel':
          this.engine.setModWheel(msg.value);
          break;
        case 'sustain':
          this.engine.setSustain(msg.down);
          break;
        case 'panic':
          this.engine.panic();
          break;
      }
    };
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const channels = outputs[0];
    const left = channels?.[0];
    const right = channels?.[1];
    if (left && right) {
      this.engine.processBlock(left, right);
      this.telemetryCounter += left.length;
      if (this.telemetryCounter >= this.telemetryInterval) {
        this.telemetryCounter = 0;
        const t = this.engine.getTelemetry();
        const frame: TelemetryFrame = {
          type: 'telemetry',
          peak: t.peak,
          rms: t.rms,
          activeVoices: t.activeVoices,
          vectorX: t.vectorX,
          vectorY: t.vectorY,
          stepTiming: t.stepTiming,
          stepSample: t.stepSample,
          stepPitch: t.stepPitch,
          stepShape: t.stepShape,
          stepGate: t.stepGate,
          stepMod: t.stepMod,
        };
        this.port.postMessage(frame);
      }
    } else if (left) {
      left.fill(0);
    }
    return true;
  }
}

registerProcessor('wavestate-processor', WavestateProcessor);
