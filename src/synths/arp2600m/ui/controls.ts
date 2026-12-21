import type { Arp2600mParamId, Arp2600mParamSpec } from '../shared/params.ts';
import type { Arp2600mJackId, Arp2600mJackSpec } from '../shared/patch-spec.ts';
import { formatArp2600mParamValue } from '../shared/scales.ts';

export interface M2600ControlHandle {
  readonly element: HTMLElement;
  setValue(v: number): void;
  refreshReadout(): void;
}

export interface M2600ExtraReadoutState {
  vco1Mode?: number;
  vco2Mode?: number;
  vco3Mode?: number;
}

export interface M2600SliderOptions {
  readonly compact?: boolean;
  readonly scaleMarks?: readonly string[];
  readonly topStacked?: boolean;
}

export interface M2600SelectOptions {
  readonly stacked?: boolean;
  readonly reverseOrder?: boolean;
}

function clampToSpec(spec: Arp2600mParamSpec, value: number): number {
  if (!Number.isFinite(value)) return spec.defaultValue;
  return Math.max(spec.min, Math.min(spec.max, value));
}

function clampAndStep(spec: Arp2600mParamSpec, raw: number): number {
  const clamped = clampToSpec(spec, raw);
  if (spec.step <= 0) return clamped;
  const snapped = Math.round((clamped - spec.min) / spec.step) * spec.step + spec.min;
  return Math.max(spec.min, Math.min(spec.max, Number(snapped.toFixed(6))));
}

function syncSliderCssVars(input: HTMLInputElement, value: number): void {
  input.style.setProperty('--attr-min', input.min || '0');
  input.style.setProperty('--attr-max', input.max || '1');
  input.style.setProperty('--control-value', String(value));
}

const MODULE_DISPLAY_NAMES: Record<string, string> = {
  vco1: 'VCO-1',
  vco2: 'VCO-2',
  vco3: 'VCO-3',
  vcf: 'VCF',
  vca: 'VCA',
  mixer: 'Mixer',
  preamp: 'Preamp',
  ring: 'Ring Mod',
  sh: 'S&H',
  esw: 'E-Switch',
  noise: 'Noise',
  vp: 'Voltage Proc',
  mult: 'Mult / CV',
  adsr: 'ADSR',
  ar: 'AR / Kbd',
  kbd: 'microKEY-37',
};

/**
 * Accessible Odyssey-style non-LED fader backed by a native `<input type="range">`,
 * calibrated silkscreen tick scale, `<output>` readout, and double-click reset.
 */
export function createM2600SliderControl(
  spec: Arp2600mParamSpec,
  initial: number,
  onChange: (id: Arp2600mParamId, value: number) => void,
  orientation: 'vertical' | 'horizontal' = 'vertical',
  extraReadout?: () => M2600ExtraReadoutState,
  options?: M2600SliderOptions,
): M2600ControlHandle {
  const wrap = document.createElement('div');
  const classes = ['m2600-fader'];
  if (orientation === 'horizontal') classes.push('m2600-fader--horizontal');
  if (orientation === 'horizontal' && options?.topStacked) classes.push('m2600-fader--top');
  if (options?.compact) classes.push('m2600-fader--compact');
  wrap.className = classes.join(' ');
  wrap.dataset.paramId = spec.id;

  const inputId = `m2600-ctrl-${spec.id}`;
  const isBipolar = spec.kind === 'bipolar' || spec.min < 0;

  const label = document.createElement('label');
  label.className = 'm2600-ctrl-label';
  label.htmlFor = inputId;
  label.textContent = spec.label;

  const slot = document.createElement('div');
  slot.className =
    orientation === 'horizontal' ? 'm2600-slot m2600-slot--horizontal' : 'm2600-slot';
  if (isBipolar) slot.dataset.bipolar = 'true';

  const input = document.createElement('input');
  input.type = 'range';
  input.id = inputId;
  input.className = 'm2600-slider';
  input.min = String(spec.min);
  input.max = String(spec.max);
  input.step = String(spec.step);
  input.dataset.orientation = orientation;
  if (isBipolar) input.dataset.bipolar = 'true';
  input.title = `${MODULE_DISPLAY_NAMES[spec.module] ?? spec.module} ${spec.label} (double-click to reset)`;

  const readout = document.createElement('output');
  readout.className = 'm2600-ctrl-readout';
  readout.htmlFor = inputId;
  readout.setAttribute('aria-live', 'off');

  let current = clampToSpec(spec, initial);

  const applyValue = (v: number): void => {
    current = clampToSpec(spec, v);
    input.value = String(current);
    syncSliderCssVars(input, current);
    const formatted = formatArp2600mParamValue(spec.id, current, extraReadout?.());
    readout.textContent = formatted;
    input.setAttribute('aria-valuetext', formatted);
  };

  input.addEventListener('input', () => {
    const parsed = Number.parseFloat(input.value);
    const clamped = clampToSpec(spec, parsed);
    current = clamped;
    syncSliderCssVars(input, clamped);
    const formatted = formatArp2600mParamValue(spec.id, clamped, extraReadout?.());
    readout.textContent = formatted;
    input.setAttribute('aria-valuetext', formatted);
    onChange(spec.id, clamped);
  });

  input.addEventListener('dblclick', () => {
    applyValue(spec.defaultValue);
    onChange(spec.id, spec.defaultValue);
  });

  slot.appendChild(input);

  if (orientation === 'horizontal' && options?.topStacked) {
    const head = document.createElement('div');
    head.className = 'm2600-hslider-head';
    head.append(label, readout);
    wrap.appendChild(head);
    if (options.scaleMarks && options.scaleMarks.length > 0) {
      const marks = document.createElement('div');
      marks.className = 'm2600-scale-marks';
      marks.setAttribute('aria-hidden', 'true');
      for (const text of options.scaleMarks) {
        const span = document.createElement('span');
        span.textContent = text;
        marks.appendChild(span);
      }
      wrap.appendChild(marks);
    }
    wrap.appendChild(slot);
  } else if (orientation === 'horizontal') {
    wrap.append(label, slot, readout);
  } else {
    wrap.append(readout, slot, label);
  }

  applyValue(current);

  return {
    element: wrap,
    setValue(v: number): void {
      applyValue(v);
    },
    refreshReadout(): void {
      const formatted = formatArp2600mParamValue(spec.id, current, extraReadout?.());
      readout.textContent = formatted;
      input.setAttribute('aria-valuetext', formatted);
    },
  };
}

