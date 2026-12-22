import '../synths/modwave/styles/modwave.css';

import { MidiController, midiNormToBpm } from '../audio/midi.ts';
import { MidiSectionPager, mapMidiNormToSpec } from '../audio/midi-pager.ts';
import { AudioEngine } from '../synths/modwave/audio/audio-engine.ts';
import { PRESETS, type Preset } from '../synths/modwave/presets/factory-presets.ts';
import {
  deleteUserPatch,
  loadUserPatches,
  parsePatchJson,
  saveUserPatch,
  serializePatch,
} from '../synths/modwave/presets/storage.ts';
import { createDefaultMotionLanes, type MotionLanes } from '../synths/modwave/shared/messages.ts';
import { MODWAVE_MIDI_PAGES } from '../synths/modwave/shared/midi-pages.ts';
import {
  PARAM_BY_ID,
  PARAM_SPECS,
  clampParam,
  createDefaultParams,
  type ParamId,
  type ParamState,
} from '../synths/modwave/shared/params.ts';
import { createModwaveDocsDialog } from '../synths/modwave/ui/docs-dialog.ts';
import { ModwaveKeyboardUI } from '../synths/modwave/ui/keyboard-ui.ts';
import { buildModwavePanel } from '../synths/modwave/ui/panel-layout.ts';
import { createMidiPageHighlighter } from './shared/midi-page-ui.ts';
import { createNoteRouter } from './shared/note-router.ts';
import { createPresetController } from './shared/preset-controller.ts';
import { createAnnouncer, el } from './shared/studio-utils.ts';
import type { MountedSynth } from './types.ts';

