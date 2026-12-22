import type { ArpMode } from '../../../shared/messages.ts';
import { formatMidiNoteName } from '../shared/scales.ts';
import { el } from './controls.ts';

const WHITE_KEY_SEMIS = new Set([0, 2, 4, 5, 7, 9, 11]);

// QWERTY mapping relative to current octave base (default C3 = 48 for Q row, C2 = 36 for Z row)
const QWERTY_OFFSETS: Readonly<Record<string, number>> = {
  z: 0, s: 1, x: 2, d: 3, c: 4, v: 5, g: 6, b: 7, h: 8, n: 9, j: 10, m: 11,
  ',': 12,
  q: 12, '2': 13, w: 14, '3': 15, e: 16, r: 17, '5': 18, t: 19, '6': 20, y: 21, '7': 22, u: 23,
  i: 24, '9': 25, o: 26, '0': 27, p: 28,
};

function isTypingContext(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable || Boolean(target.closest('dialog[open]'));
}

export interface ModwaveKeyboardOptions {
  readonly onNoteOn: (midi: number, velocity: number) => void;
  readonly onNoteOff: (midi: number) => void;
  readonly onPitchBend: (bipolar: number) => void;
  readonly onModWheel: (norm: number) => void;
  readonly onArpModeChange: (mode: ArpMode) => void;
  readonly onArpBpmChange: (bpm: number) => void;
  readonly onArpLatchChange: (latched: boolean) => void;
  readonly onHoldChange: (held: boolean) => void;
  readonly onPanic: () => void;
}

export class ModwaveKeyboardUI {
  public readonly root: HTMLElement;

  private readonly keyButtons = new Map<number, HTMLButtonElement>();
  private readonly activeQwerty = new Map<string, number>();
  private readonly activePointerNotes = new Map<number, number>();
  private readonly heldUiNotes = new Set<number>();

  private readonly arpSelect: HTMLSelectElement;
  private readonly bpmInput: HTMLInputElement;
  private readonly bpmOut: HTMLOutputElement;
  private readonly latchBtn: HTMLButtonElement;
  private readonly holdBtn: HTMLButtonElement;
  private readonly midiLed: HTMLElement;
  private readonly midiText: HTMLElement;
  private readonly pitchWheel: HTMLInputElement;
  private readonly modWheel: HTMLInputElement;

  private readonly onKeyDownBound: (ev: KeyboardEvent) => void;
  private readonly onKeyUpBound: (ev: KeyboardEvent) => void;
  private readonly onBlurBound: () => void;

  private octaveOffset = 0; // -1..+2 shifting base C2=36
  private holdOn = false;
  private latchOn = false;