/**
 * Tactile ARP 2600 M Preamp rotary knob: brushed silver skirt, fluted matte
 * black cap, crisp white pointer stripe, `0` / `MAX` silkscreen marks, backed
 * by a transparent native `<input type="range">` with vertical drag (`Shift`
 * for fine) and double-click reset.
 */
export function createM2600KnobControl(
  spec: Arp2600mParamSpec,
  initial: number,
  onChange: (id: Arp2600mParamId, value: number) => void,
): M2600ControlHandle {
  const root = document.createElement('div');
  root.className = 'm2600-knob';
  root.dataset.paramId = spec.id;

  const inputId = `m2600-ctrl-${spec.id}`;

  const label = document.createElement('label');
  label.className = 'm2600-ctrl-label';
  label.htmlFor = inputId;
  label.textContent = spec.label;

  const dialWrap = document.createElement('div');
  dialWrap.className = 'm2600-knob__dial-wrap';

  const dial = document.createElement('div');
  dial.className = 'm2600-knob__dial';

  const skirt = document.createElement('div');
  skirt.className = 'm2600-knob__skirt';
  skirt.setAttribute('aria-hidden', 'true');

  const ticks = document.createElement('div');
  ticks.className = 'm2600-knob__ticks';
  ticks.setAttribute('aria-hidden', 'true');

  const cap = document.createElement('div');
  cap.className = 'm2600-knob__cap';
  cap.setAttribute('aria-hidden', 'true');

  const pointer = document.createElement('span');
  pointer.className = 'm2600-knob__pointer';
  cap.appendChild(pointer);

  const input = document.createElement('input');
  input.type = 'range';
  input.id = inputId;
  input.className = 'm2600-knob__input';
  input.min = String(spec.min);
  input.max = String(spec.max);
  input.step = String(spec.step);
  input.title = `${MODULE_DISPLAY_NAMES[spec.module] ?? spec.module} ${spec.label} (drag vertically, Shift for fine, double-click to reset)`;

  const marks = document.createElement('div');
  marks.className = 'm2600-knob__marks';
  marks.setAttribute('aria-hidden', 'true');
  const markMin = document.createElement('span');
  markMin.textContent = '0';
  const markMax = document.createElement('span');
  markMax.textContent = 'MAX';
  marks.append(markMin, markMax);

  const readout = document.createElement('output');
  readout.className = 'm2600-ctrl-readout';
  readout.htmlFor = inputId;
  readout.setAttribute('aria-live', 'off');

  let currentValue = clampAndStep(spec, initial);

  const renderVisual = (): void => {
    const span = spec.max - spec.min || 1;
    const norm = Math.max(0, Math.min(1, (currentValue - spec.min) / span));
    const angleDeg = -135 + norm * 270;
    dial.style.setProperty('--m2600-knob-angle', `${angleDeg.toFixed(2)}deg`);
    dial.style.setProperty('--m2600-knob-norm', norm.toFixed(4));
    input.value = String(currentValue);
    syncSliderCssVars(input, currentValue);
    const formatted = formatArp2600mParamValue(spec.id, currentValue);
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

  input.addEventListener('input', () => {
    const parsed = Number.parseFloat(input.value);
    if (Number.isFinite(parsed)) {
      currentValue = clampAndStep(spec, parsed);
      renderVisual();
      onChange(spec.id, currentValue);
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
    if (Math.abs(dy) > 2) lastTapAt = 0;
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
  dial.append(ticks, skirt, cap, input);
  dialWrap.append(dial, marks);
  root.append(label, dialWrap, readout);

  return {
    element: root,
    setValue(v: number): void {
      currentValue = clampAndStep(spec, v);
      renderVisual();
    },
    refreshReadout(): void {
      renderVisual();
    },
  };
}

/**
 * Hardware bat-handle toggle switch with explicit state text label.
 */
export function createM2600ToggleControl(
  spec: Arp2600mParamSpec,
  initial: number,
  onChange: (id: Arp2600mParamId, value: number) => void,
  compact = false,
): M2600ControlHandle {
  const wrap = document.createElement('div');
  wrap.className = compact ? 'm2600-toggle m2600-toggle--compact' : 'm2600-toggle';
  wrap.dataset.paramId = spec.id;

  const btnId = `m2600-ctrl-${spec.id}`;
  const label = document.createElement('label');
  label.className = 'm2600-ctrl-label';
  label.htmlFor = btnId;
  label.textContent = spec.label;

  const offText = spec.options?.[0] ?? 'OFF';
  const onText = spec.options?.[1] ?? 'ON';

  const button = document.createElement('button');
  button.type = 'button';
  button.id = btnId;
  button.className = 'm2600-toggle__btn';
  button.title = `${MODULE_DISPLAY_NAMES[spec.module] ?? spec.module} ${spec.label}: ${offText} / ${onText}`;

  const bat = document.createElement('span');
  bat.className = 'm2600-toggle__bat';
  bat.setAttribute('aria-hidden', 'true');

  const text = document.createElement('span');
  text.className = 'm2600-toggle__text';

  button.append(bat, text);

  let isOn = initial >= 0.5;

  const render = (): void => {
    button.setAttribute('aria-pressed', String(isOn));
    text.textContent = isOn ? onText : offText;
  };

  button.addEventListener('click', () => {
    isOn = !isOn;
    render();
    onChange(spec.id, isOn ? 1 : 0);
  });

  render();
  wrap.append(label, button);

  return {
    element: wrap,
    setValue(v: number): void {
      isOn = clampToSpec(spec, v) >= 0.5;
      render();
    },
    refreshReadout(): void {
      render();
    },
  };
}

/**
 * Multi-position hardware slide/rocker selector (supports vertical stacked
 * `×1000 / ×100 / ×10` orientation for the 2600 M Preamp Range switch).
 */
export function createM2600SelectControl(
  spec: Arp2600mParamSpec,
  initial: number,
  onChange: (id: Arp2600mParamId, value: number) => void,
  options?: M2600SelectOptions,
): M2600ControlHandle {
  const wrap = document.createElement('div');
  wrap.className = options?.stacked ? 'm2600-select m2600-select--stacked' : 'm2600-select';
  wrap.dataset.paramId = spec.id;

  const labelId = `m2600-lbl-${spec.id}`;
  const label = document.createElement('span');
  label.id = labelId;
  label.className = 'm2600-ctrl-label';
  label.textContent = spec.label;

  const group = document.createElement('div');
  group.className = options?.stacked
    ? 'm2600-select__group m2600-select__group--stacked'
    : 'm2600-select__group';
  group.setAttribute('role', 'group');
  group.setAttribute('aria-labelledby', labelId);

  const rawOptions = spec.options ?? [];
  const entries = rawOptions.map((optText, idx) => ({
    optText,
    val: spec.min + idx * (spec.step || 1),
  }));
  if (options?.reverseOrder) entries.reverse();

  const buttons: { value: number; el: HTMLButtonElement }[] = [];
  let current = Math.round(clampToSpec(spec, initial));

  const render = (): void => {
    for (const item of buttons) {
      item.el.setAttribute('aria-pressed', String(item.value === current));
    }
  };

  for (const entry of entries) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'm2600-select__btn';
    btn.textContent = entry.optText;
    btn.title = `${MODULE_DISPLAY_NAMES[spec.module] ?? spec.module} ${spec.label}: ${entry.optText}`;
    btn.addEventListener('click', () => {
      current = entry.val;
      render();
      onChange(spec.id, entry.val);
    });
    buttons.push({ value: entry.val, el: btn });
    group.appendChild(btn);
  }

  render();
  wrap.append(label, group);

  return {
    element: wrap,
    setValue(v: number): void {
      current = Math.round(clampToSpec(spec, v));
      render();
    },
    refreshReadout(): void {
      render();
    },
  };
}

/**
 * Large vertical hardware ON / STANDBY rocker/toggle switch for the right edge.
 */
export function createM2600PowerSwitch(
  spec: Arp2600mParamSpec,
  initial: number,
  onChange: (id: Arp2600mParamId, value: number) => void,
): M2600ControlHandle {
  const wrap = document.createElement('div');
  wrap.className = 'm2600-pwr-switch';
  wrap.dataset.paramId = spec.id;

  const btnId = `m2600-ctrl-${spec.id}`;
  const topLbl = document.createElement('span');
  topLbl.className = 'm2600-pwr-switch__pos';
  topLbl.textContent = 'ON';
  topLbl.setAttribute('aria-hidden', 'true');

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = btnId;
  btn.className = 'm2600-pwr-switch__btn';
  btn.setAttribute('aria-label', 'Synthesizer power ON or STANDBY');
  btn.title = 'Toggle ARP 2600 M Power (ON / STANDBY)';

  const paddle = document.createElement('span');
  paddle.className = 'm2600-pwr-switch__paddle';
  paddle.setAttribute('aria-hidden', 'true');
  btn.appendChild(paddle);

  const botLbl = document.createElement('span');
  botLbl.className = 'm2600-pwr-switch__pos';
  botLbl.textContent = 'STANDBY';
  botLbl.setAttribute('aria-hidden', 'true');

  const stateLbl = document.createElement('span');
  stateLbl.className = 'm2600-pwr-switch__state';

  let isOn = initial >= 0.5;
  const render = (): void => {
    btn.setAttribute('aria-pressed', String(isOn));
    wrap.dataset.on = isOn ? 'true' : 'false';
    stateLbl.textContent = isOn ? 'ON' : 'STBY';
  };

  btn.addEventListener('click', () => {
    isOn = !isOn;
    render();
    onChange(spec.id, isOn ? 1 : 0);
  });

  render();
  wrap.append(topLbl, btn, botLbl, stateLbl);

  return {
    element: wrap,
    setValue(v: number): void {
      isOn = clampToSpec(spec, v) >= 0.5;
      render();
    },
    refreshReadout(): void {
      render();
    },
  };
}

/**
 * 3.5 mm brushed-chrome patch jack with non-color direction badge (`OUT ↗`,
 * `IN ◂`, `BI ◆`) and normalled silkscreen text.
 */
export function createM2600JackElement(
  jack: Arp2600mJackSpec,
  onPointerDown: (id: Arp2600mJackId, ev: PointerEvent) => void,
  onClick: (id: Arp2600mJackId) => void,
): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'm2600-jack';
  btn.dataset.jackId = jack.id;
  btn.dataset.dir = jack.dir;
  btn.dataset.signal = jack.signal;

  const modName = MODULE_DISPLAY_NAMES[jack.module] ?? jack.module.toUpperCase();
  const dirLabel =
    jack.dir === 'out' ? 'output' : jack.dir === 'in' ? 'input' : 'bidirectional';
  const dirBadge =
    jack.dir === 'out' ? 'OUT ↗' : jack.dir === 'in' ? 'IN ◂' : 'BI ◆';

  const normInfo = jack.normalledFrom ? `, normalled from ${jack.normalledFrom}` : '';
  btn.setAttribute(
    'aria-label',
    `${modName} ${jack.label} ${dirLabel} jack (${jack.signal})${normInfo}`,
  );
  btn.title = `${modName} ${jack.label} · ${dirBadge} (${jack.signal.toUpperCase()})${normInfo}`;

  const lbl = document.createElement('span');
  lbl.className = 'm2600-jack__label';
  lbl.textContent = jack.label;
  lbl.setAttribute('aria-hidden', 'true');

  const socket = document.createElement('span');
  socket.className = 'm2600-jack__socket';
  socket.setAttribute('aria-hidden', 'true');

  const bore = document.createElement('span');
  bore.className = 'm2600-jack__bore';
  socket.appendChild(bore);

  const badge = document.createElement('span');
  badge.className = 'm2600-jack__dir';
  badge.textContent = dirBadge;
  badge.setAttribute('aria-hidden', 'true');

  btn.append(lbl, socket, badge);

  if (jack.normalledFrom) {
    const norm = document.createElement('span');
    norm.className = 'm2600-jack__norm';
    norm.textContent = jack.normalledFrom;
    norm.setAttribute('aria-hidden', 'true');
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
