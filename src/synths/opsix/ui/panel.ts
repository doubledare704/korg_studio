import { Arpeggiator } from '../../../audio/arpeggiator.ts';
import { MidiController, midiNormToBpm } from '../../../audio/midi.ts';
import { MidiSectionPager, mapMidiNormToSpec } from '../../../audio/midi-pager.ts';
import { createMidiPageHighlighter } from '../../../apps/shared/midi-page-ui.ts';
import { LFO_SHAPE_NAMES } from '../../../dsp/digital/lfo.ts';
import { DIGITAL_FILTER_NAMES } from '../../../dsp/digital/multimode-filter.ts';
import { MOD_FX_NAMES } from '../../../dsp/digital/stereo-fx.ts';
import type { ArpMode } from '../../../shared/messages.ts';
import { AudioEngine } from '../audio/audio-engine.ts';
import { PRESETS, type Preset } from '../presets/factory-presets.ts';
import {
  deleteUserPatch,
  exportPatchJson,
  importPatchJson,
  loadUserPatches,
  saveUserPatch,
  type StoredOpsixPatch,
} from '../presets/storage.ts';
import {
  ALGORITHMS,
  ALGO_COUNT,
  OP_COUNT,
  OP_MODE_NAMES,
  OP_MODE_SHORT,
  OP_WAVE_NAMES,
  createDefaultOperators,
  getAlgorithm,
  getOpRole,
  getOpRoleBadge,
  type OpConfig,
} from '../shared/algorithms.ts';
import {
  OP_LEVEL_IDS,
  OP_RATIO_IDS,
  PARAM_BY_ID,
  PARAM_SPECS,
  clampParam,
  createDefaultParams,
  type ParamId,
  type ParamState,
} from '../shared/params.ts';
import { OPSIX_MIDI_PAGES } from '../shared/midi-pages.ts';
import {
  expToNorm,
  fmtRatio,
  fmtSeconds,
  formatOpRatioDisplay,
  formatParamValue,
  normToExp,
} from '../shared/scales.ts';
import '../styles/opsix.css';

interface KnobHandle {
  readonly element: HTMLElement;
  setValue(value: number): void;
  setConfig?(opts: {
    label?: string;
    min?: number;
    max?: number;
    step?: number;
    defaultValue?: number;
    expScale?: boolean;
    format?: (v: number) => string;
  }): void;
}

interface GenericKnobOptions {
  id: string;
  label: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  initial: number;
  bipolar?: boolean;
  compact?: boolean;
  expScale?: boolean;
  format: (value: number) => string;
  onChange: (value: number) => void;
}

function snapValue(val: number, min: number, max: number, step: number): number {
  const clamped = Math.max(min, Math.min(max, Number.isFinite(val) ? val : min));
  if (step <= 0) return clamped;
  const snapped = Math.round((clamped - min) / step) * step + min;
  return Math.max(min, Math.min(max, Number(snapped.toFixed(6))));
}

function createOpsixKnob(opts: GenericKnobOptions): KnobHandle {
  let min = opts.min;
  let max = opts.max;
  let step = opts.step;
  let defaultValue = opts.defaultValue;
  let expScale = Boolean(opts.expScale && min > 0);
  let format = opts.format;
  let current = snapValue(opts.initial, min, max, step);

  const root = document.createElement('div');
  root.className = opts.compact ? 'opsix-knob opsix-knob--compact' : 'opsix-knob';
  root.dataset.bipolar = String(Boolean(opts.bipolar || (min < 0 && max > 0)));

  const label = document.createElement('label');
  label.className = 'opsix-ctrl-label';
  label.htmlFor = opts.id;
  label.textContent = opts.label;

  const dial = document.createElement('div');
  dial.className = 'opsix-knob__dial';

  const ring = document.createElement('div');
  ring.className = 'opsix-knob__ring';
  ring.setAttribute('aria-hidden', 'true');

  const arc = document.createElement('div');
  arc.className = 'opsix-knob__arc';
  arc.setAttribute('aria-hidden', 'true');

  const cap = document.createElement('div');
  cap.className = 'opsix-knob__cap';
  cap.setAttribute('aria-hidden', 'true');

  const pointer = document.createElement('span');
  pointer.className = 'opsix-knob__pointer';
  cap.appendChild(pointer);

  const input = document.createElement('input');
  input.type = 'range';
  input.id = opts.id;
  input.className = 'opsix-knob__input';
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);

  const readout = document.createElement('output');
  readout.className = 'opsix-ctrl-readout';
  readout.htmlFor = opts.id;

  const valToNorm = (v: number): number =>
    expScale ? expToNorm(v, min, max) : (v - min) / (max - min || 1);

  const normToVal = (n: number): number =>
    expScale ? normToExp(n, min, max) : min + n * (max - min);

  const render = (): void => {
    const norm = Math.max(0, Math.min(1, valToNorm(current)));
    const deg = -135 + norm * 270;
    dial.style.setProperty('--knob-norm', norm.toFixed(4));
    dial.style.setProperty('--knob-angle', `${deg.toFixed(2)}deg`);
    input.value = String(current);
    const txt = format(current);
    readout.textContent = txt;
    input.setAttribute('aria-valuetext', txt);
  };

  const commit = (raw: number, emit: boolean): void => {
    const next = snapValue(raw, min, max, step);
    if (next === current && emit) return;
    current = next;
    render();
    if (emit) opts.onChange(next);
  };

  input.addEventListener('input', () => {
    const parsed = Number.parseFloat(input.value);
    if (Number.isFinite(parsed)) {
      current = snapValue(parsed, min, max, step);
      render();
      opts.onChange(current);
    }
  });

  let dragId: number | null = null;
  let startY = 0;
  let startNorm = 0;
  let lastTap = 0;

  input.addEventListener('pointerdown', (ev: PointerEvent) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    input.focus({ preventScroll: true });

    const now = ev.timeStamp;
    if (now - lastTap < 300) {
      lastTap = 0;
      commit(defaultValue, true);
      return;
    }
    lastTap = now;
    dragId = ev.pointerId;
    startY = ev.clientY;
    startNorm = valToNorm(current);
    input.setPointerCapture(ev.pointerId);
  });

  input.addEventListener('pointermove', (ev: PointerEvent) => {
    if (dragId !== ev.pointerId) return;
    const dy = startY - ev.clientY;
    if (Math.abs(dy) > 2) lastTap = 0;
    const sens = ev.shiftKey ? 520 : 155;
    const nextNorm = Math.max(0, Math.min(1, startNorm + dy / sens));
    commit(normToVal(nextNorm), true);
  });

  const endDrag = (ev: PointerEvent): void => {
    if (dragId !== ev.pointerId) return;
    dragId = null;
    if (input.hasPointerCapture(ev.pointerId)) input.releasePointerCapture(ev.pointerId);
  };

  input.addEventListener('pointerup', endDrag);
  input.addEventListener('pointercancel', endDrag);
  input.addEventListener('dblclick', () => commit(defaultValue, true));

  dial.append(ring, arc, cap, input);
  root.append(label, dial, readout);
  render();

  return {
    element: root,
    setValue(value: number) {
      current = snapValue(value, min, max, step);
      render();
    },
    setConfig(cfg) {
      if (cfg.label !== undefined) label.textContent = cfg.label;
      if (cfg.min !== undefined) {
        min = cfg.min;
        input.min = String(min);
      }
      if (cfg.max !== undefined) {
        max = cfg.max;
        input.max = String(max);
      }
      if (cfg.step !== undefined) {
        step = cfg.step;
        input.step = String(step);
      }
      if (cfg.defaultValue !== undefined) defaultValue = cfg.defaultValue;
      if (cfg.expScale !== undefined) expScale = Boolean(cfg.expScale && min > 0);
      if (cfg.format !== undefined) format = cfg.format;
      current = snapValue(current, min, max, step);
      render();
    },
  };
}

