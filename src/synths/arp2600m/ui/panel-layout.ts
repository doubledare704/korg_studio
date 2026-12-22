import type { Arp2600mTelemetryFrame } from '../shared/messages.ts';
import {
  PARAM_BY_ID,
  createDefaultArp2600mParams,
  type Arp2600mParamId,
  type Arp2600mParamState,
} from '../shared/params.ts';
import { JACK_BY_ID, type Arp2600mJackId } from '../shared/patch-spec.ts';
import {
  createM2600JackElement,
  createM2600KnobControl,
  createM2600PowerSwitch,
  createM2600SelectControl,
  createM2600SliderControl,
  createM2600ToggleControl,
  type M2600ControlHandle,
  type M2600ExtraReadoutState,
  type M2600SliderOptions,
} from './controls.ts';

export interface Arp2600mPanelCallbacks {
  onParamChange: (id: Arp2600mParamId, value: number) => void;
  onManualGate: (down: boolean) => void;
  onJackPointerDown: (id: Arp2600mJackId, ev: PointerEvent) => void;
  onJackClick: (id: Arp2600mJackId) => void;
}

export interface Arp2600mPanelHandle {
  readonly root: HTMLElement;
  readonly patchLayerHost: HTMLElement;
  readonly controls: Map<Arp2600mParamId, M2600ControlHandle>;
  readonly jacks: Map<Arp2600mJackId, HTMLButtonElement>;
  readonly midiPages: Map<string, HTMLElement>;
  updateTelemetry(t: Arp2600mTelemetryFrame): void;
  setParamUI(id: Arp2600mParamId, value: number): void;
  setAllParamsUI(state: Arp2600mParamState): void;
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
    class: 'm2600-wave-icon',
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
    class: 'm2600-env-icon',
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
    class: 'm2600-env-icon',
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
    class: 'm2600-inv-icon',
    viewBox: '0 0 24 18',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.5',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  });
  svg.appendChild(svgEl('polygon', { points: '2,2 16,9 2,16' }));
  svg.appendChild(svgEl('circle', { cx: '19.5', cy: '9', r: '2.2' }));
  return svg;
}

function makeVcfFanLines(): SVGSVGElement {
  const svg = svgEl('svg', {
    class: 'm2600-vcf-fan',
    viewBox: '0 0 220 14',
    preserveAspectRatio: 'none',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.2',
    'aria-hidden': 'true',
  });
  svg.appendChild(
    svgEl('path', {
      d: 'M22 14 L22 7 L198 7 L198 14 M66 14 L66 7 M110 14 L110 1 M154 14 L154 7',
    }),
  );
  return svg;
}

function makeRingArrowIcon(): SVGSVGElement {
  const svg = svgEl('svg', {
    class: 'm2600-flow-arrow',
    viewBox: '0 0 36 10',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '1.2',
    'aria-hidden': 'true',
  });
  svg.appendChild(svgEl('path', { d: 'M2 5 L32 5 M28 2 L33 5 L28 8' }));
  return svg;
}