export function mountModwave(container: HTMLElement): MountedSynth {
  const root = el('div', 'modwave-root');
  root.dataset.synth = 'modwave';

  let disposed = false;
  let currentParams: ParamState = createDefaultParams();

  const audio = new AudioEngine();
  const docsDialog = createModwaveDocsDialog();
  const announcer = createAnnouncer('visually-hidden');

  // --- Audio Power Toolbar Control ---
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

  const ensureAudioRunning = (): void => {
    if (audio.isRunning() || disposed) return;
    void audio
      .start()
      .then(() => {
        if (!disposed) updateAudioBtn();
      })
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : 'Unable to start audio';
        announcer.announce(`Audio start failed: ${message}`);
      });
  };

  audioBtn.addEventListener('click', () => {
    if (audio.isRunning()) {
      void audio.suspend().then(() => {
        if (!disposed) updateAudioBtn();
      });
    } else {
      ensureAudioRunning();
    }
  });

  // --- Panel (OLED Strip + Kaoss/Motion + Module Grid) ---
  const scopeToggleBtn = el('button', 'mw-btn', 'SCOPE');
  scopeToggleBtn.type = 'button';
  scopeToggleBtn.setAttribute('aria-pressed', 'true');

  const panel = buildModwavePanel({
    initialParams: currentParams,
    initialLanes: createDefaultMotionLanes(),
    onParamChange: (id, value) => {
      currentParams[id] = value;
      audio.setParam(id, value);
    },
    onKaossChange: (x, y, vx, vy, triggerImpulse) => {
      audio.setKaoss(x, y, vx, vy, triggerImpulse);
    },
    onMotionLaneChange: (lane, steps) => {
      audio.setMotionLane(lane, steps);
    },
    onEnsureAudio: ensureAudioRunning,
    getScopeData: (leftOut, rightOut) => audio.getScopeData(leftOut, rightOut),
    onOledModeChange: (mode) => {
      scopeToggleBtn.setAttribute('aria-pressed', String(mode !== 'wave'));
    },
  });

  scopeToggleBtn.addEventListener('click', () => {
    if (panel.getOledMode() === 'wave') panel.setOledMode('dual');
    else panel.setOledMode('wave');
  });

  // --- Note Routing (Keyboard / MIDI / Arpeggiator) ---
  const noteRouter = createNoteRouter({
    onBeforeNoteOn: ensureAudioRunning,
    onAudioNoteOn: (midi, velocity) => audio.noteOn(midi, velocity),
    onAudioNoteOff: (midi) => audio.noteOff(midi),
    onAudioAllNotesOff: () => audio.panic(),
    onVisualNoteChange: (midi, down) => keyboard.setPressedNote(midi, down),
    onArpStateChange: (mode, bpm, latched) => keyboard.setArpState(mode, bpm, latched),
    onHoldStateChange: (held) => keyboard.setHold(held),
    defaultVelocity: 0.85,
  });

  const keyboard = new ModwaveKeyboardUI({
    onNoteOn: (midi, velocity) => noteRouter.noteOn(midi, velocity),
    onNoteOff: (midi) => noteRouter.noteOff(midi),
    onPitchBend: (bipolar) => audio.setPitchBend(bipolar),
    onModWheel: (norm) => audio.setModWheel(norm),
    onArpModeChange: (mode) => noteRouter.setArpMode(mode),
    onArpBpmChange: (bpm) => noteRouter.setArpBpm(bpm),
    onArpLatchChange: (latched) => noteRouter.setArpLatch(latched),
    onHoldChange: (held) => noteRouter.setHold(held),
    onPanic: () => {
      noteRouter.setHold(false);
      noteRouter.releaseAll();
      audio.panic();
      announcer.announce('All modwave notes stopped');
    },
  });

  // --- Preset Controller ---
  const cloneLanesFromPanel = (): MotionLanes => {
    const lanes = panel.getMotionLanes();
    return {
      pitch: [...lanes.pitch],
      shape: [...lanes.shape],
      mod: [...lanes.mod],
    };
  };

  const presets = createPresetController<Preset>({
    factoryPresets: PRESETS,
    factoryGroupLabel: 'Factory (Original)',
    fileExtension: '.modwave.json',
    defaultExportName: 'Modwave Export',
    defaultExportDescription: 'Custom user wavetable patch.',
    selectId: 'mw-preset-select',
    importInputId: 'mw-import-file',
    idPrefix: 'mw-user',
    ui: {
      infoBarClass: 'mw-preset-desc',
      groupClass: 'mw-topbar__group mw-preset-bar',
      labelClass: 'mw-oled-stat',
      selectClass: 'mw-preset-select',
      buttonClass: 'mw-btn',
      hiddenClass: 'visually-hidden',
      textPrimaryVar: 'var(--mw-text-muted)',
      textAccentVar: 'var(--mw-accent-text)',
      fontMonoVar: 'var(--mw-font-mono)',
    },
    saveDialog: {
      dialogClass: 'mw-dialog',
      title: 'Save modwave User Patch',
      titleId: 'mw-save-dialog-title',
      nameInputId: 'mw-save-name',
      notesInputId: 'mw-save-notes',
      namePlaceholder: 'e.g. Morphing Glass Pad',
      notesPlaceholder: 'Optional patch description',
      buttonClass: 'mw-btn',
      confirmButtonClass: 'mw-btn mw-btn--power',
      cssVars: {
        borderStrong: 'var(--mw-border-strong)',
        bgRecess: 'var(--mw-bg-recess)',
        textPrimary: 'var(--mw-text)',
      },
    },
    loadUserPatches,
    saveUserPatch,
    deleteUserPatch,
    serializePatch,
    parsePatchJson,
    createUserPreset: (meta) => {
      const pos = panel.getKaossPos();
      return {
        id: meta.id,
        name: meta.name,
        category: meta.category,
        description: meta.description,
        params: { ...currentParams },
        motionLanes: cloneLanesFromPanel(),
        kaossInit: { x: pos.x, y: pos.y, vx: 0, vy: 0 },
      };
    },
    createSnapshotPreset: (active) => {
      const pos = panel.getKaossPos();
      return {
        id: active?.id ?? 'exported',
        name: active?.name ?? 'Modwave Export',
        category: active?.category ?? 'User',
        description: active?.description ?? 'Exported modwave patch.',
        params: { ...currentParams },
        motionLanes: cloneLanesFromPanel(),
        kaossInit: { x: pos.x, y: pos.y, vx: 0, vy: 0 },
      };
    },
    onApplyPreset: (preset) => {
      const def = createDefaultParams();
      const nextParams: ParamState = { ...def };
      for (const s of PARAM_SPECS) {
        nextParams[s.id] = clampParam(s.id, preset.params[s.id] ?? def[s.id]);
      }
      currentParams = nextParams;
      panel.setAllParamsUI(currentParams);
      audio.setParams({ ...currentParams });

      const defL = createDefaultMotionLanes();
      const nextLanes: MotionLanes = preset.motionLanes
        ? {
            pitch: [...preset.motionLanes.pitch],
            shape: [...preset.motionLanes.shape],
            mod: [...preset.motionLanes.mod],
          }
        : defL;
      panel.setMotionLanes(nextLanes);
      audio.setMotionLanes(nextLanes);

      if (preset.kaossInit) {
        panel.resetKaoss(preset.kaossInit.x, preset.kaossInit.y, true);
        audio.setKaoss(preset.kaossInit.x, preset.kaossInit.y, preset.kaossInit.vx, preset.kaossInit.vy, false);
      }
    },
    onAnnounce: (msg) => announcer.announce(msg),
  });

  // Preserve inline horizontal spacing inside .mw-preset-desc without changing modwave.css or shared helper
  presets.infoBar.style.display = 'flex';
  presets.infoBar.style.flexWrap = 'wrap';
  presets.infoBar.style.alignItems = 'center';

  // --- Top Hardware Toolbar ---
  const topbar = el('header', 'mw-topbar');
  const brand = el('div', 'mw-brand');
  const brandRow = el('div', 'mw-brand__row');
  brandRow.append(el('span', 'mw-brand__korg', 'KORG'), el('h1', 'mw-brand__title', 'modwave'));
  brand.append(brandRow, el('span', 'mw-brand__sub', 'WAVETABLE SYNTHESIZER'));

  const rightGrp = el('div', 'mw-topbar__group');
  const manualBtn = el('button', 'mw-btn mw-btn--accent-ghost', 'MANUAL');
  manualBtn.type = 'button';
  manualBtn.addEventListener('click', () => docsDialog.showModal());
  rightGrp.append(scopeToggleBtn, manualBtn);

  topbar.append(brand, audioBtn, presets.group, rightGrp);

  // --- Telemetry & 60 FPS OLED Render Loop ---
  const unsubTelemetry = audio.onTelemetry((frame) => {
    panel.updateTelemetry(frame);
  });

  let rafId = 0;
  const tick = (): void => {
    if (disposed) return;
    panel.drawFrame();
    rafId = window.requestAnimationFrame(tick);
  };

  // Assemble DOM inside .modwave-root (identical structure to original panel.ts)
  root.append(
    topbar,
    presets.infoBar,
    panel.root,
    keyboard.root,
    announcer.element,
    docsDialog,
    presets.saveDialog,
  );
  container.appendChild(root);

  // --- Web MIDI Integration (Notes, Wheels, Sustain, Tempo CC 21, Paged Knobs CC 22–28 & Arrows CC 104–107) ---
  const midiPageHighlighter = createMidiPageHighlighter<ParamId>({
    pageElements: panel.midiPages,
    getControlElement: (id) => panel.controls.get(id)?.element,
  });

  const midiPager = new MidiSectionPager<ParamId>({
    pages: MODWAVE_MIDI_PAGES,
    initialPageId: 'modknobs',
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
    onNoteOn: (n, v) => noteRouter.noteOn(n, v),
    onNoteOff: (n) => noteRouter.noteOff(n),
    onPitchBend: (b) => {
      audio.setPitchBend(b);
      keyboard.setWheelUI('pitch', b);
    },
    onModWheel: (m) => {
      audio.setModWheel(m);
      keyboard.setWheelUI('mod', m);
    },
    onSustain: (down) => {
      noteRouter.setSustain(down);
    },
    onTempo: (norm) => {
      noteRouter.setArpBpm(midiNormToBpm(norm, 50, 240));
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

  // Initialize first factory preset & start OLED loop
  presets.initialize();
  rafId = window.requestAnimationFrame(tick);

  const handleBeforeUnload = (): void => {
    dispose();
  };
  window.addEventListener('beforeunload', handleBeforeUnload);

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    window.cancelAnimationFrame(rafId);
    window.removeEventListener('beforeunload', handleBeforeUnload);
    unsubTelemetry();
    noteRouter.dispose();
    midiPageHighlighter.dispose();
    midi.dispose();
    panel.dispose();
    keyboard.destroy();
    void audio.dispose();
    root.remove();
  };

  return { dispose };
}
