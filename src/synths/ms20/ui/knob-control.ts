import type { Ms20ParamId, Ms20ParamSpec } from '../shared/params.ts';
import type { Ms20JackId, Ms20JackSpec } from '../shared/patch-spec.ts';
import { formatMs20ParamValue } from '../shared/scales.ts';

export interface Ms20ControlHandle {
  readonly element: HTMLElement;
  setValue: (value: number) => void;
  refreshReadout: () => void;
}

function clampAndStep(spec: Ms20ParamSpec, raw: number): number {
  const clamped = Math.max(spec.min, Math.min(spec.max, Number.isFinite(raw) ? raw : spec.defaultValue));
  if (spec.step <= 0) return clamped;
  const snapped = Math.round((clamped - spec.min) / spec.step) * spec.step + spec.min;
  return Math.max(spec.min, Math.min(spec.max, Number(snapped.toFixed(6))));
}

function formatParamAriaText(spec: Ms20ParamSpec, value: number): string {
  if (spec.options && spec.options.length > 0) {
    const idx = Math.max(0, Math.min(spec.options.length - 1, Math.round(value - spec.min)));
    return spec.options[idx] ?? formatMs20ParamValue(spec.id, value);
  }
  return formatMs20ParamValue(spec.id, value);
}

/**
 * Accessible MS-20 rotary knob backed by a transparent vertical native
 * `<input type="range">` overlay, CSS conic-gradient LED arc, fluted Bakelite
 * cap (`--knob-angle` -135deg..+135deg), `<output>` readout, relative vertical
 * pointer drag (Shift for fine), and double-click reset to hardware default.
 */
export function createMs20KnobControl(
  spec: Ms20ParamSpec,
  initial: number,
  onChange: (id: Ms20ParamId, value: number) => void,
): Ms20ControlHandle {
  const root = document.createElement('div');
  root.className = 'ms20-knob';
  root.dataset.param = spec.id;
  const isBipolar = spec.kind === 'bipolar' || (spec.min < 0 && spec.max > 0);
  root.dataset.bipolar = String(isBipolar);

  const inputId = `ms20-ctrl-${spec.id}`;

  const label = document.createElement('label');
  label.className = 'ms20-ctrl-label';
  label.htmlFor = inputId;
  label.textContent = spec.label;

  const dial = document.createElement('div');
  dial.className = 'ms20-knob__dial';

  const ring = document.createElement('div');
  ring.className = 'ms20-knob__ring';
  ring.setAttribute('aria-hidden', 'true');

  const arc = document.createElement('div');
  arc.className = 'ms20-knob__arc';
  arc.setAttribute('aria-hidden', 'true');

  const cap = document.createElement('div');
  cap.className = 'ms20-knob__cap';
  cap.setAttribute('aria-hidden', 'true');

  const flutes = document.createElement('span');
  flutes.className = 'ms20-knob__flutes';

  const pointer = document.createElement('span');
  pointer.className = 'ms20-knob__pointer';

  cap.append(flutes, pointer);

  const input = document.createElement('input');
  input.type = 'range';
  input.id = inputId;
  input.className = 'ms20-knob__input';
  input.min = String(spec.min);
  input.max = String(spec.max);
  input.step = String(spec.step);

  const readout = document.createElement('output');
  readout.className = 'ms20-ctrl-readout';
  readout.htmlFor = inputId;

  let currentValue = clampAndStep(spec, initial);

  const renderVisual = (): void => {
    const span = spec.max - spec.min || 1;
    const norm = Math.max(0, Math.min(1, (currentValue - spec.min) / span));
    const angleDeg = -135 + norm * 270;
    dial.style.setProperty('--knob-norm', norm.toFixed(4));
    dial.style.setProperty('--knob-angle', `${angleDeg.toFixed(2)}deg`);
    input.value = String(currentValue);
    const formatted = formatParamAriaText(spec, currentValue);
    readout.textContent = formatted;
    input.setAttribute('aria-valuetext', formatted);
  };

  const commitValue = (nextRaw: number, emit: boolean): void => {
    const next = clampAndStep(spec, nextRaw);
    if (next === currentValue && emit) return;
    currentValue = next;
    renderVisual();
    if (emit) onChange(spec.id, next);
  };

  // Native keyboard / assistive-tech / direct value changes
  input.addEventListener('input', () => {
    const parsed = Number.parseFloat(input.value);
    if (Number.isFinite(parsed)) {
      currentValue = clampAndStep(spec, parsed);
      renderVisual();
      onChange(spec.id, currentValue);
    }
  });

  // Relative vertical pointer drag (dragging UP turns knob clockwise)
  let dragPointerId: number | null = null;
  let dragStartY = 0;
  let dragStartVal = 0;
  let lastTapAt = 0;

  input.addEventListener('pointerdown', (ev: PointerEvent) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    input.focus({ preventScroll: true });

    const now = ev.timeStamp;
    if (now - lastTapAt < 300) {
      lastTapAt = 0;
      commitValue(spec.defaultValue, true);
      return;
    }
    lastTapAt = now;

    dragPointerId = ev.pointerId;
    dragStartY = ev.clientY;
    dragStartVal = currentValue;
    input.setPointerCapture(ev.pointerId);
  });

  input.addEventListener('pointermove', (ev: PointerEvent) => {
    if (dragPointerId !== ev.pointerId) return;
    const dy = dragStartY - ev.clientY;
    const sensitivity = ev.shiftKey ? 560 : 150;
    const span = spec.max - spec.min;
    const next = dragStartVal + (dy / sensitivity) * span;
    if (Math.abs(dy) > 2) {
      lastTapAt = 0;
    }
    commitValue(next, true);
  });

  const endDrag = (ev: PointerEvent): void => {
    if (dragPointerId !== ev.pointerId) return;
    dragPointerId = null;
    if (input.hasPointerCapture(ev.pointerId)) {
      input.releasePointerCapture(ev.pointerId);
    }
  };

  input.addEventListener('pointerup', endDrag);
  input.addEventListener('pointercancel', endDrag);
  input.addEventListener('dblclick', () => {
    commitValue(spec.defaultValue, true);
  });

  renderVisual();

  dial.append(ring, arc, cap, input);
  root.append(label, dial, readout);

  return {
    element: root,
    setValue: (value: number) => {
      currentValue = clampAndStep(spec, value);
      renderVisual();
    },
    refreshReadout: () => {
      renderVisual();
    },
  };
}

