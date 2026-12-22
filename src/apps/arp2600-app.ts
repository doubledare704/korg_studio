import '../synths/arp2600/styles/themes.css';
import '../synths/arp2600/styles/controls.css';
import '../synths/arp2600/styles/layout.css';

import { Arp2600AudioEngine } from '../synths/arp2600/audio/audio-engine.ts';
import { MidiController, midiNormToBpm } from '../audio/midi.ts';
import { MidiSectionPager, mapMidiNormToSpec } from '../audio/midi-pager.ts';
import { ARP2600_MIDI_PAGES } from '../synths/arp2600/shared/midi-pages.ts';
import { FACTORY_PRESETS, type ArpPreset } from '../synths/arp2600/presets/factory-presets.ts';
import {
  deleteUserPatch,
  loadUserPatches,
  parsePatchJson,
  saveUserPatch,
  serializePatch,
} from '../synths/arp2600/presets/storage.ts';
import {
  PARAM_BY_ID,
  createDefaultParams,
  type ParamId,
  type ParamState,
} from '../synths/arp2600/shared/params.ts';
import { CABLE_COLORS, type PatchCable } from '../synths/arp2600/shared/patch-spec.ts';
import { createDocsDialog } from '../synths/arp2600/ui/docs-dialog.ts';
import { KeyboardUI } from '../synths/arp2600/ui/keyboard-ui.ts';
import { buildSynthPanel } from '../synths/arp2600/ui/panel-layout.ts';
import { PatchOverlay } from '../synths/arp2600/ui/patch-overlay.ts';
import { ScopeCanvas } from '../synths/arp2600/ui/scope-canvas.ts';
import { createCableSwatches } from './shared/cable-swatches.ts';
import { createMidiPageHighlighter } from './shared/midi-page-ui.ts';
import { createNoteRouter } from './shared/note-router.ts';
import { createPresetController } from './shared/preset-controller.ts';
import { createAnnouncer, createThemeStore, el } from './shared/studio-utils.ts';
import type { MountedSynth } from './types.ts';

type ThemeId = 'classic' | 'grey' | 'blue';
const THEMES: readonly ThemeId[] = ['classic', 'grey', 'blue'];
const themeStore = createThemeStore<ThemeId>('arp2600_theme_v1', THEMES, 'classic');

function applyTheme(theme: ThemeId): void {
  document.documentElement.dataset.theme = theme;
  themeStore.save(theme);
}

