import type { ParamId, ParamSpec } from '../shared/params.ts';
import { formatParamValue } from '../shared/scales.ts';

export interface ControlHandle {
  readonly element: HTMLElement;
  setValue(value: number): void;
  refresh(): void;
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function clampStep(spec: ParamSpec, raw: number): number {
  const c = Math.max(spec.min, Math.min(spec.max, Number.isFinite(raw) ? raw : spec.default));
  if (spec.step <= 0) return c;
  const snapped = Math.round((c - spec.min) / spec.step) * spec.step + spec.min;
  return Math.max(spec.min, Math.min(spec.max, Number(snapped.toFixed(6))));
}

export function createKnobControl(
  spec: ParamSpec,
  initial: number,
  onChange: (id: ParamId, value: number) => void,
): ControlHandle {
  const root = el('div', 'mw-knob');
  root.dataset.param = spec.id;
  const isBipolar = spec.kind === 'bipolar' || (spec.min < 0 && spec.max > 0);
  root.dataset.bipolar = String(isBipolar);

  const inputId = `mw-ctrl-${spec.id}`;
  const label = el('label', 'mw-ctrl-label', spec.label);
  label.htmlFor = inputId;

  const dial = el('div', 'mw-knob__dial');
  const ring = el('div', 'mw-knob__ring');
  ring.setAttribute('aria-hidden', 'true');
  const arc = el('div', 'mw-knob__arc');
  arc.setAttribute('aria-hidden', 'true');
  const cap = el('div', 'mw-knob__cap');
  cap.setAttribute('aria-hidden', 'true');
  cap.append(el('span', 'mw-knob__flutes'), el('span', 'mw-knob__pointer'));

  const input = document.createElement('input');
  input.type = 'range';
  input.id = inputId;
  input.className = 'mw-knob__input';
  input.min = String(spec.min);
  input.max = String(spec.max);
  input.step = String(spec.step);

  const readout = el('output', 'mw-ctrl-readout');
  readout.htmlFor = inputId;

  let current = clampStep(spec, initial);

  const render = (): void => {
    const span = spec.max - spec.min || 1;
    const norm = Math.max(0, Math.min(1, (current - spec.min) / span));
    const angle = -135 + norm * 270;
    dial.style.setProperty('--knob-norm', norm.toFixed(4));
    dial.style.setProperty('--knob-sweep', `${(norm * 270).toFixed(2)}deg`);
    dial.style.setProperty('--knob-angle', `${angle.toFixed(2)}deg`);
    input.value = String(current);
    const txt = formatParamValue(spec.id, current);
    readout.textContent = txt;
    input.setAttribute('aria-valuetext', txt);
  };

  const commit = (val: number, emit: boolean): void => {
    const next = clampStep(spec, val);
    if (next === current && emit) return;
    current = next;
    render();
    if (emit) onChange(spec.id, next);
  };

  input.addEventListener('input', () => {
    const parsed = Number.parseFloat(input.value);
    if (Number.isFinite(parsed)) {
      current = clampStep(spec, parsed);
      render();
      onChange(spec.id, current);
    }
  });

  let dragId: number | null = null;
  let startY = 0;
  let startVal = 0;
  let lastTap = 0;

  input.addEventListener('pointerdown', (ev: PointerEvent) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    input.focus({ preventScroll: true });
    const now = ev.timeStamp;
    if (now - lastTap < 300) {
      lastTap = 0;
      commit(spec.default, true);
      return;
    }
    lastTap = now;
    dragId = ev.pointerId;
    startY = ev.clientY;
    startVal = current;
    input.setPointerCapture(ev.pointerId);
  });

  input.addEventListener('pointermove', (ev: PointerEvent) => {
    if (dragId !== ev.pointerId) return;
    const dy = startY - ev.clientY;
    if (Math.abs(dy) > 2) lastTap = 0;
    const sens = ev.shiftKey ? 560 : 145;
    commit(startVal + (dy / sens) * (spec.max - spec.min), true);
  });

  const endDrag = (ev: PointerEvent): void => {
    if (dragId !== ev.pointerId) return;
    dragId = null;
    if (input.hasPointerCapture(ev.pointerId)) input.releasePointerCapture(ev.pointerId);
  };
  input.addEventListener('pointerup', endDrag);
  input.addEventListener('pointercancel', endDrag);
  input.addEventListener('dblclick', () => commit(spec.default, true));

