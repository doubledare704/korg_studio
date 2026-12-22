import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { Arpeggiator } from '../src/audio/arpeggiator.ts';
import { MidiController } from '../src/audio/midi.ts';
import { Arp2600Engine } from '../src/synths/arp2600/dsp/arp2600-engine.ts';
import { AdsrEnvelope, ArEnvelope } from '../src/dsp/envelopes.ts';
import { ArpLadderFilter } from '../src/dsp/ladder-filter.ts';
import { ArpNoiseGenerator } from '../src/dsp/noise.ts';
import { ArpOscillator } from '../src/dsp/oscillator.ts';
import { SpringReverbTank } from '../src/dsp/spring-reverb.ts';
import { FACTORY_PRESETS } from '../src/synths/arp2600/presets/factory-presets.ts';
import { parsePatchJson, serializePatch } from '../src/synths/arp2600/presets/storage.ts';
import { createDefaultParams } from '../src/synths/arp2600/shared/params.ts';

const SR = 48_000;

function rms(buf: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < buf.length; i++) {
    const v = buf[i] ?? 0;
    sum += v * v;
  }
  return Math.sqrt(sum / Math.max(1, buf.length));
}

function estimateFreqZeroCross(buf: Float32Array, sr: number): number {
  let crossings = 0;
  let first = -1;
  let last = -1;
  for (let i = 1; i < buf.length; i++) {
    const a = buf[i - 1] ?? 0;
    const b = buf[i] ?? 0;
    if (a <= 0 && b > 0) {
      if (first === -1) first = i;
      last = i;
      crossings++;
    }
  }
  if (crossings < 2 || last <= first) return 0;
  return ((crossings - 1) * sr) / (last - first);
}

describe('ArpOscillator (PolyBLEP / PolyBLAMP)', () => {
  it('generates bounded waveforms at accurate frequency', () => {
    const osc = new ArpOscillator(SR);
    const out = new Float32Array(SR / 4);
    let maxAbsSaw = 0;
    let maxAbsTri = 0;
    for (let i = 0; i < out.length; i++) {
      osc.step(440, 0.3, false);
      out[i] = osc.saw;
      maxAbsSaw = Math.max(maxAbsSaw, Math.abs(osc.saw));
      maxAbsTri = Math.max(maxAbsTri, Math.abs(osc.tri));
    }
    const est = estimateFreqZeroCross(out, SR);
    assert.ok(Math.abs(est - 440) < 3, `Expected ~440 Hz, got ${est}`);
    assert.ok(maxAbsSaw <= 1.05 && maxAbsSaw > 0.8);
    assert.ok(maxAbsTri <= 1.05 && maxAbsTri > 0.8);
  });

  it('handles negative frequencies safely and supports hard sync', () => {
    const osc = new ArpOscillator(SR);
    for (let i = 0; i < 1000; i++) {
      osc.step(-220, 0.5, false);
      assert.ok(Number.isFinite(osc.saw));
    }
    osc.step(200, 0.5, true);
    assert.ok(Math.abs(osc.sine) < 0.05, 'Sync reset should restart near phase 0');
  });
});

describe('ArpLadderFilter (ZDF/TPT Type I 4012 vs Type II 4072)', () => {
  it('self-oscillates cleanly in Type I (4012) mode', () => {
    const filter = new ArpLadderFilter(SR);
    const buf = new Float32Array(SR / 2);
    for (let i = 0; i < buf.length; i++) {
      buf[i] = filter.process(0, 1000, 4.18, 0);
    }
    const tail = buf.subarray(SR / 4);
    const level = rms(tail);
    const est = estimateFreqZeroCross(tail, SR);
    assert.ok(level > 0.05, `Expected singing self-oscillation, got RMS ${level}`);
    assert.ok(Math.abs(est - 1000) < 40, `Expected ~1000 Hz self-osc, got ${est}`);
  });

  it('limits high-frequency response in Type II (4072) mode compared to Type I (4012)', () => {
    const f1 = new ArpLadderFilter(SR);
    const f2 = new ArpLadderFilter(SR);
    const b1 = new Float32Array(4096);
    const b2 = new Float32Array(4096);
    for (let i = 0; i < 4096; i++) {
      const s = Math.sin((2 * Math.PI * 13000 * i) / SR) * 0.4;
      b1[i] = f1.process(s, 16000, 0.2, 0);
      b2[i] = f2.process(s, 16000, 0.2, 1);
    }
    const r1 = rms(b1.subarray(1024));
    const r2 = rms(b2.subarray(1024));
    assert.ok(r2 < r1 * 0.5, `Expected 4072 to attenuate 13 kHz far below 4012 (got ${r2} vs ${r1})`);
  });
});

