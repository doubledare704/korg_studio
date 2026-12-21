import type { ArpMode } from '../shared/messages.ts';
import { PARAM_BY_ID, createDefaultParams, type ParamId } from '../shared/params.ts';
import {
  createSelectControl,
  createSliderControl,
  createToggleControl,
  type ControlHandle,
} from './slider-control.ts';

export interface KeyboardCallbacks {
  onNoteOn: (midi: number, velocity: number) => void;
  onNoteOff: (midi: number) => void;
  onParamChange: (id: ParamId, value: number) => void;
  onArpModeChange?: (mode: ArpMode) => void;
  onArpBpmChange?: (bpm: number) => void;
  onArpLatchChange?: (latched: boolean) => void;
  onHoldChange?: (held: boolean) => void;
  onAllNotesOff?: () => void;
}

const MIDI_MIN = 36; // C2
const MIDI_MAX = 84; // C6 (49 keys total)

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
const IS_BLACK = [false, true, false, true, false, false, true, false, true, false, true, false] as const;

/** Lower row Z..M -> C3..B3 (offset from C3 = 48); Upper row Q..P -> C4..E5 (offset from C4 = 60). */
const QWERTY_MAP: Record<string, number> = {
  // Lower octave (C3 = 48)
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
  // Upper octave (C4 = 60)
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
  73: '9',
  74: 'O',
  75: '0',
  76: 'P',
};