function createSelectField(
  id: string,
  labelText: string,
  options: readonly string[],
  initialIndex: number,
  onChange: (index: number) => void,
): { element: HTMLElement; select: HTMLSelectElement; setValue(idx: number): void } {
  const wrap = document.createElement('div');
  wrap.className = 'opsix-select-field';
  const lbl = document.createElement('label');
  lbl.className = 'opsix-ctrl-label';
  lbl.htmlFor = id;
  lbl.textContent = labelText;
  const sel = document.createElement('select');
  sel.id = id;
  sel.className = 'opsix-select';
  options.forEach((optText, i) => {
    const o = document.createElement('option');
    o.value = String(i);
    o.textContent = optText;
    sel.appendChild(o);
  });
  sel.value = String(Math.max(0, Math.min(options.length - 1, Math.round(initialIndex))));
  sel.addEventListener('change', () => onChange(Number(sel.value)));
  wrap.append(lbl, sel);
  return {
    element: wrap,
    select: sel,
    setValue(idx: number) {
      sel.value = String(Math.max(0, Math.min(options.length - 1, Math.round(idx))));
    },
  };
}

/** Deterministic waveform preview formula matching the DSP wavetables for OLED OP EDIT view. */
function previewWaveSample(waveIdx: number, phase: number): number {
  const p = phase * Math.PI * 2;
  switch (waveIdx) {
    case 0:
      return Math.sin(p);
    case 1:
      return Math.round(Math.sin(p) * 32) / 32;
    case 2:
      return Math.round(Math.sin(p) * 6) / 6;
    case 3:
      return 1 - 4 * Math.abs(Math.round(phase - 0.25) - (phase - 0.25));
    case 4:
    case 5:
      return 2 * (phase - Math.floor(phase + 0.5));
    case 6:
    case 7:
      return phase < 0.5 ? 0.92 : -0.92;
    case 8:
      return (Math.sin(p) + 0.5 * Math.sin(2 * p) + 0.33 * Math.sin(3 * p)) / 1.4;
    case 9:
      return (Math.sin(p) + 0.33 * Math.sin(3 * p) + 0.2 * Math.sin(5 * p)) / 1.2;
    case 10:
      return Math.sin(p) - 0.11 * Math.sin(3 * p) + 0.04 * Math.sin(5 * p);
    case 11:
      return (
        Math.sin(p) +
        0.8 * Math.sin(2 * p) +
        0.64 * Math.sin(3 * p) +
        0.5 * Math.sin(4 * p) +
        0.38 * Math.sin(5 * p)
      ) / 2.6;
    case 12:
      return (Math.sin(p) + 0.72 * Math.sin(2 * p)) / 1.48;
    case 13:
      return (Math.sin(p) + 0.68 * Math.sin(3 * p)) / 1.45;
    case 14:
      return (Math.sin(p) + 0.64 * Math.sin(4 * p)) / 1.4;
    case 15:
      return (Math.sin(p) + 0.58 * Math.sin(5 * p)) / 1.38;
    case 16:
      return (Math.sin(p) + 0.52 * Math.sin(6 * p)) / 1.34;
    case 17:
      return (Math.sin(p) + 0.48 * Math.sin(7 * p)) / 1.32;
    case 18:
      return (Math.sin(p) + 0.44 * Math.sin(8 * p)) / 1.28;
    case 19: {
      const bucket = Math.floor(phase * 10);
      return Math.sin(bucket * 12.9898 + 1.3) * 0.85;
    }
    case 20:
      return Math.sin(phase * 97.3) * Math.cos(phase * 53.7) * 0.92;
    case 21:
      return (Math.sin(phase * 47.1) * 0.6 + Math.sin(phase * 19.7) * 0.4) * 0.9;
    case 22:
      return Math.sin(phase * 141.7) * 0.85;
    default:
      return Math.sin(p);
  }
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
function midiToName(midi: number): string {
  const name = NOTE_NAMES[((midi % 12) + 12) % 12] ?? 'C';
  const oct = Math.floor(midi / 12) - 1;
  return `${name}${oct}`;
}

function isBlackKey(midi: number): boolean {
  const m = midi % 12;
  return m === 1 || m === 3 || m === 6 || m === 8 || m === 10;
}

const QWERTY_MAP = 'zsxdcvgbhnjm,l.q2w3er5t6y7ui9o0p';
const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

type OledTab = 'algo' | 'op' | 'scope';

interface MixerStripRefs {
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

export function mountPanel(container: HTMLElement): { dispose(): void } {
  const root = document.createElement('section');
  root.className = 'opsix-root';
  root.setAttribute('aria-label', 'Korg opsix Altered FM Synthesizer');
  container.appendChild(root);

  const engine = new AudioEngine();
  let disposed = false;
  let audioStarted = false;
  let params: ParamState = createDefaultParams();
  let operators: OpConfig[] = createDefaultOperators();
  let selectedOp = 0;
  let oledTab: OledTab = 'algo';
  let userPatches: StoredOpsixPatch[] = loadUserPatches();
  let activePresetRef: { kind: 'factory' | 'user'; id: string } = {
    kind: 'factory',
    id: PRESETS[0]!.id,
  };
  let octaveOffset = 0; // 0 => C2..C5 (MIDI 36..72)
  let holdActive = false;
  let midiSustain = false;
  const activeNotes = new Map<number, Set<string>>();
  const deferredMidiNotes = new Set<number>();
  const deferredHoldNotes = new Set<number>();
  const pointerKeys = new Map<number, number>();
  const globalKnobs = new Map<ParamId, KnobHandle>();
  const globalSelects = new Map<ParamId, { setValue(i: number): void }>();
  const unisonButtons: HTMLButtonElement[] = [];

  // ---------------------------------------------------------------------------
  // Helper: Send / sync note events
  // ---------------------------------------------------------------------------
  const setKeyVisual = (midi: number, pressed: boolean): void => {
    const keyBtn = keyboardEl.querySelector<HTMLButtonElement>(`[data-midi="${midi}"]`);
    if (keyBtn) keyBtn.setAttribute('aria-pressed', String(pressed));
  };

  const triggerEngineNoteOn = (midi: number, velocity = 0.84): void => {
    if (!audioStarted) return;
    engine.noteOn(midi, velocity);
  };

  const triggerEngineNoteOff = (midi: number): void => {
    engine.noteOff(midi);
  };

  const arp = new Arpeggiator({
    onNoteOn: (midi, vel) => triggerEngineNoteOn(midi, vel),
    onNoteOff: (midi) => triggerEngineNoteOff(midi),
  });

  const pressNote = (midi: number, source: string, velocity = 0.84): void => {
    if (disposed) return;
    if (source === 'midi') deferredMidiNotes.delete(midi);
    if (holdActive) deferredHoldNotes.delete(midi);
    let srcs = activeNotes.get(midi);
    const isFirst = !srcs;
    if (!srcs) {
      srcs = new Set();
      activeNotes.set(midi, srcs);
    }
    srcs.add(source);
    setKeyVisual(midi, true);
    if (isFirst) {
      arp.noteOn(midi, velocity);
    }
  };

  const releaseNote = (midi: number, source: string): void => {
    const srcs = activeNotes.get(midi);
    if (!srcs?.has(source)) return;
    if (source === 'midi' && midiSustain) {
      deferredMidiNotes.add(midi);
      return;
    }
    if (holdActive && source !== 'panic') {
      deferredHoldNotes.add(midi);
      return;
    }
    srcs.delete(source);
    if (srcs.size > 0) return;
    activeNotes.delete(midi);
    setKeyVisual(midi, false);
    arp.noteOff(midi);
  };

  const releaseAllNotes = (): void => {
    arp.clear();
    for (const midi of Array.from(activeNotes.keys())) {
      setKeyVisual(midi, false);
    }
    activeNotes.clear();
    deferredMidiNotes.clear();
    deferredHoldNotes.clear();
    pointerKeys.clear();
    engine.allNotesOff();
  };

  // ---------------------------------------------------------------------------
  // Build Top Hardware Toolbar
  // ---------------------------------------------------------------------------
  const toolbar = document.createElement('header');
  toolbar.className = 'opsix-toolbar';

  const brand = document.createElement('div');
  brand.className = 'opsix-brand';
  const wordmark = document.createElement('div');
  wordmark.className = 'opsix-brand__row';
  const korgLogo = document.createElement('span');
  korgLogo.className = 'opsix-brand__korg';
  korgLogo.textContent = 'KORG';
  const modelName = document.createElement('h1');
  modelName.className = 'opsix-brand__model';
  modelName.textContent = 'opsix';
  wordmark.append(korgLogo, modelName);
  const subTag = document.createElement('p');
  subTag.className = 'opsix-brand__sub';
  subTag.textContent = 'ALTERED FM SYNTHESIZER';
  brand.append(wordmark, subTag);

  // Preset browser bar
  const presetBar = document.createElement('div');
  presetBar.className = 'opsix-preset-bar';

  const presetPrevBtn = document.createElement('button');
  presetPrevBtn.type = 'button';
  presetPrevBtn.className = 'opsix-btn opsix-btn--icon';
  presetPrevBtn.setAttribute('aria-label', 'Previous preset');
  presetPrevBtn.textContent = '◀';

  const presetSelect = document.createElement('select');
  presetSelect.id = 'opsix-preset-select';
  presetSelect.className = 'opsix-preset-select';
  presetSelect.setAttribute('aria-label', 'Select preset');

  const presetNextBtn = document.createElement('button');
  presetNextBtn.type = 'button';
  presetNextBtn.className = 'opsix-btn opsix-btn--icon';
  presetNextBtn.setAttribute('aria-label', 'Next preset');
  presetNextBtn.textContent = '▶';

  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = 'opsix-btn';
  saveBtn.textContent = 'SAVE';

  const deleteBtn = document.createElement('button');
  deleteBtn.type = 'button';
  deleteBtn.className = 'opsix-btn opsix-btn--danger';
  deleteBtn.textContent = 'DEL';
  deleteBtn.hidden = true;

  const exportBtn = document.createElement('button');
  exportBtn.type = 'button';
  exportBtn.className = 'opsix-btn';
  exportBtn.textContent = 'EXPORT';

  const importBtn = document.createElement('button');
  importBtn.type = 'button';
  importBtn.className = 'opsix-btn';
  importBtn.textContent = 'IMPORT';

  const importInput = document.createElement('input');
  importInput.type = 'file';
  importInput.accept = '.json,application/json';
  importInput.hidden = true;

  presetBar.append(
    presetPrevBtn,
    presetSelect,
    presetNextBtn,
    saveBtn,
    deleteBtn,
    exportBtn,
    importBtn,
    importInput,
  );

  // Right utility controls
  const actionsBar = document.createElement('div');
  actionsBar.className = 'opsix-actions';

  const scopeToggleBtn = document.createElement('button');
  scopeToggleBtn.type = 'button';
  scopeToggleBtn.className = 'opsix-btn';
  scopeToggleBtn.textContent = 'SCOPE';
  scopeToggleBtn.setAttribute('aria-pressed', 'false');

  const manualBtn = document.createElement('button');
  manualBtn.type = 'button';
  manualBtn.className = 'opsix-btn';
  manualBtn.textContent = 'MANUAL';

  const startBtn = document.createElement('button');
  startBtn.type = 'button';
  startBtn.className = 'opsix-btn opsix-btn--power';
  const powerLed = document.createElement('span');
  powerLed.className = 'opsix-power-led';
  powerLed.setAttribute('aria-hidden', 'true');
  const startLabel = document.createElement('span');
  startLabel.textContent = '⏻ START AUDIO';
  startBtn.append(powerLed, startLabel);

  actionsBar.append(scopeToggleBtn, manualBtn, startBtn);
  toolbar.append(brand, presetBar, actionsBar);

  // Compact status strip
  const statusBar = document.createElement('div');
  statusBar.className = 'opsix-statusbar';
  const statusText = document.createElement('span');
  statusText.className = 'opsix-status-text';
  statusText.setAttribute('role', 'status');
  statusText.setAttribute('aria-live', 'polite');
  statusText.textContent = 'Click START AUDIO to enable the 6-operator Altered FM engine.';
  const patchTipEl = document.createElement('span');
  patchTipEl.className = 'opsix-patch-tip';
  const voiceBadge = document.createElement('span');
  voiceBadge.className = 'opsix-voice-badge';
  voiceBadge.textContent = '0 / 16 VOICES';
  statusBar.append(statusText, patchTipEl, voiceBadge);

  // ---------------------------------------------------------------------------
  // Centerpiece Chassis: 6-Operator Mixer (Left) + Glowing OLED Display (Right)
  // ---------------------------------------------------------------------------
  const chassis = document.createElement('div');
  chassis.className = 'opsix-chassis';

  const centerpiece = document.createElement('div');
  centerpiece.className = 'opsix-centerpiece';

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
    strip.dataset.selected = String(opIdx === selectedOp);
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
    modePill.addEventListener('click', () => selectOperator(opIdx));

    const ratioKnob = createOpsixKnob({
      id: `opsix-mix-ratio-${opIdx}`,
      label: 'RATIO',
      min: 0.25,
      max: 16,
      step: 0.05,
      defaultValue: opIdx + 1,
      initial: operators[opIdx]!.ratio,
      compact: true,
      format: () => formatOpRatioDisplay(operators[opIdx]!),
      onChange: (val) => {
        if (operators[opIdx]!.fixedMode === 1) {
          updateOperator(opIdx, { fixedHz: val });
        } else {
          updateOperator(opIdx, { ratio: val });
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
    levelInput.value = String(operators[opIdx]!.level);
    levelInput.setAttribute('aria-label', `OP ${opIdx + 1} level`);
    levelInput.setAttribute('aria-valuetext', `${Math.round(operators[opIdx]!.level * 100)}%`);

    const levelOutput = document.createElement('output');
    levelOutput.className = 'opsix-ctrl-readout';
    levelOutput.htmlFor = levelInput.id;
    levelOutput.textContent = `${Math.round(operators[opIdx]!.level * 100)}%`;

    levelInput.addEventListener('input', () => {
      const v = clampParam(OP_LEVEL_IDS[opIdx]!, Number(levelInput.value));
      updateOperator(opIdx, { level: v });
    });
    levelInput.addEventListener('dblclick', () => {
      const def = PARAM_BY_ID[OP_LEVEL_IDS[opIdx]!].default;
      updateOperator(opIdx, { level: def });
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
      updateOperator(opIdx, { mute: !operators[opIdx]!.mute });
    });

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'opsix-strip-btn opsix-strip-btn--edit';
    editBtn.textContent = 'EDIT';
    editBtn.setAttribute('aria-pressed', String(opIdx === selectedOp));
    editBtn.addEventListener('click', () => selectOperator(opIdx));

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

  centerpiece.append(mixerPanel, oledPanel);

  // ---------------------------------------------------------------------------
  // Selected Operator Editor Strip (OP 1..6 deep editing)
  // ---------------------------------------------------------------------------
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
    b.setAttribute('aria-pressed', String(i === selectedOp));
    b.addEventListener('click', () => selectOperator(i));
    opQuickTabBtns.push(b);
    opQuickTabs.appendChild(b);
  }
  opEditorHead.append(opEditorTitleWrap, opQuickTabs);

  const opEditorTop = document.createElement('div');
  opEditorTop.className = 'opsix-op-editor__top';

  // 6 Operator Mode selector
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
    b.addEventListener('click', () => updateOperator(selectedOp, { mode: mIdx }));
    modeBtns.push(b);
    modeSeg.appendChild(b);
  });
  modeWrap.append(modeLbl, modeSeg);

  // 23 Oscillator Waveforms dropdown
  const waveField = createSelectField(
    'opsix-op-wave',
    'WAVEFORM (23)',
    OP_WAVE_NAMES,
    operators[selectedOp]!.wave,
    (idx) => updateOperator(selectedOp, { wave: idx }),
  );

  // Ratio / Fixed toggle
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
  ratioModeBtn.addEventListener('click', () => updateOperator(selectedOp, { fixedMode: 0 }));
  fixedModeBtn.addEventListener('click', () => updateOperator(selectedOp, { fixedMode: 1 }));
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
    initial: operators[selectedOp]!.ratio,
    format: (v) => (operators[selectedOp]!.fixedMode === 1 ? `${Math.round(v)} Hz` : fmtRatio(v)),
    onChange: (val) => {
      if (operators[selectedOp]!.fixedMode === 1) updateOperator(selectedOp, { fixedHz: val });
      else updateOperator(selectedOp, { ratio: val });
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
    onChange: (val) => updateOperator(selectedOp, { detune: val }),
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
    onChange: (val) => updateOperator(selectedOp, { feedback: val }),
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
    onChange: (val) => updateOperator(selectedOp, { velSens: val }),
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
    onChange: (val) => updateOperator(selectedOp, { attack: val }),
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
    onChange: (val) => updateOperator(selectedOp, { decay: val }),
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
    onChange: (val) => updateOperator(selectedOp, { sustain: val }),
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
    onChange: (val) => updateOperator(selectedOp, { release: val }),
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
    onChange: (val) => updateOperator(selectedOp, { level: val }),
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

  // ---------------------------------------------------------------------------
  // Global Synthesis Modules Grid
  // ---------------------------------------------------------------------------
  const addParamKnob = (parent: HTMLElement, id: ParamId, opts?: { expScale?: boolean; compact?: boolean }): KnobHandle => {
    const spec = PARAM_BY_ID[id];
    const knob = createOpsixKnob({
      id: `opsix-param-${id}`,
      label: spec.label.toUpperCase(),
      min: spec.min,
      max: spec.max,
      step: spec.step,
      defaultValue: spec.default,
      initial: params[id],
      expScale: opts?.expScale,
      compact: opts?.compact,
      format: (v) => formatParamValue(id, v),
      onChange: (val) => setGlobalParam(id, val),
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
    params.filterType,
    (idx) => setGlobalParam('filterType', idx),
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
  const divider = document.createElement('span');
  divider.className = 'opsix-row-divider';
  divider.setAttribute('aria-hidden', 'true');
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
      params[ld.shapeId],
      (idx) => setGlobalParam(ld.shapeId, idx),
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
    b.setAttribute('aria-pressed', String(Math.round(params.unisonVoices) === count));
    b.addEventListener('click', () => setGlobalParam('unisonVoices', count));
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
    params.fxModType,
    (idx) => setGlobalParam('fxModType', idx),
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

  // ---------------------------------------------------------------------------
  // Performance Deck: Wheels + Arp + MIDI + 37-key Keyboard (C2–C5)
  // ---------------------------------------------------------------------------
  const perfDeck = document.createElement('section');
  perfDeck.className = 'opsix-perf';

  const perfControls = document.createElement('div');
  perfControls.className = 'opsix-perf-bar';

  // Octave
  const octWrap = document.createElement('div');
  octWrap.className = 'opsix-perf-group';
  const octLbl = document.createElement('span');
  octLbl.className = 'opsix-ctrl-label';
  octLbl.textContent = 'OCTAVE';
  const octDownBtn = document.createElement('button');
  octDownBtn.type = 'button';
  octDownBtn.className = 'opsix-btn opsix-btn--icon';
  octDownBtn.textContent = '−';
  octDownBtn.setAttribute('aria-label', 'Octave down');
  const octReadout = document.createElement('span');
  octReadout.className = 'opsix-oct-readout';
  octReadout.textContent = 'C2–C5';
  const octUpBtn = document.createElement('button');
  octUpBtn.type = 'button';
  octUpBtn.className = 'opsix-btn opsix-btn--icon';
  octUpBtn.textContent = '+';
  octUpBtn.setAttribute('aria-label', 'Octave up');
  octWrap.append(octLbl, octDownBtn, octReadout, octUpBtn);

  // Arpeggiator
  const arpWrap = document.createElement('div');
  arpWrap.className = 'opsix-perf-group';
  const arpLbl = document.createElement('span');
  arpLbl.className = 'opsix-ctrl-label';
  arpLbl.textContent = 'ARPEGGIATOR';
  const arpModeSelect = document.createElement('select');
  arpModeSelect.className = 'opsix-select opsix-select--compact';
  arpModeSelect.setAttribute('aria-label', 'Arpeggiator mode');
  const arpModes: readonly { val: ArpMode; label: string }[] = [
    { val: 'off', label: 'Off' },
    { val: 'up', label: 'Up' },
    { val: 'down', label: 'Down' },
    { val: 'updown', label: 'Up-Down' },
    { val: 'random', label: 'Random' },
  ];
  for (const am of arpModes) {
    const o = document.createElement('option');
    o.value = am.val;
    o.textContent = am.label;
    arpModeSelect.appendChild(o);
  }
  const arpBpmInput = document.createElement('input');
  arpBpmInput.type = 'number';
  arpBpmInput.className = 'opsix-bpm-input';
  arpBpmInput.min = '40';
  arpBpmInput.max = '300';
  arpBpmInput.value = '120';
  arpBpmInput.setAttribute('aria-label', 'Arpeggiator BPM');
  const arpLatchBtn = document.createElement('button');
  arpLatchBtn.type = 'button';
  arpLatchBtn.className = 'opsix-btn opsix-btn--compact';
  arpLatchBtn.textContent = 'LATCH';
  arpLatchBtn.setAttribute('aria-pressed', 'false');
  arpWrap.append(arpLbl, arpModeSelect, arpBpmInput, arpLatchBtn);

  // Hold, Panic, MIDI
  const utilWrap = document.createElement('div');
  utilWrap.className = 'opsix-perf-group';
  const holdBtn = document.createElement('button');
  holdBtn.type = 'button';
  holdBtn.className = 'opsix-btn opsix-btn--compact';
  holdBtn.textContent = 'HOLD';
  holdBtn.setAttribute('aria-pressed', 'false');
  const panicBtn = document.createElement('button');
  panicBtn.type = 'button';
  panicBtn.className = 'opsix-btn opsix-btn--danger opsix-btn--compact';
  panicBtn.textContent = 'PANIC';
  const midiBadge = document.createElement('span');
  midiBadge.className = 'opsix-midi-badge';
  midiBadge.dataset.connected = 'false';
  const midiLed = document.createElement('span');
  midiLed.className = 'opsix-midi-led';
  midiLed.setAttribute('aria-hidden', 'true');
  const midiText = document.createElement('span');
  midiText.textContent = 'MIDI: Init';
  midiBadge.append(midiLed, midiText);
  utilWrap.append(holdBtn, panicBtn, midiBadge);

  const qwertyHint = document.createElement('span');
  qwertyHint.className = 'opsix-qwerty-hint';
  qwertyHint.textContent = 'QWERTY: Z–M / Q–P';

  perfControls.append(octWrap, arpWrap, utilWrap, qwertyHint);

  // Wheels + 37-key keyboard row
  const keybedRow = document.createElement('div');
  keybedRow.className = 'opsix-keybed-row';

  const wheelsWrap = document.createElement('div');
  wheelsWrap.className = 'opsix-wheels';

  const pitchWheelWrap = document.createElement('div');
  pitchWheelWrap.className = 'opsix-wheel';
  const pitchWheel = document.createElement('input');
  pitchWheel.type = 'range';
  pitchWheel.id = 'opsix-pitch-wheel';
  pitchWheel.className = 'opsix-wheel__input';
  pitchWheel.min = '-1';
  pitchWheel.max = '1';
  pitchWheel.step = '0.01';
  pitchWheel.value = '0';
  const pitchLbl = document.createElement('label');
  pitchLbl.htmlFor = pitchWheel.id;
  pitchLbl.className = 'opsix-ctrl-label';
  pitchLbl.textContent = 'PITCH';
  pitchWheelWrap.append(pitchWheel, pitchLbl);

  const modWheelWrap = document.createElement('div');
  modWheelWrap.className = 'opsix-wheel';
  const modWheel = document.createElement('input');
  modWheel.type = 'range';
  modWheel.id = 'opsix-mod-wheel';
  modWheel.className = 'opsix-wheel__input';
  modWheel.min = '0';
  modWheel.max = '1';
  modWheel.step = '0.01';
  modWheel.value = '0';
  const modLbl = document.createElement('label');
  modLbl.htmlFor = modWheel.id;
  modLbl.className = 'opsix-ctrl-label';
  modLbl.textContent = 'MOD';
  modWheelWrap.append(modWheel, modLbl);

  wheelsWrap.append(pitchWheelWrap, modWheelWrap);

  const keyboardScroll = document.createElement('div');
  keyboardScroll.className = 'opsix-keyboard-scroll';
  const keyboardEl = document.createElement('div');
  keyboardEl.className = 'opsix-keyboard';
  keyboardEl.setAttribute('aria-label', '37-key keyboard');
  keyboardScroll.appendChild(keyboardEl);

  keybedRow.append(wheelsWrap, keyboardScroll);
  perfDeck.append(perfControls, keybedRow);

  chassis.append(centerpiece, opEditor, globalGrid, perfDeck);
  root.append(toolbar, statusBar, chassis);

  // ---------------------------------------------------------------------------
  // Native <dialog closedby="any"> Manual & Save Dialogs INSIDE .opsix-root
  // ---------------------------------------------------------------------------
  const manualDialog = document.createElement('dialog');
  manualDialog.className = 'opsix-dialog';
  manualDialog.setAttribute('closedby', 'any');
  manualDialog.setAttribute('aria-labelledby', 'opsix-manual-title');
  manualDialog.innerHTML = `
    <div class="opsix-dialog__head">
      <h2 id="opsix-manual-title">Korg opsix — Altered FM Reference</h2>
      <button type="button" class="opsix-btn opsix-btn--compact" data-close-dialog="manual">CLOSE</button>
    </div>
    <div class="opsix-dialog__body">
      <p class="opsix-note">Independent Web Audio Altered-FM synthesizer inspired by Korg opsix documentation. Original engine &amp; presets — NOT Korg firmware or factory SysEx patches.</p>
      <h3>6 Operator Modes (Per Operator)</h3>
      <ul>
        <li><strong>FM:</strong> Classic phase/frequency modulation with self/cross-feedback &amp; ratio tuning.</li>
        <li><strong>Ring Mod (RM):</strong> Multiplies operator oscillator × incoming modulator for metallic bells &amp; gongs.</li>
        <li><strong>Filter (FLT):</strong> Per-operator resonant TPT SVF filter shaping incoming modulators &amp; its own oscillator.</li>
        <li><strong>Filter FM (FFM):</strong> Audio-rate modulator sweeps the per-operator TPT filter cutoff for screaming vocal/acid textures.</li>
        <li><strong>Wave Folder (WF):</strong> West-Coast multi-stage sine wavefolding driven by level and incoming modulation.</li>
        <li><strong>Effect (FX):</strong> Distortion, bit-reduction &amp; sample-hold crunch processor embedded inside the FM algorithm.</li>
      </ul>
      <h3>40 Algorithm Topologies</h3>
      <p><strong>Algorithms 1–32</strong> model the classic 6-operator DX7 routing topologies (stacks, pairs, Y-forks, fan-outs, additive parallel 6). <strong>Algorithms 33–40</strong> add extended opsix topologies including a 6-op tower, dual cross-feedback stacks, diamond cross-mod, and a ring cascade feedback loop (Algo 40). Click any operator box inside the OLED diagram to jump straight to editing it.</p>
      <h3>Operator Mixer Tri-Color LEDs</h3>
      <p><span class="opsix-legend-chip" data-role="carrier">C Carrier</span> Red sends straight to the stereo output. <span class="opsix-legend-chip" data-role="modulator">M Mod</span> Blue modulates downstream operators. <span class="opsix-legend-chip" data-role="hybrid">FB / C+M</span> Purple denotes hybrid carrier+modulator or feedback loop nodes.</p>
      <h3>23 Oscillator Waveforms</h3>
      <p>${OP_WAVE_NAMES.join(' · ')}</p>
      <h3>Controls &amp; Keyboard Shortcuts</h3>
      <ul>
        <li><strong>Rotary Knobs:</strong> Drag vertically to adjust · hold <kbd>Shift</kbd> for fine control · double-click to reset to default.</li>
        <li><strong>Keyboard:</strong> Play with pointer (supports glissando across keys), QWERTY (<kbd>Z–M</kbd> lower row, <kbd>Q–P</kbd> upper row), or Web MIDI keyboards with Pitch Bend, Mod Wheel &amp; Sustain pedal!</li>
        <li><strong>Global Engine:</strong> 16-voice polyphony · 11-model multimode filter (incl. MS-20 Korg-35 &amp; POLY6 ladder) · Filter &amp; Pitch EGs · 3 LFOs · Stereo Unison · Stereo FX Rack (Drive, Chorus/Ensemble/Phaser, Ping-Pong Delay, Hall Reverb).</li>
      </ul>
    </div>
  `;

  const saveDialog = document.createElement('dialog');
  saveDialog.className = 'opsix-dialog opsix-dialog--compact';
  saveDialog.setAttribute('closedby', 'any');
  saveDialog.setAttribute('aria-labelledby', 'opsix-save-title');
  saveDialog.innerHTML = `
    <div class="opsix-dialog__head">
      <h2 id="opsix-save-title">Save User Patch</h2>
      <button type="button" class="opsix-btn opsix-btn--compact" data-close-dialog="save">CANCEL</button>
    </div>
    <form class="opsix-save-form" method="dialog">
      <label class="opsix-form-field"><span>Patch Name</span><input type="text" name="patchName" maxlength="64" required placeholder="My Altered Patch"></label>
      <label class="opsix-form-field"><span>Category</span><input type="text" name="patchCat" maxlength="32" value="User"></label>
      <label class="opsix-form-field"><span>Notes</span><input type="text" name="patchDesc" maxlength="200" placeholder="Optional patch notes"></label>
      <div class="opsix-dialog__foot">
        <button type="submit" class="opsix-btn opsix-btn--power">SAVE PATCH</button>
      </div>
    </form>
  `;

  root.append(manualDialog, saveDialog);

  manualDialog.querySelector('[data-close-dialog="manual"]')?.addEventListener('click', () => manualDialog.close());
  saveDialog.querySelector('[data-close-dialog="save"]')?.addEventListener('click', () => saveDialog.close());

  const saveForm = saveDialog.querySelector<HTMLFormElement>('.opsix-save-form')!;
  saveForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const fd = new FormData(saveForm);
    const name = String(fd.get('patchName') ?? '').trim();
    if (!name) return;
    const category = String(fd.get('patchCat') ?? 'User').trim() || 'User';
    const description = String(fd.get('patchDesc') ?? '').trim() || 'Custom Altered-FM patch.';
    const saved = saveUserPatch({
      name,
      category,
      description,
      params: { ...params },
      operators: operators.map((o) => ({ ...o })) as [OpConfig, OpConfig, OpConfig, OpConfig, OpConfig, OpConfig],
    });
    userPatches = loadUserPatches();
    activePresetRef = { kind: 'user', id: saved.id };
    rebuildPresetOptions();
    deleteBtn.hidden = false;
    patchTipEl.textContent = saved.description;
    statusText.textContent = `Saved "${saved.name}" to browser storage.`;
    saveDialog.close();
  });

  // ---------------------------------------------------------------------------
  // Keyboard builder (37 keys, C2–C5 default)
  // ---------------------------------------------------------------------------
  const buildKeyboard = (): void => {
    const baseMidi = 36 + octaveOffset * 12; // 36 = C2
    const endMidi = baseMidi + 36; // 72 = C5 (37 keys)
    octReadout.textContent = `${midiToName(baseMidi)}–${midiToName(endMidi)}`;
    keyboardEl.innerHTML = '';

    let whiteCount = 0;
    for (let midi = baseMidi; midi <= endMidi; midi++) {
      if (!isBlackKey(midi)) whiteCount++;
    }
    keyboardEl.style.setProperty('--white-count', String(whiteCount));

    let whitesBefore = 0;
    for (let midi = baseMidi; midi <= endMidi; midi++) {
      const black = isBlackKey(midi);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.midi = String(midi);
      btn.className = black ? 'opsix-key opsix-key--black' : 'opsix-key opsix-key--white';
      btn.setAttribute('aria-label', midiToName(midi));
      btn.setAttribute('aria-pressed', String(activeNotes.has(midi)));
      if (!black && midi % 12 === 0) {
        btn.textContent = midiToName(midi);
      }
      if (black) {
        btn.style.left = `calc(${whitesBefore} * var(--key-w) - var(--black-w) / 2)`;
      } else {
        whitesBefore++;
      }

      btn.addEventListener('pointerdown', (ev) => {
        ev.preventDefault();
        keyboardEl.setPointerCapture(ev.pointerId);
        pointerKeys.set(ev.pointerId, midi);
        pressNote(midi, `ptr-${ev.pointerId}`, 0.86);
      });

      btn.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          if (!ev.repeat) pressNote(midi, `btn-${midi}`, 0.84);
        }
      });
      btn.addEventListener('keyup', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          releaseNote(midi, `btn-${midi}`);
        }
      });

      keyboardEl.appendChild(btn);
    }
  };

  // Pointer glissando directly on keyboard container
  keyboardEl.addEventListener('pointermove', (ev) => {
    const prev = pointerKeys.get(ev.pointerId);
    if (prev === undefined) return;
    const hit = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLButtonElement>('.opsix-key');
    const nextMidi = hit?.dataset.midi ? Number(hit.dataset.midi) : undefined;
    if (nextMidi !== undefined && nextMidi !== prev) {
      releaseNote(prev, `ptr-${ev.pointerId}`);
      pointerKeys.set(ev.pointerId, nextMidi);
      pressNote(nextMidi, `ptr-${ev.pointerId}`, 0.82);
    }
  });

  const endKeyPointer = (ev: PointerEvent): void => {
    const prev = pointerKeys.get(ev.pointerId);
    if (prev !== undefined) {
      pointerKeys.delete(ev.pointerId);
      releaseNote(prev, `ptr-${ev.pointerId}`);
    }
    if (keyboardEl.hasPointerCapture(ev.pointerId)) {
      keyboardEl.releasePointerCapture(ev.pointerId);
    }
  };
  keyboardEl.addEventListener('pointerup', endKeyPointer);
  keyboardEl.addEventListener('pointercancel', endKeyPointer);

  // ---------------------------------------------------------------------------
  // Rendering Helpers (OLED SVG Algorithm Diagram, OP Wave/ADSR, Mixer LEDs)
  // ---------------------------------------------------------------------------
  const renderAlgoSvg = (): void => {
    const algo = getAlgorithm(params.algorithm);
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
      g.addEventListener('click', () => selectOperator(idx));
      g.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          selectOperator(idx);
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
  };

  const renderOpOledSvg = (): void => {
    const op = operators[selectedOp]!;
    const algo = getAlgorithm(params.algorithm);
    const role = getOpRole(algo, selectedOp);
    const accent =
      role === 'carrier' ? '#ff5a5f' : role === 'hybrid' ? '#c084fc' : '#38bdf8';

    opOledTitle.textContent = `OP ${selectedOp + 1} · ${OP_MODE_NAMES[op.mode]}`;
    opOledSub.textContent = `${OP_WAVE_NAMES[op.wave]}`;
    opOledFoot.textContent = `${op.fixedMode === 1 ? `FIXED ${Math.round(op.fixedHz)} Hz` : `RATIO ${fmtRatio(op.ratio)}`} · LVL ${Math.round(op.level * 100)}% · FB ${Math.round(op.feedback * 100)}%`;

    opWaveSvg.innerHTML = '';
    // Grid lines
    opWaveSvg.appendChild(svgEl('line', { x1: 8, y1: 62, x2: 184, y2: 62, stroke: '#173138', 'stroke-width': 1 }));
    opWaveSvg.appendChild(svgEl('line', { x1: 198, y1: 10, x2: 198, y2: 114, stroke: '#173138', 'stroke-width': 1 }));

    // Waveform curve (left half)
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

    // Mini ADSR curve (right half)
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
  };

  const syncMixerUI = (): void => {
    const algo = getAlgorithm(params.algorithm);
    for (let i = 0; i < OP_COUNT; i++) {
      const strip = mixerStrips[i]!;
      const op = operators[i]!;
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
  };

  const syncOpEditorUI = (): void => {
    const algo = getAlgorithm(params.algorithm);
    const op = operators[selectedOp]!;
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
  };

  const syncAllGlobalUI = (): void => {
    algoSelect.value = String(Math.max(0, Math.min(ALGO_COUNT - 1, Math.round(params.algorithm))));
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

  const refreshOled = (): void => {
    renderAlgoSvg();
    renderOpOledSvg();
  };

  const setOledTab = (tab: OledTab): void => {
    oledTab = tab;
    for (const [id, btn] of tabButtons) {
      btn.setAttribute('aria-selected', String(id === tab));
    }
    algoView.hidden = tab !== 'algo';
    opView.hidden = tab !== 'op';
    scopeView.hidden = tab !== 'scope';
    scopeToggleBtn.setAttribute('aria-pressed', String(tab === 'scope'));
    if (tab !== 'scope') refreshOled();
  };

  const selectOperator = (idx: number): void => {
    selectedOp = Math.max(0, Math.min(OP_COUNT - 1, idx));
    syncMixerUI();
    syncOpEditorUI();
    refreshOled();
  };

  const setGlobalParam = (id: ParamId, value: number): void => {
    const clamped = clampParam(id, value);
    params[id] = clamped;
    engine.setParam(id, clamped);

    if (id === 'algorithm') {
      algoSelect.value = String(Math.round(clamped));
      syncMixerUI();
      syncOpEditorUI();
      refreshOled();
      return;
    }
    if (id === 'unisonVoices') {
      unisonButtons.forEach((b, i) => {
        b.setAttribute('aria-pressed', String(Math.round(clamped) === i + 1));
      });
    }
  };

  const updateOperator = (opIndex: number, partial: Partial<OpConfig>): void => {
    const cur = operators[opIndex]!;
    const next: OpConfig = { ...cur, ...partial };
    operators[opIndex] = next;
    params[OP_RATIO_IDS[opIndex]!] = clampParam(OP_RATIO_IDS[opIndex]!, next.ratio);
    params[OP_LEVEL_IDS[opIndex]!] = clampParam(OP_LEVEL_IDS[opIndex]!, next.level);
    engine.setOperator(opIndex, next);
    syncMixerUI();
    if (opIndex === selectedOp) syncOpEditorUI();
    refreshOled();
  };

  // ---------------------------------------------------------------------------
  // Presets & Storage Wiring
  // ---------------------------------------------------------------------------
  const getAllPresetEntries = (): Array<{ kind: 'factory' | 'user'; id: string; data: Preset | StoredOpsixPatch }> => [
    ...PRESETS.map((p) => ({ kind: 'factory' as const, id: p.id, data: p })),
    ...userPatches.map((p) => ({ kind: 'user' as const, id: p.id, data: p })),
  ];

  const rebuildPresetOptions = (): void => {
    presetSelect.innerHTML = '';
    const fGroup = document.createElement('optgroup');
    fGroup.label = `Factory (${PRESETS.length})`;
    for (const p of PRESETS) {
      const o = document.createElement('option');
      o.value = `factory:${p.id}`;
      o.textContent = p.name;
      fGroup.appendChild(o);
    }
    presetSelect.appendChild(fGroup);

    if (userPatches.length > 0) {
      const uGroup = document.createElement('optgroup');
      uGroup.label = `User (${userPatches.length})`;
      for (const p of userPatches) {
        const o = document.createElement('option');
        o.value = `user:${p.id}`;
        o.textContent = p.name;
        uGroup.appendChild(o);
      }
      presetSelect.appendChild(uGroup);
    }
    presetSelect.value = `${activePresetRef.kind}:${activePresetRef.id}`;
  };

  const applyPreset = (kind: 'factory' | 'user', id: string): void => {
    const entry = getAllPresetEntries().find((e) => e.kind === kind && e.id === id);
    if (!entry) return;
    activePresetRef = { kind, id };
    params = { ...createDefaultParams(), ...entry.data.params };
    operators = entry.data.operators.map((o) => ({ ...o }));
    engine.setParams(params);
    engine.setOperators(operators);
    presetSelect.value = `${kind}:${id}`;
    deleteBtn.hidden = kind !== 'user';
    patchTipEl.textContent =
      'tip' in entry.data && entry.data.tip ? entry.data.tip : entry.data.description;
    syncAllGlobalUI();
    syncMixerUI();
    syncOpEditorUI();
    refreshOled();
  };

  presetSelect.addEventListener('change', () => {
    const [k, ...rest] = presetSelect.value.split(':');
    const id = rest.join(':');
    if (k === 'factory' || k === 'user') applyPreset(k, id);
  });

  const stepPreset = (delta: number): void => {
    const all = getAllPresetEntries();
    if (all.length === 0) return;
    const curIdx = all.findIndex((e) => e.kind === activePresetRef.kind && e.id === activePresetRef.id);
    const nextIdx = (curIdx + delta + all.length) % all.length;
    const next = all[nextIdx]!;
    applyPreset(next.kind, next.id);
  };
  presetPrevBtn.addEventListener('click', () => stepPreset(-1));
  presetNextBtn.addEventListener('click', () => stepPreset(1));

  saveBtn.addEventListener('click', () => {
    const nameInput = saveForm.querySelector<HTMLInputElement>('[name="patchName"]')!;
    const currentEntry = getAllPresetEntries().find(
      (e) => e.kind === activePresetRef.kind && e.id === activePresetRef.id,
    );
    nameInput.value = currentEntry ? `${currentEntry.data.name} Copy` : 'Custom Altered FM';
    saveDialog.showModal();
  });

  deleteBtn.addEventListener('click', () => {
    if (activePresetRef.kind !== 'user') return;
    userPatches = deleteUserPatch(activePresetRef.id);
    activePresetRef = { kind: 'factory', id: PRESETS[0]!.id };
    rebuildPresetOptions();
    applyPreset('factory', PRESETS[0]!.id);
    statusText.textContent = 'Deleted user patch.';
  });

  exportBtn.addEventListener('click', () => {
    const currentEntry = getAllPresetEntries().find(
      (e) => e.kind === activePresetRef.kind && e.id === activePresetRef.id,
    );
    const patch: StoredOpsixPatch = {
      id: activePresetRef.id,
      name: currentEntry?.data.name ?? 'opsix Patch',
      category: currentEntry?.data.category ?? 'User',
      description: currentEntry?.data.description ?? 'Exported opsix patch.',
      params: { ...params },
      operators: operators.map((o) => ({ ...o })) as [OpConfig, OpConfig, OpConfig, OpConfig, OpConfig, OpConfig],
      createdAt: Date.now(),
    };
    const json = exportPatchJson(patch);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${patch.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'opsix-patch'}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    statusText.textContent = `Exported "${patch.name}" JSON.`;
  });

  importBtn.addEventListener('click', () => importInput.click());
  importInput.addEventListener('change', async () => {
    const file = importInput.files?.[0];
    importInput.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const imported = importPatchJson(text);
      const saved = saveUserPatch(imported);
      userPatches = loadUserPatches();
      activePresetRef = { kind: 'user', id: saved.id };
      rebuildPresetOptions();
      applyPreset('user', saved.id);
      statusText.textContent = `Imported "${saved.name}".`;
    } catch (err) {
      statusText.textContent = `Import failed: ${err instanceof Error ? err.message : String(err)}`;
    }
  });

  // Algorithm step buttons & select
  algoSelect.addEventListener('change', () => setGlobalParam('algorithm', Number(algoSelect.value)));
  algoPrevBtn.addEventListener('click', () => {
    const cur = Math.round(params.algorithm);
    setGlobalParam('algorithm', (cur - 1 + ALGO_COUNT) % ALGO_COUNT);
  });
  algoNextBtn.addEventListener('click', () => {
    const cur = Math.round(params.algorithm);
    setGlobalParam('algorithm', (cur + 1) % ALGO_COUNT);
  });

  // Toolbar toggles
  scopeToggleBtn.addEventListener('click', () => {
    setOledTab(oledTab === 'scope' ? 'algo' : 'scope');
  });
  manualBtn.addEventListener('click', () => manualDialog.showModal());

  // Audio Start / Ready toggle
  startBtn.addEventListener('click', async () => {
    if (audioStarted) return;
    startBtn.disabled = true;
    try {
      await engine.start();
      if (disposed) {
        engine.dispose();
        return;
      }
      audioStarted = true;
      startBtn.dataset.active = 'true';
      startLabel.textContent = 'AUDIO ON';
      statusText.textContent = 'Engine live — 16 voices · 40 algorithms · 6 Altered-FM modes.';
      engine.setParams(params);
      engine.setOperators(operators);
    } catch (err) {
      if (!disposed) {
        startBtn.disabled = false;
        statusText.textContent = `Audio failed to start: ${err instanceof Error ? err.message : String(err)}`;
      }
    }
  });

  // Performance controls
  octDownBtn.addEventListener('click', () => {
    releaseAllNotes();
    octaveOffset = Math.max(-1, octaveOffset - 1);
    buildKeyboard();
  });
  octUpBtn.addEventListener('click', () => {
    releaseAllNotes();
    octaveOffset = Math.min(2, octaveOffset + 1);
    buildKeyboard();
  });

  arpModeSelect.addEventListener('change', () => {
    arp.setMode(arpModeSelect.value as ArpMode);
  });
  arpBpmInput.addEventListener('change', () => {
    const bpm = Number(arpBpmInput.value);
    if (Number.isFinite(bpm)) {
      const clamped = Math.max(40, Math.min(300, Math.round(bpm)));
      arpBpmInput.value = String(clamped);
      arp.setBpm(clamped);
    }
  });
  arpLatchBtn.addEventListener('click', () => {
    const next = !arp.isLatch();
    arp.setLatch(next);
    arpLatchBtn.setAttribute('aria-pressed', String(next));
  });

  holdBtn.addEventListener('click', () => {
    holdActive = !holdActive;
    holdBtn.setAttribute('aria-pressed', String(holdActive));
    if (!holdActive) {
      for (const note of Array.from(deferredHoldNotes)) {
        deferredHoldNotes.delete(note);
        const srcs = activeNotes.get(note);
        if (srcs) {
          srcs.clear();
          activeNotes.delete(note);
          setKeyVisual(note, false);
          arp.noteOff(note);
        }
      }
    }
  });

  panicBtn.addEventListener('click', () => {
    holdActive = false;
    holdBtn.setAttribute('aria-pressed', 'false');
    releaseAllNotes();
    engine.panic();
    pitchWheel.value = '0';
    engine.setPitchBend(0);
    statusText.textContent = 'Panic: all voices & FX tails reset.';
  });

  // Spring-back Pitch Bend wheel
  pitchWheel.addEventListener('input', () => {
    engine.setPitchBend(Number(pitchWheel.value));
  });
  const resetPitchBend = (): void => {
    pitchWheel.value = '0';
    engine.setPitchBend(0);
  };
  pitchWheel.addEventListener('pointerup', resetPitchBend);
  pitchWheel.addEventListener('pointercancel', resetPitchBend);
  pitchWheel.addEventListener('change', resetPitchBend);

  modWheel.addEventListener('input', () => {
    engine.setModWheel(Number(modWheel.value));
  });

  // MIDI controller integration (notes, wheels, sustain, tempo CC 21, paged knobs CC 22–28 & arrows CC 104–107)
  const midiPageElements = new Map<string, HTMLElement>([
    ['op_ratios', mixerPanel],
    ['op_levels', mixerPanel],
    ['filter', fltMod.section],
    ['egs', envMod.section],
    ['lfos', lfoMod.section],
    ['amp_eg', outMod.section],
    ['output', outMod.section],
    ['fx_drive_mod', fxMod.section],
    ['fx_dly_rev', fxMod.section],
  ]);

  const midiPageHighlighter = createMidiPageHighlighter<ParamId>({
    pageElements: midiPageElements,
    getControlElement: (id) => {
      const ratioIdx = OP_RATIO_IDS.indexOf(id);
      if (ratioIdx >= 0) return mixerStrips[ratioIdx]?.ratioKnob.element;
      const levelIdx = OP_LEVEL_IDS.indexOf(id);
      if (levelIdx >= 0) return mixerStrips[levelIdx]?.faderArea;
      return globalKnobs.get(id)?.element;
    },
  });

  const midiPager = new MidiSectionPager<ParamId>({
    pages: OPSIX_MIDI_PAGES,
    initialPageId: 'op_ratios',
    onParamCc: (param, norm) => {
      const ratioIdx = OP_RATIO_IDS.indexOf(param);
      if (ratioIdx >= 0) {
        if (operators[ratioIdx]!.fixedMode === 1) {
          const hz = snapValue(normToExp(norm, 1, 4000), 1, 4000, 1);
          updateOperator(ratioIdx, { fixedHz: hz });
        } else {
          const ratio = mapMidiNormToSpec(norm, PARAM_BY_ID[param]);
          updateOperator(ratioIdx, { ratio });
        }
        return;
      }
      const levelIdx = OP_LEVEL_IDS.indexOf(param);
      if (levelIdx >= 0) {
        const level = mapMidiNormToSpec(norm, PARAM_BY_ID[param]);
        updateOperator(levelIdx, { level });
        return;
      }
      const value = mapMidiNormToSpec(norm, PARAM_BY_ID[param]);
      setGlobalParam(param, value);
      globalKnobs.get(param)?.setValue(params[param]);
    },
    onPageChange: (snap) => {
      midiPageHighlighter.applyPage(snap, true);
      statusText.textContent = `MIDI page: ${snap.badgeText}`;
    },
    onActivity: (snap) => {
      midiPageHighlighter.pulse(snap);
    },
  });
  midiPageHighlighter.applyPage(midiPager.getSnapshot(), false);

  const midi = new MidiController({
    onNoteOn: (note, vel) => pressNote(note, 'midi', vel),
    onNoteOff: (note) => releaseNote(note, 'midi'),
    onPitchBend: (bp) => {
      pitchWheel.value = bp.toFixed(2);
      engine.setPitchBend(bp);
    },
    onModWheel: (norm) => {
      modWheel.value = norm.toFixed(2);
      engine.setModWheel(norm);
    },
    onSustain: (down) => {
      midiSustain = down;
      engine.setSustain(down);
      if (!down) {
        for (const note of Array.from(deferredMidiNotes)) {
          deferredMidiNotes.delete(note);
          releaseNote(note, 'midi');
        }
      }
    },
    onTempo: (norm) => {
      const bpm = midiNormToBpm(norm, 40, 300);
      arpBpmInput.value = String(bpm);
      arp.setBpm(bpm);
    },
    onControlChange: (cc, value) => {
      midiPager.handleControlChange(cc, value);
    },
    onStatusChange: (st) => {
      midiBadge.dataset.connected = String(st.connected);
      midiText.textContent = st.label;
      midiPageHighlighter.setMidiConnected(st.connected);
      if (!st.connected) {
        midiSustain = false;
        deferredMidiNotes.clear();
        for (const note of Array.from(activeNotes.keys())) releaseNote(note, 'midi');
      }
    },
  });
  void midi.init();

  // QWERTY note playing (guarded against inputs, selects, textareas, dialogs)
  const isTextTarget = (t: EventTarget | null): boolean =>
    t instanceof HTMLInputElement ||
    t instanceof HTMLSelectElement ||
    t instanceof HTMLTextAreaElement ||
    t instanceof HTMLButtonElement ||
    (t instanceof HTMLElement && Boolean(t.closest('dialog[open]')));

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (manualDialog.open || saveDialog.open) return;
    if (isTextTarget(e.target)) return;
    const idx = QWERTY_MAP.indexOf(e.key.toLowerCase());
    if (idx >= 0) {
      e.preventDefault();
      pressNote(36 + octaveOffset * 12 + idx, `kbd-${idx}`, 0.85);
    }
  };
  const onKeyUp = (e: KeyboardEvent): void => {
    const idx = QWERTY_MAP.indexOf(e.key.toLowerCase());
    if (idx >= 0) {
      releaseNote(36 + octaveOffset * 12 + idx, `kbd-${idx}`);
    }
  };
  const onBlur = (): void => {
    for (const [midi, srcs] of Array.from(activeNotes.entries())) {
      for (const s of Array.from(srcs)) {
        if (s.startsWith('kbd-') || s.startsWith('ptr-') || s.startsWith('btn-')) {
          releaseNote(midi, s);
        }
      }
    }
  };
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  // ---------------------------------------------------------------------------
  // Telemetry & Scope Animation Loop (~25 Hz telemetry + 60 fps scope when open)
  // ---------------------------------------------------------------------------
  const unsubTelemetry = engine.onTelemetry((frame) => {
    if (disposed) return;
    voiceBadge.textContent = `${frame.activeVoices} / 16 VOICES`;
    for (let i = 0; i < OP_COUNT; i++) {
      const lvl = Math.min(1, frame.opLevels[i] ?? 0);
      mixerStrips[i]!.meterFill.style.transform = `scaleY(${lvl.toFixed(3)})`;
    }
  });

  const scopeBufL = new Float32Array(1024);
  const scopeBufR = new Float32Array(1024);
  const fftBuf = new Uint8Array(512);
  const scopeCtx = scopeCanvas.getContext('2d');
  let rafId = 0;

  const drawScope = (): void => {
    if (disposed) return;
    rafId = requestAnimationFrame(drawScope);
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

    const gotScope = engine.getScopeData(scopeBufL, scopeBufR);
    const gotFft = engine.getSpectrumData(fftBuf);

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
  };
  rafId = requestAnimationFrame(drawScope);

  // Initialize UI with Preset 1 (Tine Electric Piano)
  rebuildPresetOptions();
  buildKeyboard();
  applyPreset('factory', PRESETS[0]!.id);
  setOledTab('algo');

  // Verify unused import guard not needed — PARAM_SPECS used via PARAM_BY_ID
  void PARAM_SPECS;

  return {
    dispose() {
      disposed = true;
      cancelAnimationFrame(rafId);
      unsubTelemetry();
      arp.dispose();
      midiPageHighlighter.dispose();
      midi.dispose();
      releaseAllNotes();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      if (manualDialog.open) manualDialog.close();
      if (saveDialog.open) saveDialog.close();
      engine.dispose();
      root.remove();
    },
  };
}
