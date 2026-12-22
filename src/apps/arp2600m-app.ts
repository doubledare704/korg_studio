import '../synths/arp2600m/styles/arp2600m.css';

import { MidiController, midiNormToBpm } from '../audio/midi.ts';
import { MidiSectionPager, mapMidiNormToSpec } from '../audio/midi-pager.ts';
import { ARP2600M_MIDI_PAGES } from '../synths/arp2600m/shared/midi-pages.ts';
import { Arp2600mAudioEngine } from '../synths/arp2600m/audio/audio-engine.ts';
import {
  ARP2600M_FACTORY_PRESETS,
  type Arp2600mPreset,
} from '../synths/arp2600m/presets/factory-presets.ts';
import {
  deleteArp2600mUserPatch,
  loadArp2600mUserPatches,
  parseArp2600mPatchJson,
  saveArp2600mUserPatch,
  serializeArp2600mPatch,
} from '../synths/arp2600m/presets/storage.ts';
import {
  PARAM_BY_ID,
  createDefaultArp2600mParams,
  type Arp2600mParamId,
  type Arp2600mParamState,
} from '../synths/arp2600m/shared/params.ts';
import {
  ARP2600M_CABLE_COLORS,
  type Arp2600mPatchCable,
} from '../synths/arp2600m/shared/patch-spec.ts';
import { createArp2600mDocsDialog } from '../synths/arp2600m/ui/docs-dialog.ts';
import { Arp2600mKeyboardUI } from '../synths/arp2600m/ui/keyboard-ui.ts';
import { buildArp2600mPanel } from '../synths/arp2600m/ui/panel-layout.ts';
import { Arp2600mPatchOverlay } from '../synths/arp2600m/ui/patch-overlay.ts';
import { Arp2600mScopeBar } from '../synths/arp2600m/ui/scope-bar.ts';
import { createCableSwatches } from './shared/cable-swatches.ts';
import { createMidiPageHighlighter } from './shared/midi-page-ui.ts';
import { createNoteRouter } from './shared/note-router.ts';
import { createPresetController } from './shared/preset-controller.ts';
import { createAnnouncer, createThemeStore, el } from './shared/studio-utils.ts';
import type { MountedSynth } from './types.ts';

type Arp2600mThemeId = 'navy' | 'marvin' | 'white';
const ARP2600M_THEMES: readonly Arp2600mThemeId[] = ['navy', 'marvin', 'white'];
const themeStore = createThemeStore<Arp2600mThemeId>('arp2600m_theme_v1', ARP2600M_THEMES, 'navy');

