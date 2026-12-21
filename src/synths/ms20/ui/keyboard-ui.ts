import { MS20_PARAM_BY_ID, createDefaultMs20Params, type Ms20ParamId } from '../shared/params.ts';
import { formatMs20ParamValue } from '../shared/scales.ts';
import { createMs20SelectControl, type Ms20ControlHandle } from './knob-control.ts';

export type Ms20ArpMode = 'off' | 'up' | 'down' | 'updown' | 'random';

export interface Ms20KeyboardCallbacks {
  onNoteOn: (midi: number, velocity: number) => void;
  onNoteOff: (midi: number) => void;
  onParamChange: (id: Ms20ParamId, value: number) => void;
  onMomentary?: (down: boolean) => void;
  onArpModeChange?: (mode: Ms20ArpMode) => void;
  onArpBpmChange?: (bpm: number) => void;
  onArpLatchChange?: (latched: boolean) => void;
  onHoldChange?: (held: boolean) => void;
  onAllNotesOff?: () => void;
}

const MIDI_MIN = 36; // C2
const MIDI_MAX = 72; // C5 (37 keys: 22 white, 15 black)
const WHITE_KEY_TOTAL = 22;

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
const IS_BLACK = [false, true, false, true, false, false, true, false, true, false, true, false] as const;

/** Lower row Z..M -> C3..B3 (48..59); Upper row Q..P -> C4..E5 (60..76). */
const QWERTY_MAP: Record<string, number> = {
  KeyZ: 48,
  KeyS: 49,
  KeyX: 50,
  KeyD: 51,
  KeyC: 52,
  KeyV: 53,
  KeyG: 54,
  KeyB: 55,
  KeyH: 56,
  KeyN: 57,
  KeyJ: 58,
  KeyM: 59,
  KeyQ: 60,
  Digit2: 61,
  KeyW: 62,
  Digit3: 63,
  KeyE: 64,
  KeyR: 65,
  Digit5: 66,
  KeyT: 67,
  Digit6: 68,
  KeyY: 69,
  Digit7: 70,
  KeyU: 71,
  KeyI: 72,
  Digit9: 73,
  KeyO: 74,
  Digit0: 75,
  KeyP: 76,
};

const KEY_HINT_BY_MIDI: Record<number, string> = {
  48: 'Z',
  49: 'S',
  50: 'X',
  51: 'D',
  52: 'C',
  53: 'V',
  54: 'G',
  55: 'B',
  56: 'H',
  57: 'N',
  58: 'J',
  59: 'M',
  60: 'Q',
  61: '2',
  62: 'W',
  63: '3',
  64: 'E',
  65: 'R',
  66: '5',
  67: 'T',
  68: '6',
  69: 'Y',
  70: '7',
  71: 'U',
  72: 'I',
};

const ARP_MODES: ReadonlyArray<{ id: Ms20ArpMode; label: string }> = [
  { id: 'off', label: 'OFF' },
  { id: 'up', label: 'UP' },
  { id: 'down', label: 'DOWN' },
  { id: 'updown', label: 'UP-DN' },
  { id: 'random', label: 'RAND' },
];

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest('dialog[open]')) return true;
  if (target instanceof HTMLInputElement) {
    const type = target.type.toLowerCase();
    if (
      type === 'range' ||
      type === 'checkbox' ||
      type === 'radio' ||
      type === 'button' ||
      type === 'submit' ||
      type === 'reset'
    ) {
      return false;
    }
    return true;
  }
  const tag = target.tagName;
  if (tag === 'SELECT' || tag === 'TEXTAREA') return true;
  return (target as HTMLElement).isContentEditable;
}

/**
 * Korg MS-20 left performance deck (Control Wheel with Spring/Hold switch,
 * Momentary Push Button, Octave, Hold, Arpeggiator, Key Hints, Panic, MIDI)
 * paired with a playable 37-key (`C2`–`C5`) keyboard.
 */
export class Ms20KeyboardUI {
  readonly root: HTMLElement;
  readonly controls = new Map<Ms20ParamId, Ms20ControlHandle>();

