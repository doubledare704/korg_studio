import type { Ms20TelemetryFrame } from '../shared/messages.ts';
import {
  MS20_PARAM_BY_ID,
  createDefaultMs20Params,
  type Ms20ParamId,
  type Ms20ParamState,
} from '../shared/params.ts';
import {
  MS20_JACK_SPECS,
  type Ms20JackGroup,
  type Ms20JackId,
  type Ms20JackSpec,
} from '../shared/patch-spec.ts';
import {
  createMs20JackElement,
  createMs20KnobControl,
  createMs20SelectControl,
  createMs20ToggleControl,
  type Ms20ControlHandle,
} from './knob-control.ts';

export interface Ms20PanelCallbacks {
  onParamChange: (id: Ms20ParamId, value: number) => void;
  onJackPointerDown: (id: Ms20JackId, ev: PointerEvent) => void;
  onJackClick: (id: Ms20JackId) => void;
}

export interface Ms20PanelBuildResult {
  readonly root: HTMLElement;
  readonly patchLayerHost: HTMLElement;
  readonly controls: Map<Ms20ParamId, Ms20ControlHandle>;
  readonly jacks: Map<Ms20JackId, HTMLButtonElement>;
  readonly midiPages: Map<string, HTMLElement>;
  updateTelemetry: (frame: Ms20TelemetryFrame) => void;
  setParamUI: (id: Ms20ParamId, value: number) => void;
  setAllParamsUI: (state: Ms20ParamState) => void;
}

function createLed(labelText: string, extraClass = ''): {
  el: HTMLElement;
  setLit: (on: boolean) => void;
  setLevel: (level: number) => void;
} {
  const el = document.createElement('span');
  el.className = extraClass ? `ms20-led ${extraClass}` : 'ms20-led';
  el.dataset.on = 'false';

  const lamp = document.createElement('span');
  lamp.className = 'ms20-led__lamp';
  lamp.setAttribute('aria-hidden', 'true');

  const lbl = document.createElement('span');
  lbl.textContent = labelText;

  el.append(lamp, lbl);

  return {
    el,
    setLit: (on: boolean) => {
      el.dataset.on = String(on);
    },
    setLevel: (level: number) => {
      const clamped = Math.max(0, Math.min(1, Number.isFinite(level) ? level : 0));
      el.style.setProperty('--ms20-led-level', clamped.toFixed(3));
      el.dataset.on = String(clamped > 0.04);
    },
  };
}

function createModule(titleText: string, tagText?: string, extraHeaderEl?: HTMLElement): {
  section: HTMLElement;
  body: HTMLElement;
} {
  const section = document.createElement('section');
  section.className = 'ms20-module';
  section.setAttribute('aria-label', tagText ? `${titleText} ${tagText}` : titleText);

  const header = document.createElement('div');
  header.className = 'ms20-module__header';

  const title = document.createElement('h2');
  title.className = 'ms20-module__title';
  title.textContent = titleText;
  header.appendChild(title);

  if (extraHeaderEl) {
    header.appendChild(extraHeaderEl);
  } else if (tagText) {
    const tag = document.createElement('span');
    tag.className = 'ms20-module__tag';
    tag.textContent = tagText;
    header.appendChild(tag);
  }

  const body = document.createElement('div');
  body.className = 'ms20-module__body';
  section.append(header, body);

  return { section, body };
}

function createArrowsStrip(items: ReadonlyArray<string>): HTMLElement {
  const strip = document.createElement('div');
  strip.className = 'ms20-patch-arrows';
  strip.setAttribute('aria-hidden', 'true');
  for (const text of items) {
    const span = document.createElement('span');
    const strong = document.createElement('strong');
    strong.textContent = '↓';
    span.append(strong, document.createTextNode(` ${text}`));
    strip.appendChild(span);
  }
  return strip;
}

/**
 * Builds the complete Korg MS-20 split faceplate containing all 38 non-`kbd*`
 * parameters and all 35 white-outlined schematic patchbay jacks.
 */
