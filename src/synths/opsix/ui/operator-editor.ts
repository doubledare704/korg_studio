import {
  OP_COUNT,
  OP_MODE_NAMES,
  OP_MODE_SHORT,
  OP_WAVE_NAMES,
  getAlgorithm,
  getOpRole,
  getOpRoleBadge,
  type OpConfig,
} from '../shared/algorithms.ts';
import { OP_LEVEL_IDS, PARAM_BY_ID, clampParam } from '../shared/params.ts';
import { fmtRatio, fmtSeconds, formatOpRatioDisplay } from '../shared/scales.ts';
import {
  createOpsixKnob,
  createSelectField,
  previewWaveSample,
  svgEl,
  type KnobHandle,
} from './controls.ts';

export interface MixerStripRefs {
  strip: HTMLElement;
  roleBadge: HTMLElement;
  modePill: HTMLButtonElement;
  ratioKnob: KnobHandle;
  faderArea: HTMLElement;
  levelInput: HTMLInputElement;
  levelOutput: HTMLOutputElement;
  meterFill: HTMLElement;
  muteBtn: HTMLButtonElement;
  editBtn: HTMLButtonElement;
}

export interface OperatorUICallbacks {
  initialOperators: readonly OpConfig[];
  initialSelectedOp: number;
  onSelectOperator: (idx: number) => void;
  onUpdateOperator: (opIndex: number, partial: Partial<OpConfig>) => void;
}

export interface OperatorUIHandle {
  readonly mixerPanel: HTMLElement;
  readonly mixerStrips: readonly MixerStripRefs[];
  readonly opEditor: HTMLElement;
  syncMixerUI(operators: readonly OpConfig[], algorithm: number, selectedOp: number): void;
  syncOpEditorUI(operators: readonly OpConfig[], algorithm: number, selectedOp: number): void;
  updateMeters(opLevels: readonly number[]): void;
}