  private readonly callbacks: Ms20KeyboardCallbacks;
  private readonly keysHost: HTMLElement;
  private readonly keyElements = new Map<number, HTMLButtonElement>();
  private readonly activePointerNotes = new Map<number, number>();
  private readonly activeComputerKeys = new Map<string, number>();
  private readonly midiPill: HTMLElement;
  private readonly holdBtn: HTMLButtonElement;
  private readonly hintsBtn: HTMLButtonElement;
  private readonly latchBtn: HTMLButtonElement;
  private readonly springBtn: HTMLButtonElement;
  private readonly momentaryBtn: HTMLButtonElement;
  private readonly arpButtons = new Map<Ms20ArpMode, HTMLButtonElement>();
  private readonly bpmInput: HTMLInputElement;
  private readonly bpmReadout: HTMLOutputElement;
  private readonly wheelInput: HTMLInputElement;
  private readonly wheelReadout: HTMLOutputElement;

  private octaveShift = 0;
  private holdActive = false;
  private arpLatchActive = false;
  private springReturn = true;
  private showHints = true;
  private momentaryDown = false;

  private readonly handleWindowKeyDown = (ev: KeyboardEvent): void => {
    if (ev.metaKey || ev.ctrlKey || ev.altKey || ev.repeat) return;
    if (isTypingTarget(ev.target)) return;

    const baseMidi = QWERTY_MAP[ev.code];
    if (baseMidi === undefined) return;
    if (this.activeComputerKeys.has(ev.code)) return;

    ev.preventDefault();
    const midi = Math.max(0, Math.min(127, baseMidi + this.octaveShift * 12));
    this.activeComputerKeys.set(ev.code, midi);
    this.setPressedNote(midi, true);
    this.callbacks.onNoteOn(midi, 0.9);
  };

  private readonly handleWindowKeyUp = (ev: KeyboardEvent): void => {
    const midi = this.activeComputerKeys.get(ev.code);
    if (midi === undefined) return;
    this.activeComputerKeys.delete(ev.code);
    this.setPressedNote(midi, false);
    this.callbacks.onNoteOff(midi);
  };

  private readonly handleWindowBlur = (): void => {
    for (const [, midi] of this.activeComputerKeys) {
      this.setPressedNote(midi, false);
      this.callbacks.onNoteOff(midi);
    }
    this.activeComputerKeys.clear();
    this.releaseAllPointerNotes();
    this.setMomentary(false);
  };

