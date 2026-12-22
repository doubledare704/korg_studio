import { LFO_SHAPE_NAMES } from '../../../dsp/digital/lfo.ts';
import { DIGITAL_FILTER_NAMES } from '../../../dsp/digital/multimode-filter.ts';
import { MOD_FX_NAMES } from '../../../dsp/digital/stereo-fx.ts';
import {
  ALGORITHMS,
  ALGO_COUNT,
  OP_COUNT,
  type OpConfig,
} from '../shared/algorithms.ts';
import type { TelemetryFrame } from '../shared/messages.ts';
import {
  OP_LEVEL_IDS,
  OP_RATIO_IDS,
  PARAM_BY_ID,
  type ParamId,
  type ParamState,
} from '../shared/params.ts';
import { formatParamValue } from '../shared/scales.ts';
import {
  createOpsixKnob,
  createSelectField,
  svgEl,
  type KnobHandle,
} from './controls.ts';
import {
  createOperatorUI,
  renderAlgoSvg,
  renderOpOledSvg,
} from './operator-editor.ts';

export type OledTab = 'algo' | 'op' | 'scope';

export interface OpsixPanelCallbacks {
  initialParams: ParamState;
  initialOperators: readonly OpConfig[];
  onGlobalParamChange: (id: ParamId, value: number) => void;
  onOperatorChange: (opIndex: number, partial: Partial<OpConfig>) => void;
  onOledTabChange?: (tab: OledTab) => void;
}

export interface OpsixPanelHandle {
  readonly root: HTMLElement;
  readonly controls: ReadonlyMap<ParamId, HTMLElement>;
  readonly midiPages: ReadonlyMap<string, HTMLElement>;
  setGlobalParamUI(id: ParamId, value: number): void;
  setAllGlobalParamsUI(params: ParamState): void;
  setOperatorsUI(operators: readonly OpConfig[], algorithm: number): void;
  setAlgorithmUI(algorithm: number, operators: readonly OpConfig[]): void;
  setOledTab(tab: OledTab): void;
  getOledTab(): OledTab;
  toggleScope(): void;
  getSelectedOp(): number;
  selectOperator(idx: number): void;
  updateTelemetry(frame: TelemetryFrame): void;
  drawFrame(
    getScopeData: (outL: Float32Array<ArrayBuffer>, outR: Float32Array<ArrayBuffer>) => boolean,
    getSpectrumData: (out: Uint8Array<ArrayBuffer>) => boolean,
  ): void;
}

