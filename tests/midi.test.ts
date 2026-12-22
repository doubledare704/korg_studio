import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  MIDI_CC_TEMPO,
  MidiController,
  describeMidiCc,
  formatHexBytes,
  formatMidiNoteName,
  midiNormToBpm,
  parseMidiPacket,
} from '../src/audio/midi.ts';
import {
  MIDI_CC_KNOB_COUNT,
  MIDI_CC_PAGE_DOWN,
  MIDI_CC_PAGE_LEFT,
  MIDI_CC_PAGE_RIGHT,
  MIDI_CC_PAGE_UP,
  MidiSectionPager,
  formatMidiPageCcRange,
  mapMidiNormToSpec,
} from '../src/audio/midi-pager.ts';
import { PARAM_BY_ID, PARAM_SPECS } from '../src/synths/arp2600/shared/params.ts';
import { ARP2600_MIDI_PAGES } from '../src/synths/arp2600/shared/midi-pages.ts';
import {
  ARP2600M_PARAM_SPECS,
  PARAM_BY_ID as M2600_PARAM_BY_ID,
} from '../src/synths/arp2600m/shared/params.ts';
import { ARP2600M_MIDI_PAGES } from '../src/synths/arp2600m/shared/midi-pages.ts';
import {
  MS20_PARAM_SPECS,
  MS20_PARAM_BY_ID,
} from '../src/synths/ms20/shared/params.ts';
import { MS20_MIDI_PAGES } from '../src/synths/ms20/shared/midi-pages.ts';
import {
  PARAM_SPECS as MODWAVE_PARAM_SPECS,
  PARAM_BY_ID as MODWAVE_PARAM_BY_ID,
} from '../src/synths/modwave/shared/params.ts';
import { MODWAVE_MIDI_PAGES } from '../src/synths/modwave/shared/midi-pages.ts';
import {
  PARAM_SPECS as OPSIX_PARAM_SPECS,
  PARAM_BY_ID as OPSIX_PARAM_BY_ID,
} from '../src/synths/opsix/shared/params.ts';
import { OPSIX_MIDI_PAGES } from '../src/synths/opsix/shared/midi-pages.ts';
import {
  PARAM_SPECS as WAVESTATE_PARAM_SPECS,
  PARAM_BY_ID as WAVESTATE_PARAM_BY_ID,
} from '../src/synths/wavestate/shared/params.ts';
import { WAVESTATE_MIDI_PAGES } from '../src/synths/wavestate/shared/midi-pages.ts';
import {
  MidiMonitorStore,
  formatValueRange,
} from '../src/audio/midi-monitor-store.ts';

