import '../styles/wavestate.css';
import { DIGITAL_FILTER_NAMES } from '../../../dsp/digital/multimode-filter.ts';
import { LFO_SHAPE_NAMES } from '../../../dsp/digital/lfo.ts';
import { MOD_FX_NAMES } from '../../../dsp/digital/stereo-fx.ts';
import { Arpeggiator } from '../../../audio/arpeggiator.ts';
import { MidiController, midiNormToBpm } from '../../../audio/midi.ts';
import { MidiSectionPager, mapMidiNormToSpec } from '../../../audio/midi-pager.ts';
import { createMidiPageHighlighter } from '../../../apps/shared/midi-page-ui.ts';
import type { ArpMode } from '../../../shared/messages.ts';
import { AudioEngine } from '../audio/audio-engine.ts';
import { WAVESTATE_MIDI_PAGES } from '../shared/midi-pages.ts';
import { PRESETS, type Preset } from '../presets/factory-presets.ts';
import {
  deleteUserPreset,
  exportPresetJson,
  importPresetJson,
  loadUserPresets,
  saveUserPreset,
} from '../presets/storage.ts';
import type { TelemetryFrame } from '../shared/messages.ts';
import {
  clampLaneConfig,
  clampLayerConfig,
  cloneLanes,
  cloneLayers,
  createDefaultLanes,
  createDefaultParams,
  INSTRUMENT_CATALOG,
  LANE_META,
  LANE_NAMES,
  MAX_STEPS,
  PARAM_BY_ID,
  SCALE_NAMES,
  STEP_SEQ_TARGET_NAMES,
  VECTOR_CURVE_NAMES,
  VECTOR_ENV_MODE_NAMES,
  type LaneConfig,
  type LaneName,
  type ParamId,
  type ParamState,
  type WavestateLanes,
  type WavestateLayers,
} from '../shared/params.ts';
import { LAYER_CORNERS } from '../shared/patch-spec.ts';
import { computeVectorWeights, formatInstrumentName, midiToNoteName } from '../shared/scales.ts';
import {
  createGenericKnob,
  createParamKnob,
  createSelectControl,
  type KnobHandle,
  type SelectControlHandle,
} from './knob-control.ts';

const LANE_COLORS: Record<LaneName, string> = {
  timing: '#5ea8ff',
  sample: '#45d4c5',
  pitch: '#a084ff',
  shape: '#f5b557',
  gate: '#5be09d',
  stepSeq: '#ff8a65',
};

const ARP_MODES: readonly ArpMode[] = ['off', 'up', 'down', 'updown', 'random'];
const ARP_MODE_LABELS: readonly string[] = ['Off', 'Up', 'Down', 'Up-Down', 'Random'];

// QWERTY -> semitone offset relative to base keyboard octave
const QWERTY_MAP: Record<string, number> = {
  z: 0, s: 1, x: 2, d: 3, c: 4, v: 5, g: 6, b: 7, h: 8, n: 9, j: 10, m: 11, ',': 12,
  q: 12, '2': 13, w: 14, '3': 15, e: 16, r: 17, '5': 18, t: 19, '6': 20, y: 21, '7': 22, u: 23,
  i: 24, '9': 25, o: 26, '0': 27, p: 28,
};

function makeEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function formatStepValue(lane: LaneName, value: number): string {
  switch (lane) {
    case 'timing':
      return `${value.toFixed(value % 1 === 0 ? 0 : value * 2 % 1 === 0 ? 1 : 2)}×`;
    case 'pitch': {
      const r = Math.round(value);
      return r > 0 ? `+${r}` : `${r}`;
    }
    case 'shape':
      return value < 0.38 ? `Plk ${Math.round(value * 100)}` : value > 0.62 ? `Swl ${Math.round(value * 100)}` : `Flat`;
    case 'gate':
      return `${Math.round(value * 100)}%`;
    case 'stepSeq': {
      const pct = Math.round(value * 100);
      return pct > 0 ? `+${pct}` : `${pct}`;
    }
    case 'sample':
      return INSTRUMENT_CATALOG[Math.round(value)]?.short ?? 'STR';
  }
}

