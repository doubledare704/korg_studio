import type { ParamId, ParamSpec } from '../shared/params.ts';
import type { JackId, JackSpec } from '../shared/patch-spec.ts';
import { formatParamValue } from '../shared/scales.ts';

export interface ControlHandle {
  readonly element: HTMLElement;
  setValue(v: number): void;
  refreshReadout(): void;
}

export interface ExtraReadoutState {
  vco1Mode?: number;
  vco2Mode?: number;
  vco3Mode?: number;
}

export interface SliderOptions {
  readonly compact?: boolean;
  readonly scaleMarks?: readonly string[];
  readonly fsTop?: boolean;
}

function clampToSpec(spec: ParamSpec, value: number): number {
  if (!Number.isFinite(value)) return spec.defaultValue;
  return Math.max(spec.min, Math.min(spec.max, value));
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
  mult: 'Mult',
  adsr: 'ADSR',
  ar: 'AR / Kbd',
  kbd: 'ARP 3620',
};

export function createSliderControl(
  spec: ParamSpec,
  initial: number,
  onChange: (id: ParamId, value: number) => void,
  orientation: 'vertical' | 'horizontal' = 'vertical',
  extraReadout?: () => ExtraReadoutState,
  options?: SliderOptions,
): ControlHandle {
  const wrap = document.createElement('div');
  const classes = ['ctrl-fader'];
  if (orientation === 'horizontal') classes.push('ctrl-fader--horizontal');
  if (orientation === 'horizontal' && options?.fsTop) classes.push('ctrl-fader--fs-top');
  if (options?.compact) classes.push('ctrl-fader--compact');
  wrap.className = classes.join(' ');
  wrap.dataset.paramId = spec.id;

  const inputId = `ctrl-${spec.id}`;
  const isBipolar = spec.kind === 'bipolar' || spec.min < 0;

  const label = document.createElement('label');
  label.className = 'ctrl-label';
  label.htmlFor = inputId;
  label.textContent = spec.label;

  const slot = document.createElement('div');
  slot.className =
    orientation === 'horizontal' ? 'fader-slot fader-slot--horizontal' : 'fader-slot';
  if (isBipolar) slot.dataset.bipolar = 'true';

  const input = document.createElement('input');
  input.type = 'range';
  input.id = inputId;
  input.className = 'arp-slider';
  input.min = String(spec.min);
  input.max = String(spec.max);
  input.step = String(spec.step);
  input.dataset.orientation = orientation;
  if (isBipolar) input.dataset.bipolar = 'true';
  input.title = `${MODULE_DISPLAY_NAMES[spec.module] ?? spec.module} ${spec.label} (double-click to reset)`;

  const readout = document.createElement('output');
  readout.className = 'ctrl-readout';
  readout.htmlFor = inputId;
  readout.setAttribute('aria-live', 'off');

  let current = clampToSpec(spec, initial);

  const applyValue = (v: number): void => {
    current = clampToSpec(spec, v);
    input.value = String(current);
    syncSliderCssVars(input, current);
    const formatted = formatParamValue(spec.id, current, extraReadout?.());
    readout.textContent = formatted;
    input.setAttribute('aria-valuetext', formatted);
  };

  input.addEventListener('input', () => {
    const parsed = Number.parseFloat(input.value);
    const clamped = clampToSpec(spec, parsed);
    current = clamped;
    syncSliderCssVars(input, clamped);
    const formatted = formatParamValue(spec.id, clamped, extraReadout?.());
    readout.textContent = formatted;
    input.setAttribute('aria-valuetext', formatted);
    onChange(spec.id, clamped);
  });

  // Double-click resets smoothly to hardware default value
  input.addEventListener('dblclick', () => {
    applyValue(spec.defaultValue);
    onChange(spec.id, spec.defaultValue);
  });

  slot.appendChild(input);

  if (orientation === 'horizontal' && options?.fsTop) {
    const head = document.createElement('div');
    head.className = 'fs-hslider-head';
    head.append(label, readout);
    wrap.appendChild(head);
    if (options.scaleMarks && options.scaleMarks.length > 0) {
      const marks = document.createElement('div');
      marks.className = 'fs-scale-marks';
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
      const formatted = formatParamValue(spec.id, current, extraReadout?.());
      readout.textContent = formatted;
      input.setAttribute('aria-valuetext', formatted);
    },
  };
}