  constructor(private readonly options: ModwaveKeyboardOptions) {
    const perfDeck = el('section', 'mw-perf-deck');

    const perfToolbar = el('div', 'mw-perf-bar');
    const octGrp = el('div', 'mw-perf-group');
    const octDownBtn = el('button', 'mw-btn mw-btn--sm', 'OCT −');
    octDownBtn.type = 'button';
    const octReadout = el('span', 'mw-oled-stat', 'C2–C5');
    const octUpBtn = el('button', 'mw-btn mw-btn--sm', 'OCT +');
    octUpBtn.type = 'button';

    const arpGrp = el('div', 'mw-perf-group');
    const arpLbl = el('label', 'mw-perf-lbl', 'ARP');
    const arpSelect = document.createElement('select');
    arpSelect.className = 'mw-dropdown__select mw-dropdown__select--compact';
    arpSelect.id = 'mw-arp-mode';
    arpLbl.htmlFor = arpSelect.id;
    (['off', 'up', 'down', 'updown', 'random'] as ArpMode[]).forEach((m) => {
      const o = document.createElement('option');
      o.value = m;
      o.textContent = m === 'updown' ? 'Up-Down' : m.charAt(0).toUpperCase() + m.slice(1);
      arpSelect.appendChild(o);
    });
    arpSelect.addEventListener('change', () => {
      options.onArpModeChange(arpSelect.value as ArpMode);
    });
    this.arpSelect = arpSelect;

    const bpmWrap = el('label', 'mw-perf-lbl', 'BPM');
    const bpmInput = document.createElement('input');
    bpmInput.type = 'range';
    bpmInput.className = 'mw-bpm-slider';
    bpmInput.min = '50';
    bpmInput.max = '240';
    bpmInput.value = '120';
    bpmInput.setAttribute('aria-label', 'Arpeggiator BPM');
    const bpmOut = el('output', 'mw-oled-stat', '120');
    bpmInput.addEventListener('input', () => {
      const v = Number(bpmInput.value);
      bpmOut.textContent = String(v);
      options.onArpBpmChange(v);
    });
    bpmWrap.append(bpmInput, bpmOut);
    this.bpmInput = bpmInput;
    this.bpmOut = bpmOut;

    const latchBtn = el('button', 'mw-btn mw-btn--sm', 'LATCH');
    latchBtn.type = 'button';
    latchBtn.setAttribute('aria-pressed', 'false');
    latchBtn.addEventListener('click', () => {
      this.latchOn = !this.latchOn;
      latchBtn.setAttribute('aria-pressed', String(this.latchOn));
      options.onArpLatchChange(this.latchOn);
    });
    this.latchBtn = latchBtn;
    arpGrp.append(arpLbl, arpSelect, bpmWrap, latchBtn);

    const utilGrp = el('div', 'mw-perf-group');
    const holdBtn = el('button', 'mw-btn mw-btn--sm', 'HOLD');
    holdBtn.type = 'button';
    holdBtn.setAttribute('aria-pressed', 'false');
    holdBtn.addEventListener('click', () => {
      this.holdOn = !this.holdOn;
      holdBtn.setAttribute('aria-pressed', String(this.holdOn));
      options.onHoldChange(this.holdOn);
    });
    this.holdBtn = holdBtn;

    const panicBtn = el('button', 'mw-btn mw-btn--sm mw-btn--danger', 'PANIC');
    panicBtn.type = 'button';
    panicBtn.addEventListener('click', () => {
      this.holdOn = false;
      this.holdBtn.setAttribute('aria-pressed', 'false');
      this.activeQwerty.clear();
      this.activePointerNotes.clear();
      for (const [m, b] of this.keyButtons) {
        b.setAttribute('aria-pressed', 'false');
        this.heldUiNotes.delete(m);
      }
      this.heldUiNotes.clear();
      options.onPanic();
    });

    const midiBadge = el('span', 'mw-midi-badge');
    const midiLed = el('span', 'mw-led');
    midiLed.setAttribute('aria-hidden', 'true');
    const midiText = el('span', '', 'MIDI: Ready');
    midiBadge.append(midiLed, midiText);
    this.midiLed = midiLed;
    this.midiText = midiText;

    utilGrp.append(holdBtn, panicBtn, midiBadge);

    // Wheels + 37-key bed
    const keybedRow = el('div', 'mw-keybed-row');

    const wheelWell = el('div', 'mw-wheel-well');
    const makeWheel = (labelTxt: string, min: number, max: number, val: number, springBack: boolean): {
      wrap: HTMLElement;
      input: HTMLInputElement;
    } => {
      const wrap = el('div', 'mw-wheel');
      const lbl = el('label', 'mw-ctrl-label', labelTxt);
      const input = document.createElement('input');
      input.type = 'range';
      input.id = `mw-wheel-${labelTxt.toLowerCase()}`;
      lbl.htmlFor = input.id;
      input.className = 'mw-wheel__input';
      input.min = String(min);
      input.max = String(max);
      input.step = '0.01';
      input.value = String(val);
      if (springBack) {
        const snapZero = (): void => {
          input.value = '0';
          options.onPitchBend(0);
        };
        input.addEventListener('pointerup', snapZero);
        input.addEventListener('pointercancel', snapZero);
        input.addEventListener('keyup', snapZero);
      }
      wrap.append(lbl, input);
      return { wrap, input };
    };

    const pWheelObj = makeWheel('PITCH', -1, 1, 0, true);
    this.pitchWheel = pWheelObj.input;
    this.pitchWheel.addEventListener('input', () => options.onPitchBend(Number(this.pitchWheel.value)));

    const mWheelObj = makeWheel('MOD', 0, 1, 0, false);
    this.modWheel = mWheelObj.input;
    this.modWheel.addEventListener('input', () => options.onModWheel(Number(this.modWheel.value)));

    wheelWell.append(pWheelObj.wrap, mWheelObj.wrap);

    const keysWrap = el('div', 'mw-keys');
    keysWrap.setAttribute('role', 'group');
    keysWrap.setAttribute('aria-label', '37-key playable keyboard C2 to C5');

    const rebuildKeys = (): void => {
      keysWrap.replaceChildren();
      this.keyButtons.clear();
      const startMidi = 36 + this.octaveOffset * 12;
      const totalKeys = 37;
      const whiteIndices: number[] = [];
      for (let i = 0; i < totalKeys; i++) {
        const m = startMidi + i;
        if (WHITE_KEY_SEMIS.has(m % 12)) whiteIndices.push(m);
      }
      const whiteCount = whiteIndices.length;

      // White keys first
      whiteIndices.forEach((m) => {
        const btn = el('button', 'mw-key mw-key--white');
        btn.type = 'button';
        btn.dataset.midi = String(m);
        const name = formatMidiNoteName(m);
        btn.setAttribute('aria-label', name);
        btn.setAttribute('aria-pressed', String(this.heldUiNotes.has(m)));
        if (m % 12 === 0) btn.appendChild(el('span', 'mw-key__label', name));
        this.keyButtons.set(m, btn);
        keysWrap.appendChild(btn);
      });

      // Black keys overlaid by exact white-key index
      let seenWhite = 0;
      for (let i = 0; i < totalKeys; i++) {
        const m = startMidi + i;
        if (WHITE_KEY_SEMIS.has(m % 12)) {
          seenWhite++;
        } else {
          const btn = el('button', 'mw-key mw-key--black');
          btn.type = 'button';
          btn.dataset.midi = String(m);
          btn.setAttribute('aria-label', formatMidiNoteName(m));
          btn.setAttribute('aria-pressed', String(this.heldUiNotes.has(m)));
          const leftPct = (seenWhite / whiteCount) * 100;
          btn.style.insetInlineStart = `${leftPct.toFixed(3)}%`;
          btn.style.inlineSize = `${(100 / whiteCount) * 0.62}%`;
          this.keyButtons.set(m, btn);
          keysWrap.appendChild(btn);
        }
      }
    };

    const syncOctave = (): void => {
      const low = 36 + this.octaveOffset * 12;
      const high = low + 36;
      octReadout.textContent = `${formatMidiNoteName(low)}–${formatMidiNoteName(high)}`;
      rebuildKeys();
    };
    octDownBtn.addEventListener('click', () => {
      this.octaveOffset = Math.max(-1, this.octaveOffset - 1);
      syncOctave();
    });
    octUpBtn.addEventListener('click', () => {
      this.octaveOffset = Math.min(2, this.octaveOffset + 1);
      syncOctave();
    });
    octGrp.append(octDownBtn, octReadout, octUpBtn);

    perfToolbar.append(octGrp, arpGrp, utilGrp);

    // Pointer glissando handling across the keyboard
    const midiFromTarget = (x: number, y: number): number | null => {
      const hit = document.elementFromPoint(x, y)?.closest<HTMLButtonElement>('.mw-key');
      if (!hit || !keysWrap.contains(hit)) return null;
      const n = Number.parseInt(hit.dataset.midi ?? '', 10);
      return Number.isFinite(n) ? n : null;
    };

    keysWrap.addEventListener('pointerdown', (ev: PointerEvent) => {
      if (ev.button !== 0) return;
      ev.preventDefault();
      let m = midiFromTarget(ev.clientX, ev.clientY);
      if (m === null && ev.target instanceof Element) {
        const btn = ev.target.closest<HTMLButtonElement>('.mw-key');
        if (btn && keysWrap.contains(btn)) {
          const parsed = Number.parseInt(btn.dataset.midi ?? '', 10);
          if (Number.isFinite(parsed)) m = parsed;
        }
      }
      if (m === null) return;
      this.activePointerNotes.set(ev.pointerId, m);
      keysWrap.setPointerCapture(ev.pointerId);
      options.onNoteOn(m, 0.85);
    });

    keysWrap.addEventListener('pointermove', (ev: PointerEvent) => {
      const prev = this.activePointerNotes.get(ev.pointerId);
      if (prev === undefined) return;
      const next = midiFromTarget(ev.clientX, ev.clientY);
      if (next !== null && next !== prev) {
        options.onNoteOff(prev);
        this.activePointerNotes.set(ev.pointerId, next);
        options.onNoteOn(next, 0.85);
      }
    });

    const endKeyPtr = (ev: PointerEvent): void => {
      const prev = this.activePointerNotes.get(ev.pointerId);
      if (prev === undefined) return;
      this.activePointerNotes.delete(ev.pointerId);
      options.onNoteOff(prev);
      if (keysWrap.hasPointerCapture(ev.pointerId)) keysWrap.releasePointerCapture(ev.pointerId);
    };
    keysWrap.addEventListener('pointerup', endKeyPtr);
    keysWrap.addEventListener('pointercancel', endKeyPtr);

    rebuildKeys();
    keybedRow.append(wheelWell, keysWrap);
    perfDeck.append(perfToolbar, keybedRow);
    this.root = perfDeck;

    // QWERTY Keyboard listeners (guarded against typing in form fields & open dialogs)
    this.onKeyDownBound = (ev: KeyboardEvent): void => {
      if (ev.repeat || ev.metaKey || ev.ctrlKey || ev.altKey || isTypingContext(ev.target)) return;
      const key = ev.key.toLowerCase();
      const off = QWERTY_OFFSETS[key];
      if (off === undefined) return;
      ev.preventDefault();
      const m = 36 + this.octaveOffset * 12 + off;
      this.activeQwerty.set(key, m);
      this.options.onNoteOn(m, 0.82);
    };

    this.onKeyUpBound = (ev: KeyboardEvent): void => {
      const key = ev.key.toLowerCase();
      const m = this.activeQwerty.get(key);
      if (m === undefined) return;
      this.activeQwerty.delete(key);
      this.options.onNoteOff(m);
    };

    this.onBlurBound = (): void => {
      for (const [key, m] of this.activeQwerty) {
        this.activeQwerty.delete(key);
        this.options.onNoteOff(m);
      }
    };

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('blur', this.onBlurBound);
  }

