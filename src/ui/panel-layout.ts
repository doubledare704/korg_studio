import type { TelemetryFrame } from '../shared/messages.ts';
import {
  PARAM_BY_ID,
  createDefaultParams,
  type ParamId,
  type ParamState,
} from '../shared/params.ts';
import { JACK_BY_ID, type JackId } from '../shared/patch-spec.ts';
import {
  createJackElement,
  createSelectControl,
  createSliderControl,
  createToggleControl,
  type ControlHandle,
  type ExtraReadoutState,
  type SliderOptions,
} from './slider-control.ts';

export interface PanelCallbacks {
  onParamChange: (id: ParamId, value: number) => void;
  onManualGate: (down: boolean) => void;
  onJackPointerDown: (id: JackId, ev: PointerEvent) => void;
  onJackClick: (id: JackId) => void;
}

export interface SynthPanelHandle {
  readonly root: HTMLElement;
  readonly patchLayerHost: HTMLElement;
  readonly controls: Map<ParamId, ControlHandle>;
  readonly jacks: Map<JackId, HTMLButtonElement>;
  readonly midiPages: Map<string, HTMLElement>;
  updateTelemetry(t: TelemetryFrame): void;
  setParamUI(id: ParamId, value: number): void;
  setAllParamsUI(state: ParamState): void;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs?: Record<string, string>,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      node.setAttribute(k, v);
    }
  }
  return node;
}

