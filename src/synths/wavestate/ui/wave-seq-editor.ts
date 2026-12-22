import {
  clampLaneConfig,
  clampLayerConfig,
  cloneLanes,
  cloneLayers,
  createDefaultLanes,
  INSTRUMENT_CATALOG,
  LANE_META,
  LANE_NAMES,
  MAX_STEPS,
  SCALE_NAMES,
  STEP_SEQ_TARGET_NAMES,
  type LaneConfig,
  type LaneName,
  type LayerConfig,
  type ParamId,
  type ParamState,
  type WavestateLanes,
  type WavestateLayers,
} from '../shared/params.ts';
import { LAYER_CORNERS } from '../shared/patch-spec.ts';
import { createGenericKnob, makeEl, type KnobHandle } from './knob-control.ts';

const LANE_COLORS: Record<LaneName, string> = {
  timing: '#5ea8ff',
  sample: '#45d4c5',
  pitch: '#a084ff',
  shape: '#f5b557',
  gate: '#5be09d',
  stepSeq: '#ff8a65',
};

function formatStepValue(lane: LaneName, value: number): string {
  switch (lane) {
    case 'timing':
      return `${value.toFixed(value % 1 === 0 ? 0 : (value * 2) % 1 === 0 ? 1 : 2)}×`;
    case 'pitch': {
      const r = Math.round(value);
      return r > 0 ? `+${r}` : `${r}`;
    }
    case 'shape':
      return value < 0.38 ? `Plk ${Math.round(value * 100)}` : value > 0.62 ? `Swl ${Math.round(value * 100)}` : 'Flat';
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

export interface WaveSeqEditorCallbacks {
  onParamChange: (id: ParamId, value: number) => void;
  onLaneChange: (name: LaneName, config: LaneConfig) => void;
  onLanesChange: (lanes: WavestateLanes) => void;
  onStatus?: (message: string) => void;
}

export interface WaveSeqEditorHandle {
  readonly root: HTMLElement;
  setParamUI(id: ParamId, value: number): void;
  setLanesUI(nextLanes: WavestateLanes): void;
  updatePlayheads(steps: readonly [number, number, number, number, number, number]): void;
}

export function createWaveSeqEditor(
  initialParams: ParamState,
  initialLanes: WavestateLanes,
  callbacks: WaveSeqEditorCallbacks,
): WaveSeqEditorHandle {
  let lanes: WavestateLanes = cloneLanes(initialLanes);
  let showProbRows = false;
  const lastPlayheads = [-1, -1, -1, -1, -1, -1];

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
  scaleSelect.value = String(Math.round(initialParams.scaleQuantize));
  scaleSelect.addEventListener('change', () => callbacks.onParamChange('scaleQuantize', Number(scaleSelect.value)));
  scaleWrap.appendChild(scaleSelect);

  // Step Seq Destination
  const destWrap = makeEl('label', 'ws-seq-inline-ctrl', 'SEQ→');
  const destSelect = makeEl('select');
  STEP_SEQ_TARGET_NAMES.forEach((n, i) => {
    const o = makeEl('option', undefined, n);
    o.value = String(i);
    destSelect.appendChild(o);
  });
  destSelect.value = String(Math.round(initialParams.stepSeqTarget));
  destSelect.addEventListener('change', () => callbacks.onParamChange('stepSeqTarget', Number(destSelect.value)));
  destWrap.appendChild(destSelect);

  // Sample Shift
  const sampleShiftWrap = makeEl('label', 'ws-seq-inline-ctrl', 'SMPL +');
  const sampleShiftInput = makeEl('input');
  sampleShiftInput.type = 'number';
  sampleShiftInput.min = '0';
  sampleShiftInput.max = '15';
  sampleShiftInput.value = String(Math.round(initialParams.sample));
  sampleShiftInput.setAttribute('aria-label', 'Global sample lane shift');
  sampleShiftInput.addEventListener('change', () => callbacks.onParamChange('sample', Number(sampleShiftInput.value)));
  sampleShiftWrap.appendChild(sampleShiftInput);

  // Master Reset Steps
  const resetWrap = makeEl('label', 'ws-seq-inline-ctrl', 'RESET');
  const resetStepsInput = makeEl('input');
  resetStepsInput.type = 'number';
  resetStepsInput.min = '0';
  resetStepsInput.max = '32';
  resetStepsInput.value = String(Math.round(initialParams.masterResetSteps));
  resetStepsInput.setAttribute('aria-label', 'Master reset step count (0 for off)');
  resetStepsInput.addEventListener('change', () =>
    callbacks.onParamChange('masterResetSteps', Number(resetStepsInput.value)),
  );
  resetWrap.appendChild(resetStepsInput);

  // Global Step Probability
  const probWrap = makeEl('label', 'ws-seq-inline-ctrl', 'PROB %');
  const globalProbInput = makeEl('input');
  globalProbInput.type = 'number';
  globalProbInput.min = '0';
  globalProbInput.max = '100';
  globalProbInput.value = String(Math.round(initialParams.stepProbability));
  globalProbInput.setAttribute('aria-label', 'Global step probability percent');
  globalProbInput.addEventListener('change', () =>
    callbacks.onParamChange('stepProbability', Number(globalProbInput.value)),
  );
  probWrap.appendChild(globalProbInput);

  const probToggleBtn = makeEl('button', 'ws-btn ws-btn--amber', 'STEP PROB');
  probToggleBtn.type = 'button';
  probToggleBtn.setAttribute('aria-pressed', 'false');

  const randBtn = makeEl('button', 'ws-btn', 'RANDOMIZE');
  randBtn.type = 'button';
  const initLanesBtn = makeEl('button', 'ws-btn', 'INIT LANES');
  initLanesBtn.type = 'button';

  seqHeadCtrls.append(
    scaleWrap,
    destWrap,
    sampleShiftWrap,
    resetWrap,
    probWrap,
    probToggleBtn,
    randBtn,
    initLanesBtn,
  );
  seqHead.appendChild(seqHeadCtrls);

  const lanesWrap = makeEl('div', 'ws-lanes');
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
        const pct =
          name === 'stepSeq' || name === 'pitch'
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
    callbacks.onLaneChange(name, safe);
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
    callbacks.onLanesChange(next);
    syncAllLanes();
    callbacks.onStatus?.('Generated new 6-lane polyrhythmic Wave Sequence.');
  });

  initLanesBtn.addEventListener('click', () => {
    lanes = createDefaultLanes();
    callbacks.onLanesChange(lanes);
    syncAllLanes();
    callbacks.onStatus?.('Wave Sequence lanes reset to default.');
  });

  seqPlate.append(seqHead, lanesWrap);
  syncAllLanes();

  return {
    root: seqPlate,
    setParamUI(id: ParamId, value: number): void {
      if (id === 'scaleQuantize') scaleSelect.value = String(Math.round(value));
      else if (id === 'stepSeqTarget') destSelect.value = String(Math.round(value));
      else if (id === 'sample') sampleShiftInput.value = String(Math.round(value));
      else if (id === 'masterResetSteps') resetStepsInput.value = String(Math.round(value));
      else if (id === 'stepProbability') globalProbInput.value = String(Math.round(value));
    },
    setLanesUI(nextLanes: WavestateLanes): void {
      lanes = cloneLanes(nextLanes);
      syncAllLanes();
    },
    updatePlayheads(steps: readonly [number, number, number, number, number, number]): void {
      for (let li = 0; li < LANE_NAMES.length; li++) {
        const nextStep = steps[li]!;
        const prevStep = lastPlayheads[li]!;
        if (nextStep !== prevStep) {
          const ui = laneUIs[LANE_NAMES[li]!];
          if (prevStep >= 0 && prevStep < MAX_STEPS) ui.steps[prevStep]!.cell.dataset.playhead = 'false';
          if (nextStep >= 0 && nextStep < MAX_STEPS) ui.steps[nextStep]!.cell.dataset.playhead = 'true';
          lastPlayheads[li] = nextStep;
        }
      }
    },
  };
}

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