  public setPressedNote(midi: number, down: boolean): void {
    if (down) this.heldUiNotes.add(midi);
    else this.heldUiNotes.delete(midi);
    const btn = this.keyButtons.get(midi);
    if (btn) btn.setAttribute('aria-pressed', String(down));
  }

  public setMidiStatus(label: string, connected: boolean): void {
    this.midiLed.dataset.on = String(connected);
    this.midiText.textContent = connected ? label : 'MIDI: Ready';
  }

  public setArpState(mode: ArpMode, bpm: number, latched: boolean): void {
    this.arpSelect.value = mode;
    this.bpmInput.value = String(bpm);
    this.bpmOut.textContent = String(bpm);
    this.latchOn = latched;
    this.latchBtn.setAttribute('aria-pressed', String(latched));
  }

  public setHold(held: boolean): void {
    this.holdOn = held;
    this.holdBtn.setAttribute('aria-pressed', String(held));
  }

  public setWheelUI(wheel: 'pitch' | 'mod', value: number): void {
    if (wheel === 'pitch') this.pitchWheel.value = String(value);
    else this.modWheel.value = String(value);
  }

  public destroy(): void {
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('blur', this.onBlurBound);
    this.activeQwerty.clear();
    this.activePointerNotes.clear();
    this.heldUiNotes.clear();
  }
}
