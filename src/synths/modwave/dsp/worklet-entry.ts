import { SynthEngine } from './engine.ts';
import type { MainToWorkletMessage, WorkletToMainMessage } from '../shared/messages.ts';

declare const sampleRate: number;
declare function registerProcessor(name: string, ctor: new () => AudioWorkletProcessor): void;
declare abstract class AudioWorkletProcessor {
  readonly port: MessagePort;
  abstract process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean;
}

class ModwaveProcessor extends AudioWorkletProcessor {
  private readonly engine = new SynthEngine(sampleRate);
  private samplesSinceTelemetry = 0;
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
        case 'noteOn':
          this.engine.noteOn(msg.midi, msg.velocity);
          break;
        case 'noteOff':
          this.engine.noteOff(msg.midi);
          break;
        case 'allNotesOff':
          this.engine.allNotesOff();
          break;
        case 'panic':
          this.engine.panic();
          break;
        case 'pitchBend':
          this.engine.setPitchBend(msg.bipolar);
          break;
        case 'modWheel':
          this.engine.setModWheel(msg.norm);
          break;
        case 'sustain':
          this.engine.setSustain(msg.down);
          break;
        case 'kaoss':
          this.engine.setKaoss(msg.x, msg.y, msg.vx, msg.vy, msg.triggerImpulse);
          break;
        case 'motionLane':
          this.engine.setMotionLane(msg.lane, msg.steps);
          break;
        case 'motionLanes':
          this.engine.setMotionLanes(msg.lanes);
          break;
      }
    };
  }

  override process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const channels = outputs[0];
    const left = channels?.[0];
    const right = channels?.[1];
    if (left && right) {
      this.engine.processBlock(left, right);
      this.samplesSinceTelemetry += left.length;
    } else if (left) {
      left.fill(0);
      this.samplesSinceTelemetry += left.length;
    }

    if (this.samplesSinceTelemetry >= this.telemetryInterval) {
      this.samplesSinceTelemetry = 0;
      const t = this.engine.getTelemetry();
      const frame: WorkletToMainMessage = {
        type: 'telemetry',
        peak: t.peak,
        rms: t.rms,
        activeVoices: t.activeVoices,
        kaossX: t.kaossX,
        kaossY: t.kaossY,
        kaossBounceFlash: t.kaossBounceFlash,
        motionStep: t.motionStep,
      };
      this.port.postMessage(frame);
    }
    return true;
  }
}

registerProcessor('modwave-processor', ModwaveProcessor);