/**
 * Crisp segmented rotary-style selector for discrete parameters
 * (`SCALE`, `WAVE`, `INPUT SRC`, `OCTAVE`).
 */
export function createMs20SelectControl(
  spec: Ms20ParamSpec,
  initial: number,
  onChange: (id: Ms20ParamId, value: number) => void,
): Ms20ControlHandle {
  const options = spec.options ?? [];
  const root = document.createElement('div');
  root.className = 'ms20-select';
  root.dataset.param = spec.id;

  const labelId = `ms20-lbl-${spec.id}`;
  const label = document.createElement('span');
  label.id = labelId;
  label.className = 'ms20-ctrl-label';
  label.textContent = spec.label;

  const group = document.createElement('div');
  group.className = 'ms20-select__group';
  group.setAttribute('role', 'group');
  group.setAttribute('aria-labelledby', labelId);

  const buttons: Array<{ value: number; btn: HTMLButtonElement }> = [];
  let currentValue = Math.round(clampAndStep(spec, initial));

  const syncButtons = (): void => {
    for (const entry of buttons) {
      entry.btn.setAttribute('aria-pressed', String(entry.value === currentValue));
    }
  };

  options.forEach((optLabel, idx) => {
    const value = spec.min + idx * spec.step;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ms20-select__btn';
    btn.textContent = optLabel;
    btn.setAttribute('aria-pressed', String(Math.round(value) === currentValue));
    btn.addEventListener('click', () => {
      currentValue = Math.round(value);
      syncButtons();
      onChange(spec.id, currentValue);
    });
    buttons.push({ value: Math.round(value), btn });
    group.appendChild(btn);
  });

  syncButtons();
  root.append(label, group);

  return {
    element: root,
    setValue: (value: number) => {
      currentValue = Math.round(clampAndStep(spec, value));
      syncButtons();
    },
    refreshReadout: () => {
      syncButtons();
    },
  };
}

