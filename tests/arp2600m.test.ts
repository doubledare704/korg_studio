import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { SpringReverbTank } from '../src/dsp/spring-reverb.ts';
import { Arp2600mEngine } from '../src/synths/arp2600m/dsp/arp2600m-engine.ts';
import { ARP2600M_FACTORY_PRESETS } from '../src/synths/arp2600m/presets/factory-presets.ts';
import {
  parseArp2600mPatchJson,
  serializeArp2600mPatch,
} from '../src/synths/arp2600m/presets/storage.ts';
import {
  ARP2600M_PARAM_SPECS,
  createDefaultArp2600mParams,
} from '../src/synths/arp2600m/shared/params.ts';
import {
  ARP2600M_JACK_SPECS,
  normalizeArp2600mCableEndpoints,
} from '../src/synths/arp2600m/shared/patch-spec.ts';

const SR = 48_000;

function rms(buf: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < buf.length; i++) {
    const v = buf[i] ?? 0;
    sum += v * v;
  }
  return Math.sqrt(sum / Math.max(1, buf.length));
}

function zeroCrossings(buf: Float32Array): number {
  let count = 0;
  for (let i = 1; i < buf.length; i++) {
    const a = buf[i - 1] ?? 0;
    const b = buf[i] ?? 0;
    if (a <= 0 && b > 0) count++;
  }
  return count;
}

describe('Compact SpringReverbTank (ARP 2600 M vs FS)', () => {
  it('decays faster and rings brighter than the full-size FS tank', () => {
    const full = new SpringReverbTank(SR, 'full');
    const compact = new SpringReverbTank(SR, 'compact');

    const total = SR; // 1.0 s impulse response
    const irFull = new Float32Array(total);
    const irCompact = new Float32Array(total);

    for (let i = 0; i < total; i++) {
      const imp = i < 64 ? 0.8 : 0;
      full.process(imp);
      compact.process(imp);
      irFull[i] = full.outL;
      irCompact[i] = compact.outL;
    }

    const earlyFull = rms(irFull.subarray(0, 4800));
    const earlyCompact = rms(irCompact.subarray(0, 4800));
    const lateFull = rms(irFull.subarray(19200, 38400));
    const lateCompact = rms(irCompact.subarray(19200, 38400));

    assert.ok(earlyCompact > 0.005 && earlyFull > 0.005, `Both tanks should respond (compact=${earlyCompact}, full=${earlyFull})`);

    const tailRatioFull = lateFull / earlyFull;
    const tailRatioCompact = lateCompact / earlyCompact;
    assert.ok(
      tailRatioCompact < tailRatioFull,
      `Expected compact 2600 M spring tank to decay faster (compact=${tailRatioCompact.toFixed(4)} vs full=${tailRatioFull.toFixed(4)})`,
    );

    const zcFull = zeroCrossings(irFull.subarray(0, 12000));
    const zcCompact = zeroCrossings(irCompact.subarray(0, 12000));
    assert.ok(
      zcCompact > zcFull,
      `Expected compact 2600 M spring tank to ring brighter (zcCompact=${zcCompact} vs zcFull=${zcFull})`,
    );
  });
});