  render();
  dial.append(ring, arc, cap, input);
  root.append(label, dial, readout);

  return {
    element: root,
    setValue: (v) => {
      current = clampStep(spec, v);
      render();
    },
    refresh: render,
  };
}

export function createSelectControl(
  spec: ParamSpec,
  initial: number,
  onChange: (id: ParamId, value: number) => void,
): ControlHandle {
  const options = spec.options ?? [];
  // Short option lists render as crisp segmented hardware button strips; longer ones as OLED selects
  if (options.length <= 4) {
    const root = el('div', 'mw-seg');
    root.dataset.param = spec.id;
    const lblId = `mw-lbl-${spec.id}`;
    const lbl = el('span', 'mw-ctrl-label', spec.label);
    lbl.id = lblId;
    const grp = el('div', 'mw-seg__group');
    grp.setAttribute('role', 'group');
    grp.setAttribute('aria-labelledby', lblId);

    const btns: Array<{ value: number; btn: HTMLButtonElement }> = [];
    let current = Math.round(clampStep(spec, initial));
    const sync = (): void => {
      for (const b of btns) b.btn.setAttribute('aria-pressed', String(b.value === current));
    };

    options.forEach((opt, i) => {
      const val = Math.round(spec.min + i * spec.step);
      const btn = el('button', 'mw-seg__btn', opt.replace(' Voices', '').replace(' Voice', ''));
      btn.type = 'button';
      btn.addEventListener('click', () => {
        current = val;
        sync();
        onChange(spec.id, val);
      });
      btns.push({ value: val, btn });
      grp.appendChild(btn);
    });
    sync();
    root.append(lbl, grp);
    return {
      element: root,
      setValue: (v) => {
        current = Math.round(clampStep(spec, v));
        sync();
      },
      refresh: sync,
    };
  }

  const root = el('div', 'mw-dropdown');
  root.dataset.param = spec.id;
  const inputId = `mw-ctrl-${spec.id}`;
  const lbl = el('label', 'mw-ctrl-label', spec.label);
  lbl.htmlFor = inputId;
  const select = document.createElement('select');
  select.id = inputId;
  select.className = 'mw-dropdown__select';
  options.forEach((opt, i) => {
    const val = Math.round(spec.min + i * spec.step);
    const o = document.createElement('option');
    o.value = String(val);
    o.textContent = opt;
    select.appendChild(o);
  });
  let current = Math.round(clampStep(spec, initial));
  select.value = String(current);
  select.addEventListener('change', () => {
    const v = Number.parseInt(select.value, 10);
    if (Number.isFinite(v)) {
      current = Math.round(clampStep(spec, v));
      onChange(spec.id, current);
    }
  });
  root.append(lbl, select);
  return {
    element: root,
    setValue: (v) => {
      current = Math.round(clampStep(spec, v));
      select.value = String(current);
    },
    refresh: () => {
      select.value = String(current);
    },
  };
}

export function createToggleControl(
  spec: ParamSpec,
  initial: number,
  onChange: (id: ParamId, value: number) => void,
): ControlHandle {
  const root = el('div', 'mw-toggle');
  root.dataset.param = spec.id;
  const lbl = el('span', 'mw-ctrl-label', spec.label);
  const btn = el('button', 'mw-toggle__btn');
  btn.type = 'button';
  const led = el('span', 'mw-toggle__led');
  led.setAttribute('aria-hidden', 'true');
  const txt = el('span', 'mw-toggle__txt');
  btn.append(led, txt);

  let current = initial >= 0.5 ? 1 : 0;
  const sync = (): void => {
    btn.setAttribute('aria-pressed', String(current === 1));
    txt.textContent = current === 1 ? 'ON' : 'OFF';
  };
  btn.addEventListener('click', () => {
    current = current === 1 ? 0 : 1;
    sync();
    onChange(spec.id, current);
  });
  sync();
  root.append(lbl, btn);
  return {
    element: root,
    setValue: (v) => {
      current = v >= 0.5 ? 1 : 0;
      sync();
    },
    refresh: sync,
  };
}