export function createOperatorUI(callbacks: OperatorUICallbacks): OperatorUIHandle {
  let currentOperators: OpConfig[] = callbacks.initialOperators.map((o) => ({ ...o }));
  let currentSelectedOp = callbacks.initialSelectedOp;

  // --- Operator Mixer ---
  const mixerPanel = document.createElement('section');
  mixerPanel.className = 'opsix-module opsix-mixer-panel';
  const mixerHeader = document.createElement('div');
  mixerHeader.className = 'opsix-module__head';
  const mixerTitle = document.createElement('h2');
  mixerTitle.textContent = 'OPERATOR MIXER';
  const roleLegend = document.createElement('div');
  roleLegend.className = 'opsix-role-legend';
  roleLegend.innerHTML =
    '<span class="opsix-legend-chip" data-role="carrier">C Carrier</span>' +
    '<span class="opsix-legend-chip" data-role="modulator">M Mod</span>' +
    '<span class="opsix-legend-chip" data-role="hybrid">FB / C+M</span>';
  mixerHeader.append(mixerTitle, roleLegend);

  const mixerGrid = document.createElement('div');
  mixerGrid.className = 'opsix-mixer-grid';
  const mixerStrips: MixerStripRefs[] = [];

  for (let i = 0; i < OP_COUNT; i++) {
    const opIdx = i;
    const strip = document.createElement('div');
    strip.className = 'opsix-strip';
    strip.dataset.op = String(opIdx);
    strip.dataset.role = 'carrier';
    strip.dataset.selected = String(opIdx === currentSelectedOp);
    strip.dataset.muted = 'false';

    const head = document.createElement('div');
    head.className = 'opsix-strip__head';
    const opNumLbl = document.createElement('span');
    opNumLbl.className = 'opsix-strip__num';
    opNumLbl.textContent = `OP ${opIdx + 1}`;
    const roleBadge = document.createElement('span');
    roleBadge.className = 'opsix-role-badge';
    roleBadge.textContent = 'C';
    head.append(opNumLbl, roleBadge);

    const modePill = document.createElement('button');
    modePill.type = 'button';
    modePill.className = 'opsix-mode-pill';
    modePill.textContent = 'FM';
    modePill.title = `Select OP ${opIdx + 1} for editing`;
    modePill.addEventListener('click', () => callbacks.onSelectOperator(opIdx));

    const ratioKnob = createOpsixKnob({
      id: `opsix-mix-ratio-${opIdx}`,
      label: 'RATIO',
      min: 0.25,
      max: 16,
      step: 0.05,
      defaultValue: opIdx + 1,
      initial: currentOperators[opIdx]!.ratio,
      compact: true,
      format: () => formatOpRatioDisplay(currentOperators[opIdx]!),
      onChange: (val) => {
        if (currentOperators[opIdx]!.fixedMode === 1) {
          callbacks.onUpdateOperator(opIdx, { fixedHz: val });
        } else {
          callbacks.onUpdateOperator(opIdx, { ratio: val });
        }
      },
    });

    const faderArea = document.createElement('div');
    faderArea.className = 'opsix-fader-area';
    const faderSlot = document.createElement('div');
    faderSlot.className = 'opsix-fader-slot';

    const meterTrack = document.createElement('div');
    meterTrack.className = 'opsix-strip-meter';
    meterTrack.setAttribute('aria-hidden', 'true');
    const meterFill = document.createElement('div');
    meterFill.className = 'opsix-strip-meter__fill';
    meterTrack.appendChild(meterFill);

    const levelInput = document.createElement('input');
    levelInput.type = 'range';
    levelInput.id = `opsix-mix-level-${opIdx}`;
    levelInput.className = 'opsix-fader';
    levelInput.min = '0';
    levelInput.max = '1';
    levelInput.step = '0.01';
    levelInput.value = String(currentOperators[opIdx]!.level);
    levelInput.setAttribute('aria-label', `OP ${opIdx + 1} level`);
    levelInput.setAttribute('aria-valuetext', `${Math.round(currentOperators[opIdx]!.level * 100)}%`);

    const levelOutput = document.createElement('output');
    levelOutput.className = 'opsix-ctrl-readout';
    levelOutput.htmlFor = levelInput.id;
    levelOutput.textContent = `${Math.round(currentOperators[opIdx]!.level * 100)}%`;

    levelInput.addEventListener('input', () => {
      const v = clampParam(OP_LEVEL_IDS[opIdx]!, Number(levelInput.value));
      callbacks.onUpdateOperator(opIdx, { level: v });
    });
    levelInput.addEventListener('dblclick', () => {
      const def = PARAM_BY_ID[OP_LEVEL_IDS[opIdx]!].default;
      callbacks.onUpdateOperator(opIdx, { level: def });
    });

    faderSlot.append(meterTrack, levelInput);
    faderArea.append(faderSlot, levelOutput);

    const stripBtns = document.createElement('div');
    stripBtns.className = 'opsix-strip__btns';

    const muteBtn = document.createElement('button');
    muteBtn.type = 'button';
    muteBtn.className = 'opsix-strip-btn opsix-strip-btn--mute';
    muteBtn.textContent = 'MUTE';
    muteBtn.setAttribute('aria-pressed', 'false');
    muteBtn.addEventListener('click', () => {
      callbacks.onUpdateOperator(opIdx, { mute: !currentOperators[opIdx]!.mute });
    });

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'opsix-strip-btn opsix-strip-btn--edit';
    editBtn.textContent = 'EDIT';
    editBtn.setAttribute('aria-pressed', String(opIdx === currentSelectedOp));
    editBtn.addEventListener('click', () => callbacks.onSelectOperator(opIdx));

    stripBtns.append(muteBtn, editBtn);
    strip.append(head, modePill, ratioKnob.element, faderArea, stripBtns);
    mixerGrid.appendChild(strip);

    mixerStrips.push({
      strip,
      roleBadge,
      modePill,
      ratioKnob,
      faderArea,
      levelInput,
      levelOutput,
      meterFill,
      muteBtn,
      editBtn,
    });
  }

  mixerPanel.append(mixerHeader, mixerGrid);

  // --- Selected Operator Editor Strip (OP 1..6 deep editing) ---
  const opEditor = document.createElement('section');
  opEditor.className = 'opsix-module opsix-op-editor';
  opEditor.dataset.role = 'carrier';

  const opEditorHead = document.createElement('div');
  opEditorHead.className = 'opsix-module__head opsix-op-editor__head';
  const opEditorTitleWrap = document.createElement('div');
  opEditorTitleWrap.className = 'opsix-op-editor__title-wrap';
  const opEditorTitle = document.createElement('h2');
  opEditorTitle.textContent = 'OP 1 EDITOR';
  const opEditorRoleBadge = document.createElement('span');
  opEditorRoleBadge.className = 'opsix-role-badge';
  opEditorRoleBadge.textContent = 'C';
  opEditorTitleWrap.append(opEditorTitle, opEditorRoleBadge);

  const opQuickTabs = document.createElement('div');
  opQuickTabs.className = 'opsix-seg-group';
  const opQuickTabBtns: HTMLButtonElement[] = [];
  for (let i = 0; i < OP_COUNT; i++) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'opsix-seg-btn';
    b.textContent = `OP${i + 1}`;
    b.setAttribute('aria-pressed', String(i === currentSelectedOp));
    b.addEventListener('click', () => callbacks.onSelectOperator(i));
    opQuickTabBtns.push(b);
    opQuickTabs.appendChild(b);
  }
  opEditorHead.append(opEditorTitleWrap, opQuickTabs);

  const opEditorTop = document.createElement('div');
  opEditorTop.className = 'opsix-op-editor__top';

  const modeWrap = document.createElement('div');
  modeWrap.className = 'opsix-field-group';
  const modeLbl = document.createElement('span');
  modeLbl.className = 'opsix-ctrl-label';
  modeLbl.textContent = 'OP MODE';
  const modeSeg = document.createElement('div');
  modeSeg.className = 'opsix-seg-group';
  const modeBtns: HTMLButtonElement[] = [];
  OP_MODE_NAMES.forEach((mName, mIdx) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'opsix-seg-btn';
    b.textContent = mName;
    b.setAttribute('aria-pressed', String(mIdx === 0));
    b.addEventListener('click', () => callbacks.onUpdateOperator(currentSelectedOp, { mode: mIdx }));
    modeBtns.push(b);
    modeSeg.appendChild(b);
  });
  modeWrap.append(modeLbl, modeSeg);

  const waveField = createSelectField(
    'opsix-op-wave',
    'WAVEFORM (23)',
    OP_WAVE_NAMES,
    currentOperators[currentSelectedOp]!.wave,
    (idx) => callbacks.onUpdateOperator(currentSelectedOp, { wave: idx }),
  );

  const fixedWrap = document.createElement('div');
  fixedWrap.className = 'opsix-field-group';
  const fixedLbl = document.createElement('span');
  fixedLbl.className = 'opsix-ctrl-label';
  fixedLbl.textContent = 'PITCH MODE';
  const fixedSeg = document.createElement('div');
  fixedSeg.className = 'opsix-seg-group';
  const ratioModeBtn = document.createElement('button');
  ratioModeBtn.type = 'button';
  ratioModeBtn.className = 'opsix-seg-btn';
  ratioModeBtn.textContent = 'RATIO';
  const fixedModeBtn = document.createElement('button');
  fixedModeBtn.type = 'button';
  fixedModeBtn.className = 'opsix-seg-btn';
  fixedModeBtn.textContent = 'FIXED HZ';
  ratioModeBtn.addEventListener('click', () =>
    callbacks.onUpdateOperator(currentSelectedOp, { fixedMode: 0 }),
  );
  fixedModeBtn.addEventListener('click', () =>
    callbacks.onUpdateOperator(currentSelectedOp, { fixedMode: 1 }),
  );
  fixedSeg.append(ratioModeBtn, fixedModeBtn);
  fixedWrap.append(fixedLbl, fixedSeg);

  opEditorTop.append(modeWrap, waveField.element, fixedWrap);

  const opKnobsRow = document.createElement('div');
  opKnobsRow.className = 'opsix-knob-row';

  const opPitchKnob = createOpsixKnob({
    id: 'opsix-op-pitch',
    label: 'RATIO',
    min: 0.25,
    max: 16,
    step: 0.05,
    defaultValue: 1,
    initial: currentOperators[currentSelectedOp]!.ratio,
    format: (v) =>
      currentOperators[currentSelectedOp]!.fixedMode === 1 ? `${Math.round(v)} Hz` : fmtRatio(v),
    onChange: (val) => {
      if (currentOperators[currentSelectedOp]!.fixedMode === 1) {
        callbacks.onUpdateOperator(currentSelectedOp, { fixedHz: val });
      } else {
        callbacks.onUpdateOperator(currentSelectedOp, { ratio: val });
      }
    },
  });

  const opDetuneKnob = createOpsixKnob({
    id: 'opsix-op-detune',
    label: 'DETUNE',
    min: -100,
    max: 100,
    step: 1,
    defaultValue: 0,
    initial: 0,
    bipolar: true,
    format: (v) => `${v > 0 ? '+' : ''}${Math.round(v)} ¢`,
    onChange: (val) => callbacks.onUpdateOperator(currentSelectedOp, { detune: val }),
  });

  const opFeedbackKnob = createOpsixKnob({
    id: 'opsix-op-feedback',
    label: 'FEEDBACK',
    min: 0,
    max: 1,
    step: 0.01,
    defaultValue: 0,
    initial: 0,
    format: (v) => `${Math.round(v * 100)}%`,
    onChange: (val) => callbacks.onUpdateOperator(currentSelectedOp, { feedback: val }),
  });

  const opVelKnob = createOpsixKnob({
    id: 'opsix-op-vel',
    label: 'VEL SENS',
    min: 0,
    max: 1,
    step: 0.01,
    defaultValue: 0.5,
    initial: 0.5,
    format: (v) => `${Math.round(v * 100)}%`,
    onChange: (val) => callbacks.onUpdateOperator(currentSelectedOp, { velSens: val }),
  });

  const opAttackKnob = createOpsixKnob({
    id: 'opsix-op-attack',
    label: 'ATTACK',
    min: 0.001,
    max: 5,
    step: 0.001,
    defaultValue: 0.008,
    initial: 0.008,
    expScale: true,
    format: fmtSeconds,
    onChange: (val) => callbacks.onUpdateOperator(currentSelectedOp, { attack: val }),
  });

  const opDecayKnob = createOpsixKnob({
    id: 'opsix-op-decay',
    label: 'DECAY',
    min: 0.005,
    max: 6,
    step: 0.005,
    defaultValue: 0.6,
    initial: 0.6,
    expScale: true,
    format: fmtSeconds,
    onChange: (val) => callbacks.onUpdateOperator(currentSelectedOp, { decay: val }),
  });

  const opSustainKnob = createOpsixKnob({
    id: 'opsix-op-sustain',
    label: 'SUSTAIN',
    min: 0,
    max: 1,
    step: 0.01,
    defaultValue: 0.7,
    initial: 0.7,
    format: (v) => `${Math.round(v * 100)}%`,
    onChange: (val) => callbacks.onUpdateOperator(currentSelectedOp, { sustain: val }),
  });

  const opReleaseKnob = createOpsixKnob({
    id: 'opsix-op-release',
    label: 'RELEASE',
    min: 0.01,
    max: 8,
    step: 0.01,
    defaultValue: 0.45,
    initial: 0.45,
    expScale: true,
    format: fmtSeconds,
    onChange: (val) => callbacks.onUpdateOperator(currentSelectedOp, { release: val }),
  });

  const opLevelKnob = createOpsixKnob({
    id: 'opsix-op-level',
    label: 'LEVEL',
    min: 0,
    max: 1,
    step: 0.01,
    defaultValue: 0.75,
    initial: 0.75,
    format: (v) => `${Math.round(v * 100)}%`,
    onChange: (val) => callbacks.onUpdateOperator(currentSelectedOp, { level: val }),
  });

  opKnobsRow.append(
    opPitchKnob.element,
    opDetuneKnob.element,
    opFeedbackKnob.element,
    opVelKnob.element,
    opAttackKnob.element,
    opDecayKnob.element,
    opSustainKnob.element,
    opReleaseKnob.element,
    opLevelKnob.element,
  );

  opEditor.append(opEditorHead, opEditorTop, opKnobsRow);

  return {
    mixerPanel,
    mixerStrips,
    opEditor,

    syncMixerUI(operators, algorithm, selectedOp) {
      currentOperators = operators.map((o) => ({ ...o }));
      currentSelectedOp = selectedOp;
      const algo = getAlgorithm(algorithm);
      for (let i = 0; i < OP_COUNT; i++) {
        const strip = mixerStrips[i]!;
        const op = currentOperators[i]!;
        const role = getOpRole(algo, i);
        const badge = getOpRoleBadge(algo, i);
        strip.strip.dataset.role = role;
        strip.strip.dataset.selected = String(i === selectedOp);
        strip.strip.dataset.muted = String(op.mute);
        strip.roleBadge.textContent = badge;
        strip.modePill.textContent = OP_MODE_SHORT[op.mode] ?? 'FM';
        strip.levelInput.value = String(op.level);
        strip.levelInput.setAttribute('aria-valuetext', `${Math.round(op.level * 100)}%`);
        strip.levelOutput.textContent = `${Math.round(op.level * 100)}%`;
        strip.muteBtn.setAttribute('aria-pressed', String(op.mute));
        strip.muteBtn.textContent = op.mute ? 'MUTED' : 'MUTE';
        strip.editBtn.setAttribute('aria-pressed', String(i === selectedOp));

        if (op.fixedMode === 1) {
          strip.ratioKnob.setConfig?.({
            label: 'FIXED',
            min: 1,
            max: 4000,
            step: 1,
            defaultValue: 440,
            expScale: true,
          });
          strip.ratioKnob.setValue(op.fixedHz);
        } else {
          strip.ratioKnob.setConfig?.({
            label: 'RATIO',
            min: 0.25,
            max: 16,
            step: 0.05,
            defaultValue: i + 1,
            expScale: false,
          });
          strip.ratioKnob.setValue(op.ratio);
        }
      }
    },

    syncOpEditorUI(operators, algorithm, selectedOp) {
      currentOperators = operators.map((o) => ({ ...o }));
      currentSelectedOp = selectedOp;
      const algo = getAlgorithm(algorithm);
      const op = currentOperators[selectedOp]!;
      const role = getOpRole(algo, selectedOp);
      opEditor.dataset.role = role;
      opEditorTitle.textContent = `OP ${selectedOp + 1} EDITOR`;
      opEditorRoleBadge.textContent = getOpRoleBadge(algo, selectedOp);
      opQuickTabBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(i === selectedOp)));
      modeBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(i === op.mode)));
      waveField.setValue(op.wave);
      ratioModeBtn.setAttribute('aria-pressed', String(op.fixedMode === 0));
      fixedModeBtn.setAttribute('aria-pressed', String(op.fixedMode === 1));

      if (op.fixedMode === 1) {
        opPitchKnob.setConfig?.({
          label: 'FIXED HZ',
          min: 1,
          max: 4000,
          step: 1,
          defaultValue: 440,
          expScale: true,
          format: (v) => (v >= 1000 ? `${(v / 1000).toFixed(2)} kHz` : `${Math.round(v)} Hz`),
        });
        opPitchKnob.setValue(op.fixedHz);
      } else {
        opPitchKnob.setConfig?.({
          label: 'RATIO',
          min: 0.25,
          max: 16,
          step: 0.05,
          defaultValue: selectedOp + 1,
          expScale: false,
          format: fmtRatio,
        });
        opPitchKnob.setValue(op.ratio);
      }

      opDetuneKnob.setValue(op.detune);
      opFeedbackKnob.setValue(op.feedback);
      opVelKnob.setValue(op.velSens);
      opAttackKnob.setValue(op.attack);
      opDecayKnob.setValue(op.decay);
      opSustainKnob.setValue(op.sustain);
      opReleaseKnob.setValue(op.release);
      opLevelKnob.setValue(op.level);
    },

    updateMeters(opLevels) {
      for (let i = 0; i < OP_COUNT; i++) {
        const lvl = Math.min(1, opLevels[i] ?? 0);
        mixerStrips[i]!.meterFill.style.transform = `scaleY(${lvl.toFixed(3)})`;
      }
    },
  };
}