describe('Envelopes, Noise & Spring Reverb', () => {
  it('ADSR reaches peak and decays toward sustain; AR releases to zero', () => {
    const adsr = new AdsrEnvelope(SR);
    let peak = 0;
    for (let i = 0; i < 4800; i++) {
      peak = Math.max(peak, adsr.process(1, 0, 0.01, 0.05, 0.4, 0.05));
    }
    assert.ok(peak > 0.99);
    for (let i = 0; i < 24000; i++) {
      adsr.process(1, 0, 0.01, 0.05, 0.4, 0.05);
    }
    const sustainVal = adsr.process(1, 0, 0.01, 0.05, 0.4, 0.05);
    assert.ok(Math.abs(sustainVal - 0.4) < 0.05, `Expected ~0.4 sustain, got ${sustainVal}`);

    const ar = new ArEnvelope(SR);
    for (let i = 0; i < 2400; i++) ar.process(1, 0.005, 0.02);
    let rel = 1;
    for (let i = 0; i < 24000; i++) rel = ar.process(0, 0.005, 0.02);
    assert.ok(rel < 0.01);
  });

  it('Noise color sweeps spectral brightness monotonically (Low < Pink < White)', () => {
    const diffRms = (color: number): number => {
      const ng = new ArpNoiseGenerator(SR);
      let sum = 0;
      let prev = ng.process(color);
      for (let i = 0; i < 16000; i++) {
        const curr = ng.process(color);
        const d = curr - prev;
        sum += d * d;
        prev = curr;
      }
      return Math.sqrt(sum / 16000);
    };
    const low = diffRms(0);
    const pink = diffRms(0.5);
    const white = diffRms(1);
    assert.ok(low < pink && pink < white, `Expected low(${low}) < pink(${pink}) < white(${white})`);
  });

  it('SpringReverbTank produces decorrelated stereo tail', () => {
    const tank = new SpringReverbTank(SR);
    const outL = new Float32Array(24000);
    const outR = new Float32Array(24000);
    for (let i = 0; i < outL.length; i++) {
      tank.process(i < 32 ? 0.8 : 0);
      outL[i] = tank.outL;
      outR[i] = tank.outR;
    }
    const tailL = rms(outL.subarray(2000, 12000));
    const tailR = rms(outR.subarray(2000, 12000));
    assert.ok(tailL > 0.01 && tailR > 0.01, `Expected spring tail > 0.01, got L=${tailL}, R=${tailR}`);
    let diff = 0;
    for (let i = 2000; i < 12000; i++) {
      diff += Math.abs((outL[i] ?? 0) - (outR[i] ?? 0));
    }
    assert.ok(diff > 1, 'Expected stereo decorrelation between L and R spring outputs');
  });
});