describe('MIDI packet parsing & formatting', () => {
  it('formats note names and hex bytes cleanly', () => {
    assert.equal(formatMidiNoteName(60), 'C4');
    assert.equal(formatMidiNoteName(36), 'C2');
    assert.equal(formatMidiNoteName(69), 'A4');
    assert.equal(formatMidiNoteName(127), 'G9');
    assert.equal(formatHexBytes([0xb0, 0x15, 0x40]), 'B0 15 40');
    assert.equal(describeMidiCc(1), 'Mod Wheel');
    assert.equal(describeMidiCc(64), 'Sustain Pedal');
    assert.equal(describeMidiCc(21), null);
  });

  it('decodes Note On, velocity-0 Note Off, explicit Note Off, CC, Pitch Bend, AT, and Program Change', () => {
    const packet = new Uint8Array([
      0x90, 0x3c, 0x64, // Ch1 Note On C4 vel 100
      0x90, 0x3c, 0x00, // Ch1 Note On vel 0 -> Note Off C4
      0x81, 0x24, 0x40, // Ch2 Note Off C2 vel 64
      0xb2, 0x15, 0x7f, // Ch3 CC 21 = 127
      0xe0, 0x00, 0x40, // Ch1 Pitch Bend center (8192 -> 0)
      0xe0, 0x7f, 0x7f, // Ch1 Pitch Bend max (16383 -> +8191)
      0xe0, 0x00, 0x00, // Ch1 Pitch Bend min (0 -> -8192)
      0xa9, 0x24, 0x55, // Ch10 Poly Pressure C2 = 85
      0xd0, 0x33,       // Ch1 Channel Aftertouch = 51
      0xc3, 0x07,       // Ch4 Program Change 7
    ]);

    const { events, runningStatus } = parseMidiPacket(packet, 0, 'port-1', 'Launchkey Mini MIDI', 100);
    assert.equal(runningStatus, 0xc3);
    assert.equal(events.length, 10);

    assert.equal(events[0]?.kind, 'note-on');
    assert.equal(events[0]?.channel, 1);
    assert.equal(events[0]?.data1, 60);
    assert.equal(events[0]?.data2, 100);
    assert.equal(events[0]?.label, 'Note On C4 (60)');

    assert.equal(events[1]?.kind, 'note-off');
    assert.equal(events[1]?.detail, 'vel 0 (Note On)');

    assert.equal(events[2]?.kind, 'note-off');
    assert.equal(events[2]?.channel, 2);
    assert.equal(events[2]?.data1, 36);

    assert.equal(events[3]?.kind, 'cc');
    assert.equal(events[3]?.channel, 3);
    assert.equal(events[3]?.data1, 21);
    assert.equal(events[3]?.data2, 127);
    assert.equal(events[3]?.label, 'CC 21');

    assert.equal(events[4]?.kind, 'pitch-bend');
    assert.equal(events[4]?.value, 0);
    assert.equal(events[5]?.value, 8191);
    assert.equal(events[6]?.value, -8192);

    assert.equal(events[7]?.kind, 'poly-pressure');
    assert.equal(events[7]?.channel, 10);
    assert.equal(events[7]?.value, 85);

    assert.equal(events[8]?.kind, 'channel-pressure');
    assert.equal(events[8]?.value, 51);

    assert.equal(events[9]?.kind, 'program-change');
    assert.equal(events[9]?.channel, 4);
    assert.equal(events[9]?.value, 7);
  });

  it('preserves running status across packets and interleaved real-time messages', () => {
    const first = parseMidiPacket(new Uint8Array([0xb0, 0x15, 0x10]), 0, 'p', 'Port A', 1);
    assert.equal(first.runningStatus, 0xb0);

    // Interleaved clock (0xF8) must not clear running status 0xB0
    const second = parseMidiPacket(
      new Uint8Array([0xf8, 0x15, 0x40, 0x16, 0x7f]),
      first.runningStatus,
      'p',
      'Port A',
      2,
    );
    assert.equal(second.runningStatus, 0xb0);
    assert.equal(second.events.length, 3);
    assert.equal(second.events[0]?.kind, 'realtime');
    assert.equal(second.events[0]?.label, 'Clock');
    assert.equal(second.events[1]?.kind, 'cc');
    assert.equal(second.events[1]?.data1, 21);
    assert.equal(second.events[1]?.data2, 64);
    assert.equal(second.events[2]?.kind, 'cc');
    assert.equal(second.events[2]?.data1, 22);
    assert.equal(second.events[2]?.data2, 127);
  });

  it('handles SysEx and System Common messages and clears running status', () => {
    const res = parseMidiPacket(
      new Uint8Array([0xf0, 0x00, 0x20, 0x29, 0xf7, 0xf2, 0x01, 0x02, 0xf6]),
      0x90,
      'p',
      'Launchkey DAW',
      10,
    );
    assert.equal(res.runningStatus, 0);
    assert.equal(res.events.length, 3);
    assert.equal(res.events[0]?.kind, 'sysex');
    assert.equal(res.events[0]?.value, 5);
    assert.equal(res.events[1]?.kind, 'system-common');
    assert.equal(res.events[1]?.label, 'Song Position');
    assert.equal(res.events[1]?.value, (0x02 << 7) | 0x01);
    assert.equal(res.events[2]?.kind, 'system-common');
    assert.equal(res.events[2]?.label, 'Tune Request');
  });

  it('handles truncated packets without throwing', () => {
    const res1 = parseMidiPacket(new Uint8Array([0xb0, 0x15]), 0, 'p', 'Port', 0);
    assert.equal(res1.events.length, 0);
    const res2 = parseMidiPacket(new Uint8Array([0x22, 0x33]), 0, 'p', 'Port', 0);
    assert.equal(res2.events.length, 0);
    const res3 = parseMidiPacket(null, 0x90, 'p', 'Port', 0);
    assert.equal(res3.events.length, 0);
    assert.equal(res3.runningStatus, 0x90);
  });
});

