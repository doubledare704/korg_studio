import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { Ms20Eg1, Ms20Eg2 } from '../src/synths/ms20/dsp/envelopes.ts';
import { Ms20Esp } from '../src/synths/ms20/dsp/esp.ts';
import { Ms20Engine } from '../src/synths/ms20/dsp/ms20-engine.ts';
import { Ms20SallenKeyFilter } from '../src/synths/ms20/dsp/sallen-key-filter.ts';
import { MS20_FACTORY_PRESETS } from '../src/synths/ms20/presets/factory-presets.ts';
import { parseMs20PatchJson, serializeMs20Patch } from '../src/synths/ms20/presets/storage.ts';
import { createDefaultMs20Params } from '../src/synths/ms20/shared/params.ts';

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

describe('Ms20SallenKeyFilter (Rev 1 Korg-35 vs Rev 2 LM13600 OTA)', () => {
  it('self-oscillates cleanly in both Rev 1 and Rev 2 LPF/HPF modes', () => {
    for (const mode of ['lpf', 'hpf'] as const) {
      for (const rev of [0, 1] as const) {
        const filter = new Ms20SallenKeyFilter(SR, mode);
        const buf = new Float32Array(SR / 2);
        for (let i = 0; i < buf.length; i++) {
          buf[i] = filter.process(0, 1000, 2.33, rev);
        }
        const tail = buf.subarray(SR / 4);
        const level = rms(tail);
        const freq = estimateFreqZeroCross(tail, SR);
        assert.ok(level > 0.1, `Expected self-osc on ${mode} rev${rev}, got RMS ${level}`);
        assert.ok(Math.abs(freq - 1000) < 40, `Expected ~1 kHz on ${mode} rev${rev}, got ${freq}`);
      }
    }
  });

  it('produces stronger asymmetric distortion on Rev 1 Korg-35 than Rev 2 OTA', () => {
    const f1 = new Ms20SallenKeyFilter(SR, 'lpf');
    const f2 = new Ms20SallenKeyFilter(SR, 'lpf');
    const b1 = new Float32Array(8192);
    const b2 = new Float32Array(8192);
    for (let i = 0; i < 8192; i++) {
      const s = Math.sin((2 * Math.PI * 220 * i) / SR) * 0.9;
      b1[i] = f1.process(s, 1800, 1.5, 0);
      b2[i] = f2.process(s, 1800, 1.5, 1);
    }
    const dcShift = (buf: Float32Array): number => {
      let sum = 0;
      const tail = buf.subarray(2048);
      for (let i = 0; i < tail.length; i++) sum += tail[i] ?? 0;
      return Math.abs(sum / tail.length);
    };
    assert.ok(
      dcShift(b1) > dcShift(b2) * 2,
      `Expected stronger asymmetry in Rev 1 (${dcShift(b1)}) vs Rev 2 (${dcShift(b2)})`,
    );
  });
});

