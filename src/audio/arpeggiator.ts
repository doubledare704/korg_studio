import type { ArpMode } from '../shared/messages.ts';

export interface ArpeggiatorCallbacks {
  onNoteOn?: (midi: number, velocity: number) => void;
  onNoteOff?: (midi: number) => void;
}

export class Arpeggiator {
  onNoteOn?: (midi: number, velocity: number) => void;
  onNoteOff?: (midi: number) => void;

  private mode: ArpMode = 'off';
  private bpm = 120;
  private latch = false;
  private gateLength = 0.65;

  private heldNotes = new Map<number, number>(); // midi -> velocity
  private latchedNotes = new Map<number, number>(); // midi -> velocity
  private directNotes = new Set<number>();

  private activeNote: number | null = null;
  private stepIndex = 0;
  private direction: 1 | -1 = 1;
  private lastRandomIndex = -1;

  private stepTimer: ReturnType<typeof setTimeout> | null = null;
  private gateTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;

  constructor(callbacks?: ArpeggiatorCallbacks) {
    if (callbacks) {
      this.onNoteOn = callbacks.onNoteOn;
      this.onNoteOff = callbacks.onNoteOff;
    }
  }

  getMode(): ArpMode {
    return this.mode;
  }

  getBpm(): number {
    return this.bpm;
  }

  isLatch(): boolean {
    return this.latch;
  }

  getGateLength(): number {
    return this.gateLength;
  }

  getActiveNotes(): number[] {
    return this.getPoolNotes();
  }

  setMode(mode: ArpMode): void {
    if (this.mode === mode) return;
    const wasOff = this.mode === 'off';
    this.mode = mode;

    if (wasOff) {
      for (const midi of this.directNotes) {
        this.onNoteOff?.(midi);
      }
      this.directNotes.clear();
      this.resetCursor();
      if (this.getPoolNotes().length > 0) {
        this.startLoop();
      }
      return;
    }

    if (mode === 'off') {
      this.stopLoop();
      this.releaseActiveNote();
      this.latchedNotes.clear();
      for (const [midi, vel] of this.heldNotes) {
        this.latchedNotes.set(midi, vel);
      }
      return;
    }

    // Changing between active arp patterns keeps playback running smoothly.
    this.resetCursor();
  }

  setBpm(bpm: number): void {
    if (!Number.isFinite(bpm)) return;
    this.bpm = Math.max(40, Math.min(300, bpm));
  }

  setLatch(latch: boolean): void {
    if (this.latch === latch) return;
    this.latch = latch;
    if (!latch) {
      this.latchedNotes.clear();
      for (const [midi, vel] of this.heldNotes) {
        this.latchedNotes.set(midi, vel);
      }
      if (this.mode !== 'off' && this.heldNotes.size === 0) {
        this.stopLoop();
        this.releaseActiveNote();
      }
    } else if (this.heldNotes.size > 0) {
      this.latchedNotes.clear();
      for (const [midi, vel] of this.heldNotes) {
        this.latchedNotes.set(midi, vel);
      }
    }
  }

  setGateLength(gateLength: number): void {
    if (!Number.isFinite(gateLength)) return;
    this.gateLength = Math.max(0.1, Math.min(0.95, gateLength));
  }

  noteOn(midi: number, velocity = 0.85): void {
    if (this.disposed) return;
    const clampedVel = Math.max(0.01, Math.min(1, Number.isFinite(velocity) ? velocity : 0.85));

    const wasHoldingNone = this.heldNotes.size === 0;
    this.heldNotes.set(midi, clampedVel);

    if (this.latch) {
      if (wasHoldingNone) {
        this.latchedNotes.clear();
        this.resetCursor();
      }
      this.latchedNotes.set(midi, clampedVel);
    } else {
      this.latchedNotes.set(midi, clampedVel);
    }

    if (this.mode === 'off') {
      this.directNotes.add(midi);
      this.onNoteOn?.(midi, clampedVel);
      return;
    }

    if (this.stepTimer === null) {
      this.resetCursor();
      this.startLoop();
    }
  }

