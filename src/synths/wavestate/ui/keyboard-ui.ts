import type { ArpMode } from '../../../shared/messages.ts';
import { midiToNoteName } from '../shared/scales.ts';
import { makeEl } from './knob-control.ts';

const ARP_MODES: readonly ArpMode[] = ['off', 'up', 'down', 'updown', 'random'];
const ARP_MODE_LABELS: readonly string[] = ['Off', 'Up', 'Down', 'Up-Down', 'Random'];

// QWERTY -> semitone offset relative to base keyboard octave
const QWERTY_MAP: Record<string, number> = {
  z: 0, s: 1, x: 2, d: 3, c: 4, v: 5, g: 6, b: 7, h: 8, n: 9, j: 10, m: 11, ',': 12,
  q: 12, '2': 13, w: 14, '3': 15, e: 16, r: 17, '5': 18, t: 19, '6': 20, y: 21, '7': 22, u: 23,
  i: 24, '9': 25, o: 26, '0': 27, p: 28,
};

export interface WavestateKeyboardCallbacks {
  onNoteOn: (midi: number, velocity: number) => void;
  onNoteOff: (midi: number) => void;
  onPitchBend: (value: number) => void;
  onModWheel: (value: number) => void;
  onArpModeChange: (mode: ArpMode) => void;
  onArpBpmChange: (bpm: number) => void;
  onArpLatchChange: (latched: boolean) => void;
  onHoldChange: (held: boolean) => void;
  onPanic: () => void;
  onWindowBlur?: () => void;
}

/**
 * Korg wavestate performance deck (Octave, Arp, BPM, Latch, Hold, Panic,
 * MIDI status pill, Pitch/Mod wheels) and 37-key keyboard (C2–C5) with
 * pointer glissando and QWERTY bindings.
 */
export class WavestateKeyboardUI {
  readonly root: HTMLElement;

  private readonly callbacks: WavestateKeyboardCallbacks;
  private readonly keyButtons = new Map<number, HTMLButtonElement>();
  private readonly activePointerNotes = new Map<number, number>();
  private readonly heldQwerty = new Set<string>();
  private readonly arpSel: HTMLSelectElement;
  private readonly bpmInput: HTMLInputElement;
  private readonly latchBtn: HTMLButtonElement;
  private readonly holdBtn: HTMLButtonElement;
  private readonly midiLed: HTMLElement;
  private readonly midiText: HTMLElement;
  private readonly pbInput: HTMLInputElement;
  private readonly modInput: HTMLInputElement;

  private octaveOffset = 0; // -2..+2 for QWERTY
  private holdActive = false;
  private latchActive = false;

  private readonly onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.repeat || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (document.querySelector('dialog[open]')) return;
    const target = ev.target;
    if (
      target instanceof HTMLElement &&
      (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')
    ) {
      return;
    }
    const k = ev.key.toLowerCase();
    const semi = QWERTY_MAP[k];
    if (semi === undefined || this.heldQwerty.has(k)) return;
    this.heldQwerty.add(k);
    this.callbacks.onNoteOn(48 + this.octaveOffset * 12 + semi, 0.85);
  };

  private readonly onKeyUp = (ev: KeyboardEvent): void => {
    const k = ev.key.toLowerCase();
    const semi = QWERTY_MAP[k];
    if (semi === undefined || !this.heldQwerty.has(k)) return;
    this.heldQwerty.delete(k);
    this.callbacks.onNoteOff(48 + this.octaveOffset * 12 + semi);
  };

  private readonly onWindowBlur = (): void => {
    this.heldQwerty.clear();
    this.callbacks.onWindowBlur?.();
  };