/**
 * Tactile MS-20 hardware toggle switch (`aria-pressed`) showing a sliding
 * mechanical bat plus explicit text label for the active state.
 */
export function createMs20ToggleControl(
  spec: Ms20ParamSpec,
  initial: number,
  onChange: (id: Ms20ParamId, value: number) => void,
): Ms20ControlHandle {
  const root = document.createElement('div');
  root.className = 'ms20-toggle';
  root.dataset.param = spec.id;

  const labelId = `ms20-lbl-${spec.id}`;
  const label = document.createElement('span');
  label.id = labelId;
  label.className = 'ms20-ctrl-label';
  label.textContent = spec.label;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = `ms20-ctrl-${spec.id}`;
  btn.className = 'ms20-toggle__btn';
  btn.setAttribute('aria-labelledby', `${labelId} ms20-txt-${spec.id}`);

  const bat = document.createElement('span');
  bat.className = 'ms20-toggle__bat';
  bat.setAttribute('aria-hidden', 'true');

  const text = document.createElement('span');
  text.id = `ms20-txt-${spec.id}`;
  text.className = 'ms20-toggle__text';

  btn.append(bat, text);

  const offText = spec.options?.[0] ?? 'OFF';
  const onText = spec.options?.[1] ?? 'ON';
  let currentValue = initial >= 0.5 ? 1 : 0;

  const sync = (): void => {
    const isOn = currentValue >= 0.5;
    btn.setAttribute('aria-pressed', String(isOn));
    text.textContent = isOn ? onText : offText;
  };

  btn.addEventListener('click', () => {
    currentValue = currentValue >= 0.5 ? 0 : 1;
    sync();
    onChange(spec.id, currentValue);
  });

  sync();
  root.append(label, btn);

  return {
    element: root,
    setValue: (value: number) => {
      currentValue = value >= 0.5 ? 1 : 0;
      sync();
    },
    refreshReadout: () => {
      sync();
    },
  };
}

/**
 * Authentic 3.5 mm hex-nut patch jack with non-color `OUT ↗` / `IN ◂` badge,
 * signal metadata, and silkscreen normalled connection caption.
 */
export function createMs20JackElement(
  jack: Ms20JackSpec,
  onPointerDown: (id: Ms20JackId, ev: PointerEvent) => void,
  onClick: (id: Ms20JackId) => void,
): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'ms20-jack';
  btn.dataset.jackId = jack.id;
  btn.dataset.dir = jack.dir;
  btn.dataset.signal = jack.signal;

  const dirText = jack.dir === 'out' ? 'OUT ↗' : 'IN ◂';
  const dirDesc = jack.dir === 'out' ? 'Output' : 'Input';
  const normDesc = jack.normalledFrom ? `, normalled from ${jack.normalledFrom}` : '';
  btn.setAttribute('aria-label', `${jack.label} ${dirDesc} (${jack.signal.toUpperCase()})${normDesc}`);
  btn.title = `${jack.label} · ${dirDesc} · ${jack.signal.toUpperCase()}${normDesc}`;

  const lbl = document.createElement('span');
  lbl.className = 'ms20-jack__label';
  lbl.textContent = jack.label;

  const socket = document.createElement('span');
  socket.className = 'ms20-jack__socket';
  socket.setAttribute('aria-hidden', 'true');

  const bore = document.createElement('span');
  bore.className = 'ms20-jack__bore';
  socket.appendChild(bore);

  const dirBadge = document.createElement('span');
  dirBadge.className = 'ms20-jack__dir';
  dirBadge.setAttribute('aria-hidden', 'true');
  dirBadge.textContent = dirText;

  btn.append(lbl, socket, dirBadge);

  if (jack.normalledFrom) {
    const norm = document.createElement('span');
    norm.className = 'ms20-jack__norm';
    norm.setAttribute('aria-hidden', 'true');
    norm.textContent = `← ${jack.normalledFrom}`;
    btn.appendChild(norm);
  }

  btn.addEventListener('pointerdown', (ev: PointerEvent) => {
    onPointerDown(jack.id, ev);
  });
  btn.addEventListener('click', () => {
    onClick(jack.id);
  });

  return btn;
}
