import '../styles/themes.css';
import '../styles/controls.css';
import '../styles/layout.css';

import { Arp2600AudioEngine } from '../audio/audio-engine.ts';
import { Arpeggiator } from '../audio/arpeggiator.ts';
import { MidiController } from '../audio/midi.ts';
import { FACTORY_PRESETS, type ArpPreset } from '../presets/factory-presets.ts';
import {
  deleteUserPatch,
  loadUserPatches,
  parsePatchJson,
  saveUserPatch,
  serializePatch,
} from '../presets/storage.ts';
import type { ArpMode } from '../shared/messages.ts';
import { createDefaultParams, type ParamId, type ParamState } from '../shared/params.ts';
import { CABLE_COLORS, type PatchCable } from '../shared/patch-spec.ts';
import { createDocsDialog } from '../ui/docs-dialog.ts';
import { KeyboardUI } from '../ui/keyboard-ui.ts';
import { buildSynthPanel } from '../ui/panel-layout.ts';
import { PatchOverlay } from '../ui/patch-overlay.ts';
import { ScopeCanvas } from '../ui/scope-canvas.ts';
import type { MountedSynth } from './types.ts';

type ThemeId = 'classic' | 'grey' | 'blue';
const THEME_STORAGE_KEY = 'arp2600_theme_v1';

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

function readStoredTheme(): ThemeId {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'classic' || raw === 'grey' || raw === 'blue') return raw;
  } catch {
    // Ignore storage restriction.
  }
  return 'classic';
}

function saveStoredTheme(theme: ThemeId): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage restriction.
  }
}

function applyTheme(theme: ThemeId): void {
  document.documentElement.dataset.theme = theme;
  saveStoredTheme(theme);
}

function slugify(name: string): string {
  const clean = name
    .toLowerCase()
    .trim()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-+|-+$/g, '');
  return clean || 'user-patch';
}