describe('MidiController listener coexistence', () => {
  it('delivers messages to two independent MidiController instances without clobbering', async () => {
    class FakeMidiInput extends EventTarget {
      readonly id = 'lk-1';
      readonly name = 'Launchkey Mini MK3 MIDI';
      readonly manufacturer = 'Novation';
      readonly state = 'connected';
    }

    const input = new FakeMidiInput();
    const fakeAccess = Object.assign(new EventTarget(), {
      inputs: new Map([[input.id, input]]),
    });

    const origNav = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        requestMIDIAccess: async () => fakeAccess,
      },
    });

    try {
      const synthNotes: number[] = [];
      const tempoNorms: number[] = [];
      const monitorLabels: string[] = [];

      const synthMidi = new MidiController({
        onNoteOn: (note) => synthNotes.push(note),
        onTempo: (norm) => tempoNorms.push(norm),
      });
      const monitorMidi = new MidiController({
        onMessage: (ev) => monitorLabels.push(ev.label),
      });

      await synthMidi.init();
      await monitorMidi.init();

      const emit = (bytes: number[]): void => {
        const ev = new Event('midimessage') as Event & { data: Uint8Array };
        ev.data = new Uint8Array(bytes);
        input.dispatchEvent(ev);
      };

      emit([0x90, 0x3c, 0x64]);
      emit([0xb0, MIDI_CC_TEMPO, 0x7f]);

      assert.deepEqual(synthNotes, [60]);
      assert.deepEqual(tempoNorms, [1]);
      assert.equal(midiNormToBpm(0, 40, 240), 40);
      assert.equal(midiNormToBpm(1, 40, 240), 240);
      assert.equal(midiNormToBpm(0.5, 40, 240), 140);
      assert.equal(midiNormToBpm(1, 40, 300), 300);
      assert.equal(midiNormToBpm(0, 50, 240), 50);
      assert.deepEqual(monitorLabels, ['Note On C4 (60)', 'CC 21']);

      // Disposing monitor must not stop synthMidi from receiving notes
      monitorMidi.dispose();
      emit([0x90, 0x40, 0x50]);
      assert.deepEqual(synthNotes, [60, 64]);
      assert.deepEqual(monitorLabels, ['Note On C4 (60)', 'CC 21']);

      synthMidi.dispose();
    } finally {
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: origNav,
      });
    }
  });
});