export function buildOpsixPanel(callbacks: OpsixPanelCallbacks): OpsixPanelHandle {
  let currentAlgorithm = callbacks.initialParams.algorithm;
  let currentOperators: OpConfig[] = callbacks.initialOperators.map((o) => ({ ...o }));
  let selectedOp = 0;
  let oledTab: OledTab = 'algo';

  const globalKnobs = new Map<ParamId, KnobHandle>();
  const globalSelects = new Map<ParamId, { setValue(i: number): void }>();
  const unisonButtons: HTMLButtonElement[] = [];

  const root = document.createElement('div');
  root.className = 'opsix-chassis';

  const centerpiece = document.createElement('div');
  centerpiece.className = 'opsix-centerpiece';

  // --- Operator Mixer & Selected Operator Editor ---
  const operatorUI = createOperatorUI({
    initialOperators: currentOperators,
    initialSelectedOp: selectedOp,
    onSelectOperator: (idx) => selectOperator(idx),
    onUpdateOperator: (opIndex, partial) => callbacks.onOperatorChange(opIndex, partial),
  });

  // --- Glowing OLED Display ---
  const oledPanel = document.createElement('section');
  oledPanel.className = 'opsix-module opsix-oled-panel';

  const oledBezel = document.createElement('div');
  oledBezel.className = 'opsix-oled-bezel';

  const oledTabs = document.createElement('div');
  oledTabs.className = 'opsix-oled-tabs';
  oledTabs.setAttribute('role', 'tablist');
  oledTabs.setAttribute('aria-label', 'OLED display view');

  const tabButtons = new Map<OledTab, HTMLButtonElement>();
  const tabDefs: readonly { id: OledTab; label: string }[] = [
    { id: 'algo', label: 'ALGO' },
    { id: 'op', label: 'OP EDIT' },
    { id: 'scope', label: 'SCOPE' },
  ];
  for (const td of tabDefs) {
    const b = document.createElement('button');
    b.type = 'button';
    b.role = 'tab';
    b.className = 'opsix-oled-tab';
    b.textContent = td.label;
    b.setAttribute('aria-selected', String(td.id === oledTab));
    b.addEventListener('click', () => setOledTab(td.id));
    tabButtons.set(td.id, b);
    oledTabs.appendChild(b);
  }

  const oledScreen = document.createElement('div');
  oledScreen.className = 'opsix-oled-screen';

  // ALGO view (SVG live diagram)
  const algoView = document.createElement('div');
  algoView.className = 'opsix-oled-view';
  const algoTitleRow = document.createElement('div');
  algoTitleRow.className = 'opsix-oled-meta';
  const algoTitleText = document.createElement('span');
  algoTitleText.className = 'opsix-oled-title';
  const algoFbText = document.createElement('span');
  algoFbText.className = 'opsix-oled-sub';
  algoTitleRow.append(algoTitleText, algoFbText);
  const algoSvg = svgEl('svg', {
    class: 'opsix-algo-svg',
    viewBox: '0 0 360 176',
    role: 'img',
    'aria-label': 'Operator algorithm routing diagram',
  });
  algoView.append(algoTitleRow, algoSvg);

  // OP EDIT view (waveform + mini ADSR preview)
  const opView = document.createElement('div');
  opView.className = 'opsix-oled-view';
  opView.hidden = true;
  const opOledMeta = document.createElement('div');
  opOledMeta.className = 'opsix-oled-meta';
  const opOledTitle = document.createElement('span');
  opOledTitle.className = 'opsix-oled-title';
  const opOledSub = document.createElement('span');
  opOledSub.className = 'opsix-oled-sub';
  opOledMeta.append(opOledTitle, opOledSub);
  const opWaveSvg = svgEl('svg', {
    class: 'opsix-op-svg',
    viewBox: '0 0 360 124',
    role: 'img',
    'aria-label': 'Selected operator waveform and ADSR preview',
  });
  const opOledFoot = document.createElement('div');
  opOledFoot.className = 'opsix-oled-foot';
  opView.append(opOledMeta, opWaveSvg, opOledFoot);

  // SCOPE view (live stereo oscilloscope + spectrum canvas)
  const scopeView = document.createElement('div');
  scopeView.className = 'opsix-oled-view opsix-oled-view--scope';
  scopeView.hidden = true;
  const scopeCanvas = document.createElement('canvas');
  scopeCanvas.className = 'opsix-scope-canvas';
  scopeCanvas.width = 480;
  scopeCanvas.height = 200;
  const scopeCaption = document.createElement('div');
  scopeCaption.className = 'opsix-oled-foot';
  scopeCaption.textContent = 'L: MINT · R: CYAN · FFT SPECTRUM';
  scopeView.append(scopeCanvas, scopeCaption);

  oledScreen.append(algoView, opView, scopeView);
  oledBezel.append(oledTabs, oledScreen);

  // Algorithm 1–40 selector directly under OLED
  const algoNav = document.createElement('div');
  algoNav.className = 'opsix-algo-nav';
  const algoPrevBtn = document.createElement('button');
  algoPrevBtn.type = 'button';
  algoPrevBtn.className = 'opsix-btn opsix-btn--icon';
  algoPrevBtn.setAttribute('aria-label', 'Previous algorithm');
  algoPrevBtn.textContent = '◀';

  const algoSelect = document.createElement('select');
  algoSelect.id = 'opsix-algo-select';
  algoSelect.className = 'opsix-algo-select';
  algoSelect.setAttribute('aria-label', 'Select algorithm (1 to 40)');
  ALGORITHMS.forEach((a, i) => {
    const o = document.createElement('option');
    o.value = String(i);
    o.textContent = `${String(a.id).padStart(2, '0')} · ${a.name}`;
    algoSelect.appendChild(o);
  });

  const algoNextBtn = document.createElement('button');
  algoNextBtn.type = 'button';
  algoNextBtn.className = 'opsix-btn opsix-btn--icon';
  algoNextBtn.setAttribute('aria-label', 'Next algorithm');
  algoNextBtn.textContent = '▶';

  algoNav.append(algoPrevBtn, algoSelect, algoNextBtn);
  oledPanel.append(oledBezel, algoNav);

  centerpiece.append(operatorUI.mixerPanel, oledPanel);

  // --- Global Synthesis Modules Grid ---
  const addParamKnob = (
    parent: HTMLElement,
    id: ParamId,
    opts?: { expScale?: boolean; compact?: boolean },
  ): KnobHandle => {
    const spec = PARAM_BY_ID[id];
    const knob = createOpsixKnob({
      id: `opsix-param-${id}`,
      label: spec.label.toUpperCase(),
      min: spec.min,
      max: spec.max,
      step: spec.step,
      defaultValue: spec.default,
      initial: callbacks.initialParams[id],
      expScale: opts?.expScale,
      compact: opts?.compact,
      format: (v) => formatParamValue(id, v),
      onChange: (val) => callbacks.onGlobalParamChange(id, val),
    });
    globalKnobs.set(id, knob);
    parent.appendChild(knob.element);
    return knob;
  };

  const makeModule = (title: string, extraClass = ''): { section: HTMLElement; body: HTMLElement } => {
    const section = document.createElement('section');
    section.className = `opsix-module ${extraClass}`.trim();
    const head = document.createElement('div');
    head.className = 'opsix-module__head';
    const h2 = document.createElement('h2');
    h2.textContent = title;
    head.appendChild(h2);
    const body = document.createElement('div');
    body.className = 'opsix-module__body';
    section.append(head, body);
    return { section, body };
  };

  const globalGrid = document.createElement('div');
  globalGrid.className = 'opsix-global-grid';

  // FILTER (11 Models)
  const fltMod = makeModule('FILTER · 11 MODELS', 'opsix-mod-filter');
  const fltSelect = createSelectField(
    'opsix-param-filterType',
    'MODEL',
    DIGITAL_FILTER_NAMES,
    callbacks.initialParams.filterType,
    (idx) => callbacks.onGlobalParamChange('filterType', idx),
  );
  globalSelects.set('filterType', fltSelect);
  const fltKnobs = document.createElement('div');
  fltKnobs.className = 'opsix-knob-row';
  addParamKnob(fltKnobs, 'cutoff', { expScale: true });
  addParamKnob(fltKnobs, 'resonance');
  addParamKnob(fltKnobs, 'filterEnvAmt');
  addParamKnob(fltKnobs, 'filterKeyTrack');
  fltMod.body.append(fltSelect.element, fltKnobs);

  // FILTER EG & PITCH EG
  const envMod = makeModule('FILTER EG & PITCH EG', 'opsix-mod-egs');
  const envRows = document.createElement('div');
  envRows.className = 'opsix-knob-row';
  addParamKnob(envRows, 'fltAttack', { expScale: true, compact: true });
  addParamKnob(envRows, 'fltDecay', { expScale: true, compact: true });
  addParamKnob(envRows, 'fltSustain', { compact: true });
  addParamKnob(envRows, 'fltRelease', { expScale: true, compact: true });
  addParamKnob(envRows, 'pitchEnvAmt', { compact: true });
  addParamKnob(envRows, 'pitchEnvDecay', { expScale: true, compact: true });
  envMod.body.appendChild(envRows);

  // LFO 1–3 Matrix
  const lfoMod = makeModule('LFO 1–3 MATRIX', 'opsix-mod-lfo');
  const lfoDefs: readonly { name: string; shapeId: ParamId; rateId: ParamId; depthId: ParamId }[] = [
    { name: 'LFO 1 · PITCH', shapeId: 'lfo1Shape', rateId: 'lfoRate', depthId: 'lfoDepth' },
    { name: 'LFO 2 · FILTER', shapeId: 'lfo2Shape', rateId: 'lfo2Rate', depthId: 'lfo2Depth' },
    { name: 'LFO 3 · OP MOD', shapeId: 'lfo3Shape', rateId: 'lfo3Rate', depthId: 'lfo3Depth' },
  ];
  for (const ld of lfoDefs) {
    const row = document.createElement('div');
    row.className = 'opsix-lfo-row';
    const lbl = document.createElement('span');
    lbl.className = 'opsix-lfo-label';
    lbl.textContent = ld.name;
    const sel = createSelectField(
      `opsix-param-${ld.shapeId}`,
      'SHAPE',
      LFO_SHAPE_NAMES,
      callbacks.initialParams[ld.shapeId],
      (idx) => callbacks.onGlobalParamChange(ld.shapeId, idx),
    );
    globalSelects.set(ld.shapeId, sel);
    const rk = document.createElement('div');
    rk.className = 'opsix-lfo-knobs';
    addParamKnob(rk, ld.rateId, { expScale: true, compact: true });
    addParamKnob(rk, ld.depthId, { compact: true });
    row.append(lbl, sel.element, rk);
    lfoMod.body.appendChild(row);
  }

  // AMP EG, UNISON & OUTPUT
  const outMod = makeModule('AMP EG · UNISON / OUTPUT', 'opsix-mod-output');
  const uniWrap = document.createElement('div');
  uniWrap.className = 'opsix-unison-row';
  const uniLbl = document.createElement('span');
  uniLbl.className = 'opsix-ctrl-label';
  uniLbl.textContent = 'UNISON VOICES';
  const uniSeg = document.createElement('div');
  uniSeg.className = 'opsix-seg-group';
  [1, 2, 3].forEach((count) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'opsix-seg-btn';
    b.textContent = `${count}×`;
    b.setAttribute('aria-pressed', String(Math.round(callbacks.initialParams.unisonVoices) === count));
    b.addEventListener('click', () => callbacks.onGlobalParamChange('unisonVoices', count));
    unisonButtons.push(b);
    uniSeg.appendChild(b);
  });
  uniWrap.append(uniLbl, uniSeg);

  const outKnobs = document.createElement('div');
  outKnobs.className = 'opsix-knob-row';
  addParamKnob(outKnobs, 'attack', { expScale: true, compact: true });
  addParamKnob(outKnobs, 'decay', { expScale: true, compact: true });
  addParamKnob(outKnobs, 'sustain', { compact: true });
  addParamKnob(outKnobs, 'release', { expScale: true, compact: true });
  addParamKnob(outKnobs, 'unisonDetune', { compact: true });
  addParamKnob(outKnobs, 'stereoWidth', { compact: true });
  addParamKnob(outKnobs, 'ampVelSens', { compact: true });
  addParamKnob(outKnobs, 'volume', { compact: true });
  outMod.body.append(uniWrap, outKnobs);

  // STEREO FX RACK
  const fxMod = makeModule('STEREO FX RACK', 'opsix-mod-fx');
  const fxTop = document.createElement('div');
  fxTop.className = 'opsix-fx-top';
  const modFxSel = createSelectField(
    'opsix-param-fxModType',
    'MOD FX',
    MOD_FX_NAMES,
    callbacks.initialParams.fxModType,
    (idx) => callbacks.onGlobalParamChange('fxModType', idx),
  );
  globalSelects.set('fxModType', modFxSel);
  const fxKnobs = document.createElement('div');
  fxKnobs.className = 'opsix-knob-row';
  addParamKnob(fxKnobs, 'fxDrive', { compact: true });
  addParamKnob(fxKnobs, 'fxModMix', { compact: true });
  addParamKnob(fxKnobs, 'fxModRate', { expScale: true, compact: true });
  addParamKnob(fxKnobs, 'fxDelayTime', { compact: true });
  addParamKnob(fxKnobs, 'fxDelayFb', { compact: true });
  addParamKnob(fxKnobs, 'fxDelayMix', { compact: true });
  addParamKnob(fxKnobs, 'fxReverbSize', { compact: true });
  addParamKnob(fxKnobs, 'fxReverbMix', { compact: true });
  fxTop.append(modFxSel.element, fxKnobs);
  fxMod.body.appendChild(fxTop);

  globalGrid.append(fltMod.section, envMod.section, lfoMod.section, outMod.section, fxMod.section);
  root.append(centerpiece, operatorUI.opEditor, globalGrid);

  // Build controls map covering all 44 continuous MIDI-mapped parameters
  const controls = new Map<ParamId, HTMLElement>();
  for (let i = 0; i < OP_COUNT; i++) {
    controls.set(OP_RATIO_IDS[i]!, operatorUI.mixerStrips[i]!.ratioKnob.element);
    controls.set(OP_LEVEL_IDS[i]!, operatorUI.mixerStrips[i]!.faderArea);
  }
  for (const [id, handle] of globalKnobs) {
    controls.set(id, handle.element);
  }

  const midiPages = new Map<string, HTMLElement>([
    ['op_ratios', operatorUI.mixerPanel],
    ['op_levels', operatorUI.mixerPanel],
    ['filter', fltMod.section],
    ['egs', envMod.section],
    ['lfos', lfoMod.section],
    ['amp_eg', outMod.section],
    ['output', outMod.section],
    ['fx_drive_mod', fxMod.section],
    ['fx_dly_rev', fxMod.section],
  ]);

  const refreshOled = (): void => {
    renderAlgoSvg(
      algoSvg,
      algoTitleText,
      algoFbText,
      currentAlgorithm,
      currentOperators,
      selectedOp,
      selectOperator,
    );
    renderOpOledSvg(
      opWaveSvg,
      opOledTitle,
      opOledSub,
      opOledFoot,
      currentAlgorithm,
      currentOperators,
      selectedOp,
    );
  };

  const setOledTab = (tab: OledTab): void => {
    oledTab = tab;
    for (const [id, btn] of tabButtons) {
      btn.setAttribute('aria-selected', String(id === tab));
    }
    algoView.hidden = tab !== 'algo';
    opView.hidden = tab !== 'op';
    scopeView.hidden = tab !== 'scope';
    callbacks.onOledTabChange?.(tab);
    if (tab !== 'scope') refreshOled();
  };

  const selectOperator = (idx: number): void => {
    selectedOp = Math.max(0, Math.min(OP_COUNT - 1, idx));
    operatorUI.syncMixerUI(currentOperators, currentAlgorithm, selectedOp);
    operatorUI.syncOpEditorUI(currentOperators, currentAlgorithm, selectedOp);
    refreshOled();
  };

  const setAlgorithmUI = (algorithm: number, operators?: readonly OpConfig[]): void => {
    currentAlgorithm = Math.max(0, Math.min(ALGO_COUNT - 1, Math.round(algorithm)));
    if (operators) currentOperators = operators.map((o) => ({ ...o }));
    algoSelect.value = String(currentAlgorithm);
    operatorUI.syncMixerUI(currentOperators, currentAlgorithm, selectedOp);
    operatorUI.syncOpEditorUI(currentOperators, currentAlgorithm, selectedOp);
    refreshOled();
  };

  const setOperatorsUI = (operators: readonly OpConfig[], algorithm: number): void => {
    currentOperators = operators.map((o) => ({ ...o }));
    currentAlgorithm = Math.max(0, Math.min(ALGO_COUNT - 1, Math.round(algorithm)));
    operatorUI.syncMixerUI(currentOperators, currentAlgorithm, selectedOp);
    operatorUI.syncOpEditorUI(currentOperators, currentAlgorithm, selectedOp);
    refreshOled();
  };

  const setGlobalParamUI = (id: ParamId, value: number): void => {
    if (id === 'algorithm') {
      setAlgorithmUI(value);
      return;
    }
    if (id === 'unisonVoices') {
      unisonButtons.forEach((b, i) => {
        b.setAttribute('aria-pressed', String(Math.round(value) === i + 1));
      });
    }
    globalKnobs.get(id)?.setValue(value);
    globalSelects.get(id)?.setValue(value);
  };

  const setAllGlobalParamsUI = (params: ParamState): void => {
    currentAlgorithm = Math.max(0, Math.min(ALGO_COUNT - 1, Math.round(params.algorithm)));
    algoSelect.value = String(currentAlgorithm);
    for (const [id, handle] of globalKnobs) {
      handle.setValue(params[id]);
    }
    for (const [id, sel] of globalSelects) {
      sel.setValue(params[id]);
    }
    unisonButtons.forEach((b, i) => {
      b.setAttribute('aria-pressed', String(Math.round(params.unisonVoices) === i + 1));
    });
  };

  // Algorithm step buttons & select
  algoSelect.addEventListener('change', () => {
    callbacks.onGlobalParamChange('algorithm', Number(algoSelect.value));
  });
  algoPrevBtn.addEventListener('click', () => {
    const cur = Math.round(currentAlgorithm);
    callbacks.onGlobalParamChange('algorithm', (cur - 1 + ALGO_COUNT) % ALGO_COUNT);
  });
  algoNextBtn.addEventListener('click', () => {
    const cur = Math.round(currentAlgorithm);
    callbacks.onGlobalParamChange('algorithm', (cur + 1) % ALGO_COUNT);
  });

  // Pre-allocated buffers for zero-allocation scope drawing
  const scopeBufL = new Float32Array(1024);
  const scopeBufR = new Float32Array(1024);
  const fftBuf = new Uint8Array(512);
  const scopeCtx = scopeCanvas.getContext('2d');

  return {
    root,
    controls,
    midiPages,
    setGlobalParamUI,
    setAllGlobalParamsUI,
    setOperatorsUI,
    setAlgorithmUI,
    setOledTab,
    getOledTab: () => oledTab,
    toggleScope: () => setOledTab(oledTab === 'scope' ? 'algo' : 'scope'),
    getSelectedOp: () => selectedOp,
    selectOperator,
    updateTelemetry(frame: TelemetryFrame) {
      operatorUI.updateMeters(frame.opLevels);
    },
    drawFrame(getScopeData, getSpectrumData) {
      if (oledTab !== 'scope' || !scopeCtx) return;

      const w = scopeCanvas.width;
      const h = scopeCanvas.height;
      scopeCtx.fillStyle = '#040709';
      scopeCtx.fillRect(0, 0, w, h);

      // Subtle phosphor grid
      scopeCtx.strokeStyle = 'rgba(54, 214, 168, 0.12)';
      scopeCtx.lineWidth = 1;
      scopeCtx.beginPath();
      for (let gx = 1; gx < 6; gx++) {
        const x = (gx / 6) * w;
        scopeCtx.moveTo(x, 0);
        scopeCtx.lineTo(x, h);
      }
      scopeCtx.moveTo(0, h * 0.5);
      scopeCtx.lineTo(w, h * 0.5);
      scopeCtx.stroke();

      const gotScope = getScopeData(scopeBufL, scopeBufR);
      const gotFft = getSpectrumData(fftBuf);

      if (gotFft) {
        const bars = 48;
        const barW = w / bars;
        scopeCtx.fillStyle = 'rgba(56, 189, 248, 0.22)';
        for (let b = 0; b < bars; b++) {
          const bin = Math.min(fftBuf.length - 1, Math.floor(Math.pow(b / bars, 1.8) * 220));
          const val = (fftBuf[bin] ?? 0) / 255;
          const bh = val * h * 0.65;
          scopeCtx.fillRect(b * barW + 1, h - bh, barW - 2, bh);
        }
      }

      if (gotScope) {
        // Find zero-crossing trigger on L channel for stable trace
        let start = 0;
        for (let i = 1; i < 400; i++) {
          if (scopeBufL[i - 1]! <= 0 && scopeBufL[i]! > 0) {
            start = i;
            break;
          }
        }
        const drawTrace = (buf: Float32Array, color: string): void => {
          scopeCtx.strokeStyle = color;
          scopeCtx.lineWidth = 2;
          scopeCtx.beginPath();
          const span = 512;
          for (let i = 0; i < span; i++) {
            const x = (i / (span - 1)) * w;
            const y = h * 0.5 - (buf[start + i] ?? 0) * (h * 0.44);
            if (i === 0) scopeCtx.moveTo(x, y);
            else scopeCtx.lineTo(x, y);
          }
          scopeCtx.stroke();
        };
        drawTrace(scopeBufR, 'rgba(56, 189, 248, 0.72)');
        drawTrace(scopeBufL, '#58f0c8');
      } else {
        scopeCtx.fillStyle = '#58f0c8';
        scopeCtx.font = 'bold 14px ui-monospace, monospace';
        scopeCtx.textAlign = 'center';
        scopeCtx.fillText('PRESS START AUDIO FOR LIVE SCOPE', w / 2, h / 2 - 4);
      }
    },
  };
}
