import type { ArpMode } from '../../../shared/messages.ts';
import {
  PARAM_BY_ID,
  createDefaultArp2600mParams,
  type Arp2600mParamId,
} from '../shared/params.ts';
import { formatArp2600mParamValue } from '../shared/scales.ts';
import {
  createM2600SelectControl,
  createM2600SliderControl,
  createM2600ToggleControl,
  type M2600ControlHandle,
} from './controls.ts';

export interface Arp2600mKeyboardCallbacks {
  onNoteOn: (midi: number, velocity: number) => void;
  onNoteOff: (midi: number) => void;
  onParamChange: (id: Arp2600mParamId, value: number) => void;
  onArpModeChange?: (mode: ArpMode) => void;
  onArpBpmChange?: (bpm: number) => void;
  onArpLatchChange?: (latched: boolean) => void;
  onHoldChange?: (held: boolean) => void;
  onAllNotesOff?: () => void;
}

const MIDI_MIN = 36; // C2
const MIDI_MAX = 72; // C5 (37 keys: 22 white, 15 black — Korg microKEY-37)
const WHITE_KEY_TOTAL = 22;

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
const IS_BLACK = [false, true, false, true, false, false, true, false, true, false, true, false] as const;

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

function createWheelHandle(
  id: 'kbdPitchBend' | 'kbdModWheel',
  labelText: string,
  initial: number,
  springCenter: boolean,
  onChange: (id: Arp2600mParamId, value: number) => void,
): M2600ControlHandle {
  const spec = PARAM_BY_ID[id];
  const wrap = document.createElement('div');
  wrap.className = 'm2600-wheel';
  wrap.dataset.paramId = id;

  const inputId = `m2600-ctrl-${id}`;
  const lbl = document.createElement('label');
  lbl.className = 'm2600-ctrl-label';
  lbl.htmlFor = inputId;
  lbl.textContent = labelText;

  const input = document.createElement('input');
  input.type = 'range';
  input.id = inputId;
  input.className = 'm2600-wheel__input';
  input.min = String(spec.min);
  input.max = String(spec.max);
  input.step = String(spec.step);
  if (springCenter) input.dataset.bipolar = 'true';
  input.title = springCenter
    ? 'Pitch Bend wheel (releases back to center)'
    : 'Mod Wheel (CC#01 → front-panel MOD CV 0..+7 V)';

  const readout = document.createElement('output');
  readout.className = 'm2600-ctrl-readout';
  readout.htmlFor = inputId;

  let current = Math.max(spec.min, Math.min(spec.max, initial));

  const sync = (v: number): void => {
    current = Math.max(spec.min, Math.min(spec.max, Number.isFinite(v) ? v : spec.defaultValue));
    input.value = String(current);
    input.style.setProperty('--attr-min', String(spec.min));
    input.style.setProperty('--attr-max', String(spec.max));
    input.style.setProperty('--control-value', String(current));
    const formatted = formatArp2600mParamValue(id, current);
    readout.textContent = formatted;
    input.setAttribute('aria-valuetext', formatted);
  };

  input.addEventListener('input', () => {
    const parsed = Number.parseFloat(input.value);
    sync(parsed);
    onChange(id, current);
  });

  if (springCenter) {
    const releaseCenter = (): void => {
      if (current === 0) return;
      sync(0);
      onChange(id, 0);
    };
    input.addEventListener('pointerup', releaseCenter);
    input.addEventListener('pointercancel', releaseCenter);
    input.addEventListener('keyup', (ev: KeyboardEvent) => {
      if (
        ev.key === 'ArrowUp' ||
        ev.key === 'ArrowDown' ||
        ev.key === 'ArrowLeft' ||
        ev.key === 'ArrowRight'
      ) {
        releaseCenter();
      }
    });
    input.addEventListener('blur', releaseCenter);
  }

  input.addEventListener('dblclick', () => {
    sync(spec.defaultValue);
    onChange(id, spec.defaultValue);
  });

  sync(current);
  wrap.append(readout, input, lbl);

  return {
    element: wrap,
    setValue(v: number): void {
      sync(v);
    },
    refreshReadout(): void {
      sync(current);
    },
  };
}

/**
 * Compact Korg microKEY-37 style USB/MIDI companion controller (`C2`–`C5`).
 * Owns all 5 `kbd*` params: `kbdVoiceMode`, `kbdPortamento`, `kbdModWheel`,
 * `kbdPitchBend`, and `kbdOctave`.
 */
export class Arp2600mKeyboardUI {
  readonly root: HTMLElement;
  readonly body: HTMLElement;
  readonly controls = new Map<Arp2600mParamId, M2600ControlHandle>();