export function mountArp2600m(container: HTMLElement): MountedSynth {
  const root = el('div', 'arp2600m-root');
  const initialTheme = themeStore.read();
  root.dataset.arp2600mTheme = initialTheme;

  let disposed = false;
  let currentParams: Arp2600mParamState = createDefaultArp2600mParams();
  let currentCables: Arp2600mPatchCable[] = [];
  let cablesVisible = true;
  let scopeVisible = true;
  let micEnabled = false;

  const audio = new Arp2600mAudioEngine();
  const docsDialog = createArp2600mDocsDialog();
  const announcer = createAnnouncer('m2600-sr-only');
  const scope = new Arp2600mScopeBar(root, (bufL, bufR) => {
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
        const message = err instanceof Error ? err.message : 'Unable to start audio context';
        announcer.announce(`Audio start failed: ${message}`);
      });
  };

  // --- Synth Panel & Patch Overlay ---
  let patchOverlay!: Arp2600mPatchOverlay;
  const panel = buildArp2600mPanel({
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

  patchOverlay = new Arp2600mPatchOverlay(panel.patchLayerHost, panel.jacks);
  patchOverlay.onChange((cables) => {
    currentCables = cables.map((c) => ({ ...c }));
    audio.setCables(currentCables);
  });

  // --- Note Routing (Compact USB/MIDI Controller / Arpeggiator) ---
  const noteRouter = createNoteRouter({
    onBeforeNoteOn: ensureAudioRunning,
    onAudioNoteOn: (midi, velocity) => audio.noteOn(midi, velocity),
    onAudioNoteOff: (midi) => audio.noteOff(midi),
    onAudioAllNotesOff: () => audio.allNotesOff(),
    onVisualNoteChange: (midi, down) => keyboard.setPressedNote(midi, down),
    onArpStateChange: (mode, bpm, latched) => keyboard.setArpState(mode, bpm, latched),
    onHoldStateChange: (held) => keyboard.setHold(held),
  });

  const keyboard = new Arp2600mKeyboardUI({
    onNoteOn: (midi, velocity) => noteRouter.noteOn(midi, velocity),
    onNoteOff: (midi) => noteRouter.noteOff(midi),
    onParamChange: (id: Arp2600mParamId, value: number) => {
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
      announcer.announce('All ARP 2600 M notes stopped');
    },
  });
  keyboard.body.appendChild(scope.root);

  // --- Preset Controller ---
  const presets = createPresetController<Arp2600mPreset>({
    factoryPresets: ARP2600M_FACTORY_PRESETS,
    factoryGroupLabel: 'Factory 2600 M Bank (12)',
    fileExtension: '.arp2600m.json',
    defaultExportName: 'Custom ARP 2600 M Patch',
    defaultExportDescription: 'Custom ARP 2600 M user patch',
    selectId: 'm2600-preset-select',
    importInputId: 'm2600-import-file',
    idPrefix: 'm2600-user',
    ui: {
      infoBarClass: 'm2600-topbar',
      groupClass: 'm2600-topbar__group',
      labelClass: 'm2600-topbar__label',
      selectClass: 'm2600-tb-select',
      buttonClass: 'm2600-tb-btn',
      hiddenClass: 'm2600-sr-only',
      textPrimaryVar: 'var(--m2600-text)',
      textAccentVar: 'var(--m2600-accent-text)',
      fontMonoVar: 'var(--m2600-font-mono)',
    },
    saveDialog: {
      dialogClass: 'm2600-dialog',
      title: 'Save ARP 2600 M User Patch',
      titleId: 'm2600-save-dialog-title',
      nameInputId: 'm2600-save-name',
      notesInputId: 'm2600-save-notes',
      namePlaceholder: 'e.g. Mod Wheel 4072 Lead',
      notesPlaceholder: 'Optional patch description or performance tip',
      buttonClass: 'm2600-tb-btn',
      confirmButtonClass: 'm2600-tb-btn m2600-tb-btn--power',
      cssVars: {
        borderStrong: 'var(--m2600-line-strong)',
        bgRecess: 'var(--m2600-recess)',
        textPrimary: 'var(--m2600-text)',
      },
    },
    loadUserPatches: loadArp2600mUserPatches,
    saveUserPatch: saveArp2600mUserPatch,
    deleteUserPatch: deleteArp2600mUserPatch,
    serializePatch: serializeArp2600mPatch,
    parsePatchJson: parseArp2600mPatchJson,
    createUserPreset: (meta) => ({
      ...meta,
      patchTip: `${currentCables.length} cable(s) patched`,
      params: { ...currentParams },
      cables: currentCables.map((c) => ({ ...c })),
    }),
    createSnapshotPreset: (active) => ({
      id: active?.id ?? 'custom',
      name: active?.name ?? 'Custom ARP 2600 M Patch',
      category: active?.category ?? 'User Patch',
      description: active?.description ?? 'Exported ARP 2600 M patch',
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
  const topbar = el('header', 'm2600-topbar');
  const brand = el('div', 'm2600-brand');
  const brandRow = el('div', 'm2600-brand__row');
  brandRow.append(
    el('span', 'm2600-brand__korg', 'KORG'),
    el('h1', 'm2600-brand__title', 'ARP 2600 M'),
  );
  brand.append(brandRow, el('span', 'm2600-brand__sub', 'Compact Desktop · 4012 / 4072 · Compact Spring'));

  const audioGroup = el('div', 'm2600-topbar__group');
  const powerBtn = el('button', 'm2600-tb-btn m2600-tb-btn--power', '⏻ START AUDIO');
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
      announcer.announce('ARP 2600 M audio started');
    }
  });

  const micBtn = el('button', 'm2600-tb-btn', 'MIC IN');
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
          'Microphone unavailable or denied. Use Preamp TEST SRC (DRUM/PULSE) instead.',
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

  const cableGroup = el('div', 'm2600-topbar__group');
  const cablesToggleBtn = el('button', 'm2600-tb-btn', 'CABLES');
  cablesToggleBtn.type = 'button';
  cablesToggleBtn.setAttribute('aria-pressed', 'true');
  cablesToggleBtn.addEventListener('click', () => {
    cablesVisible = !cablesVisible;
    cablesToggleBtn.setAttribute('aria-pressed', cablesVisible ? 'true' : 'false');
    patchOverlay.setVisible(cablesVisible);
  });

  const clearCablesBtn = el('button', 'm2600-tb-btn', 'CLEAR');
  clearCablesBtn.type = 'button';
  clearCablesBtn.title = 'Unplug all patch cables (returns to internal normalled routing)';
  clearCablesBtn.addEventListener('click', () => {
    patchOverlay.clearAll();
    announcer.announce('All ARP 2600 M patch cables removed');
  });

  cableGroup.append(
    cablesToggleBtn,
    clearCablesBtn,
    createCableSwatches(
      ARP2600M_CABLE_COLORS,
      (mode) => patchOverlay.setColorMode(mode),
      'm2600-swatch',
      'm2600-cable-swatches',
    ),
  );

  const utilGroup = el('div', 'm2600-topbar__group m2600-topbar__group--end');
  const themeLabel = el('label', 'm2600-topbar__label', 'FINISH');
  themeLabel.htmlFor = 'm2600-theme-select';
  const themeSelect = el('select', 'm2600-tb-select');
  themeSelect.id = 'm2600-theme-select';
  for (const [val, label] of [
    ['navy', 'Classic M Navy'],
    ['marvin', 'Blue Marvin'],
    ['white', 'Limited Ivory'],
  ] as const) {
    const opt = document.createElement('option');
    opt.value = val;
    opt.textContent = label;
    themeSelect.appendChild(opt);
  }
  themeSelect.value = initialTheme;
  themeSelect.addEventListener('change', () => {
    const val = themeSelect.value as Arp2600mThemeId;
    if (ARP2600M_THEMES.includes(val)) {
      root.dataset.arp2600mTheme = val;
      themeStore.save(val);
      patchOverlay.refreshLayout();
      if (scopeVisible) scope.renderOnce();
    }
  });

  const scopeToggleBtn = el('button', 'm2600-tb-btn', 'SCOPE');
  scopeToggleBtn.type = 'button';
  scopeToggleBtn.setAttribute('aria-pressed', 'true');
  scopeToggleBtn.addEventListener('click', () => {
    scopeVisible = !scopeVisible;
    scope.root.hidden = !scopeVisible;
    scopeToggleBtn.setAttribute('aria-pressed', scopeVisible ? 'true' : 'false');
    scope.setActive(scopeVisible && audio.isRunning());
    patchOverlay.refreshLayout();
  });

  const guideBtn = el('button', 'm2600-tb-btn', 'MANUAL & MAP');
  guideBtn.type = 'button';
  guideBtn.addEventListener('click', () => {
    docsDialog.showModal();
  });

  utilGroup.append(themeLabel, themeSelect, scopeToggleBtn, guideBtn);
  topbar.append(brand, audioGroup, presets.group, cableGroup, utilGroup);

  // --- Main Compact Desktop Cabinet & USB/MIDI Controller ---
  const main = el('main', 'm2600-main');
  const cabinet = el('div', 'm2600-case');
  const bezel = el('div', 'm2600-case__bezel');
  const rackScroll = el('div', 'm2600-rack-scroll');
  rackScroll.appendChild(panel.root);
  bezel.appendChild(rackScroll);
  const skirt = el('div', 'm2600-case__skirt');
  skirt.setAttribute('aria-hidden', 'true');
  cabinet.append(bezel, skirt);
  main.append(cabinet, keyboard.root);

  root.append(
    topbar,
    presets.infoBar,
    main,
    announcer.element,
    docsDialog,
    presets.saveDialog,
  );
  container.appendChild(root);

  // --- Live Telemetry Wiring ---
  const unsubTelemetry = audio.onTelemetry((frame) => {
    panel.updateTelemetry(frame);
    scope.updatePeaks(frame.peakL, frame.peakR);
  });

  // --- Web MIDI Integration (KBD CV-1 / CV-2, MOD CV, Tempo CC 21, Paged Knobs CC 22–28 & Arrows CC 104–107) ---
  const midiPageHighlighter = createMidiPageHighlighter<Arp2600mParamId>({
    pageElements: panel.midiPages,
    getControlElement: (id) => panel.controls.get(id)?.element,
  });

  const midiPager = new MidiSectionPager<Arp2600mParamId>({
    pages: ARP2600M_MIDI_PAGES,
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
      currentParams.kbdModWheel = norm;
      keyboard.setParamUI('kbdModWheel', norm);
      audio.setParam('kbdModWheel', norm);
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
