import '../synths/ms20/styles/ms20.css';

import { Arpeggiator } from '../audio/arpeggiator.ts';
import { MidiController } from '../audio/midi.ts';
import { Ms20AudioEngine } from '../synths/ms20/audio/audio-engine.ts';
import {
  MS20_FACTORY_PRESETS,
  type Ms20Preset,
} from '../synths/ms20/presets/factory-presets.ts';
import {
  deleteMs20UserPatch,
  loadMs20UserPatches,
  parseMs20PatchJson,
  saveMs20UserPatch,
  serializeMs20Patch,
} from '../synths/ms20/presets/storage.ts';
import {
  createDefaultMs20Params,
  type Ms20ParamId,
  type Ms20ParamState,
} from '../synths/ms20/shared/params.ts';
import {
  MS20_CABLE_COLORS,
  type Ms20PatchCable,
} from '../synths/ms20/shared/patch-spec.ts';
import { createMs20DocsDialog } from '../synths/ms20/ui/docs-dialog.ts';
import { Ms20KeyboardUI, type Ms20ArpMode } from '../synths/ms20/ui/keyboard-ui.ts';
import { buildMs20Panel } from '../synths/ms20/ui/panel-layout.ts';
import { Ms20PatchOverlay } from '../synths/ms20/ui/patch-overlay.ts';
import type { MountedSynth } from './types.ts';

type Ms20ThemeId = 'black' | 'khaki' | 'white';
const MS20_THEME_KEY = 'ms20_theme_v1';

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

function readStoredTheme(): Ms20ThemeId {
  try {
    const raw = localStorage.getItem(MS20_THEME_KEY);
    if (raw === 'black' || raw === 'khaki' || raw === 'white') return raw;
  } catch {
    // Ignore restricted storage.
  }
  return 'black';
}

function saveStoredTheme(theme: Ms20ThemeId): void {
  try {
    localStorage.setItem(MS20_THEME_KEY, theme);
  } catch {
    // Ignore restricted storage.
  }
}

function slugify(name: string): string {
  const clean = name
    .toLowerCase()
    .trim()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-+|-+$/g, '');
  return clean || 'ms20-patch';
}

function rmsDb(buf: Float32Array): string {
  let sum = 0;
  for (let i = 0; i < buf.length; i++) {
    const v = buf[i] ?? 0;
    sum += v * v;
  }
  const rms = Math.sqrt(sum / Math.max(1, buf.length));
  if (rms < 0.0001) return '-∞ dB';
  return `${(20 * Math.log10(rms)).toFixed(1)} dB`;
}