  constructor(callbacks: WavestateKeyboardCallbacks) {
    this.callbacks = callbacks;

    this.root = makeEl('section', 'ws-plate');
    this.root.setAttribute('aria-label', 'Performance Deck and 37-Key Keyboard');

    const perfBar = makeEl('div', 'ws-perf-bar');
    const perfLeft = makeEl('div', 'ws-perf-group');

    const octLabel = makeEl('span', 'ws-seq-inline-ctrl', 'OCT 0');
    const octDown = makeEl('button', 'ws-btn ws-btn--icon', '−');
    octDown.type = 'button';
    octDown.setAttribute('aria-label', 'Octave down');
    const octUp = makeEl('button', 'ws-btn ws-btn--icon', '+');
    octUp.type = 'button';
    octUp.setAttribute('aria-label', 'Octave up');
    const syncOct = (): void => {
      octLabel.textContent = `OCT ${this.octaveOffset > 0 ? `+${this.octaveOffset}` : this.octaveOffset}`;
    };
    octDown.addEventListener('click', () => {
      this.octaveOffset = Math.max(-2, this.octaveOffset - 1);
      syncOct();
    });
    octUp.addEventListener('click', () => {
      this.octaveOffset = Math.min(2, this.octaveOffset + 1);
      syncOct();
    });

    const arpWrap = makeEl('label', 'ws-seq-inline-ctrl', 'ARP');
    this.arpSel = makeEl('select');
    ARP_MODES.forEach((m, i) => {
      const o = makeEl('option', undefined, ARP_MODE_LABELS[i]);
      o.value = m;
      this.arpSel.appendChild(o);
    });
    this.arpSel.addEventListener('change', () => this.callbacks.onArpModeChange(this.arpSel.value as ArpMode));
    arpWrap.appendChild(this.arpSel);

    const bpmWrap = makeEl('label', 'ws-seq-inline-ctrl', 'BPM');
    this.bpmInput = makeEl('input');
    this.bpmInput.type = 'number';
    this.bpmInput.min = '40';
    this.bpmInput.max = '300';
    this.bpmInput.value = '120';
    this.bpmInput.addEventListener('change', () => this.callbacks.onArpBpmChange(Number(this.bpmInput.value)));
    bpmWrap.appendChild(this.bpmInput);

    this.latchBtn = makeEl('button', 'ws-btn ws-btn--toggle', 'LATCH');
    this.latchBtn.type = 'button';
    this.latchBtn.setAttribute('aria-pressed', 'false');
    this.latchBtn.addEventListener('click', () => {
      this.latchActive = !this.latchActive;
      this.latchBtn.setAttribute('aria-pressed', String(this.latchActive));
      this.callbacks.onArpLatchChange(this.latchActive);
    });

    this.holdBtn = makeEl('button', 'ws-btn ws-btn--amber', 'HOLD');
    this.holdBtn.type = 'button';
    this.holdBtn.setAttribute('aria-pressed', 'false');
    this.holdBtn.addEventListener('click', () => {
      this.holdActive = !this.holdActive;
      this.holdBtn.setAttribute('aria-pressed', String(this.holdActive));
      this.callbacks.onHoldChange(this.holdActive);
    });

    const panicBtn = makeEl('button', 'ws-btn ws-btn--danger', 'PANIC');
    panicBtn.type = 'button';
    panicBtn.addEventListener('click', () => {
      this.holdActive = false;
      this.holdBtn.setAttribute('aria-pressed', 'false');
      this.heldQwerty.clear();
      this.activePointerNotes.clear();
      this.callbacks.onPanic();
      for (const btn of this.keyButtons.values()) btn.setAttribute('aria-pressed', 'false');
    });

    perfLeft.append(octDown, octLabel, octUp, arpWrap, bpmWrap, this.latchBtn, this.holdBtn, panicBtn);

    const midiStatusWrap = makeEl('div', 'ws-midi-status');
    this.midiLed = makeEl('span', 'ws-midi-led');
    this.midiLed.dataset.connected = 'false';
    this.midiText = makeEl('span', undefined, 'MIDI: Initializing…');
    midiStatusWrap.append(this.midiLed, this.midiText);

    perfBar.append(perfLeft, midiStatusWrap);

    const keybedWrap = makeEl('div', 'ws-keybed-wrap');
    const wheels = makeEl('div', 'ws-wheels');

    const pbWrap = makeEl('div', 'ws-wheel');
    this.pbInput = makeEl('input', 'ws-wheel__input');
    this.pbInput.type = 'range';
    this.pbInput.min = '-1';
    this.pbInput.max = '1';
    this.pbInput.step = '0.01';
    this.pbInput.value = '0';
    this.pbInput.setAttribute('aria-label', 'Pitch bend wheel');
    this.pbInput.addEventListener('input', () => this.callbacks.onPitchBend(Number(this.pbInput.value)));
    const resetPb = (): void => {
      this.pbInput.value = '0';
      this.callbacks.onPitchBend(0);
    };
    this.pbInput.addEventListener('pointerup', resetPb);
    this.pbInput.addEventListener('pointercancel', resetPb);
    this.pbInput.addEventListener('keyup', resetPb);
    pbWrap.append(this.pbInput, makeEl('span', 'ws-wheel__label', 'BEND'));

    const modWrap = makeEl('div', 'ws-wheel');
    this.modInput = makeEl('input', 'ws-wheel__input');
    this.modInput.type = 'range';
    this.modInput.min = '0';
    this.modInput.max = '1';
    this.modInput.step = '0.01';
    this.modInput.value = '0';
    this.modInput.setAttribute('aria-label', 'Modulation wheel');
    this.modInput.addEventListener('input', () => this.callbacks.onModWheel(Number(this.modInput.value)));
    modWrap.append(this.modInput, makeEl('span', 'ws-wheel__label', 'MOD'));
    wheels.append(pbWrap, modWrap);

    const keyScroll = makeEl('div', 'ws-keyboard-scroll');
    const keyboard = makeEl('div', 'ws-keyboard');
    keyboard.setAttribute('aria-label', '37-note keyboard C2 to C5');

    const blackPcs = new Set([1, 3, 6, 8, 10]);
    let whiteIdx = 0;
    for (let midi = 36; midi <= 72; midi++) {
      const isBlack = blackPcs.has(midi % 12);
      const btn = makeEl('button', isBlack ? 'ws-key ws-key--black' : 'ws-key ws-key--white');
      btn.type = 'button';
      btn.dataset.midi = String(midi);
      btn.setAttribute('aria-pressed', 'false');
      btn.setAttribute('aria-label', midiToNoteName(midi));
      if (isBlack) {
        btn.style.left = `calc(${whiteIdx} * var(--ws-key-w) - var(--ws-key-b) / 2)`;
      } else {
        if (midi % 12 === 0) btn.textContent = midiToNoteName(midi);
        whiteIdx++;
      }
      this.keyButtons.set(midi, btn);
      keyboard.appendChild(btn);
    }

    const midiFromEvent = (ev: PointerEvent): number | null => {
      const hit = document.elementFromPoint(ev.clientX, ev.clientY);
      if (!(hit instanceof HTMLElement)) return null;
      const keyBtn = hit.closest('.ws-key');
      if (!(keyBtn instanceof HTMLElement) || !keyBtn.dataset.midi) return null;
      return Number(keyBtn.dataset.midi);
    };

    keyboard.addEventListener('pointerdown', (ev) => {
      const note = midiFromEvent(ev);
      if (note === null) return;
      ev.preventDefault();
      keyboard.setPointerCapture(ev.pointerId);
      this.activePointerNotes.set(ev.pointerId, note);
      this.callbacks.onNoteOn(note, 0.85);
    });
    keyboard.addEventListener('pointermove', (ev) => {
      const prev = this.activePointerNotes.get(ev.pointerId);
      if (prev === undefined) return;
      const next = midiFromEvent(ev);
      if (next !== null && next !== prev) {
        this.callbacks.onNoteOff(prev);
        this.activePointerNotes.set(ev.pointerId, next);
        this.callbacks.onNoteOn(next, 0.82);
      }
    });
    const endKeyPointer = (ev: PointerEvent): void => {
      const prev = this.activePointerNotes.get(ev.pointerId);
      if (prev !== undefined) {
        this.activePointerNotes.delete(ev.pointerId);
        this.callbacks.onNoteOff(prev);
      }
      if (keyboard.hasPointerCapture(ev.pointerId)) keyboard.releasePointerCapture(ev.pointerId);
    };
    keyboard.addEventListener('pointerup', endKeyPointer);
    keyboard.addEventListener('pointercancel', endKeyPointer);

    keyScroll.appendChild(keyboard);
    keybedWrap.append(wheels, keyScroll);
    this.root.append(perfBar, keybedWrap);

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
  }

  setPressedNote(midi: number, down: boolean): void {
    const btn = this.keyButtons.get(midi);
    if (btn) btn.setAttribute('aria-pressed', String(down));
  }

  setMidiStatus(label: string, connected: boolean): void {
    this.midiLed.dataset.connected = String(connected);
    this.midiText.textContent = label;
  }

  setArpState(mode: ArpMode, bpm: number, latched: boolean): void {
    this.arpSel.value = mode;
    this.bpmInput.value = String(Math.round(bpm));
    this.latchActive = latched;
    this.latchBtn.setAttribute('aria-pressed', String(latched));
  }

  setHold(held: boolean): void {
    this.holdActive = held;
    this.holdBtn.setAttribute('aria-pressed', String(held));
  }

  setWheelUI(kind: 'pitchBend' | 'modWheel', value: number): void {
    if (kind === 'pitchBend') {
      this.pbInput.value = String(value);
    } else {
      this.modInput.value = String(value);
    }
  }

  destroy(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    this.heldQwerty.clear();
    this.activePointerNotes.clear();
  }
}
