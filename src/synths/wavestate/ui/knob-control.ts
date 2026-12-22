import type { ParamId, ParamSpec } from '../shared/params.ts';
import { formatParamValue } from '../shared/scales.ts';

export interface KnobHandle {
  readonly element: HTMLElement;
  setValue: (value: number) => void;
  refreshReadout: () => void;
}

export function makeEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function clampAndStep(value: number, min: number, max: number, step: number, fallback: number): number {
  const clamped = Math.max(min, Math.min(max, Number.isFinite(value) ? value : fallback));
  if (step <= 0) return clamped;
  const snapped = Math.round((clamped - min) / step) * step + min;
  return Math.max(min, Math.min(max, Number(snapped.toFixed(6))));
}

export interface GenericKnobOptions {
  id: string;
  label: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  initial: number;
  bipolar?: boolean;
  compact?: boolean;
  accent?: 'blue' | 'amber' | 'teal' | 'violet';
  format: (value: number) => string;
  onChange: (value: number) => void;
}

/**
 * Generic fluted Bakelite rotary knob backed by a transparent native
 * `<input type="range">` overlay, CSS conic-gradient LED arc, relative vertical
 * pointer drag (Shift for fine), double-click/double-tap reset, and `<output>`.
 */
export function createGenericKnob(opts: GenericKnobOptions): KnobHandle {
  const root = document.createElement('div');
  root.className = opts.compact ? 'ws-knob ws-knob--compact' : 'ws-knob';
  root.dataset.bipolar = String(Boolean(opts.bipolar));
  if (opts.accent) {
    root.dataset.accent = opts.accent;
  }

  const inputId = `ws-ctrl-${opts.id}`;

  const label = document.createElement('label');
  label.className = 'ws-ctrl-label';
  label.htmlFor = inputId;
  label.textContent = opts.label;

  const dial = document.createElement('div');
  dial.className = 'ws-knob__dial';

  const ring = document.createElement('div');
  ring.className = 'ws-knob__ring';
  ring.setAttribute('aria-hidden', 'true');

  const arc = document.createElement('div');
  arc.className = 'ws-knob__arc';
  arc.setAttribute('aria-hidden', 'true');

  const cap = document.createElement('div');
  cap.className = 'ws-knob__cap';
  cap.setAttribute('aria-hidden', 'true');

  const flutes = document.createElement('span');
  flutes.className = 'ws-knob__flutes';

  const pointer = document.createElement('span');
  pointer.className = 'ws-knob__pointer';
  cap.append(flutes, pointer);

  const input = document.createElement('input');
  input.type = 'range';
  input.id = inputId;
  input.className = 'ws-knob__input';
  input.min = String(opts.min);
  input.max = String(opts.max);
  input.step = String(opts.step);

  const readout = document.createElement('output');
  readout.className = 'ws-ctrl-readout';
  readout.htmlFor = inputId;

  let currentValue = clampAndStep(opts.initial, opts.min, opts.max, opts.step, opts.defaultValue);

  const renderVisual = (): void => {
    const span = opts.max - opts.min || 1;
    const norm = Math.max(0, Math.min(1, (currentValue - opts.min) / span));
    const angleDeg = -135 + norm * 270;
    dial.style.setProperty('--knob-norm', norm.toFixed(4));
    dial.style.setProperty('--knob-angle', `${angleDeg.toFixed(2)}deg`);
    input.value = String(currentValue);
    const formatted = opts.format(currentValue);
    readout.textContent = formatted;
    input.setAttribute('aria-valuetext', formatted);
  };

  const commit = (nextRaw: number, emit: boolean): void => {
    const next = clampAndStep(nextRaw, opts.min, opts.max, opts.step, opts.defaultValue);
    if (next === currentValue && emit) return;
    currentValue = next;
    renderVisual();
    if (emit) opts.onChange(next);
  };

  input.addEventListener('input', () => {
    const parsed = Number.parseFloat(input.value);
    if (Number.isFinite(parsed)) {
      currentValue = clampAndStep(parsed, opts.min, opts.max, opts.step, opts.defaultValue);
      renderVisual();
      opts.onChange(currentValue);
    }
  });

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
      commit(opts.defaultValue, true);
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
    const sensitivity = ev.shiftKey ? 560 : 145;
    const span = opts.max - opts.min;
    const next = dragStartVal + (dy / sensitivity) * span;
    if (Math.abs(dy) > 2) lastTapAt = 0;
    commit(next, true);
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
    commit(opts.defaultValue, true);
  });

  renderVisual();
  dial.append(ring, arc, cap, input);
  root.append(label, dial, readout);

  return {
    element: root,
    setValue: (value: number) => {
      currentValue = clampAndStep(value, opts.min, opts.max, opts.step, opts.defaultValue);
      renderVisual();
    },
    refreshReadout: () => {
      renderVisual();
    },
  };
}

export function createParamKnob(
  spec: ParamSpec,
  initial: number,
  onChange: (id: ParamId, value: number) => void,
  options?: { accent?: 'blue' | 'amber' | 'teal' | 'violet'; compact?: boolean; label?: string },
): KnobHandle {
  const handle = createGenericKnob({
    id: spec.id,
    label: options?.label ?? spec.shortLabel,
    min: spec.min,
    max: spec.max,
    step: spec.step,
    defaultValue: spec.default,
    initial,
    bipolar: spec.bipolar ?? (spec.min < 0 && spec.max > 0),
    compact: options?.compact,
    accent: options?.accent,
    format: (v) => formatParamValue(spec.id, v),
    onChange: (v) => onChange(spec.id, v),
  });
  handle.element.dataset.param = spec.id;
  return handle;
}

export interface SelectControlHandle {
  readonly element: HTMLElement;
  setValue: (value: number) => void;
}

export function createSelectControl(
  id: string,
  labelText: string,
  options: readonly string[],
  initial: number,
  onChange: (value: number) => void,
  compact = false,
): SelectControlHandle {
  const root = document.createElement('div');
  root.className = compact ? 'ws-select ws-select--compact' : 'ws-select';
  const selectId = `ws-sel-${id}`;

  const label = document.createElement('label');
  label.className = 'ws-ctrl-label';
  label.htmlFor = selectId;
  label.textContent = labelText;

  const select = document.createElement('select');
  select.id = selectId;
  select.className = 'ws-select__input';
  options.forEach((opt, idx) => {
    const o = document.createElement('option');
    o.value = String(idx);
    o.textContent = opt;
    select.appendChild(o);
  });

  const clampIdx = (v: number): number => Math.max(0, Math.min(options.length - 1, Math.round(v)));
  select.value = String(clampIdx(initial));

  select.addEventListener('change', () => {
    const v = clampIdx(Number.parseInt(select.value, 10));
    onChange(v);
  });

  root.append(label, select);
  return {
    element: root,
    setValue: (v: number) => {
      select.value = String(clampIdx(v));
    },
  };
}