export function renderAlgoSvg(
  algoSvg: SVGSVGElement,
  algoTitleText: HTMLElement,
  algoFbText: HTMLElement,
  algorithm: number,
  operators: readonly OpConfig[],
  selectedOp: number,
  onSelectOperator: (idx: number) => void,
): void {
  const algo = getAlgorithm(algorithm);
  algoTitleText.textContent = `ALGO ${String(algo.id).padStart(2, '0')} · ${algo.name}`;
  algoFbText.textContent =
    algo.feedbackTarget && algo.feedbackTarget !== algo.feedbackOp
      ? `X-FB: OP${algo.feedbackOp}→OP${algo.feedbackTarget}`
      : `FB: OP${algo.feedbackOp}`;

  algoSvg.innerHTML = '';
  const defs = svgEl('defs', {});
  const mkArrow = (id: string, color: string): void => {
    const marker = svgEl('marker', {
      id,
      viewBox: '0 0 8 8',
      refX: 6.5,
      refY: 4,
      markerWidth: 6,
      markerHeight: 6,
      orient: 'auto-start-reverse',
    });
    marker.appendChild(svgEl('path', { d: 'M0,1 L7,4 L0,7 z', fill: color }));
    defs.appendChild(marker);
  };
  mkArrow('opsix-arr-edge', '#38bdf8');
  mkArrow('opsix-arr-fb', '#c084fc');
  algoSvg.appendChild(defs);

  const posMap = new Map<number, { x: number; y: number }>();
  for (const node of algo.layout) posMap.set(node.op, { x: node.x, y: node.y });

  const boxW = 38;
  const boxH = 26;

  // Carrier output bus line
  const busY = 169;
  const carrierXs = algo.carriers
    .map((c) => posMap.get(c)?.x ?? 180)
    .sort((a, b) => a - b);
  if (carrierXs.length > 0) {
    algoSvg.appendChild(
      svgEl('line', {
        x1: carrierXs[0]!,
        y1: busY,
        x2: carrierXs[carrierXs.length - 1]!,
        y2: busY,
        stroke: '#ff5a5f',
        'stroke-width': 1.8,
        opacity: 0.72,
      }),
    );
    for (const c of algo.carriers) {
      const pt = posMap.get(c);
      if (!pt) continue;
      algoSvg.appendChild(
        svgEl('line', {
          x1: pt.x,
          y1: pt.y + boxH / 2,
          x2: pt.x,
          y2: busY,
          stroke: '#ff5a5f',
          'stroke-width': 1.6,
          opacity: 0.85,
        }),
      );
    }
    const outLbl = svgEl('text', {
      x: 344,
      y: busY + 2,
      fill: '#ff7b7f',
      'font-size': 8.5,
      'font-weight': 700,
      'text-anchor': 'end',
    });
    outLbl.textContent = 'OUT';
    algoSvg.appendChild(outLbl);
  }

  // Directed modulation edges
  for (const [from, to] of algo.edges) {
    const a = posMap.get(from);
    const b = posMap.get(to);
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const sx = a.x + (dx / len) * 18;
    const sy = a.y + (dy / len) * 14;
    const ex = b.x - (dx / len) * 19;
    const ey = b.y - (dy / len) * 16;
    algoSvg.appendChild(
      svgEl('line', {
        x1: sx.toFixed(1),
        y1: sy.toFixed(1),
        x2: ex.toFixed(1),
        y2: ey.toFixed(1),
        stroke: '#38bdf8',
        'stroke-width': 1.7,
        'marker-end': 'url(#opsix-arr-edge)',
        opacity: 0.9,
      }),
    );
  }

  // Feedback / Cross-feedback loop
  const fbFrom = posMap.get(algo.feedbackOp);
  const fbToNum = algo.feedbackTarget ?? algo.feedbackOp;
  const fbTo = posMap.get(fbToNum);
  if (fbFrom && fbTo) {
    if (algo.feedbackOp === fbToNum) {
      const x = fbFrom.x;
      const y = fbFrom.y;
      const path = `M ${x + boxW / 2} ${y - 4} C ${x + boxW / 2 + 19} ${y - 16}, ${x + boxW / 2 + 19} ${y + 18}, ${x + boxW / 2 + 2} ${y + 6}`;
      algoSvg.appendChild(
        svgEl('path', {
          d: path,
          fill: 'none',
          stroke: '#c084fc',
          'stroke-width': 1.8,
          'marker-end': 'url(#opsix-arr-fb)',
        }),
      );
    } else {
      const cx = (fbFrom.x + fbTo.x) * 0.5 + 34;
      const cy = (fbFrom.y + fbTo.y) * 0.5;
      const path = `M ${fbFrom.x + boxW / 2} ${fbFrom.y} Q ${cx} ${cy} ${fbTo.x + boxW / 2 + 2} ${fbTo.y}`;
      algoSvg.appendChild(
        svgEl('path', {
          d: path,
          fill: 'none',
          stroke: '#c084fc',
          'stroke-width': 1.7,
          'stroke-dasharray': '4 2.5',
          'marker-end': 'url(#opsix-arr-fb)',
        }),
      );
    }
  }

  // Draw operator boxes
  for (const node of algo.layout) {
    const idx = node.op - 1;
    const role = getOpRole(algo, idx);
    const isSel = idx === selectedOp;
    const isMuted = operators[idx]!.mute;
    const stroke =
      role === 'carrier' ? '#ff5a5f' : role === 'hybrid' ? '#c084fc' : '#38bdf8';
    const fill =
      role === 'carrier'
        ? 'rgba(255, 90, 95, 0.2)'
        : role === 'hybrid'
          ? 'rgba(192, 132, 252, 0.22)'
          : 'rgba(56, 189, 248, 0.18)';

    const g = svgEl('g', {
      class: 'opsix-algo-node',
      role: 'button',
      tabindex: 0,
      'aria-label': `Select operator ${node.op} (${OP_MODE_NAMES[operators[idx]!.mode]})`,
      opacity: isMuted ? 0.42 : 1,
    });
    g.addEventListener('click', () => onSelectOperator(idx));
    g.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onSelectOperator(idx);
      }
    });

    if (isSel) {
      g.appendChild(
        svgEl('rect', {
          x: node.x - boxW / 2 - 3,
          y: node.y - boxH / 2 - 3,
          width: boxW + 6,
          height: boxH + 6,
          rx: 6,
          fill: 'none',
          stroke: '#58f0c8',
          'stroke-width': 1.8,
        }),
      );
    }

    g.appendChild(
      svgEl('rect', {
        x: node.x - boxW / 2,
        y: node.y - boxH / 2,
        width: boxW,
        height: boxH,
        rx: 4,
        fill,
        stroke,
        'stroke-width': 1.5,
      }),
    );

    const numTxt = svgEl('text', {
      x: node.x,
      y: node.y - 1.5,
      fill: '#f3f7fa',
      'font-size': 10.5,
      'font-weight': 800,
      'text-anchor': 'middle',
    });
    numTxt.textContent = `OP${node.op}`;

    const modeTxt = svgEl('text', {
      x: node.x,
      y: node.y + 8.5,
      fill: '#bdf9e7',
      'font-size': 7.5,
      'font-weight': 700,
      'text-anchor': 'middle',
    });
    modeTxt.textContent = OP_MODE_SHORT[operators[idx]!.mode] ?? 'FM';

    g.append(numTxt, modeTxt);
    algoSvg.appendChild(g);
  }
}