export interface LayerCardsHandle {
  readonly root: HTMLElement;
  setLayersUI(nextLayers: WavestateLayers): void;
  setWeights(weights: readonly number[]): void;
}

export function createLayerCards(
  initialLayers: WavestateLayers,
  onLayerChange: (index: number, config: LayerConfig) => void,
): LayerCardsHandle {
  let layers: WavestateLayers = cloneLayers(initialLayers);
  const layersGrid = makeEl('section', 'ws-layers-grid');
  layersGrid.setAttribute('aria-label', 'Four Synth Layers A, B, C, and D');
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

    const updateLayer = (patch: Partial<LayerConfig>): void => {
      const safe = clampLayerConfig({ ...layers[idx]!, ...patch }, layers[idx]!.instrument);
      layers[idx] = safe;
      card.dataset.enabled = String(safe.enabled);
      toggleBtn.setAttribute('aria-pressed', String(safe.enabled));
      toggleBtn.textContent = safe.enabled ? 'ON' : 'OFF';
      onLayerChange(idx, safe);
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

  syncLayerCards();

  return {
    root: layersGrid,
    setLayersUI(nextLayers: WavestateLayers): void {
      layers = cloneLayers(nextLayers);
      syncLayerCards();
    },
    setWeights(weights: readonly number[]): void {
      for (let i = 0; i < 4; i++) {
        layerUIs[i]!.weightEl.textContent = `${Math.round((weights[i] ?? 0) * 100)}%`;
      }
    },
  };
}