export function mountArp2600(container: HTMLElement): MountedSynth {
  const initialTheme = readStoredTheme();
  applyTheme(initialTheme);

  let disposed = false;
  let currentParams: ParamState = createDefaultParams();
  let currentCables: PatchCable[] = [];
  let userPatches: ArpPreset[] = loadUserPatches();
  let activePresetId = FACTORY_PRESETS[0]?.id ?? 'init';
  let cablesVisible = true;
  let scopeVisible = true;
  let micEnabled = false;
  let holdEnabled = false;
  let arpMode: ArpMode = 'off';
  const heldInputNotes = new Set<number>();
  const sustainedNotes = new Set<number>();
  let sustainPedalDown = false;

  const audio = new Arp2600AudioEngine();
  const docsDialog = createDocsDialog();

  const statusLive = el('div', 'visually-hidden');
  statusLive.setAttribute('role', 'status');
  statusLive.setAttribute('aria-live', 'polite');
  const announce = (msg: string): void => {
    statusLive.textContent = '';
    requestAnimationFrame(() => {
      statusLive.textContent = msg;
    });
  };

  const ensureAudioRunning = (): void => {
    if (audio.isRunning() || disposed) return;
    void audio
      .start()
      .then(() => {
        if (disposed) return;
        powerBtn.setAttribute('aria-pressed', 'true');
        powerBtn.textContent = '● AUDIO ON';
        scope.setActive(scopeVisible);
      })
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : 'Unable to start audio context';
        announce(`Audio start failed: ${message}`);
      });
  };

  const shell = el('div', 'app-shell');

  // --- Preset Info Bar ---
  const presetInfo = el('div', 'topbar');
  presetInfo.style.paddingBlock = '5px';
  presetInfo.style.gap = '8px 16px';
  presetInfo.style.fontSize = '0.72rem';
  const presetCatBadge = el('span', 'topbar__label');
  const presetDescEl = el('span');
  presetDescEl.style.color = 'var(--text-primary)';
  const presetTipEl = el('span');
  presetTipEl.style.color = 'var(--text-accent)';
  presetTipEl.style.fontFamily = 'var(--font-mono)';
  presetTipEl.style.marginInlineStart = 'auto';
  presetInfo.append(presetCatBadge, presetDescEl, presetTipEl);

  // --- Save Patch Dialog (native modal <dialog>) ---
  const saveDialog = el('dialog', 'docs-dialog');
  saveDialog.style.maxInlineSize = '420px';
  saveDialog.setAttribute('aria-labelledby', 'save-dialog-title');
  const saveForm = el('form');
  saveForm.method = 'dialog';
  saveForm.style.display = 'flex';
  saveForm.style.flexDirection = 'column';
  saveForm.style.gap = '12px';
  saveForm.style.padding = '18px';
  const saveTitle = el('h2', undefined, 'Save User Patch');
  saveTitle.id = 'save-dialog-title';
  saveTitle.style.margin = '0';
  saveTitle.style.fontSize = '1rem';
  const saveNameLabel = el('label', undefined, 'Patch name');
  saveNameLabel.htmlFor = 'save-patch-name';
  saveNameLabel.style.fontSize = '0.8rem';
  const saveNameInput = el('input');
  saveNameInput.id = 'save-patch-name';
  saveNameInput.type = 'text';
  saveNameInput.required = true;
  saveNameInput.maxLength = 60;
  saveNameInput.placeholder = 'e.g. Acid Bass 4012';
  saveNameInput.style.padding = '7px 10px';
  saveNameInput.style.borderRadius = '4px';
  saveNameInput.style.border = '1px solid var(--border-strong)';
  saveNameInput.style.background = 'var(--bg-recess)';
  saveNameInput.style.color = 'var(--text-primary)';
  const saveTipLabel = el('label', undefined, 'Notes (optional)');
  saveTipLabel.htmlFor = 'save-patch-notes';
  saveTipLabel.style.fontSize = '0.8rem';
  const saveTipInput = el('input');
  saveTipInput.id = 'save-patch-notes';
  saveTipInput.type = 'text';
  saveTipInput.maxLength = 140;
  saveTipInput.placeholder = 'Optional description or performance tip';
  saveTipInput.style.padding = '7px 10px';
  saveTipInput.style.borderRadius = '4px';
  saveTipInput.style.border = '1px solid var(--border-strong)';
  saveTipInput.style.background = 'var(--bg-recess)';
  saveTipInput.style.color = 'var(--text-primary)';
  const saveActions = el('div');
  saveActions.style.display = 'flex';
  saveActions.style.justifyContent = 'flex-end';
  saveActions.style.gap = '8px';
  const saveCancelBtn = el('button', 'tb-btn', 'Cancel');
  saveCancelBtn.type = 'button';
  saveCancelBtn.addEventListener('click', () => saveDialog.close());
  const saveConfirmBtn = el('button', 'tb-btn tb-btn--power', 'Save Patch');
  saveConfirmBtn.type = 'submit';
  saveConfirmBtn.setAttribute('aria-pressed', 'true');
  saveActions.append(saveCancelBtn, saveConfirmBtn);
  saveForm.append(saveTitle, saveNameLabel, saveNameInput, saveTipLabel, saveTipInput, saveActions);
  saveDialog.appendChild(saveForm);

  // --- Synth Panel & Patch Overlay ---
  let patchOverlay!: PatchOverlay;
  const panel = buildSynthPanel({
    onParamChange: (id, value) => {
      currentParams[id] = value;
      audio.setParam(id, value);
    },
    onManualGate: (down) => {
      if (down) ensureAudioRunning();
      audio.setManualGate(down);
    },
    onJackPointerDown: (id, ev) => {
      patchOverlay.handleJackPointerDown(id, ev);
    },
    onJackClick: (id) => {
      patchOverlay.handleJackClick(id);
    },
  });

  patchOverlay = new PatchOverlay(panel.patchLayerHost, panel.jacks);
  patchOverlay.onChange((cables) => {
    currentCables = cables.map((c) => ({ ...c }));
    audio.setCables(currentCables);
  });

  // --- Note Routing (Keyboard / MIDI / Arpeggiator) ---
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

  const keyboard = new KeyboardUI({
    onNoteOn: dispatchNoteOn,
    onNoteOff: dispatchNoteOff,
    onParamChange: (id: ParamId, value: number) => {
      currentParams[id] = value;
      audio.setParam(id, value);
    },
    onArpModeChange: (mode) => {
      if (arpMode !== mode) {
        if (mode === 'off') {
          arpeggiator.clear();
        } else if (arpMode === 'off') {
          for (const midi of heldInputNotes) {
            audio.noteOff(midi);
            keyboard.setPressedNote(midi, false);
            arpeggiator.noteOn(midi, 0.88);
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
      announce('All notes stopped');
    },
  });

  // --- Oscilloscope ---
  const scope = new ScopeCanvas((bufL, bufR) => {
    audio.getScopeData(bufL, bufR);
  });
  const scopeBar = el('div', 'scope-bar');
  scopeBar.appendChild(scope.root);

  // --- Preset Loading ---
  const getAllPresets = (): ArpPreset[] => [...FACTORY_PRESETS, ...userPatches];

  const rebuildPresetSelect = (): void => {
    presetSelect.innerHTML = '';
    const factoryGroup = document.createElement('optgroup');
    factoryGroup.label = 'Factory Patch Book (12)';
    for (const p of FACTORY_PRESETS) {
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

  const applyPreset = (preset: ArpPreset): void => {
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
    announce(`Loaded patch ${preset.name}`);
  };

  // --- Top Toolbar ---
  const topbar = el('header', 'topbar');

  const brand = el('div', 'topbar__brand');
  const brandRow = el('div', 'topbar__brand-row');
  brandRow.append(
    el('span', 'topbar__brand-korg', 'KORG'),
    el('h1', 'topbar__brand-title', 'ARP 2600'),
  );
  const stripe = el('div', 'topbar__stripe');
  stripe.setAttribute('aria-hidden', 'true');
  brand.append(
    brandRow,
    stripe,
    el('span', 'topbar__brand-sub', 'Semi-Modular · 4012 / 4072'),
  );

  // Power & Mic group
  const audioGroup = el('div', 'topbar__group');
  const powerBtn = el('button', 'tb-btn tb-btn--power', '⏻ START AUDIO');
  powerBtn.type = 'button';
  powerBtn.setAttribute('aria-pressed', 'false');
  powerBtn.addEventListener('click', () => {
    if (audio.isRunning()) {
      void audio.suspend().then(() => {
        powerBtn.setAttribute('aria-pressed', 'false');
        powerBtn.textContent = '⏻ START AUDIO';
        scope.setActive(false);
        announce('Audio paused');
      });
    } else {
      ensureAudioRunning();
      announce('Audio started');
    }
  });

  const micBtn = el('button', 'tb-btn', 'MIC IN');
  micBtn.type = 'button';
  micBtn.setAttribute('aria-pressed', 'false');
  micBtn.title = 'Enable microphone/line input into the Preamp & Envelope Follower';
  micBtn.addEventListener('click', () => {
    void (async () => {
      const target = !micEnabled;
      const ok = await audio.setMicEnabled(target);
      micEnabled = ok;
      micBtn.setAttribute('aria-pressed', ok ? 'true' : 'false');
      if (target && !ok) {
        announce('Microphone access unavailable or denied. Use Preamp TEST SRC (DRUM/PULSE) instead.');
      } else if (ok) {
        powerBtn.setAttribute('aria-pressed', 'true');
        powerBtn.textContent = '● AUDIO ON';
        scope.setActive(scopeVisible);
        announce('Microphone connected to Preamp');
      }
    })();
  });
  audioGroup.append(powerBtn, micBtn);

  // Preset group
  const presetGroup = el('div', 'topbar__group');
  const presetLabel = el('label', 'topbar__label', 'PATCH');
  presetLabel.htmlFor = 'preset-select';
  const presetSelect = el('select', 'tb-select');
  presetSelect.id = 'preset-select';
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

  const prevPresetBtn = el('button', 'tb-btn', '◀');
  prevPresetBtn.type = 'button';
  prevPresetBtn.setAttribute('aria-label', 'Previous patch');
  prevPresetBtn.addEventListener('click', () => stepPreset(-1));

  const nextPresetBtn = el('button', 'tb-btn', '▶');
  nextPresetBtn.type = 'button';
  nextPresetBtn.setAttribute('aria-label', 'Next patch');
  nextPresetBtn.addEventListener('click', () => stepPreset(1));

  const savePresetBtn = el('button', 'tb-btn', 'SAVE');
  savePresetBtn.type = 'button';
  savePresetBtn.addEventListener('click', () => {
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
    const patch: ArpPreset = {
      id: `user-${slugify(name)}-${Date.now().toString(36)}`,
      name,
      category: 'User Patch',
      description: tip || 'Custom semi-modular user patch',
      patchTip: `${currentCables.length} cable(s) patched`,
      params: { ...currentParams },
      cables: currentCables.map((c) => ({ ...c })),
    };
    userPatches = saveUserPatch(patch);
    activePresetId = patch.id;
    rebuildPresetSelect();
    applyPreset(patch);
    saveDialog.close();
  });

  const deletePresetBtn = el('button', 'tb-btn', 'DEL');
  deletePresetBtn.type = 'button';
  deletePresetBtn.hidden = true;
  deletePresetBtn.setAttribute('aria-label', 'Delete selected user patch');
  deletePresetBtn.addEventListener('click', () => {
    userPatches = deleteUserPatch(activePresetId);
    const fallback = FACTORY_PRESETS[0];
    rebuildPresetSelect();
    if (fallback) applyPreset(fallback);
    announce('User patch deleted');
  });

  const exportBtn = el('button', 'tb-btn', 'EXPORT');
  exportBtn.type = 'button';
  exportBtn.title = 'Download current patch as JSON';
  exportBtn.addEventListener('click', () => {
    const active = getAllPresets().find((p) => p.id === activePresetId);
    const snapshot: ArpPreset = {
      id: active?.id ?? 'custom',
      name: active?.name ?? 'Custom ARP 2600 Patch',
      category: active?.category ?? 'User Patch',
      description: active?.description ?? 'Exported ARP 2600 patch',
      patchTip: active?.patchTip ?? `${currentCables.length} cable(s)`,
      params: { ...currentParams },
      cables: currentCables.map((c) => ({ ...c })),
    };
    const json = serializePatch(snapshot);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${slugify(snapshot.name)}.arp2600.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    announce('Patch exported as JSON');
  });

  const importInput = el('input', 'visually-hidden');
  importInput.type = 'file';
  importInput.accept = '.json,application/json';
  importInput.id = 'import-patch-file';
  const importBtn = el('button', 'tb-btn', 'IMPORT');
  importBtn.type = 'button';
  importBtn.title = 'Import a JSON patch file';
  importBtn.addEventListener('click', () => importInput.click());
  importInput.addEventListener('change', () => {
    const file = importInput.files?.[0];
    if (!file) return;
    void file.text().then((text) => {
      const parsed = parsePatchJson(text);
      importInput.value = '';
      if (!parsed.ok) {
        announce(`Import failed: ${parsed.error}`);
        presetTipEl.textContent = `IMPORT ERROR: ${parsed.error}`;
        return;
      }
      userPatches = saveUserPatch(parsed.preset);
      activePresetId = parsed.preset.id;
      rebuildPresetSelect();
      applyPreset(parsed.preset);
    });
  });

  presetGroup.append(
    presetLabel,
    prevPresetBtn,
    presetSelect,
    nextPresetBtn,
    savePresetBtn,
    deletePresetBtn,
    exportBtn,
    importBtn,
    importInput,
  );

  // Patch Cable group
  const cableGroup = el('div', 'topbar__group');
  const cablesToggleBtn = el('button', 'tb-btn', 'CABLES');
  cablesToggleBtn.type = 'button';
  cablesToggleBtn.setAttribute('aria-pressed', 'true');
  cablesToggleBtn.addEventListener('click', () => {
    cablesVisible = !cablesVisible;
    cablesToggleBtn.setAttribute('aria-pressed', cablesVisible ? 'true' : 'false');
    patchOverlay.setVisible(cablesVisible);
  });

  const clearCablesBtn = el('button', 'tb-btn', 'CLEAR');
  clearCablesBtn.type = 'button';
  clearCablesBtn.title = 'Unplug all patch cables (returns to internal normalled routing)';
  clearCablesBtn.addEventListener('click', () => {
    patchOverlay.clearAll();
    announce('All patch cables removed');
  });

  const swatches = el('div', 'cable-swatches');
  swatches.setAttribute('role', 'group');
  swatches.setAttribute('aria-label', 'New cable color');
  const swatchBtns: HTMLButtonElement[] = [];

  const setCableColorMode = (mode: string | 'auto', activeBtn: HTMLButtonElement): void => {
    patchOverlay.setColorMode(mode);
    for (const btn of swatchBtns) {
      btn.setAttribute('aria-pressed', btn === activeBtn ? 'true' : 'false');
    }
  };

  const autoSwatch = el('button', 'cable-swatch cable-swatch--auto', 'A');
  autoSwatch.type = 'button';
  autoSwatch.title = 'Auto-cycle cable colors';
  autoSwatch.setAttribute('aria-label', 'Auto cable color');
  autoSwatch.setAttribute('aria-pressed', 'true');
  autoSwatch.addEventListener('click', () => setCableColorMode('auto', autoSwatch));
  swatchBtns.push(autoSwatch);
  swatches.appendChild(autoSwatch);

  for (const col of CABLE_COLORS) {
    const sw = el('button', 'cable-swatch');
    sw.type = 'button';
    sw.style.setProperty('--swatch-color', col.hex);
    sw.title = `${col.name} cable`;
    sw.setAttribute('aria-label', `${col.name} cable color`);
    sw.setAttribute('aria-pressed', 'false');
    sw.addEventListener('click', () => setCableColorMode(col.hex, sw));
    swatchBtns.push(sw);
    swatches.appendChild(sw);
  }

  cableGroup.append(cablesToggleBtn, clearCablesBtn, swatches);

  // Right utility group (Theme, Scope, Guide)
  const utilGroup = el('div', 'topbar__group topbar__group--end');
  const themeLabel = el('label', 'topbar__label', 'PANEL');
  themeLabel.htmlFor = 'theme-select';
  const themeSelect = el('select', 'tb-select');
  themeSelect.id = 'theme-select';
  for (const [val, label] of [
    ['classic', 'Classic Orange'],
    ['grey', 'Grey Meanie'],
    ['blue', 'Blue Marvin'],
  ] as const) {
    const opt = document.createElement('option');
    opt.value = val;
    opt.textContent = label;
    themeSelect.appendChild(opt);
  }
  themeSelect.value = initialTheme;
  themeSelect.addEventListener('change', () => {
    const val = themeSelect.value;
    if (val === 'classic' || val === 'grey' || val === 'blue') {
      applyTheme(val);
      patchOverlay.refreshLayout();
    }
  });

  const scopeToggleBtn = el('button', 'tb-btn', 'SCOPE');
  scopeToggleBtn.type = 'button';
  scopeToggleBtn.setAttribute('aria-pressed', 'true');
  scopeToggleBtn.addEventListener('click', () => {
    scopeVisible = !scopeVisible;
    scopeBar.hidden = !scopeVisible;
    scopeToggleBtn.setAttribute('aria-pressed', scopeVisible ? 'true' : 'false');
    scope.setActive(scopeVisible && audio.isRunning());
    patchOverlay.refreshLayout();
  });

  const guideBtn = el('button', 'tb-btn', 'MANUAL & MAP');
  guideBtn.type = 'button';
  guideBtn.addEventListener('click', () => {
    docsDialog.showModal();
  });

  utilGroup.append(themeLabel, themeSelect, scopeToggleBtn, guideBtn);

  topbar.append(brand, audioGroup, presetGroup, cableGroup, utilGroup);

  // --- Main Studio Rack & Companion Keyboard ---
  const main = el('main', 'studio-main');
  const rackShell = el('div', 'rack-shell');
  const hwTop = el('div', 'case-hardware-top');
  hwTop.setAttribute('aria-hidden', 'true');
  hwTop.append(
    el('span', 'case-latch'),
    el('span', 'case-handle'),
    el('span', 'case-latch'),
  );
  const caseBezel = el('div', 'case-bezel');
  const rackScroll = el('div', 'rack-scroll');
  rackScroll.appendChild(panel.root);
  caseBezel.appendChild(rackScroll);
  const caseFeet = el('div', 'case-feet');
  caseFeet.setAttribute('aria-hidden', 'true');
  caseFeet.append(el('span', 'case-foot'), el('span', 'case-foot'));
  rackShell.append(hwTop, caseBezel, caseFeet);
  main.append(rackShell, keyboard.root);

  shell.append(topbar, scopeBar, presetInfo, main, statusLive, docsDialog, saveDialog);
  container.appendChild(shell);

  // --- Live Telemetry Wiring ---
  const unsubTelemetry = audio.onTelemetry((frame) => {
    panel.updateTelemetry(frame);
    scope.updatePeaks(frame.peakL, frame.peakR);
  });

  // --- Web MIDI Integration ---
  const midi = new MidiController({
    onNoteOn: (midiNote, vel) => dispatchNoteOn(midiNote, vel),
    onNoteOff: (midiNote) => dispatchNoteOff(midiNote),
    onPitchBend: (bipolar) => {
      currentParams.kbdPitchBend = bipolar;
      keyboard.setParamUI('kbdPitchBend', bipolar);
      audio.setParam('kbdPitchBend', bipolar);
    },
    onModWheel: (norm) => {
      currentParams.kbdLfoDepth = norm;
      keyboard.setParamUI('kbdLfoDepth', norm);
      audio.setParam('kbdLfoDepth', norm);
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

  // Initialize first factory preset & layout measurements
  rebuildPresetSelect();
  const initialPreset = FACTORY_PRESETS[0];
  if (initialPreset) {
    applyPreset(initialPreset);
  }
  scope.renderOnce();
  requestAnimationFrame(() => patchOverlay.refreshLayout());

  const handleBeforeUnload = (): void => {
    dispose();
  };
  window.addEventListener('beforeunload', handleBeforeUnload);

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    window.removeEventListener('beforeunload', handleBeforeUnload);
    unsubTelemetry();
    arpeggiator.dispose();
    midi.dispose();
    patchOverlay.destroy();
    keyboard.destroy();
    scope.destroy();
    void audio.dispose();
    shell.remove();
  };

  return { dispose };
}
