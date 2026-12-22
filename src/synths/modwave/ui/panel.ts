import '../styles/modwave.css';

import { Arpeggiator } from '../../../audio/arpeggiator.ts';
import { MidiController, midiNormToBpm } from '../../../audio/midi.ts';
import { MidiSectionPager, mapMidiNormToSpec } from '../../../audio/midi-pager.ts';
import { createMidiPageHighlighter } from '../../../apps/shared/midi-page-ui.ts';
import type { ArpMode } from '../../../shared/messages.ts';
import { createModwaveBanks } from '../../../dsp/digital/wave-banks.ts';
import { AudioEngine } from '../audio/audio-engine.ts';
import { sampleMorphedWave } from '../dsp/engine.ts';
import { PRESETS, type Preset } from '../presets/factory-presets.ts';
import { exportPatchJson, importPatchJson, loadUserPatches, saveUserPatches } from '../presets/storage.ts';
import { MODWAVE_MIDI_PAGES } from '../shared/midi-pages.ts';
import {
  KAOSS_X_DEST_NAMES,
  KAOSS_Y_DEST_NAMES,
  MORPH_TYPE_NAMES,
  PARAM_BY_ID,
  PARAM_SPECS,
  WAVE_BANK_NAMES,
  clampParam,
  createDefaultParams,
  type ParamId,
  type ParamSection,
  type ParamSpec,
  type ParamState,
} from '../shared/params.ts';
import { formatMidiNoteName, formatParamValue } from '../shared/scales.ts';
import {
  createDefaultMotionLanes,
  MOTION_STEP_COUNT,
  type MotionLaneId,
  type MotionLanes,
} from '../shared/messages.ts';

interface ControlHandle {
  readonly element: HTMLElement;
  setValue(value: number): void;
  refresh(): void;
}

const WHITE_KEY_SEMIS = new Set([0, 2, 4, 5, 7, 9, 11]);

// QWERTY mapping relative to current octave base (default C3 = 48 for Q row, C2 = 36 for Z row)
const QWERTY_OFFSETS: Readonly<Record<string, number>> = {
  z: 0, s: 1, x: 2, d: 3, c: 4, v: 5, g: 6, b: 7, h: 8, n: 9, j: 10, m: 11,
  ',': 12,
  q: 12, '2': 13, w: 14, '3': 15, e: 16, r: 17, '5': 18, t: 19, '6': 20, y: 21, '7': 22, u: 23,
  i: 24, '9': 25, o: 26, '0': 27, p: 28,
};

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

function clampStep(spec: ParamSpec, raw: number): number {
  const c = Math.max(spec.min, Math.min(spec.max, Number.isFinite(raw) ? raw : spec.default));
  if (spec.step <= 0) return c;
  const snapped = Math.round((c - spec.min) / spec.step) * spec.step + spec.min;
  return Math.max(spec.min, Math.min(spec.max, Number(snapped.toFixed(6))));
}

function createKnobControl(
  spec: ParamSpec,
  initial: number,
  onChange: (id: ParamId, value: number) => void,
): ControlHandle {
  const root = el('div', 'mw-knob');
  root.dataset.param = spec.id;
  const isBipolar = spec.kind === 'bipolar' || (spec.min < 0 && spec.max > 0);
  root.dataset.bipolar = String(isBipolar);

  const inputId = `mw-ctrl-${spec.id}`;
  const label = el('label', 'mw-ctrl-label', spec.label);
  label.htmlFor = inputId;

  const dial = el('div', 'mw-knob__dial');
  const ring = el('div', 'mw-knob__ring');
  ring.setAttribute('aria-hidden', 'true');
  const arc = el('div', 'mw-knob__arc');
  arc.setAttribute('aria-hidden', 'true');
  const cap = el('div', 'mw-knob__cap');
  cap.setAttribute('aria-hidden', 'true');
  cap.append(el('span', 'mw-knob__flutes'), el('span', 'mw-knob__pointer'));

  const input = document.createElement('input');
  input.type = 'range';
  input.id = inputId;
  input.className = 'mw-knob__input';
  input.min = String(spec.min);
  input.max = String(spec.max);
  input.step = String(spec.step);

  const readout = el('output', 'mw-ctrl-readout');
  readout.htmlFor = inputId;

  let current = clampStep(spec, initial);

  const render = (): void => {
    const span = spec.max - spec.min || 1;
    const norm = Math.max(0, Math.min(1, (current - spec.min) / span));
    const angle = -135 + norm * 270;
    dial.style.setProperty('--knob-norm', norm.toFixed(4));
    dial.style.setProperty('--knob-sweep', `${(norm * 270).toFixed(2)}deg`);
    dial.style.setProperty('--knob-angle', `${angle.toFixed(2)}deg`);
    input.value = String(current);
    const txt = formatParamValue(spec.id, current);
    readout.textContent = txt;
    input.setAttribute('aria-valuetext', txt);
  };

  const commit = (val: number, emit: boolean): void => {
    const next = clampStep(spec, val);
    if (next === current && emit) return;
    current = next;
    render();
    if (emit) onChange(spec.id, next);
  };

  input.addEventListener('input', () => {
    const parsed = Number.parseFloat(input.value);
    if (Number.isFinite(parsed)) {
      current = clampStep(spec, parsed);
      render();
      onChange(spec.id, current);
    }
  });

  let dragId: number | null = null;
  let startY = 0;
  let startVal = 0;
  let lastTap = 0;

  input.addEventListener('pointerdown', (ev: PointerEvent) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    input.focus({ preventScroll: true });
    const now = ev.timeStamp;
    if (now - lastTap < 300) {
      lastTap = 0;
      commit(spec.default, true);
      return;
    }
    lastTap = now;
    dragId = ev.pointerId;
    startY = ev.clientY;
    startVal = current;
    input.setPointerCapture(ev.pointerId);
  });

  input.addEventListener('pointermove', (ev: PointerEvent) => {
    if (dragId !== ev.pointerId) return;
    const dy = startY - ev.clientY;
    if (Math.abs(dy) > 2) lastTap = 0;
    const sens = ev.shiftKey ? 560 : 145;
    commit(startVal + (dy / sens) * (spec.max - spec.min), true);
  });

  const endDrag = (ev: PointerEvent): void => {
    if (dragId !== ev.pointerId) return;
    dragId = null;
    if (input.hasPointerCapture(ev.pointerId)) input.releasePointerCapture(ev.pointerId);
  };
  input.addEventListener('pointerup', endDrag);
  input.addEventListener('pointercancel', endDrag);
  input.addEventListener('dblclick', () => commit(spec.default, true));

  render();
  dial.append(ring, arc, cap, input);
  root.append(label, dial, readout);

  return {
    element: root,
    setValue: (v) => {
      current = clampStep(spec, v);
      render();
    },
    refresh: render,
  };
}