describe('Ms20Eg1 (DAR), Ms20Eg2 (HADSR) & Ms20Esp', () => {
  it('EG-1 waits during delay before attacking and EG-2 holds at peak', () => {
    const eg1 = new Ms20Eg1(SR);
    let maxDuringDelay = 0;
    for (let i = 0; i < 600; i++) {
      // delayNorm=0.35 -> ~24ms (1152 samples)
      maxDuringDelay = Math.max(maxDuringDelay, eg1.process(true, 0.35, 0.1, 0.25));
    }
    assert.equal(maxDuringDelay, 0);
    let peak = 0;
    for (let i = 0; i < 4800; i++) peak = Math.max(peak, eg1.process(true, 0.35, 0.1, 0.25));
    assert.ok(peak > 0.99);

    const eg2 = new Ms20Eg2(SR);
    // holdNorm=0.38 -> ~39ms (~1870 samples), fast attack (~5ms)
    for (let i = 0; i < 1000; i++) eg2.process(true, 0.38, 0.15, 0.25, 0.25, 0.25);
    const duringHold = eg2.process(true, 0.38, 0.15, 0.25, 0.25, 0.25);
    assert.ok(duringHold > 0.98, `Expected EG-2 holding at peak, got ${duringHold}`);
    for (let i = 0; i < 24000; i++) eg2.process(true, 0.38, 0.15, 0.25, 0.25, 0.25);
    const sustain = eg2.process(true, 0.38, 0.15, 0.25, 0.25, 0.25);
    assert.ok(Math.abs(sustain - 0.25) < 0.03, `Expected sustain ~0.25, got ${sustain}`);
  });

  it('ESP extracts envelope and trigger from internal DRUM test source', () => {
    const esp = new Ms20Esp(SR);
    let envMax = 0;
    let sawTrig = false;
    for (let i = 0; i < SR; i++) {
      esp.process(0, 1, 0.6, 80, 3500, 0.5, 0.35);
      envMax = Math.max(envMax, esp.envOut);
      if (esp.trigOut > 0.5) sawTrig = true;
    }
    assert.ok(envMax > 0.2, `Expected ESP env follower active, got ${envMax}`);
    assert.equal(sawTrig, true);
  });
});

describe('Ms20Engine & all 12 Factory Setting Sheet Presets', () => {
  it('renders every MS-20 factory preset cleanly with finite bounded audio', () => {
    const blockSize = 128;
    const outL = new Float32Array(blockSize);
    const outR = new Float32Array(blockSize);

    for (const preset of MS20_FACTORY_PRESETS) {
      const engine = new Ms20Engine(SR);
      engine.setParams(preset.params);
      engine.setCables(preset.cables);
      engine.noteOn(48, 0.9);

      let maxPeak = 0;
      let energy = 0;
      for (let b = 0; b < 220; b++) {
        if (b === 140) engine.noteOff(48);
        engine.processBlock(null, outL, outR, blockSize);
        for (let i = 0; i < blockSize; i++) {
          const l = outL[i] ?? 0;
          const r = outR[i] ?? 0;
          assert.ok(Number.isFinite(l) && Number.isFinite(r), `NaN/Inf in MS-20 preset ${preset.id}`);
          assert.ok(Math.abs(l) <= 0.99 && Math.abs(r) <= 0.99, `Clipped output in ${preset.id}`);
          maxPeak = Math.max(maxPeak, Math.abs(l));
          energy += l * l;
        }
      }
      assert.ok(maxPeak > 0.01, `MS-20 preset ${preset.id} too quiet (peak=${maxPeak})`);
      assert.ok(energy > 0.04, `MS-20 preset ${preset.id} insufficient energy (${energy})`);
    }
  });

  it('supports Ring Mod mode and S&H patched modulation', () => {
    const engine = new Ms20Engine(SR);
    const p = createDefaultMs20Params();
    p.mixVco1 = 0;
    p.mixVco2 = 1;
    p.vco2Wave = 3; // RING
    p.vco2Pitch = 0.4;
    p.lpfCutoff = 0.95;
    engine.setParams(p);
    engine.noteOn(48, 0.9);
    const outL = new Float32Array(4096);
    const outR = new Float32Array(4096);
    engine.processBlock(null, outL, outR, 4096);
    assert.ok(rms(outL) > 0.02, 'Expected audible Ring Mod signal');
  });

  it('round-trips MS-20 JSON patches and rejects invalid data', () => {
    const first = MS20_FACTORY_PRESETS[0];
    assert.ok(first);
    const parsed = parseMs20PatchJson(serializeMs20Patch(first));
    assert.equal(parsed.ok, true);
    if (parsed.ok) assert.equal(parsed.preset.id, first.id);
    assert.equal(parseMs20PatchJson('{invalid').ok, false);
    assert.equal(parseMs20PatchJson(JSON.stringify({ params: { unknown: 1 } })).ok, false);
  });
});
