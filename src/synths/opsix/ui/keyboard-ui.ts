import type { ArpMode } from '../../../shared/messages.ts';

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const QWERTY_MAP = 'zsxdcvgbhnjm,l.q2w3er5t6y7ui9o0p';

function midiToName(midi: number): string {
  const name = NOTE_NAMES[((midi % 12) + 12) % 12] ?? 'C';
  const oct = Math.floor(midi / 12) - 1;
  return `${name}${oct}`;
}

function isBlackKey(midi: number): boolean {
  const m = midi % 12;
  return m === 1 || m === 3 || m === 6 || m === 8 || m === 10;
}

export interface OpsixKeyboardCallbacks {
  onNoteOn: (midi: number, velocity: number) => void;
  onNoteOff: (midi: number) => void;
  onPitchBend: (bipolar: number) => void;
  onModWheel: (norm: number) => void;
  onArpModeChange: (mode: ArpMode) => void;
  onArpBpmChange: (bpm: number) => void;
  onArpLatchChange: (latched: boolean) => void;
  onHoldChange: (held: boolean) => void;
  onPanic: () => void;
  onOctaveChange?: () => void;
  isQwertyBlocked?: () => boolean;
}

export class OpsixKeyboardUI {
  readonly root: HTMLElement;

  private readonly keyboardEl: HTMLElement;
  private readonly octReadout: HTMLElement;
  private readonly arpModeSelect: HTMLSelectElement;
  private readonly arpBpmInput: HTMLInputElement;
  private readonly arpLatchBtn: HTMLButtonElement;
  private readonly holdBtn: HTMLButtonElement;
  private readonly midiBadge: HTMLElement;
  private readonly midiText: HTMLElement;
  private readonly pitchWheel: HTMLInputElement;
  private readonly modWheel: HTMLInputElement;
  private readonly keyButtons = new Map<number, HTMLButtonElement>();
  private readonly pressedNotes = new Set<number>();
  private readonly pointerKeys = new Map<number, number>();
  private readonly activeLocalSources = new Map<number, Set<string>>();
  private readonly qwertyNotes = new Map<number, number>();
  private readonly callbacks: OpsixKeyboardCallbacks;

  private octaveOffset = 0; // 0 => C2..C5 (MIDI 36..72)
  private holdActive = false;
  private latchActive = false;

