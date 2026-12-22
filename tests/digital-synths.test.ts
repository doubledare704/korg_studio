import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import { DigitalMultimodeFilter, DIGITAL_FILTER_COUNT } from '../src/dsp/digital/multimode-filter.ts';
import { ExpAdsrEnvelope } from '../src/dsp/digital/envelope.ts';
import { DigitalLfo } from '../src/dsp/digital/lfo.ts';
import { StereoFxRack } from '../src/dsp/digital/stereo-fx.ts';
import { createModwaveBanks } from '../src/dsp/digital/wave-banks.ts';

import { SynthEngine as Modwave, sampleMorphedWave } from '../src/synths/modwave/dsp/engine.ts';
import { PRESETS as modwavePresets } from '../src/synths/modwave/presets/factory-presets.ts';
import { serializePatch as serializeModwave, parsePatchJson as parseModwave } from '../src/synths/modwave/presets/storage.ts';

import { SynthEngine as Opsix } from '../src/synths/opsix/dsp/engine.ts';
import { PRESETS as opsixPresets } from '../src/synths/opsix/presets/factory-presets.ts';
import { ALGO_COUNT, OP_MODE_COUNT, OP_WAVE_COUNT, createDefaultOpConfig } from '../src/synths/opsix/shared/algorithms.ts';
import { serializePatch as serializeOpsix, parsePatchJson as parseOpsix } from '../src/synths/opsix/presets/storage.ts';

import { SynthEngine as Wavestate } from '../src/synths/wavestate/dsp/engine.ts';
import { PRESETS as wavestatePresets } from '../src/synths/wavestate/presets/factory-presets.ts';
import { quantizeSemitoneToScale } from '../src/synths/wavestate/shared/scales.ts';
import { serializePatch as serializeWavestate, parsePatchJson as parseWavestate } from '../src/synths/wavestate/presets/storage.ts';

type RenderEngine = {
  noteOn(note: number, velocity: number): void;
  noteOff(note: number): void;
  processBlock(left: Float32Array, right: Float32Array): void;
};

function render(engine: RenderEngine, blocks: number): { peak: number; energy: number; stereoDiff: number } {
  const left = new Float32Array(128);
  const right = new Float32Array(128);
  let peak = 0;
  let energy = 0;
  let stereoDiff = 0;
  for (let i = 0; i < blocks; i++) {
    engine.processBlock(left, right);
    for (let j = 0; j < 128; j++) {
      const l = left[j]!;
      const r = right[j]!;
      assert.ok(Number.isFinite(l) && Number.isFinite(r), 'audio output must remain finite');
      peak = Math.max(peak, Math.abs(l), Math.abs(r));
      energy += l * l + r * r;
      stereoDiff += Math.abs(l - r);
    }
  }
  assert.ok(peak <= 0.99, `output peak ${peak} exceeds headroom`);
  return { peak, energy, stereoDiff };
}