describe('MidiMonitorStore', () => {
  it('groups notes and CCs, hides clock by default, tracks ranges, labels, filters, and exports', () => {
    const store = new MidiMonitorStore(10);

    const push = (bytes: number[], portName: string, ts: number): boolean => {
      const { events } = parseMidiPacket(new Uint8Array(bytes), 0, portName, portName, ts);
      let any = false;
      for (const ev of events) {
        if (store.record(ev)) any = true;
      }
      return any;
    };

    // Clock hidden by default
    assert.equal(push([0xf8], 'Launchkey Mini MIDI', 100), false);
    assert.equal(store.getSnapshot().hiddenRealtimeCount, 1);

    // Note on + off group into one discovered control without polluting vel range with 0
    push([0x99, 0x24, 0x64], 'Launchkey Mini MIDI', 200);
    push([0x89, 0x24, 0x00], 'Launchkey Mini MIDI', 300);

    // Relative-looking encoder CC values
    push([0xb0, 0x15, 0x3f], 'Launchkey Mini DAW', 400);
    push([0xb0, 0x15, 0x41], 'Launchkey Mini DAW', 450);

    const discAll = store.getDiscovered();
    assert.equal(discAll.length, 2);

    const ccRow = discAll.find((d) => d.groupKind === 'cc');
    assert.ok(ccRow);
    assert.equal(ccRow.portName, 'Launchkey Mini DAW');
    assert.equal(ccRow.code, 'CC 21');
    assert.equal(formatValueRange(ccRow), '63 / 65');
    store.setCustomLabel(ccRow.key, 'Knob 1');

    const noteRow = discAll.find((d) => d.groupKind === 'note');
    assert.ok(noteRow);
    assert.equal(noteRow.channel, 10);
    assert.equal(noteRow.code, 'Note 36 (C2)');
    assert.equal(noteRow.count, 2);
    assert.equal(noteRow.lastValue, 100);
    assert.equal(noteRow.minValue, 100);
    assert.equal(noteRow.maxValue, 100);

    // Filtering
    assert.equal(store.getDiscovered({ port: 'Launchkey Mini DAW' }).length, 1);
    assert.equal(store.getDiscovered({ channel: '10' }).length, 1);
    assert.equal(store.getDiscovered({ kind: 'cc' }).length, 1);

    // Exports include custom label
    const json = JSON.parse(
      store.formatSummaryJson(['Launchkey Mini MIDI', 'Launchkey Mini DAW']),
    ) as {
      discoveredCount: number;
      hiddenRealtimeCount: number;
      discovered: Array<{ label?: string; code: string }>;
    };
    assert.equal(json.discoveredCount, 2);
    assert.equal(json.hiddenRealtimeCount, 1);
    assert.equal(json.discovered.find((d) => d.code === 'CC 21')?.label, 'Knob 1');

    const txt = store.formatSummaryText(['Launchkey Mini MIDI', 'Launchkey Mini DAW']);
    assert.ok(txt.includes('Knob 1'));
    assert.ok(txt.includes('Launchkey Mini DAW'));

    // Pause prevents recording into log/discovered
    store.setPaused(true);
    assert.equal(push([0xb0, 0x16, 0x20], 'Launchkey Mini DAW', 500), false);
    assert.equal(store.getDiscovered().length, 2);
    store.setPaused(false);

    // Include real-time works
    store.setIncludeRealtime(true);
    assert.equal(push([0xf8], 'Launchkey Mini MIDI', 600), true);

    // Event ring cap respected
    for (let i = 0; i < 15; i++) {
      push([0xb0, 0x17, i], 'Launchkey Mini DAW', 700 + i);
    }
    assert.equal(store.getSnapshot().events.length, 10);

    // Clear resets state
    store.clear();
    assert.equal(store.getSnapshot().events.length, 0);
    assert.equal(store.getDiscovered().length, 0);
    assert.equal(store.getSnapshot().hiddenRealtimeCount, 0);
  });
});