export function buildMs20Panel(callbacks: Ms20PanelCallbacks): Ms20PanelBuildResult {
  const defaults = createDefaultMs20Params();
  const controls = new Map<Ms20ParamId, Ms20ControlHandle>();
  const jacks = new Map<Ms20JackId, HTMLButtonElement>();

  const makeKnob = (id: Ms20ParamId): HTMLElement => {
    const handle = createMs20KnobControl(MS20_PARAM_BY_ID[id], defaults[id], callbacks.onParamChange);
    controls.set(id, handle);
    return handle.element;
  };

  const makeSelect = (id: Ms20ParamId): HTMLElement => {
    const handle = createMs20SelectControl(MS20_PARAM_BY_ID[id], defaults[id], callbacks.onParamChange);
    controls.set(id, handle);
    return handle.element;
  };

  const makeToggle = (id: Ms20ParamId): HTMLElement => {
    const handle = createMs20ToggleControl(MS20_PARAM_BY_ID[id], defaults[id], callbacks.onParamChange);
    controls.set(id, handle);
    return handle.element;
  };

  const chassis = document.createElement('div');
  chassis.className = 'ms20-chassis';

  const panel = document.createElement('div');
  panel.className = 'ms20-panel';

  // ==========================================================================
  // LEFT SIDE: SYNTHESIS CONTROLS (38 non-kbd params)
  // ==========================================================================
  const left = document.createElement('div');
  left.className = 'ms20-panel__left';

  // --- ROW 1: MASTER | VCO-1 | VCO-2 | VCO MIXER ---
  const rowTop = document.createElement('div');
  rowTop.className = 'ms20-row ms20-row--top';

  const master = createModule('MASTER', 'MS-20');
  master.body.classList.add('ms20-module__body--stack');
  const masterKnobs = document.createElement('div');
  masterKnobs.className = 'ms20-knob-row ms20-knob-row--3';
  masterKnobs.append(makeKnob('masterTune'), makeKnob('portamento'), makeKnob('masterVol'));
  const masterRevWrap = document.createElement('div');
  masterRevWrap.className = 'ms20-master-foot';
  masterRevWrap.appendChild(makeToggle('filterRev'));
  master.body.append(masterKnobs, masterRevWrap);

  const vco1 = createModule('VCO-1', 'MULTI');
  vco1.body.classList.add('ms20-module__body--stack');
  vco1.body.append(makeSelect('vco1Scale'), makeSelect('vco1Wave'));
  const vco1KnobWrap = document.createElement('div');
  vco1KnobWrap.className = 'ms20-knob-row';
  vco1KnobWrap.appendChild(makeKnob('vco1Pw'));
  vco1.body.appendChild(vco1KnobWrap);

  const vco2 = createModule('VCO-2', 'SYNC/RING');
  vco2.body.classList.add('ms20-module__body--stack');
  vco2.body.append(makeSelect('vco2Scale'), makeSelect('vco2Wave'));
  const vco2KnobWrap = document.createElement('div');
  vco2KnobWrap.className = 'ms20-knob-row';
  vco2KnobWrap.appendChild(makeKnob('vco2Pitch'));
  vco2.body.appendChild(vco2KnobWrap);

  const mixer = createModule('VCO MIXER', 'VCO → HPF');
  const mixerKnobs = document.createElement('div');
  mixerKnobs.className = 'ms20-knob-row ms20-knob-row--2';
  mixerKnobs.append(makeKnob('mixVco1'), makeKnob('mixVco2'));
  const mixerFlow = document.createElement('span');
  mixerFlow.className = 'ms20-flow-hint';
  mixerFlow.setAttribute('aria-hidden', 'true');
  mixerFlow.textContent = 'SUM → HPF → LPF → VCA';
  mixer.body.append(mixerKnobs, mixerFlow);

  rowTop.append(master.section, vco1.section, vco2.section, mixer.section);

  // --- ROW 2: FREQ MOD | HPF (6 dB) | LPF (12 dB) ---
  const rowMid = document.createElement('div');
  rowMid.className = 'ms20-row ms20-row--mid';

  const fm = createModule('FREQ MOD', 'VCO 1+2');
  const fmKnobs = document.createElement('div');
  fmKnobs.className = 'ms20-knob-row ms20-knob-row--2';
  fmKnobs.append(makeKnob('fmMg'), makeKnob('fmEg1'));
  fm.body.appendChild(fmKnobs);

  const hpf = createModule('HPF (6 dB/oct)', 'HIGHPASS');
  const hpfKnobs = document.createElement('div');
  hpfKnobs.className = 'ms20-knob-row ms20-knob-row--4';
  hpfKnobs.append(
    makeKnob('hpfCutoff'),
    makeKnob('hpfPeak'),
    makeKnob('hpfMg'),
    makeKnob('hpfEg2'),
  );
  hpf.body.appendChild(hpfKnobs);

  const lpf = createModule('LPF (12 dB/oct)', 'LOWPASS');
  const lpfKnobs = document.createElement('div');
  lpfKnobs.className = 'ms20-knob-row ms20-knob-row--4';
  lpfKnobs.append(
    makeKnob('lpfCutoff'),
    makeKnob('lpfPeak'),
    makeKnob('lpfMg'),
    makeKnob('lpfEg2'),
  );
  lpf.body.appendChild(lpfKnobs);

  rowMid.append(fm.section, hpf.section, lpf.section);

  // --- ROW 3: MG (LFO) | EG-1 (DAR) | EG-2 (HADSR) ---
  const rowBot = document.createElement('div');
  rowBot.className = 'ms20-row ms20-row--bot';

  const mgLed = createLed('MG');
  const mg = createModule('MG (LFO)', undefined, mgLed.el);
  const mgKnobs = document.createElement('div');
  mgKnobs.className = 'ms20-knob-row ms20-knob-row--2';
  mgKnobs.append(makeKnob('mgWave'), makeKnob('mgFreq'));
  mg.body.appendChild(mgKnobs);

  const eg1Led = createLed('EG-1', 'ms20-led--meter');
  const eg1 = createModule('EG-1 (DAR)', undefined, eg1Led.el);
  const eg1Knobs = document.createElement('div');
  eg1Knobs.className = 'ms20-knob-row ms20-knob-row--3';
  eg1Knobs.append(makeKnob('eg1Delay'), makeKnob('eg1Attack'), makeKnob('eg1Release'));
  eg1.body.appendChild(eg1Knobs);

  const eg2Led = createLed('EG-2', 'ms20-led--meter');
  const eg2 = createModule('EG-2 (HADSR)', undefined, eg2Led.el);
  const eg2Knobs = document.createElement('div');
  eg2Knobs.className = 'ms20-knob-row ms20-knob-row--5';
  eg2Knobs.append(
    makeKnob('eg2Hold'),
    makeKnob('eg2Attack'),
    makeKnob('eg2Decay'),
    makeKnob('eg2Sustain'),
    makeKnob('eg2Release'),
  );
  eg2.body.appendChild(eg2Knobs);

  rowBot.append(mg.section, eg1.section, eg2.section);

  // --- ROW 4: EXTERNAL SIGNAL PROCESSOR (ESP) ---
  const esp = createModule('EXTERNAL SIGNAL PROCESSOR', 'PRE-AMP → BPF → F/V · ENV · TRIG');
  const espStrip = document.createElement('div');
  espStrip.className = 'ms20-esp-strip';

  const espPeakLed = createLed('PEAK', 'ms20-led--peak');
  const espTrigLed = createLed('TRIG');
  const espLeds = document.createElement('div');
  espLeds.className = 'ms20-esp-leds';
  espLeds.append(espPeakLed.el, espTrigLed.el);

  espStrip.append(
    makeSelect('espTestSource'),
    makeKnob('espGain'),
    makeKnob('espLowCut'),
    makeKnob('espHighCut'),
    makeKnob('espCvAdj'),
    makeKnob('espThresh'),
    espLeds,
  );
  esp.body.appendChild(espStrip);

  left.append(rowTop, rowMid, rowBot, esp.section);

  // ==========================================================================
  // RIGHT SIDE: 35-JACK SCHEMATIC PATCHBAY
  // ==========================================================================
  const right = document.createElement('aside');
  right.className = 'ms20-panel__right';
  right.setAttribute('aria-label', 'MS-20 35-jack schematic patchbay');

  const pbHead = document.createElement('div');
  pbHead.className = 'ms20-patchbay-head';
  const pbTitle = document.createElement('h2');
  pbTitle.className = 'ms20-patchbay-head__title';
  pbTitle.textContent = 'PATCH PANEL';
  const pbSub = document.createElement('span');
  pbSub.className = 'ms20-patchbay-head__sub';
  pbSub.textContent = `${MS20_JACK_SPECS.length} JACKS · NORMALLED SCHEMATIC`;
  pbHead.append(pbTitle, pbSub);

  const grouped = new Map<Ms20JackGroup, Ms20JackSpec[]>();
  for (const spec of MS20_JACK_SPECS) {
    const list = grouped.get(spec.group) ?? [];
    list.push(spec);
    grouped.set(spec.group, list);
  }

  const createPatchBox = (
    group: Ms20JackGroup,
    titleText: string,
    flowText: string,
    extraBoxClass = '',
    gridClass = '',
  ): HTMLElement => {
    const box = document.createElement('div');
    box.className = extraBoxClass ? `ms20-patch-box ${extraBoxClass}` : 'ms20-patch-box';

    const head = document.createElement('div');
    head.className = 'ms20-patch-box__head';
    const h = document.createElement('h3');
    h.className = 'ms20-patch-box__title';
    h.textContent = titleText;
    const f = document.createElement('span');
    f.className = 'ms20-patch-box__flow';
    f.setAttribute('aria-hidden', 'true');
    f.textContent = flowText;
    head.append(h, f);

    const grid = document.createElement('div');
    grid.className = gridClass ? `ms20-jack-grid ${gridClass}` : 'ms20-jack-grid';

    const specs = grouped.get(group) ?? [];
    for (const jack of specs) {
      const btn = createMs20JackElement(jack, callbacks.onJackPointerDown, callbacks.onJackClick);
      jacks.set(jack.id, btn);
      grid.appendChild(btn);
    }

    box.append(head, grid);
    return box;
  };

  const patchGrid = document.createElement('div');
  patchGrid.className = 'ms20-patch-grid';

  patchGrid.append(
    createPatchBox('mod', 'MOD & FILTER IN', 'CV / EXT', 'ms20-patch-box--wide', 'ms20-jack-grid--6wide'),
    createPatchBox('audio', 'AUDIO & VCA', 'HPF → LPF → OUT'),
    createPatchBox('aux', 'AUX VCA', 'PATCHABLE'),
    createArrowsStrip(['KBD CV → VCO1+2', 'EG1 → FREQ', 'MG → TOTAL', 'EG2 → HPF/LPF']),
    createPatchBox('kbd', 'KBD & TRIGGERS', 'CV / GATE'),
    createPatchBox('sources', 'MG & NOISE', 'MOD SOURCES', '', 'ms20-jack-grid--2'),
    createArrowsStrip(['NOISE / MG → S&H', 'KBD TRIG → EG1/EG2']),
    createPatchBox('eg', 'ENVELOPES', 'DAR / HADSR', '', 'ms20-jack-grid--2'),
    createPatchBox('sh', 'SAMPLE & HOLD', 'CLK → OUT'),
    createArrowsStrip(['SIG IN → AMP → BPF → F→V · ENV · TRIG']),
    createPatchBox(
      'esp',
      'EXTERNAL SIGNAL PROCESSOR',
      'AMP / BPF / F→V / ENV / TRIG',
      'ms20-patch-box--wide',
      'ms20-jack-grid--6wide',
    ),
  );

  right.append(pbHead, patchGrid);
  panel.append(left, right);
  chassis.appendChild(panel);

  const midiPages = new Map<string, HTMLElement>([
    // Row 0
    ['master', master.section],
    ['vco1', vco1.section],
    ['vco2', vco2.section],
    ['mixer', mixer.section],
    // Row 1
    ['fm', fm.section],
    ['hpf', hpf.section],
    ['lpf', lpf.section],
    // Row 2
    ['mg', mg.section],
    ['eg1', eg1.section],
    ['eg2', eg2.section],
    // Row 3
    ['esp', esp.section],
  ]);

  return {
    root: chassis,
    patchLayerHost: chassis,
    controls,
    jacks,
    midiPages,
    updateTelemetry: (frame: Ms20TelemetryFrame) => {
      mgLed.setLit(frame.mgOn);
      eg1Led.setLevel(frame.eg1Level);
      eg2Led.setLevel(frame.eg2Level);
      espPeakLed.setLit(frame.espPeak);
      espTrigLed.setLit(frame.espTrig);
    },
    setParamUI: (id: Ms20ParamId, value: number) => {
      controls.get(id)?.setValue(value);
    },
    setAllParamsUI: (state: Ms20ParamState) => {
      for (const [id, handle] of controls) {
        handle.setValue(state[id]);
      }
    },
  };
}
