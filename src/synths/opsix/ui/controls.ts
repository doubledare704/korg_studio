import { expToNorm, normToExp } from '../shared/scales.ts';

export interface KnobHandle {
  readonly element: HTMLElement;
  setValue(value: number): void;
  setConfig?(opts: {
    label?: string;
    min?: number;
    max?: number;
    step?: number;
    defaultValue?: number;
    expScale?: boolean;
    format?: (v: number) => string;
  }): void;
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
  expScale?: boolean;
  format: (value: number) => string;
  onChange: (value: number) => void;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

export function snapValue(val: number, min: number, max: number, step: number): number {
  const clamped = Math.max(min, Math.min(max, Number.isFinite(val) ? val : min));
  if (step <= 0) return clamped;
  const snapped = Math.round((clamped - min) / step) * step + min;
  return Math.max(min, Math.min(max, Number(snapped.toFixed(6))));
}

export function createOpsixKnob(opts: GenericKnobOptions): KnobHandle {
  let min = opts.min;
  let max = opts.max;
  let step = opts.step;
  let defaultValue = opts.defaultValue;
  let expScale = Boolean(opts.expScale && min > 0);
  let format = opts.format;
  let current = snapValue(opts.initial, min, max, step);

  const root = document.createElement('div');
  root.className = opts.compact ? 'opsix-knob opsix-knob--compact' : 'opsix-knob';
  root.dataset.bipolar = String(Boolean(opts.bipolar || (min < 0 && max > 0)));

  const label = document.createElement('label');
  label.className = 'opsix-ctrl-label';
  label.htmlFor = opts.id;
  label.textContent = opts.label;

  const dial = document.createElement('div');
  dial.className = 'opsix-knob__dial';

  const ring = document.createElement('div');
  ring.className = 'opsix-knob__ring';
  ring.setAttribute('aria-hidden', 'true');

  const arc = document.createElement('div');
  arc.className = 'opsix-knob__arc';
  arc.setAttribute('aria-hidden', 'true');

  const cap = document.createElement('div');
  cap.className = 'opsix-knob__cap';
  cap.setAttribute('aria-hidden', 'true');

  const pointer = document.createElement('span');
  pointer.className = 'opsix-knob__pointer';
  cap.appendChild(pointer);

  const input = document.createElement('input');
  input.type = 'range';
  input.id = opts.id;
  input.className = 'opsix-knob__input';
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);

  const readout = document.createElement('output');
  readout.className = 'opsix-ctrl-readout';
  readout.htmlFor = opts.id;

  const valToNorm = (v: number): number =>
    expScale ? expToNorm(v, min, max) : (v - min) / (max - min || 1);

  const normToVal = (n: number): number =>
    expScale ? normToExp(n, min, max) : min + n * (max - min);

  const render = (): void => {
    const norm = Math.max(0, Math.min(1, valToNorm(current)));
    const deg = -135 + norm * 270;
    dial.style.setProperty('--knob-norm', norm.toFixed(4));
    dial.style.setProperty('--knob-angle', `${deg.toFixed(2)}deg`);
    input.value = String(current);
    const txt = format(current);
    readout.textContent = txt;
    input.setAttribute('aria-valuetext', txt);
  };

  const commit = (raw: number, emit: boolean): void => {
    const next = snapValue(raw, min, max, step);
    if (next === current && emit) return;
    current = next;
    render();
    if (emit) opts.onChange(next);
  };

  input.addEventListener('input', () => {
    const parsed = Number.parseFloat(input.value);
    if (Number.isFinite(parsed)) {
      current = snapValue(parsed, min, max, step);
      render();
      opts.onChange(current);
    }
  });

  let dragId: number | null = null;
  let startY = 0;
  let startNorm = 0;
  let lastTap = 0;

  input.addEventListener('pointerdown', (ev: PointerEvent) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    input.focus({ preventScroll: true });

    const now = ev.timeStamp;
    if (now - lastTap < 300) {
      lastTap = 0;
      commit(defaultValue, true);
      return;
    }
    lastTap = now;
    dragId = ev.pointerId;
    startY = ev.clientY;
    startNorm = valToNorm(current);
    input.setPointerCapture(ev.pointerId);
  });

  input.addEventListener('pointermove', (ev: PointerEvent) => {
    if (dragId !== ev.pointerId) return;
    const dy = startY - ev.clientY;
    if (Math.abs(dy) > 2) lastTap = 0;
    const sens = ev.shiftKey ? 520 : 155;
    const nextNorm = Math.max(0, Math.min(1, startNorm + dy / sens));
    commit(normToVal(nextNorm), true);
  });

  const endDrag = (ev: PointerEvent): void => {
    if (dragId !== ev.pointerId) return;
    dragId = null;
    if (input.hasPointerCapture(ev.pointerId)) input.releasePointerCapture(ev.pointerId);
  };

  input.addEventListener('pointerup', endDrag);
  input.addEventListener('pointercancel', endDrag);
  input.addEventListener('dblclick', () => commit(defaultValue, true));

  dial.append(ring, arc, cap, input);
  root.append(label, dial, readout);
  render();

  return {
    element: root,
    setValue(value: number) {
      current = snapValue(value, min, max, step);
      render();
    },
    setConfig(cfg) {
      if (cfg.label !== undefined) label.textContent = cfg.label;
      if (cfg.min !== undefined) {
        min = cfg.min;
        input.min = String(min);
      }
      if (cfg.max !== undefined) {
        max = cfg.max;
        input.max = String(max);
      }
      if (cfg.step !== undefined) {
        step = cfg.step;
        input.step = String(step);
      }
      if (cfg.defaultValue !== undefined) defaultValue = cfg.defaultValue;
      if (cfg.expScale !== undefined) expScale = Boolean(cfg.expScale && min > 0);
      if (cfg.format !== undefined) format = cfg.format;
      current = snapValue(current, min, max, step);
      render();
    },
  };
}