describe('Arp2600Engine integration & all 12 Factory Presets', () => {
  it('renders every factory preset cleanly with finite bounded audio', () => {
    const blockSize = 128;
    const outL = new Float32Array(blockSize);
    const outR = new Float32Array(blockSize);

    for (const preset of FACTORY_PRESETS) {
      const engine = new Arp2600Engine(SR);
      engine.setParams(preset.params);
      engine.setCables(preset.cables);
      engine.noteOn(48, 0.9); // C3

      let maxPeak = 0;
      let energy = 0;
      for (let block = 0; block < 180; block++) {
        if (block === 110) engine.noteOff(48);
        engine.processBlock(null, outL, outR, blockSize);
        for (let i = 0; i < blockSize; i++) {
          const l = outL[i] ?? 0;
          const r = outR[i] ?? 0;
          assert.ok(Number.isFinite(l) && Number.isFinite(r), `NaN/Inf in preset ${preset.id}`);
          assert.ok(Math.abs(l) <= 0.99 && Math.abs(r) <= 0.99, `Clipped output in ${preset.id}`);
          maxPeak = Math.max(maxPeak, Math.abs(l), Math.abs(r));
          energy += l * l + r * r;
        }
      }
      assert.ok(maxPeak > 0.01, `Preset ${preset.id} produced near-silent output (peak=${maxPeak})`);
      assert.ok(energy > 0.05, `Preset ${preset.id} produced insufficient energy (${energy})`);
    }
  });

  it('supports Electronic Switch bidirectional 1->2 demux and 2->1 mux', () => {
    const engine = new Arp2600Engine(SR);
    const p = createDefaultParams();
    p.mixIn2 = 0;
    p.mixIn1 = 0;
    p.vcaInitGain = 1;
    p.vcaIn1 = 1;
    p.vco1Mode = 0;
    p.vco1Kbd = 0;
    p.vco1Freq = Math.log10(220 / 10) / 3;
    p.vcfFreq = 0.95;
    p.shClockRate = 0.85;
    p.reverbL = 0;
    p.reverbR = 0;
    engine.setParams(p);
    engine.setCables([
      { id: 'c1', from: 'vca_out', to: 'esw_c', color: '#ff6d1f' },
      { id: 'c2', from: 'esw_a', to: 'left_in', color: '#f4c430' },
      { id: 'c3', from: 'esw_b', to: 'right_in', color: '#2ec4b6' },
    ]);

    const L = new Float32Array(128);
    const R = new Float32Array(128);
    let onlyL = 0;
    let onlyR = 0;
    for (let b = 0; b < 120; b++) {
      engine.processBlock(null, L, R, 128);
      const rL = rms(L);
      const rR = rms(R);
      if (rL > 0.01 && rR < 0.001) onlyL++;
      if (rR > 0.01 && rL < 0.001) onlyR++;
    }
    assert.ok(onlyL > 5 && onlyR > 5, `Expected auto-pan alternation, got onlyL=${onlyL}, onlyR=${onlyR}`);
  });

  it('tracks Duophonic voices cleanly on ARP 3620 allocator', () => {
    const engine = new Arp2600Engine(SR);
    engine.setParam('kbdDuophonic', 1);
    engine.noteOn(48, 0.9);
    engine.noteOn(60, 0.9);
    engine.processBlock(null, new Float32Array(128), new Float32Array(128), 128);
    const t = engine.getTelemetry();
    assert.equal(t.activeNotes, 2);
    assert.equal(t.gateOn, true);
    engine.noteOff(48);
    engine.noteOff(60);
    assert.equal(engine.getTelemetry().activeNotes, 0);
  });
});

describe('Presets storage, Arpeggiator & MIDI', () => {
  it('round-trips JSON patches and rejects invalid data', () => {
    const first = FACTORY_PRESETS[0];
    assert.ok(first);
    const parsed = parsePatchJson(serializePatch(first));
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.preset.id, first.id);
      assert.equal(parsed.preset.params.vcfType, first.params.vcfType);
    }
    assert.equal(parsePatchJson('{broken').ok, false);
    assert.equal(parsePatchJson(JSON.stringify({ params: { fakeParam: 1 } })).ok, false);
  });

  it('arpeggiator steps cleanly without stuck notes', () => {
    const events: string[] = [];
    const arp = new Arpeggiator({
      onNoteOn: (m) => events.push(`+${m}`),
      onNoteOff: (m) => events.push(`-${m}`),
    });
    arp.setMode('updown');
    arp.setLatch(true);
    arp.noteOn(60);
    arp.noteOn(64);
    arp.noteOn(67);
    arp.noteOff(60);
    arp.noteOff(64);
    arp.noteOff(67);
    assert.deepEqual(arp.getActiveNotes(), [60, 64, 67]);
    arp.clear();
    assert.equal(arp.getActiveNotes().length, 0);
    arp.dispose();
  });

  it('MidiController initializes safely when Web MIDI is absent', async () => {
    const midi = new MidiController();
    await midi.init();
    assert.equal(typeof midi.getStatus().label, 'string');
    midi.dispose();
  });
});