function createSelectControl(
  spec: ParamSpec,
  initial: number,
  onChange: (id: ParamId, value: number) => void,
): ControlHandle {
  const options = spec.options ?? [];
  // Short option lists render as crisp segmented hardware button strips; longer ones as OLED selects
  if (options.length <= 4) {
    const root = el('div', 'mw-seg');
    root.dataset.param = spec.id;
    const lblId = `mw-lbl-${spec.id}`;
    const lbl = el('span', 'mw-ctrl-label', spec.label);
    lbl.id = lblId;
    const grp = el('div', 'mw-seg__group');
    grp.setAttribute('role', 'group');
    grp.setAttribute('aria-labelledby', lblId);

    const btns: Array<{ value: number; btn: HTMLButtonElement }> = [];
    let current = Math.round(clampStep(spec, initial));
    const sync = (): void => {
      for (const b of btns) b.btn.setAttribute('aria-pressed', String(b.value === current));
    };

    options.forEach((opt, i) => {
      const val = Math.round(spec.min + i * spec.step);
      const btn = el('button', 'mw-seg__btn', opt.replace(' Voices', '').replace(' Voice', ''));
      btn.type = 'button';
      btn.addEventListener('click', () => {
        current = val;
        sync();
        onChange(spec.id, val);
      });
      btns.push({ value: val, btn });
      grp.appendChild(btn);
    });
    sync();
    root.append(lbl, grp);
    return {
      element: root,
      setValue: (v) => {
        current = Math.round(clampStep(spec, v));
        sync();
      },
      refresh: sync,
    };
  }

  const root = el('div', 'mw-dropdown');
  root.dataset.param = spec.id;
  const inputId = `mw-ctrl-${spec.id}`;
  const lbl = el('label', 'mw-ctrl-label', spec.label);
  lbl.htmlFor = inputId;
  const select = document.createElement('select');
  select.id = inputId;
  select.className = 'mw-dropdown__select';
  options.forEach((opt, i) => {
    const val = Math.round(spec.min + i * spec.step);
    const o = document.createElement('option');
    o.value = String(val);
    o.textContent = opt;
    select.appendChild(o);
  });
  let current = Math.round(clampStep(spec, initial));
  select.value = String(current);
  select.addEventListener('change', () => {
    const v = Number.parseInt(select.value, 10);
    if (Number.isFinite(v)) {
      current = Math.round(clampStep(spec, v));
      onChange(spec.id, current);
    }
  });
  root.append(lbl, select);
  return {
    element: root,
    setValue: (v) => {
      current = Math.round(clampStep(spec, v));
      select.value = String(current);
    },
    refresh: () => {
      select.value = String(current);
    },
  };
}