export function mountPanel(container: HTMLElement): { dispose(): void } {
  const engine = new AudioEngine();
  let userPresets: Preset[] = loadUserPresets();
  let activePresetIdx = 0; // index in combined list [factory..., user...]
  let activePresetName = PRESETS[0]!.name;
  let activePresetCategory = PRESETS[0]!.category;
  let activePresetDesc = PRESETS[0]!.description;

  const state: ParamState = { ...createDefaultParams(), ...PRESETS[0]!.params };
  let lanes: WavestateLanes = cloneLanes(PRESETS[0]!.lanes);
  let layers: WavestateLayers = cloneLayers(PRESETS[0]!.layers);

  // Live telemetry state
  let telem: TelemetryFrame = {
    type: 'telemetry',
    peak: 0,
    rms: 0,
    activeVoices: 0,
    vectorX: state.vectorX,
    vectorY: state.vectorY,
    stepTiming: lanes.timing.loopStart,
    stepSample: lanes.sample.loopStart,
    stepPitch: lanes.pitch.loopStart,
    stepShape: lanes.shape.loopStart,
    stepGate: lanes.gate.loopStart,
    stepMod: lanes.stepSeq.loopStart,
  };
  let scopeVisible = true;
  let showProbRows = false;
  let audioStarted = false;
  let holdActive = false;
  let octaveOffset = 0; // -2..+2 for QWERTY
  const heldQwerty = new Set<string>();
  const heldMidiNotes = new Set<number>();
  const activePointerNotes = new Map<number, number>();
  const keyButtons = new Map<number, HTMLButtonElement>();
  const vectorTrail: Array<{ x: number; y: number }> = [];

  // Control registries for full bidirectional sync
  const paramKnobs = new Map<ParamId, KnobHandle>();
  const paramSelects = new Map<ParamId, SelectControlHandle>();
  const cleanups: Array<() => void> = [];

  // Note routing through Arpeggiator
  const sendEngineNoteOn = (midi: number, velocity: number): void => {
    engine.noteOn(midi, velocity);
    const btn = keyButtons.get(midi);
    if (btn) btn.setAttribute('aria-pressed', 'true');
  };
  const sendEngineNoteOff = (midi: number): void => {
    engine.noteOff(midi);
    const btn = keyButtons.get(midi);
    if (btn) btn.setAttribute('aria-pressed', 'false');
  };

  const arp = new Arpeggiator({
    onNoteOn: (midi, vel) => sendEngineNoteOn(midi, vel),
    onNoteOff: (midi) => sendEngineNoteOff(midi),
  });

  const triggerNoteOn = (midi: number, velocity = 0.85): void => {
    const note = Math.max(0, Math.min(127, Math.round(midi)));
    if (holdActive && arp.getMode() === 'off' && heldMidiNotes.has(note)) {
      heldMidiNotes.delete(note);
      arp.noteOff(note);
      return;
    }
    heldMidiNotes.add(note);
    arp.noteOn(note, velocity);
  };
  const triggerNoteOff = (midi: number): void => {
    const note = Math.max(0, Math.min(127, Math.round(midi)));
    if (holdActive) return;
    heldMidiNotes.delete(note);
    arp.noteOff(note);
  };

  const setParamValue = (id: ParamId, value: number, push = true): void => {
    const spec = PARAM_BY_ID[id];
    const clamped = Math.max(spec.min, Math.min(spec.max, Number.isFinite(value) ? value : spec.default));
    state[id] = clamped;
    if (push) engine.setParam(id, clamped);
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
    if (id === 'sample') {
      sampleShiftInput.value = String(Math.round(clamped));
    }
    if (id === 'masterResetSteps') {
      resetStepsInput.value = String(Math.round(clamped));
    }
    if (id === 'stepProbability') {
      globalProbInput.value = String(Math.round(clamped));
    }
  };

  // ==========================================================================
  // Root DOM Skeleton
  // ==========================================================================
  const root = makeEl('section', 'wavestate-root');
  root.setAttribute('aria-label', 'Korg wavestate Wave Sequencing Synthesizer');
  const chassis = makeEl('div', 'ws-chassis');
  root.appendChild(chassis);

  // --------------------------------------------------------------------------
  // Top Hardware Toolbar
  // --------------------------------------------------------------------------
  const toolbar = makeEl('header', 'ws-toolbar');
  const brand = makeEl('div', 'ws-brand');
  brand.append(
    makeEl('span', 'ws-brand__korg', 'KORG'),
    makeEl('h1', 'ws-brand__model', 'wavestate'),
    makeEl('span', 'ws-brand__tag', 'WAVE SEQUENCING SYNTHESIZER'),
  );

  const actions = makeEl('div', 'ws-toolbar__actions');
  const audioBtn = makeEl('button', 'ws-btn ws-btn--audio', '⏻ START AUDIO');
  audioBtn.type = 'button';
  audioBtn.setAttribute('aria-pressed', 'false');

  const presetBar = makeEl('div', 'ws-preset-bar');
  const prevBtn = makeEl('button', 'ws-btn ws-btn--icon', '◀');
  prevBtn.type = 'button';
  prevBtn.setAttribute('aria-label', 'Previous preset');
  const presetSelect = makeEl('select', 'ws-preset-select');
  presetSelect.id = 'ws-preset-select';
  presetSelect.setAttribute('aria-label', 'Select Performance preset');
  const nextBtn = makeEl('button', 'ws-btn ws-btn--icon', '▶');
  nextBtn.type = 'button';
  nextBtn.setAttribute('aria-label', 'Next preset');
  presetBar.append(prevBtn, presetSelect, nextBtn);

  const saveBtn = makeEl('button', 'ws-btn', 'SAVE');
  saveBtn.type = 'button';
  const delBtn = makeEl('button', 'ws-btn ws-btn--danger', 'DEL');
  delBtn.type = 'button';
  delBtn.hidden = true;
  const exportBtn = makeEl('button', 'ws-btn', 'EXPORT');
  exportBtn.type = 'button';
  const importBtn = makeEl('button', 'ws-btn', 'IMPORT');
  importBtn.type = 'button';
  const importInput = makeEl('input');
  importInput.type = 'file';
  importInput.accept = '.json,application/json';
  importInput.hidden = true;

  const scopeBtn = makeEl('button', 'ws-btn ws-btn--toggle', 'SCOPE');
  scopeBtn.type = 'button';
  scopeBtn.setAttribute('aria-pressed', 'true');
  const manualBtn = makeEl('button', 'ws-btn', 'MANUAL');
  manualBtn.type = 'button';

  actions.append(audioBtn, presetBar, saveBtn, delBtn, exportBtn, importBtn, importInput, scopeBtn, manualBtn);
  toolbar.append(brand, actions);
  chassis.appendChild(toolbar);

  // Status strip
  const statusStrip = makeEl('div', 'ws-status-strip');
  const statusMsg = makeEl('span', 'ws-status-strip__msg', 'AUDIO OFF — Click Start Audio to play.');
  statusMsg.setAttribute('role', 'status');
  statusMsg.setAttribute('aria-live', 'polite');
  const statusDesc = makeEl('span', 'ws-status-strip__desc', activePresetDesc);
  const disclaimer = makeEl('span', 'ws-status-strip__disclaimer', 'Original procedural multi-wave synth (not Korg ROM)');
  statusStrip.append(statusMsg, statusDesc, disclaimer);
  chassis.appendChild(statusStrip);

  const setStatus = (msg: string): void => {
    statusMsg.textContent = msg;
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
  vecPad.setAttribute('aria-label', 'Vector joystick X/Y pad. Drag or use arrow keys to morph between layers A, B, C, and D.');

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
  const vecRateKnob = createParamKnob(PARAM_BY_ID.vectorEnvRate, state.vectorEnvRate, (id, v) => setParamValue(id, v), {
    accent: 'amber',
    compact: true,
    label: 'ENV RATE',
  });
  const vecDepthKnob = createParamKnob(PARAM_BY_ID.vectorEnvDepth, state.vectorEnvDepth, (id, v) => setParamValue(id, v), {
    accent: 'amber',
    compact: true,
    label: 'ENV DEPTH',
  });
  paramKnobs.set('vectorEnvRate', vecRateKnob);
  paramKnobs.set('vectorEnvDepth', vecDepthKnob);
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
  chassis.appendChild(heroGrid);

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

  curveSmoothBtn.addEventListener('click', () => setParamValue('vectorCurve', 0));
  curveLoudBtn.addEventListener('click', () => setParamValue('vectorCurve', 1));
  envLoopBtn.addEventListener('click', () => setParamValue('vectorEnvMode', 0));
  envOneShotBtn.addEventListener('click', () => setParamValue('vectorEnvMode', 1));
  vecCenterBtn.addEventListener('click', () => {
    state.vectorX = 0.5;
    state.vectorY = 0.5;
    engine.setVector(0.5, 0.5);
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
    engine.setVector(x, y);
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
    engine.setVector(0.5, 0.5);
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
      engine.setVector(state.vectorX, state.vectorY);
      updateVectorUI();
    }
  });

  // --------------------------------------------------------------------------
  // Row 2: Wave Sequencing 2.0 — 6-Lane Independent Timeline Editor
  // --------------------------------------------------------------------------
  const seqPlate = makeEl('section', 'ws-plate');
  seqPlate.setAttribute('aria-label', 'Wave Sequencing 2.0 6-Lane Timeline');
  const seqHead = makeEl('div', 'ws-plate__head');
  seqHead.appendChild(makeEl('h2', 'ws-plate__title', 'WAVE SEQUENCING 2.0 · 6 INDEPENDENT LANES'));

  const seqHeadCtrls = makeEl('div', 'ws-seq-head-controls');

  // Fit-to-Scale
  const scaleWrap = makeEl('label', 'ws-seq-inline-ctrl', 'SCALE');
  const scaleSelect = makeEl('select');
  SCALE_NAMES.forEach((n, i) => {
    const o = makeEl('option', undefined, n);
    o.value = String(i);
    scaleSelect.appendChild(o);
  });
  scaleSelect.value = String(Math.round(state.scaleQuantize));
  scaleSelect.addEventListener('change', () => setParamValue('scaleQuantize', Number(scaleSelect.value)));
  scaleWrap.appendChild(scaleSelect);

  // Step Seq Destination
  const destWrap = makeEl('label', 'ws-seq-inline-ctrl', 'SEQ→');
  const destSelect = makeEl('select');
  STEP_SEQ_TARGET_NAMES.forEach((n, i) => {
    const o = makeEl('option', undefined, n);
    o.value = String(i);
    destSelect.appendChild(o);
  });
  destSelect.value = String(Math.round(state.stepSeqTarget));
  destSelect.addEventListener('change', () => setParamValue('stepSeqTarget', Number(destSelect.value)));
  destWrap.appendChild(destSelect);

  // Sample Shift
  const sampleShiftWrap = makeEl('label', 'ws-seq-inline-ctrl', 'SMPL +');
  const sampleShiftInput = makeEl('input');
  sampleShiftInput.type = 'number';
  sampleShiftInput.min = '0';
  sampleShiftInput.max = '15';
  sampleShiftInput.value = String(Math.round(state.sample));
  sampleShiftInput.setAttribute('aria-label', 'Global sample lane shift');
  sampleShiftInput.addEventListener('change', () => setParamValue('sample', Number(sampleShiftInput.value)));
  sampleShiftWrap.appendChild(sampleShiftInput);

  // Master Reset Steps
  const resetWrap = makeEl('label', 'ws-seq-inline-ctrl', 'RESET');
  const resetStepsInput = makeEl('input');
  resetStepsInput.type = 'number';
  resetStepsInput.min = '0';
  resetStepsInput.max = '32';
  resetStepsInput.value = String(Math.round(state.masterResetSteps));
  resetStepsInput.setAttribute('aria-label', 'Master reset step count (0 for off)');
  resetStepsInput.addEventListener('change', () => setParamValue('masterResetSteps', Number(resetStepsInput.value)));
  resetWrap.appendChild(resetStepsInput);

  // Global Step Probability
  const probWrap = makeEl('label', 'ws-seq-inline-ctrl', 'PROB %');
  const globalProbInput = makeEl('input');
  globalProbInput.type = 'number';
  globalProbInput.min = '0';
  globalProbInput.max = '100';
  globalProbInput.value = String(Math.round(state.stepProbability));
  globalProbInput.setAttribute('aria-label', 'Global step probability percent');
  globalProbInput.addEventListener('change', () => setParamValue('stepProbability', Number(globalProbInput.value)));
  probWrap.appendChild(globalProbInput);

  const probToggleBtn = makeEl('button', 'ws-btn ws-btn--amber', 'STEP PROB');
  probToggleBtn.type = 'button';
  probToggleBtn.setAttribute('aria-pressed', 'false');

  const randBtn = makeEl('button', 'ws-btn', 'RANDOMIZE');
  randBtn.type = 'button';
  const initLanesBtn = makeEl('button', 'ws-btn', 'INIT LANES');
  initLanesBtn.type = 'button';

  seqHeadCtrls.append(scaleWrap, destWrap, sampleShiftWrap, resetWrap, probWrap, probToggleBtn, randBtn, initLanesBtn);
  seqHead.appendChild(seqHeadCtrls);

  const lanesWrap = makeEl('div', 'ws-lanes');

  interface StepCellUI {
    cell: HTMLElement;
    fill?: HTMLElement;
    val?: HTMLElement;
    sampleSel?: HTMLSelectElement;
    probWrap: HTMLElement;
    probInput: HTMLInputElement;
  }
  interface LaneRowUI {
    lenSel: HTMLSelectElement;
    loopStartSel: HTMLSelectElement;
    steps: StepCellUI[];
  }
  const laneUIs = {} as Record<LaneName, LaneRowUI>;

  const syncLaneRow = (name: LaneName): void => {
    const cfg = lanes[name];
    const meta = LANE_META[name];
    const ui = laneUIs[name];
    ui.lenSel.value = String(cfg.length);
    ui.loopStartSel.value = String(cfg.loopStart);
    for (let i = 0; i < MAX_STEPS; i++) {
      const s = ui.steps[i]!;
      const inactive = i >= cfg.length;
      const inLoop = !inactive && i >= cfg.loopStart && i <= cfg.loopEnd;
      s.cell.dataset.inactive = String(inactive);
      s.cell.dataset.inLoop = String(inLoop);
      s.cell.dataset.loopStart = String(!inactive && i === cfg.loopStart);
      s.cell.dataset.loopEnd = String(!inactive && i === cfg.loopEnd);
      const val = cfg.steps[i] ?? meta.defaultVal;
      if (name === 'sample' && s.sampleSel) {
        s.sampleSel.value = String(Math.round(val));
      } else if (s.val && s.fill) {
        s.val.textContent = formatStepValue(name, val);
        const norm = (val - meta.min) / (meta.max - meta.min || 1);
        const pct = name === 'stepSeq' || name === 'pitch'
          ? Math.max(8, Math.abs(norm - 0.5) * 140)
          : Math.max(8, norm * 92);
        s.fill.style.blockSize = `${Math.min(94, pct).toFixed(1)}%`;
      }
      s.probInput.value = String(cfg.probability[i] ?? 100);
      s.probWrap.hidden = !showProbRows;
    }
  };

  const syncAllLanes = (): void => {
    for (const name of LANE_NAMES) syncLaneRow(name);
  };

  const pushLane = (name: LaneName, next: LaneConfig): void => {
    const safe = clampLaneConfig(name, next);
    lanes[name] = safe;
    engine.setLane(name, safe);
    syncLaneRow(name);
  };

  for (const name of LANE_NAMES) {
    const meta = LANE_META[name];
    const row = makeEl('div', 'ws-lane-row');
    row.style.setProperty('--lane-color', LANE_COLORS[name]);

    const info = makeEl('div', 'ws-lane-info');
    info.appendChild(makeEl('div', 'ws-lane-info__title', meta.label));
    const metaRow = makeEl('div', 'ws-lane-info__meta');

    const lenLbl = makeEl('label', undefined, 'LEN ');
    const lenSel = makeEl('select');
    lenSel.setAttribute('aria-label', `${meta.label} lane length`);
    for (let k = 1; k <= MAX_STEPS; k++) {
      const o = makeEl('option', undefined, String(k));
      o.value = String(k);
      lenSel.appendChild(o);
    }
    lenLbl.appendChild(lenSel);

    const lsLbl = makeEl('label', undefined, 'LP ');
    const loopStartSel = makeEl('select');
    loopStartSel.setAttribute('aria-label', `${meta.label} loop start step`);
    for (let k = 0; k < MAX_STEPS; k++) {
      const o = makeEl('option', undefined, String(k + 1));
      o.value = String(k);
      loopStartSel.appendChild(o);
    }
    lsLbl.appendChild(loopStartSel);

    lenSel.addEventListener('change', () => {
      const newLen = Number(lenSel.value);
      const cur = lanes[name];
      pushLane(name, {
        ...cur,
        length: newLen,
        loopStart: Math.min(cur.loopStart, newLen - 1),
        loopEnd: newLen - 1,
      });
    });

    loopStartSel.addEventListener('change', () => {
      const newStart = Number(loopStartSel.value);
      const cur = lanes[name];
      pushLane(name, {
        ...cur,
        loopStart: Math.min(newStart, cur.length - 1),
        loopEnd: Math.max(cur.loopEnd, Math.min(newStart, cur.length - 1)),
      });
    });

    metaRow.append(lenLbl, lsLbl);
    info.appendChild(metaRow);
    row.appendChild(info);

    const stepsUI: StepCellUI[] = [];
    for (let i = 0; i < MAX_STEPS; i++) {
      const cell = makeEl('div', name === 'sample' ? 'ws-step ws-step--sample' : 'ws-step ws-step--drag');
      const idxEl = makeEl('span', 'ws-step__idx', String(i + 1));
      const led = makeEl('span', 'ws-step__led');
      led.setAttribute('aria-hidden', 'true');
      cell.append(idxEl, led);

      const probWrapEl = makeEl('div', 'ws-step__prob');
      probWrapEl.hidden = !showProbRows;
      const probInput = makeEl('input');
      probInput.type = 'range';
      probInput.min = '0';
      probInput.max = '100';
      probInput.step = '5';
      probInput.value = '100';
      probInput.setAttribute('aria-label', `${meta.label} step ${i + 1} probability`);
      probInput.addEventListener('pointerdown', (ev) => ev.stopPropagation());
      probInput.addEventListener('input', () => {
        const cur = lanes[name];
        const nextProb = [...cur.probability];
        nextProb[i] = Number(probInput.value);
        pushLane(name, { ...cur, probability: nextProb });
      });
      probWrapEl.appendChild(probInput);

      if (name === 'sample') {
        const sampleSel = makeEl('select', 'ws-mini-select');
        sampleSel.setAttribute('aria-label', `Sample step ${i + 1} instrument`);
        for (const inst of INSTRUMENT_CATALOG) {
          const o = makeEl('option', undefined, `${inst.short} · ${inst.name}`);
          o.value = String(inst.index);
          sampleSel.appendChild(o);
        }
        sampleSel.addEventListener('change', () => {
          const cur = lanes.sample;
          const nextSteps = [...cur.steps];
          nextSteps[i] = Number(sampleSel.value);
          pushLane('sample', { ...cur, steps: nextSteps });
        });
        cell.append(sampleSel, probWrapEl);
        stepsUI.push({ cell, sampleSel, probWrap: probWrapEl, probInput });
      } else {
        const fill = makeEl('span', 'ws-step__fill');
        const val = makeEl('span', 'ws-step__val', '');
        cell.append(fill, val, probWrapEl);
        cell.title = `Drag vertically to edit ${meta.label} step ${i + 1} (double-click to reset)`;

        let dragId: number | null = null;
        let startY = 0;
        let startVal = meta.defaultVal;
        cell.addEventListener('pointerdown', (ev) => {
          if (ev.button !== 0 || ev.target === probInput) return;
          dragId = ev.pointerId;
          startY = ev.clientY;
          startVal = lanes[name].steps[i] ?? meta.defaultVal;
          cell.setPointerCapture(ev.pointerId);
        });
        cell.addEventListener('pointermove', (ev) => {
          if (dragId !== ev.pointerId) return;
          const dy = startY - ev.clientY;
          const span = meta.max - meta.min;
          const raw = startVal + (dy / 96) * span;
          const snapped = Math.round((raw - meta.min) / meta.step) * meta.step + meta.min;
          const clamped = Math.max(meta.min, Math.min(meta.max, Number(snapped.toFixed(4))));
          const cur = lanes[name];
          if (cur.steps[i] === clamped) return;
          const nextSteps = [...cur.steps];
          nextSteps[i] = clamped;
          pushLane(name, { ...cur, steps: nextSteps });
        });
        const stopStepDrag = (ev: PointerEvent): void => {
          if (dragId === ev.pointerId) {
            dragId = null;
            if (cell.hasPointerCapture(ev.pointerId)) cell.releasePointerCapture(ev.pointerId);
          }
        };
        cell.addEventListener('pointerup', stopStepDrag);
        cell.addEventListener('pointercancel', stopStepDrag);
        cell.addEventListener('dblclick', () => {
          const cur = lanes[name];
          const nextSteps = [...cur.steps];
          nextSteps[i] = meta.defaultVal;
          pushLane(name, { ...cur, steps: nextSteps });
        });
        stepsUI.push({ cell, fill, val, probWrap: probWrapEl, probInput });
      }

      row.appendChild(cell);
    }

    laneUIs[name] = { lenSel, loopStartSel, steps: stepsUI };
    lanesWrap.appendChild(row);
  }

  probToggleBtn.addEventListener('click', () => {
    showProbRows = !showProbRows;
    probToggleBtn.setAttribute('aria-pressed', String(showProbRows));
    syncAllLanes();
  });

  randBtn.addEventListener('click', () => {
    const scaleChoices = [0, 7, 12, 5, 3, -5, 10, 14, 4, 9];
    const timings = [0.5, 0.5, 0.75, 1.0, 1.5, 2.0];
    const randInt = (lo: number, hi: number): number => lo + Math.floor(Math.random() * (hi - lo + 1));
    const next: WavestateLanes = {
      timing: clampLaneConfig('timing', {
        length: randInt(3, 8),
        loopStart: 0,
        steps: Array.from({ length: MAX_STEPS }, () => timings[randInt(0, timings.length - 1)]!),
      }),
      sample: clampLaneConfig('sample', {
        length: randInt(3, 8),
        loopStart: 0,
        steps: Array.from({ length: MAX_STEPS }, () => randInt(0, 15)),
      }),
      pitch: clampLaneConfig('pitch', {
        length: randInt(3, 8),
        loopStart: 0,
        steps: Array.from({ length: MAX_STEPS }, () => scaleChoices[randInt(0, scaleChoices.length - 1)]!),
      }),
      shape: clampLaneConfig('shape', {
        length: randInt(2, 6),
        loopStart: 0,
        steps: Array.from({ length: MAX_STEPS }, () => Number((0.1 + Math.random() * 0.8).toFixed(2))),
      }),
      gate: clampLaneConfig('gate', {
        length: randInt(3, 7),
        loopStart: 0,
        steps: Array.from({ length: MAX_STEPS }, () => Number((0.25 + Math.random() * 0.75).toFixed(2))),
      }),
      stepSeq: clampLaneConfig('stepSeq', {
        length: randInt(3, 8),
        loopStart: 0,
        steps: Array.from({ length: MAX_STEPS }, () => Number((-0.85 + Math.random() * 1.7).toFixed(2))),
      }),
    };
    lanes = next;
    engine.setLanes(next);
    syncAllLanes();
    setStatus('Generated new 6-lane polyrhythmic Wave Sequence.');
  });

  initLanesBtn.addEventListener('click', () => {
    lanes = createDefaultLanes();
    engine.setLanes(lanes);
    syncAllLanes();
    setStatus('Wave Sequence lanes reset to default.');
  });

  seqPlate.append(seqHead, lanesWrap);
  chassis.appendChild(seqPlate);

  // --------------------------------------------------------------------------
  // Row 3: 4 Layer Cards (A / B / C / D)
  // --------------------------------------------------------------------------
  const layersGrid = makeEl('section', 'ws-layers-grid');
  layersGrid.setAttribute('aria-label', 'Four Synth Layers A, B, C, and D');

  interface LayerCardUI {
    card: HTMLElement;
    toggleBtn: HTMLButtonElement;
    weightEl: HTMLElement;
    instSel: HTMLSelectElement;
    octKnob: KnobHandle;
    detuneKnob: KnobHandle;
    panKnob: KnobHandle;
    lvlKnob: KnobHandle;
    cutKnob: KnobHandle;
  }
  const layerUIs: LayerCardUI[] = [];

  for (const corner of LAYER_CORNERS) {
    const idx = corner.index;
    const accent = idx === 0 ? 'blue' : idx === 1 ? 'teal' : idx === 2 ? 'violet' : 'amber';
    const card = makeEl('div', 'ws-layer-card');
    card.style.setProperty('--layer-color', corner.color);

    const head = makeEl('div', 'ws-layer-card__head');
    const badge = makeEl('div', 'ws-layer-card__badge');
    badge.append(
      makeEl('span', 'ws-layer-card__pill', corner.label),
      makeEl('span', undefined, idx === 0 ? 'LAYER A · SEQ' : `LAYER ${corner.label}`),
    );
    const weightEl = makeEl('span', 'ws-layer-card__wt', '50%');
    const toggleBtn = makeEl('button', 'ws-layer-card__toggle', 'ON');
    toggleBtn.type = 'button';
    head.append(badge, weightEl, toggleBtn);

    const instSel = makeEl('select', 'ws-layer-card__inst');
    instSel.setAttribute('aria-label', `Layer ${corner.label} instrument`);
    for (const inst of INSTRUMENT_CATALOG) {
      const o = makeEl('option', undefined, `${inst.name} (${inst.category})`);
      o.value = String(inst.index);
      instSel.appendChild(o);
    }

    const updateLayer = (patch: Partial<typeof layers[0]>): void => {
      const safe = clampLayerConfig({ ...layers[idx]!, ...patch }, layers[idx]!.instrument);
      layers[idx] = safe;
      engine.setLayer(idx, safe);
      card.dataset.enabled = String(safe.enabled);
      toggleBtn.setAttribute('aria-pressed', String(safe.enabled));
      toggleBtn.textContent = safe.enabled ? 'ON' : 'OFF';
      updateOledStatic();
    };

    toggleBtn.addEventListener('click', () => updateLayer({ enabled: !layers[idx]!.enabled }));
    instSel.addEventListener('change', () => updateLayer({ instrument: Number(instSel.value) }));

    const knobsRow = makeEl('div', 'ws-layer-card__knobs');
    const octKnob = createGenericKnob({
      id: `layer-${idx}-oct`,
      label: 'OCT',
      min: -2,
      max: 2,
      step: 1,
      defaultValue: 0,
      initial: layers[idx]!.octave,
      bipolar: true,
      compact: true,
      accent,
      format: (v) => (v > 0 ? `+${Math.round(v)}` : `${Math.round(v)}`),
      onChange: (v) => updateLayer({ octave: v }),
    });
    const detuneKnob = createGenericKnob({
      id: `layer-${idx}-det`,
      label: 'DETUNE',
      min: -50,
      max: 50,
      step: 1,
      defaultValue: 0,
      initial: layers[idx]!.detune,
      bipolar: true,
      compact: true,
      accent,
      format: (v) => `${v > 0 ? '+' : ''}${Math.round(v)}c`,
      onChange: (v) => updateLayer({ detune: v }),
    });
    const panKnob = createGenericKnob({
      id: `layer-${idx}-pan`,
      label: 'PAN',
      min: -1,
      max: 1,
      step: 0.02,
      defaultValue: 0,
      initial: layers[idx]!.pan,
      bipolar: true,
      compact: true,
      accent,
      format: (v) => (Math.abs(v) < 0.03 ? 'C' : v < 0 ? `L${Math.round(-v * 100)}` : `R${Math.round(v * 100)}`),
      onChange: (v) => updateLayer({ pan: v }),
    });
    const lvlKnob = createGenericKnob({
      id: `layer-${idx}-lvl`,
      label: 'LEVEL',
      min: 0,
      max: 1,
      step: 0.01,
      defaultValue: 0.85,
      initial: layers[idx]!.level,
      compact: true,
      accent,
      format: (v) => `${Math.round(v * 100)}%`,
      onChange: (v) => updateLayer({ level: v }),
    });
    const cutKnob = createGenericKnob({
      id: `layer-${idx}-cut`,
      label: 'CUTOFF',
      min: -1,
      max: 1,
      step: 0.02,
      defaultValue: 0,
      initial: layers[idx]!.cutoffOffset,
      bipolar: true,
      compact: true,
      accent,
      format: (v) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}%`,
      onChange: (v) => updateLayer({ cutoffOffset: v }),
    });

    knobsRow.append(octKnob.element, detuneKnob.element, panKnob.element, lvlKnob.element, cutKnob.element);
    card.append(head, instSel, knobsRow);
    layersGrid.appendChild(card);
    layerUIs.push({ card, toggleBtn, weightEl, instSel, octKnob, detuneKnob, panKnob, lvlKnob, cutKnob });
  }
  chassis.appendChild(layersGrid);

  const syncLayerCards = (): void => {
    for (let i = 0; i < 4; i++) {
      const cfg = layers[i]!;
      const ui = layerUIs[i]!;
      ui.card.dataset.enabled = String(cfg.enabled);
      ui.toggleBtn.setAttribute('aria-pressed', String(cfg.enabled));
      ui.toggleBtn.textContent = cfg.enabled ? 'ON' : 'OFF';
      ui.instSel.value = String(cfg.instrument);
      ui.octKnob.setValue(cfg.octave);
      ui.detuneKnob.setValue(cfg.detune);
      ui.panKnob.setValue(cfg.pan);
      ui.lvlKnob.setValue(cfg.level);
      ui.cutKnob.setValue(cfg.cutoffOffset);
    }
  };

  // --------------------------------------------------------------------------
  // Row 4: Synth Engine Rotary Knob Modules
  // --------------------------------------------------------------------------
  const modGrid = makeEl('div', 'ws-modules-grid');

  const addKnob = (parent: HTMLElement, id: ParamId, accent: 'blue' | 'amber' | 'teal' | 'violet' = 'blue'): void => {
    const h = createParamKnob(PARAM_BY_ID[id], state[id], (pid, v) => setParamValue(pid, v), { accent });
    paramKnobs.set(id, h);
    parent.appendChild(h.element);
  };

  const addSelect = (parent: HTMLElement, id: ParamId, label: string, options: readonly string[]): void => {
    const h = createSelectControl(id, label, options, state[id], (v) => setParamValue(id, v));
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
  chassis.appendChild(modGrid);

  // --------------------------------------------------------------------------
  // Row 5: Performance Deck & 37-Key Keyboard (C2–C5)
  // --------------------------------------------------------------------------
  const perfPlate = makeEl('section', 'ws-plate');
  perfPlate.setAttribute('aria-label', 'Performance Deck and 37-Key Keyboard');

  const perfBar = makeEl('div', 'ws-perf-bar');
  const perfLeft = makeEl('div', 'ws-perf-group');

  const octLabel = makeEl('span', 'ws-seq-inline-ctrl', 'OCT 0');
  const octDown = makeEl('button', 'ws-btn ws-btn--icon', '−');
  octDown.type = 'button';
  octDown.setAttribute('aria-label', 'Octave down');
  const octUp = makeEl('button', 'ws-btn ws-btn--icon', '+');
  octUp.type = 'button';
  octUp.setAttribute('aria-label', 'Octave up');
  const syncOct = (): void => {
    octLabel.textContent = `OCT ${octaveOffset > 0 ? `+${octaveOffset}` : octaveOffset}`;
  };
  octDown.addEventListener('click', () => { octaveOffset = Math.max(-2, octaveOffset - 1); syncOct(); });
  octUp.addEventListener('click', () => { octaveOffset = Math.min(2, octaveOffset + 1); syncOct(); });

  const arpWrap = makeEl('label', 'ws-seq-inline-ctrl', 'ARP');
  const arpSel = makeEl('select');
  ARP_MODES.forEach((m, i) => {
    const o = makeEl('option', undefined, ARP_MODE_LABELS[i]);
    o.value = m;
    arpSel.appendChild(o);
  });
  arpSel.addEventListener('change', () => arp.setMode(arpSel.value as ArpMode));
  arpWrap.appendChild(arpSel);

  const bpmWrap = makeEl('label', 'ws-seq-inline-ctrl', 'BPM');
  const bpmInput = makeEl('input');
  bpmInput.type = 'number';
  bpmInput.min = '40';
  bpmInput.max = '300';
  bpmInput.value = '120';
  bpmInput.addEventListener('change', () => arp.setBpm(Number(bpmInput.value)));
  bpmWrap.appendChild(bpmInput);

  const latchBtn = makeEl('button', 'ws-btn ws-btn--toggle', 'LATCH');
  latchBtn.type = 'button';
  latchBtn.setAttribute('aria-pressed', 'false');
  latchBtn.addEventListener('click', () => {
    const next = !arp.isLatch();
    arp.setLatch(next);
    latchBtn.setAttribute('aria-pressed', String(next));
  });

  const holdBtn = makeEl('button', 'ws-btn ws-btn--amber', 'HOLD');
  holdBtn.type = 'button';
  holdBtn.setAttribute('aria-pressed', 'false');
  holdBtn.addEventListener('click', () => {
    holdActive = !holdActive;
    holdBtn.setAttribute('aria-pressed', String(holdActive));
    engine.setSustain(holdActive);
    if (!holdActive) {
      for (const m of Array.from(heldMidiNotes)) {
        arp.noteOff(m);
      }
      heldMidiNotes.clear();
    }
  });

  const panicBtn = makeEl('button', 'ws-btn ws-btn--danger', 'PANIC');
  panicBtn.type = 'button';
  panicBtn.addEventListener('click', () => {
    holdActive = false;
    holdBtn.setAttribute('aria-pressed', 'false');
    heldMidiNotes.clear();
    arp.clear();
    engine.panic();
    for (const btn of keyButtons.values()) btn.setAttribute('aria-pressed', 'false');
    setStatus('All notes & FX tails cleared.');
  });

  perfLeft.append(octDown, octLabel, octUp, arpWrap, bpmWrap, latchBtn, holdBtn, panicBtn);

  const midiStatusWrap = makeEl('div', 'ws-midi-status');
  const midiLed = makeEl('span', 'ws-midi-led');
  midiLed.dataset.connected = 'false';
  const midiText = makeEl('span', undefined, 'MIDI: Initializing…');
  midiStatusWrap.append(midiLed, midiText);

  perfBar.append(perfLeft, midiStatusWrap);

  const keybedWrap = makeEl('div', 'ws-keybed-wrap');
  const wheels = makeEl('div', 'ws-wheels');

  const pbWrap = makeEl('div', 'ws-wheel');
  const pbInput = makeEl('input', 'ws-wheel__input');
  pbInput.type = 'range';
  pbInput.min = '-1';
  pbInput.max = '1';
  pbInput.step = '0.01';
  pbInput.value = '0';
  pbInput.setAttribute('aria-label', 'Pitch bend wheel');
  pbInput.addEventListener('input', () => engine.setPitchBend(Number(pbInput.value)));
  const resetPb = (): void => { pbInput.value = '0'; engine.setPitchBend(0); };
  pbInput.addEventListener('pointerup', resetPb);
  pbInput.addEventListener('pointercancel', resetPb);
  pbInput.addEventListener('keyup', resetPb);
  pbWrap.append(pbInput, makeEl('span', 'ws-wheel__label', 'BEND'));

  const modWrap = makeEl('div', 'ws-wheel');
  const modInput = makeEl('input', 'ws-wheel__input');
  modInput.type = 'range';
  modInput.min = '0';
  modInput.max = '1';
  modInput.step = '0.01';
  modInput.value = '0';
  modInput.setAttribute('aria-label', 'Modulation wheel');
  modInput.addEventListener('input', () => engine.setModWheel(Number(modInput.value)));
  modWrap.append(modInput, makeEl('span', 'ws-wheel__label', 'MOD'));
  wheels.append(pbWrap, modWrap);

  const keyScroll = makeEl('div', 'ws-keyboard-scroll');
  const keyboard = makeEl('div', 'ws-keyboard');
  keyboard.setAttribute('aria-label', '37-note keyboard C2 to C5');

  const blackPcs = new Set([1, 3, 6, 8, 10]);
  let whiteIdx = 0;
  for (let midi = 36; midi <= 72; midi++) {
    const isBlack = blackPcs.has(midi % 12);
    const btn = makeEl('button', isBlack ? 'ws-key ws-key--black' : 'ws-key ws-key--white');
    btn.type = 'button';
    btn.dataset.midi = String(midi);
    btn.setAttribute('aria-pressed', 'false');
    btn.setAttribute('aria-label', midiToNoteName(midi));
    if (isBlack) {
      btn.style.left = `calc(${whiteIdx} * var(--ws-key-w) - var(--ws-key-b) / 2)`;
    } else {
      if (midi % 12 === 0) btn.textContent = midiToNoteName(midi);
      whiteIdx++;
    }
    keyButtons.set(midi, btn);
    keyboard.appendChild(btn);
  }

  const midiFromEvent = (ev: PointerEvent): number | null => {
    const hit = document.elementFromPoint(ev.clientX, ev.clientY);
    if (!(hit instanceof HTMLElement)) return null;
    const keyBtn = hit.closest('.ws-key');
    if (!(keyBtn instanceof HTMLElement) || !keyBtn.dataset.midi) return null;
    return Number(keyBtn.dataset.midi);
  };

  keyboard.addEventListener('pointerdown', (ev) => {
    const note = midiFromEvent(ev);
    if (note === null) return;
    ev.preventDefault();
    keyboard.setPointerCapture(ev.pointerId);
    activePointerNotes.set(ev.pointerId, note);
    triggerNoteOn(note, 0.85);
  });
  keyboard.addEventListener('pointermove', (ev) => {
    const prev = activePointerNotes.get(ev.pointerId);
    if (prev === undefined) return;
    const next = midiFromEvent(ev);
    if (next !== null && next !== prev) {
      triggerNoteOff(prev);
      activePointerNotes.set(ev.pointerId, next);
      triggerNoteOn(next, 0.82);
    }
  });
  const endKeyPointer = (ev: PointerEvent): void => {
    const prev = activePointerNotes.get(ev.pointerId);
    if (prev !== undefined) {
      activePointerNotes.delete(ev.pointerId);
      triggerNoteOff(prev);
    }
    if (keyboard.hasPointerCapture(ev.pointerId)) keyboard.releasePointerCapture(ev.pointerId);
  };
  keyboard.addEventListener('pointerup', endKeyPointer);
  keyboard.addEventListener('pointercancel', endKeyPointer);

  keyScroll.appendChild(keyboard);
  keybedWrap.append(wheels, keyScroll);
  perfPlate.append(perfBar, keybedWrap);
  chassis.appendChild(perfPlate);

  // --------------------------------------------------------------------------
  // Native Dialogs (inside .wavestate-root so scoped theme applies)
  // --------------------------------------------------------------------------
  const manualDialog = makeEl('dialog', 'ws-dialog');
  manualDialog.setAttribute('closedby', 'any');
  manualDialog.setAttribute('aria-label', 'Korg wavestate Reference Manual');
  const mInner = makeEl('div', 'ws-dialog__inner');
  const mHead = makeEl('div', 'ws-dialog__head');
  const mCloseBtn = makeEl('button', 'ws-btn', 'CLOSE');
  mCloseBtn.type = 'button';
  mHead.append(makeEl('h2', undefined, 'Korg wavestate · Wave Sequencing 2.0 Guide'), mCloseBtn);
  const mList = makeEl('ul');
  for (const text of [
    'Wave Sequencing 2.0 separates Timing, Sample, Pitch, Shape, Gate, and Step Seq into 6 independent lanes. Set different LEN (1–8) and LP Start values per lane to generate evolving polyrhythms that never feel static.',
    'Vector Joystick morphs smoothly across 4 independent stereo Layers: A (top-left, Sample Lane driven), B (top-right), C (bottom-right), and D (bottom-left). Switch between Smooth (classic equal-power Wavestation crossfade) and Loud (boosted constant headroom).',
    'Fit-to-Scale locks the Pitch lane strictly into Major, Minor, Pentatonic, Dorian, Lydian, or Whole Tone. Step Seq modulates Cutoff, Vector XY, or Stereo Pan.',
    '11 Filter models include clean TPT/ZDF 2/4-pole SVF filters, the 2× oversampled MS-20 Korg-35 Sallen-Key HPF/LPF, and a warm 4-pole Polysix ladder.',
    'Play with the 37-key keyboard (pointer glissando), QWERTY keys (Z–M lower octave, Q–P upper octave), or any Web MIDI controller.',
    'Disclaimer: This web synthesizer is an independent procedural approximation inspired by Korg wavestate concepts. All 16 instruments are mathematically synthesized multi-wave approximations — no Korg proprietary ROM samples or firmware are used.',
  ]) {
    mList.appendChild(makeEl('li', undefined, text));
  }
  mInner.append(mHead, mList);
  manualDialog.appendChild(mInner);
  root.appendChild(manualDialog);
  manualBtn.addEventListener('click', () => manualDialog.showModal());
  mCloseBtn.addEventListener('click', () => manualDialog.close());

  const saveDialog = makeEl('dialog', 'ws-dialog');
  saveDialog.setAttribute('closedby', 'any');
  saveDialog.setAttribute('aria-label', 'Save User Performance');
  const sInner = makeEl('div', 'ws-dialog__inner');
  const sHead = makeEl('div', 'ws-dialog__head');
  const sCloseBtn = makeEl('button', 'ws-btn', 'CANCEL');
  sCloseBtn.type = 'button';
  sHead.append(makeEl('h2', undefined, 'Save User Performance'), sCloseBtn);
  const nameRow = makeEl('div', 'ws-form-row');
  const nameLbl = makeEl('label', 'ws-ctrl-label', 'Performance Name');
  const nameInput = makeEl('input');
  nameInput.type = 'text';
  nameInput.maxLength = 48;
  nameLbl.htmlFor = 'ws-save-name';
  nameInput.id = 'ws-save-name';
  nameRow.append(nameLbl, nameInput);
  const sFoot = makeEl('div', 'ws-dialog__foot');
  const sConfirmBtn = makeEl('button', 'ws-btn ws-btn--audio', 'SAVE PATCH');
  sConfirmBtn.type = 'button';
  sFoot.appendChild(sConfirmBtn);
  sInner.append(sHead, nameRow, sFoot);
  saveDialog.appendChild(sInner);
  root.appendChild(saveDialog);
  sCloseBtn.addEventListener('click', () => saveDialog.close());

  // --------------------------------------------------------------------------
  // Preset Management
  // --------------------------------------------------------------------------
  const allPresets = (): Preset[] => [...PRESETS, ...userPresets];

  const rebuildPresetSelect = (): void => {
    presetSelect.innerHTML = '';
    const factoryGrp = makeEl('optgroup');
    factoryGrp.label = 'Factory (Original Procedural)';
    PRESETS.forEach((p, idx) => {
      const o = makeEl('option', undefined, `${String(idx + 1).padStart(2, '0')} · ${p.name}`);
      o.value = String(idx);
      factoryGrp.appendChild(o);
    });
    presetSelect.appendChild(factoryGrp);
    if (userPresets.length > 0) {
      const userGrp = makeEl('optgroup');
      userGrp.label = 'User Saved';
      userPresets.forEach((p, idx) => {
        const o = makeEl('option', undefined, `U${idx + 1} · ${p.name}`);
        o.value = String(PRESETS.length + idx);
        userGrp.appendChild(o);
      });
      presetSelect.appendChild(userGrp);
    }
    presetSelect.value = String(activePresetIdx);
    delBtn.hidden = activePresetIdx < PRESETS.length;
  };

  const applyPresetObject = (preset: Preset): void => {
    activePresetName = preset.name;
    activePresetCategory = preset.category;
    activePresetDesc = preset.description;
    Object.assign(state, preset.params);
    lanes = cloneLanes(preset.lanes);
    layers = cloneLayers(preset.layers);

    engine.setParams({ ...state });
    engine.setLanes(lanes);
    engine.setLayers(layers);

    for (const [id, handle] of paramKnobs) handle.setValue(state[id]);
    for (const [id, handle] of paramSelects) handle.setValue(state[id]);
    scaleSelect.value = String(Math.round(state.scaleQuantize));
    destSelect.value = String(Math.round(state.stepSeqTarget));
    sampleShiftInput.value = String(Math.round(state.sample));
    resetStepsInput.value = String(Math.round(state.masterResetSteps));
    globalProbInput.value = String(Math.round(state.stepProbability));

    syncCurveButtons();
    syncEnvModeButtons();
    syncAllLanes();
    syncLayerCards();
    updateVectorUI();
    updateOledStatic();
    statusDesc.textContent = preset.description;
  };

  const selectPresetByIndex = (idx: number): void => {
    const list = allPresets();
    const safeIdx = ((idx % list.length) + list.length) % list.length;
    activePresetIdx = safeIdx;
    const p = list[safeIdx]!;
    applyPresetObject(p);
    presetSelect.value = String(safeIdx);
    delBtn.hidden = safeIdx < PRESETS.length;
    setStatus(`Loaded: ${p.name}`);
  };

  presetSelect.addEventListener('change', () => selectPresetByIndex(Number(presetSelect.value)));
  prevBtn.addEventListener('click', () => selectPresetByIndex(activePresetIdx - 1));
  nextBtn.addEventListener('click', () => selectPresetByIndex(activePresetIdx + 1));

  saveBtn.addEventListener('click', () => {
    nameInput.value = activePresetIdx >= PRESETS.length ? activePresetName : `${activePresetName} Custom`;
    saveDialog.showModal();
    nameInput.select();
  });
  sConfirmBtn.addEventListener('click', () => {
    const trimmed = nameInput.value.trim();
    if (!trimmed) return;
    const patch: Preset = {
      name: trimmed,
      category: 'User',
      description: `User saved Performance based on ${activePresetName}.`,
      params: { ...state },
      lanes: cloneLanes(lanes),
      layers: cloneLayers(layers),
    };
    userPresets = saveUserPreset(patch);
    const savedIdx = userPresets.findIndex((p) => p.name.toLowerCase() === trimmed.toLowerCase());
    activePresetIdx = PRESETS.length + Math.max(0, savedIdx);
    activePresetName = trimmed;
    activePresetCategory = 'User';
    rebuildPresetSelect();
    updateOledStatic();
    saveDialog.close();
    setStatus(`Saved user patch: ${trimmed}`);
  });

  delBtn.addEventListener('click', () => {
    if (activePresetIdx < PRESETS.length) return;
    const target = userPresets[activePresetIdx - PRESETS.length];
    if (!target) return;
    userPresets = deleteUserPreset(target.name);
    activePresetIdx = 0;
    rebuildPresetSelect();
    selectPresetByIndex(0);
    setStatus(`Deleted user patch: ${target.name}`);
  });

  exportBtn.addEventListener('click', () => {
    const json = exportPresetJson({
      name: activePresetName,
      category: activePresetCategory,
      description: activePresetDesc,
      params: { ...state },
      lanes: cloneLanes(lanes),
      layers: cloneLayers(layers),
    });
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activePresetName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.wavestate.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatus(`Exported ${activePresetName}.wavestate.json`);
  });

  importBtn.addEventListener('click', () => importInput.click());
  importInput.addEventListener('change', () => {
    const file = importInput.files?.[0];
    if (!file) return;
    void file.text().then((txt) => {
      const parsed = importPresetJson(txt);
      importInput.value = '';
      if (!parsed) {
        setStatus('Import failed: invalid wavestate JSON patch.');
        return;
      }
      userPresets = saveUserPreset(parsed);
      const idx = userPresets.findIndex((p) => p.name.toLowerCase() === parsed.name.toLowerCase());
      activePresetIdx = PRESETS.length + Math.max(0, idx);
      rebuildPresetSelect();
      applyPresetObject(parsed);
      setStatus(`Imported patch: ${parsed.name}`);
    });
  });

  // Scope & Audio buttons
  scopeBtn.addEventListener('click', () => {
    scopeVisible = !scopeVisible;
    scopeBtn.setAttribute('aria-pressed', String(scopeVisible));
    scopeWrap.hidden = !scopeVisible;
  });

  audioBtn.addEventListener('click', () => {
    if (!audioStarted) {
      audioBtn.disabled = true;
      setStatus('Starting audio worklet…');
      void engine.start().then(() => {
        audioStarted = true;
        audioBtn.disabled = false;
        audioBtn.textContent = '● AUDIO ON';
        audioBtn.setAttribute('aria-pressed', 'true');
        setStatus(`AUDIO READY · ${Math.round(engine.getSampleRate() / 1000)} kHz stereo Wave Sequencing 2.0`);
      }).catch((err: unknown) => {
        audioBtn.disabled = false;
        setStatus(`Audio error: ${err instanceof Error ? err.message : 'failed to start'}`);
      });
    } else if (engine.isRunning()) {
      void engine.suspend().then(() => {
        audioBtn.textContent = '⏻ RESUME';
        audioBtn.setAttribute('aria-pressed', 'false');
        setStatus('Audio suspended.');
      });
    } else {
      void engine.start().then(() => {
        audioBtn.textContent = '● AUDIO ON';
        audioBtn.setAttribute('aria-pressed', 'true');
        setStatus('Audio resumed.');
      });
    }
  });

  // --------------------------------------------------------------------------
  // Live OLED, Vector Pad & Playhead Rendering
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
      layerUIs[i]!.weightEl.textContent = `${pct}%`;
    }
  };

  const unsubTelem = engine.onTelemetry((frame) => {
    telem = frame;
    vectorTrail.push({ x: frame.vectorX, y: frame.vectorY });
    if (vectorTrail.length > 38) vectorTrail.shift();
  });

  const scopeCtx = scopeCanvas.getContext('2d');
  const vecCtx = vecCanvas.getContext('2d');
  const scopeL = new Float32Array(new ArrayBuffer(1024 * 4));
  const scopeR = new Float32Array(new ArrayBuffer(1024 * 4));
  let rafId = 0;
  let lastPlayheads = [-1, -1, -1, -1, -1, -1];

  const drawFrame = (): void => {
    rafId = requestAnimationFrame(drawFrame);

    // Playhead LEDs across all 6 independent lanes
    const ph = [
      telem.stepTiming,
      telem.stepSample,
      telem.stepPitch,
      telem.stepShape,
      telem.stepGate,
      telem.stepMod,
    ];
    for (let li = 0; li < LANE_NAMES.length; li++) {
      const nextStep = ph[li]!;
      const prevStep = lastPlayheads[li]!;
      if (nextStep !== prevStep) {
        const ui = laneUIs[LANE_NAMES[li]!];
        if (prevStep >= 0 && prevStep < MAX_STEPS) ui.steps[prevStep]!.cell.dataset.playhead = 'false';
        if (nextStep >= 0 && nextStep < MAX_STEPS) ui.steps[nextStep]!.cell.dataset.playhead = 'true';
        lastPlayheads[li] = nextStep;
      }
    }

    // OLED metrics & Vector orbit trace
    oledVoicesBadge.textContent = `${telem.activeVoices} / 14 VOX`;
    const db = telem.peak > 0.0005 ? 20 * Math.log10(telem.peak) : -60;
    dbText.textContent = telem.peak > 0.0005 ? `${db.toFixed(1)} dB` : '-∞ dB';
    dbMeterFill.style.inlineSize = `${Math.max(0, Math.min(100, (telem.peak / 0.96) * 100)).toFixed(1)}%`;

    updateVectorUI(telem.activeVoices > 0 ? telem.vectorX : state.vectorX, telem.activeVoices > 0 ? telem.vectorY : state.vectorY);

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
      const hasData = engine.getScopeData(scopeL, scopeR);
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
  rafId = requestAnimationFrame(drawFrame);

  // --------------------------------------------------------------------------
  // MIDI & QWERTY Keyboard Handlers
  // --------------------------------------------------------------------------
  const midiPageHighlighter = createMidiPageHighlighter<ParamId>({
    pageElements: new Map<string, HTMLElement>([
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
    ]),
    getControlElement: (id) => {
      if (id === 'vectorX') return vecXReadout;
      if (id === 'vectorY') return vecYReadout;
      return paramKnobs.get(id)?.element;
    },
  });

  const midiPager = new MidiSectionPager<ParamId>({
    pages: WAVESTATE_MIDI_PAGES,
    initialPageId: 'vector',
    onParamCc: (param, norm) => {
      const value = mapMidiNormToSpec(norm, PARAM_BY_ID[param]);
      setParamValue(param, value);
      paramKnobs.get(param)?.setValue(value);
    },
    onPageChange: (snap) => {
      midiPageHighlighter.applyPage(snap, true);
      setStatus(`MIDI page: ${snap.badgeText}`);
    },
    onActivity: (snap) => {
      midiPageHighlighter.pulse(snap);
    },
  });
  midiPageHighlighter.applyPage(midiPager.getSnapshot(), false);

  const midi = new MidiController({
    onNoteOn: (note, vel) => triggerNoteOn(note, vel),
    onNoteOff: (note) => triggerNoteOff(note),
    onPitchBend: (b) => {
      pbInput.value = String(b);
      engine.setPitchBend(b);
    },
    onModWheel: (m) => {
      modInput.value = String(m);
      engine.setModWheel(m);
    },
    onSustain: (down) => {
      engine.setSustain(down);
    },
    onTempo: (norm) => {
      const bpm = midiNormToBpm(norm, 40, 300);
      bpmInput.value = String(bpm);
      arp.setBpm(bpm);
    },
    onControlChange: (cc, value) => {
      midiPager.handleControlChange(cc, value);
    },
    onStatusChange: (st) => {
      midiLed.dataset.connected = String(st.connected);
      midiText.textContent = st.label;
      midiPageHighlighter.setMidiConnected(st.connected);
    },
  });
  void midi.init();

  const onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.repeat || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (manualDialog.open || saveDialog.open) return;
    const target = ev.target;
    if (target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) return;
    const k = ev.key.toLowerCase();
    const semi = QWERTY_MAP[k];
    if (semi === undefined || heldQwerty.has(k)) return;
    heldQwerty.add(k);
    triggerNoteOn(48 + octaveOffset * 12 + semi, 0.85);
  };
  const onKeyUp = (ev: KeyboardEvent): void => {
    const k = ev.key.toLowerCase();
    const semi = QWERTY_MAP[k];
    if (semi === undefined || !heldQwerty.has(k)) return;
    heldQwerty.delete(k);
    triggerNoteOff(48 + octaveOffset * 12 + semi);
  };
  const onWindowBlur = (): void => {
    heldQwerty.clear();
    if (!holdActive) engine.allNotesOff();
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onWindowBlur);
  cleanups.push(() => {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onWindowBlur);
  });

  // Initial sync & mount
  rebuildPresetSelect();
  applyPresetObject(PRESETS[0]!);
  container.appendChild(root);

  return {
    dispose(): void {
      cancelAnimationFrame(rafId);
      unsubTelem();
      for (const fn of cleanups) fn();
      arp.dispose();
      midiPageHighlighter.dispose();
      midi.dispose();
      engine.dispose();
      root.remove();
    },
  };
}