  noteOff(midi: number): void {
    if (this.disposed) return;
    this.heldNotes.delete(midi);

    if (!this.latch) {
      this.latchedNotes.delete(midi);
    }

    if (this.mode === 'off') {
      if (this.directNotes.delete(midi)) {
        this.onNoteOff?.(midi);
      }
      return;
    }

    if (this.getPoolNotes().length === 0) {
      this.stopLoop();
      this.releaseActiveNote();
      this.resetCursor();
    }
  }

  clear(): void {
    this.stopLoop();
    this.releaseActiveNote();
    for (const midi of this.directNotes) {
      this.onNoteOff?.(midi);
    }
    this.directNotes.clear();
    this.heldNotes.clear();
    this.latchedNotes.clear();
    this.resetCursor();
  }

  dispose(): void {
    this.disposed = true;
    this.clear();
  }

  private getPoolNotes(): number[] {
    const source = this.latch ? this.latchedNotes : this.heldNotes;
    return Array.from(source.keys()).sort((a, b) => a - b);
  }

  private getVelocity(midi: number): number {
    const source = this.latch ? this.latchedNotes : this.heldNotes;
    return source.get(midi) ?? 0.85;
  }

  private resetCursor(): void {
    this.stepIndex = 0;
    this.direction = 1;
    this.lastRandomIndex = -1;
  }

  private startLoop(): void {
    this.stopLoop();
    this.tick();
  }

  private stopLoop(): void {
    if (this.stepTimer !== null) {
      clearTimeout(this.stepTimer);
      this.stepTimer = null;
    }
    if (this.gateTimer !== null) {
      clearTimeout(this.gateTimer);
      this.gateTimer = null;
    }
  }

  private releaseActiveNote(): void {
    if (this.gateTimer !== null) {
      clearTimeout(this.gateTimer);
      this.gateTimer = null;
    }
    if (this.activeNote !== null) {
      const note = this.activeNote;
      this.activeNote = null;
      this.onNoteOff?.(note);
    }
  }

  private pickNextNote(notes: readonly number[]): number | null {
    const len = notes.length;
    if (len === 0) return null;
    if (len === 1) {
      this.stepIndex = 1;
      this.direction = 1;
      this.lastRandomIndex = 0;
      return notes[0] ?? null;
    }

    let idx = 0;
    switch (this.mode) {
      case 'up':
        idx = this.stepIndex % len;
        this.stepIndex = (idx + 1) % len;
        break;
      case 'down':
        idx = (len - 1 - (this.stepIndex % len) + len) % len;
        this.stepIndex = (this.stepIndex + 1) % len;
        break;
      case 'updown': {
        if (this.stepIndex >= len) this.stepIndex = len - 1;
        if (this.stepIndex < 0) this.stepIndex = 0;
        idx = this.stepIndex;
        let next = idx + this.direction;
        if (next >= len) {
          this.direction = -1;
          next = len - 2;
        } else if (next < 0) {
          this.direction = 1;
          next = 1;
        }
        this.stepIndex = next;
        break;
      }
      case 'random': {
        idx = Math.floor(Math.random() * len);
        if (idx === this.lastRandomIndex) {
          idx = (idx + 1 + Math.floor(Math.random() * (len - 1))) % len;
        }
        this.lastRandomIndex = idx;
        break;
      }
      default:
        return null;
    }

    return notes[idx] ?? null;
  }

  private tick(): void {
    if (this.disposed || this.mode === 'off') {
      this.stopLoop();
      this.releaseActiveNote();
      return;
    }

    // Ensure the previous step note is released cleanly before triggering the next one.
    this.releaseActiveNote();

    const notes = this.getPoolNotes();
    const midi = this.pickNextNote(notes);
    if (midi === null) {
      this.stopLoop();
      return;
    }

    const stepMs = 60_000 / this.bpm / 4; // 16th-note resolution
    const gateMs = Math.max(8, Math.min(stepMs - 2, stepMs * this.gateLength));

    this.activeNote = midi;
    this.onNoteOn?.(midi, this.getVelocity(midi));

    this.gateTimer = setTimeout(() => {
      this.releaseActiveNote();
    }, gateMs);

    this.stepTimer = setTimeout(() => {
      this.tick();
    }, stepMs);
  }
}