describe('Arp2600mEngine Controls, CV Outputs & Standby', () => {
  it('silences output cleanly when ON/STANDBY is toggled to STANDBY', () => {
    const engine = new Arp2600mEngine(SR);
    const p = createDefaultArp2600mParams();
    p.powerOn = 1;
    p.vcaInitGain = 0.8;
    p.reverbL = 0;
    p.reverbR = 0;
    engine.setParams(p);

    const outL = new Float32Array(256);
    const outR = new Float32Array(256);
    engine.processBlock(null, outL, outR, 256);
    assert.ok(rms(outL) > 0.05, 'Expected audible signal when powerOn=1');

    engine.setParam('powerOn', 0);
    // Wait > 120 ms for smooth standby ramp to settle
    for (let i = 0; i < 24; i++) {
      engine.processBlock(null, outL, outR, 256);
    }
    assert.ok(rms(outL) < 0.002 && rms(outR) < 0.002, 'Expected silent output in STANDBY');
    assert.equal(engine.getTelemetry().powerOn, false);
  });

  it('provides independent LEFT SPEAKER and RIGHT SPEAKER volume faders', () => {
    const engine = new Arp2600mEngine(SR);
    const p = createDefaultArp2600mParams();
    p.vcaInitGain = 0.8;
    p.reverbL = 0;
    p.reverbR = 0;
    p.leftSpeakerVol = 0.8;
    p.rightSpeakerVol = 0;
    engine.setParams(p);

    const outL = new Float32Array(1024);
    const outR = new Float32Array(1024);
    engine.processBlock(null, outL, outR, 1024);
    assert.ok(rms(outL) > 0.05, 'Left speaker should produce signal');
    assert.ok(rms(outR) < 1e-5, 'Right speaker should be silent when fader=0');

    engine.setParam('leftSpeakerVol', 0);
    engine.setParam('rightSpeakerVol', 0.8);
    engine.processBlock(null, outL, outR, 1024);
    assert.ok(rms(outL) < 1e-5, 'Left speaker should be silent when fader=0');
    assert.ok(rms(outR) > 0.05, 'Right speaker should produce signal');
  });

  it('routes MOD CV (0..+7 V) through a patch cable into VCF cutoff and updates telemetry', () => {
    const engineA = new Arp2600mEngine(SR);
    const engineB = new Arp2600mEngine(SR);
    const p = createDefaultArp2600mParams();
    p.vcfFreq = 0.16; // low dark cutoff
    p.vcfRes = 0.1;
    p.vcfCvAdsr = 0;
    p.vcfCvKbd = 0;
    p.vcfCvVco2 = 1.0; // receives patched mod_cv_out
    p.vcaInitGain = 0.8;
    p.reverbL = 0;
    p.reverbR = 0;

    const cables = [{ id: 't1', from: 'mod_cv_out' as const, to: 'vcf_cv_vco2' as const, color: '#7aa7e8' }];
    engineA.setParams({ ...p, kbdModWheel: 0 });
    engineA.setCables(cables);
    engineB.setParams({ ...p, kbdModWheel: 1 });
    engineB.setCables(cables);

    const aL = new Float32Array(4096);
    const aR = new Float32Array(4096);
    const bL = new Float32Array(4096);
    const bR = new Float32Array(4096);
    engineA.processBlock(null, aL, aR, 4096);
    engineB.processBlock(null, bL, bR, 4096);

    const zcLow = zeroCrossings(aL.subarray(1024));
    const zcHigh = zeroCrossings(bL.subarray(1024));
    assert.ok(
      zcHigh > zcLow,
      `Expected MOD CV (+7 V) patched to VCF to brighten output (low=${zcLow}, high=${zcHigh})`,
    );
    const tel = engineB.getTelemetry();
    assert.ok(tel.modCv > 0.65 && tel.modCv <= 0.701, `Expected modCv near 0.7 (+7 V), got ${tel.modCv}`);
  });

  it('splits KBD CV-1 (low) and KBD CV-2 (high) in DUO mode', () => {
    const engine = new Arp2600mEngine(SR);
    const p = createDefaultArp2600mParams();
    p.kbdVoiceMode = 1; // DUO
    p.vco1Freq = 0.372; // C3
    p.vco2Freq = 0.372;
    p.vcfFreq = 0.92;
    p.vcfRes = 0;
    p.vcfInVco1 = 0.8;
    p.vcfInVco2 = 0;
    p.vcfInVco3 = 0;
    p.reverbL = 0;
    p.reverbR = 0;
    p.vcaInitGain = 0.8;
    p.vcaCvAdsr = 0;
    engine.setParams(p);
    engine.setCables([
      { id: 'c1', from: 'kbd_cv1_out', to: 'vco1_cv', color: '#7aa7e8' },
      { id: 'c2', from: 'kbd_cv2_out', to: 'vco2_cv', color: '#f4c430' },
    ]);

    // Hold C3 (48) and C4 (60) together -> CV-1 should stay low (C3), CV-2 high (C4)
    engine.noteOn(48, 0.9);
    engine.noteOn(60, 0.9);
    const outL = new Float32Array(4096);
    const outR = new Float32Array(4096);
    engine.processBlock(null, outL, outR, 4096);
    const zcLow = zeroCrossings(outL.subarray(1024));

    // Now swap VCO-1 to listen to kbd_cv2_out -> pitch must double (+1 octave)
    engine.setCables([{ id: 'c3', from: 'kbd_cv2_out', to: 'vco1_cv', color: '#f4c430' }]);
    engine.processBlock(null, outL, outR, 4096);
    const zcHigh = zeroCrossings(outL.subarray(1024));

    assert.ok(
      zcHigh > zcLow * 1.8 && zcHigh < zcLow * 2.2,
      `Expected KBD CV-2 to be 1 octave above KBD CV-1 (low=${zcLow}, high=${zcHigh})`,
    );
  });

  it('scales Envelope Follower output with envFolLevel slider', () => {
    const run = (level: number): number => {
      const engine = new Arp2600mEngine(SR);
      const p = createDefaultArp2600mParams();
      p.preampTestSource = 1; // DRUM
      p.preampGain = 0.7;
      p.envFolLevel = level;
      engine.setParams(p);
      const outL = new Float32Array(256);
      const outR = new Float32Array(256);
      let maxEnv = 0;
      for (let i = 0; i < 60; i++) {
        engine.processBlock(null, outL, outR, 256);
        maxEnv = Math.max(maxEnv, engine.getTelemetry().envFolLevel);
      }
      return maxEnv;
    };

    assert.equal(run(0), 0);
    assert.ok(run(0.9) > 0.25, 'Expected positive env follower level when envFolLevel=0.9');
  });
});