describe('Shared digital DSP', () => {
  test('all 11 filter models stay finite and audible', () => {
    for (let mode = 0; mode < DIGITAL_FILTER_COUNT; mode++) {
      const filter = new DigitalMultimodeFilter(48000);
      let energy = 0;
      for (let i = 0; i < 2048; i++) {
        const input = Math.sin((2 * Math.PI * 440 * i) / 48000) * 0.5 + (((i * 73) % 100) / 100 - 0.5) * 0.3;
        const y = filter.process(input, mode, 1200, 0.55);
        assert.ok(Number.isFinite(y), `filter mode ${mode} emitted non-finite output`);
        energy += y * y;
      }
      assert.ok(energy > 0.05, `filter mode ${mode} was too quiet (${energy})`);
    }
  });

  test('ExpAdsrEnvelope, DigitalLfo, and StereoFxRack operate cleanly', () => {
    const env = new ExpAdsrEnvelope(48000);
    env.trigger(false);
    let maxVal = 0;
    for (let i = 0; i < 4000; i++) maxVal = Math.max(maxVal, env.process(0.01, 0.05, 0.5, 0.1));
    assert.ok(maxVal >= 0.99);
    env.release();
    for (let i = 0; i < 16000; i++) env.process(0.01, 0.05, 0.5, 0.1);
    assert.equal(env.isActive(), false);

    const lfo = new DigitalLfo(48000);
    for (let shape = 0; shape < 7; shape++) {
      lfo.reset();
      let minV = Infinity;
      let maxV = -Infinity;
      for (let i = 0; i < 8000; i++) {
        const v = lfo.process(8, shape, 0);
        assert.ok(Number.isFinite(v) && v >= -1.01 && v <= 1.01);
        minV = Math.min(minV, v);
        maxV = Math.max(maxV, v);
      }
      assert.ok(maxV - minV > 0.2, `LFO shape ${shape} barely moved`);
    }

    const fx = new StereoFxRack(48000);
    const fxParams = {
      drive: 0.25,
      modType: 2,
      modMix: 0.5,
      modRate: 1.2,
      delayTime: 0.12,
      delayFeedback: 0.45,
      delayMix: 0.4,
      reverbSize: 0.72,
      reverbMix: 0.5,
      stereoWidth: 1.2,
    };
    let tail = 0;
    let diff = 0;
    for (let i = 0; i < 16000; i++) {
      const imp = i < 200 ? Math.sin((i / 200) * Math.PI * 6) * 0.6 : 0;
      fx.process(imp, imp, fxParams);
      assert.ok(Number.isFinite(fx.outL) && Number.isFinite(fx.outR));
      if (i > 6000) tail += fx.outL * fx.outL + fx.outR * fx.outR;
      diff += Math.abs(fx.outL - fx.outR);
    }
    assert.ok(tail > 0.01, 'stereo FX reverb/delay tail must ring out');
    assert.ok(diff > 0.1, 'stereo FX must produce stereo width');

    // Regression test: 44.1 kHz delayTime = 0.34s triggers 0.34 * 44100 = 14994.000000000002
    // which previously wrapped rp = -1.8e-12 + len -> exact len (OOB -> NaN forever).
    const fx44 = new StereoFxRack(44100);
    for (const delayTime of [0.28, 0.34, 0.42, 0.56]) {
      fx44.reset();
      const fp44 = { ...fxParams, delayTime };
      let tail44 = 0;
      for (let i = 0; i < 32000; i++) {
        const s = Math.sin((2 * Math.PI * 220 * i) / 44100) * 0.2;
        fx44.process(s, s, fp44);
        assert.ok(Number.isFinite(fx44.outL) && Number.isFinite(fx44.outR), `FX NaN at 44.1kHz delay=${delayTime} sample=${i}`);
        if (i > 28000) tail44 += fx44.outL * fx44.outL;
      }
      assert.ok(tail44 > 0.1, `FX went silent at 44.1kHz delay=${delayTime}`);
    }
  });
});