export function createSelectField(
  id: string,
  labelText: string,
  options: readonly string[],
  initialIndex: number,
  onChange: (index: number) => void,
): { element: HTMLElement; select: HTMLSelectElement; setValue(idx: number): void } {
  const wrap = document.createElement('div');
  wrap.className = 'opsix-select-field';
  const lbl = document.createElement('label');
  lbl.className = 'opsix-ctrl-label';
  lbl.htmlFor = id;
  lbl.textContent = labelText;
  const sel = document.createElement('select');
  sel.id = id;
  sel.className = 'opsix-select';
  options.forEach((optText, i) => {
    const o = document.createElement('option');
    o.value = String(i);
    o.textContent = optText;
    sel.appendChild(o);
  });
  sel.value = String(Math.max(0, Math.min(options.length - 1, Math.round(initialIndex))));
  sel.addEventListener('change', () => onChange(Number(sel.value)));
  wrap.append(lbl, sel);
  return {
    element: wrap,
    select: sel,
    setValue(idx: number) {
      sel.value = String(Math.max(0, Math.min(options.length - 1, Math.round(idx))));
    },
  };
}

export function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>,
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

/** Deterministic waveform preview formula matching the DSP wavetables for OLED OP EDIT view. */
export function previewWaveSample(waveIdx: number, phase: number): number {
  const p = phase * Math.PI * 2;
  switch (waveIdx) {
    case 0:
      return Math.sin(p);
    case 1:
      return Math.round(Math.sin(p) * 32) / 32;
    case 2:
      return Math.round(Math.sin(p) * 6) / 6;
    case 3:
      return 1 - 4 * Math.abs(Math.round(phase - 0.25) - (phase - 0.25));
    case 4:
    case 5:
      return 2 * (phase - Math.floor(phase + 0.5));
    case 6:
    case 7:
      return phase < 0.5 ? 0.92 : -0.92;
    case 8:
      return (Math.sin(p) + 0.5 * Math.sin(2 * p) + 0.33 * Math.sin(3 * p)) / 1.4;
    case 9:
      return (Math.sin(p) + 0.33 * Math.sin(3 * p) + 0.2 * Math.sin(5 * p)) / 1.2;
    case 10:
      return Math.sin(p) - 0.11 * Math.sin(3 * p) + 0.04 * Math.sin(5 * p);
    case 11:
      return (
        Math.sin(p) +
        0.8 * Math.sin(2 * p) +
        0.64 * Math.sin(3 * p) +
        0.5 * Math.sin(4 * p) +
        0.38 * Math.sin(5 * p)
      ) / 2.6;
    case 12:
      return (Math.sin(p) + 0.72 * Math.sin(2 * p)) / 1.48;
    case 13:
      return (Math.sin(p) + 0.68 * Math.sin(3 * p)) / 1.45;
    case 14:
      return (Math.sin(p) + 0.64 * Math.sin(4 * p)) / 1.4;
    case 15:
      return (Math.sin(p) + 0.58 * Math.sin(5 * p)) / 1.38;
    case 16:
      return (Math.sin(p) + 0.52 * Math.sin(6 * p)) / 1.34;
    case 17:
      return (Math.sin(p) + 0.48 * Math.sin(7 * p)) / 1.32;
    case 18:
      return (Math.sin(p) + 0.44 * Math.sin(8 * p)) / 1.28;
    case 19: {
      const bucket = Math.floor(phase * 10);
      return Math.sin(bucket * 12.9898 + 1.3) * 0.85;
    }
    case 20:
      return Math.sin(phase * 97.3) * Math.cos(phase * 53.7) * 0.92;
    case 21:
      return (Math.sin(phase * 47.1) * 0.6 + Math.sin(phase * 19.7) * 0.4) * 0.9;
    case 22:
      return Math.sin(phase * 141.7) * 0.85;
    default:
      return Math.sin(p);
  }
}