function makeWaveIcon(kind: 'saw' | 'sq' | 'tri' | 'sine' | 'pulse'): SVGSVGElement {
  const svg = svgEl('svg', {
    class: 'fs-wave-icon',
    viewBox: '0 0 24 12',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.6',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  });
  let d = '';
  switch (kind) {
    case 'saw':
      d = 'M1 10 L12 2 L12 10 L23 2';
      break;
    case 'sq':
      d = 'M1 10 L1 2 L12 2 L12 10 L23 10 L23 2';
      break;
    case 'tri':
      d = 'M1 10 L6.5 2 L12 10 L17.5 2 L23 10';
      break;
    case 'sine':
      d = 'M1 6 C4 0, 8 0, 12 6 C16 12, 20 12, 23 6';
      break;
    case 'pulse':
      d = 'M1 10 L1 2 L6 2 L6 10 L16 10 L16 2 L21 2 L21 10 L23 10';
      break;
  }
  svg.appendChild(svgEl('path', { d }));
  return svg;
}

function makeAdsrIcon(): SVGSVGElement {
  const svg = svgEl('svg', {
    class: 'fs-env-icon',
    viewBox: '0 0 48 16',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.5',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  });
  svg.appendChild(svgEl('path', { d: 'M1 14 L11 2 L20 8 L33 8 L47 14' }));
  return svg;
}

function makeArIcon(): SVGSVGElement {
  const svg = svgEl('svg', {
    class: 'fs-env-icon',
    viewBox: '0 0 36 16',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.5',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  });
  svg.appendChild(svgEl('path', { d: 'M1 14 L10 2 L24 2 L35 14' }));
  return svg;
}

function makeInverterIcon(): SVGSVGElement {
  const svg = svgEl('svg', {
    class: 'fs-inv-icon',
    viewBox: '0 0 22 18',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.5',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  });
  svg.appendChild(svgEl('polygon', { points: '2,2 16,9 2,16' }));
  svg.appendChild(svgEl('circle', { cx: '19', cy: '9', r: '2' }));
  return svg;
}

function makeArpLogo(): SVGSVGElement {
  const svg = svgEl('svg', {
    class: 'fs-arp-logo',
    viewBox: '0 0 120 40',
    fill: 'currentColor',
    'aria-hidden': 'true',
  });
  const text = svgEl('text', {
    x: '60',
    y: '31',
    'text-anchor': 'middle',
    'font-family': 'Arial Black, Helvetica Neue, sans-serif',
    'font-weight': '900',
    'font-size': '34',
    'letter-spacing': '4',
  });
  text.textContent = 'ARP';
  svg.appendChild(text);
  return svg;
}

function makeFsBox(label: string, opts?: { sm?: boolean; icon?: SVGSVGElement }): HTMLElement {
  const box = el('div', opts?.sm ? 'fs-box fs-box--sm' : 'fs-box');
  box.appendChild(el('span', 'fs-box__text', label));
  if (opts?.icon) box.appendChild(opts.icon);
  return box;
}

function makeJackWithIcon(jackBtn: HTMLButtonElement, icon: SVGSVGElement): HTMLElement {
  const wrap = el('div', 'fs-out-jack-item');
  wrap.append(icon, jackBtn);
  return wrap;
}

function makeLed(labelText: string, meter = false): {
  wrap: HTMLElement;
  setOn: (on: boolean) => void;
  setLevel: (v: number) => void;
} {
  const wrap = el('span', meter ? 'arp-led arp-led--meter' : 'arp-led');
  wrap.dataset.on = 'false';

  const lamp = el('span', 'arp-led__lamp');
  lamp.setAttribute('aria-hidden', 'true');

  const label = el('span', undefined, labelText);
  wrap.append(lamp, label);

  return {
    wrap,
    setOn(on: boolean): void {
      wrap.dataset.on = on ? 'true' : 'false';
    },
    setLevel(v: number): void {
      const clamped = Math.max(0, Math.min(1, v));
      wrap.style.setProperty('--led-level', clamped.toFixed(3));
      wrap.dataset.on = clamped > 0.08 ? 'true' : 'false';
    },
  };
}

const VCO_FREQ_MARKS = ['10/.03', '100/0.3', '1KHz/3.', '10KHz/30.'] as const;
const PW_MARKS = ['10%', '50%', '90%'] as const;

export function buildSynthPanel(callbacks: PanelCallbacks): SynthPanelHandle {
  const defaults = createDefaultParams();
  const modeState: ExtraReadoutState = {
    vco1Mode: defaults.vco1Mode,
    vco2Mode: defaults.vco2Mode,
    vco3Mode: defaults.vco3Mode,
  };

  const controls = new Map<ParamId, ControlHandle>();
  const jacks = new Map<JackId, HTMLButtonElement>();

  const handleParamChange = (id: ParamId, value: number): void => {
    if (id === 'vco1Mode') {
      modeState.vco1Mode = value;
      controls.get('vco1Freq')?.refreshReadout();
    } else if (id === 'vco2Mode') {
      modeState.vco2Mode = value;
      controls.get('vco2Freq')?.refreshReadout();
    } else if (id === 'vco3Mode') {
      modeState.vco3Mode = value;
      controls.get('vco3Freq')?.refreshReadout();
    }
    callbacks.onParamChange(id, value);
  };

  const slider = (
    id: ParamId,
    orientation: 'vertical' | 'horizontal' = 'vertical',
    options?: SliderOptions,
  ): HTMLElement => {
    const spec = PARAM_BY_ID[id];
    const handle = createSliderControl(
      spec,
      defaults[id],
      handleParamChange,
      orientation,
      () => modeState,
      options,
    );
    controls.set(id, handle);
    return handle.element;
  };

  const toggle = (id: ParamId, compact = false): HTMLElement => {
    const spec = PARAM_BY_ID[id];
    const handle = createToggleControl(spec, defaults[id], handleParamChange);
    if (compact) handle.element.classList.add('ctrl-toggle--compact');
    controls.set(id, handle);
    return handle.element;
  };

  const select = (id: ParamId): HTMLElement => {
    const spec = PARAM_BY_ID[id];
    const handle = createSelectControl(spec, defaults[id], handleParamChange);
    controls.set(id, handle);
    return handle.element;
  };

  const jack = (id: JackId): HTMLButtonElement => {
    const btn = createJackElement(
      JACK_BY_ID[id],
      callbacks.onJackPointerDown,
      callbacks.onJackClick,
    );
    jacks.set(id, btn);
    return btn;
  };

  // --- Root Stage ---
  const root = el('div', 'synth-panel-stage fs-panel');
  root.id = 'synth-panel';
  root.tabIndex = -1;
  root.setAttribute('aria-label', 'ARP 2600 Semi-Modular Synthesizer Panel');

  // Decorative edge mounting screws
  for (const pos of ['top', 'mid', 'bot'] as const) {
    const screwL = el('span', 'fs-screw fs-screw--l');
    screwL.dataset.pos = pos;
    screwL.setAttribute('aria-hidden', 'true');
    const screwR = el('span', 'fs-screw fs-screw--r');
    screwR.dataset.pos = pos;
    screwR.setAttribute('aria-hidden', 'true');
    root.append(screwL, screwR);
  }

  // ============================================================================
  // UPPER BAND (7 columns)
  // ============================================================================
  const fsUpper = el('div', 'fs-upper');

  // 1. Preamp / Env Fol / Ring Mod
  const colPreRing = el('section', 'fs-col fs-col--pre-ring');
  colPreRing.setAttribute('aria-label', 'Preamplifier, Envelope Follower, and Ring Modulator');

  const envLed = makeLed('ENV', true);
  const preampTop = el('div', 'fs-preamp-top');
  const preampRow = el('div', 'fs-preamp-row');
  preampRow.append(jack('pre_in'), slider('preampGain', 'horizontal', { fsTop: true }));
  const preampControls = el('div', 'fs-preamp-controls');
  preampControls.append(
    select('preampRange'),
    envLed.wrap,
    select('preampTestSource'),
  );
  preampTop.append(preampRow, preampControls);

  const preMidHead = el('div', 'fs-mid-head');
  preMidHead.append(makeFsBox('PREAMPLIFIER'), jack('pre_out'));

  const envRing = el('div', 'fs-env-ring');

  const envFolSub = el('div', 'fs-envfol-sub');
  const flowVline = el('span', 'fs-flow-vline');
  flowVline.setAttribute('aria-hidden', 'true');
  envFolSub.append(makeFsBox('ENVELOPE FOLLOWER'), flowVline, jack('envfol_out'));

  const ringSub = el('div', 'fs-ring-sub');
  const ringMidHead = el('div', 'fs-mid-head');
  ringMidHead.append(makeFsBox('RING MODULATOR'), jack('ring_out'));
  const ringFaders = el('div', 'fs-faders-row');
  ringFaders.append(slider('ringIn1'), slider('ringIn2'));
  const ringModeRow = el('div', 'fs-ring-mode-row');
  ringModeRow.append(toggle('ringMode', true));
  const ringJacksBottom = el('div', 'fs-jacks-bottom');
  ringJacksBottom.append(jack('ring_in1'), jack('ring_in2'));
  ringSub.append(ringMidHead, ringFaders, ringModeRow, ringJacksBottom);

  envRing.append(envFolSub, ringSub);
  colPreRing.append(preampTop, preMidHead, envRing);

  // 2. VCO-1
  const colVco1 = el('section', 'fs-col fs-col--vco1');
  colVco1.setAttribute('aria-label', 'Voltage Controlled Oscillator VCO-1');

  const vco1HSliders = el('div', 'fs-hsliders');
  vco1HSliders.append(
    slider('vco1Freq', 'horizontal', { fsTop: true, scaleMarks: VCO_FREQ_MARKS }),
    slider('vco1Fine', 'horizontal', { fsTop: true }),
  );
  const vco1MidHead = el('div', 'fs-mid-head');
  const vco1OutJacks = el('div', 'fs-out-jacks');
  vco1OutJacks.append(
    makeJackWithIcon(jack('vco1_saw'), makeWaveIcon('saw')),
    makeJackWithIcon(jack('vco1_sq'), makeWaveIcon('sq')),
  );
  vco1MidHead.append(makeFsBox('VOLTAGE CONTROLLED OSCILLATOR VCO-1'), vco1OutJacks);

  const vco1Bracket = el('div', 'fs-group-bracket', 'FM CONTROL');
  const vco1Faders = el('div', 'fs-faders-row');
  const vco1SwitchCol = el('div', 'fs-switch-col');
  vco1SwitchCol.append(toggle('vco1Mode', true), toggle('vco1Kbd', true));
  vco1Faders.append(
    vco1SwitchCol,
    slider('vco1FmSh'),
    slider('vco1FmAdsr'),
    slider('vco1FmVco2'),
  );
  const vco1JacksBottom = el('div', 'fs-jacks-bottom');
  vco1JacksBottom.append(
    jack('vco1_cv'),
    jack('vco1_fm_sh'),
    jack('vco1_fm_adsr'),
    jack('vco1_fm_vco2'),
  );
  colVco1.append(vco1HSliders, vco1MidHead, vco1Bracket, vco1Faders, vco1JacksBottom);

  // 3. VCO-2
  const colVco2 = el('section', 'fs-col fs-col--vco2');
  colVco2.setAttribute('aria-label', 'Voltage Controlled Oscillator VCO-2');

  const vco2HSliders = el('div', 'fs-hsliders');
  vco2HSliders.append(
    slider('vco2Freq', 'horizontal', { fsTop: true, scaleMarks: VCO_FREQ_MARKS }),
    slider('vco2Fine', 'horizontal', { fsTop: true }),
    slider('vco2Pw', 'horizontal', { fsTop: true, scaleMarks: PW_MARKS }),
  );
  const vco2MidHead = el('div', 'fs-mid-head');
  const vco2OutJacks = el('div', 'fs-out-jacks fs-out-jacks--grid');
  vco2OutJacks.append(
    makeJackWithIcon(jack('vco2_tri'), makeWaveIcon('tri')),
    makeJackWithIcon(jack('vco2_saw'), makeWaveIcon('saw')),
    makeJackWithIcon(jack('vco2_sine'), makeWaveIcon('sine')),
    makeJackWithIcon(jack('vco2_pulse'), makeWaveIcon('pulse')),
  );
  vco2MidHead.append(makeFsBox('VOLTAGE CONTROLLED OSCILLATOR VCO-2'), vco2OutJacks);

  const vco2Bracket = el('div', 'fs-group-bracket', 'FM CONTROL · PWM');
  const vco2Faders = el('div', 'fs-faders-row');
  const vco2SwitchCol = el('div', 'fs-switch-col');
  vco2SwitchCol.append(toggle('vco2Mode', true), toggle('vco2Kbd', true), toggle('vco2Sync', true));
  vco2Faders.append(
    vco2SwitchCol,
    slider('vco2FmSh'),
    slider('vco2FmAdsr'),
    slider('vco2FmVco1'),
    slider('vco2Pwm'),
  );
  const vco2JacksBottom = el('div', 'fs-jacks-bottom');
  vco2JacksBottom.append(
    jack('vco2_cv'),
    jack('vco2_fm_sh'),
    jack('vco2_fm_adsr'),
    jack('vco2_fm_vco1'),
    jack('vco2_pwm'),
  );
  colVco2.append(vco2HSliders, vco2MidHead, vco2Bracket, vco2Faders, vco2JacksBottom);

  // 4. VCO-3
  const colVco3 = el('section', 'fs-col fs-col--vco3');
  colVco3.setAttribute('aria-label', 'Voltage Controlled Oscillator VCO-3');

  const vco3HSliders = el('div', 'fs-hsliders');
  vco3HSliders.append(
    slider('vco3Freq', 'horizontal', { fsTop: true, scaleMarks: VCO_FREQ_MARKS }),
    slider('vco3Fine', 'horizontal', { fsTop: true }),
    slider('vco3Pw', 'horizontal', { fsTop: true, scaleMarks: PW_MARKS }),
  );
  const vco3MidHead = el('div', 'fs-mid-head');
  const vco3OutJacks = el('div', 'fs-out-jacks');
  vco3OutJacks.append(
    makeJackWithIcon(jack('vco3_saw'), makeWaveIcon('saw')),
    makeJackWithIcon(jack('vco3_pulse'), makeWaveIcon('pulse')),
  );
  vco3MidHead.append(makeFsBox('VOLTAGE CONTROLLED OSCILLATOR VCO-3'), vco3OutJacks);

  const vco3Bracket = el('div', 'fs-group-bracket', 'FM CONTROL · PWM');
  const vco3Faders = el('div', 'fs-faders-row');
  const vco3SwitchCol = el('div', 'fs-switch-col');
  vco3SwitchCol.append(toggle('vco3Mode', true), toggle('vco3Kbd', true));
  vco3Faders.append(
    vco3SwitchCol,
    slider('vco3FmSh'),
    slider('vco3FmAdsr'),
    slider('vco3FmVco2'),
    slider('vco3Pwm'),
  );
  const vco3JacksBottom = el('div', 'fs-jacks-bottom');
  vco3JacksBottom.append(
    jack('vco3_cv'),
    jack('vco3_fm_sh'),
    jack('vco3_fm_adsr'),
    jack('vco3_fm_vco2'),
    jack('vco3_pwm'),
  );
  colVco3.append(vco3HSliders, vco3MidHead, vco3Bracket, vco3Faders, vco3JacksBottom);

  // 5. VCF
  const colVcf = el('section', 'fs-col fs-col--vcf');
  colVcf.setAttribute('aria-label', 'Voltage Controlled Filter/Resonator VCF');

  const vcfTop = el('div', 'fs-vcf-top');
  const vcfHSliders = el('div', 'fs-hsliders');
  vcfHSliders.append(
    slider('vcfFreq', 'horizontal', { fsTop: true, scaleMarks: ['10', '100', '1KHz', '10KHz'] }),
    slider('vcfFine', 'horizontal', { fsTop: true }),
    slider('vcfRes', 'horizontal', { fsTop: true, scaleMarks: ['MIN', 'MAX'] }),
  );
  vcfTop.append(vcfHSliders, toggle('vcfType'));

  const vcfMidHead = el('div', 'fs-mid-head');
  vcfMidHead.append(makeFsBox('VOLTAGE CONTROLLED FILTER/RESONATOR VCF'), jack('vcf_out'));

  const vcfBrackets = el('div', 'fs-vcf-brackets');
  vcfBrackets.append(
    el('span', 'fs-group-bracket fs-vcf-brackets__audio', 'AUDIO'),
    el('span', 'fs-group-bracket fs-vcf-brackets__ctrl', 'CONTROL'),
  );

  const vcfFaders = el('div', 'fs-faders-row');
  const vcfAudioGroup = el('div', 'fs-faders-group fs-faders-group--audio');
  vcfAudioGroup.append(
    slider('vcfInRing'),
    slider('vcfInVco1'),
    slider('vcfInVco2'),
    slider('vcfInVco3'),
    slider('vcfInNoise'),
  );
  const vcfDivider = el('span', 'fs-vdivider');
  vcfDivider.setAttribute('aria-hidden', 'true');
  const vcfCtrlGroup = el('div', 'fs-faders-group fs-faders-group--ctrl');
  vcfCtrlGroup.append(
    slider('vcfCvKbd'),
    slider('vcfCvAdsr'),
    slider('vcfCvVco2'),
  );
  vcfFaders.append(vcfAudioGroup, vcfDivider, vcfCtrlGroup);
  const vcfJacksBottom = el('div', 'fs-jacks-bottom');
  vcfJacksBottom.append(
    jack('vcf_in_ring'),
    jack('vcf_in_vco1'),
    jack('vcf_in_vco2'),
    jack('vcf_in_vco3'),
    jack('vcf_in_noise'),
    jack('vcf_cv_kbd'),
    jack('vcf_cv_adsr'),
    jack('vcf_cv_vco2'),
  );
  colVcf.append(vcfTop, vcfMidHead, vcfBrackets, vcfFaders, vcfJacksBottom);

  // 6. ADSR + AR + KBD Gate/Trig
  const colEnv = el('section', 'fs-col fs-col--env');
  colEnv.setAttribute('aria-label', 'Envelope Generators ADSR and AR');

  const adsrFaders = el('div', 'fs-faders-row');
  adsrFaders.append(slider('adsrA'), slider('adsrD'), slider('adsrS'), slider('adsrR'));
  const adsrMidHead = el('div', 'fs-mid-head');
  adsrMidHead.append(makeFsBox('ATTACK DECAY SUSTAIN RELEASE', { icon: makeAdsrIcon() }), jack('adsr_out'));

  const gateLed = makeLed('GATE');
  const manualBtn = el('button', 'manual-gate-btn', 'MANUAL START');
  manualBtn.type = 'button';
  manualBtn.setAttribute('aria-label', 'Manual gate start push button');

  let manualHeld = false;
  const setManual = (down: boolean): void => {
    if (manualHeld === down) return;
    manualHeld = down;
    manualBtn.dataset.active = down ? 'true' : 'false';
    callbacks.onManualGate(down);
  };

  manualBtn.addEventListener('pointerdown', (ev: PointerEvent) => {
    if (ev.button !== 0) return;
    setManual(true);
  });
  manualBtn.addEventListener('pointerup', () => setManual(false));
  manualBtn.addEventListener('pointercancel', () => setManual(false));
  manualBtn.addEventListener('pointerleave', () => {
    if (manualHeld) setManual(false);
  });
  manualBtn.addEventListener('keydown', (ev: KeyboardEvent) => {
    if ((ev.key === ' ' || ev.key === 'Enter') && !ev.repeat) {
      ev.preventDefault();
      setManual(true);
    }
  });
  manualBtn.addEventListener('keyup', (ev: KeyboardEvent) => {
    if (ev.key === ' ' || ev.key === 'Enter') {
      ev.preventDefault();
      setManual(false);
    }
  });
  manualBtn.addEventListener('blur', () => setManual(false));

  const arRow = el('div', 'fs-ar-row');
  const arCenter = el('div', 'fs-ar-center');
  arCenter.append(
    manualBtn,
    gateLed.wrap,
    jack('ar_out'),
    makeFsBox('ATTACK RELEASE', { sm: true, icon: makeArIcon() }),
  );
  arRow.append(slider('arA'), arCenter, slider('arR'));

  const envBottom = el('div', 'fs-env-bottom');
  const envJacksBottom = el('div', 'fs-jacks-bottom');
  envJacksBottom.append(
    jack('ar_gate_in'),
    jack('adsr_gate_in'),
    jack('adsr_trig_in'),
    jack('kbd_gate_out'),
    jack('kbd_trig_out'),
  );
  envBottom.append(toggle('arTrigSrc', true), envJacksBottom);

  colEnv.append(adsrFaders, adsrMidHead, arRow, envBottom);

  // 7. VCA + Mixer + Reverb + Output
  const colVcaMix = el('section', 'fs-col fs-col--vca-mix');
  colVcaMix.setAttribute('aria-label', 'VCA, Mixer, Reverberator, and Output');

  const vcaMixGrid = el('div', 'fs-vca-mix-grid');

  // VCA sub-column
  const vcaSub = el('div', 'fs-vca-sub');
  const vcaHSliders = el('div', 'fs-hsliders');
  vcaHSliders.append(slider('vcaInitGain', 'horizontal', { fsTop: true }));
  const vcaMidHead = el('div', 'fs-mid-head');
  vcaMidHead.append(makeFsBox('VOLTAGE CONTROLLED AMPLIFIER'), jack('vca_out'));
  const vcaFaders = el('div', 'fs-faders-row');
  vcaFaders.append(slider('vcaIn1'), slider('vcaIn2'), slider('vcaCvAr'), slider('vcaCvAdsr'));
  const vcaJacksBottom = el('div', 'fs-jacks-bottom');
  vcaJacksBottom.append(
    jack('vca_in1'),
    jack('vca_in2'),
    jack('vca_cv_ar'),
    jack('vca_cv_adsr'),
  );
  vcaSub.append(vcaHSliders, vcaMidHead, vcaFaders, vcaJacksBottom);

  // Mixer / Reverb / Output sub-column
  const mixSub = el('div', 'fs-mix-sub');
  const outPan = el('div', 'fs-out-pan');
  const outRow = el('div', 'fs-out-jack-pair');
  outRow.append(jack('left_out'), jack('right_out'));
  const inRow = el('div', 'fs-out-jack-pair');
  inRow.append(jack('left_in'), jack('right_in'));

  const peakMeters = el('div', 'panel-peak-meters');
  peakMeters.setAttribute('aria-label', 'Output peak meters');
  const meterLWrap = el('div', 'panel-meter');
  meterLWrap.appendChild(el('span', undefined, 'L'));
  const meterLTrack = el('div', 'panel-meter__track');
  const meterLFill = el('div', 'panel-meter__fill');
  meterLTrack.appendChild(meterLFill);
  meterLWrap.appendChild(meterLTrack);

  const meterRWrap = el('div', 'panel-meter');
  meterRWrap.appendChild(el('span', undefined, 'R'));
  const meterRTrack = el('div', 'panel-meter__track');
  const meterRFill = el('div', 'panel-meter__fill panel-meter__fill--r');
  meterRTrack.appendChild(meterRFill);
  meterRWrap.appendChild(meterRTrack);
  peakMeters.append(meterLWrap, meterRWrap);

  outPan.append(
    outRow,
    slider('mixPan', 'horizontal', { fsTop: true, scaleMarks: ['L', 'C', 'R'] }),
    inRow,
    peakMeters,
  );

  const mixRev = el('div', 'fs-mix-rev');
  const mixPart = el('div', 'fs-mix-part');
  const mixPartFaders = el('div', 'fs-faders-row');
  mixPartFaders.append(slider('mixIn1'), slider('mixIn2'));
  mixPart.append(makeFsBox('MIXER', { sm: true }), mixPartFaders);

  const revPart = el('div', 'fs-rev-part');
  const revPartFaders = el('div', 'fs-faders-row');
  revPartFaders.append(slider('reverbL'), slider('reverbR'));
  const revHead = el('div', 'fs-mid-head');
  revHead.append(makeFsBox('REVERBERATOR', { sm: true }), jack('rev_out'));
  revPart.append(revPartFaders, revHead);
  mixRev.append(mixPart, revPart);

  const mixJacksBottom = el('div', 'fs-jacks-bottom');
  const pilotLamp = el('span', 'fs-pilot-lamp');
  pilotLamp.setAttribute('aria-hidden', 'true');
  mixJacksBottom.append(jack('mix_in1'), jack('mix_in2'), jack('rev_in'), pilotLamp);

  mixSub.append(outPan, mixRev, mixJacksBottom);
  vcaMixGrid.append(vcaSub, mixSub);
  colVcaMix.append(vcaMixGrid);

  fsUpper.append(colPreRing, colVco1, colVco2, colVco3, colVcf, colEnv, colVcaMix);

  // ============================================================================
  // LOWER BAND (5 sections)
  // ============================================================================
  const fsLower = el('div', 'fs-lower');

  // 1. Left speaker + Multiple rail + Master Volume
  const lowLeftSpk = el('section', 'fs-low fs-low--left-spk');
  lowLeftSpk.setAttribute('aria-label', 'Multiple Bus and Left Speaker');

  const multRail = el('div', 'fs-mult-rail');
  multRail.append(
    jack('kbd_cv_out'),
    el('span', 'fs-mult-label', 'MULTIPLE'),
    jack('mult_1'),
    jack('mult_2'),
    jack('mult_3'),
    jack('mult_4'),
  );
  const leftGrille = el('div', 'fs-speaker-grille');
  leftGrille.setAttribute('aria-hidden', 'true');
  lowLeftSpk.append(multRail, leftGrille, slider('masterVol', 'vertical'));

  // 2. Noise Generator
  const lowNoise = el('section', 'fs-low fs-low--noise');
  lowNoise.setAttribute('aria-label', 'Noise Generator');

  const noiseBody = el('div', 'fs-noise-body');
  const noiseFaders = el('div', 'fs-faders-row');
  noiseFaders.append(slider('noiseColor'), slider('noiseLevel'));
  noiseBody.append(noiseFaders, jack('noise_out'));
  lowNoise.append(makeFsBox('NOISE GENERATOR'), noiseBody);

  // 3. Voltage Processors
  const lowVp = el('section', 'fs-low fs-low--vp');
  lowVp.setAttribute('aria-label', 'Voltage Processors');

  const vpRows = el('div', 'fs-vp-rows');

  const vpRow1 = el('div', 'fs-vp-row');
  vpRow1.append(
    jack('vp1_in1'),
    jack('vp1_in2'),
    slider('vp1In2', 'horizontal', { fsTop: true }),
    makeInverterIcon(),
    jack('vp1_out'),
  );

  const vpRow2 = el('div', 'fs-vp-row');
  vpRow2.append(jack('vp1_in3'), slider('vp1In3', 'horizontal', { fsTop: true }));

  const vpRow3 = el('div', 'fs-vp-row');
  vpRow3.append(
    jack('vp2_in1'),
    jack('vp2_in2'),
    slider('vp2In1', 'horizontal', { fsTop: true }),
    makeInverterIcon(),
    jack('vp2_out'),
  );

  const vpRow4 = el('div', 'fs-vp-row');
  vpRow4.append(
    jack('lag_in'),
    slider('lagTime', 'horizontal', { fsTop: true, scaleMarks: ['MIN', 'INCREASE LAG TIME →', 'MAX'] }),
    makeFsBox('LAG', { sm: true }),
    jack('lag_out'),
  );

  vpRows.append(vpRow1, vpRow2, vpRow3, vpRow4);
  lowVp.append(makeFsBox('VOLTAGE PROCESSORS'), vpRows);

  // 4. Sample & Hold + Internal Clock + Electronic Switch
  const lowSh = el('section', 'fs-low fs-low--sh');
  lowSh.setAttribute('aria-label', 'Sample & Hold, Internal Clock, and Electronic Switch');

  const shGrid = el('div', 'fs-sh-grid');

  const shJacks = el('div', 'fs-sh-jacks');
  shJacks.append(jack('sh_in'), jack('clk_out'), jack('sh_out'), jack('sh_clk_in'));

  const clkLed = makeLed('CLK');
  const shCore = el('div', 'fs-sh-core');
  const shFaders = el('div', 'fs-faders-row');
  shFaders.append(slider('shLevel'), slider('shClockRate'));
  shCore.append(clkLed.wrap, shFaders, makeFsBox('INTERNAL CLOCK', { sm: true }));

  const eswCore = el('div', 'fs-esw-core');
  const eswStatus = el('div', 'esw-status');
  eswStatus.setAttribute('aria-label', 'Electronic switch routing state');
  const eswPillA = el('span', 'esw-pill', 'C↔A');
  eswPillA.dataset.active = 'true';
  const eswPillB = el('span', 'esw-pill', 'C↔B');
  eswPillB.dataset.active = 'false';
  eswStatus.append(eswPillA, eswPillB);
  const eswJacks = el('div', 'fs-esw-jacks');
  eswJacks.append(jack('esw_a'), jack('esw_b'), jack('esw_c'), jack('esw_clk_in'));
  eswCore.append(makeFsBox('ELECTRONIC SWITCH', { sm: true }), eswStatus, eswJacks);

  shGrid.append(shJacks, shCore, eswCore);
  lowSh.append(makeFsBox('SAMPLE & HOLD'), shGrid);

  // 5. Right speaker + Brand plate
  const lowRightSpk = el('section', 'fs-low fs-low--right-spk');
  lowRightSpk.setAttribute('aria-label', 'ARP 2600 Brand Plate and Right Speaker');
  const rightGrille = el('div', 'fs-speaker-grille');
  rightGrille.setAttribute('aria-hidden', 'true');
  const brandPlate = el('div', 'fs-brand-plate');
  brandPlate.append(makeArpLogo(), el('span', 'fs-brand-plate__sub', 'MODEL 2600 SYNTHESIZER'));
  rightGrille.appendChild(brandPlate);
  lowRightSpk.appendChild(rightGrille);

  fsLower.append(lowLeftSpk, lowNoise, lowVp, lowSh, lowRightSpk);

  root.append(fsUpper, fsLower);

  const setParamUI = (id: ParamId, value: number): void => {
    if (id === 'vco1Mode') modeState.vco1Mode = value;
    else if (id === 'vco2Mode') modeState.vco2Mode = value;
    else if (id === 'vco3Mode') modeState.vco3Mode = value;

    controls.get(id)?.setValue(value);

    if (id === 'vco1Mode') controls.get('vco1Freq')?.refreshReadout();
    else if (id === 'vco2Mode') controls.get('vco2Freq')?.refreshReadout();
    else if (id === 'vco3Mode') controls.get('vco3Freq')?.refreshReadout();
  };

  const setAllParamsUI = (state: ParamState): void => {
    modeState.vco1Mode = state.vco1Mode;
    modeState.vco2Mode = state.vco2Mode;
    modeState.vco3Mode = state.vco3Mode;
    for (const [id, handle] of controls) {
      handle.setValue(state[id]);
    }
  };

  const updateTelemetry = (t: TelemetryFrame): void => {
    clkLed.setOn(t.clockOn);
    gateLed.setOn(t.gateOn);
    envLed.setLevel(t.envFolLevel);

    eswPillA.dataset.active = t.eswState === 0 ? 'true' : 'false';
    eswPillB.dataset.active = t.eswState === 1 ? 'true' : 'false';

    const pL = Math.max(0, Math.min(1, t.peakL));
    const pR = Math.max(0, Math.min(1, t.peakR));
    meterLFill.style.inlineSize = `${(pL * 100).toFixed(1)}%`;
    meterRFill.style.inlineSize = `${(pR * 100).toFixed(1)}%`;
    meterLFill.dataset.clip = pL >= 0.96 ? 'true' : 'false';
    meterRFill.dataset.clip = pR >= 0.96 ? 'true' : 'false';
  };

  const midiPages = new Map<string, HTMLElement>([
    // Row 0
    ['preamp', preampTop],
    ['vco1', vco1HSliders],
    ['vco2', vco2HSliders],
    ['vco3', vco3HSliders],
    ['vcf', vcfTop],
    ['adsr', adsrFaders],
    ['vca', vcaHSliders],
    ['pan', outPan],
    // Row 1
    ['ring', ringSub],
    ['vco1_fm', vco1Faders],
    ['vco2_fm', vco2Faders],
    ['vco3_fm', vco3Faders],
    ['vcf_audio', vcfAudioGroup],
    ['vcf_ctrl', vcfCtrlGroup],
    ['ar', arRow],
    ['vca_cv', vcaFaders],
    ['mix_rev', mixRev],
    // Row 2
    ['speakers', lowLeftSpk],
    ['noise', lowNoise],
    ['vp', lowVp],
    ['sh', lowSh],
  ]);

  return {
    root,
    patchLayerHost: root,
    controls,
    jacks,
    midiPages,
    updateTelemetry,
    setParamUI,
    setAllParamsUI,
  };
}