export function mountArp2600(container: HTMLElement): MountedSynth {
  const initialTheme = themeStore.read();
  applyTheme(initialTheme);

  let disposed = false;
  let currentParams: ParamState = createDefaultParams();
  let currentCables: PatchCable[] = [];
  let cablesVisible = true;
  let scopeVisible = true;
  let micEnabled = false;

  const audio = new Arp2600AudioEngine();
  const docsDialog = createDocsDialog();
  const announcer = createAnnouncer();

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
        announcer.announce(`Audio start failed: ${message}`);
      });
  };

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
  const noteRouter = createNoteRouter({
    onBeforeNoteOn: ensureAudioRunning,
    onAudioNoteOn: (midi, velocity) => audio.noteOn(midi, velocity),
    onAudioNoteOff: (midi) => audio.noteOff(midi),
    onAudioAllNotesOff: () => audio.allNotesOff(),
    onVisualNoteChange: (midi, down) => keyboard.setPressedNote(midi, down),
    onArpStateChange: (mode, bpm, latched) => keyboard.setArpState(mode, bpm, latched),
    onHoldStateChange: (held) => keyboard.setHold(held),
  });

  const keyboard = new KeyboardUI({
    onNoteOn: (midi, velocity) => noteRouter.noteOn(midi, velocity),
    onNoteOff: (midi) => noteRouter.noteOff(midi),
    onParamChange: (id: ParamId, value: number) => {
      currentParams[id] = value;
      audio.setParam(id, value);
    },
    onArpModeChange: (mode) => noteRouter.setArpMode(mode),
    onArpBpmChange: (bpm) => noteRouter.setArpBpm(bpm),
    onArpLatchChange: (latched) => noteRouter.setArpLatch(latched),
    onHoldChange: (held) => noteRouter.setHold(held),
    onAllNotesOff: () => {
      noteRouter.releaseAll();
      audio.panic();
      announcer.announce('All notes stopped');
    },
  });

  // --- Oscilloscope (docked beside virtual keyboard) ---
  const scope = new ScopeCanvas((bufL, bufR) => {
    audio.getScopeData(bufL, bufR);
  });
  keyboard.root.appendChild(scope.root);

  // --- Preset Controller ---
  const presets = createPresetController<ArpPreset>({
    factoryPresets: FACTORY_PRESETS,
    factoryGroupLabel: 'Factory Patch Book (12)',
    fileExtension: '.arp2600.json',
    defaultExportName: 'Custom ARP 2600 Patch',
    defaultExportDescription: 'Custom semi-modular user patch',
    selectId: 'preset-select',
    importInputId: 'import-patch-file',
    saveDialog: {
      dialogClass: 'docs-dialog',
      title: 'Save User Patch',
      titleId: 'save-dialog-title',
      nameInputId: 'save-patch-name',
      notesInputId: 'save-patch-notes',
      namePlaceholder: 'e.g. Acid Bass 4012',
      notesPlaceholder: 'Optional description or performance tip',
    },
    loadUserPatches,
    saveUserPatch,
    deleteUserPatch,
    serializePatch,
    parsePatchJson,
    createUserPreset: (meta) => ({
      ...meta,
      patchTip: `${currentCables.length} cable(s) patched`,
      params: { ...currentParams },
      cables: currentCables.map((c) => ({ ...c })),
    }),
    createSnapshotPreset: (active) => ({
      id: active?.id ?? 'custom',
      name: active?.name ?? 'Custom ARP 2600 Patch',
      category: active?.category ?? 'User Patch',
      description: active?.description ?? 'Exported ARP 2600 patch',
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
  brand.append(brandRow, stripe, el('span', 'topbar__brand-sub', 'Semi-Modular · 4012 / 4072'));

  // Audio & Mic group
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
        announcer.announce('Audio paused');
      });
    } else {
      ensureAudioRunning();
      announcer.announce('Audio started');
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
        announcer.announce(
          'Microphone access unavailable or denied. Use Preamp TEST SRC (DRUM/PULSE) instead.',
        );
      } else if (ok) {
        powerBtn.setAttribute('aria-pressed', 'true');
        powerBtn.textContent = '● AUDIO ON';
        scope.setActive(scopeVisible);
        announcer.announce('Microphone connected to Preamp');
      }
    })();
  });
  audioGroup.append(powerBtn, micBtn);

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
    announcer.announce('All patch cables removed');
  });

  cableGroup.append(
    cablesToggleBtn,
    clearCablesBtn,
    createCableSwatches(CABLE_COLORS, (mode) => patchOverlay.setColorMode(mode)),
  );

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
    const val = themeSelect.value as ThemeId;
    if (THEMES.includes(val)) {
      applyTheme(val);
      patchOverlay.refreshLayout();
    }
  });

  const scopeToggleBtn = el('button', 'tb-btn', 'SCOPE');
  scopeToggleBtn.type = 'button';
  scopeToggleBtn.setAttribute('aria-pressed', 'true');
  scopeToggleBtn.addEventListener('click', () => {
    scopeVisible = !scopeVisible;
    scope.root.hidden = !scopeVisible;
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
  topbar.append(brand, audioGroup, presets.group, cableGroup, utilGroup);

  // --- Main Studio Rack (Tolex Flight Case) & Companion Keyboard ---
  const main = el('main', 'studio-main');
  const rackShell = el('div', 'rack-shell');
  const hwTop = el('div', 'case-hardware-top');
  hwTop.setAttribute('aria-hidden', 'true');
  hwTop.append(el('span', 'case-latch'), el('span', 'case-handle'), el('span', 'case-latch'));
  const caseBezel = el('div', 'case-bezel');
  const rackScroll = el('div', 'rack-scroll');
  rackScroll.appendChild(panel.root);
  caseBezel.appendChild(rackScroll);
  const caseFeet = el('div', 'case-feet');
  caseFeet.setAttribute('aria-hidden', 'true');
  caseFeet.append(el('span', 'case-foot'), el('span', 'case-foot'));
  rackShell.append(hwTop, caseBezel, caseFeet);
  main.append(rackShell, keyboard.root);

  const shell = el('div', 'app-shell');
  shell.append(
    topbar,
    presets.infoBar,
    main,
    announcer.element,
    docsDialog,
    presets.saveDialog,
  );
  container.appendChild(shell);

  // --- Live Telemetry Wiring ---
  const unsubTelemetry = audio.onTelemetry((frame) => {
    panel.updateTelemetry(frame);
    scope.updatePeaks(frame.peakL, frame.peakR);
  });

  // --- Web MIDI Integration (Notes, Wheels, Sustain, Tempo CC 21, Paged Knobs CC 22–28 & Arrows CC 104–107) ---
  const midiPageHighlighter = createMidiPageHighlighter<ParamId>({
    pageElements: panel.midiPages,
    getControlElement: (id) => panel.controls.get(id)?.element,
  });

  const midiPager = new MidiSectionPager<ParamId>({
    pages: ARP2600_MIDI_PAGES,
    initialPageId: 'preamp',
    onParamCc: (param, norm) => {
      const value = mapMidiNormToSpec(norm, PARAM_BY_ID[param]);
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
      currentParams.kbdPitchBend = bipolar;
      keyboard.setParamUI('kbdPitchBend', bipolar);
      audio.setParam('kbdPitchBend', bipolar);
    },
    onModWheel: (norm) => {
      currentParams.kbdLfoDepth = norm;
      keyboard.setParamUI('kbdLfoDepth', norm);
      audio.setParam('kbdLfoDepth', norm);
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
    shell.remove();
  };

  return { dispose };
}