describe('ARP 2600 M Factory Presets (12) & Storage', () => {
  it('has 12 unique presets with valid normalized cables and unique cable IDs', () => {
    assert.equal(ARP2600M_FACTORY_PRESETS.length, 12);
    const presetIds = new Set<string>();
    const validParamIds = new Set(ARP2600M_PARAM_SPECS.map((s) => s.id));
    const validJackIds = new Set(ARP2600M_JACK_SPECS.map((j) => j.id));

    for (const preset of ARP2600M_FACTORY_PRESETS) {
      assert.ok(!presetIds.has(preset.id), `Duplicate preset id: ${preset.id}`);
      presetIds.add(preset.id);

      for (const k of Object.keys(preset.params)) {
        assert.ok(validParamIds.has(k as never), `Invalid param "${k}" in preset ${preset.id}`);
      }

      const cableIds = new Set<string>();
      for (const cable of preset.cables) {
        assert.ok(!cableIds.has(cable.id), `Duplicate cable id ${cable.id} in ${preset.id}`);
        cableIds.add(cable.id);
        assert.ok(validJackIds.has(cable.from), `Invalid from jack ${cable.from} in ${preset.id}`);
        assert.ok(validJackIds.has(cable.to), `Invalid to jack ${cable.to} in ${preset.id}`);
        assert.ok(
          normalizeArp2600mCableEndpoints(cable.from, cable.to) !== null,
          `Incompatible cable ${cable.from} -> ${cable.to} in ${preset.id}`,
        );
      }
    }
  });

  it('renders every ARP 2600 M factory preset cleanly with finite bounded audio', () => {
    const blockSize = 128;
    const outL = new Float32Array(blockSize);
    const outR = new Float32Array(blockSize);

    for (const preset of ARP2600M_FACTORY_PRESETS) {
      const engine = new Arp2600mEngine(SR);
      engine.setParams(preset.params);
      engine.setCables(preset.cables);
      engine.noteOn(60, 0.9);

      let maxPeak = 0;
      let energy = 0;
      for (let b = 0; b < 280; b++) {
        if (b === 180) engine.noteOff(60);
        engine.processBlock(null, outL, outR, blockSize);
        for (let i = 0; i < blockSize; i++) {
          const l = outL[i] ?? 0;
          const r = outR[i] ?? 0;
          assert.ok(
            Number.isFinite(l) && Number.isFinite(r),
            `NaN/Inf in ARP 2600 M preset ${preset.id}`,
          );
          assert.ok(
            Math.abs(l) <= 0.99 && Math.abs(r) <= 0.99,
            `Clipped output in ARP 2600 M preset ${preset.id}: (${l}, ${r})`,
          );
          maxPeak = Math.max(maxPeak, Math.abs(l), Math.abs(r));
          energy += l * l + r * r;
        }
      }
      assert.ok(maxPeak > 0.01, `Preset ${preset.id} too quiet (peak=${maxPeak})`);
      assert.ok(energy > 0.04, `Preset ${preset.id} insufficient energy (${energy})`);
    }
  });

  it('round-trips patches cleanly through JSON serializer and rejects invalid payloads', () => {
    const sample = ARP2600M_FACTORY_PRESETS[3];
    assert.ok(sample);
    const json = serializeArp2600mPatch(sample);
    const parsed = parseArp2600mPatchJson(json);
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.preset.id, sample.id);
      assert.equal(parsed.preset.cables.length, sample.cables.length);
      assert.equal(parsed.preset.params.kbdVoiceMode, sample.params.kbdVoiceMode);
    }

    assert.equal(parseArp2600mPatchJson('{broken').ok, false);
    assert.equal(parseArp2600mPatchJson(JSON.stringify({ name: 'Bad', params: { fake: 1 }, cables: [] })).ok, false);
  });
});
