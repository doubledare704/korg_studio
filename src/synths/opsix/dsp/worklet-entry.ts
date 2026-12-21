import { SynthEngine } from './engine.ts';
import type { MainToWorkletMessage, TelemetryFrame } from '../shared/messages.ts';

declare const sampleRate: number;
declare function registerProcessor(name: string, ctor: new () => AudioWorkletProcessor): void;
declare abstract class AudioWorkletProcessor {
  readonly port: MessagePort;
  abstract process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean;
}

class OpsixProcessor extends AudioWorkletProcessor {
  private readonly engine = new SynthEngine(sampleRate);
  private readonly telemetryInterval = Math.max(512, Math.round(sampleRate / 25));
  private samplesSinceTelemetry = 0;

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
        case 'operator':
          this.engine.setOperator(msg.opIndex, msg.config);
          break;
        case 'operators':
          this.engine.setOperators(msg.ops);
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
      this.samplesSinceTelemetry += left.length;
      if (this.samplesSinceTelemetry >= this.telemetryInterval) {
        this.samplesSinceTelemetry = 0;
        const t = this.engine.getTelemetry();
        const frame: TelemetryFrame = {
          type: 'telemetry',
          peakL: t.peakL,
          peakR: t.peakR,
          activeVoices: t.activeVoices,
          opLevels: [
            t.opLevels[0] ?? 0,
            t.opLevels[1] ?? 0,
            t.opLevels[2] ?? 0,
            t.opLevels[3] ?? 0,
            t.opLevels[4] ?? 0,
            t.opLevels[5] ?? 0,
          ],
          algorithm: t.algorithm,
        };
        this.port.postMessage(frame);
      }
    } else if (left) {
      left.fill(0);
    }
    return true;
  }
}

registerProcessor('opsix-processor', OpsixProcessor);