export function createToggleControl(
  spec: ParamSpec,
  initial: number,
  onChange: (id: ParamId, value: number) => void,
): ControlHandle {
  const wrap = document.createElement('div');
  wrap.className = 'ctrl-toggle';
  wrap.dataset.paramId = spec.id;

  const btnId = `ctrl-${spec.id}`;
  const label = document.createElement('label');
  label.className = 'ctrl-label';
  label.htmlFor = btnId;
  label.textContent = spec.label;

  const offText = spec.options?.[0] ?? 'OFF';
  const onText = spec.options?.[1] ?? 'ON';

  const button = document.createElement('button');
  button.type = 'button';
  button.id = btnId;
  button.className = 'arp-toggle';
  button.title = `${MODULE_DISPLAY_NAMES[spec.module] ?? spec.module} ${spec.label}: ${offText} / ${onText}`;

  const bat = document.createElement('span');
  bat.className = 'arp-toggle__bat';
  bat.setAttribute('aria-hidden', 'true');

  const text = document.createElement('span');
  text.className = 'arp-toggle__text';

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

export function createSelectControl(
  spec: ParamSpec,
  initial: number,
  onChange: (id: ParamId, value: number) => void,
): ControlHandle {
  const wrap = document.createElement('div');
  wrap.className = 'ctrl-select';
  wrap.dataset.paramId = spec.id;

  const labelId = `lbl-${spec.id}`;
  const label = document.createElement('span');
  label.id = labelId;
  label.className = 'ctrl-label';
  label.textContent = spec.label;

  const group = document.createElement('div');
  group.className = 'arp-select';
  group.setAttribute('role', 'group');
  group.setAttribute('aria-labelledby', labelId);

  const options = spec.options ?? [];
  const buttons: { value: number; el: HTMLButtonElement }[] = [];

  const min = spec.min;
  const step = spec.step || 1;
  let current = Math.round(clampToSpec(spec, initial));

  const render = (): void => {
    for (const item of buttons) {
      item.el.setAttribute('aria-pressed', String(item.value === current));
    }
  };

  options.forEach((optText, idx) => {
    const val = min + idx * step;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'arp-select__btn';
    btn.textContent = optText;
    btn.title = `${MODULE_DISPLAY_NAMES[spec.module] ?? spec.module} ${spec.label}: ${optText}`;
    btn.addEventListener('click', () => {
      current = val;
      render();
      onChange(spec.id, val);
    });
    buttons.push({ value: val, el: btn });
    group.appendChild(btn);
  });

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

export function createJackElement(
  jack: JackSpec,
  onPointerDown: (id: JackId, ev: PointerEvent) => void,
  onClick: (id: JackId) => void,
): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'patch-jack';
  btn.dataset.jackId = jack.id;
  btn.dataset.dir = jack.dir;
  btn.dataset.signal = jack.signal;

  const modName = MODULE_DISPLAY_NAMES[jack.module] ?? jack.module.toUpperCase();
  const dirLabel =
    jack.dir === 'out' ? 'output' : jack.dir === 'in' ? 'input' : 'bidirectional';
  const dirBadge =
    jack.dir === 'out' ? 'OUT ↗' : jack.dir === 'in' ? 'IN ◂' : 'BI ◆';

  const normInfo = jack.normalledFrom ? `, normalled from ${jack.normalledFrom}` : '';
  btn.setAttribute('aria-label', `${modName} ${jack.label} ${dirLabel} jack (${jack.signal})${normInfo}`);
  btn.title = `${modName} ${jack.label} · ${dirBadge} (${jack.signal.toUpperCase()})${normInfo}`;

  const lbl = document.createElement('span');
  lbl.className = 'patch-jack__label';
  lbl.textContent = jack.label;
  lbl.setAttribute('aria-hidden', 'true');

  const socket = document.createElement('span');
  socket.className = 'patch-jack__socket';
  socket.setAttribute('aria-hidden', 'true');

  const bore = document.createElement('span');
  bore.className = 'patch-jack__bore';
  socket.appendChild(bore);

  const badge = document.createElement('span');
  badge.className = 'patch-jack__dir';
  badge.textContent = dirBadge;
  badge.setAttribute('aria-hidden', 'true');

  btn.append(lbl, socket, badge);

  if (jack.normalledFrom) {
    const norm = document.createElement('span');
    norm.className = 'patch-jack__norm';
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
