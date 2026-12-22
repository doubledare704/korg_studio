import '../synths/ms20/styles/ms20.css';

import { MidiController, midiNormToBpm } from '../audio/midi.ts';
import { MidiSectionPager, mapMidiNormToSpec } from '../audio/midi-pager.ts';
import { Ms20AudioEngine } from '../synths/ms20/audio/audio-engine.ts';
import { MS20_MIDI_PAGES } from '../synths/ms20/shared/midi-pages.ts';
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
  MS20_PARAM_BY_ID,
  createDefaultMs20Params,
  type Ms20ParamId,
  type Ms20ParamState,
} from '../synths/ms20/shared/params.ts';
import {
  MS20_CABLE_COLORS,
  type Ms20PatchCable,
} from '../synths/ms20/shared/patch-spec.ts';
import { createMs20DocsDialog } from '../synths/ms20/ui/docs-dialog.ts';
import { Ms20KeyboardUI } from '../synths/ms20/ui/keyboard-ui.ts';
import { buildMs20Panel } from '../synths/ms20/ui/panel-layout.ts';
import { Ms20PatchOverlay } from '../synths/ms20/ui/patch-overlay.ts';
import { Ms20ScopeBar } from '../synths/ms20/ui/scope-bar.ts';
import { createCableSwatches } from './shared/cable-swatches.ts';
import { createMidiPageHighlighter } from './shared/midi-page-ui.ts';
import { createNoteRouter } from './shared/note-router.ts';
import { createPresetController } from './shared/preset-controller.ts';
import { createAnnouncer, createThemeStore, el } from './shared/studio-utils.ts';
import type { MountedSynth } from './types.ts';

type Ms20ThemeId = 'black' | 'khaki' | 'white';
const MS20_THEMES: readonly Ms20ThemeId[] = ['black', 'khaki', 'white'];
const themeStore = createThemeStore<Ms20ThemeId>('ms20_theme_v1', MS20_THEMES, 'black');

