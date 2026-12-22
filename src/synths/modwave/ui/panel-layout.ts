import { createModwaveBanks } from '../../../dsp/digital/wave-banks.ts';
import { sampleMorphedWave } from '../dsp/engine.ts';
import type { ModwaveTelemetryFrame, MotionLaneId, MotionLanes } from '../shared/messages.ts';
import {
  MORPH_TYPE_NAMES,
  PARAM_SPECS,
  WAVE_BANK_NAMES,
  clampParam,
  type ParamId,
  type ParamSection,
  type ParamSpec,
  type ParamState,
} from '../shared/params.ts';
import {
  createKnobControl,
  createSelectControl,
  createToggleControl,
  el,
  type ControlHandle,
} from './controls.ts';
import { createKaossMotionPanels } from './kaoss-motion.ts';

export type OledMode = 'wave' | 'scope' | 'dual';

export interface ModwavePanelOptions {
  readonly initialParams: ParamState;
  readonly initialLanes: MotionLanes;
  readonly onParamChange: (id: ParamId, value: number) => void;
  readonly onKaossChange: (x: number, y: number, vx: number, vy: number, triggerImpulse: boolean) => void;
  readonly onMotionLaneChange: (lane: MotionLaneId, steps: readonly number[]) => void;
  readonly onEnsureAudio: () => void;
  readonly getScopeData: (leftOut: Float32Array<ArrayBuffer>, rightOut: Float32Array<ArrayBuffer>) => boolean;
  readonly onOledModeChange?: (mode: OledMode) => void;
}

export interface ModwavePanelHandle {
  readonly root: DocumentFragment;
  readonly oledStrip: HTMLElement;
  readonly panelDeck: HTMLElement;
  readonly controls: Map<ParamId, ControlHandle>;
  readonly midiPages: Map<string, HTMLElement>;
  setOledMode(mode: OledMode): void;
  getOledMode(): OledMode;
  setParamUI(id: ParamId, value: number): void;
  setAllParamsUI(state: ParamState): void;
  setMotionLanes(next: MotionLanes): void;
  getMotionLanes(): MotionLanes;
  getKaossPos(): { x: number; y: number };
  resetKaoss(x: number, y: number, clearTrail?: boolean): void;
  updateTelemetry(frame: ModwaveTelemetryFrame): void;
  drawFrame(): void;
  dispose(): void;
}

function buildModule(title: string, subtitle: string, sectionId: string, cls?: string): {
  section: HTMLElement;
  body: HTMLElement;
} {
  const section = el('section', `mw-module ${cls ?? ''}`.trim());
  section.dataset.section = sectionId;
  const head = el('header', 'mw-module__head');
  head.append(el('h3', 'mw-module__title', title));
  if (subtitle) head.append(el('span', 'mw-module__sub', subtitle));
  const body = el('div', 'mw-module__body');
  section.append(head, body);
  return { section, body };
}

function specsFor(section: ParamSection): ParamSpec[] {
  return (PARAM_SPECS as readonly ParamSpec[]).filter((s) => s.section === section);
}