  private readonly callbacks: Arp2600mKeyboardCallbacks;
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
  private readonly keysHost: HTMLElement;

  private octaveShift = 0;
  private holdActive = false;
  private arpLatchActive = false;
  private showHints = true;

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

  constructor(callbacks: Arp2600mKeyboardCallbacks) {
    this.callbacks = callbacks;
    const defaults = createDefaultArp2600mParams();

    this.root = document.createElement('section');
    this.root.className = 'm2600-kbd';
    this.root.setAttribute('aria-label', 'Korg microKEY-37 Companion USB/MIDI Keyboard');

    // --- Compact top bar (Branding, MIDI status, Arpeggiator, Hold, Hints, Panic) ---
    const bar = document.createElement('div');
    bar.className = 'm2600-kbd-bar';

    const brand = document.createElement('div');
    brand.className = 'm2600-kbd-brand';
    const brandTitle = document.createElement('strong');
    brandTitle.textContent = 'microKEY-37';
    const brandSub = document.createElement('span');
    brandSub.textContent = 'USB/MIDI · 37 KEYS';
    brand.append(brandTitle, brandSub);

    this.midiPill = document.createElement('span');
    this.midiPill.className = 'm2600-midi-pill';
    this.midiPill.dataset.connected = 'false';
    const midiDot = document.createElement('span');
    midiDot.className = 'm2600-midi-pill__dot';
    midiDot.setAttribute('aria-hidden', 'true');
    const midiText = document.createElement('span');
    midiText.className = 'm2600-midi-pill__text';
    midiText.textContent = 'MIDI · Stand by';
    this.midiPill.append(midiDot, midiText);

    // Arpeggiator controls
    const arpGroup = document.createElement('div');
    arpGroup.className = 'm2600-kbd-group';
    const arpLabel = document.createElement('span');
    arpLabel.className = 'm2600-kbd-group__label';
    arpLabel.textContent = 'ARP';

    const modeSeg = document.createElement('div');
    modeSeg.className = 'm2600-seg';
    modeSeg.setAttribute('role', 'group');
    modeSeg.setAttribute('aria-label', 'Arpeggiator mode');

    for (const mode of ARP_MODES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'm2600-seg__btn';
      btn.textContent = mode.label;
      btn.setAttribute('aria-pressed', String(mode.id === 'off'));
      btn.addEventListener('click', () => {
        for (const [m, b] of this.arpButtons) {
          b.setAttribute('aria-pressed', String(m === mode.id));
        }
        this.callbacks.onArpModeChange?.(mode.id);
      });
      this.arpButtons.set(mode.id, btn);
      modeSeg.appendChild(btn);
    }

    const bpmWrap = document.createElement('label');
    bpmWrap.className = 'm2600-bpm';
    const bpmText = document.createElement('span');
    bpmText.textContent = 'BPM';
    this.bpmInput = document.createElement('input');
    this.bpmInput.type = 'range';
    this.bpmInput.className = 'm2600-bpm__input';
    this.bpmInput.min = '40';
    this.bpmInput.max = '240';
    this.bpmInput.step = '1';
    this.bpmInput.value = '120';
    this.bpmInput.setAttribute('aria-label', 'Arpeggiator tempo in BPM');
    this.bpmReadout = document.createElement('output');
    this.bpmReadout.className = 'm2600-ctrl-readout';
    this.bpmReadout.textContent = '120';
    const syncBpm = (bpm: number): void => {
      const clamped = Math.max(40, Math.min(240, Math.round(bpm)));
      this.bpmInput.value = String(clamped);
      this.bpmInput.style.setProperty('--attr-min', '40');
      this.bpmInput.style.setProperty('--attr-max', '240');
      this.bpmInput.style.setProperty('--control-value', String(clamped));
      this.bpmReadout.textContent = String(clamped);
      this.bpmInput.setAttribute('aria-valuetext', `${clamped} BPM`);
    };
    syncBpm(120);
    this.bpmInput.addEventListener('input', () => {
      const v = Number.parseFloat(this.bpmInput.value);
      syncBpm(v);
      this.callbacks.onArpBpmChange?.(Math.max(40, Math.min(240, Math.round(v))));
    });
    bpmWrap.append(bpmText, this.bpmInput, this.bpmReadout);

    this.latchBtn = document.createElement('button');
    this.latchBtn.type = 'button';
    this.latchBtn.className = 'm2600-tb-btn';
    this.latchBtn.textContent = 'LATCH';
    this.latchBtn.setAttribute('aria-pressed', 'false');
    this.latchBtn.addEventListener('click', () => {
      this.arpLatchActive = !this.arpLatchActive;
      this.latchBtn.setAttribute('aria-pressed', String(this.arpLatchActive));
      this.callbacks.onArpLatchChange?.(this.arpLatchActive);
    });

    arpGroup.append(arpLabel, modeSeg, bpmWrap, this.latchBtn);

    const utilGroup = document.createElement('div');
    utilGroup.className = 'm2600-kbd-group m2600-kbd-group--end';

    this.holdBtn = document.createElement('button');
    this.holdBtn.type = 'button';
    this.holdBtn.className = 'm2600-tb-btn';
    this.holdBtn.textContent = 'HOLD';
    this.holdBtn.setAttribute('aria-pressed', 'false');
    this.holdBtn.addEventListener('click', () => {
      this.holdActive = !this.holdActive;
      this.holdBtn.setAttribute('aria-pressed', String(this.holdActive));
      this.callbacks.onHoldChange?.(this.holdActive);
    });

    this.hintsBtn = document.createElement('button');
    this.hintsBtn.type = 'button';
    this.hintsBtn.className = 'm2600-tb-btn';
    this.hintsBtn.textContent = 'KEY HINTS';
    this.hintsBtn.setAttribute('aria-pressed', 'true');
    this.hintsBtn.addEventListener('click', () => {
      this.showHints = !this.showHints;
      this.hintsBtn.setAttribute('aria-pressed', String(this.showHints));
      this.keysHost.dataset.hints = this.showHints ? 'true' : 'false';
    });

    const panicBtn = document.createElement('button');
    panicBtn.type = 'button';
    panicBtn.className = 'm2600-tb-btn m2600-tb-btn--panic';
    panicBtn.textContent = 'PANIC';
    panicBtn.title = 'All Notes Off (silence stuck voices)';
    panicBtn.addEventListener('click', () => {
      this.releaseAllPointerNotes();
      this.activeComputerKeys.clear();
      for (const btn of this.keyElements.values()) {
        delete btn.dataset.pressed;
      }
      this.callbacks.onAllNotesOff?.();
    });

    utilGroup.append(this.holdBtn, this.hintsBtn, panicBtn);
    bar.append(brand, this.midiPill, arpGroup, utilGroup);

    // --- Body: Left Wheel/Control Dock + 37-Key Bed + Scope ---
    const body = document.createElement('div');
    body.className = 'm2600-kbd-body';
    this.body = body;

    const dock = document.createElement('div');
    dock.className = 'm2600-kbd-dock';

    const wheelsRow = document.createElement('div');
    wheelsRow.className = 'm2600-wheels-row';
    const bendHandle = createWheelHandle(
      'kbdPitchBend',
      'BEND',
      defaults.kbdPitchBend,
      true,
      this.callbacks.onParamChange,
    );
    const modHandle = createWheelHandle(
      'kbdModWheel',
      'MOD',
      defaults.kbdModWheel,
      false,
      this.callbacks.onParamChange,
    );
    this.controls.set('kbdPitchBend', bendHandle);
    this.controls.set('kbdModWheel', modHandle);
    wheelsRow.append(bendHandle.element, modHandle.element);

    const dockCtrls = document.createElement('div');
    dockCtrls.className = 'm2600-dock-ctrls';

    const voiceHandle = createM2600ToggleControl(
      PARAM_BY_ID.kbdVoiceMode,
      defaults.kbdVoiceMode,
      this.callbacks.onParamChange,
      true,
    );
    const portaHandle = createM2600SliderControl(
      PARAM_BY_ID.kbdPortamento,
      defaults.kbdPortamento,
      this.callbacks.onParamChange,
      'horizontal',
      undefined,
      { topStacked: true },
    );
    const octHandle = createM2600SelectControl(
      PARAM_BY_ID.kbdOctave,
      defaults.kbdOctave,
      (id, val) => {
        this.octaveShift = Math.round(val);
        this.callbacks.onParamChange(id, val);
      },
    );

    this.controls.set('kbdVoiceMode', voiceHandle);
    this.controls.set('kbdPortamento', portaHandle);
    this.controls.set('kbdOctave', octHandle);

    const voiceOctRow = document.createElement('div');
    voiceOctRow.className = 'm2600-dock-row';
    voiceOctRow.append(voiceHandle.element, octHandle.element);
    dockCtrls.append(voiceOctRow, portaHandle.element);

    dock.append(wheelsRow, dockCtrls);

    // 37-Key Bed (C2..C5)
    const keysScroll = document.createElement('div');
    keysScroll.className = 'm2600-keys-scroll';

    this.keysHost = document.createElement('div');
    this.keysHost.className = 'm2600-keys';
    this.keysHost.dataset.hints = 'true';
    this.keysHost.setAttribute('role', 'group');
    this.keysHost.setAttribute('aria-label', '37-key piano keyboard, C2 to C5');

    let whiteIdx = 0;
    const whiteWidthPct = 100 / WHITE_KEY_TOTAL;

    for (let midi = MIDI_MIN; midi <= MIDI_MAX; midi++) {
      const semitone = midi % 12;
      const octave = Math.floor(midi / 12) - 1;
      const noteName = `${NOTE_NAMES[semitone] ?? ''}${octave}`;
      const isBlack = IS_BLACK[semitone] ?? false;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = isBlack ? 'm2600-key m2600-key--black' : 'm2600-key m2600-key--white';
      btn.dataset.midi = String(midi);
      btn.setAttribute('aria-label', noteName);

      if (isBlack) {
        const leftPct = (whiteIdx - 0.34) * whiteWidthPct;
        btn.style.insetInlineStart = `${leftPct.toFixed(4)}%`;
        btn.style.inlineSize = `${(whiteWidthPct * 0.68).toFixed(4)}%`;
      } else {
        btn.style.insetInlineStart = `${(whiteIdx * whiteWidthPct).toFixed(4)}%`;
        btn.style.inlineSize = `${whiteWidthPct.toFixed(4)}%`;
        whiteIdx++;
      }

      const hintChar = KEY_HINT_BY_MIDI[midi];
      if (hintChar) {
        const hint = document.createElement('span');
        hint.className = 'm2600-key__hint';
        hint.setAttribute('aria-hidden', 'true');
        hint.textContent = hintChar;
        btn.appendChild(hint);
      }
      if (!isBlack && semitone === 0) {
        const cTag = document.createElement('span');
        cTag.className = 'm2600-key__note';
        cTag.setAttribute('aria-hidden', 'true');
        cTag.textContent = noteName;
        btn.appendChild(cTag);
      }

      btn.addEventListener('pointerdown', (ev: PointerEvent) => {
        if (ev.button !== 0) return;
        ev.preventDefault();
        btn.setPointerCapture(ev.pointerId);
        this.activePointerNotes.set(ev.pointerId, midi);
        this.setPressedNote(midi, true);
        this.callbacks.onNoteOn(midi, 0.9);
      });

      const endPointer = (ev: PointerEvent): void => {
        const note = this.activePointerNotes.get(ev.pointerId);
        if (note === undefined) return;
        this.activePointerNotes.delete(ev.pointerId);
        if (btn.hasPointerCapture(ev.pointerId)) {
          btn.releasePointerCapture(ev.pointerId);
        }
        this.setPressedNote(note, false);
        this.callbacks.onNoteOff(note);
      };
      btn.addEventListener('pointerup', endPointer);
      btn.addEventListener('pointercancel', endPointer);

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

    keysScroll.appendChild(this.keysHost);
    body.append(dock, keysScroll);
    this.root.append(bar, body);

    window.addEventListener('keydown', this.handleWindowKeyDown);
    window.addEventListener('keyup', this.handleWindowKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
  }

  setParamUI(id: Arp2600mParamId, value: number): void {
    if (id === 'kbdOctave') {
      this.octaveShift = Math.round(value);
    }
    this.controls.get(id)?.setValue(value);
  }

  setPressedNote(midi: number, down: boolean): void {
    const btn = this.keyElements.get(midi);
    if (!btn) return;
    if (down) {
      btn.dataset.pressed = 'true';
    } else {
      delete btn.dataset.pressed;
    }
  }

  setMidiStatus(label: string, connected: boolean): void {
    this.midiPill.dataset.connected = connected ? 'true' : 'false';
    const text = this.midiPill.querySelector<HTMLElement>('.m2600-midi-pill__text');
    if (text) text.textContent = label;
  }

  setArpState(mode: ArpMode, bpm: number, latched: boolean): void {
    for (const [m, b] of this.arpButtons) {
      b.setAttribute('aria-pressed', String(m === mode));
    }
    const clamped = Math.max(40, Math.min(240, Math.round(bpm)));
    this.bpmInput.value = String(clamped);
    this.bpmInput.style.setProperty('--attr-min', '40');
    this.bpmInput.style.setProperty('--attr-max', '240');
    this.bpmInput.style.setProperty('--control-value', String(clamped));
    this.bpmInput.setAttribute('aria-valuetext', `${clamped} BPM`);
    this.bpmReadout.textContent = String(clamped);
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
    this.activeComputerKeys.clear();
    this.root.remove();
  }

  private releaseAllPointerNotes(): void {
    for (const [, midi] of this.activePointerNotes) {
      this.setPressedNote(midi, false);
      this.callbacks.onNoteOff(midi);
    }
    this.activePointerNotes.clear();
  }
}