  constructor(callbacks: OpsixKeyboardCallbacks) {
    this.callbacks = callbacks;

    this.root = document.createElement('section');
    this.root.className = 'opsix-perf';

    const perfControls = document.createElement('div');
    perfControls.className = 'opsix-perf-bar';

    // Octave
    const octWrap = document.createElement('div');
    octWrap.className = 'opsix-perf-group';
    const octLbl = document.createElement('span');
    octLbl.className = 'opsix-ctrl-label';
    octLbl.textContent = 'OCTAVE';
    const octDownBtn = document.createElement('button');
    octDownBtn.type = 'button';
    octDownBtn.className = 'opsix-btn opsix-btn--icon';
    octDownBtn.textContent = '−';
    octDownBtn.setAttribute('aria-label', 'Octave down');
    this.octReadout = document.createElement('span');
    this.octReadout.className = 'opsix-oct-readout';
    this.octReadout.textContent = 'C2–C5';
    const octUpBtn = document.createElement('button');
    octUpBtn.type = 'button';
    octUpBtn.className = 'opsix-btn opsix-btn--icon';
    octUpBtn.textContent = '+';
    octUpBtn.setAttribute('aria-label', 'Octave up');
    octWrap.append(octLbl, octDownBtn, this.octReadout, octUpBtn);

    // Arpeggiator
    const arpWrap = document.createElement('div');
    arpWrap.className = 'opsix-perf-group';
    const arpLbl = document.createElement('span');
    arpLbl.className = 'opsix-ctrl-label';
    arpLbl.textContent = 'ARPEGGIATOR';
    this.arpModeSelect = document.createElement('select');
    this.arpModeSelect.className = 'opsix-select opsix-select--compact';
    this.arpModeSelect.setAttribute('aria-label', 'Arpeggiator mode');
    const arpModes: readonly { val: ArpMode; label: string }[] = [
      { val: 'off', label: 'Off' },
      { val: 'up', label: 'Up' },
      { val: 'down', label: 'Down' },
      { val: 'updown', label: 'Up-Down' },
      { val: 'random', label: 'Random' },
    ];
    for (const am of arpModes) {
      const o = document.createElement('option');
      o.value = am.val;
      o.textContent = am.label;
      this.arpModeSelect.appendChild(o);
    }
    this.arpBpmInput = document.createElement('input');
    this.arpBpmInput.type = 'number';
    this.arpBpmInput.className = 'opsix-bpm-input';
    this.arpBpmInput.min = '40';
    this.arpBpmInput.max = '300';
    this.arpBpmInput.value = '120';
    this.arpBpmInput.setAttribute('aria-label', 'Arpeggiator BPM');
    this.arpLatchBtn = document.createElement('button');
    this.arpLatchBtn.type = 'button';
    this.arpLatchBtn.className = 'opsix-btn opsix-btn--compact';
    this.arpLatchBtn.textContent = 'LATCH';
    this.arpLatchBtn.setAttribute('aria-pressed', 'false');
    arpWrap.append(arpLbl, this.arpModeSelect, this.arpBpmInput, this.arpLatchBtn);

    // Hold, Panic, MIDI
    const utilWrap = document.createElement('div');
    utilWrap.className = 'opsix-perf-group';
    this.holdBtn = document.createElement('button');
    this.holdBtn.type = 'button';
    this.holdBtn.className = 'opsix-btn opsix-btn--compact';
    this.holdBtn.textContent = 'HOLD';
    this.holdBtn.setAttribute('aria-pressed', 'false');
    const panicBtn = document.createElement('button');
    panicBtn.type = 'button';
    panicBtn.className = 'opsix-btn opsix-btn--danger opsix-btn--compact';
    panicBtn.textContent = 'PANIC';
    this.midiBadge = document.createElement('span');
    this.midiBadge.className = 'opsix-midi-badge';
    this.midiBadge.dataset.connected = 'false';
    const midiLed = document.createElement('span');
    midiLed.className = 'opsix-midi-led';
    midiLed.setAttribute('aria-hidden', 'true');
    this.midiText = document.createElement('span');
    this.midiText.textContent = 'MIDI: Init';
    this.midiBadge.append(midiLed, this.midiText);
    utilWrap.append(this.holdBtn, panicBtn, this.midiBadge);

    const qwertyHint = document.createElement('span');
    qwertyHint.className = 'opsix-qwerty-hint';
    qwertyHint.textContent = 'QWERTY: Z–M / Q–P';

    perfControls.append(octWrap, arpWrap, utilWrap, qwertyHint);

    // Wheels + 37-key keyboard row
    const keybedRow = document.createElement('div');
    keybedRow.className = 'opsix-keybed-row';

    const wheelsWrap = document.createElement('div');
    wheelsWrap.className = 'opsix-wheels';

    const pitchWheelWrap = document.createElement('div');
    pitchWheelWrap.className = 'opsix-wheel';
    this.pitchWheel = document.createElement('input');
    this.pitchWheel.type = 'range';
    this.pitchWheel.id = 'opsix-pitch-wheel';
    this.pitchWheel.className = 'opsix-wheel__input';
    this.pitchWheel.min = '-1';
    this.pitchWheel.max = '1';
    this.pitchWheel.step = '0.01';
    this.pitchWheel.value = '0';
    const pitchLbl = document.createElement('label');
    pitchLbl.htmlFor = this.pitchWheel.id;
    pitchLbl.className = 'opsix-ctrl-label';
    pitchLbl.textContent = 'PITCH';
    pitchWheelWrap.append(this.pitchWheel, pitchLbl);

    const modWheelWrap = document.createElement('div');
    modWheelWrap.className = 'opsix-wheel';
    this.modWheel = document.createElement('input');
    this.modWheel.type = 'range';
    this.modWheel.id = 'opsix-mod-wheel';
    this.modWheel.className = 'opsix-wheel__input';
    this.modWheel.min = '0';
    this.modWheel.max = '1';
    this.modWheel.step = '0.01';
    this.modWheel.value = '0';
    const modLbl = document.createElement('label');
    modLbl.htmlFor = this.modWheel.id;
    modLbl.className = 'opsix-ctrl-label';
    modLbl.textContent = 'MOD';
    modWheelWrap.append(this.modWheel, modLbl);

    wheelsWrap.append(pitchWheelWrap, modWheelWrap);

    const keyboardScroll = document.createElement('div');
    keyboardScroll.className = 'opsix-keyboard-scroll';
    this.keyboardEl = document.createElement('div');
    this.keyboardEl.className = 'opsix-keyboard';
    this.keyboardEl.setAttribute('aria-label', '37-key keyboard');
    keyboardScroll.appendChild(this.keyboardEl);

    keybedRow.append(wheelsWrap, keyboardScroll);
    this.root.append(perfControls, keybedRow);

    // Performance events
    octDownBtn.addEventListener('click', () => {
      this.releaseLocalNotes();
      this.callbacks.onOctaveChange?.();
      this.octaveOffset = Math.max(-1, this.octaveOffset - 1);
      this.buildKeyboard();
    });
    octUpBtn.addEventListener('click', () => {
      this.releaseLocalNotes();
      this.callbacks.onOctaveChange?.();
      this.octaveOffset = Math.min(2, this.octaveOffset + 1);
      this.buildKeyboard();
    });

    this.arpModeSelect.addEventListener('change', () => {
      this.callbacks.onArpModeChange(this.arpModeSelect.value as ArpMode);
    });
    this.arpBpmInput.addEventListener('change', () => {
      const bpm = Number(this.arpBpmInput.value);
      if (Number.isFinite(bpm)) {
        const clamped = Math.max(40, Math.min(300, Math.round(bpm)));
        this.arpBpmInput.value = String(clamped);
        this.callbacks.onArpBpmChange(clamped);
      }
    });
    this.arpLatchBtn.addEventListener('click', () => {
      this.callbacks.onArpLatchChange(!this.latchActive);
    });

    this.holdBtn.addEventListener('click', () => {
      this.callbacks.onHoldChange(!this.holdActive);
    });
    panicBtn.addEventListener('click', () => {
      this.releaseLocalNotes();
      this.callbacks.onPanic();
    });

    // Spring-back Pitch Bend wheel
    this.pitchWheel.addEventListener('input', () => {
      this.callbacks.onPitchBend(Number(this.pitchWheel.value));
    });
    const resetPitchBend = (): void => {
      this.pitchWheel.value = '0';
      this.callbacks.onPitchBend(0);
    };
    this.pitchWheel.addEventListener('pointerup', resetPitchBend);
    this.pitchWheel.addEventListener('pointercancel', resetPitchBend);
    this.pitchWheel.addEventListener('change', resetPitchBend);

    this.modWheel.addEventListener('input', () => {
      this.callbacks.onModWheel(Number(this.modWheel.value));
    });

    // Pointer glissando directly on keyboard container
    this.keyboardEl.addEventListener('pointermove', this.onKeyboardPointerMove);
    this.keyboardEl.addEventListener('pointerup', this.onKeyboardPointerEnd);
    this.keyboardEl.addEventListener('pointercancel', this.onKeyboardPointerEnd);

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);