describe('Korg modwave', () => {
  test('all 14 presets render finite bounded audible audio and round-trip JSON', () => {
    assert.ok(modwavePresets.length >= 14);
    for (const p of modwavePresets) {
      const e = new Modwave(48000);
      e.setParams(p.params);
      if (p.motionLanes) {
        e.setMotionLane('pitch', p.motionLanes.pitch);
        e.setMotionLane('shape', p.motionLanes.shape);
        e.setMotionLane('mod', p.motionLanes.mod);
      }
      if (p.kaossInit) {
        e.setKaoss(p.kaossInit.x, p.kaossInit.y, p.kaossInit.vx, p.kaossInit.vy, true);
      }
      e.noteOn(60, 0.8);
      e.noteOn(67, 0.68);
      const { energy } = render(e, 90);
      assert.ok(energy > 0.01, `modwave preset "${p.name}" too quiet (${energy})`);
      e.noteOff(60);
      e.noteOff(67);
      render(e, 25);

      const roundTripped = parseModwave(serializeModwave(p));
      assert.equal(roundTripped.ok, true, `modwave preset "${p.name}" failed JSON round-trip`);
      assert.equal(roundTripped.preset.name, p.name);
    }
  });

  test('all 13 morph types produce pairwise distinct waveforms', () => {
    const bank = createModwaveBanks()[0]!;
    const waves: Float32Array[] = [];
    for (let morph = 0; morph < 13; morph++) {
      const buf = new Float32Array(512);
      for (let i = 0; i < 512; i++) {
        const phase = i / 512;
        const mod = Math.sin(phase * Math.PI * 6);
        buf[i] = sampleMorphedWave(bank, 0.55, phase, morph, 0.72, mod);
        assert.ok(Number.isFinite(buf[i]!));
      }
      waves.push(buf);
    }
    for (let i = 0; i < waves.length; i++) {
      for (let j = 0; j < i; j++) {
        let diff = 0;
        for (let k = 0; k < 512; k++) diff += Math.abs(waves[i]![k]! - waves[j]![k]!);
        assert.ok(diff > 0.5, `morph ${i} and ${j} produced identical waves`);
      }
    }
  });

  test('Kaoss Physics moves ball, bounces, and Motion Seq advances playhead', () => {
    const e = new Modwave(48000);
    e.setParam('kaossEnabled', 1);
    e.setParam('kaossBounce', 0.9);
    e.setParam('motionRate', 12);
    e.setParam('motionSteps', 8);
    e.setKaoss(0.85, 0.85, 2.4, 2.1, true);
    e.noteOn(60, 0.8);
    let sawBounce = false;
    const steps = new Set<number>();
    for (let b = 0; b < 120; b++) {
      render(e, 1);
      const t = e.getTelemetry();
      if (t.kaossBounceFlash > 0.01) sawBounce = true;
      steps.add(t.motionStep);
    }
    assert.ok(sawBounce, 'Kaoss Physics should trigger bounce flash against pad walls');
    assert.ok(steps.size >= 3, `Motion Seq should advance across steps (got ${steps.size})`);
  });
});

describe('Korg opsix', () => {
  test('all 14 presets render finite bounded audible audio and round-trip JSON', () => {
    assert.ok(opsixPresets.length >= 14);
    for (const p of opsixPresets) {
      const e = new Opsix(48000);
      e.setParams(p.params);
      for (let i = 0; i < 6; i++) e.setOperator(i, p.operators[i]!);
      e.noteOn(60, 0.82);
      e.noteOn(67, 0.7);
      const { energy } = render(e, 90);
      assert.ok(energy > 0.01, `opsix preset "${p.name}" too quiet (${energy})`);
      e.noteOff(60);
      e.noteOff(67);
      render(e, 25);

      const exported = serializeOpsix({
        id: p.id,
        name: p.name,
        category: p.category,
        description: p.description,
        params: p.params,
        operators: p.operators,
        createdAt: 1,
      });
      const restored = parseOpsix(exported);
      assert.equal(restored.ok, true);
      assert.equal(restored.preset.name, p.name);
      assert.equal(restored.preset.operators.length, 6);
    }
    assert.equal(parseOpsix('{"name":"bad"}').ok, false);
  });

  test('all 40 algorithms, 23 waveforms, and 6 operator modes work cleanly', () => {
    for (let algo = 0; algo < ALGO_COUNT; algo++) {
      const e = new Opsix(48000);
      e.setParam('algorithm', algo);
      e.noteOn(60, 0.8);
      const { energy } = render(e, 20);
      assert.ok(energy > 0.005, `opsix algorithm ${algo + 1} was silent`);
    }

    for (let wave = 0; wave < OP_WAVE_COUNT; wave++) {
      const e = new Opsix(48000);
      e.setParam('algorithm', 31); // all 6 parallel carriers
      e.setOperator(0, { ...createDefaultOpConfig(0), wave, level: 0.9 });
      e.noteOn(60, 0.8);
      const { energy } = render(e, 16);
      assert.ok(energy > 0.005, `opsix waveform ${wave} was silent`);
    }

    const modeRenders: Float32Array[] = [];
    for (let mode = 0; mode < OP_MODE_COUNT; mode++) {
      const e = new Opsix(48000);
      e.setParam('algorithm', 0);
      e.setOperator(0, { ...createDefaultOpConfig(0), mode, level: 0.9, feedback: 0.5 });
      e.setOperator(1, { ...createDefaultOpConfig(1), level: 0.8, ratio: 2 });
      e.noteOn(60, 0.85);
      const left = new Float32Array(2048);
      e.processBlock(left, new Float32Array(left.length));
      modeRenders.push(left);
    }
    for (let i = 0; i < modeRenders.length; i++) {
      for (let j = 0; j < i; j++) {
        let diff = 0;
        for (let k = 0; k < 2048; k++) diff += Math.abs(modeRenders[i]![k]! - modeRenders[j]![k]!);
        assert.ok(diff > 0.05, `opsix operator modes ${i} and ${j} sounded identical`);
      }
    }
  });
});