function createToggleControl(
  spec: ParamSpec,
  initial: number,
  onChange: (id: ParamId, value: number) => void,
): ControlHandle {
  const root = el('div', 'mw-toggle');
  root.dataset.param = spec.id;
  const lbl = el('span', 'mw-ctrl-label', spec.label);
  const btn = el('button', 'mw-toggle__btn');
  btn.type = 'button';
  const led = el('span', 'mw-toggle__led');
  led.setAttribute('aria-hidden', 'true');
  const txt = el('span', 'mw-toggle__txt');
  btn.append(led, txt);

  let current = initial >= 0.5 ? 1 : 0;
  const sync = (): void => {
    btn.setAttribute('aria-pressed', String(current === 1));
    txt.textContent = current === 1 ? 'ON' : 'OFF';
  };
  btn.addEventListener('click', () => {
    current = current === 1 ? 0 : 1;
    sync();
    onChange(spec.id, current);
  });
  sync();
  root.append(lbl, btn);
  return {
    element: root,
    setValue: (v) => {
      current = v >= 0.5 ? 1 : 0;
      sync();
    },
    refresh: sync,
  };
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

export function mountPanel(container: HTMLElement): { dispose(): void } {
  const audio = new AudioEngine();
  const banks = createModwaveBanks();
  const params: ParamState = createDefaultParams();
  let lanes: MotionLanes = createDefaultMotionLanes();
  let userPatches: Preset[] = loadUserPatches();
  let activePresetId = PRESETS[0]!.id;
  let activeLane: MotionLaneId = 'shape';
  let oledMode: 'wave' | 'scope' | 'dual' = 'dual';
  let octaveOffset = 0; // -1..+2 shifting base C2=36
  let holdOn = false;
  let disposed = false;

  const controls = new Map<ParamId, ControlHandle>();
  const keyButtons = new Map<number, HTMLButtonElement>();
  const activeQwerty = new Map<string, number>();
  const activePointerNotes = new Map<number, number>();
  const heldUiNotes = new Set<number>();

  // Kaoss display state synced from telemetry + optimistic pointer drag
  let kX = 0.52;
  let kY = 0.48;
  let kFlash = 0;
  let kDragging = false;
  const kTrail: Array<{ x: number; y: number }> = [];
  let kDragHist: Array<{ x: number; y: number; t: number }> = [];
  let liveMotionStep = 0;
  let liveVoices = 0;
  let livePeak = 0;

  // Scope buffers
  const scopeL = new Float32Array(1024);
  const scopeR = new Float32Array(1024);

  // Root container
  const root = el('div', 'modwave-root');
  root.dataset.synth = 'modwave';

  // ---- Arpeggiator & MIDI ----
  const syncKeyVisuals = (midi: number, down: boolean): void => {
    const btn = keyButtons.get(midi);
    if (btn) btn.setAttribute('aria-pressed', String(down));
  };

  const triggerVoiceOn = (midi: number, vel: number): void => {
    void audio.start().then(() => updateAudioBtn());
    audio.noteOn(midi, vel);
    syncKeyVisuals(midi, true);
  };

  const triggerVoiceOff = (midi: number): void => {
    audio.noteOff(midi);
    syncKeyVisuals(midi, false);
  };

  const arp = new Arpeggiator({
    onNoteOn: (midi, vel) => triggerVoiceOn(midi, vel),
    onNoteOff: (midi) => triggerVoiceOff(midi),
  });

  const handleUserNoteOn = (midi: number, vel = 0.85): void => {
    if (disposed) return;
    heldUiNotes.add(midi);
    arp.noteOn(midi, vel);
  };

  const handleUserNoteOff = (midi: number): void => {
    if (disposed) return;
    heldUiNotes.delete(midi);
    arp.noteOff(midi);
  };

  // ---- Param & Preset Helpers ----
  const setParam = (id: ParamId, value: number, sendToEngine = true): void => {
    const clamped = clampParam(id, value);
    params[id] = clamped;
    const h = controls.get(id);
    if (h) h.setValue(clamped);
    if (sendToEngine) audio.setParam(id, clamped);
    if (id === 'kaossXDest' || id === 'kaossYDest') refreshKaossLabels();
    if (id === 'motionSteps') syncMotionBars();
  };

  const makeControl = (spec: ParamSpec): HTMLElement => {
    let handle: ControlHandle;
    if (spec.kind === 'toggle') {
      handle = createToggleControl(spec, params[spec.id], (id, v) => setParam(id, v));
    } else if (spec.kind === 'select' && spec.options) {
      handle = createSelectControl(spec, params[spec.id], (id, v) => setParam(id, v));
    } else {
      handle = createKnobControl(spec, params[spec.id], (id, v) => setParam(id, v));
    }
    controls.set(spec.id, handle);
    return handle.element;
  };

  const isFactoryId = (id: string): boolean => PRESETS.some((p) => p.id === id);
  const allPresets = (): Preset[] => [...PRESETS, ...userPatches];
  const findPreset = (id: string): Preset | undefined => allPresets().find((p) => p.id === id);

  const rebuildPresetSelect = (): void => {
    presetSelect.replaceChildren();
    const factoryGrp = document.createElement('optgroup');
    factoryGrp.label = 'Factory (Original)';
    PRESETS.forEach((p, i) => {
      const o = document.createElement('option');
      o.value = p.id;
      o.textContent = `${String(i + 1).padStart(2, '0')} · ${p.name}`;
      factoryGrp.appendChild(o);
    });
    presetSelect.appendChild(factoryGrp);

    if (userPatches.length > 0) {
      const userGrp = document.createElement('optgroup');
      userGrp.label = 'User Patches';
      userPatches.forEach((p, i) => {
        const o = document.createElement('option');
        o.value = p.id;
        o.textContent = `U${String(i + 1).padStart(2, '0')} · ${p.name}`;
        userGrp.appendChild(o);
      });
      presetSelect.appendChild(userGrp);
    }
    presetSelect.value = activePresetId;
    delBtn.hidden = isFactoryId(activePresetId);
  };

  const applyPreset = (preset: Preset): void => {
    activePresetId = preset.id;
    const def = createDefaultParams();
    for (const s of PARAM_SPECS) {
      const v = clampParam(s.id as ParamId, preset.params[s.id as ParamId] ?? def[s.id as ParamId]);
      params[s.id as ParamId] = v;
      controls.get(s.id as ParamId)?.setValue(v);
    }
    audio.setParams({ ...params });

    const defL = createDefaultMotionLanes();
    lanes = preset.motionLanes
      ? {
          pitch: [...preset.motionLanes.pitch],
          shape: [...preset.motionLanes.shape],
          mod: [...preset.motionLanes.mod],
        }
      : defL;
    audio.setMotionLanes(lanes);
    syncMotionBars();

    if (preset.kaossInit) {
      kX = preset.kaossInit.x;
      kY = preset.kaossInit.y;
      kTrail.length = 0;
      audio.setKaoss(preset.kaossInit.x, preset.kaossInit.y, preset.kaossInit.vx, preset.kaossInit.vy, false);
    }

    presetSelect.value = preset.id;
    presetDesc.textContent = `${preset.category} — ${preset.description}`;
    delBtn.hidden = isFactoryId(preset.id);
    refreshKaossLabels();
  };

  const stepPreset = (delta: number): void => {
    const list = allPresets();
    const idx = list.findIndex((p) => p.id === activePresetId);
    const nextIdx = (idx + delta + list.length) % list.length;
    const next = list[nextIdx];
    if (next) applyPreset(next);
  };

  // =========================================================================
  // 1. TOP HARDWARE TOOLBAR
  // =========================================================================
  const topbar = el('header', 'mw-topbar');

  const brand = el('div', 'mw-brand');
  const brandRow = el('div', 'mw-brand__row');
  brandRow.append(el('span', 'mw-brand__korg', 'KORG'), el('h1', 'mw-brand__title', 'modwave'));
  brand.append(brandRow, el('span', 'mw-brand__sub', 'WAVETABLE SYNTHESIZER'));

  const audioBtn = el('button', 'mw-btn mw-btn--power');
  audioBtn.type = 'button';
  audioBtn.setAttribute('aria-pressed', 'false');
  const audioLed = el('span', 'mw-led');
  audioLed.setAttribute('aria-hidden', 'true');
  const audioBtnTxt = el('span', '', 'START AUDIO');
  audioBtn.append(audioLed, audioBtnTxt);

  const updateAudioBtn = (): void => {
    const on = audio.isRunning();
    audioBtn.setAttribute('aria-pressed', String(on));
    audioLed.dataset.on = String(on);
    audioBtnTxt.textContent = on ? 'AUDIO ON' : 'START AUDIO';
  };

  audioBtn.addEventListener('click', () => {
    if (audio.isRunning()) {
      void audio.suspend().then(() => updateAudioBtn());
    } else {
      void audio.start().then(() => updateAudioBtn());
    }
  });

  const presetGrp = el('div', 'mw-topbar__group mw-preset-bar');
  const prevBtn = el('button', 'mw-btn mw-btn--icon', '‹');
  prevBtn.type = 'button';
  prevBtn.setAttribute('aria-label', 'Previous preset');
  prevBtn.addEventListener('click', () => stepPreset(-1));

  const presetSelect = document.createElement('select');
  presetSelect.className = 'mw-preset-select';
  presetSelect.setAttribute('aria-label', 'Select preset');
  presetSelect.addEventListener('change', () => {
    const p = findPreset(presetSelect.value);
    if (p) applyPreset(p);
  });

  const nextBtn = el('button', 'mw-btn mw-btn--icon', '›');
  nextBtn.type = 'button';
  nextBtn.setAttribute('aria-label', 'Next preset');
  nextBtn.addEventListener('click', () => stepPreset(1));

  const saveBtn = el('button', 'mw-btn', 'SAVE');
  saveBtn.type = 'button';
  saveBtn.addEventListener('click', () => {
    const cur = findPreset(activePresetId);
    const nameInput = window.prompt('Save patch as:', cur ? `${cur.name} Copy` : 'My Modwave Patch');
    if (!nameInput || !nameInput.trim()) return;
    const patch: Preset = {
      id: `user-${Date.now().toString(36)}`,
      name: nameInput.trim().slice(0, 48),
      category: 'User',
      description: 'Custom user wavetable patch.',
      params: { ...params },
      motionLanes: { pitch: [...lanes.pitch], shape: [...lanes.shape], mod: [...lanes.mod] },
      kaossInit: { x: kX, y: kY, vx: 0, vy: 0 },
    };
    userPatches = [...userPatches, patch];
    saveUserPatches(userPatches);
    activePresetId = patch.id;
    rebuildPresetSelect();
    presetDesc.textContent = `User — Saved "${patch.name}"`;
  });

  const delBtn = el('button', 'mw-btn mw-btn--danger', 'DEL');
  delBtn.type = 'button';
  delBtn.hidden = true;
  delBtn.addEventListener('click', () => {
    if (isFactoryId(activePresetId)) return;
    userPatches = userPatches.filter((p) => p.id !== activePresetId);
    saveUserPatches(userPatches);
    const fallback = PRESETS[0]!;
    rebuildPresetSelect();
    applyPreset(fallback);
  });

  const exportBtn = el('button', 'mw-btn', 'EXPORT');
  exportBtn.type = 'button';
  exportBtn.addEventListener('click', () => {
    const cur = findPreset(activePresetId);
    const patch: Preset = {
      id: cur?.id ?? 'exported',
      name: cur?.name ?? 'Modwave Export',
      category: cur?.category ?? 'User',
      description: cur?.description ?? 'Exported modwave patch.',
      params: { ...params },
      motionLanes: { pitch: [...lanes.pitch], shape: [...lanes.shape], mod: [...lanes.mod] },
      kaossInit: { x: kX, y: kY, vx: 0, vy: 0 },
    };
    const blob = new Blob([exportPatchJson(patch)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${patch.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.modwave.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  const importFile = document.createElement('input');
  importFile.type = 'file';
  importFile.accept = '.json,application/json';
  importFile.hidden = true;
  importFile.addEventListener('change', () => {
    const file = importFile.files?.[0];
    importFile.value = '';
    if (!file) return;
    void file.text().then((text) => {
      const patch = importPatchJson(text);
      if (!patch) {
        presetDesc.textContent = 'Import failed: invalid modwave JSON patch file.';
        return;
      }
      const unique: Preset = { ...patch, id: `user-${Date.now().toString(36)}` };
      userPatches = [...userPatches, unique];
      saveUserPatches(userPatches);
      activePresetId = unique.id;
      rebuildPresetSelect();
      applyPreset(unique);
    });
  });

  const importBtn = el('button', 'mw-btn', 'IMPORT');
  importBtn.type = 'button';
  importBtn.addEventListener('click', () => importFile.click());

  presetGrp.append(prevBtn, presetSelect, nextBtn, saveBtn, delBtn, exportBtn, importBtn, importFile);

  const rightGrp = el('div', 'mw-topbar__group');
  const scopeToggleBtn = el('button', 'mw-btn', 'SCOPE');
  scopeToggleBtn.type = 'button';
  scopeToggleBtn.setAttribute('aria-pressed', 'true');

  const manualBtn = el('button', 'mw-btn mw-btn--accent-ghost', 'MANUAL');
  manualBtn.type = 'button';

  rightGrp.append(scopeToggleBtn, manualBtn);
  topbar.append(brand, audioBtn, presetGrp, rightGrp);

  const presetDesc = el('div', 'mw-preset-desc', `${PRESETS[0]!.category} — ${PRESETS[0]!.description}`);

  // =========================================================================
  // 2. CENTERPIECE OLED DISPLAY STRIP (Wave 3D / Kaoss Pad / Motion Seq 2.0)
  // =========================================================================
  const oledStrip = el('section', 'mw-oled-strip');

  // --- Panel A: OLED 3D Wavetable Ribbon & Stereo Scope ---
  const oledBezel = el('div', 'mw-oled-bezel mw-oled-bezel--wave');
  const oledHead = el('div', 'mw-oled-head');
  const oledTitle = el('span', 'mw-oled-title', 'WAVETABLE MORPH OLED');
  const oledTabs = el('div', 'mw-oled-tabs');
  const oledModeBtns: Record<'wave' | 'scope' | 'dual', HTMLButtonElement> = {
    wave: el('button', 'mw-oled-tab', 'WAVE'),
    scope: el('button', 'mw-oled-tab', 'SCOPE'),
    dual: el('button', 'mw-oled-tab', 'DUAL'),
  };
  const setOledMode = (mode: 'wave' | 'scope' | 'dual'): void => {
    oledMode = mode;
    (Object.keys(oledModeBtns) as Array<'wave' | 'scope' | 'dual'>).forEach((k) => {
      oledModeBtns[k].type = 'button';
      oledModeBtns[k].setAttribute('aria-pressed', String(k === mode));
    });
    waveCanvas.hidden = mode === 'scope';
    scopeCanvas.hidden = mode === 'wave';
    scopeToggleBtn.setAttribute('aria-pressed', String(mode !== 'wave'));
  };
  oledModeBtns.wave.addEventListener('click', () => setOledMode('wave'));
  oledModeBtns.scope.addEventListener('click', () => setOledMode('scope'));
  oledModeBtns.dual.addEventListener('click', () => setOledMode('dual'));
  oledTabs.append(oledModeBtns.wave, oledModeBtns.scope, oledModeBtns.dual);
  oledHead.append(oledTitle, oledTabs);

  scopeToggleBtn.addEventListener('click', () => {
    if (oledMode === 'wave') setOledMode('dual');
    else setOledMode('wave');
  });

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

  // --- Panel B: Interactive Kaoss Physics 2D Pad ---
  const kaossBezel = el('div', 'mw-oled-bezel mw-oled-bezel--kaoss');
  const kaossHead = el('div', 'mw-oled-head');
  kaossHead.append(el('span', 'mw-oled-title', 'KAOSS PHYSICS'));
  const kaossBtns = el('div', 'mw-oled-tabs');
  const launchBtn = el('button', 'mw-oled-tab', 'LAUNCH');
  launchBtn.type = 'button';
  launchBtn.addEventListener('click', () => {
    const angle = Math.random() * Math.PI * 2;
    const speed = 1.6 + Math.random() * 1.4;
    audio.setKaoss(kX, kY, Math.cos(angle) * speed, Math.sin(angle) * speed, true);
    void audio.start().then(() => updateAudioBtn());
  });
  const centerBtn = el('button', 'mw-oled-tab', 'CENTER');
  centerBtn.type = 'button';
  centerBtn.addEventListener('click', () => {
    kX = 0.5;
    kY = 0.5;
    kTrail.length = 0;
    audio.setKaoss(0.5, 0.5, 0, 0, false);
  });
  kaossBtns.append(launchBtn, centerBtn);
  kaossHead.appendChild(kaossBtns);

  const kaossCanvas = document.createElement('canvas');
  kaossCanvas.className = 'mw-kaoss-canvas';
  kaossCanvas.width = 240;
  kaossCanvas.height = 240;
  kaossCanvas.setAttribute('aria-label', 'Kaoss Physics 2D modulation pad — drag and flick to throw ball');
  kaossCanvas.tabIndex = 0;

  const kaossFoot = el('div', 'mw-oled-foot');
  const kaossXLabel = el('span', 'mw-oled-meta');
  const kaossYLabel = el('span', 'mw-oled-meta');
  kaossFoot.append(kaossXLabel, kaossYLabel);
  const refreshKaossLabels = (): void => {
    const xd = KAOSS_X_DEST_NAMES[Math.round(params.kaossXDest)] ?? 'Cutoff';
    const yd = KAOSS_Y_DEST_NAMES[Math.round(params.kaossYDest)] ?? 'Res';
    kaossXLabel.textContent = `X: ${xd.toUpperCase()}`;
    kaossYLabel.textContent = `Y: ${yd.toUpperCase()}`;
  };
  refreshKaossLabels();

  const updateKaossPointer = (ev: PointerEvent): { x: number; y: number } => {
    const rect = kaossCanvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (ev.clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0, Math.min(1, 1 - (ev.clientY - rect.top) / Math.max(1, rect.height)));
    return { x, y };
  };

  kaossCanvas.addEventListener('pointerdown', (ev: PointerEvent) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    void audio.start().then(() => updateAudioBtn());
    kDragging = true;
    const p = updateKaossPointer(ev);
    kX = p.x;
    kY = p.y;
    kDragHist = [{ x: p.x, y: p.y, t: ev.timeStamp }];
    audio.setKaoss(kX, kY, 0, 0, false);
    kaossCanvas.setPointerCapture(ev.pointerId);
  });

  kaossCanvas.addEventListener('pointermove', (ev: PointerEvent) => {
    if (!kDragging) return;
    const p = updateKaossPointer(ev);
    kX = p.x;
    kY = p.y;
    kDragHist.push({ x: p.x, y: p.y, t: ev.timeStamp });
    if (kDragHist.length > 6) kDragHist.shift();
    audio.setKaoss(kX, kY, 0, 0, false);
  });

  const endKaossDrag = (ev: PointerEvent): void => {
    if (!kDragging) return;
    kDragging = false;
    if (kaossCanvas.hasPointerCapture(ev.pointerId)) kaossCanvas.releasePointerCapture(ev.pointerId);
    if (kDragHist.length >= 2) {
      const a = kDragHist[0]!;
      const b = kDragHist[kDragHist.length - 1]!;
      const dt = Math.max(0.016, (b.t - a.t) / 1000);
      const vx = Math.max(-4, Math.min(4, ((b.x - a.x) / dt) * 0.65));
      const vy = Math.max(-4, Math.min(4, ((b.y - a.y) / dt) * 0.65));
      audio.setKaoss(kX, kY, vx, vy, Math.hypot(vx, vy) > 0.35);
    }
    kDragHist = [];
  };
  kaossCanvas.addEventListener('pointerup', endKaossDrag);
  kaossCanvas.addEventListener('pointercancel', endKaossDrag);

  kaossBezel.append(kaossHead, kaossCanvas, kaossFoot);

  // --- Panel C: Motion Sequencing 2.0 ---
  const motionBezel = el('div', 'mw-oled-bezel mw-oled-bezel--motion');
  const motionHead = el('div', 'mw-oled-head');
  motionHead.append(el('span', 'mw-oled-title', 'MOTION SEQ 2.0'));

  const laneTabs = el('div', 'mw-oled-tabs');
  const laneBtns: Record<MotionLaneId, HTMLButtonElement> = {
    pitch: el('button', 'mw-oled-tab', 'PITCH'),
    shape: el('button', 'mw-oled-tab', 'SHAPE'),
    mod: el('button', 'mw-oled-tab', 'MOD'),
  };

  const randBtn = el('button', 'mw-oled-tab', 'RAND');
  randBtn.type = 'button';
  const clrBtn = el('button', 'mw-oled-tab', 'CLR');
  clrBtn.type = 'button';

  const setLaneTab = (lane: MotionLaneId): void => {
    activeLane = lane;
    (['pitch', 'shape', 'mod'] as MotionLaneId[]).forEach((k) => {
      laneBtns[k].type = 'button';
      laneBtns[k].setAttribute('aria-pressed', String(k === lane));
    });
    syncMotionBars();
  };
  laneBtns.pitch.addEventListener('click', () => setLaneTab('pitch'));
  laneBtns.shape.addEventListener('click', () => setLaneTab('shape'));
  laneBtns.mod.addEventListener('click', () => setLaneTab('mod'));

  randBtn.addEventListener('click', () => {
    const scale = [-12, -5, 0, 0, 3, 5, 7, 10, 12];
    const next = Array.from({ length: MOTION_STEP_COUNT }, () =>
      activeLane === 'pitch'
        ? scale[Math.floor(Math.random() * scale.length)]!
        : Number(((Math.random() * 2 - 1) * 0.92).toFixed(2)),
    );
    lanes[activeLane] = next;
    audio.setMotionLane(activeLane, next);
    syncMotionBars();
  });

  clrBtn.addEventListener('click', () => {
    const next = new Array<number>(MOTION_STEP_COUNT).fill(0);
    lanes[activeLane] = next;
    audio.setMotionLane(activeLane, next);
    syncMotionBars();
  });

  laneTabs.append(laneBtns.pitch, laneBtns.shape, laneBtns.mod, randBtn, clrBtn);
  motionHead.appendChild(laneTabs);

  const stepGrid = el('div', 'mw-motion-grid');
  stepGrid.setAttribute('role', 'group');
  stepGrid.setAttribute('aria-label', '16-step motion sequencer lane editor');
  const stepCols: HTMLElement[] = [];
  const stepFills: HTMLElement[] = [];
  const stepVals: HTMLElement[] = [];
  let paintingLane = false;

  const paintStep = (idx: number, clientY: number, rect: DOMRect): void => {
    const norm = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / Math.max(1, rect.height)));
    const raw = norm * 2 - 1;
    const val = activeLane === 'pitch' ? Math.round(raw * 12) : Number(raw.toFixed(2));
    lanes[activeLane][idx] = val;
    audio.setMotionLane(activeLane, lanes[activeLane]);
    syncMotionBars();
  };

  for (let i = 0; i < MOTION_STEP_COUNT; i++) {
    const col = el('div', 'mw-step');
    col.dataset.step = String(i);
    const track = el('div', 'mw-step__track');
    const fill = el('div', 'mw-step__fill');
    track.appendChild(fill);
    const num = el('span', 'mw-step__num', String(i + 1));
    const valEl = el('span', 'mw-step__val', '0');
    col.append(track, num, valEl);

    track.addEventListener('pointerdown', (ev: PointerEvent) => {
      if (ev.button !== 0) return;
      ev.preventDefault();
      paintingLane = true;
      paintStep(i, ev.clientY, track.getBoundingClientRect());
    });
    track.addEventListener('pointerenter', (ev: PointerEvent) => {
      if (!paintingLane) return;
      paintStep(i, ev.clientY, track.getBoundingClientRect());
    });

    stepCols.push(col);
    stepFills.push(fill);
    stepVals.push(valEl);
    stepGrid.appendChild(col);
  }

  const endPaint = (): void => {
    paintingLane = false;
  };
  window.addEventListener('pointerup', endPaint);
  window.addEventListener('pointercancel', endPaint);

  const syncMotionBars = (): void => {
    const arr = lanes[activeLane];
    const maxAbs = activeLane === 'pitch' ? 12 : 1;
    const activeSteps = Math.max(1, Math.min(16, Math.round(params.motionSteps)));
    for (let i = 0; i < MOTION_STEP_COUNT; i++) {
      const v = arr[i] ?? 0;
      const frac = Math.max(-1, Math.min(1, v / maxAbs));
      const fill = stepFills[i]!;
      const col = stepCols[i]!;
      col.dataset.disabled = String(i >= activeSteps);
      col.dataset.active = String(i === liveMotionStep);
      const pct = Math.abs(frac) * 50;
      fill.style.blockSize = `${Math.max(2, pct).toFixed(1)}%`;
      fill.style.insetBlockStart = frac >= 0 ? `${(50 - pct).toFixed(1)}%` : '50%';
      fill.dataset.neg = String(frac < 0);
      stepVals[i]!.textContent = activeLane === 'pitch' ? (v > 0 ? `+${v}` : String(v)) : `${Math.round(v * 100)}`;
    }
  };
  setLaneTab('shape');

  const motionKnobsRow = el('div', 'mw-motion-knobs');
  for (const s of specsFor('motion')) {
    motionKnobsRow.appendChild(makeControl(s));
  }
  motionBezel.append(motionHead, stepGrid, motionKnobsRow);

  oledStrip.append(oledBezel, kaossBezel, motionBezel);

  // =========================================================================
  // 3. HARDWARE SYNTH MODULES (All remaining params — zero orphaned!)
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

  // =========================================================================
  // 4. PERFORMANCE DECK (Pitch/Mod Wheels, Arp, Hold, Panic, MIDI, 37-Key Bed)
  // =========================================================================
  const perfDeck = el('section', 'mw-perf-deck');

  const perfToolbar = el('div', 'mw-perf-bar');
  const octGrp = el('div', 'mw-perf-group');
  const octDownBtn = el('button', 'mw-btn mw-btn--sm', 'OCT −');
  octDownBtn.type = 'button';
  const octReadout = el('span', 'mw-oled-stat', 'C2–C5');
  const octUpBtn = el('button', 'mw-btn mw-btn--sm', 'OCT +');
  octUpBtn.type = 'button';
  const syncOctave = (): void => {
    const low = 36 + octaveOffset * 12;
    const high = low + 36;
    octReadout.textContent = `${formatMidiNoteName(low)}–${formatMidiNoteName(high)}`;
    rebuildKeys();
  };
  octDownBtn.addEventListener('click', () => {
    octaveOffset = Math.max(-1, octaveOffset - 1);
    syncOctave();
  });
  octUpBtn.addEventListener('click', () => {
    octaveOffset = Math.min(2, octaveOffset + 1);
    syncOctave();
  });
  octGrp.append(octDownBtn, octReadout, octUpBtn);

  const arpGrp = el('div', 'mw-perf-group');
  const arpLbl = el('label', 'mw-perf-lbl', 'ARP');
  const arpSelect = document.createElement('select');
  arpSelect.className = 'mw-dropdown__select mw-dropdown__select--compact';
  arpSelect.id = 'mw-arp-mode';
  arpLbl.htmlFor = arpSelect.id;
  (['off', 'up', 'down', 'updown', 'random'] as ArpMode[]).forEach((m) => {
    const o = document.createElement('option');
    o.value = m;
    o.textContent = m === 'updown' ? 'Up-Down' : m.charAt(0).toUpperCase() + m.slice(1);
    arpSelect.appendChild(o);
  });
  arpSelect.addEventListener('change', () => {
    arp.setMode(arpSelect.value as ArpMode);
  });

  const bpmWrap = el('label', 'mw-perf-lbl', 'BPM');
  const bpmInput = document.createElement('input');
  bpmInput.type = 'range';
  bpmInput.className = 'mw-bpm-slider';
  bpmInput.min = '50';
  bpmInput.max = '240';
  bpmInput.value = '120';
  bpmInput.setAttribute('aria-label', 'Arpeggiator BPM');
  const bpmOut = el('output', 'mw-oled-stat', '120');
  bpmInput.addEventListener('input', () => {
    const v = Number(bpmInput.value);
    bpmOut.textContent = String(v);
    arp.setBpm(v);
  });
  bpmWrap.append(bpmInput, bpmOut);

  const latchBtn = el('button', 'mw-btn mw-btn--sm', 'LATCH');
  latchBtn.type = 'button';
  latchBtn.setAttribute('aria-pressed', 'false');
  latchBtn.addEventListener('click', () => {
    const next = !arp.isLatch();
    arp.setLatch(next);
    latchBtn.setAttribute('aria-pressed', String(next));
  });
  arpGrp.append(arpLbl, arpSelect, bpmWrap, latchBtn);

  const utilGrp = el('div', 'mw-perf-group');
  const holdBtn = el('button', 'mw-btn mw-btn--sm', 'HOLD');
  holdBtn.type = 'button';
  holdBtn.setAttribute('aria-pressed', 'false');
  holdBtn.addEventListener('click', () => {
    holdOn = !holdOn;
    holdBtn.setAttribute('aria-pressed', String(holdOn));
    audio.setSustain(holdOn);
  });

  const panicBtn = el('button', 'mw-btn mw-btn--sm mw-btn--danger', 'PANIC');
  panicBtn.type = 'button';
  panicBtn.addEventListener('click', () => {
    arp.clear();
    holdOn = false;
    holdBtn.setAttribute('aria-pressed', 'false');
    audio.panic();
    for (const [m, b] of keyButtons) {
      b.setAttribute('aria-pressed', 'false');
      heldUiNotes.delete(m);
    }
    activeQwerty.clear();
    activePointerNotes.clear();
  });

  const midiBadge = el('span', 'mw-midi-badge');
  const midiLed = el('span', 'mw-led');
  midiLed.setAttribute('aria-hidden', 'true');
  const midiText = el('span', '', 'MIDI: Ready');
  midiBadge.append(midiLed, midiText);

  utilGrp.append(holdBtn, panicBtn, midiBadge);
  perfToolbar.append(octGrp, arpGrp, utilGrp);

  // Wheels + 37-key bed
  const keybedRow = el('div', 'mw-keybed-row');

  const wheelWell = el('div', 'mw-wheel-well');
  const makeWheel = (labelTxt: string, min: number, max: number, val: number, springBack: boolean): {
    wrap: HTMLElement;
    input: HTMLInputElement;
  } => {
    const wrap = el('div', 'mw-wheel');
    const lbl = el('label', 'mw-ctrl-label', labelTxt);
    const input = document.createElement('input');
    input.type = 'range';
    input.id = `mw-wheel-${labelTxt.toLowerCase()}`;
    lbl.htmlFor = input.id;
    input.className = 'mw-wheel__input';
    input.min = String(min);
    input.max = String(max);
    input.step = '0.01';
    input.value = String(val);
    if (springBack) {
      const snapZero = (): void => {
        input.value = '0';
        audio.setPitchBend(0);
      };
      input.addEventListener('pointerup', snapZero);
      input.addEventListener('pointercancel', snapZero);
      input.addEventListener('keyup', snapZero);
    }
    wrap.append(lbl, input);
    return { wrap, input };
  };

  const pWheelObj = makeWheel('PITCH', -1, 1, 0, true);
  const pitchWheel = pWheelObj.input;
  pitchWheel.addEventListener('input', () => audio.setPitchBend(Number(pitchWheel.value)));

  const mWheelObj = makeWheel('MOD', 0, 1, 0, false);
  const modWheel = mWheelObj.input;
  modWheel.addEventListener('input', () => audio.setModWheel(Number(modWheel.value)));

  wheelWell.append(pWheelObj.wrap, mWheelObj.wrap);

  const keysWrap = el('div', 'mw-keys');
  keysWrap.setAttribute('role', 'group');
  keysWrap.setAttribute('aria-label', '37-key playable keyboard C2 to C5');

  const rebuildKeys = (): void => {
    keysWrap.replaceChildren();
    keyButtons.clear();
    const startMidi = 36 + octaveOffset * 12;
    const totalKeys = 37;
    const whiteIndices: number[] = [];
    for (let i = 0; i < totalKeys; i++) {
      const m = startMidi + i;
      if (WHITE_KEY_SEMIS.has(m % 12)) whiteIndices.push(m);
    }
    const whiteCount = whiteIndices.length;

    // White keys first
    whiteIndices.forEach((m) => {
      const btn = el('button', 'mw-key mw-key--white');
      btn.type = 'button';
      btn.dataset.midi = String(m);
      const name = formatMidiNoteName(m);
      btn.setAttribute('aria-label', name);
      btn.setAttribute('aria-pressed', String(heldUiNotes.has(m)));
      if (m % 12 === 0) btn.appendChild(el('span', 'mw-key__label', name));
      keyButtons.set(m, btn);
      keysWrap.appendChild(btn);
    });

    // Black keys overlaid by exact white-key index
    let seenWhite = 0;
    for (let i = 0; i < totalKeys; i++) {
      const m = startMidi + i;
      if (WHITE_KEY_SEMIS.has(m % 12)) {
        seenWhite++;
      } else {
        const btn = el('button', 'mw-key mw-key--black');
        btn.type = 'button';
        btn.dataset.midi = String(m);
        btn.setAttribute('aria-label', formatMidiNoteName(m));
        btn.setAttribute('aria-pressed', String(heldUiNotes.has(m)));
        const leftPct = (seenWhite / whiteCount) * 100;
        btn.style.insetInlineStart = `${leftPct.toFixed(3)}%`;
        btn.style.inlineSize = `${(100 / whiteCount) * 0.62}%`;
        keyButtons.set(m, btn);
        keysWrap.appendChild(btn);
      }
    }
  };

  // Pointer glissando handling across the keyboard
  const midiFromTarget = (x: number, y: number): number | null => {
    const hit = document.elementFromPoint(x, y)?.closest<HTMLButtonElement>('.mw-key');
    if (!hit || !keysWrap.contains(hit)) return null;
    const n = Number.parseInt(hit.dataset.midi ?? '', 10);
    return Number.isFinite(n) ? n : null;
  };

  keysWrap.addEventListener('pointerdown', (ev: PointerEvent) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    let m = midiFromTarget(ev.clientX, ev.clientY);
    if (m === null && ev.target instanceof Element) {
      const btn = ev.target.closest<HTMLButtonElement>('.mw-key');
      if (btn && keysWrap.contains(btn)) {
        const parsed = Number.parseInt(btn.dataset.midi ?? '', 10);
        if (Number.isFinite(parsed)) m = parsed;
      }
    }
    if (m === null) return;
    activePointerNotes.set(ev.pointerId, m);
    keysWrap.setPointerCapture(ev.pointerId);
    handleUserNoteOn(m, 0.85);
  });

  keysWrap.addEventListener('pointermove', (ev: PointerEvent) => {
    const prev = activePointerNotes.get(ev.pointerId);
    if (prev === undefined) return;
    const next = midiFromTarget(ev.clientX, ev.clientY);
    if (next !== null && next !== prev) {
      handleUserNoteOff(prev);
      activePointerNotes.set(ev.pointerId, next);
      handleUserNoteOn(next, 0.85);
    }
  });

  const endKeyPtr = (ev: PointerEvent): void => {
    const prev = activePointerNotes.get(ev.pointerId);
    if (prev === undefined) return;
    activePointerNotes.delete(ev.pointerId);
    handleUserNoteOff(prev);
    if (keysWrap.hasPointerCapture(ev.pointerId)) keysWrap.releasePointerCapture(ev.pointerId);
  };
  keysWrap.addEventListener('pointerup', endKeyPtr);
  keysWrap.addEventListener('pointercancel', endKeyPtr);

  rebuildKeys();
  keybedRow.append(wheelWell, keysWrap);
  perfDeck.append(perfToolbar, keybedRow);

  // QWERTY Keyboard listeners (guarded against typing in form fields & open dialogs)
  const isTypingContext = (target: EventTarget | null): boolean => {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable || Boolean(target.closest('dialog[open]'));
  };

  const onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.repeat || ev.metaKey || ev.ctrlKey || ev.altKey || isTypingContext(ev.target)) return;
    const key = ev.key.toLowerCase();
    const off = QWERTY_OFFSETS[key];
    if (off === undefined) return;
    ev.preventDefault();
    const m = 36 + octaveOffset * 12 + off;
    activeQwerty.set(key, m);
    handleUserNoteOn(m, 0.82);
  };

  const onKeyUp = (ev: KeyboardEvent): void => {
    const key = ev.key.toLowerCase();
    const m = activeQwerty.get(key);
    if (m === undefined) return;
    activeQwerty.delete(key);
    handleUserNoteOff(m);
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  // =========================================================================
  // 5. MANUAL DIALOG (Native <dialog closedby="any"> mounted INSIDE .modwave-root)
  // =========================================================================
  const manualDialog = document.createElement('dialog');
  manualDialog.className = 'mw-dialog';
  manualDialog.setAttribute('closedby', 'any');
  manualDialog.setAttribute('aria-labelledby', 'mw-manual-title');

  const dHead = el('div', 'mw-dialog__head');
  const dTitle = el('h2', 'mw-dialog__title', 'Korg modwave — Reference Manual');
  dTitle.id = 'mw-manual-title';
  const dClose = el('button', 'mw-btn mw-btn--sm', 'CLOSE');
  dClose.type = 'button';
  dClose.addEventListener('click', () => manualDialog.close());
  dHead.append(dTitle, dClose);

  const dBody = el('div', 'mw-dialog__body');
  const addSection = (heading: string, content: string): void => {
    const sec = el('section', 'mw-dialog__section');
    sec.append(el('h3', '', heading), el('p', '', content));
    dBody.appendChild(sec);
  };
  addSection(
    'Original Mathematical Approximation',
    'This synthesizer uses 12 procedurally generated wavetable banks (16 frames each = 192 waves) and original factory patches. It contains no Korg proprietary firmware, ROM samples, or factory programs.',
  );
  addSection(
    '13 Real-Time Wavetable Morphs',
    'Oscillator 1 combines Bank A and Bank B via A/B Blend, then applies real-time phase/amplitude morphing: None, Sync, Windowed Sync, Stretch, Flip, Mirror, Mirror Stretch, Narrow, Narrow Stretch, Windowed Narrow, W.NarrowStretch, FM (Osc 1 → Osc 2), and AM / Ring (Osc 1 × Osc 2).',
  );
  addSection(
    'Kaoss Physics 2D Engine',
    'Click and flick the ball across the 2D pad to launch it with real velocity. Gravity pulls along the Tilt angle, Friction damps speed, and Bounce controls wall restitution. Every wall bounce emits a brief cutoff sparkle impulse.',
  );
  addSection(
    'Motion Sequencing 2.0',
    'Three independent 16-step lanes (Pitch semitones, Shape/Position offset, Mod filter/morph offset) run smoothly or stepped against the master clock. Drag across bars to paint sequences live.',
  );
  addSection(
    'Controls & Shortcuts',
    'Drag rotary knobs vertically (hold Shift for fine control, double-click to reset). Play via Web MIDI, pointer glissando on the 37-key bed, or QWERTY keys (Z–M lower octave, Q–P upper octave).',
  );

  manualDialog.append(dHead, dBody);
  manualBtn.addEventListener('click', () => manualDialog.showModal());

  // =========================================================================
  // 6. TELEMETRY & 60 FPS OLED RENDERING LOOP
  // =========================================================================
  const unsubTelemetry = audio.onTelemetry((frame) => {
    liveVoices = frame.activeVoices;
    livePeak = frame.peak;
    if (!kDragging) {
      kX = frame.kaossX;
      kY = frame.kaossY;
    }
    kFlash = frame.kaossBounceFlash;
    const prevStep = liveMotionStep;
    liveMotionStep = frame.motionStep;
    if (prevStep !== liveMotionStep) {
      if (stepCols[prevStep]) stepCols[prevStep]!.dataset.active = 'false';
      if (stepCols[liveMotionStep]) stepCols[liveMotionStep]!.dataset.active = 'true';
    }
  });

  const waveCtx = waveCanvas.getContext('2d');
  const scopeCtx = scopeCanvas.getContext('2d');
  const kaossCtx = kaossCanvas.getContext('2d');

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

    audio.getScopeData(scopeL, scopeR);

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

  const drawKaoss = (): void => {
    if (!kaossCtx) return;
    const w = kaossCanvas.width;
    const h = kaossCanvas.height;

    kTrail.push({ x: kX, y: kY });
    if (kTrail.length > 26) kTrail.shift();

    kaossCtx.fillStyle = '#050709';
    kaossCtx.fillRect(0, 0, w, h);

    // Grid & crosshairs
    kaossCtx.strokeStyle = 'rgba(239, 68, 68, 0.14)';
    kaossCtx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const pos = (w / 4) * i;
      kaossCtx.beginPath();
      kaossCtx.moveTo(pos, 0);
      kaossCtx.lineTo(pos, h);
      kaossCtx.stroke();
      kaossCtx.beginPath();
      kaossCtx.moveTo(0, pos);
      kaossCtx.lineTo(w, pos);
      kaossCtx.stroke();
    }

    // Bounce wall flash glow
    if (kFlash > 0.02) {
      kaossCtx.strokeStyle = `rgba(255, 95, 82, ${Math.min(1, kFlash * 0.9).toFixed(2)})`;
      kaossCtx.lineWidth = 6 * kFlash;
      kaossCtx.strokeRect(2, 2, w - 4, h - 4);
    }

    // Velocity ribbon trail
    for (let i = 1; i < kTrail.length; i++) {
      const a = kTrail[i - 1]!;
      const b = kTrail[i]!;
      const t = i / kTrail.length;
      kaossCtx.strokeStyle = `rgba(255, ${Math.round(70 + t * 140)}, ${Math.round(60 + t * 100)}, ${(t * 0.78).toFixed(2)})`;
      kaossCtx.lineWidth = 1 + t * 3.5;
      kaossCtx.beginPath();
      kaossCtx.moveTo(a.x * w, (1 - a.y) * h);
      kaossCtx.lineTo(b.x * w, (1 - b.y) * h);
      kaossCtx.stroke();
    }

    // Crosshair lines to ball
    const bx = kX * w;
    const by = (1 - kY) * h;
    kaossCtx.strokeStyle = 'rgba(255, 107, 99, 0.35)';
    kaossCtx.lineWidth = 1;
    kaossCtx.beginPath();
    kaossCtx.moveTo(bx, 0);
    kaossCtx.lineTo(bx, h);
    kaossCtx.stroke();
    kaossCtx.beginPath();
    kaossCtx.moveTo(0, by);
    kaossCtx.lineTo(w, by);
    kaossCtx.stroke();

    // Glowing physics ball
    const rad = kaossCtx.createRadialGradient(bx, by, 2, bx, by, 18);
    rad.addColorStop(0, '#ffffff');
    rad.addColorStop(0.28, '#ff7b74');
    rad.addColorStop(0.6, 'rgba(239, 68, 68, 0.45)');
    rad.addColorStop(1, 'rgba(239, 68, 68, 0)');
    kaossCtx.fillStyle = rad;
    kaossCtx.beginPath();
    kaossCtx.arc(bx, by, 18, 0, Math.PI * 2);
    kaossCtx.fill();

    kaossCtx.fillStyle = '#ffffff';
    kaossCtx.beginPath();
    kaossCtx.arc(bx, by, 4.5, 0, Math.PI * 2);
    kaossCtx.fill();
  };

  let rafId = 0;
  const tick = (): void => {
    if (disposed) return;
    drawWaveOled();
    drawScopeOled();
    drawKaoss();
    oledVoices.textContent = `V: ${liveVoices}/16`;
    meterFill.style.inlineSize = `${Math.min(100, Math.round(livePeak * 105))}%`;
    rafId = window.requestAnimationFrame(tick);
  };
  rafId = window.requestAnimationFrame(tick);

  // Assemble DOM & initialize first preset
  rebuildPresetSelect();
  applyPreset(PRESETS[0]!);
  root.append(topbar, presetDesc, oledStrip, panelDeck, perfDeck, manualDialog);
  container.appendChild(root);

  // ---- Web MIDI Integration (Notes, Wheels, Sustain, Tempo, Paged Knobs CC 22–28 & Arrows CC 104–107) ----
  const midiPageElements = new Map<string, HTMLElement>([
    ['motion', motionBezel],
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

  const midiPageHighlighter = createMidiPageHighlighter<ParamId>({
    pageElements: midiPageElements,
    getControlElement: (id) => controls.get(id)?.element,
  });

  const midiPager = new MidiSectionPager<ParamId>({
    pages: MODWAVE_MIDI_PAGES,
    initialPageId: 'modknobs',
    onParamCc: (param, norm) => {
      setParam(param, mapMidiNormToSpec(norm, PARAM_BY_ID[param]), true);
    },
    onPageChange: (snap) => {
      midiPageHighlighter.applyPage(snap, true);
    },
    onActivity: (snap) => {
      midiPageHighlighter.pulse(snap);
    },
  });
  midiPageHighlighter.applyPage(midiPager.getSnapshot(), false);

  const midi = new MidiController({
    onNoteOn: (n, v) => handleUserNoteOn(n, v),
    onNoteOff: (n) => handleUserNoteOff(n),
    onPitchBend: (b) => {
      audio.setPitchBend(b);
      pitchWheel.value = String(b);
    },
    onModWheel: (m) => {
      audio.setModWheel(m);
      modWheel.value = String(m);
    },
    onSustain: (down) => {
      audio.setSustain(down || holdOn);
    },
    onTempo: (norm) => {
      const bpm = midiNormToBpm(norm, 50, 240);
      bpmInput.value = String(bpm);
      bpmOut.textContent = String(bpm);
      arp.setBpm(bpm);
    },
    onControlChange: (cc, value) => {
      midiPager.handleControlChange(cc, value);
    },
    onStatusChange: (status) => {
      midiLed.dataset.on = String(status.connected);
      midiText.textContent = status.connected ? status.label : 'MIDI: Ready';
      midiPageHighlighter.setMidiConnected(status.connected);
    },
  });
  void midi.init();

  const keyUpCleanup = (): void => {
    for (const [key, m] of activeQwerty) {
      activeQwerty.delete(key);
      handleUserNoteOff(m);
    }
  };
  window.addEventListener('blur', keyUpCleanup);

  const onBeforeUnload = (): void => {
    audio.dispose();
  };
  window.addEventListener('beforeunload', onBeforeUnload);

  return {
    dispose(): void {
      if (disposed) return;
      disposed = true;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', keyUpCleanup);
      window.removeEventListener('pointerup', endPaint);
      window.removeEventListener('pointercancel', endPaint);
      window.removeEventListener('beforeunload', onBeforeUnload);
      unsubTelemetry();
      arp.dispose();
      midiPageHighlighter.dispose();
      midi.dispose();
      audio.dispose();
      root.remove();
    },
  };
}
