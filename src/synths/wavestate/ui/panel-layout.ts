import { DIGITAL_FILTER_NAMES } from '../../../dsp/digital/multimode-filter.ts';
import { LFO_SHAPE_NAMES } from '../../../dsp/digital/lfo.ts';
import { MOD_FX_NAMES } from '../../../dsp/digital/stereo-fx.ts';
import type { TelemetryFrame } from '../shared/messages.ts';
import {
  cloneLayers,
  PARAM_BY_ID,
  SCALE_NAMES,
  VECTOR_CURVE_NAMES,
  VECTOR_ENV_MODE_NAMES,
  type LaneConfig,
  type LaneName,
  type LayerConfig,
  type ParamId,
  type ParamState,
  type WavestateLanes,
  type WavestateLayers,
} from '../shared/params.ts';
import { LAYER_CORNERS } from '../shared/patch-spec.ts';
import { computeVectorWeights, formatInstrumentName } from '../shared/scales.ts';
import {
  createParamKnob,
  createSelectControl,
  makeEl,
  type KnobHandle,
  type SelectControlHandle,
} from './knob-control.ts';
import { createLayerCards, createWaveSeqEditor } from './wave-seq-editor.ts';

export interface WavestatePanelCallbacks {
  onParamChange: (id: ParamId, value: number) => void;
  onVectorChange: (x: number, y: number) => void;
  onLaneChange: (name: LaneName, config: LaneConfig) => void;
  onLanesChange: (lanes: WavestateLanes) => void;
  onLayerChange: (index: number, config: LayerConfig) => void;
  onStatus?: (message: string) => void;
}

export interface WavestatePanelInitialState {
  name: string;
  category: string;
  params: ParamState;
  lanes: WavestateLanes;
  layers: WavestateLayers;
}

export interface WavestatePanelHandle {
  readonly root: DocumentFragment;
  readonly controls: Map<ParamId, KnobHandle>;
  readonly vecXReadout: HTMLElement;
  readonly vecYReadout: HTMLElement;
  readonly midiPages: Map<string, HTMLElement>;
  setParamUI(id: ParamId, value: number): void;
  setAllParamsUI(params: ParamState): void;
  setLanesUI(lanes: WavestateLanes): void;
  setLayersUI(layers: WavestateLayers): void;
  setPresetMeta(name: string, category: string): void;
  setScopeVisible(visible: boolean): void;
  updateVectorUI(effX?: number, effY?: number): void;
  updateOledStatic(): void;
  drawFrame(
    telem: TelemetryFrame,
    vectorTrail: readonly { x: number; y: number }[],
    getScopeData: (outL: Float32Array<ArrayBuffer>, outR: Float32Array<ArrayBuffer>) => boolean,
  ): void;
}