  constructor(callbacks: Ms20KeyboardCallbacks) {
    this.callbacks = callbacks;
    const defaults = createDefaultMs20Params();

    this.root = document.createElement('section');
    this.root.className = 'ms20-keyboard';
    this.root.setAttribute('aria-label', 'MS-20 performance deck and 37-key keyboard');

    // --- Left Performance Deck ---
    const deck = document.createElement('div');
    deck.className = 'ms20-kbd-deck';

    const header = document.createElement('div');
    header.className = 'ms20-kbd-deck__header';
    const title = document.createElement('h2');
    title.className = 'ms20-kbd-deck__title';
    title.textContent = 'MS-20 CONTROLLER';
    this.midiPill = document.createElement('span');
    this.midiPill.className = 'ms20-midi-pill';
    this.midiPill.dataset.connected = 'false';
    this.midiPill.textContent = 'MIDI: Ready';
    header.append(title, this.midiPill);

    // Signature MS-20 Control Wheel + Momentary Push Button block
    const perfRow = document.createElement('div');
    perfRow.className = 'ms20-perf-row';

    const wheelBox = document.createElement('div');
    wheelBox.className = 'ms20-wheel-box';
    const wheelLbl = document.createElement('label');
    wheelLbl.className = 'ms20-ctrl-label';
    wheelLbl.htmlFor = 'ms20-ctrl-kbdWheel';
    wheelLbl.textContent = 'WHEEL';
    wheelLbl.style.minBlockSize = '1.2em';

    const wheelSlot = document.createElement('div');
    wheelSlot.className = 'ms20-wheel-slot';

    this.wheelInput = document.createElement('input');
    this.wheelInput.type = 'range';
    this.wheelInput.id = 'ms20-ctrl-kbdWheel';
    this.wheelInput.className = 'ms20-wheel-input';
    const wheelSpec = MS20_PARAM_BY_ID.kbdWheel;
    this.wheelInput.min = String(wheelSpec.min);
    this.wheelInput.max = String(wheelSpec.max);
    this.wheelInput.step = String(wheelSpec.step);
    this.wheelInput.value = String(defaults.kbdWheel);

    this.wheelReadout = document.createElement('output');
    this.wheelReadout.className = 'ms20-ctrl-readout';
    this.wheelReadout.htmlFor = 'ms20-ctrl-kbdWheel';
    this.wheelReadout.style.maxInlineSize = '54px';

    const syncWheel = (value: number): void => {
      const clamped = Math.max(wheelSpec.min, Math.min(wheelSpec.max, value));
      this.wheelInput.value = String(clamped);
      this.wheelInput.style.setProperty('--wheel-val', clamped.toFixed(4));
      const text = formatMs20ParamValue('kbdWheel', clamped);
      this.wheelReadout.textContent = text;
      this.wheelInput.setAttribute('aria-valuetext', text);
    };
    syncWheel(defaults.kbdWheel);

    this.wheelInput.addEventListener('input', () => {
      const val = Number.parseFloat(this.wheelInput.value);
      if (!Number.isFinite(val)) return;
      syncWheel(val);
      this.callbacks.onParamChange('kbdWheel', val);
    });

    const snapWheelHome = (): void => {
      if (!this.springReturn) return;
      const cur = Number.parseFloat(this.wheelInput.value);
      if (Math.abs(cur) > 0.0005) {
        syncWheel(0);
        this.callbacks.onParamChange('kbdWheel', 0);
      }
    };
    this.wheelInput.addEventListener('pointerup', snapWheelHome);
    this.wheelInput.addEventListener('pointercancel', snapWheelHome);
    this.wheelInput.addEventListener('dblclick', () => {
      syncWheel(0);
      this.callbacks.onParamChange('kbdWheel', 0);
    });
    this.wheelInput.addEventListener('blur', snapWheelHome);

    wheelSlot.appendChild(this.wheelInput);
    wheelBox.append(wheelLbl, wheelSlot, this.wheelReadout);

    this.controls.set('kbdWheel', {
      element: wheelBox,
      setValue: (v: number) => syncWheel(v),
      refreshReadout: () => syncWheel(Number.parseFloat(this.wheelInput.value) || 0),
    });

    // Right side of performance box: Spring/Hold toggle + Momentary Switch + Utility buttons
    const perfActions = document.createElement('div');
    perfActions.className = 'ms20-perf-actions';

    this.momentaryBtn = document.createElement('button');
    this.momentaryBtn.type = 'button';
    this.momentaryBtn.className = 'ms20-momentary-btn';
    this.momentaryBtn.dataset.active = 'false';
    this.momentaryBtn.textContent = 'MOMENTARY SW';
    this.momentaryBtn.setAttribute('aria-label', 'Momentary push button switch output');
    this.momentaryBtn.addEventListener('pointerdown', (ev: PointerEvent) => {
      if (ev.button !== 0) return;
      this.momentaryBtn.setPointerCapture(ev.pointerId);
      this.setMomentary(true);
    });
    const endMomentary = (ev: PointerEvent): void => {
      if (this.momentaryBtn.hasPointerCapture(ev.pointerId)) {
        this.momentaryBtn.releasePointerCapture(ev.pointerId);
      }
      this.setMomentary(false);
    };
    this.momentaryBtn.addEventListener('pointerup', endMomentary);
    this.momentaryBtn.addEventListener('pointercancel', endMomentary);
    this.momentaryBtn.addEventListener('lostpointercapture', () => this.setMomentary(false));
    this.momentaryBtn.addEventListener('keydown', (ev: KeyboardEvent) => {
      if ((ev.key === ' ' || ev.key === 'Enter') && !ev.repeat) {
        ev.preventDefault();
        this.setMomentary(true);
      }
    });
    this.momentaryBtn.addEventListener('keyup', (ev: KeyboardEvent) => {
      if (ev.key === ' ' || ev.key === 'Enter') {
        ev.preventDefault();
        this.setMomentary(false);
      }
    });
    this.momentaryBtn.addEventListener('blur', () => this.setMomentary(false));

    const utilRow = document.createElement('div');
    utilRow.className = 'ms20-kbd-row';

    this.springBtn = document.createElement('button');
    this.springBtn.type = 'button';
    this.springBtn.className = 'ms20-tb-btn';
    this.springBtn.setAttribute('aria-pressed', 'true');
    this.springBtn.textContent = 'WHEEL: SPRING';
    this.springBtn.title = 'Toggle spring-return vs manual hold for the Control Wheel';
    this.springBtn.addEventListener('click', () => {
      this.springReturn = !this.springReturn;
      this.springBtn.setAttribute('aria-pressed', String(this.springReturn));
      this.springBtn.textContent = this.springReturn ? 'WHEEL: SPRING' : 'WHEEL: HOLD';
    });

    this.holdBtn = document.createElement('button');
    this.holdBtn.type = 'button';
    this.holdBtn.className = 'ms20-tb-btn';
    this.holdBtn.setAttribute('aria-pressed', 'false');
    this.holdBtn.textContent = 'HOLD';
    this.holdBtn.addEventListener('click', () => {
      this.holdActive = !this.holdActive;
      this.holdBtn.setAttribute('aria-pressed', String(this.holdActive));
      this.callbacks.onHoldChange?.(this.holdActive);
      if (!this.holdActive) this.callbacks.onAllNotesOff?.();
    });

    this.hintsBtn = document.createElement('button');
    this.hintsBtn.type = 'button';
    this.hintsBtn.className = 'ms20-tb-btn';
    this.hintsBtn.setAttribute('aria-pressed', 'true');
    this.hintsBtn.textContent = 'KEYS';
    this.hintsBtn.title = 'Toggle QWERTY keyboard hints';
    this.hintsBtn.addEventListener('click', () => {
      this.showHints = !this.showHints;
      this.hintsBtn.setAttribute('aria-pressed', String(this.showHints));
      this.keysHost.dataset.hints = String(this.showHints);
    });

    const panicBtn = document.createElement('button');
    panicBtn.type = 'button';
    panicBtn.className = 'ms20-tb-btn';
    panicBtn.textContent = 'PANIC';
    panicBtn.title = 'Stop all active notes and reset held keys';
    panicBtn.addEventListener('click', () => {
      this.holdActive = false;
      this.holdBtn.setAttribute('aria-pressed', 'false');
      this.activeComputerKeys.clear();
      this.releaseAllPointerNotes();
      for (const [, keyEl] of this.keyElements) {
        keyEl.classList.remove('is-active');
        keyEl.setAttribute('aria-pressed', 'false');
      }
      this.setMomentary(false);
      this.callbacks.onAllNotesOff?.();
    });

    utilRow.append(this.springBtn, this.holdBtn, this.hintsBtn, panicBtn);
    perfActions.append(this.momentaryBtn, utilRow);
    perfRow.append(wheelBox, perfActions);

    // Octave + Arp Latch row
    const octRow = document.createElement('div');
    octRow.className = 'ms20-kbd-row';
    const octHandle = createMs20SelectControl(
      MS20_PARAM_BY_ID.kbdOctave,
      defaults.kbdOctave,
      (id, val) => {
        this.octaveShift = Math.round(val);
        this.callbacks.onParamChange(id, val);
      },
    );
    this.controls.set('kbdOctave', octHandle);

    this.latchBtn = document.createElement('button');
    this.latchBtn.type = 'button';
    this.latchBtn.className = 'ms20-tb-btn';
    this.latchBtn.setAttribute('aria-pressed', 'false');
    this.latchBtn.textContent = 'LATCH';
    this.latchBtn.addEventListener('click', () => {
      this.arpLatchActive = !this.arpLatchActive;
      this.latchBtn.setAttribute('aria-pressed', String(this.arpLatchActive));
      this.callbacks.onArpLatchChange?.(this.arpLatchActive);
    });

    octRow.append(octHandle.element, this.latchBtn);

    // Arpeggiator modes
    const arpWrap = document.createElement('div');
    arpWrap.className = 'ms20-select';
    const arpLbl = document.createElement('span');
    arpLbl.id = 'ms20-lbl-arp-mode';
    arpLbl.className = 'ms20-ctrl-label';
    arpLbl.textContent = 'ARP';
    const arpGroup = document.createElement('div');
    arpGroup.className = 'ms20-select__group';
    arpGroup.setAttribute('role', 'group');
    arpGroup.setAttribute('aria-labelledby', 'ms20-lbl-arp-mode');

    for (const mode of ARP_MODES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ms20-select__btn';
      btn.textContent = mode.label;
      btn.setAttribute('aria-pressed', String(mode.id === 'off'));
      btn.addEventListener('click', () => {
        for (const [m, b] of this.arpButtons) {
          b.setAttribute('aria-pressed', String(m === mode.id));
        }
        this.callbacks.onArpModeChange?.(mode.id);
      });
      this.arpButtons.set(mode.id, btn);
      arpGroup.appendChild(btn);
    }
    arpWrap.append(arpLbl, arpGroup);

    // BPM row
    const bpmRow = document.createElement('div');
    bpmRow.className = 'ms20-bpm-row';
    const bpmLbl = document.createElement('label');
    bpmLbl.className = 'ms20-ctrl-label';
    bpmLbl.htmlFor = 'ms20-ctrl-arp-bpm';
    bpmLbl.textContent = 'BPM';

    this.bpmInput = document.createElement('input');
    this.bpmInput.type = 'range';
    this.bpmInput.id = 'ms20-ctrl-arp-bpm';
    this.bpmInput.className = 'ms20-bpm-input';
    this.bpmInput.min = '40';
    this.bpmInput.max = '240';
    this.bpmInput.step = '1';
    this.bpmInput.value = '120';

    this.bpmReadout = document.createElement('output');
    this.bpmReadout.className = 'ms20-ctrl-readout';
    this.bpmReadout.htmlFor = 'ms20-ctrl-arp-bpm';

    const syncBpm = (bpmVal: number): void => {
      const clamped = Math.max(40, Math.min(240, Math.round(bpmVal)));
      this.bpmInput.value = String(clamped);
      this.bpmInput.style.setProperty('--bpm-norm', ((clamped - 40) / 200).toFixed(4));
      const text = `${clamped} BPM`;
      this.bpmReadout.textContent = text;
      this.bpmInput.setAttribute('aria-valuetext', text);
    };
    syncBpm(120);
    this.bpmInput.addEventListener('input', () => {
      const next = Number.parseInt(this.bpmInput.value, 10);
      syncBpm(next);
      this.callbacks.onArpBpmChange?.(next);
    });
    bpmRow.append(bpmLbl, this.bpmInput, this.bpmReadout);

    deck.append(header, perfRow, octRow, arpWrap, bpmRow);

    // --- Right 37-Key Playable Keyboard (C2..C5) ---
    const scroll = document.createElement('div');
    scroll.className = 'ms20-keys-scroll';

    this.keysHost = document.createElement('div');
    this.keysHost.className = 'ms20-piano-keys';
    this.keysHost.dataset.hints = String(this.showHints);
    this.keysHost.setAttribute('role', 'group');
    this.keysHost.setAttribute('aria-label', 'Piano keys from C2 to C5');

    this.buildKeys();
    scroll.appendChild(this.keysHost);
    this.root.append(deck, scroll);

    window.addEventListener('keydown', this.handleWindowKeyDown);
    window.addEventListener('keyup', this.handleWindowKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
  }

  setParamUI(id: Ms20ParamId, value: number): void {
    if (id === 'kbdOctave') this.octaveShift = Math.round(value);
    this.controls.get(id)?.setValue(value);
  }

  setPressedNote(midi: number, down: boolean): void {
    const key = this.keyElements.get(midi);
    if (!key) return;
    key.classList.toggle('is-active', down);
    key.setAttribute('aria-pressed', String(down));
  }

  setMidiStatus(label: string, connected = false): void {
    this.midiPill.textContent = label;
    this.midiPill.dataset.connected = String(connected);
  }

  setArpState(mode: Ms20ArpMode, bpm: number, latched: boolean): void {
    for (const [m, b] of this.arpButtons) {
      b.setAttribute('aria-pressed', String(m === mode));
    }
    const clampedBpm = Math.max(40, Math.min(240, Math.round(bpm)));
    this.bpmInput.value = String(clampedBpm);
    this.bpmInput.style.setProperty('--bpm-norm', ((clampedBpm - 40) / 200).toFixed(4));
    this.bpmReadout.textContent = `${clampedBpm} BPM`;
    this.bpmInput.setAttribute('aria-valuetext', `${clampedBpm} BPM`);

    this.arpLatchActive = latched;
    this.latchBtn.setAttribute('aria-pressed', String(latched));
  }

  setHold(held: boolean): void {
    this.holdActive = held;
    this.holdBtn.setAttribute('aria-pressed', String(held));
  }

  destroy(): void {
    window.removeEventListener('keydown', this.handleWindowKeyDown);
    window.removeEventListener('keyup', this.handleWindowKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    this.releaseAllPointerNotes();
    this.setMomentary(false);
  }

  private setMomentary(down: boolean): void {
    if (this.momentaryDown === down) return;
    this.momentaryDown = down;
    this.momentaryBtn.dataset.active = String(down);
    this.callbacks.onMomentary?.(down);
  }

  private buildKeys(): void {
    let whiteCount = 0;

    for (let midi = MIDI_MIN; midi <= MIDI_MAX; midi++) {
      const pc = midi % 12;
      const octave = Math.floor(midi / 12) - 1;
      const noteName = `${NOTE_NAMES[pc] ?? 'C'}${octave}`;
      const isBlack = IS_BLACK[pc] ?? false;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = isBlack ? 'ms20-piano-key ms20-piano-key--black' : 'ms20-piano-key ms20-piano-key--white';
      btn.dataset.midi = String(midi);
      btn.setAttribute('aria-label', noteName);
      btn.setAttribute('aria-pressed', 'false');

      if (isBlack) {
        btn.style.left = `${(whiteCount / WHITE_KEY_TOTAL) * 100}%`;
      } else {
        whiteCount++;
      }

      const dot = document.createElement('span');
      dot.className = 'ms20-piano-key__dot';
      dot.setAttribute('aria-hidden', 'true');
      btn.appendChild(dot);

      const hintText = KEY_HINT_BY_MIDI[midi];
      if (hintText) {
        const hint = document.createElement('span');
        hint.className = 'ms20-piano-key__hint';
        hint.textContent = hintText;
        hint.setAttribute('aria-hidden', 'true');
        btn.appendChild(hint);
      }

      if (pc === 0) {
        const lbl = document.createElement('span');
        lbl.className = 'ms20-piano-key__note';
        lbl.textContent = noteName;
        lbl.setAttribute('aria-hidden', 'true');
        btn.appendChild(lbl);
      }

      btn.addEventListener('keydown', (ev: KeyboardEvent) => {
        if ((ev.key === ' ' || ev.key === 'Enter') && !ev.repeat) {
          ev.preventDefault();
          this.setPressedNote(midi, true);
          this.callbacks.onNoteOn(midi, 0.9);
        }
      });
      btn.addEventListener('keyup', (ev: KeyboardEvent) => {
        if (ev.key === ' ' || ev.key === 'Enter') {
          ev.preventDefault();
          this.setPressedNote(midi, false);
          this.callbacks.onNoteOff(midi);
        }
      });

      this.keyElements.set(midi, btn);
      this.keysHost.appendChild(btn);
    }

    const resolveMidiAt = (ev: PointerEvent): number | null => {
      const target = document.elementFromPoint(ev.clientX, ev.clientY);
      const keyBtn = target?.closest<HTMLButtonElement>('.ms20-piano-key');
      const raw = keyBtn?.dataset.midi;
      if (raw === undefined) return null;
      const midi = Number.parseInt(raw, 10);
      return Number.isFinite(midi) ? midi : null;
    };

    this.keysHost.addEventListener('pointerdown', (ev: PointerEvent) => {
      if (ev.button !== 0) return;
      const midi = resolveMidiAt(ev);
      if (midi === null) return;
      this.keysHost.setPointerCapture(ev.pointerId);
      this.activePointerNotes.set(ev.pointerId, midi);
      this.setPressedNote(midi, true);
      this.callbacks.onNoteOn(midi, 0.92);
    });

    this.keysHost.addEventListener('pointermove', (ev: PointerEvent) => {
      const prevMidi = this.activePointerNotes.get(ev.pointerId);
      if (prevMidi === undefined) return;
      const nextMidi = resolveMidiAt(ev);
      if (nextMidi === prevMidi) return;

      this.setPressedNote(prevMidi, false);
      this.callbacks.onNoteOff(prevMidi);

      if (nextMidi !== null) {
        this.activePointerNotes.set(ev.pointerId, nextMidi);
        this.setPressedNote(nextMidi, true);
        this.callbacks.onNoteOn(nextMidi, 0.92);
      } else {
        this.activePointerNotes.delete(ev.pointerId);
      }
    });

    const releasePointer = (ev: PointerEvent): void => {
      const midi = this.activePointerNotes.get(ev.pointerId);
      if (midi === undefined) return;
      this.activePointerNotes.delete(ev.pointerId);
      if (this.keysHost.hasPointerCapture(ev.pointerId)) {
        this.keysHost.releasePointerCapture(ev.pointerId);
      }
      this.setPressedNote(midi, false);
      this.callbacks.onNoteOff(midi);
    };

    this.keysHost.addEventListener('pointerup', releasePointer);
    this.keysHost.addEventListener('pointercancel', releasePointer);
  }

  private releaseAllPointerNotes(): void {
    for (const [, midi] of this.activePointerNotes) {
      this.setPressedNote(midi, false);
      this.callbacks.onNoteOff(midi);
    }
    this.activePointerNotes.clear();
  }
}