export function renderOpOledSvg(
  opWaveSvg: SVGSVGElement,
  opOledTitle: HTMLElement,
  opOledSub: HTMLElement,
  opOledFoot: HTMLElement,
  algorithm: number,
  operators: readonly OpConfig[],
  selectedOp: number,
): void {
  const op = operators[selectedOp]!;
  const algo = getAlgorithm(algorithm);
  const role = getOpRole(algo, selectedOp);
  const accent =
    role === 'carrier' ? '#ff5a5f' : role === 'hybrid' ? '#c084fc' : '#38bdf8';

  opOledTitle.textContent = `OP ${selectedOp + 1} · ${OP_MODE_NAMES[op.mode]}`;
  opOledSub.textContent = `${OP_WAVE_NAMES[op.wave]}`;
  opOledFoot.textContent = `${op.fixedMode === 1 ? `FIXED ${Math.round(op.fixedHz)} Hz` : `RATIO ${fmtRatio(op.ratio)}`} · LVL ${Math.round(op.level * 100)}% · FB ${Math.round(op.feedback * 100)}%`;

  opWaveSvg.innerHTML = '';
  opWaveSvg.appendChild(svgEl('line', { x1: 8, y1: 62, x2: 184, y2: 62, stroke: '#173138', 'stroke-width': 1 }));
  opWaveSvg.appendChild(svgEl('line', { x1: 198, y1: 10, x2: 198, y2: 114, stroke: '#173138', 'stroke-width': 1 }));

  let waveD = '';
  const steps = 96;
  for (let i = 0; i <= steps; i++) {
    const ph = i / steps;
    const x = 10 + ph * 174;
    const y = 62 - previewWaveSample(op.wave, ph) * 44;
    waveD += `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)} `;
  }
  opWaveSvg.appendChild(
    svgEl('path', {
      d: waveD,
      fill: 'none',
      stroke: '#58f0c8',
      'stroke-width': 2.2,
    }),
  );

  const waveLbl = svgEl('text', { x: 12, y: 16, fill: '#79c9b6', 'font-size': 8.5, 'font-weight': 700 });
  waveLbl.textContent = 'WAVEFORM';
  opWaveSvg.appendChild(waveLbl);

  const ax = 212;
  const baseY = 108;
  const topY = 26;
  const totalW = 136;
  const aNorm = Math.min(0.32, Math.max(0.03, Math.sqrt(op.attack / 5) * 0.34));
  const dNorm = Math.min(0.34, Math.max(0.05, Math.sqrt(op.decay / 6) * 0.36));
  const rNorm = Math.min(0.28, Math.max(0.05, Math.sqrt(op.release / 8) * 0.3));
  const x1 = ax + aNorm * totalW;
  const x2 = x1 + dNorm * totalW;
  const x3 = Math.max(x2 + 10, ax + totalW - rNorm * totalW);
  const x4 = ax + totalW;
  const susY = baseY - op.sustain * (baseY - topY);

  const adsrD = `M ${ax} ${baseY} L ${x1.toFixed(1)} ${topY} L ${x2.toFixed(1)} ${susY.toFixed(1)} L ${x3.toFixed(1)} ${susY.toFixed(1)} L ${x4} ${baseY}`;
  opWaveSvg.appendChild(
    svgEl('path', {
      d: `${adsrD} Z`,
      fill: accent,
      opacity: 0.18,
    }),
  );
  opWaveSvg.appendChild(
    svgEl('path', {
      d: adsrD,
      fill: 'none',
      stroke: accent,
      'stroke-width': 2.1,
    }),
  );
  const egLbl = svgEl('text', { x: 212, y: 16, fill: '#79c9b6', 'font-size': 8.5, 'font-weight': 700 });
  egLbl.textContent = 'OP ADSR';
  opWaveSvg.appendChild(egLbl);
}