export function buildWavestatePanel(
  initial: WavestatePanelInitialState,
  callbacks: WavestatePanelCallbacks,
): WavestatePanelHandle {
  const state: ParamState = { ...initial.params };
  let layers: WavestateLayers = cloneLayers(initial.layers);
  let activePresetName = initial.name;
  let activePresetCategory = initial.category;
  let scopeVisible = true;

  const controls = new Map<ParamId, KnobHandle>();
  const paramSelects = new Map<ParamId, SelectControlHandle>();

  const emitParam = (id: ParamId, value: number): void => {
    const spec = PARAM_BY_ID[id];
    const clamped = Math.max(spec.min, Math.min(spec.max, Number.isFinite(value) ? value : spec.default));
    state[id] = clamped;
    callbacks.onParamChange(id, clamped);
    if (id === 'vectorX' || id === 'vectorY') {
      updateVectorUI();
    }
    if (id === 'vectorCurve') {
      syncCurveButtons();
      updateVectorUI();
      updateOledStatic();
    }
    if (id === 'vectorEnvMode') {
      syncEnvModeButtons();
    }
    if (id === 'scaleQuantize') {
      updateOledStatic();
    }
  };

  // --------------------------------------------------------------------------
  // Row 1: Centerpiece OLED Display + Vector Joystick 2D Pad
  // --------------------------------------------------------------------------
  const heroGrid = makeEl('div', 'ws-hero-grid');

  // --- OLED Display ---
  const oledPlate = makeEl('section', 'ws-plate');
  oledPlate.setAttribute('aria-label', 'Performance OLED Display');
  const oled = makeEl('div', 'ws-oled');
  const oledTop = makeEl('div', 'ws-oled__top');
  const oledTitleWrap = makeEl('div');
  const oledPatch = makeEl('div', 'ws-oled__patch', activePresetName);
  const oledCat = makeEl('div', 'ws-oled__cat', `${activePresetCategory} · PERFORMANCE`);
  oledTitleWrap.append(oledPatch, oledCat);

  const oledBadges = makeEl('div', 'ws-oled__badges');
  const oledCurveBadge = makeEl('span', 'ws-oled__badge', 'SMOOTH');
  const oledScaleBadge = makeEl('span', 'ws-oled__badge ws-oled__badge--amber', 'SCALE: OFF');
  const oledVoicesBadge = makeEl('span', 'ws-oled__badge', '0 / 14 VOX');
  oledBadges.append(oledCurveBadge, oledScaleBadge, oledVoicesBadge);
  oledTop.append(oledTitleWrap, oledBadges);

  const oledLayersGrid = makeEl('div', 'ws-oled__layers');
  const oledLayerEls: Array<{
    root: HTMLElement;
    name: HTMLElement;
    pct: HTMLElement;
    fill: HTMLElement;
  }> = [];

  for (const corner of LAYER_CORNERS) {
    const row = makeEl('div', 'ws-oled-layer');
    row.style.setProperty('--layer-color', corner.color);
    const pill = makeEl('span', 'ws-oled-layer__id', corner.label);
    const name = makeEl('span', 'ws-oled-layer__name', formatInstrumentName(layers[corner.index]!.instrument));
    const pct = makeEl('span', 'ws-oled-layer__pct', '50%');
    const bar = makeEl('div', 'ws-oled-layer__bar');
    const fill = makeEl('span', 'ws-oled-layer__fill');
    bar.appendChild(fill);
    row.append(pill, name, pct, bar);
    oledLayersGrid.appendChild(row);
    oledLayerEls.push({ root: row, name, pct, fill });
  }

  const scopeWrap = makeEl('div', 'ws-scope-wrap');
  const scopeCanvas = makeEl('canvas', 'ws-scope-canvas');
  scopeCanvas.width = 640;
  scopeCanvas.height = 140;
  scopeCanvas.setAttribute('aria-label', 'Live stereo oscilloscope');
  scopeWrap.appendChild(scopeCanvas);

  const meterRow = makeEl('div', 'ws-oled__meter-row');
  const meterLbl = makeEl('span', '', 'OUT');
  const dbMeter = makeEl('div', 'ws-db-meter');
  const dbMeterFill = makeEl('div', 'ws-db-meter__fill');
  dbMeter.appendChild(dbMeterFill);
  const dbText = makeEl('span', '', '-∞ dB');
  meterRow.append(meterLbl, dbMeter, dbText);

  oled.append(oledTop, oledLayersGrid, scopeWrap, meterRow);
  oledPlate.appendChild(oled);

  // --- Vector Joystick 2D Pad ---
  const vecPlate = makeEl('section', 'ws-plate');
  vecPlate.setAttribute('aria-label', 'Vector Synthesis Joystick');
  const vecHead = makeEl('div', 'ws-plate__head');
  vecHead.append(
    makeEl('h2', 'ws-plate__title', 'VECTOR JOYSTICK'),
    makeEl('span', 'ws-plate__sub', 'A/B/C/D MORPH'),
  );

  const vecLayout = makeEl('div', 'ws-vector-layout');
  const vecPad = makeEl('div', 'ws-vector-pad');
  vecPad.tabIndex = 0;
  vecPad.setAttribute('role', 'application');
  vecPad.setAttribute(
    'aria-label',
    'Vector joystick X/Y pad. Drag or use arrow keys to morph between layers A, B, C, and D.',
  );

  const vecCanvas = makeEl('canvas', 'ws-vector-canvas');
  vecCanvas.width = 240;
  vecCanvas.height = 240;

  const cornerLabels: HTMLElement[] = [
    makeEl('span', 'ws-vector-corner ws-vector-corner--a', 'A 50%'),
    makeEl('span', 'ws-vector-corner ws-vector-corner--b', 'B 50%'),
    makeEl('span', 'ws-vector-corner ws-vector-corner--c', 'C 50%'),
    makeEl('span', 'ws-vector-corner ws-vector-corner--d', 'D 50%'),
  ];
  const vecEnvDot = makeEl('div', 'ws-vector-env-dot');
  const vecPuck = makeEl('div', 'ws-vector-puck');
  vecPad.append(vecCanvas, ...cornerLabels, vecEnvDot, vecPuck);

  const vecControls = makeEl('div', 'ws-vector-controls');
  const curveSeg = makeEl('div', 'ws-seg');
  curveSeg.setAttribute('role', 'group');
  curveSeg.setAttribute('aria-label', 'Vector volume curve');
  const curveSmoothBtn = makeEl('button', 'ws-seg__btn', VECTOR_CURVE_NAMES[0].toUpperCase());
  curveSmoothBtn.type = 'button';
  const curveLoudBtn = makeEl('button', 'ws-seg__btn', VECTOR_CURVE_NAMES[1].toUpperCase());
  curveLoudBtn.type = 'button';
  curveSeg.append(curveSmoothBtn, curveLoudBtn);

  const envModeSeg = makeEl('div', 'ws-seg');
  envModeSeg.setAttribute('role', 'group');
  envModeSeg.setAttribute('aria-label', 'Vector envelope mode');
  const envLoopBtn = makeEl('button', 'ws-seg__btn', VECTOR_ENV_MODE_NAMES[0].toUpperCase());
  envLoopBtn.type = 'button';
  const envOneShotBtn = makeEl('button', 'ws-seg__btn', VECTOR_ENV_MODE_NAMES[1].toUpperCase());
  envOneShotBtn.type = 'button';
  envModeSeg.append(envLoopBtn, envOneShotBtn);

  const vecKnobsRow = makeEl('div', 'ws-vector-knobs');
  const vecRateKnob = createParamKnob(PARAM_BY_ID.vectorEnvRate, state.vectorEnvRate, emitParam, {
    accent: 'amber',
    compact: true,
    label: 'ENV RATE',
  });
  const vecDepthKnob = createParamKnob(PARAM_BY_ID.vectorEnvDepth, state.vectorEnvDepth, emitParam, {
    accent: 'amber',
    compact: true,
    label: 'ENV DEPTH',
  });
  controls.set('vectorEnvRate', vecRateKnob);
  controls.set('vectorEnvDepth', vecDepthKnob);
  vecKnobsRow.append(vecRateKnob.element, vecDepthKnob.element);

  const vecXyReadout = makeEl('div', 'ws-vector-xy');
  const vecXReadout = makeEl('span', 'ws-vector-xy__axis', 'X: 0%');
  const vecXySep = makeEl('span', undefined, ' · ');
  const vecYReadout = makeEl('span', 'ws-vector-xy__axis', 'Y: 0%');
  vecXyReadout.append(vecXReadout, vecXySep, vecYReadout);
  const vecCenterBtn = makeEl('button', 'ws-btn', 'CENTER XY');
  vecCenterBtn.type = 'button';
  vecControls.append(curveSeg, envModeSeg, vecKnobsRow, vecXyReadout, vecCenterBtn);
  vecLayout.append(vecPad, vecControls);
  vecPlate.append(vecHead, vecLayout);
  heroGrid.append(oledPlate, vecPlate);

  const syncCurveButtons = (): void => {
    const isLoud = Math.round(state.vectorCurve) === 1;
    curveSmoothBtn.setAttribute('aria-pressed', String(!isLoud));
    curveLoudBtn.setAttribute('aria-pressed', String(isLoud));
  };
  const syncEnvModeButtons = (): void => {
    const isOneShot = Math.round(state.vectorEnvMode) === 1;
    envLoopBtn.setAttribute('aria-pressed', String(!isOneShot));
    envOneShotBtn.setAttribute('aria-pressed', String(isOneShot));
  };

  curveSmoothBtn.addEventListener('click', () => emitParam('vectorCurve', 0));
  curveLoudBtn.addEventListener('click', () => emitParam('vectorCurve', 1));
  envLoopBtn.addEventListener('click', () => emitParam('vectorEnvMode', 0));
  envOneShotBtn.addEventListener('click', () => emitParam('vectorEnvMode', 1));
  vecCenterBtn.addEventListener('click', () => {
    state.vectorX = 0.5;
    state.vectorY = 0.5;
    callbacks.onVectorChange(0.5, 0.5);
    updateVectorUI();
  });

  // Pointer & keyboard control for Vector Joystick 2D Pad
  let vecDragId: number | null = null;
  const applyVecPointer = (ev: PointerEvent): void => {
    const rect = vecPad.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height));
    state.vectorX = x;
    state.vectorY = y;
    callbacks.onVectorChange(x, y);
    updateVectorUI();
  };
  vecPad.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    vecPad.focus({ preventScroll: true });
    vecDragId = ev.pointerId;
    vecPad.setPointerCapture(ev.pointerId);
    applyVecPointer(ev);
  });
  vecPad.addEventListener('pointermove', (ev) => {
    if (vecDragId === ev.pointerId) applyVecPointer(ev);
  });
  const endVecDrag = (ev: PointerEvent): void => {
    if (vecDragId === ev.pointerId) {
      vecDragId = null;
      if (vecPad.hasPointerCapture(ev.pointerId)) vecPad.releasePointerCapture(ev.pointerId);
    }
  };
  vecPad.addEventListener('pointerup', endVecDrag);
  vecPad.addEventListener('pointercancel', endVecDrag);
  vecPad.addEventListener('dblclick', () => {
    state.vectorX = 0.5;
    state.vectorY = 0.5;
    callbacks.onVectorChange(0.5, 0.5);
    updateVectorUI();
  });
  vecPad.addEventListener('keydown', (ev) => {
    const step = ev.shiftKey ? 0.01 : 0.05;
    let handled = true;
    if (ev.key === 'ArrowLeft') state.vectorX = Math.max(0, state.vectorX - step);
    else if (ev.key === 'ArrowRight') state.vectorX = Math.min(1, state.vectorX + step);
    else if (ev.key === 'ArrowUp') state.vectorY = Math.max(0, state.vectorY - step);
    else if (ev.key === 'ArrowDown') state.vectorY = Math.min(1, state.vectorY + step);
    else handled = false;
    if (handled) {
      ev.preventDefault();
      callbacks.onVectorChange(state.vectorX, state.vectorY);
      updateVectorUI();
    }
  });

  // --------------------------------------------------------------------------
  // Row 2: Wave Sequencing 2.0 — 6-Lane Independent Timeline Editor
  // --------------------------------------------------------------------------
  const waveSeq = createWaveSeqEditor(state, initial.lanes, {
    onParamChange: emitParam,
    onLaneChange: callbacks.onLaneChange,
    onLanesChange: callbacks.onLanesChange,
    onStatus: callbacks.onStatus,
  });

  // --------------------------------------------------------------------------
  // Row 3: 4 Layer Cards (A / B / C / D)
  // --------------------------------------------------------------------------
  const layerCards = createLayerCards(layers, (idx, safe) => {
    layers[idx] = safe;
    callbacks.onLayerChange(idx, safe);
    updateOledStatic();
  });

  // --------------------------------------------------------------------------
  // Row 4: Synth Engine Rotary Knob Modules
  // --------------------------------------------------------------------------
  const modGrid = makeEl('div', 'ws-modules-grid');

  const addKnob = (parent: HTMLElement, id: ParamId, accent: 'blue' | 'amber' | 'teal' | 'violet' = 'blue'): void => {
    const h = createParamKnob(PARAM_BY_ID[id], state[id], emitParam, { accent });
    controls.set(id, h);
    parent.appendChild(h.element);
  };

  const addSelect = (parent: HTMLElement, id: ParamId, label: string, options: readonly string[]): void => {
    const h = createSelectControl(id, label, options, state[id], (v) => emitParam(id, v));
    paramSelects.set(id, h);
    parent.appendChild(h.element);
  };

  // 1. Mod Knobs (8 primary wavestate knobs)
  const modKnobsPlate = makeEl('section', 'ws-plate ws-mod-panel--modknobs');
  modKnobsPlate.appendChild(makeEl('h2', 'ws-plate__title', 'MOD KNOBS'));
  const mkRow = makeEl('div', 'ws-knob-row ws-knob-row--4');
  for (const [id, ac] of [
    ['sequenceRate', 'amber'],
    ['crossfade', 'amber'],
    ['sequenceDepth', 'amber'],
    ['cutoff', 'blue'],
    ['resonance', 'blue'],
    ['drive', 'violet'],
    ['delayMix', 'teal'],
    ['reverbMix', 'teal'],
  ] as const) {
    addKnob(mkRow, id, ac);
  }
  modKnobsPlate.appendChild(mkRow);

  // 2. Filter
  const filterPlate = makeEl('section', 'ws-plate ws-mod-panel--filter');
  filterPlate.appendChild(makeEl('h2', 'ws-plate__title', 'FILTER · 11 MODELS'));
  const filterTop = makeEl('div', 'ws-filter-top');
  addSelect(filterTop, 'filterType', 'MODEL', DIGITAL_FILTER_NAMES);
  const fRow = makeEl('div', 'ws-knob-row');
  addKnob(fRow, 'filterDrive', 'violet');
  addKnob(fRow, 'filterEnvAmt', 'blue');
  addKnob(fRow, 'keyTrack', 'blue');
  filterPlate.append(filterTop, fRow);

  // 3. Amp EG
  const ampPlate = makeEl('section', 'ws-plate ws-mod-panel--amp');
  ampPlate.appendChild(makeEl('h2', 'ws-plate__title', 'AMP EG'));
  const ampRow = makeEl('div', 'ws-knob-row');
  addKnob(ampRow, 'attack', 'amber');
  addKnob(ampRow, 'decay', 'amber');
  addKnob(ampRow, 'sustain', 'amber');
  addKnob(ampRow, 'release', 'amber');
  ampPlate.appendChild(ampRow);

  // 4. Filter EG
  const fegPlate = makeEl('section', 'ws-plate ws-mod-panel--feg');
  fegPlate.appendChild(makeEl('h2', 'ws-plate__title', 'FILTER EG'));
  const fegRow = makeEl('div', 'ws-knob-row ws-knob-row--4');
  addKnob(fegRow, 'filterAttack', 'blue');
  addKnob(fegRow, 'filterDecay', 'blue');
  addKnob(fegRow, 'filterSustain', 'blue');
  addKnob(fegRow, 'filterRelease', 'blue');
  fegPlate.appendChild(fegRow);

  // 5. LFO 1 & LFO 2
  const lfoPlate = makeEl('section', 'ws-plate ws-mod-panel--lfos');
  lfoPlate.appendChild(makeEl('h2', 'ws-plate__title', 'MODULATION · LFO 1 / LFO 2'));
  const lfoSplit = makeEl('div', 'ws-lfo-split');

  const lfo1Box = makeEl('div', 'ws-subbox');
  lfo1Box.appendChild(makeEl('span', 'ws-subbox__label', 'LFO 1 · CUTOFF / PITCH'));
  addSelect(lfo1Box, 'lfoShape', 'SHAPE', LFO_SHAPE_NAMES);
  const lfo1Row = makeEl('div', 'ws-knob-row');
  addKnob(lfo1Row, 'lfoRate', 'blue');
  addKnob(lfo1Row, 'lfoDepth', 'blue');
  addKnob(lfo1Row, 'lfoPitchAmt', 'violet');
  lfo1Box.appendChild(lfo1Row);

  const lfo2Box = makeEl('div', 'ws-subbox');
  lfo2Box.appendChild(makeEl('span', 'ws-subbox__label', 'LFO 2 · VECTOR / PAN'));
  addSelect(lfo2Box, 'lfo2Shape', 'SHAPE', LFO_SHAPE_NAMES);
  const lfo2Row = makeEl('div', 'ws-knob-row');
  addKnob(lfo2Row, 'lfo2Rate', 'teal');
  addKnob(lfo2Row, 'lfo2Depth', 'teal');
  lfo2Box.appendChild(lfo2Row);

  lfoSplit.append(lfo1Box, lfo2Box);
  lfoPlate.appendChild(lfoSplit);

  // 6. Stereo FX Rack & Master
  const fxPlate = makeEl('section', 'ws-plate ws-mod-panel--fx');
  fxPlate.appendChild(makeEl('h2', 'ws-plate__title', 'STEREO FX RACK & MASTER'));
  const fxTop = makeEl('div', 'ws-filter-top');
  addSelect(fxTop, 'modType', 'MOD FX TYPE', MOD_FX_NAMES);
  const fxRow = makeEl('div', 'ws-knob-row ws-knob-row--fx');
  addKnob(fxRow, 'modMix', 'teal');
  addKnob(fxRow, 'modRate', 'teal');
  addKnob(fxRow, 'delayTime', 'blue');
  addKnob(fxRow, 'delayFeedback', 'blue');
  addKnob(fxRow, 'reverbSize', 'violet');
  addKnob(fxRow, 'stereoWidth', 'teal');
  addKnob(fxRow, 'toneTilt', 'amber');
  addKnob(fxRow, 'volume', 'amber');
  fxPlate.append(fxTop, fxRow);

  modGrid.append(modKnobsPlate, filterPlate, ampPlate, fegPlate, lfoPlate, fxPlate);

  const midiPages = new Map<string, HTMLElement>([
    ['vector', vecPlate],
    ['mod_seq', modKnobsPlate],
    ['mod_tone_fx', modKnobsPlate],
    ['filter', filterPlate],
    ['amp_eg', ampPlate],
    ['filter_eg', fegPlate],
    ['lfo1', lfo1Box],
    ['lfo2', lfo2Box],
    ['fx_mod_dly', fxPlate],
    ['fx_space_master', fxPlate],
  ]);

  // --------------------------------------------------------------------------
  // UI Sync & Live Rendering
  // --------------------------------------------------------------------------
  const updateOledStatic = (): void => {
    oledPatch.textContent = activePresetName;
    oledCat.textContent = `${activePresetCategory} · WAVE SEQ 2.0`;
    oledCurveBadge.textContent = VECTOR_CURVE_NAMES[Math.round(state.vectorCurve) === 1 ? 1 : 0].toUpperCase();
    oledScaleBadge.textContent = `SCALE: ${(SCALE_NAMES[Math.round(state.scaleQuantize)] ?? 'Off').toUpperCase()}`;
    for (let i = 0; i < 4; i++) {
      const ui = oledLayerEls[i]!;
      ui.name.textContent = formatInstrumentName(layers[i]!.instrument);
      ui.root.dataset.enabled = String(layers[i]!.enabled);
    }
  };

  const updateVectorUI = (effX = state.vectorX, effY = state.vectorY): void => {
    vecPuck.style.left = `${(state.vectorX * 100).toFixed(1)}%`;
    vecPuck.style.top = `${(state.vectorY * 100).toFixed(1)}%`;
    vecEnvDot.style.left = `${(effX * 100).toFixed(1)}%`;
    vecEnvDot.style.top = `${(effY * 100).toFixed(1)}%`;
    vecEnvDot.hidden = state.vectorEnvDepth < 0.01 && state.lfo2Depth < 0.01;
    vecXReadout.textContent = `X: ${Math.round((state.vectorX - 0.5) * 200)}%`;
    vecYReadout.textContent = `Y: ${Math.round((state.vectorY - 0.5) * 200)}%`;

    const weights = computeVectorWeights(effX, effY, state.vectorCurve);
    const letters = ['A', 'B', 'C', 'D'] as const;
    for (let i = 0; i < 4; i++) {
      const pct = Math.round(weights[i]! * 100);
      cornerLabels[i]!.textContent = `${letters[i]} ${pct}%`;
      oledLayerEls[i]!.pct.textContent = `${pct}%`;
      oledLayerEls[i]!.fill.style.inlineSize = `${pct}%`;
    }
    layerCards.setWeights(weights);
  };

  const setParamUI = (id: ParamId, value: number): void => {
    const spec = PARAM_BY_ID[id];
    const clamped = Math.max(spec.min, Math.min(spec.max, Number.isFinite(value) ? value : spec.default));
    state[id] = clamped;
    controls.get(id)?.setValue(clamped);
    paramSelects.get(id)?.setValue(clamped);
    waveSeq.setParamUI(id, clamped);
    if (id === 'vectorX' || id === 'vectorY') {
      updateVectorUI();
    }
    if (id === 'vectorCurve') {
      syncCurveButtons();
      updateVectorUI();
      updateOledStatic();
    }
    if (id === 'vectorEnvMode') {
      syncEnvModeButtons();
    }
    if (id === 'scaleQuantize') {
      updateOledStatic();
    }
  };

  const setAllParamsUI = (params: ParamState): void => {
    Object.assign(state, params);
    for (const [id, handle] of controls) handle.setValue(state[id]);
    for (const [id, handle] of paramSelects) handle.setValue(state[id]);
    waveSeq.setParamUI('scaleQuantize', state.scaleQuantize);
    waveSeq.setParamUI('stepSeqTarget', state.stepSeqTarget);
    waveSeq.setParamUI('sample', state.sample);
    waveSeq.setParamUI('masterResetSteps', state.masterResetSteps);
    waveSeq.setParamUI('stepProbability', state.stepProbability);
    syncCurveButtons();
    syncEnvModeButtons();
    updateVectorUI();
    updateOledStatic();
  };

  const setLayersUI = (nextLayers: WavestateLayers): void => {
    layers = cloneLayers(nextLayers);
    layerCards.setLayersUI(layers);
    updateOledStatic();
  };

  const scopeCtx = scopeCanvas.getContext('2d');
  const vecCtx = vecCanvas.getContext('2d');
  const scopeL = new Float32Array(new ArrayBuffer(1024 * 4));
  const scopeR = new Float32Array(new ArrayBuffer(1024 * 4));

  const drawFrame = (
    telem: TelemetryFrame,
    vectorTrail: readonly { x: number; y: number }[],
    getScopeData: (outL: Float32Array<ArrayBuffer>, outR: Float32Array<ArrayBuffer>) => boolean,
  ): void => {
    waveSeq.updatePlayheads([
      telem.stepTiming,
      telem.stepSample,
      telem.stepPitch,
      telem.stepShape,
      telem.stepGate,
      telem.stepMod,
    ]);

    // OLED metrics & Vector orbit trace
    oledVoicesBadge.textContent = `${telem.activeVoices} / 14 VOX`;
    const db = telem.peak > 0.0005 ? 20 * Math.log10(telem.peak) : -60;
    dbText.textContent = telem.peak > 0.0005 ? `${db.toFixed(1)} dB` : '-∞ dB';
    dbMeterFill.style.inlineSize = `${Math.max(0, Math.min(100, (telem.peak / 0.96) * 100)).toFixed(1)}%`;
    updateVectorUI(
      telem.activeVoices > 0 ? telem.vectorX : state.vectorX,
      telem.activeVoices > 0 ? telem.vectorY : state.vectorY,
    );

    if (vecCtx) {
      const w = vecCanvas.width;
      const h = vecCanvas.height;
      vecCtx.clearRect(0, 0, w, h);
      if (state.vectorEnvDepth > 0.01) {
        vecCtx.strokeStyle = 'rgba(245, 181, 87, 0.35)';
        vecCtx.lineWidth = 1.5;
        vecCtx.beginPath();
        vecCtx.ellipse(
          state.vectorX * w,
          state.vectorY * h,
          state.vectorEnvDepth * 0.46 * w,
          state.vectorEnvDepth * 0.42 * h,
          0,
          0,
          Math.PI * 2,
        );
        vecCtx.stroke();
      }
      if (vectorTrail.length > 1) {
        vecCtx.strokeStyle = 'rgba(94, 168, 255, 0.5)';
        vecCtx.lineWidth = 2;
        vecCtx.beginPath();
        for (let i = 0; i < vectorTrail.length; i++) {
          const pt = vectorTrail[i]!;
          if (i === 0) vecCtx.moveTo(pt.x * w, pt.y * h);
          else vecCtx.lineTo(pt.x * w, pt.y * h);
        }
        vecCtx.stroke();
      }
    }

    // Stereo Oscilloscope
    if (scopeVisible && scopeCtx) {
      const w = scopeCanvas.width;
      const h = scopeCanvas.height;
      scopeCtx.clearRect(0, 0, w, h);
      const hasData = getScopeData(scopeL, scopeR);
      if (hasData) {
        const drawTrace = (buf: Float32Array, stroke: string): void => {
          scopeCtx.strokeStyle = stroke;
          scopeCtx.lineWidth = 2;
          scopeCtx.beginPath();
          for (let i = 0; i < buf.length; i += 2) {
            const x = (i / (buf.length - 1)) * w;
            const y = h * 0.5 - buf[i]! * h * 0.44;
            if (i === 0) scopeCtx.moveTo(x, y);
            else scopeCtx.lineTo(x, y);
          }
          scopeCtx.stroke();
        };
        drawTrace(scopeR, 'rgba(245, 181, 87, 0.72)');
        drawTrace(scopeL, '#5ea8ff');
      }
    }
  };

  syncCurveButtons();
  syncEnvModeButtons();
  updateVectorUI();
  updateOledStatic();

  const root = document.createDocumentFragment();
  root.append(heroGrid, waveSeq.root, layerCards.root, modGrid);

  return {
    root,
    controls,
    vecXReadout,
    vecYReadout,
    midiPages,
    setParamUI,
    setAllParamsUI,
    setLanesUI: (nextLanes) => waveSeq.setLanesUI(nextLanes),
    setLayersUI,
    setPresetMeta(name: string, category: string): void {
      activePresetName = name;
      activePresetCategory = category;
      updateOledStatic();
    },
    setScopeVisible(visible: boolean): void {
      scopeVisible = visible;
      scopeWrap.hidden = !visible;
    },
    updateVectorUI,
    updateOledStatic,
    drawFrame,
  };
}