export function mountMs20(container: HTMLElement): MountedSynth {
  const root = el('div', 'ms20-root');
  const initialTheme = readStoredTheme();
  root.dataset.ms20Theme = initialTheme;

  let currentParams: Ms20ParamState = createDefaultMs20Params();
  let currentCables: Ms20PatchCable[] = [];
  let userPatches: Ms20Preset[] = loadMs20UserPatches();
  let activePresetId = MS20_FACTORY_PRESETS[0]?.id ?? 'init';
  let cablesVisible = true;
  let scopeVisible = true;
  let micEnabled = false;
  let holdEnabled = false;
  let sustainPedalDown = false;
  let arpMode: Ms20ArpMode = 'off';
  const heldInputNotes = new Set<number>();
  const sustainedNotes = new Set<number>();

  const audio = new Ms20AudioEngine();
  const docsDialog = createMs20DocsDialog();

  const statusLive = el('div', 'ms20-sr-only');
  statusLive.setAttribute('role', 'status');
  statusLive.setAttribute('aria-live', 'polite');
  const announce = (msg: string): void => {
    statusLive.textContent = '';
    requestAnimationFrame(() => {
      statusLive.textContent = msg;
    });
  };

  // --- Scope Bar ---
  const scopeBar = el('div', 'ms20-scope-bar');
  const scopeScreen = el('div', 'ms20-scope-screen');
  const scopeCanvas = el('canvas');
  scopeCanvas.setAttribute('aria-label', 'Live oscilloscope waveform');
  scopeScreen.appendChild(scopeCanvas);
  const scopeCtx = scopeCanvas.getContext('2d');

  const meterGroup = el('div', 'ms20-meter-group');
  const meterPeak = el('div', 'ms20-meter');
  const meterPeakLabel = el('span', undefined, 'OUT · -∞ dB');
  const meterPeakBar = el('div', 'ms20-meter__bar');
  const meterPeakFill = el('div', 'ms20-meter__fill');
  meterPeakBar.appendChild(meterPeakFill);
  meterPeak.append(meterPeakLabel, meterPeakBar);
  meterGroup.appendChild(meterPeak);
  scopeBar.append(scopeScreen, meterGroup);

  const scopeBufL = new Float32Array(1024);
  const scopeBufR = new Float32Array(1024);
  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let scopeRafId: number | null = null;
  let lastScopeDraw = 0;
  let scopeActive = false;
  let disposed = false;

  const drawScope = (): void => {
    if (!scopeCtx) return;
    const rect = scopeScreen.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(120, Math.round(rect.width));
    const h = Math.max(40, Math.round(rect.height));
    if (scopeCanvas.width !== Math.round(w * dpr) || scopeCanvas.height !== Math.round(h * dpr)) {
      scopeCanvas.width = Math.round(w * dpr);
      scopeCanvas.height = Math.round(h * dpr);
    }
    scopeCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const styles = getComputedStyle(root);
    const bg = styles.getPropertyValue('--ms20-scope-bg').trim() || '#090a0c';
    const grid = styles.getPropertyValue('--ms20-scope-grid').trim() || 'rgba(245,166,35,0.2)';
    const trace = styles.getPropertyValue('--ms20-scope-trace').trim() || '#f5a623';

    scopeCtx.fillStyle = bg;
    scopeCtx.fillRect(0, 0, w, h);

    scopeCtx.strokeStyle = grid;
    scopeCtx.lineWidth = 1;
    scopeCtx.beginPath();
    for (let x = 1; x < 8; x++) {
      const px = (w * x) / 8;
      scopeCtx.moveTo(px, 0);
      scopeCtx.lineTo(px, h);
    }
    scopeCtx.moveTo(0, h / 2);
    scopeCtx.lineTo(w, h / 2);
    scopeCtx.stroke();

    audio.getScopeData(scopeBufL, scopeBufR);
    let triggerIdx = 0;
    for (let i = 1; i < scopeBufL.length / 2; i++) {
      if ((scopeBufL[i - 1] ?? 0) < 0 && (scopeBufL[i] ?? 0) >= 0) {
        triggerIdx = i;
        break;
      }
    }

    const viewLen = 512;
    scopeCtx.strokeStyle = trace;
    scopeCtx.lineWidth = 1.8;
    scopeCtx.beginPath();
    for (let i = 0; i < viewLen; i++) {
      const x = (i / (viewLen - 1)) * w;
      const sample = scopeBufL[triggerIdx + i] ?? 0;
      const y = h / 2 - sample * (h * 0.44);
      if (i === 0) scopeCtx.moveTo(x, y);
      else scopeCtx.lineTo(x, y);
    }
    scopeCtx.stroke();

    meterPeakLabel.textContent = `OUT · ${rmsDb(scopeBufL)}`;
  };

  const scopeLoop = (now: number): void => {
    if (!scopeActive || disposed) {
      scopeRafId = null;
      return;
    }
    const minInterval = reducedMotionQuery.matches ? 125 : 16;
    if (!document.hidden && now - lastScopeDraw >= minInterval) {
      lastScopeDraw = now;
      drawScope();
    }
    scopeRafId = requestAnimationFrame(scopeLoop);
  };

  const setScopeActive = (on: boolean): void => {
    scopeActive = on;
    if (on && scopeRafId === null && !disposed) {
      scopeRafId = requestAnimationFrame(scopeLoop);
    } else if (!on && scopeRafId !== null) {
      cancelAnimationFrame(scopeRafId);
      scopeRafId = null;
    }
  };

  const ensureAudioRunning = (): void => {
    if (audio.isRunning() || disposed) return;
    void audio
      .start()
      .then(() => {
        if (disposed) return;
        powerBtn.setAttribute('aria-pressed', 'true');
        powerBtn.textContent = '● AUDIO ON';
        setScopeActive(scopeVisible);
      })
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : 'Unable to start audio';
        announce(`Audio start failed: ${message}`);
      });
  };

  // --- Preset Info Strip ---
  const presetInfo = el('div', 'ms20-topbar');
  presetInfo.style.paddingBlock = '5px';
  presetInfo.style.fontSize = '0.72rem';
  const presetCatBadge = el('span', 'ms20-topbar__label');
  const presetDescEl = el('span');
  presetDescEl.style.color = 'var(--ms20-text)';
  const presetTipEl = el('span');
  presetTipEl.style.color = 'var(--ms20-accent-text)';
  presetTipEl.style.fontFamily = 'var(--ms20-font-mono)';
  presetTipEl.style.marginInlineStart = 'auto';
  presetInfo.append(presetCatBadge, presetDescEl, presetTipEl);

  // --- Save User Patch Dialog ---
  const saveDialog = el('dialog', 'ms20-dialog');
  saveDialog.style.maxInlineSize = '420px';
  saveDialog.setAttribute('aria-labelledby', 'ms20-save-dialog-title');
  const saveForm = el('form');
  saveForm.method = 'dialog';
  saveForm.style.display = 'flex';
  saveForm.style.flexDirection = 'column';
  saveForm.style.gap = '12px';
  saveForm.style.padding = '18px';
  const saveTitle = el('h2', undefined, 'Save MS-20 User Patch');
  saveTitle.id = 'ms20-save-dialog-title';
  saveTitle.style.margin = '0';
  saveTitle.style.fontSize = '1rem';
  const saveNameLabel = el('label', undefined, 'Patch name');
  saveNameLabel.htmlFor = 'ms20-save-name';
  const saveNameInput = el('input');
  saveNameInput.id = 'ms20-save-name';
  saveNameInput.type = 'text';
  saveNameInput.required = true;
  saveNameInput.maxLength = 60;
  saveNameInput.placeholder = 'e.g. Korg-35 Acid Squelch';
  saveNameInput.style.padding = '7px 10px';
  saveNameInput.style.borderRadius = '4px';
  saveNameInput.style.border = '1px solid var(--ms20-border-strong)';
  saveNameInput.style.background = 'var(--ms20-recess)';
  saveNameInput.style.color = 'var(--ms20-text)';
  const saveTipLabel = el('label', undefined, 'Notes (optional)');
  saveTipLabel.htmlFor = 'ms20-save-notes';
  const saveTipInput = el('input');
  saveTipInput.id = 'ms20-save-notes';
  saveTipInput.type = 'text';
  saveTipInput.maxLength = 140;
  saveTipInput.placeholder = 'Optional patch tip';
  saveTipInput.style.padding = '7px 10px';
  saveTipInput.style.borderRadius = '4px';
  saveTipInput.style.border = '1px solid var(--ms20-border-strong)';
  saveTipInput.style.background = 'var(--ms20-recess)';
  saveTipInput.style.color = 'var(--ms20-text)';
  const saveActions = el('div');
  saveActions.style.display = 'flex';
  saveActions.style.justifyContent = 'flex-end';
  saveActions.style.gap = '8px';
  const saveCancel = el('button', 'ms20-tb-btn', 'Cancel');
  saveCancel.type = 'button';
  saveCancel.addEventListener('click', () => saveDialog.close());
  const saveConfirm = el('button', 'ms20-tb-btn ms20-tb-btn--power', 'Save Patch');
  saveConfirm.type = 'submit';
  saveConfirm.setAttribute('aria-pressed', 'true');
  saveActions.append(saveCancel, saveConfirm);
  saveForm.append(saveTitle, saveNameLabel, saveNameInput, saveTipLabel, saveTipInput, saveActions);
  saveDialog.appendChild(saveForm);

  // --- Panel & Patchbay Overlay ---
  let patchOverlay!: Ms20PatchOverlay;
  const panel = buildMs20Panel({
    onParamChange: (id, value) => {
      currentParams[id] = value;
      audio.setParam(id, value);
    },
    onJackPointerDown: (id, ev) => {
      patchOverlay.handleJackPointerDown(id, ev);
    },
    onJackClick: (id) => {
      patchOverlay.handleJackClick(id);
    },
  });

  patchOverlay = new Ms20PatchOverlay(panel.patchLayerHost, panel.jacks);
  patchOverlay.onChange((cables) => {
    currentCables = cables.map((c) => ({ ...c }));
    audio.setCables(currentCables);
  });

  // --- Note Routing + Shared Arpeggiator & Web MIDI ---
  const arpeggiator = new Arpeggiator({
    onNoteOn: (midi, velocity) => {
      audio.noteOn(midi, velocity);
      keyboard.setPressedNote(midi, true);
    },
    onNoteOff: (midi) => {
      audio.noteOff(midi);
      keyboard.setPressedNote(midi, false);
    },
  });

  const dispatchNoteOn = (midi: number, velocity: number): void => {
    ensureAudioRunning();
    heldInputNotes.add(midi);
    sustainedNotes.delete(midi);
    if (arpMode !== 'off') {
      arpeggiator.noteOn(midi, velocity);
      return;
    }
    audio.noteOn(midi, velocity);
    keyboard.setPressedNote(midi, true);
  };

  const dispatchNoteOff = (midi: number): void => {
    heldInputNotes.delete(midi);
    if (arpMode !== 'off') {
      arpeggiator.noteOff(midi);
      return;
    }
    if (holdEnabled || sustainPedalDown) {
      sustainedNotes.add(midi);
      return;
    }
    audio.noteOff(midi);
    keyboard.setPressedNote(midi, false);
  };

  const releaseAllNotes = (): void => {
    heldInputNotes.clear();
    sustainedNotes.clear();
    arpeggiator.clear();
    audio.allNotesOff();
    for (let midi = 24; midi <= 96; midi++) {
      keyboard.setPressedNote(midi, false);
    }
  };

  const keyboard = new Ms20KeyboardUI({
    onNoteOn: dispatchNoteOn,
    onNoteOff: dispatchNoteOff,
    onParamChange: (id: Ms20ParamId, value: number) => {
      currentParams[id] = value;
      audio.setParam(id, value);
    },
    onMomentary: (down) => {
      if (down) ensureAudioRunning();
      audio.setMomentary(down);
    },
    onArpModeChange: (mode) => {
      if (arpMode !== mode) {
        if (mode === 'off') {
          arpeggiator.clear();
        } else if (arpMode === 'off') {
          for (const midi of heldInputNotes) {
            audio.noteOff(midi);
            keyboard.setPressedNote(midi, false);
            arpeggiator.noteOn(midi, 0.9);
          }
        }
        arpMode = mode;
        arpeggiator.setMode(mode);
        keyboard.setArpState(mode, arpeggiator.getBpm(), arpeggiator.isLatch());
      }
    },
    onArpBpmChange: (bpm) => {
      arpeggiator.setBpm(bpm);
      keyboard.setArpState(arpMode, arpeggiator.getBpm(), arpeggiator.isLatch());
    },
    onArpLatchChange: (latched) => {
      arpeggiator.setLatch(latched);
      keyboard.setArpState(arpMode, arpeggiator.getBpm(), arpeggiator.isLatch());
    },
    onHoldChange: (held) => {
      holdEnabled = held;
      keyboard.setHold(held);
      if (!held && !sustainPedalDown) {
        for (const midi of sustainedNotes) {
          if (!heldInputNotes.has(midi)) {
            audio.noteOff(midi);
            keyboard.setPressedNote(midi, false);
          }
        }
        sustainedNotes.clear();
      }
    },
    onAllNotesOff: () => {
      releaseAllNotes();
      audio.panic();
      announce('All MS-20 notes stopped');
    },
  });

  // --- Preset Loading ---
  const getAllPresets = (): Ms20Preset[] => [...MS20_FACTORY_PRESETS, ...userPatches];

  const rebuildPresetSelect = (): void => {
    presetSelect.innerHTML = '';
    const factoryGroup = document.createElement('optgroup');
    factoryGroup.label = 'Factory Setting Sheet (12)';
    for (const p of MS20_FACTORY_PRESETS) {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      factoryGroup.appendChild(opt);
    }
    presetSelect.appendChild(factoryGroup);

    if (userPatches.length > 0) {
      const userGroup = document.createElement('optgroup');
      userGroup.label = `User Patches (${userPatches.length})`;
      for (const p of userPatches) {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.name;
        userGroup.appendChild(opt);
      }
      presetSelect.appendChild(userGroup);
    }
    presetSelect.value = activePresetId;
    deletePresetBtn.hidden = !userPatches.some((p) => p.id === activePresetId);
  };

  const applyPreset = (preset: Ms20Preset): void => {
    activePresetId = preset.id;
    currentParams = { ...preset.params };
    currentCables = preset.cables.map((c) => ({ ...c }));

    panel.setAllParamsUI(currentParams);
    for (const [id] of keyboard.controls) {
      keyboard.setParamUI(id, currentParams[id]);
    }
    patchOverlay.setCables(currentCables);
    audio.setParams(currentParams);
    audio.setCables(currentCables);

    presetCatBadge.textContent = preset.category;
    presetDescEl.textContent = `${preset.name} — ${preset.description}`;
    presetTipEl.textContent = `TIP: ${preset.patchTip}`;

    presetSelect.value = preset.id;
    deletePresetBtn.hidden = !userPatches.some((p) => p.id === preset.id);
    announce(`Loaded MS-20 patch ${preset.name}`);
  };

  // --- Toolbar ---
  const topbar = el('header', 'ms20-topbar');
  const brand = el('div', 'ms20-brand');
  const brandRow = el('div', 'ms20-brand__row');
  brandRow.append(el('span', 'ms20-brand__korg', 'KORG'), el('h1', 'ms20-brand__title', 'MS-20'));
  brand.append(brandRow, el('span', 'ms20-brand__sub', 'Semi-Modular · Rev 1 K35 / Rev 2 OTA'));

  const audioGroup = el('div', 'ms20-topbar__group');
  const powerBtn = el('button', 'ms20-tb-btn ms20-tb-btn--power', '⏻ START AUDIO');
  powerBtn.type = 'button';
  powerBtn.setAttribute('aria-pressed', 'false');
  powerBtn.addEventListener('click', () => {
    if (audio.isRunning()) {
      void audio.suspend().then(() => {
        powerBtn.setAttribute('aria-pressed', 'false');
        powerBtn.textContent = '⏻ START AUDIO';
        setScopeActive(false);
        announce('Audio paused');
      });
    } else {
      ensureAudioRunning();
      announce('MS-20 audio started');
    }
  });

  const micBtn = el('button', 'ms20-tb-btn', 'ESP MIC');
  micBtn.type = 'button';
  micBtn.setAttribute('aria-pressed', 'false');
  micBtn.title = 'Route live microphone/line audio into ESP SIG IN';
  micBtn.addEventListener('click', () => {
    void (async () => {
      const target = !micEnabled;
      const ok = await audio.setMicEnabled(target);
      micEnabled = ok;
      micBtn.setAttribute('aria-pressed', ok ? 'true' : 'false');
      if (target && !ok) {
        announce('Microphone unavailable or denied. Use ESP INPUT SRC (DRUM / VOICE) instead.');
      } else if (ok) {
        powerBtn.setAttribute('aria-pressed', 'true');
        powerBtn.textContent = '● AUDIO ON';
        setScopeActive(scopeVisible);
        announce('Microphone connected to ESP SIG IN');
      }
    })();
  });
  audioGroup.append(powerBtn, micBtn);

  const presetGroup = el('div', 'ms20-topbar__group');
  const presetLabel = el('label', 'ms20-topbar__label', 'PATCH');
  presetLabel.htmlFor = 'ms20-preset-select';
  const presetSelect = el('select', 'ms20-tb-select');
  presetSelect.id = 'ms20-preset-select';
  presetSelect.addEventListener('change', () => {
    const found = getAllPresets().find((p) => p.id === presetSelect.value);
    if (found) applyPreset(found);
  });

  const stepPreset = (delta: number): void => {
    const all = getAllPresets();
    if (all.length === 0) return;
    const idx = Math.max(0, all.findIndex((p) => p.id === activePresetId));
    const next = all[(idx + delta + all.length) % all.length];
    if (next) applyPreset(next);
  };

  const prevBtn = el('button', 'ms20-tb-btn', '◀');
  prevBtn.type = 'button';
  prevBtn.setAttribute('aria-label', 'Previous MS-20 patch');
  prevBtn.addEventListener('click', () => stepPreset(-1));

  const nextBtn = el('button', 'ms20-tb-btn', '▶');
  nextBtn.type = 'button';
  nextBtn.setAttribute('aria-label', 'Next MS-20 patch');
  nextBtn.addEventListener('click', () => stepPreset(1));

  const saveBtn = el('button', 'ms20-tb-btn', 'SAVE');
  saveBtn.type = 'button';
  saveBtn.addEventListener('click', () => {
    saveNameInput.value = '';
    saveTipInput.value = '';
    saveDialog.showModal();
    saveNameInput.focus();
  });

  saveForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const name = saveNameInput.value.trim();
    if (!name) return;
    const tip = saveTipInput.value.trim();
    const patch: Ms20Preset = {
      id: `ms20-user-${slugify(name)}-${Date.now().toString(36)}`,
      name,
      category: 'User Patch',
      description: tip || 'Custom MS-20 user patch',
      patchTip: `${currentCables.length} cable(s) patched`,
      params: { ...currentParams },
      cables: currentCables.map((c) => ({ ...c })),
    };
    userPatches = saveMs20UserPatch(patch);
    activePresetId = patch.id;
    rebuildPresetSelect();
    applyPreset(patch);
    saveDialog.close();
  });

  const deletePresetBtn = el('button', 'ms20-tb-btn', 'DEL');
  deletePresetBtn.type = 'button';
  deletePresetBtn.hidden = true;
  deletePresetBtn.setAttribute('aria-label', 'Delete selected MS-20 user patch');
  deletePresetBtn.addEventListener('click', () => {
    userPatches = deleteMs20UserPatch(activePresetId);
    const fallback = MS20_FACTORY_PRESETS[0];
    rebuildPresetSelect();
    if (fallback) applyPreset(fallback);
    announce('User patch deleted');
  });

  const exportBtn = el('button', 'ms20-tb-btn', 'EXPORT');
  exportBtn.type = 'button';
  exportBtn.addEventListener('click', () => {
    const active = getAllPresets().find((p) => p.id === activePresetId);
    const snapshot: Ms20Preset = {
      id: active?.id ?? 'custom',
      name: active?.name ?? 'Custom MS-20 Patch',
      category: active?.category ?? 'User Patch',
      description: active?.description ?? 'Exported MS-20 patch',
      patchTip: active?.patchTip ?? `${currentCables.length} cable(s)`,
      params: { ...currentParams },
      cables: currentCables.map((c) => ({ ...c })),
    };
    const blob = new Blob([serializeMs20Patch(snapshot)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${slugify(snapshot.name)}.ms20.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    announce('MS-20 patch exported as JSON');
  });

  const importInput = el('input', 'ms20-sr-only');
  importInput.type = 'file';
  importInput.accept = '.json,application/json';
  importInput.id = 'ms20-import-file';
  const importBtn = el('button', 'ms20-tb-btn', 'IMPORT');
  importBtn.type = 'button';
  importBtn.addEventListener('click', () => importInput.click());
  importInput.addEventListener('change', () => {
    const file = importInput.files?.[0];
    if (!file) return;
    void file.text().then((text) => {
      const parsed = parseMs20PatchJson(text);
      importInput.value = '';
      if (!parsed.ok) {
        announce(`Import failed: ${parsed.error}`);
        presetTipEl.textContent = `IMPORT ERROR: ${parsed.error}`;
        return;
      }
      userPatches = saveMs20UserPatch(parsed.preset);
      activePresetId = parsed.preset.id;
      rebuildPresetSelect();
      applyPreset(parsed.preset);
    });
  });

  presetGroup.append(
    presetLabel,
    prevBtn,
    presetSelect,
    nextBtn,
    saveBtn,
    deletePresetBtn,
    exportBtn,
    importBtn,
    importInput,
  );

  const cableGroup = el('div', 'ms20-topbar__group');
  const cablesBtn = el('button', 'ms20-tb-btn', 'CABLES');
  cablesBtn.type = 'button';
  cablesBtn.setAttribute('aria-pressed', 'true');
  cablesBtn.addEventListener('click', () => {
    cablesVisible = !cablesVisible;
    cablesBtn.setAttribute('aria-pressed', cablesVisible ? 'true' : 'false');
    patchOverlay.setVisible(cablesVisible);
  });

  const clearBtn = el('button', 'ms20-tb-btn', 'CLEAR');
  clearBtn.type = 'button';
  clearBtn.addEventListener('click', () => {
    patchOverlay.clearAll();
    announce('All MS-20 patch cables removed');
  });

  const swatches = el('div', 'ms20-cable-swatches');
  swatches.setAttribute('role', 'group');
  swatches.setAttribute('aria-label', 'New MS-20 cable color');
  const swatchBtns: HTMLButtonElement[] = [];

  const setColorMode = (mode: string | 'auto', activeBtn: HTMLButtonElement): void => {
    patchOverlay.setColorMode(mode);
    for (const btn of swatchBtns) {
      btn.setAttribute('aria-pressed', btn === activeBtn ? 'true' : 'false');
    }
  };

  const autoSw = el('button', 'ms20-swatch', 'A');
  autoSw.type = 'button';
  autoSw.style.background =
    'conic-gradient(#f5a623, #e5484d, #e6e8ec, #2ec4b6, #8ac926, #4a90e2, #f5a623)';
  autoSw.style.fontSize = '0.5rem';
  autoSw.style.fontWeight = '800';
  autoSw.style.color = '#141518';
  autoSw.setAttribute('aria-label', 'Auto cable color');
  autoSw.setAttribute('aria-pressed', 'true');
  autoSw.addEventListener('click', () => setColorMode('auto', autoSw));
  swatchBtns.push(autoSw);
  swatches.appendChild(autoSw);

  for (const col of MS20_CABLE_COLORS) {
    const sw = el('button', 'ms20-swatch');
    sw.type = 'button';
    sw.style.background = col.hex;
    sw.title = `${col.name} cable`;
    sw.setAttribute('aria-label', `${col.name} cable color`);
    sw.setAttribute('aria-pressed', 'false');
    sw.addEventListener('click', () => setColorMode(col.hex, sw));
    swatchBtns.push(sw);
    swatches.appendChild(sw);
  }
  cableGroup.append(cablesBtn, clearBtn, swatches);

  const utilGroup = el('div', 'ms20-topbar__group ms20-topbar__group--end');
  const finishLabel = el('label', 'ms20-topbar__label', 'FINISH');
  finishLabel.htmlFor = 'ms20-theme-select';
  const finishSelect = el('select', 'ms20-tb-select');
  finishSelect.id = 'ms20-theme-select';
  for (const [val, label] of [
    ['black', 'Classic Black'],
    ['khaki', 'FS Khaki Green'],
    ['white', 'FS White'],
  ] as const) {
    const opt = document.createElement('option');
    opt.value = val;
    opt.textContent = label;
    finishSelect.appendChild(opt);
  }
  finishSelect.value = initialTheme;
  finishSelect.addEventListener('change', () => {
    const val = finishSelect.value;
    if (val === 'black' || val === 'khaki' || val === 'white') {
      root.dataset.ms20Theme = val;
      saveStoredTheme(val);
      patchOverlay.refreshLayout();
      if (scopeVisible) drawScope();
    }
  });

  const scopeToggleBtn = el('button', 'ms20-tb-btn', 'SCOPE');
  scopeToggleBtn.type = 'button';
  scopeToggleBtn.setAttribute('aria-pressed', 'true');
  scopeToggleBtn.addEventListener('click', () => {
    scopeVisible = !scopeVisible;
    scopeBar.hidden = !scopeVisible;
    scopeToggleBtn.setAttribute('aria-pressed', scopeVisible ? 'true' : 'false');
    setScopeActive(scopeVisible && audio.isRunning());
    patchOverlay.refreshLayout();
  });

  const guideBtn = el('button', 'ms20-tb-btn', 'MANUAL & MAP');
  guideBtn.type = 'button';
  guideBtn.addEventListener('click', () => docsDialog.showModal());

  utilGroup.append(finishLabel, finishSelect, scopeToggleBtn, guideBtn);
  topbar.append(brand, audioGroup, presetGroup, cableGroup, utilGroup);

  // --- Main Chassis & Keyboard ---
  const main = el('main');
  const rackScroll = el('div', 'ms20-rack-scroll');
  const chassis = el('div', 'ms20-chassis');
  chassis.append(panel.root, keyboard.root);
  rackScroll.appendChild(chassis);
  main.appendChild(rackScroll);

  root.append(topbar, scopeBar, presetInfo, main, statusLive, docsDialog, saveDialog);
  container.appendChild(root);

  const unsubTelemetry = audio.onTelemetry((frame) => {
    panel.updateTelemetry(frame);
    meterPeakFill.style.setProperty('--ms20-meter-val', Math.min(1, frame.peak).toFixed(3));
  });

  const midi = new MidiController({
    onNoteOn: (midiNote, vel) => dispatchNoteOn(midiNote, vel),
    onNoteOff: (midiNote) => dispatchNoteOff(midiNote),
    onPitchBend: (bipolar) => {
      currentParams.kbdWheel = bipolar;
      keyboard.setParamUI('kbdWheel', bipolar);
      audio.setParam('kbdWheel', bipolar);
    },
    onModWheel: (norm) => {
      currentParams.kbdWheel = norm;
      keyboard.setParamUI('kbdWheel', norm);
      audio.setParam('kbdWheel', norm);
    },
    onSustain: (down) => {
      sustainPedalDown = down;
      if (!down && !holdEnabled) {
        for (const midiNote of sustainedNotes) {
          if (!heldInputNotes.has(midiNote)) {
            audio.noteOff(midiNote);
            keyboard.setPressedNote(midiNote, false);
          }
        }
        sustainedNotes.clear();
      }
    },
    onStatusChange: (status) => {
      keyboard.setMidiStatus(status.label, status.connected);
    },
  });
  void midi.init();

  rebuildPresetSelect();
  const initialPreset = MS20_FACTORY_PRESETS[0];
  if (initialPreset) applyPreset(initialPreset);
  drawScope();
  requestAnimationFrame(() => patchOverlay.refreshLayout());

  const handleBeforeUnload = (): void => {
    dispose();
  };
  window.addEventListener('beforeunload', handleBeforeUnload);

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    window.removeEventListener('beforeunload', handleBeforeUnload);
    setScopeActive(false);
    unsubTelemetry();
    arpeggiator.dispose();
    midi.dispose();
    patchOverlay.destroy();
    keyboard.destroy();
    void audio.dispose();
    root.remove();
  };

  return { dispose };
}