    this.buildKeyboard();
  }

  private pressLocalSource(midi: number, source: string, velocity: number): void {
    let srcs = this.activeLocalSources.get(midi);
    const isFirst = !srcs;
    if (!srcs) {
      srcs = new Set();
      this.activeLocalSources.set(midi, srcs);
    }
    srcs.add(source);
    if (isFirst) this.callbacks.onNoteOn(midi, velocity);
  }

  private releaseLocalSource(midi: number, source: string): void {
    const srcs = this.activeLocalSources.get(midi);
    if (!srcs?.has(source)) return;
    srcs.delete(source);
    if (srcs.size > 0) return;
    this.activeLocalSources.delete(midi);
    this.callbacks.onNoteOff(midi);
  }

  private releaseLocalNotes(): void {
    this.pointerKeys.clear();
    this.qwertyNotes.clear();
    this.activeLocalSources.clear();
  }

  private buildKeyboard(): void {
    const baseMidi = 36 + this.octaveOffset * 12; // 36 = C2
    const endMidi = baseMidi + 36; // 72 = C5 (37 keys)
    this.octReadout.textContent = `${midiToName(baseMidi)}–${midiToName(endMidi)}`;
    this.keyboardEl.innerHTML = '';
    this.keyButtons.clear();

    let whiteCount = 0;
    for (let midi = baseMidi; midi <= endMidi; midi++) {
      if (!isBlackKey(midi)) whiteCount++;
    }
    this.keyboardEl.style.setProperty('--white-count', String(whiteCount));

    let whitesBefore = 0;
    for (let midi = baseMidi; midi <= endMidi; midi++) {
      const black = isBlackKey(midi);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.midi = String(midi);
      btn.className = black ? 'opsix-key opsix-key--black' : 'opsix-key opsix-key--white';
      btn.setAttribute('aria-label', midiToName(midi));
      btn.setAttribute('aria-pressed', String(this.pressedNotes.has(midi)));
      if (!black && midi % 12 === 0) {
        btn.textContent = midiToName(midi);
      }
      if (black) {
        btn.style.left = `calc(${whitesBefore} * var(--key-w) - var(--black-w) / 2)`;
      } else {
        whitesBefore++;
      }

      btn.addEventListener('pointerdown', (ev) => {
        ev.preventDefault();
        this.keyboardEl.setPointerCapture(ev.pointerId);
        this.pointerKeys.set(ev.pointerId, midi);
        this.pressLocalSource(midi, `ptr-${ev.pointerId}`, 0.86);
      });

      btn.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          if (!ev.repeat) this.pressLocalSource(midi, `btn-${midi}`, 0.84);
        }
      });
      btn.addEventListener('keyup', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          this.releaseLocalSource(midi, `btn-${midi}`);
        }
      });

      this.keyButtons.set(midi, btn);
      this.keyboardEl.appendChild(btn);
    }
  }

  private readonly onKeyboardPointerMove = (ev: PointerEvent): void => {
    const prev = this.pointerKeys.get(ev.pointerId);
    if (prev === undefined) return;
    const hit = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLButtonElement>('.opsix-key');
    const nextMidi = hit?.dataset.midi ? Number(hit.dataset.midi) : undefined;
    if (nextMidi !== undefined && nextMidi !== prev) {
      this.releaseLocalSource(prev, `ptr-${ev.pointerId}`);
      this.pointerKeys.set(ev.pointerId, nextMidi);
      this.pressLocalSource(nextMidi, `ptr-${ev.pointerId}`, 0.82);
    }
  };

  private readonly onKeyboardPointerEnd = (ev: PointerEvent): void => {
    const prev = this.pointerKeys.get(ev.pointerId);
    if (prev !== undefined) {
      this.pointerKeys.delete(ev.pointerId);
      this.releaseLocalSource(prev, `ptr-${ev.pointerId}`);
    }
    if (this.keyboardEl.hasPointerCapture(ev.pointerId)) {
      this.keyboardEl.releasePointerCapture(ev.pointerId);
    }
  };

  private isTextTarget(t: EventTarget | null): boolean {
    return (
      t instanceof HTMLInputElement ||
      t instanceof HTMLSelectElement ||
      t instanceof HTMLTextAreaElement ||
      t instanceof HTMLButtonElement ||
      (t instanceof HTMLElement && Boolean(t.closest('dialog[open]')))
    );
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (this.callbacks.isQwertyBlocked?.()) return;
    if (this.isTextTarget(e.target)) return;
    const idx = QWERTY_MAP.indexOf(e.key.toLowerCase());
    if (idx >= 0) {
      e.preventDefault();
      const midi = 36 + this.octaveOffset * 12 + idx;
      this.qwertyNotes.set(idx, midi);
      this.pressLocalSource(midi, `kbd-${idx}`, 0.85);
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    const idx = QWERTY_MAP.indexOf(e.key.toLowerCase());
    if (idx >= 0) {
      const midi = this.qwertyNotes.get(idx) ?? 36 + this.octaveOffset * 12 + idx;
      this.qwertyNotes.delete(idx);
      this.releaseLocalSource(midi, `kbd-${idx}`);
    }
  };

  private readonly onBlur = (): void => {
    for (const [midi, srcs] of Array.from(this.activeLocalSources.entries())) {
      for (const s of Array.from(srcs)) {
        if (s.startsWith('kbd-') || s.startsWith('ptr-') || s.startsWith('btn-')) {
          this.releaseLocalSource(midi, s);
        }
      }
    }
    this.pointerKeys.clear();
    this.qwertyNotes.clear();
  };

  setPressedNote(midi: number, down: boolean): void {
    if (down) this.pressedNotes.add(midi);
    else this.pressedNotes.delete(midi);
    const keyBtn = this.keyButtons.get(midi);
    if (keyBtn) keyBtn.setAttribute('aria-pressed', String(down));
  }

  setMidiStatus(label: string, connected: boolean): void {
    this.midiBadge.dataset.connected = String(connected);
    this.midiText.textContent = label;
  }

  setArpState(mode: ArpMode, bpm: number, latched: boolean): void {
    this.arpModeSelect.value = mode;
    this.arpBpmInput.value = String(Math.max(40, Math.min(300, Math.round(bpm))));
    this.latchActive = latched;
    this.arpLatchBtn.setAttribute('aria-pressed', String(latched));
  }

  setHold(held: boolean): void {
    this.holdActive = held;
    this.holdBtn.setAttribute('aria-pressed', String(held));
  }

  setWheelUI(wheel: 'pitch' | 'mod', value: number): void {
    if (wheel === 'pitch') {
      this.pitchWheel.value = value.toFixed(2);
    } else {
      this.modWheel.value = value.toFixed(2);
    }
  }

  destroy(): void {
    this.releaseLocalNotes();
    this.keyboardEl.removeEventListener('pointermove', this.onKeyboardPointerMove);
    this.keyboardEl.removeEventListener('pointerup', this.onKeyboardPointerEnd);
    this.keyboardEl.removeEventListener('pointercancel', this.onKeyboardPointerEnd);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }
}