const ARP_MODES: ReadonlyArray<{ id: ArpMode; label: string }> = [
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

export class KeyboardUI {
  readonly root: HTMLElement;
  readonly controls = new Map<ParamId, ControlHandle>();

  private readonly callbacks: KeyboardCallbacks;
  private readonly keysHost: HTMLElement;
  private readonly keyElements = new Map<number, HTMLButtonElement>();
  private readonly activePointerNotes = new Map<number, number>();
  private readonly activeComputerKeys = new Map<string, number>();
  private readonly midiPill: HTMLElement;
  private readonly holdBtn: HTMLButtonElement;
  private readonly hintsBtn: HTMLButtonElement;
  private readonly latchBtn: HTMLButtonElement;
  private readonly arpButtons = new Map<ArpMode, HTMLButtonElement>();
  private readonly bpmInput: HTMLInputElement;
  private readonly bpmReadout: HTMLOutputElement;

  private octaveShift = 0;
  private holdActive = false;
  private arpLatchActive = false;
  private showHints = true;
  private bendInput: HTMLInputElement | null = null;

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
  };

  constructor(callbacks: KeyboardCallbacks) {
    this.callbacks = callbacks;
    const defaults = createDefaultParams();

    this.root = document.createElement('section');
    this.root.className = 'keyboard-chassis';
    this.root.setAttribute('aria-label', 'ARP 3620 performance controller and 49-key keyboard');

    // --- Left Performance Panel ---
    const panel = document.createElement('div');
    panel.className = 'kbd-controls';

    const header = document.createElement('div');
    header.className = 'kbd-controls__header';
    const title = document.createElement('h2');
    title.className = 'kbd-controls__title';
    title.textContent = 'ARP 3620 KEYBOARD';
    this.midiPill = document.createElement('span');
    this.midiPill.className = 'midi-pill';
    this.midiPill.dataset.connected = 'false';
    this.midiPill.textContent = 'MIDI: Ready';
    header.append(title, this.midiPill);

    const onParam = (id: ParamId, value: number): void => {
      if (id === 'kbdOctave') this.octaveShift = Math.round(value);
      this.callbacks.onParamChange(id, value);
    };

    const addToggle = (id: ParamId): HTMLElement => {
      const h = createToggleControl(PARAM_BY_ID[id], defaults[id], onParam);
      this.controls.set(id, h);
      return h.element;
    };

    const addSelect = (id: ParamId): HTMLElement => {
      const h = createSelectControl(PARAM_BY_ID[id], defaults[id], onParam);
      this.controls.set(id, h);
      return h.element;
    };

    const addHSlider = (id: ParamId): ControlHandle => {
      const h = createSliderControl(PARAM_BY_ID[id], defaults[id], onParam, 'horizontal');
      this.controls.set(id, h);
      return h;
    };

    // Row 1: Voice, Repeat, LFO Wave, Hold, Key Hints
    const switchesRow = document.createElement('div');
    switchesRow.className = 'kbd-controls__row';
    switchesRow.append(addToggle('kbdDuophonic'), addToggle('kbdLfoWave'), addToggle('kbdRepeat'));

    this.holdBtn = document.createElement('button');
    this.holdBtn.type = 'button';
    this.holdBtn.className = 'tb-btn';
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
    this.hintsBtn.className = 'tb-btn';
    this.hintsBtn.setAttribute('aria-pressed', 'true');
    this.hintsBtn.textContent = 'KEYS';
    this.hintsBtn.title = 'Toggle QWERTY keyboard hints';
    this.hintsBtn.addEventListener('click', () => {
      this.showHints = !this.showHints;
      this.hintsBtn.setAttribute('aria-pressed', String(this.showHints));
      this.keysHost.dataset.hints = String(this.showHints);
    });

    switchesRow.append(this.holdBtn, this.hintsBtn);

    // Row 2: Horizontal Sliders (Portamento, LFO Rate, Vibrato, Spring-back Pitch Bend)
    const slidersGrid = document.createElement('div');
    slidersGrid.className = 'kbd-sliders-col';
    const porta = addHSlider('kbdPortamento');
    const lfoRate = addHSlider('kbdLfoRate');
    const vibrato = addHSlider('kbdLfoDepth');
    const bend = addHSlider('kbdPitchBend');
    slidersGrid.append(porta.element, lfoRate.element, vibrato.element, bend.element);

    // Wire spring-back behavior on Pitch Bend
    this.bendInput = bend.element.querySelector<HTMLInputElement>('input[type="range"]');
    const snapBendHome = (): void => {
      if (!this.bendInput) return;
      if (Math.abs(Number.parseFloat(this.bendInput.value)) > 0.0005) {
        bend.setValue(0);
        this.callbacks.onParamChange('kbdPitchBend', 0);
      }
    };
    this.bendInput?.addEventListener('pointerup', snapBendHome);
    this.bendInput?.addEventListener('pointercancel', snapBendHome);
    this.bendInput?.addEventListener('keyup', (ev: KeyboardEvent) => {
      if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight' || ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
        snapBendHome();
      }
    });
    this.bendInput?.addEventListener('blur', snapBendHome);

    // Row 3: Octave & Arpeggiator
    const octArpRow = document.createElement('div');
    octArpRow.className = 'kbd-controls__row';
    octArpRow.append(addSelect('kbdOctave'));

    const arpWrap = document.createElement('div');
    arpWrap.className = 'ctrl-select';
    const arpLbl = document.createElement('span');
    arpLbl.id = 'lbl-arp-mode';
    arpLbl.className = 'ctrl-label';
    arpLbl.textContent = 'ARP';
    const arpGroup = document.createElement('div');
    arpGroup.className = 'arp-select';
    arpGroup.setAttribute('role', 'group');
    arpGroup.setAttribute('aria-labelledby', 'lbl-arp-mode');

    for (const mode of ARP_MODES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'arp-select__btn';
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

    this.latchBtn = document.createElement('button');
    this.latchBtn.type = 'button';
    this.latchBtn.className = 'tb-btn';
    this.latchBtn.setAttribute('aria-pressed', 'false');
    this.latchBtn.textContent = 'LATCH';
    this.latchBtn.addEventListener('click', () => {
      this.arpLatchActive = !this.arpLatchActive;
      this.latchBtn.setAttribute('aria-pressed', String(this.arpLatchActive));
      this.callbacks.onArpLatchChange?.(this.arpLatchActive);
    });

    octArpRow.append(arpWrap, this.latchBtn);

    // BPM Slider
    const bpmWrap = document.createElement('div');
    bpmWrap.className = 'ctrl-fader ctrl-fader--horizontal';
    const bpmLbl = document.createElement('label');
    bpmLbl.className = 'ctrl-label';
    bpmLbl.htmlFor = 'ctrl-arp-bpm';
    bpmLbl.textContent = 'BPM';

    const bpmSlot = document.createElement('div');
    bpmSlot.className = 'fader-slot fader-slot--horizontal';

    this.bpmInput = document.createElement('input');
    this.bpmInput.type = 'range';
    this.bpmInput.id = 'ctrl-arp-bpm';
    this.bpmInput.className = 'arp-slider';
    this.bpmInput.min = '40';
    this.bpmInput.max = '240';
    this.bpmInput.step = '1';
    this.bpmInput.value = '120';
    this.bpmInput.dataset.orientation = 'horizontal';
    this.bpmInput.setAttribute('aria-valuetext', '120 BPM');

    this.bpmReadout = document.createElement('output');
    this.bpmReadout.className = 'ctrl-readout';
    this.bpmReadout.htmlFor = 'ctrl-arp-bpm';
    this.bpmReadout.textContent = '120 BPM';

    const syncBpmVars = (): void => {
      this.bpmInput.style.setProperty('--attr-min', this.bpmInput.min);
      this.bpmInput.style.setProperty('--attr-max', this.bpmInput.max);
      this.bpmInput.style.setProperty('--control-value', this.bpmInput.value);
      const labelText = `${this.bpmInput.value} BPM`;
      this.bpmReadout.textContent = labelText;
      this.bpmInput.setAttribute('aria-valuetext', labelText);
    };
    syncBpmVars();
    this.bpmInput.addEventListener('input', () => {
      syncBpmVars();
      this.callbacks.onArpBpmChange?.(Number.parseInt(this.bpmInput.value, 10));
    });

    bpmSlot.appendChild(this.bpmInput);
    bpmWrap.append(bpmLbl, bpmSlot, this.bpmReadout);

    panel.append(header, switchesRow, slidersGrid, octArpRow, bpmWrap);

    // --- Right Scrollable 49-Key Piano ---
    const scroll = document.createElement('div');
    scroll.className = 'kbd-keys-scroll';

    this.keysHost = document.createElement('div');
    this.keysHost.className = 'piano-keys';
    this.keysHost.dataset.hints = String(this.showHints);
    this.keysHost.setAttribute('role', 'group');
    this.keysHost.setAttribute('aria-label', 'Piano keys from C2 to C6');

    this.buildKeys();
    scroll.appendChild(this.keysHost);
    this.root.append(panel, scroll);

    window.addEventListener('keydown', this.handleWindowKeyDown);
    window.addEventListener('keyup', this.handleWindowKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
  }

  setParamUI(id: ParamId, value: number): void {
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

  setArpState(mode: ArpMode, bpm: number, latched: boolean): void {
    for (const [m, b] of this.arpButtons) {
      b.setAttribute('aria-pressed', String(m === mode));
    }
    const clampedBpm = Math.max(40, Math.min(240, Math.round(bpm)));
    this.bpmInput.value = String(clampedBpm);
    this.bpmInput.style.setProperty('--attr-min', this.bpmInput.min);
    this.bpmInput.style.setProperty('--attr-max', this.bpmInput.max);
    this.bpmInput.style.setProperty('--control-value', this.bpmInput.value);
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
  }

  private buildKeys(): void {
    let whiteCount = 0;
    const whiteWidthPx = 32;

    for (let midi = MIDI_MIN; midi <= MIDI_MAX; midi++) {
      const pc = midi % 12;
      const octave = Math.floor(midi / 12) - 1;
      const noteName = `${NOTE_NAMES[pc] ?? 'C'}${octave}`;
      const isBlack = IS_BLACK[pc] ?? false;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = isBlack ? 'piano-key piano-key--black' : 'piano-key piano-key--white';
      btn.dataset.midi = String(midi);
      btn.setAttribute('aria-label', noteName);
      btn.setAttribute('aria-pressed', 'false');

      if (isBlack) {
        btn.style.insetInlineStart = `${whiteCount * whiteWidthPx + 4}px`;
      } else {
        whiteCount++;
      }

      const dot = document.createElement('span');
      dot.className = 'piano-key__dot';
      dot.setAttribute('aria-hidden', 'true');
      btn.appendChild(dot);

      const hintText = KEY_HINT_BY_MIDI[midi];
      if (hintText) {
        const hint = document.createElement('span');
        hint.className = 'piano-key__hint';
        hint.textContent = hintText;
        hint.setAttribute('aria-hidden', 'true');
        btn.appendChild(hint);
      }

      if (pc === 0) {
        const lbl = document.createElement('span');
        lbl.className = 'piano-key__note';
        lbl.textContent = noteName;
        lbl.setAttribute('aria-hidden', 'true');
        btn.appendChild(lbl);
      }

      // Keyboard button activation fallback (Space/Enter)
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

    // Unified glissando pointer handling on the keyboard host
    const resolveMidiAt = (ev: PointerEvent): number | null => {
      const target = document.elementFromPoint(ev.clientX, ev.clientY);
      const keyBtn = target?.closest<HTMLButtonElement>('.piano-key');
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