export function mountMs20(container: HTMLElement): MountedSynth {
  const root = el('div', 'ms20-root');
  const initialTheme = themeStore.read();
  root.dataset.ms20Theme = initialTheme;

  let disposed = false;
  let currentParams: Ms20ParamState = createDefaultMs20Params();
  let currentCables: Ms20PatchCable[] = [];
  let cablesVisible = true;
  let scopeVisible = true;
  let micEnabled = false;

  const audio = new Ms20AudioEngine();
  const docsDialog = createMs20DocsDialog();
  const announcer = createAnnouncer('ms20-sr-only');
  const scope = new Ms20ScopeBar(root, (bufL, bufR) => {
    audio.getScopeData(bufL, bufR);
  });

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
        const message = err instanceof Error ? err.message : 'Unable to start audio';
        announcer.announce(`Audio start failed: ${message}`);
      });
  };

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

  // --- Note Routing (Keyboard / MIDI / Arpeggiator) ---
  const noteRouter = createNoteRouter({
    onBeforeNoteOn: ensureAudioRunning,
    onAudioNoteOn: (midi, velocity) => audio.noteOn(midi, velocity),
    onAudioNoteOff: (midi) => audio.noteOff(midi),
    onAudioAllNotesOff: () => audio.allNotesOff(),
    onVisualNoteChange: (midi, down) => keyboard.setPressedNote(midi, down),
    onArpStateChange: (mode, bpm, latched) => keyboard.setArpState(mode, bpm, latched),
    onHoldStateChange: (held) => keyboard.setHold(held),
    defaultVelocity: 0.9,
  });

  const keyboard = new Ms20KeyboardUI({
    onNoteOn: (midi, velocity) => noteRouter.noteOn(midi, velocity),
    onNoteOff: (midi) => noteRouter.noteOff(midi),
    onParamChange: (id: Ms20ParamId, value: number) => {
      currentParams[id] = value;
      audio.setParam(id, value);
    },
    onMomentary: (down) => {
      if (down) ensureAudioRunning();
      audio.setMomentary(down);
    },
    onArpModeChange: (mode) => noteRouter.setArpMode(mode),
    onArpBpmChange: (bpm) => noteRouter.setArpBpm(bpm),
    onArpLatchChange: (latched) => noteRouter.setArpLatch(latched),
    onHoldChange: (held) => noteRouter.setHold(held),
    onAllNotesOff: () => {
      noteRouter.releaseAll();
      audio.panic();
      announcer.announce('All MS-20 notes stopped');
    },
  });
  keyboard.root.appendChild(scope.root);

  // --- Preset Controller ---
  const presets = createPresetController<Ms20Preset>({
    factoryPresets: MS20_FACTORY_PRESETS,
    factoryGroupLabel: 'Factory Setting Sheet (12)',
    fileExtension: '.ms20.json',
    defaultExportName: 'Custom MS-20 Patch',
    defaultExportDescription: 'Custom MS-20 user patch',
    selectId: 'ms20-preset-select',
    importInputId: 'ms20-import-file',
    idPrefix: 'ms20-user',
    ui: {
      infoBarClass: 'ms20-topbar',
      groupClass: 'ms20-topbar__group',
      labelClass: 'ms20-topbar__label',
      selectClass: 'ms20-tb-select',
      buttonClass: 'ms20-tb-btn',
      hiddenClass: 'ms20-sr-only',
      textPrimaryVar: 'var(--ms20-text)',
      textAccentVar: 'var(--ms20-accent-text)',
      fontMonoVar: 'var(--ms20-font-mono)',
    },
    saveDialog: {
      dialogClass: 'ms20-dialog',
      title: 'Save MS-20 User Patch',
      titleId: 'ms20-save-dialog-title',
      nameInputId: 'ms20-save-name',
      notesInputId: 'ms20-save-notes',
      namePlaceholder: 'e.g. Korg-35 Acid Squelch',
      notesPlaceholder: 'Optional patch tip',
      buttonClass: 'ms20-tb-btn',
      confirmButtonClass: 'ms20-tb-btn ms20-tb-btn--power',
      cssVars: {
        borderStrong: 'var(--ms20-border-strong)',
        bgRecess: 'var(--ms20-recess)',
        textPrimary: 'var(--ms20-text)',
      },
    },
    loadUserPatches: loadMs20UserPatches,
    saveUserPatch: saveMs20UserPatch,
    deleteUserPatch: deleteMs20UserPatch,
    serializePatch: serializeMs20Patch,
    parsePatchJson: parseMs20PatchJson,
    createUserPreset: (meta) => ({
      ...meta,
      patchTip: `${currentCables.length} cable(s) patched`,
      params: { ...currentParams },
      cables: currentCables.map((c) => ({ ...c })),
    }),
    createSnapshotPreset: (active) => ({
      id: active?.id ?? 'custom',
      name: active?.name ?? 'Custom MS-20 Patch',
      category: active?.category ?? 'User Patch',
      description: active?.description ?? 'Exported MS-20 patch',
      patchTip: active?.patchTip ?? `${currentCables.length} cable(s)`,
      params: { ...currentParams },
      cables: currentCables.map((c) => ({ ...c })),
    }),
    onApplyPreset: (preset) => {
      currentParams = { ...preset.params };
      currentCables = preset.cables.map((c) => ({ ...c }));
      panel.setAllParamsUI(currentParams);
      for (const [id] of keyboard.controls) {
        keyboard.setParamUI(id, currentParams[id]);
      }
      patchOverlay.setCables(currentCables);
      audio.setParams(currentParams);
      audio.setCables(currentCables);
    },
    onAnnounce: (msg) => announcer.announce(msg),
  });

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
        scope.setActive(false);
        announcer.announce('Audio paused');
      });
    } else {
      ensureAudioRunning();
      announcer.announce('MS-20 audio started');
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
        announcer.announce('Microphone unavailable or denied. Use ESP INPUT SRC (DRUM / VOICE) instead.');
      } else if (ok) {
        powerBtn.setAttribute('aria-pressed', 'true');
        powerBtn.textContent = '● AUDIO ON';
        scope.setActive(scopeVisible);
        announcer.announce('Microphone connected to ESP SIG IN');
      }
    })();
  });
  audioGroup.append(powerBtn, micBtn);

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
    announcer.announce('All MS-20 patch cables removed');
  });

  cableGroup.append(
    cablesBtn,
    clearBtn,
    createCableSwatches(
      MS20_CABLE_COLORS,
      (mode) => patchOverlay.setColorMode(mode),
      'ms20-swatch',
      'ms20-cable-swatches',
    ),
  );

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
    const val = finishSelect.value as Ms20ThemeId;
    if (MS20_THEMES.includes(val)) {
      root.dataset.ms20Theme = val;
      themeStore.save(val);
      patchOverlay.refreshLayout();
      if (scopeVisible) scope.renderOnce();
    }
  });

  const scopeToggleBtn = el('button', 'ms20-tb-btn', 'SCOPE');
  scopeToggleBtn.type = 'button';
  scopeToggleBtn.setAttribute('aria-pressed', 'true');
  scopeToggleBtn.addEventListener('click', () => {
    scopeVisible = !scopeVisible;
    scope.root.hidden = !scopeVisible;
    scopeToggleBtn.setAttribute('aria-pressed', scopeVisible ? 'true' : 'false');
    scope.setActive(scopeVisible && audio.isRunning());
    patchOverlay.refreshLayout();
  });

  const guideBtn = el('button', 'ms20-tb-btn', 'MANUAL & MAP');
  guideBtn.type = 'button';
  guideBtn.addEventListener('click', () => docsDialog.showModal());

  utilGroup.append(finishLabel, finishSelect, scopeToggleBtn, guideBtn);
  topbar.append(brand, audioGroup, presets.group, cableGroup, utilGroup);

  // --- Main Chassis & Keyboard ---
  const main = el('main');
  const rackScroll = el('div', 'ms20-rack-scroll');
  const chassis = el('div', 'ms20-chassis');
  chassis.append(panel.root, keyboard.root);
  rackScroll.appendChild(chassis);
  main.appendChild(rackScroll);

  root.append(topbar, presets.infoBar, main, announcer.element, docsDialog, presets.saveDialog);
  container.appendChild(root);

  // --- Live Telemetry Wiring ---
  const unsubTelemetry = audio.onTelemetry((frame) => {
    panel.updateTelemetry(frame);
    scope.updatePeak(frame.peak);
  });

  // --- Web MIDI Integration (Notes, Wheel, Sustain, Tempo CC 21, Paged Knobs CC 22–28 & Arrows CC 104–107) ---
  const midiPageHighlighter = createMidiPageHighlighter<Ms20ParamId>({
    pageElements: panel.midiPages,
    getControlElement: (id) => panel.controls.get(id)?.element,
  });

  const midiPager = new MidiSectionPager<Ms20ParamId>({
    pages: MS20_MIDI_PAGES,
    initialPageId: 'master',
    onParamCc: (param, norm) => {
      const value = mapMidiNormToSpec(norm, MS20_PARAM_BY_ID[param]);
      currentParams[param] = value;
      panel.setParamUI(param, value);
      audio.setParam(param, value);
    },
    onPageChange: (snap) => {
      midiPageHighlighter.applyPage(snap, true);
      announcer.announce(`MIDI page: ${snap.badgeText}`);
    },
    onActivity: (snap) => {
      midiPageHighlighter.pulse(snap);
    },
  });
  midiPageHighlighter.applyPage(midiPager.getSnapshot(), false);

  const midi = new MidiController({
    onNoteOn: (midiNote, vel) => noteRouter.noteOn(midiNote, vel),
    onNoteOff: (midiNote) => noteRouter.noteOff(midiNote),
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
    onSustain: (down) => noteRouter.setSustain(down),
    onTempo: (norm) => {
      noteRouter.setArpBpm(midiNormToBpm(norm, 40, 240));
    },
    onControlChange: (cc, value) => {
      midiPager.handleControlChange(cc, value);
    },
    onStatusChange: (status) => {
      keyboard.setMidiStatus(status.label, status.connected);
      midiPageHighlighter.setMidiConnected(status.connected);
    },
  });
  void midi.init();

  // Initialize first factory preset & layout measurements
  presets.initialize();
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
    noteRouter.dispose();
    midiPageHighlighter.dispose();
    midi.dispose();
    patchOverlay.destroy();
    keyboard.destroy();
    scope.destroy();
    void audio.dispose();
    root.remove();
  };

  return { dispose };
}