describe('MidiSectionPager & all 6 synths', () => {
  it('covers every non-kbd range control exactly once with zero toggles or selects', () => {
    const checkCoverage = (
      pages: readonly { id: string; row: number; params: readonly string[] }[],
      specs: readonly { id: string; module: string; kind: string }[],
      byId: Record<string, { kind: string }>,
      expectedRows: readonly number[],
    ): void => {
      const seenPageIds = new Set<string>();
      const seenParams = new Set<string>();
      const rows = new Set<number>();

      for (const page of pages) {
        assert.ok(!seenPageIds.has(page.id), `duplicate page id: ${page.id}`);
        seenPageIds.add(page.id);
        rows.add(page.row);
        assert.ok(page.params.length >= 1 && page.params.length <= MIDI_CC_KNOB_COUNT);
        for (const p of page.params) {
          assert.ok(!seenParams.has(p), `duplicate param in pages: ${p}`);
          seenParams.add(p);
          const spec = byId[p];
          assert.ok(spec, `missing spec for ${p}`);
          assert.ok(
            spec.kind === 'slider' || spec.kind === 'bipolar' || spec.kind === 'knob',
            `non-range control ${p} (${spec.kind}) must not be in MIDI knob pages`,
          );
        }
      }

      assert.deepEqual([...rows].sort((a, b) => a - b), expectedRows);

      const expectedRangeParams = specs
        .filter(
          (s) =>
            s.module !== 'kbd' &&
            (s.kind === 'slider' || s.kind === 'bipolar' || s.kind === 'knob'),
        )
        .map((s) => s.id)
        .sort();
      assert.deepEqual([...seenParams].sort(), expectedRangeParams);
    };

    checkCoverage(ARP2600_MIDI_PAGES, PARAM_SPECS, PARAM_BY_ID, [0, 1, 2]);
    checkCoverage(ARP2600M_MIDI_PAGES, ARP2600M_PARAM_SPECS, M2600_PARAM_BY_ID, [0, 1, 2]);
    checkCoverage(MS20_MIDI_PAGES, MS20_PARAM_SPECS, MS20_PARAM_BY_ID, [0, 1, 2, 3]);

    // modwave: all knob / bipolar specs (excludes select/toggle)
    const modwaveSeen = new Set<string>();
    for (const page of MODWAVE_MIDI_PAGES) {
      assert.ok(page.params.length >= 1 && page.params.length <= MIDI_CC_KNOB_COUNT);
      for (const p of page.params) {
        assert.ok(!modwaveSeen.has(p), `duplicate modwave param: ${p}`);
        modwaveSeen.add(p);
        const kind = MODWAVE_PARAM_BY_ID[p].kind;
        assert.ok(kind === 'knob' || kind === 'bipolar', `unexpected modwave kind ${kind} for ${p}`);
      }
    }
    const expectedModwave = MODWAVE_PARAM_SPECS
      .filter((s) => s.kind === 'knob' || s.kind === 'bipolar')
      .map((s) => s.id)
      .sort();
    assert.deepEqual([...modwaveSeen].sort(), expectedModwave);

    // opsix: all 44 continuous params (excludes 7 discrete selects/toggles)
    const opsixExcluded = new Set([
      'algorithm',
      'filterType',
      'lfo1Shape',
      'lfo2Shape',
      'lfo3Shape',
      'unisonVoices',
      'fxModType',
    ]);
    const opsixSeen = new Set<string>();
    for (const page of OPSIX_MIDI_PAGES) {
      assert.ok(page.params.length >= 1 && page.params.length <= MIDI_CC_KNOB_COUNT);
      for (const p of page.params) {
        assert.ok(!opsixSeen.has(p), `duplicate opsix param: ${p}`);
        assert.ok(OPSIX_PARAM_BY_ID[p]);
        assert.ok(!opsixExcluded.has(p), `excluded opsix discrete param mapped: ${p}`);
        opsixSeen.add(p);
      }
    }
    const expectedOpsix = OPSIX_PARAM_SPECS
      .filter((s) => !opsixExcluded.has(s.id))
      .map((s) => s.id)
      .sort();
    assert.deepEqual([...opsixSeen].sort(), expectedOpsix);

    // wavestate: all 36 continuous params (excludes discrete selects/toggles and integer header inputs)
    const wavestateExcluded = new Set([
      'scaleQuantize',
      'stepSeqTarget',
      'vectorCurve',
      'vectorEnvMode',
      'filterType',
      'lfoShape',
      'lfo2Shape',
      'modType',
      'sample',
      'masterResetSteps',
      'stepProbability',
    ]);
    const wavestateSeen = new Set<string>();
    for (const page of WAVESTATE_MIDI_PAGES) {
      assert.ok(page.params.length >= 1 && page.params.length <= MIDI_CC_KNOB_COUNT);
      for (const p of page.params) {
        assert.ok(!wavestateSeen.has(p), `duplicate wavestate param: ${p}`);
        assert.ok(WAVESTATE_PARAM_BY_ID[p]);
        assert.ok(!wavestateExcluded.has(p), `excluded wavestate discrete param mapped: ${p}`);
        wavestateSeen.add(p);
      }
    }
    const expectedWavestate = WAVESTATE_PARAM_SPECS
      .filter((s) => !wavestateExcluded.has(s.id))
      .map((s) => s.id)
      .sort();
    assert.deepEqual([...wavestateSeen].sort(), expectedWavestate);
  });

  it('supports 2D paging cleanly across MS-20, modwave, opsix, and wavestate', () => {
    const ms20 = new MidiSectionPager({ pages: MS20_MIDI_PAGES, initialPageId: 'master' });
    assert.equal(ms20.getRowCount(), 4);
    assert.equal(ms20.handleControlChange(MIDI_CC_PAGE_RIGHT, 127), true);
    assert.equal(ms20.getActivePage().id, 'vco1');
    assert.equal(ms20.handleControlChange(MIDI_CC_PAGE_DOWN, 127), true);
    assert.equal(ms20.getActivePage().id, 'hpf');

    const mw = new MidiSectionPager({ pages: MODWAVE_MIDI_PAGES, initialPageId: 'modknobs' });
    assert.equal(mw.getRowCount(), 4);
    assert.equal(mw.handleControlChange(MIDI_CC_PAGE_RIGHT, 127), true);
    assert.equal(mw.getActivePage().id, 'osc1');
    assert.equal(mw.handleControlChange(MIDI_CC_PAGE_DOWN, 127), true);
    assert.equal(mw.getActivePage().id, 'ampEnv');

    const ox = new MidiSectionPager({ pages: OPSIX_MIDI_PAGES, initialPageId: 'op_ratios' });
    assert.equal(ox.getRowCount(), 3);
    assert.equal(ox.handleControlChange(MIDI_CC_PAGE_RIGHT, 127), true);
    assert.equal(ox.getActivePage().id, 'op_levels');
    assert.equal(ox.handleControlChange(MIDI_CC_PAGE_DOWN, 127), true);
    assert.equal(ox.getActivePage().id, 'egs');

    const ws = new MidiSectionPager({ pages: WAVESTATE_MIDI_PAGES, initialPageId: 'vector' });
    assert.equal(ws.getRowCount(), 3);
    assert.equal(ws.handleControlChange(MIDI_CC_PAGE_DOWN, 127), true);
    assert.equal(ws.getActivePage().id, 'filter_eg');
    assert.equal(ws.handleControlChange(MIDI_CC_PAGE_LEFT, 127), true);
    assert.equal(ws.getActivePage().id, 'amp_eg');
  });

  it('navigates left/right/up/down via CC 104–107 and maps CC 22–28 strictly to active page ranges', () => {
    const applied: Array<{ param: string; value: number; cc: number }> = [];
    const visitedPages: string[] = [];

    const pager = new MidiSectionPager({
      pages: ARP2600_MIDI_PAGES,
      initialPageId: 'preamp',
      onParamCc: (param, norm, cc) => {
        const spec = PARAM_BY_ID[param];
        applied.push({ param, value: mapMidiNormToSpec(norm, spec), cc });
      },
      onPageChange: (snap) => visitedPages.push(snap.page.id),
    });

    assert.equal(pager.getActivePage().id, 'preamp');
    assert.equal(formatMidiPageCcRange(1), 'CC22');
    assert.equal(formatMidiPageCcRange(2), 'CC22–23');

    // PREAMPLIFIER has only 1 range control: CC 22 maps to preampGain, CC 23 is ignored
    assert.equal(pager.handleControlChange(22, 127), true);
    assert.equal(pager.handleControlChange(23, 127), false);
    assert.deepEqual(applied, [{ param: 'preampGain', value: 1, cc: 22 }]);

    // Release event (0..63) on CC 104 must be ignored
    assert.equal(pager.handleControlChange(MIDI_CC_PAGE_RIGHT, 0), false);
    assert.equal(pager.getActivePage().id, 'preamp');

    // Press CC 104 (right) -> VCO-1 (2 range controls: CC 22 & CC 23)
    assert.equal(pager.handleControlChange(MIDI_CC_PAGE_RIGHT, 127), true);
    assert.equal(pager.getActivePage().id, 'vco1');
    assert.equal(pager.handleControlChange(22, 64), true);
    assert.equal(pager.handleControlChange(23, 0), true);
    assert.equal(pager.handleControlChange(24, 127), false);
    assert.equal(applied[1]?.param, 'vco1Freq');
    assert.equal(applied[2]?.param, 'vco1Fine');
    assert.equal(applied[2]?.value, -1);

    // Press CC 105 (left) -> back to PREAMPLIFIER; extra left clamps at edge
    assert.equal(pager.handleControlChange(MIDI_CC_PAGE_LEFT, 127), true);
    assert.equal(pager.getActivePage().id, 'preamp');
    pager.handleControlChange(MIDI_CC_PAGE_LEFT, 127);
    assert.equal(pager.getActivePage().id, 'preamp');

    // Move right to VCF (anchor 4.5), down (CC 107) -> VCF AUDIO, down -> VOLTAGE PROCESSORS, up (CC 106) -> VCF AUDIO
    pager.selectPage('vcf');
    assert.equal(pager.handleControlChange(MIDI_CC_PAGE_DOWN, 127), true);
    assert.equal(pager.getActivePage().id, 'vcf_audio');
    assert.equal(pager.handleControlChange(MIDI_CC_PAGE_DOWN, 127), true);
    assert.equal(pager.getActivePage().id, 'vp');
    assert.equal(pager.handleControlChange(MIDI_CC_PAGE_UP, 127), true);
    assert.equal(pager.getActivePage().id, 'vcf_audio');
    // Up again -> VCF
    assert.equal(pager.handleControlChange(MIDI_CC_PAGE_UP, 127), true);
    assert.equal(pager.getActivePage().id, 'vcf');

    assert.deepEqual(visitedPages, ['vco1', 'preamp', 'vcf', 'vcf_audio', 'vp', 'vcf_audio', 'vcf']);
  });

  it('delivers raw CC values through MidiController.onControlChange', async () => {
    class FakeMidiInput extends EventTarget {
      readonly id = 'lk-cc';
      readonly name = 'Launchkey Mini';
      readonly manufacturer = 'Novation';
      readonly state = 'connected';
    }
    const input = new FakeMidiInput();
    const fakeAccess = Object.assign(new EventTarget(), {
      inputs: new Map([[input.id, input]]),
    });
    const origNav = globalThis.navigator;
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { requestMIDIAccess: async () => fakeAccess },
    });

    try {
      const seen: Array<[number, number]> = [];
      const midi = new MidiController({
        onControlChange: (cc, value) => seen.push([cc, value]),
      });
      await midi.init();

      const ev = new Event('midimessage') as Event & { data: Uint8Array };
      ev.data = new Uint8Array([0xb0, 22, 90, 0xb0, 104, 127]);
      input.dispatchEvent(ev);

      assert.deepEqual(seen, [
        [22, 90],
        [104, 127],
      ]);
      midi.dispose();
    } finally {
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: origNav,
      });
    }
  });
});