function makeArpLogo(): SVGSVGElement {
  const svg = svgEl('svg', {
    class: 'm2600-arp-logo',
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

function makeBox(label: string, opts?: { sm?: boolean; icon?: SVGSVGElement }): HTMLElement {
  const box = el('div', opts?.sm ? 'm2600-box m2600-box--sm' : 'm2600-box');
  box.appendChild(el('span', 'm2600-box__text', label));
  if (opts?.icon) box.appendChild(opts.icon);
  return box;
}

function makeJackWithIcon(jackBtn: HTMLButtonElement, icon: SVGSVGElement): HTMLElement {
  const wrap = el('div', 'm2600-out-jack-item');
  wrap.append(icon, jackBtn);
  return wrap;
}

function makeLed(labelText: string, meter = false): {
  wrap: HTMLElement;
  setOn: (on: boolean) => void;
  setLevel: (v: number) => void;
} {
  const wrap = el('span', meter ? 'm2600-led m2600-led--meter' : 'm2600-led');
  wrap.dataset.on = 'false';

  const lamp = el('span', 'm2600-led__lamp');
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
      wrap.style.setProperty('--m2600-led-level', clamped.toFixed(3));
      wrap.dataset.on = clamped > 0.08 ? 'true' : 'false';
    },
  };
}

const VCO_FREQ_MARKS = ['10/.03', '100/0.3', '1KHz/3.', '10KHz/30.'] as const;
const PW_MARKS = ['10%', '50%', '90%'] as const;

export function buildArp2600mPanel(callbacks: Arp2600mPanelCallbacks): Arp2600mPanelHandle {
  const defaults = createDefaultArp2600mParams();
  const modeState: M2600ExtraReadoutState = {
    vco1Mode: defaults.vco1Mode,
    vco2Mode: defaults.vco2Mode,
    vco3Mode: defaults.vco3Mode,
  };

  const controls = new Map<Arp2600mParamId, M2600ControlHandle>();
  const jacks = new Map<Arp2600mJackId, HTMLButtonElement>();

  const pwrLamp = el('span', 'm2600-pwr-lamp');
  pwrLamp.dataset.on = defaults.powerOn >= 0.5 ? 'true' : 'false';
  pwrLamp.setAttribute('aria-hidden', 'true');

  const modCvBadge = el('span', 'm2600-cv-pill', '0.0V');
  modCvBadge.setAttribute('aria-hidden', 'true');

  const syncPowerVisual = (val: number): void => {
    pwrLamp.dataset.on = val >= 0.5 ? 'true' : 'false';
  };

  const handleParamChange = (id: Arp2600mParamId, value: number): void => {
    if (id === 'vco1Mode') {
      modeState.vco1Mode = value;
      controls.get('vco1Freq')?.refreshReadout();
    } else if (id === 'vco2Mode') {
      modeState.vco2Mode = value;
      controls.get('vco2Freq')?.refreshReadout();
    } else if (id === 'vco3Mode') {
      modeState.vco3Mode = value;
      controls.get('vco3Freq')?.refreshReadout();
    } else if (id === 'powerOn') {
      syncPowerVisual(value);
    }
    callbacks.onParamChange(id, value);
  };

  const slider = (
    id: Arp2600mParamId,
    orientation: 'vertical' | 'horizontal' = 'vertical',
    options?: M2600SliderOptions,
  ): HTMLElement => {
    const spec = PARAM_BY_ID[id];
    const handle = createM2600SliderControl(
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

  const knob = (id: Arp2600mParamId): HTMLElement => {
    const spec = PARAM_BY_ID[id];
    const handle = createM2600KnobControl(spec, defaults[id], handleParamChange);
    controls.set(id, handle);
    return handle.element;
  };

  const toggle = (id: Arp2600mParamId, compact = false): HTMLElement => {
    const spec = PARAM_BY_ID[id];
    const handle = createM2600ToggleControl(spec, defaults[id], handleParamChange, compact);
    controls.set(id, handle);
    return handle.element;
  };

  const select = (
    id: Arp2600mParamId,
    opts?: { stacked?: boolean; reverseOrder?: boolean },
  ): HTMLElement => {
    const spec = PARAM_BY_ID[id];
    const handle = createM2600SelectControl(spec, defaults[id], handleParamChange, opts);
    controls.set(id, handle);
    return handle.element;
  };

  const jack = (id: Arp2600mJackId): HTMLButtonElement => {
    const btn = createM2600JackElement(
      JACK_BY_ID[id],
      callbacks.onJackPointerDown,
      callbacks.onJackClick,
    );
    jacks.set(id, btn);
    return btn;
  };

  // --- Root Panel Stage ---
  const root = el('div', 'm2600-panel');
  root.id = 'arp2600m-panel';
  root.tabIndex = -1;
  root.setAttribute('aria-label', 'Korg ARP 2600 M Semi-Modular Synthesizer Panel');

  // Decorative silver rack mounting screws (3 on left, 3 on right)
  for (const pos of ['top', 'mid', 'bot'] as const) {
    const screwL = el('span', 'm2600-screw m2600-screw--l');
    screwL.dataset.pos = pos;
    screwL.setAttribute('aria-hidden', 'true');
    const screwR = el('span', 'm2600-screw m2600-screw--r');
    screwR.dataset.pos = pos;
    screwR.setAttribute('aria-hidden', 'true');
    root.append(screwL, screwR);
  }

  // ============================================================================
  // UPPER BAND (7 columns)
  // ============================================================================
  const upper = el('div', 'm2600-upper');

  // 1. Preamp / Envelope Follower / Ring Modulator
  const colPreRing = el('section', 'm2600-col m2600-col--pre-ring');
  colPreRing.setAttribute('aria-label', 'Preamplifier, Envelope Follower, and Ring Modulator');

  const envLed = makeLed('ENV', true);
  const preampTop = el('div', 'm2600-preamp-top');
  const preampRow = el('div', 'm2600-preamp-row');
  preampRow.append(
    jack('pre_in'),
    knob('preampGain'),
    select('preampRange', { stacked: true, reverseOrder: true }),
  );
  const preampControls = el('div', 'm2600-preamp-controls');
  preampControls.append(envLed.wrap, select('preampTestSource'));
  preampTop.append(preampRow, preampControls);

  const preMidHead = el('div', 'm2600-mid-head');
  preMidHead.append(makeBox('PREAMPLIFIER'), makeRingArrowIcon(), jack('pre_out'));

  const envRing = el('div', 'm2600-env-ring');

  const envFolSub = el('div', 'm2600-envfol-sub');
  const flowVline = el('span', 'm2600-flow-vline');
  flowVline.setAttribute('aria-hidden', 'true');
  envFolSub.append(
    makeBox('ENVELOPE FOLLOWER', { sm: true }),
    flowVline,
    slider('envFolLevel', 'vertical'),
    jack('envfol_out'),
  );

  const ringSub = el('div', 'm2600-ring-sub');
  const ringMidHead = el('div', 'm2600-mid-head');
  ringMidHead.append(makeBox('RING MODULATOR'), jack('ring_out'));
  const ringFaders = el('div', 'm2600-faders-row');
  ringFaders.append(slider('ringIn1'), slider('ringIn2'));
  const ringModeRow = el('div', 'm2600-ring-mode-row');
  ringModeRow.append(makeRingArrowIcon(), toggle('ringMode', true));
  const ringJacksBottom = el('div', 'm2600-jacks-bottom');
  ringJacksBottom.append(jack('ring_in1'), jack('ring_in2'));
  ringSub.append(ringMidHead, ringFaders, ringModeRow, ringJacksBottom);

  envRing.append(envFolSub, ringSub);
  colPreRing.append(preampTop, preMidHead, envRing);

  // 2. VCO-1
  const colVco1 = el('section', 'm2600-col m2600-col--vco1');
  colVco1.setAttribute('aria-label', 'Voltage Controlled Oscillator VCO-1');

  const vco1HSliders = el('div', 'm2600-hsliders');
  vco1HSliders.append(
    slider('vco1Freq', 'horizontal', { topStacked: true, scaleMarks: VCO_FREQ_MARKS }),
    slider('vco1Fine', 'horizontal', { topStacked: true }),
  );
  const vco1MidHead = el('div', 'm2600-mid-head');
  const vco1OutJacks = el('div', 'm2600-out-jacks');
  vco1OutJacks.append(
    makeJackWithIcon(jack('vco1_saw'), makeWaveIcon('saw')),
    makeJackWithIcon(jack('vco1_sq'), makeWaveIcon('sq')),
  );
  vco1MidHead.append(makeBox('VOLTAGE CONTROLLED OSCILLATOR VCO-1'), vco1OutJacks);

  const vco1Bracket = el('div', 'm2600-group-bracket', 'FM CONTROL');
  const vco1Faders = el('div', 'm2600-faders-row');
  const vco1SwitchCol = el('div', 'm2600-switch-col');
  vco1SwitchCol.append(toggle('vco1Mode', true), toggle('vco1Kbd', true));
  vco1Faders.append(
    vco1SwitchCol,
    slider('vco1FmSh'),
    slider('vco1FmAdsr'),
    slider('vco1FmVco2'),
  );
  const vco1JacksBottom = el('div', 'm2600-jacks-bottom');
  vco1JacksBottom.append(
    jack('vco1_cv'),
    jack('vco1_fm_sh'),
    jack('vco1_fm_adsr'),
    jack('vco1_fm_vco2'),
  );
  colVco1.append(vco1HSliders, vco1MidHead, vco1Bracket, vco1Faders, vco1JacksBottom);

  // 3. VCO-2
  const colVco2 = el('section', 'm2600-col m2600-col--vco2');
  colVco2.setAttribute('aria-label', 'Voltage Controlled Oscillator VCO-2');

  const vco2HSliders = el('div', 'm2600-hsliders');
  vco2HSliders.append(
    slider('vco2Freq', 'horizontal', { topStacked: true, scaleMarks: VCO_FREQ_MARKS }),
    slider('vco2Fine', 'horizontal', { topStacked: true }),
    slider('vco2Pw', 'horizontal', { topStacked: true, scaleMarks: PW_MARKS }),
  );
  const vco2MidHead = el('div', 'm2600-mid-head');
  const vco2OutJacks = el('div', 'm2600-out-jacks m2600-out-jacks--grid');
  vco2OutJacks.append(
    makeJackWithIcon(jack('vco2_tri'), makeWaveIcon('tri')),
    makeJackWithIcon(jack('vco2_saw'), makeWaveIcon('saw')),
    makeJackWithIcon(jack('vco2_sine'), makeWaveIcon('sine')),
    makeJackWithIcon(jack('vco2_pulse'), makeWaveIcon('pulse')),
  );
  vco2MidHead.append(makeBox('VOLTAGE CONTROLLED OSCILLATOR VCO-2'), vco2OutJacks);

  const vco2Bracket = el('div', 'm2600-group-bracket', 'FM CONTROL · PWM');
  const vco2Faders = el('div', 'm2600-faders-row');
  const vco2SwitchCol = el('div', 'm2600-switch-col');
  vco2SwitchCol.append(toggle('vco2Mode', true), toggle('vco2Kbd', true), toggle('vco2Sync', true));
  vco2Faders.append(
    vco2SwitchCol,
    slider('vco2FmSh'),
    slider('vco2FmAdsr'),
    slider('vco2FmVco1'),
    slider('vco2Pwm'),
  );
  const vco2JacksBottom = el('div', 'm2600-jacks-bottom');
  vco2JacksBottom.append(
    jack('vco2_cv'),
    jack('vco2_fm_sh'),
    jack('vco2_fm_adsr'),
    jack('vco2_fm_vco1'),
    jack('vco2_pwm'),
  );
  colVco2.append(vco2HSliders, vco2MidHead, vco2Bracket, vco2Faders, vco2JacksBottom);

  // 4. VCO-3
  const colVco3 = el('section', 'm2600-col m2600-col--vco3');
  colVco3.setAttribute('aria-label', 'Voltage Controlled Oscillator VCO-3');

  const vco3HSliders = el('div', 'm2600-hsliders');
  vco3HSliders.append(
    slider('vco3Freq', 'horizontal', { topStacked: true, scaleMarks: VCO_FREQ_MARKS }),
    slider('vco3Fine', 'horizontal', { topStacked: true }),
    slider('vco3Pw', 'horizontal', { topStacked: true, scaleMarks: PW_MARKS }),
  );
  const vco3MidHead = el('div', 'm2600-mid-head');
  const vco3OutJacks = el('div', 'm2600-out-jacks');
  vco3OutJacks.append(
    makeJackWithIcon(jack('vco3_saw'), makeWaveIcon('saw')),
    makeJackWithIcon(jack('vco3_pulse'), makeWaveIcon('pulse')),
  );
  vco3MidHead.append(makeBox('VOLTAGE CONTROLLED OSCILLATOR VCO-3'), vco3OutJacks);

  const vco3Bracket = el('div', 'm2600-group-bracket', 'FM CONTROL · PWM');
  const vco3Faders = el('div', 'm2600-faders-row');
  const vco3SwitchCol = el('div', 'm2600-switch-col');
  vco3SwitchCol.append(toggle('vco3Mode', true), toggle('vco3Kbd', true));
  vco3Faders.append(
    vco3SwitchCol,
    slider('vco3FmSh'),
    slider('vco3FmAdsr'),
    slider('vco3FmVco2'),
    slider('vco3Pwm'),
  );
  const vco3JacksBottom = el('div', 'm2600-jacks-bottom');
  vco3JacksBottom.append(
    jack('vco3_cv'),
    jack('vco3_fm_sh'),
    jack('vco3_fm_adsr'),
    jack('vco3_fm_vco2'),
    jack('vco3_pwm'),
  );
  colVco3.append(vco3HSliders, vco3MidHead, vco3Bracket, vco3Faders, vco3JacksBottom);

  // 5. VCF (Type I 4012 / Type II 4072)
  const colVcf = el('section', 'm2600-col m2600-col--vcf');
  colVcf.setAttribute('aria-label', 'Voltage Controlled Filter/Resonator VCF');

  const vcfTop = el('div', 'm2600-vcf-top');
  const vcfHSliders = el('div', 'm2600-hsliders');
  vcfHSliders.append(
    slider('vcfFreq', 'horizontal', { topStacked: true, scaleMarks: ['10', '100', '1KHz', '10KHz'] }),
    slider('vcfFine', 'horizontal', { topStacked: true }),
    slider('vcfRes', 'horizontal', { topStacked: true, scaleMarks: ['MIN', 'MAX'] }),
  );
  vcfTop.append(vcfHSliders, toggle('vcfType'));

  const vcfMidHead = el('div', 'm2600-mid-head');
  vcfMidHead.append(makeBox('VOLTAGE CONTROLLED FILTER/RESONATOR VCF'), jack('vcf_out'));

  const vcfBrackets = el('div', 'm2600-vcf-brackets');
  const vcfAudioBracket = el('div', 'm2600-vcf-audio-flow');
  vcfAudioBracket.append(
    el('span', 'm2600-group-bracket', 'AUDIO'),
    makeVcfFanLines(),
  );
  vcfBrackets.append(
    vcfAudioBracket,
    el('span', 'm2600-group-bracket m2600-vcf-brackets__ctrl', 'CONTROL'),
  );

  const vcfFaders = el('div', 'm2600-faders-row');
  const vcfAudioGroup = el('div', 'm2600-faders-group m2600-faders-group--audio');
  vcfAudioGroup.append(
    slider('vcfInRing'),
    slider('vcfInVco1'),
    slider('vcfInVco2'),
    slider('vcfInVco3'),
    slider('vcfInNoise'),
  );
  const vcfDivider = el('span', 'm2600-vdivider');
  vcfDivider.setAttribute('aria-hidden', 'true');
  const vcfCtrlGroup = el('div', 'm2600-faders-group m2600-faders-group--ctrl');
  vcfCtrlGroup.append(
    slider('vcfCvKbd'),
    slider('vcfCvAdsr'),
    slider('vcfCvVco2'),
  );
  vcfFaders.append(vcfAudioGroup, vcfDivider, vcfCtrlGroup);
  const vcfJacksBottom = el('div', 'm2600-jacks-bottom');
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

  // 6. ADSR + AR + Manual Start + KBD Gate/Trig
  const colEnv = el('section', 'm2600-col m2600-col--env');
  colEnv.setAttribute('aria-label', 'Envelope Generators ADSR and AR');

  const adsrFaders = el('div', 'm2600-faders-row');
  adsrFaders.append(slider('adsrA'), slider('adsrD'), slider('adsrS'), slider('adsrR'));
  const adsrMidHead = el('div', 'm2600-mid-head');
  adsrMidHead.append(
    makeBox('ATTACK DECAY SUSTAIN RELEASE', { icon: makeAdsrIcon() }),
    jack('adsr_out'),
  );

  const gateLed = makeLed('GATE');
  const manualBtn = el('button', 'm2600-manual-btn', 'MANUAL START');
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

  const arRow = el('div', 'm2600-ar-row');
  const arCenter = el('div', 'm2600-ar-center');
  arCenter.append(
    manualBtn,
    gateLed.wrap,
    jack('ar_out'),
    makeBox('ATTACK RELEASE', { sm: true, icon: makeArIcon() }),
  );
  arRow.append(slider('arA'), arCenter, slider('arR'));

  const envBottom = el('div', 'm2600-env-bottom');
  const envJacksBottom = el('div', 'm2600-jacks-bottom');
  envJacksBottom.append(
    jack('ar_gate_in'),
    jack('adsr_gate_in'),
    jack('adsr_trig_in'),
    jack('kbd_gate_out'),
    jack('kbd_trig_out'),
  );
  envBottom.append(toggle('arTrigSrc', true), envJacksBottom);

  colEnv.append(adsrFaders, adsrMidHead, arRow, envBottom);

  // 7. VCA + Mixer + Reverberator + Output
  const colVcaMix = el('section', 'm2600-col m2600-col--vca-mix');
  colVcaMix.setAttribute('aria-label', 'VCA, Mixer, Reverberator, and Output');

  const vcaMixGrid = el('div', 'm2600-vca-mix-grid');

  const vcaSub = el('div', 'm2600-vca-sub');
  const vcaHSliders = el('div', 'm2600-hsliders');
  vcaHSliders.append(slider('vcaInitGain', 'horizontal', { topStacked: true }));
  const vcaMidHead = el('div', 'm2600-mid-head');
  vcaMidHead.append(makeBox('VOLTAGE CONTROLLED AMPLIFIER'), jack('vca_out'));
  const vcaFaders = el('div', 'm2600-faders-row');
  vcaFaders.append(slider('vcaIn1'), slider('vcaIn2'), slider('vcaCvAr'), slider('vcaCvAdsr'));
  const vcaJacksBottom = el('div', 'm2600-jacks-bottom');
  vcaJacksBottom.append(
    jack('vca_in1'),
    jack('vca_in2'),
    jack('vca_cv_ar'),
    jack('vca_cv_adsr'),
  );
  vcaSub.append(vcaHSliders, vcaMidHead, vcaFaders, vcaJacksBottom);

  const mixSub = el('div', 'm2600-mix-sub');
  const outPan = el('div', 'm2600-out-pan');
  const outRow = el('div', 'm2600-out-jack-pair');
  outRow.append(jack('left_out'), jack('right_out'));
  const inRow = el('div', 'm2600-out-jack-pair');
  inRow.append(jack('left_in'), jack('right_in'));

  const peakMeters = el('div', 'm2600-peak-meters');
  peakMeters.setAttribute('aria-label', 'Output peak meters');
  const meterLWrap = el('div', 'm2600-meter');
  meterLWrap.appendChild(el('span', undefined, 'L'));
  const meterLTrack = el('div', 'm2600-meter__track');
  const meterLFill = el('div', 'm2600-meter__fill');
  meterLTrack.appendChild(meterLFill);
  meterLWrap.appendChild(meterLTrack);

  const meterRWrap = el('div', 'm2600-meter');
  meterRWrap.appendChild(el('span', undefined, 'R'));
  const meterRTrack = el('div', 'm2600-meter__track');
  const meterRFill = el('div', 'm2600-meter__fill m2600-meter__fill--r');
  meterRTrack.appendChild(meterRFill);
  meterRWrap.appendChild(meterRTrack);
  peakMeters.append(meterLWrap, meterRWrap);

  outPan.append(
    outRow,
    slider('mixPan', 'horizontal', { topStacked: true, scaleMarks: ['L', 'C', 'R'] }),
    inRow,
    peakMeters,
  );

  const mixRev = el('div', 'm2600-mix-rev');
  const mixPart = el('div', 'm2600-mix-part');
  const mixPartFaders = el('div', 'm2600-faders-row');
  mixPartFaders.append(slider('mixIn1'), slider('mixIn2'));
  mixPart.append(makeBox('MIXER', { sm: true }), mixPartFaders);

  const revPart = el('div', 'm2600-rev-part');
  const revPartFaders = el('div', 'm2600-faders-row');
  revPartFaders.append(slider('reverbL'), slider('reverbR'));
  const revHead = el('div', 'm2600-mid-head');
  revHead.append(makeBox('REVERBERATOR', { sm: true }), jack('rev_out'));
  revPart.append(revPartFaders, revHead);
  mixRev.append(mixPart, revPart);

  const mixJacksBottom = el('div', 'm2600-jacks-bottom');
  mixJacksBottom.append(jack('mix_in1'), jack('mix_in2'), jack('rev_in'));

  mixSub.append(outPan, mixRev, mixJacksBottom);
  vcaMixGrid.append(vcaSub, mixSub);
  colVcaMix.append(vcaMixGrid);

  upper.append(colPreRing, colVco1, colVco2, colVco3, colVcf, colEnv, colVcaMix);

  // ============================================================================
  // LOWER BAND (Signature Left Rail · L Speaker · Noise · VP · S&H · R Speaker · Power)
  // ============================================================================
  const lower = el('div', 'm2600-lower');

  // 1. Left Rail (KBD CV-1, KBD CV-2, MOD CV, MULTIPLE) + Left Speaker Grille + LEFT SPEAKER
  const lowLeft = el('section', 'm2600-low m2600-low--left-spk');
  lowLeft.setAttribute('aria-label', 'MIDI CV Rail, Multiple Bus, and Left Speaker');

  const rail = el('div', 'm2600-cv-rail');
  const cvGroup = el('div', 'm2600-cv-boxes');
  const cvBox1 = el('div', 'm2600-cv-box');
  cvBox1.append(el('span', 'm2600-cv-box__title', 'KBD CV-1'), jack('kbd_cv1_out'));
  const cvBox2 = el('div', 'm2600-cv-box');
  cvBox2.append(el('span', 'm2600-cv-box__title', 'KBD CV-2'), jack('kbd_cv2_out'));
  const cvBoxMod = el('div', 'm2600-cv-box m2600-cv-box--mod');
  const modTitleRow = el('div', 'm2600-cv-box__row');
  modTitleRow.append(el('span', 'm2600-cv-box__title', 'MOD CV'), modCvBadge);
  cvBoxMod.append(modTitleRow, jack('mod_cv_out'));
  cvGroup.append(cvBox1, cvBox2, cvBoxMod);

  const multGroup = el('div', 'm2600-mult-box');
  multGroup.append(
    el('span', 'm2600-mult-label', 'MULTIPLE'),
    jack('mult_1'),
    jack('mult_2'),
    jack('mult_3'),
    jack('mult_4'),
  );
  rail.append(cvGroup, multGroup);

  const leftGrille = el('div', 'm2600-speaker-grille');
  leftGrille.setAttribute('aria-hidden', 'true');
  lowLeft.append(rail, leftGrille, slider('leftSpeakerVol', 'vertical'));

  // 2. Noise Generator
  const lowNoise = el('section', 'm2600-low m2600-low--noise');
  lowNoise.setAttribute('aria-label', 'Noise Generator');

  const noiseBody = el('div', 'm2600-noise-body');
  const noiseFaders = el('div', 'm2600-faders-row');
  noiseFaders.append(slider('noiseColor'), slider('noiseLevel'));
  noiseBody.append(noiseFaders, jack('noise_out'));
  lowNoise.append(makeBox('NOISE GENERATOR'), noiseBody);

  // 3. Voltage Processors
  const lowVp = el('section', 'm2600-low m2600-low--vp');
  lowVp.setAttribute('aria-label', 'Voltage Processors');

  const vpRows = el('div', 'm2600-vp-rows');
  const vpRow1 = el('div', 'm2600-vp-row');
  vpRow1.append(
    jack('vp1_in1'),
    jack('vp1_in2'),
    slider('vp1In2', 'horizontal', { topStacked: true }),
    makeInverterIcon(),
    jack('vp1_out'),
  );
  const vpRow2 = el('div', 'm2600-vp-row');
  vpRow2.append(jack('vp1_in3'), slider('vp1In3', 'horizontal', { topStacked: true }));
  const vpRow3 = el('div', 'm2600-vp-row');
  vpRow3.append(
    jack('vp2_in1'),
    jack('vp2_in2'),
    slider('vp2In1', 'horizontal', { topStacked: true }),
    makeInverterIcon(),
    jack('vp2_out'),
  );
  const vpRow4 = el('div', 'm2600-vp-row');
  vpRow4.append(
    jack('lag_in'),
    slider('lagTime', 'horizontal', {
      topStacked: true,
      scaleMarks: ['MIN', 'INCREASE LAG TIME →', 'MAX'],
    }),
    makeBox('LAG', { sm: true }),
    jack('lag_out'),
  );
  vpRows.append(vpRow1, vpRow2, vpRow3, vpRow4);
  lowVp.append(makeBox('VOLTAGE PROCESSORS'), vpRows);

  // 4. Sample & Hold + Internal Clock + Electronic Switch
  const lowSh = el('section', 'm2600-low m2600-low--sh');
  lowSh.setAttribute('aria-label', 'Sample & Hold, Internal Clock, and Electronic Switch');

  const shGrid = el('div', 'm2600-sh-grid');

  const shJacks = el('div', 'm2600-sh-jacks');
  shJacks.append(jack('sh_in'), jack('clk_out'), jack('sh_out'), jack('sh_clk_in'));

  const clkLed = makeLed('CLK');
  const shCore = el('div', 'm2600-sh-core');
  const shFaders = el('div', 'm2600-faders-row');
  shFaders.append(slider('shLevel'), slider('shClockRate'));
  shCore.append(clkLed.wrap, shFaders, makeBox('INTERNAL CLOCK', { sm: true }));

  const eswCore = el('div', 'm2600-esw-core');
  const eswStatus = el('div', 'm2600-esw-status');
  eswStatus.setAttribute('aria-label', 'Electronic switch routing state');
  const eswPillA = el('span', 'm2600-esw-pill', 'C↔A');
  eswPillA.dataset.active = 'true';
  const eswPillB = el('span', 'm2600-esw-pill', 'C↔B');
  eswPillB.dataset.active = 'false';
  eswStatus.append(eswPillA, eswPillB);
  const eswJacks = el('div', 'm2600-esw-jacks');
  eswJacks.append(jack('esw_a'), jack('esw_b'), jack('esw_c'), jack('esw_clk_in'));
  eswCore.append(makeBox('ELECTRONIC SWITCH', { sm: true }), eswStatus, eswJacks);

  shGrid.append(shJacks, shCore, eswCore);
  lowSh.append(makeBox('SAMPLE & HOLD'), shGrid);

  // 5. Right Speaker Fader + Perforated Grille with ARP Logo + Power & Stereo Phones Strip
  const lowRight = el('section', 'm2600-low m2600-low--right-spk');
  lowRight.setAttribute('aria-label', 'Right Speaker, ARP Model 2600 Plate, Power Switch, and Phones');

  const rightGrille = el('div', 'm2600-speaker-grille m2600-speaker-grille--brand');
  rightGrille.setAttribute('aria-hidden', 'true');
  const brandPlate = el('div', 'm2600-brand-plate');
  brandPlate.append(
    makeArpLogo(),
    el('span', 'm2600-brand-plate__sub', 'MODEL 2600 SYNTHESIZER'),
  );
  rightGrille.appendChild(brandPlate);

  const pwrStrip = el('div', 'm2600-pwr-strip');
  const pwrLampWrap = el('div', 'm2600-pwr-lamp-wrap');
  pwrLampWrap.append(pwrLamp, el('span', 'm2600-pwr-lamp-lbl', 'POWER'));

  const pwrSpec = PARAM_BY_ID.powerOn;
  const pwrHandle = createM2600PowerSwitch(pwrSpec, defaults.powerOn, handleParamChange);
  controls.set('powerOn', pwrHandle);

  const phonesWrap = el('div', 'm2600-phones');
  phonesWrap.setAttribute('aria-hidden', 'true');
  const phonesJack = el('span', 'm2600-phones__jack');
  phonesJack.appendChild(el('span', 'm2600-phones__bore'));
  phonesWrap.append(phonesJack, el('span', 'm2600-phones__lbl', 'STEREO PHONES'));

  pwrStrip.append(pwrLampWrap, pwrHandle.element, phonesWrap);
  lowRight.append(slider('rightSpeakerVol', 'vertical'), rightGrille, pwrStrip);

  lower.append(lowLeft, lowNoise, lowVp, lowSh, lowRight);

  root.append(upper, lower);

  const syncModCvBadge = (norm: number): void => {
    const modV = Math.max(0, Math.min(7, norm * 7));
    modCvBadge.textContent = `${modV.toFixed(1)}V`;
    modCvBadge.dataset.active = modV > 0.05 ? 'true' : 'false';
  };

  const setParamUI = (id: Arp2600mParamId, value: number): void => {
    if (id === 'vco1Mode') modeState.vco1Mode = value;
    else if (id === 'vco2Mode') modeState.vco2Mode = value;
    else if (id === 'vco3Mode') modeState.vco3Mode = value;
    else if (id === 'powerOn') syncPowerVisual(value);
    else if (id === 'kbdModWheel') syncModCvBadge(value);

    controls.get(id)?.setValue(value);

    if (id === 'vco1Mode') controls.get('vco1Freq')?.refreshReadout();
    else if (id === 'vco2Mode') controls.get('vco2Freq')?.refreshReadout();
    else if (id === 'vco3Mode') controls.get('vco3Freq')?.refreshReadout();
  };

  const setAllParamsUI = (state: Arp2600mParamState): void => {
    modeState.vco1Mode = state.vco1Mode;
    modeState.vco2Mode = state.vco2Mode;
    modeState.vco3Mode = state.vco3Mode;
    syncPowerVisual(state.powerOn);
    syncModCvBadge(state.kbdModWheel);
    for (const [id, handle] of controls) {
      handle.setValue(state[id]);
    }
  };

  const updateTelemetry = (t: Arp2600mTelemetryFrame): void => {
    clkLed.setOn(t.clockOn);
    gateLed.setOn(t.gateOn);
    envLed.setLevel(t.envFolLevel);
    pwrLamp.dataset.on = t.powerOn ? 'true' : 'false';

    const modV = Math.max(0, Math.min(7, t.modCv * 10));
    modCvBadge.textContent = `${modV.toFixed(1)}V`;
    modCvBadge.dataset.active = modV > 0.05 ? 'true' : 'false';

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
    ['envfol', envFolSub],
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
    ['left_spk', lowLeft],
    ['noise', lowNoise],
    ['vp', lowVp],
    ['sh', lowSh],
    ['right_spk', lowRight],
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