describe('Korg wavestate', () => {
  test('all 14 presets render finite bounded stereo audio and round-trip JSON', () => {
    assert.ok(wavestatePresets.length >= 14);
    for (const p of wavestatePresets) {
      const e = new Wavestate(48000);
      e.setParams(p.params);
      e.setLanes(p.lanes);
      e.setLayers(p.layers);
      e.noteOn(60, 0.82);
      e.noteOn(67, 0.72);
      const { energy } = render(e, 110);
      assert.ok(energy > 0.01, `wavestate preset "${p.name}" too quiet (${energy})`);
      e.noteOff(60);
      e.noteOff(67);
      render(e, 25);

      const roundTripped = parseWavestate(serializeWavestate(p));
      assert.equal(roundTripped.ok, true, `wavestate preset "${p.name}" failed JSON round-trip`);
      assert.equal(roundTripped.preset.name, p.name);
    }
    assert.equal(parseWavestate('{"name":"missing-lanes"}').ok, false);
  });

  test('polyrhythmic 6-lane engine evolves, vector curves differ, and scale quantizes', () => {
    assert.equal(quantizeSemitoneToScale(1, 1), 0); // Major snaps C# -> C
    assert.equal(quantizeSemitoneToScale(1, 0), 1); // Off keeps chromatic

    const e = new Wavestate(48000);
    e.setParam('sequenceRate', 12);
    e.setLane('timing', { length: 3, loopStart: 0, loopEnd: 2, steps: [0.5, 1, 0.75, 1, 1, 1, 1, 1] });
    e.setLane('sample', { length: 5, loopStart: 0, loopEnd: 4 });
    e.setLane('pitch', { length: 7, loopStart: 0, loopEnd: 6 });
    e.noteOn(60, 0.85);
    const states = new Set<string>();
    for (let i = 0; i < 360; i++) {
      render(e, 1);
      const t = e.getTelemetry();
      states.add(`${t.stepTiming}:${t.stepSample}:${t.stepPitch}`);
    }
    assert.ok(states.size >= 8, `Expected polyrhythmic lane states >= 8, got ${states.size}`);

    const eSmooth = new Wavestate(48000);
    eSmooth.setParam('vectorCurve', 0);
    eSmooth.setVector(0.5, 0.5);
    eSmooth.noteOn(60, 0.8);
    const smooth = render(eSmooth, 60);

    const eLoud = new Wavestate(48000);
    eLoud.setParam('vectorCurve', 1);
    eLoud.setVector(0.5, 0.5);
    eLoud.noteOn(60, 0.8);
    const loud = render(eLoud, 60);

    assert.ok(loud.energy > smooth.energy, 'Loud vector curve should have higher center energy than Smooth');
  });
});

test('releasing one of two notes leaves the other voice sounding on all three synths', () => {
  for (const Engine of [Modwave, Opsix, Wavestate]) {
    const engine = new Engine(48000);
    engine.noteOn(60, 0.8);
    engine.noteOn(67, 0.8);
    render(engine, 50);
    engine.noteOff(60);
    assert.ok(render(engine, 40).energy > 0.005);
  }
});