export function buildModwavePanel(options: ModwavePanelOptions): ModwavePanelHandle {
  const banks = createModwaveBanks();
  const params: ParamState = { ...options.initialParams };
  const controls = new Map<ParamId, ControlHandle>();

  let oledMode: OledMode = 'dual';
  let liveVoices = 0;
  let livePeak = 0;

  // Scope buffers
  const scopeL = new Float32Array(1024);
  const scopeR = new Float32Array(1024);

  let kaossMotion!: ReturnType<typeof createKaossMotionPanels>;

  const setParamUI = (id: ParamId, value: number): void => {
    const clamped = clampParam(id, value);
    params[id] = clamped;
    const h = controls.get(id);
    if (h) h.setValue(clamped);
    if (id === 'kaossXDest' || id === 'kaossYDest') kaossMotion.refreshKaossLabels();
    if (id === 'motionSteps') kaossMotion.syncMotionBars();
  };

  const handleControlChange = (id: ParamId, value: number): void => {
    setParamUI(id, value);
    options.onParamChange(id, params[id]);
  };

  const makeControl = (spec: ParamSpec): HTMLElement => {
    let handle: ControlHandle;
    if (spec.kind === 'toggle') {
      handle = createToggleControl(spec, params[spec.id], handleControlChange);
    } else if (spec.kind === 'select' && spec.options) {
      handle = createSelectControl(spec, params[spec.id], handleControlChange);
    } else {
      handle = createKnobControl(spec, params[spec.id], handleControlChange);
    }
    controls.set(spec.id, handle);
    return handle.element;
  };

  // =========================================================================
  // CENTERPIECE OLED DISPLAY STRIP (Wave 3D / Kaoss Pad / Motion Seq 2.0)
  // =========================================================================
  const oledStrip = el('section', 'mw-oled-strip');

  // --- Panel A: OLED 3D Wavetable Ribbon & Stereo Scope ---
  const oledBezel = el('div', 'mw-oled-bezel mw-oled-bezel--wave');
  const oledHead = el('div', 'mw-oled-head');
  const oledTitle = el('span', 'mw-oled-title', 'WAVETABLE MORPH OLED');
  const oledTabs = el('div', 'mw-oled-tabs');
  const oledModeBtns: Record<OledMode, HTMLButtonElement> = {
    wave: el('button', 'mw-oled-tab', 'WAVE'),
    scope: el('button', 'mw-oled-tab', 'SCOPE'),
    dual: el('button', 'mw-oled-tab', 'DUAL'),
  };

  const oledScreens = el('div', 'mw-oled-screens');
  const waveCanvas = document.createElement('canvas');
  waveCanvas.className = 'mw-oled-canvas';
  waveCanvas.width = 440;
  waveCanvas.height = 170;
  waveCanvas.setAttribute('aria-label', '3D wavetable morph waveform display');

  const scopeCanvas = document.createElement('canvas');
  scopeCanvas.className = 'mw-oled-canvas mw-oled-canvas--scope';
  scopeCanvas.width = 440;
  scopeCanvas.height = 96;
  scopeCanvas.setAttribute('aria-label', 'Stereo audio oscilloscope');
  oledScreens.append(waveCanvas, scopeCanvas);

  const setOledMode = (mode: OledMode): void => {
    oledMode = mode;
    (Object.keys(oledModeBtns) as OledMode[]).forEach((k) => {
      oledModeBtns[k].type = 'button';
      oledModeBtns[k].setAttribute('aria-pressed', String(k === mode));
    });
    waveCanvas.hidden = mode === 'scope';
    scopeCanvas.hidden = mode === 'wave';
    options.onOledModeChange?.(mode);
  };
  oledModeBtns.wave.addEventListener('click', () => setOledMode('wave'));
  oledModeBtns.scope.addEventListener('click', () => setOledMode('scope'));
  oledModeBtns.dual.addEventListener('click', () => setOledMode('dual'));
  oledTabs.append(oledModeBtns.wave, oledModeBtns.scope, oledModeBtns.dual);
  oledHead.append(oledTitle, oledTabs);
  setOledMode('dual');

  const oledFoot = el('div', 'mw-oled-foot');
  const oledMeta = el('span', 'mw-oled-meta');
  const oledVoices = el('span', 'mw-oled-stat', 'V: 0/16');
  const meterWrap = el('div', 'mw-meter');
  meterWrap.setAttribute('aria-hidden', 'true');
  const meterFill = el('div', 'mw-meter__fill');
  meterWrap.appendChild(meterFill);
  oledFoot.append(oledMeta, oledVoices, meterWrap);

  oledBezel.append(oledHead, oledScreens, oledFoot);

  // --- Panels B & C: Kaoss Physics 2D Pad + Motion Sequencing 2.0 ---
  kaossMotion = createKaossMotionPanels({
    getParams: () => params,
    initialLanes: options.initialLanes,
    motionSpecs: specsFor('motion'),
    createControl: makeControl,
    onEnsureAudio: options.onEnsureAudio,
    onKaossChange: options.onKaossChange,
    onMotionLaneChange: options.onMotionLaneChange,
  });

  oledStrip.append(oledBezel, kaossMotion.kaossBezel, kaossMotion.motionBezel);

  // =========================================================================
  // HARDWARE SYNTH MODULES (All remaining params — zero orphaned!)
  // =========================================================================
  const panelDeck = el('div', 'mw-panel-deck');

  const row1 = el('div', 'mw-row');
  const modMod = buildModule('MOD KNOBS', 'MACROS 1–4', 'modknobs', 'mw-module--macros');
  for (const s of specsFor('modknobs')) modMod.body.appendChild(makeControl(s));

  const osc1Mod = buildModule('OSC 1', 'DUAL WT + 13 MORPHS', 'osc1', 'mw-module--osc1');
  for (const s of specsFor('osc1')) osc1Mod.body.appendChild(makeControl(s));

  const osc2Mod = buildModule('OSC 2', 'WAVETABLE + PITCH', 'osc2', 'mw-module--osc2');
  for (const s of specsFor('osc2')) osc2Mod.body.appendChild(makeControl(s));

  const mixMod = buildModule('MIX / SUB / UNI', 'LAYER & GLIDE', 'mix', 'mw-module--mix');
  for (const s of specsFor('mix')) mixMod.body.appendChild(makeControl(s));
  row1.append(modMod.section, osc1Mod.section, osc2Mod.section, mixMod.section);

  const row2 = el('div', 'mw-row');
  const fltMod = buildModule('FILTER', '11 MODELS · ZDF/MS-20/POLY6', 'filter', 'mw-module--filter');
  for (const s of specsFor('filter')) fltMod.body.appendChild(makeControl(s));

  const ampMod = buildModule('AMP EG', 'ADSR', 'ampEnv', 'mw-module--env');
  for (const s of specsFor('ampEnv')) ampMod.body.appendChild(makeControl(s));

  const fEnvMod = buildModule('FILTER EG', 'ADSR', 'filterEnv', 'mw-module--env');
  for (const s of specsFor('filterEnv')) fEnvMod.body.appendChild(makeControl(s));

  const pEnvMod = buildModule('PITCH EG', 'TRANSIENT & VEL', 'pitchEnv', 'mw-module--penv');
  for (const s of specsFor('pitchEnv')) pEnvMod.body.appendChild(makeControl(s));
  row2.append(fltMod.section, ampMod.section, fEnvMod.section, pEnvMod.section);

  const row3 = el('div', 'mw-row');
  const lfo1Mod = buildModule('LFO 1', 'CUTOFF / PITCH / AMP', 'lfo1', 'mw-module--lfo');
  for (const s of specsFor('lfo1')) lfo1Mod.body.appendChild(makeControl(s));

  const lfo2Mod = buildModule('LFO 2', 'POS / MORPH / PAN', 'lfo2', 'mw-module--lfo');
  for (const s of specsFor('lfo2')) lfo2Mod.body.appendChild(makeControl(s));

  const kaossMod = buildModule('KAOSS ENGINE', 'PHYSICS & ROUTING', 'kaoss', 'mw-module--kaoss');
  for (const s of specsFor('kaoss')) kaossMod.body.appendChild(makeControl(s));

  const fxMod = buildModule('STEREO FX', 'DRIVE · MOD · DLY · REV', 'fx', 'mw-module--fx');
  for (const s of specsFor('fx')) fxMod.body.appendChild(makeControl(s));
  row3.append(lfo1Mod.section, lfo2Mod.section, kaossMod.section, fxMod.section);

  panelDeck.append(row1, row2, row3);

  const midiPages = new Map<string, HTMLElement>([
    ['motion', kaossMotion.motionBezel],
    ['modknobs', modMod.section],
    ['osc1', osc1Mod.section],
    ['osc2', osc2Mod.section],
    ['mix', mixMod.section],
    ['filter', fltMod.section],
    ['ampEnv', ampMod.section],
    ['filterEnv', fEnvMod.section],
    ['pitchEnv', pEnvMod.section],
    ['lfo1', lfo1Mod.section],
    ['lfo2', lfo2Mod.section],
    ['kaoss', kaossMod.section],
    ['fx_mod_dly', fxMod.section],
    ['fx_rev_out', fxMod.section],
  ]);

  // =========================================================================
  // OLED RENDERING
  // =========================================================================
  const waveCtx = waveCanvas.getContext('2d');
  const scopeCtx = scopeCanvas.getContext('2d');

  const drawWaveOled = (): void => {
    if (!waveCtx || waveCanvas.hidden) return;
    const w = waveCanvas.width;
    const h = waveCanvas.height;
    waveCtx.fillStyle = '#050709';
    waveCtx.fillRect(0, 0, w, h);

    // Subtle OLED grid
    waveCtx.strokeStyle = 'rgba(239, 68, 68, 0.14)';
    waveCtx.lineWidth = 1;
    for (let x = 0; x <= w; x += 44) {
      waveCtx.beginPath();
      waveCtx.moveTo(x + 0.5, 0);
      waveCtx.lineTo(x + 0.5, h);
      waveCtx.stroke();
    }
    for (let y = 20; y < h; y += 32) {
      waveCtx.beginPath();
      waveCtx.moveTo(0, y + 0.5);
      waveCtx.lineTo(w, y + 0.5);
      waveCtx.stroke();
    }

    const bankA = banks[Math.max(0, Math.min(banks.length - 1, Math.round(params.osc1Bank)))]!;
    const bankB = banks[Math.max(0, Math.min(banks.length - 1, Math.round(params.osc1BankB)))]!;
    const blend = params.blend;
    const mt = Math.round(params.morphType);
    const ma = Math.max(0, Math.min(1, params.morphAmount + (params.modKnob2 - 0.5) * 1.1));
    const activePos = Math.max(0, Math.min(1, params.position + (params.modKnob1 - 0.5) * 0.55));
    const slices = 11;
    const activeIdx = Math.round(activePos * (slices - 1));
    const samples = 96;

    // Back-to-front 3D stacked wavetable morph ribbon
    for (let s = slices - 1; s >= 0; s--) {
      const fPos = s / (slices - 1);
      const isActive = s === activeIdx;
      const depth = s / (slices - 1);
      const xStart = 20 + depth * 56;
      const spanW = w - 96;
      const baseY = h * 0.78 - depth * h * 0.5;
      const amp = 20 + (1 - depth) * 12;

      waveCtx.beginPath();
      for (let i = 0; i <= samples; i++) {
        const p = i / samples;
        const a = sampleMorphedWave(bankA, fPos, p, mt, ma, 0);
        const b = blend > 0.01 ? sampleMorphedWave(bankB, fPos, p, mt, ma, 0) : 0;
        const v = a * (1 - blend) + b * blend;
        const px = xStart + p * spanW;
        const py = baseY - v * amp;
        if (i === 0) waveCtx.moveTo(px, py);
        else waveCtx.lineTo(px, py);
      }

      if (isActive) {
        waveCtx.strokeStyle = 'rgba(255, 95, 82, 0.35)';
        waveCtx.lineWidth = 6;
        waveCtx.stroke();
        waveCtx.strokeStyle = '#ff6b63';
        waveCtx.lineWidth = 2.4;
        waveCtx.stroke();
        waveCtx.strokeStyle = '#ffffff';
        waveCtx.lineWidth = 0.9;
        waveCtx.stroke();
      } else {
        const alpha = 0.22 + (1 - Math.abs(s - activeIdx) / slices) * 0.45;
        waveCtx.strokeStyle = `rgba(239, 68, 68, ${alpha.toFixed(2)})`;
        waveCtx.lineWidth = 1.25;
        waveCtx.stroke();
      }
    }

    const bName = WAVE_BANK_NAMES[Math.round(params.osc1Bank)] ?? 'Analog';
    const mName = MORPH_TYPE_NAMES[mt] ?? 'None';
    oledMeta.textContent = `${bName} · ${mName} ${Math.round(ma * 100)}%`;
  };

  const drawScopeOled = (): void => {
    if (!scopeCtx || scopeCanvas.hidden) return;
    const w = scopeCanvas.width;
    const h = scopeCanvas.height;
    scopeCtx.fillStyle = '#050709';
    scopeCtx.fillRect(0, 0, w, h);

    // Center line
    scopeCtx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    scopeCtx.lineWidth = 1;
    scopeCtx.beginPath();
    scopeCtx.moveTo(0, h / 2);
    scopeCtx.lineTo(w, h / 2);
    scopeCtx.stroke();

    options.getScopeData(scopeL, scopeR);

    // Rising-edge trigger for steady wave lock
    let trig = 0;
    for (let i = 1; i < scopeL.length - 512; i++) {
      if (scopeL[i - 1]! <= 0 && scopeL[i]! > 0) {
        trig = i;
        break;
      }
    }

    // Right channel amber trace
    scopeCtx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
    scopeCtx.lineWidth = 1.25;
    scopeCtx.beginPath();
    for (let i = 0; i < 440; i++) {
      const y = h * 0.5 - (scopeR[trig + i] ?? 0) * h * 0.42;
      if (i === 0) scopeCtx.moveTo(i, y);
      else scopeCtx.lineTo(i, y);
    }
    scopeCtx.stroke();

    // Left channel fiery red trace
    scopeCtx.strokeStyle = '#ff5f52';
    scopeCtx.lineWidth = 1.8;
    scopeCtx.beginPath();
    for (let i = 0; i < 440; i++) {
      const y = h * 0.5 - (scopeL[trig + i] ?? 0) * h * 0.42;
      if (i === 0) scopeCtx.moveTo(i, y);
      else scopeCtx.lineTo(i, y);
    }
    scopeCtx.stroke();
  };

  const root = document.createDocumentFragment();
  root.append(oledStrip, panelDeck);

  return {
    root,
    oledStrip,
    panelDeck,
    controls,
    midiPages,
    setOledMode,
    getOledMode: () => oledMode,
    setParamUI,
    setAllParamsUI(state: ParamState): void {
      for (const s of PARAM_SPECS) {
        const v = clampParam(s.id, state[s.id]);
        params[s.id] = v;
        controls.get(s.id)?.setValue(v);
      }
      kaossMotion.refreshKaossLabels();
      kaossMotion.syncMotionBars();
    },
    setMotionLanes(next: MotionLanes): void {
      kaossMotion.setMotionLanes(next);
    },
    getMotionLanes(): MotionLanes {
      return kaossMotion.getMotionLanes();
    },
    getKaossPos(): { x: number; y: number } {
      return kaossMotion.getKaossPos();
    },
    resetKaoss(x: number, y: number, clearTrail = true): void {
      kaossMotion.resetKaoss(x, y, clearTrail);
    },
    updateTelemetry(frame: ModwaveTelemetryFrame): void {
      liveVoices = frame.activeVoices;
      livePeak = frame.peak;
      kaossMotion.updateTelemetry(frame);
    },
    drawFrame(): void {
      drawWaveOled();
      drawScopeOled();
      kaossMotion.drawKaoss();
      oledVoices.textContent = `V: ${liveVoices}/16`;
      meterFill.style.inlineSize = `${Math.min(100, Math.round(livePeak * 105))}%`;
    },
    dispose(): void {
      kaossMotion.dispose();
    },
  };
}
