import { Arpeggiator } from '../../audio/arpeggiator.ts';
import type { ArpMode } from '../../shared/messages.ts';

export interface NoteRouterDeps {
  onBeforeNoteOn?: () => void;
  onAudioNoteOn: (midi: number, velocity: number) => void;
  onAudioNoteOff: (midi: number) => void;
  onAudioAllNotesOff: () => void;
  onVisualNoteChange: (midi: number, down: boolean) => void;
  onArpStateChange?: (mode: ArpMode, bpm: number, latched: boolean) => void;
  onHoldStateChange?: (held: boolean) => void;
  defaultVelocity?: number;
  clearRange?: readonly [number, number];
}

export interface NoteRouter {
  noteOn(midi: number, velocity: number): void;
  noteOff(midi: number): void;
  setHold(held: boolean): void;
  setSustain(down: boolean): void;
  setArpMode(mode: ArpMode): void;
  setArpBpm(bpm: number): void;
  setArpLatch(latched: boolean): void;
  releaseAll(): void;
  dispose(): void;
}

export function createNoteRouter(deps: NoteRouterDeps): NoteRouter {
  const heldInputNotes = new Set<number>();
  const sustainedNotes = new Set<number>();
  const defaultVelocity = deps.defaultVelocity ?? 0.88;
  const [clearMin, clearMax] = deps.clearRange ?? [24, 96];

  let holdEnabled = false;
  let sustainPedalDown = false;
  let arpMode: ArpMode = 'off';

  const arpeggiator = new Arpeggiator({
    onNoteOn: (midi, velocity) => {
      deps.onAudioNoteOn(midi, velocity);
      deps.onVisualNoteChange(midi, true);
    },
    onNoteOff: (midi) => {
      deps.onAudioNoteOff(midi);
      deps.onVisualNoteChange(midi, false);
    },
  });

  const emitArpState = (): void => {
    deps.onArpStateChange?.(arpMode, arpeggiator.getBpm(), arpeggiator.isLatch());
  };

  const flushSustained = (): void => {
    if (holdEnabled || sustainPedalDown) return;
    for (const midi of sustainedNotes) {
      if (!heldInputNotes.has(midi)) {
        deps.onAudioNoteOff(midi);
        deps.onVisualNoteChange(midi, false);
      }
    }
    sustainedNotes.clear();
  };

  return {
    noteOn(midi: number, velocity: number): void {
      deps.onBeforeNoteOn?.();
      heldInputNotes.add(midi);
      sustainedNotes.delete(midi);
      if (arpMode !== 'off') {
        arpeggiator.noteOn(midi, velocity);
        return;
      }
      deps.onAudioNoteOn(midi, velocity);
      deps.onVisualNoteChange(midi, true);
    },

    noteOff(midi: number): void {
      heldInputNotes.delete(midi);
      if (arpMode !== 'off') {
        arpeggiator.noteOff(midi);
        return;
      }
      if (holdEnabled || sustainPedalDown) {
        sustainedNotes.add(midi);
        return;
      }
      deps.onAudioNoteOff(midi);
      deps.onVisualNoteChange(midi, false);
    },

    setHold(held: boolean): void {
      holdEnabled = held;
      deps.onHoldStateChange?.(held);
      flushSustained();
    },

    setSustain(down: boolean): void {
      sustainPedalDown = down;
      flushSustained();
    },

    setArpMode(mode: ArpMode): void {
      if (arpMode === mode) return;
      if (mode === 'off') {
        arpeggiator.clear();
      } else if (arpMode === 'off') {
        for (const midi of heldInputNotes) {
          deps.onAudioNoteOff(midi);
          deps.onVisualNoteChange(midi, false);
          arpeggiator.noteOn(midi, defaultVelocity);
        }
      }
      arpMode = mode;
      arpeggiator.setMode(mode);
      emitArpState();
    },

    setArpBpm(bpm: number): void {
      arpeggiator.setBpm(bpm);
      emitArpState();
    },

    setArpLatch(latched: boolean): void {
      arpeggiator.setLatch(latched);
      emitArpState();
    },

    releaseAll(): void {
      heldInputNotes.clear();
      sustainedNotes.clear();
      arpeggiator.clear();
      deps.onAudioAllNotesOff();
      for (let midi = clearMin; midi <= clearMax; midi++) {
        deps.onVisualNoteChange(midi, false);
      }
    },

    dispose(): void {
      arpeggiator.dispose();
    },
  };
}
