import '../synths/wavestate/styles/wavestate.css';

import { MidiController, midiNormToBpm } from '../audio/midi.ts';
import { MidiSectionPager, mapMidiNormToSpec } from '../audio/midi-pager.ts';
import { AudioEngine } from '../synths/wavestate/audio/audio-engine.ts';
import { PRESETS, type Preset } from '../synths/wavestate/presets/factory-presets.ts';
import {
  deleteUserPatch,
  loadUserPatches,
  parsePatchJson,
  saveUserPatch,
  serializePatch,
} from '../synths/wavestate/presets/storage.ts';
import { WAVESTATE_MIDI_PAGES } from '../synths/wavestate/shared/midi-pages.ts';
import type { TelemetryFrame } from '../synths/wavestate/shared/messages.ts';
import {
  cloneLanes,
  cloneLayers,
  createDefaultParams,
  PARAM_BY_ID,
  type ParamId,
  type ParamState,
  type WavestateLanes,
  type WavestateLayers,
} from '../synths/wavestate/shared/params.ts';
import { createWavestateDocsDialog } from '../synths/wavestate/ui/docs-dialog.ts';
import { WavestateKeyboardUI } from '../synths/wavestate/ui/keyboard-ui.ts';
import { buildWavestatePanel } from '../synths/wavestate/ui/panel-layout.ts';
import { createMidiPageHighlighter } from './shared/midi-page-ui.ts';
import { createNoteRouter } from './shared/note-router.ts';
import { createPresetController } from './shared/preset-controller.ts';
import { createAnnouncer, el } from './shared/studio-utils.ts';
import type { MountedSynth } from './types.ts';

interface WavestatePresetItem extends Preset {
  readonly id: string;
  readonly patchTip?: string;
}

function toUserPresetId(name: string): string {
  return `ws-user-${encodeURIComponent(name.trim().toLowerCase())}`;
}

function toUserItem(preset: Preset): WavestatePresetItem {
  return { ...preset, id: toUserPresetId(preset.name), patchTip: '' };
}

function toRawPreset(item: WavestatePresetItem): Preset {
  return {
    name: item.name,
    category: item.category,
    description: item.description,
    params: { ...item.params },
    lanes: cloneLanes(item.lanes),
    layers: cloneLayers(item.layers),
  };
}

const FACTORY_ITEMS: readonly WavestatePresetItem[] = PRESETS.map((preset, idx) => ({
  ...preset,
  id: `ws-factory-${idx}`,
  patchTip: '',
}));

export function mountWavestate(container: HTMLElement): MountedSynth {
  const firstPreset = PRESETS[0]!;
  const state: ParamState = { ...createDefaultParams(), ...firstPreset.params };
  let lanes: WavestateLanes = cloneLanes(firstPreset.lanes);
  let layers: WavestateLayers = cloneLayers(firstPreset.layers);
  let activePresetName = firstPreset.name;
  let activePresetCategory = firstPreset.category;
  let activePresetDesc = firstPreset.description;

  let disposed = false;
  let audioStarted = false;
  let scopeVisible = true;
  let holdActive = false;
  let presetInitialized = false;
  const vectorTrail: Array<{ x: number; y: number }> = [];

  let telem: TelemetryFrame = {
    type: 'telemetry',
    peak: 0,
    rms: 0,
    activeVoices: 0,
    vectorX: state.vectorX,
    vectorY: state.vectorY,
    stepTiming: lanes.timing.loopStart,
    stepSample: lanes.sample.loopStart,
    stepPitch: lanes.pitch.loopStart,
    stepShape: lanes.shape.loopStart,
    stepGate: lanes.gate.loopStart,
    stepMod: lanes.stepSeq.loopStart,
  };

  const engine = new AudioEngine();
  const docsDialog = createWavestateDocsDialog();
  const announcer = createAnnouncer('ws-status-strip__msg');
  announcer.element.textContent = 'AUDIO OFF — Click Start Audio to play.';

  const setStatus = (msg: string): void => {
    announcer.announce(msg);
  };

  // --- Panel Layout ---
  const panel = buildWavestatePanel(
    {
      name: activePresetName,
      category: activePresetCategory,
      params: state,
      lanes,
      layers,
    },
    {
      onParamChange: (id, value) => {
        state[id] = value;
        engine.setParam(id, value);
      },
      onVectorChange: (x, y) => {
        state.vectorX = x;
        state.vectorY = y;
        engine.setVector(x, y);
      },
      onLaneChange: (name, config) => {
        lanes[name] = config;
        engine.setLane(name, config);
      },
      onLanesChange: (nextLanes) => {
        lanes = cloneLanes(nextLanes);
        engine.setLanes(lanes);
      },
      onLayerChange: (index, config) => {
        layers[index] = config;
        engine.setLayer(index, config);
      },
      onStatus: setStatus,
    },
  );

  // --- Note Routing (Keyboard / MIDI / Arpeggiator) ---
  const noteRouter = createNoteRouter({
    onAudioNoteOn: (midi, velocity) => engine.noteOn(midi, velocity),
    onAudioNoteOff: (midi) => engine.noteOff(midi),
    onAudioAllNotesOff: () => engine.allNotesOff(),
    onVisualNoteChange: (midi, down) => keyboard.setPressedNote(midi, down),
    onArpStateChange: (mode, bpm, latched) => keyboard.setArpState(mode, bpm, latched),
    onHoldStateChange: (held) => {
      holdActive = held;
      keyboard.setHold(held);
    },
    defaultVelocity: 0.85,
    clearRange: [36, 72],
  });

  // --- Performance Deck & 37-Key Keyboard ---
  const keyboard = new WavestateKeyboardUI({
    onNoteOn: (midi, velocity) => noteRouter.noteOn(midi, velocity),
    onNoteOff: (midi) => noteRouter.noteOff(midi),
    onPitchBend: (value) => engine.setPitchBend(value),
    onModWheel: (value) => engine.setModWheel(value),
    onArpModeChange: (mode) => noteRouter.setArpMode(mode),
    onArpBpmChange: (bpm) => noteRouter.setArpBpm(bpm),
    onArpLatchChange: (latched) => noteRouter.setArpLatch(latched),
    onHoldChange: (held) => {
      holdActive = held;
      engine.setSustain(held);
      noteRouter.setHold(held);
    },
    onPanic: () => {
      holdActive = false;
      noteRouter.setHold(false);
      noteRouter.releaseAll();
      engine.setSustain(false);
      engine.panic();
      setStatus('All notes & FX tails cleared.');
    },
    onWindowBlur: () => {
      if (!holdActive) engine.allNotesOff();
    },
  });

  // --- Preset Controller ---
  const presets = createPresetController<WavestatePresetItem>({
    factoryPresets: FACTORY_ITEMS,
    factoryGroupLabel: 'Factory (Original Procedural)',
    fileExtension: '.wavestate.json',
    defaultExportName: 'Custom wavestate Performance',
    defaultExportDescription: 'Custom user Wave Sequence performance.',
    selectId: 'ws-preset-select',
    importInputId: 'ws-import-file',
    idPrefix: 'ws-user',
    ui: {
      infoBarClass: 'ws-status-strip',
      groupClass: 'ws-preset-bar',
      labelClass: 'ws-ctrl-label',
      selectClass: 'ws-preset-select',
      buttonClass: 'ws-btn',
      hiddenClass: 'ws-sr-only',
      textPrimaryVar: 'var(--ws-text-muted)',
      textAccentVar: 'var(--ws-amber)',
      fontMonoVar: 'var(--ws-font-mono)',
    },
    saveDialog: {
      dialogClass: 'ws-dialog',
      title: 'Save User Performance',
      titleId: 'ws-save-dialog-title',
      nameInputId: 'ws-save-name',
      notesInputId: 'ws-save-notes',
      namePlaceholder: 'e.g. Horizon Wave Pad Custom',
      notesPlaceholder: 'Optional performance notes',
      buttonClass: 'ws-btn',
      confirmButtonClass: 'ws-btn ws-btn--audio',
      cssVars: {
        borderStrong: 'var(--ws-border-strong)',
        bgRecess: 'var(--ws-bg-recess)',
        textPrimary: 'var(--ws-text)',
      },
    },
    loadUserPatches: () => loadUserPatches().map(toUserItem),
    saveUserPatch: (patch) => saveUserPatch(toRawPreset(patch)).map(toUserItem),
    deleteUserPatch: (id) => {
      const target = loadUserPatches().find((p) => toUserPresetId(p.name) === id);
      return deleteUserPatch(target?.name ?? id).map(toUserItem);
    },
    serializePatch: (patch) => serializePatch(toRawPreset(patch)),
    parsePatchJson: (json) => {
      const parsed = parsePatchJson(json);
      return parsed.ok ? { ok: true, preset: toUserItem(parsed.preset) } : parsed;
    },
    createUserPreset: (meta) => ({
      id: toUserPresetId(meta.name),
      name: meta.name,
      category: 'User',
      description: meta.description || `User saved Performance based on ${activePresetName}.`,
      patchTip: '',
      params: { ...state },
      lanes: cloneLanes(lanes),
      layers: cloneLayers(layers),
    }),
    createSnapshotPreset: (active) => ({
      id: active?.id ?? toUserPresetId(activePresetName),
      name: activePresetName,
      category: activePresetCategory,
      description: activePresetDesc,
      patchTip: '',
      params: { ...state },
      lanes: cloneLanes(lanes),
      layers: cloneLayers(layers),
    }),
    onApplyPreset: (preset) => {
      activePresetName = preset.name;
      activePresetCategory = preset.category;
      activePresetDesc = preset.description;
      Object.assign(state, preset.params);
      lanes = cloneLanes(preset.lanes);
      layers = cloneLayers(preset.layers);

      engine.setParams({ ...state });
      engine.setLanes(lanes);
      engine.setLayers(layers);

      panel.setPresetMeta(preset.name, preset.category);
      panel.setAllParamsUI(state);
      panel.setLanesUI(lanes);
      panel.setLayersUI(layers);
    },
    onAnnounce: (msg) => {
      if (presetInitialized) setStatus(msg);
    },
  });

  // Restore exact wavestate styling/attributes on preset controller elements
  presets.saveDialog.setAttribute('closedby', 'any');
  const prevBtn = presets.group.querySelector<HTMLButtonElement>('button[aria-label="Previous patch"]');
  if (prevBtn) {
    prevBtn.classList.add('ws-btn--icon');
    prevBtn.setAttribute('aria-label', 'Previous preset');
  }
  const nextBtn = presets.group.querySelector<HTMLButtonElement>('button[aria-label="Next patch"]');
  if (nextBtn) {
    nextBtn.classList.add('ws-btn--icon');
    nextBtn.setAttribute('aria-label', 'Next preset');
  }
  const delBtn = presets.group.querySelector<HTMLButtonElement>('button[aria-label="Delete selected user patch"]');
  if (delBtn) delBtn.classList.add('ws-btn--danger');
  const presetSelect = presets.group.querySelector<HTMLSelectElement>('#ws-preset-select');
  if (presetSelect) presetSelect.setAttribute('aria-label', 'Select Performance preset');
  const importInput = presets.group.querySelector<HTMLInputElement>('#ws-import-file');
  if (importInput) importInput.hidden = true;

  // Augment status strip with live status announcer & procedural disclaimer
  const disclaimer = el('span', 'ws-status-strip__disclaimer', 'Original procedural multi-wave synth (not Korg ROM)');
  presets.infoBar.prepend(announcer.element);
  presets.infoBar.appendChild(disclaimer);

  // --- Top Hardware Toolbar ---
  const root = el('section', 'wavestate-root');
  root.setAttribute('aria-label', 'Korg wavestate Wave Sequencing Synthesizer');
  const chassis = el('div', 'ws-chassis');

  const toolbar = el('header', 'ws-toolbar');
  const brand = el('div', 'ws-brand');
  brand.append(
    el('span', 'ws-brand__korg', 'KORG'),
    el('h1', 'ws-brand__model', 'wavestate'),
    el('span', 'ws-brand__tag', 'WAVE SEQUENCING SYNTHESIZER'),
  );

  const actions = el('div', 'ws-toolbar__actions');
  const audioBtn = el('button', 'ws-btn ws-btn--audio', '⏻ START AUDIO');
  audioBtn.type = 'button';
  audioBtn.setAttribute('aria-pressed', 'false');
  audioBtn.addEventListener('click', () => {
    if (!audioStarted) {
      audioBtn.disabled = true;
      setStatus('Starting audio worklet…');
      void engine
        .start()
        .then(() => {
          if (disposed) return;
          audioStarted = true;
          audioBtn.disabled = false;
          audioBtn.textContent = '● AUDIO ON';
          audioBtn.setAttribute('aria-pressed', 'true');
          setStatus(`AUDIO READY · ${Math.round(engine.getSampleRate() / 1000)} kHz stereo Wave Sequencing 2.0`);
        })
        .catch((err: unknown) => {
          if (disposed) return;
          audioBtn.disabled = false;
          setStatus(`Audio error: ${err instanceof Error ? err.message : 'failed to start'}`);
        });
    } else if (engine.isRunning()) {
      void engine.suspend().then(() => {
        if (disposed) return;
        audioBtn.textContent = '⏻ RESUME';
        audioBtn.setAttribute('aria-pressed', 'false');
        setStatus('Audio suspended.');
      });
    } else {
      void engine.start().then(() => {
        if (disposed) return;
        audioBtn.textContent = '● AUDIO ON';
        audioBtn.setAttribute('aria-pressed', 'true');
        setStatus('Audio resumed.');
      });
    }
  });

  const scopeBtn = el('button', 'ws-btn ws-btn--toggle', 'SCOPE');
  scopeBtn.type = 'button';
  scopeBtn.setAttribute('aria-pressed', 'true');
  scopeBtn.addEventListener('click', () => {
    scopeVisible = !scopeVisible;
    scopeBtn.setAttribute('aria-pressed', String(scopeVisible));
    panel.setScopeVisible(scopeVisible);
  });

  const manualBtn = el('button', 'ws-btn', 'MANUAL');
  manualBtn.type = 'button';
  manualBtn.addEventListener('click', () => docsDialog.showModal());

  actions.append(audioBtn, presets.group, scopeBtn, manualBtn);
  toolbar.append(brand, actions);

  chassis.append(toolbar, presets.infoBar, panel.root, keyboard.root);
  root.append(chassis, docsDialog, presets.saveDialog);
  container.appendChild(root);

  // --- Live Telemetry & Animation Loop ---
  const unsubTelem = engine.onTelemetry((frame) => {
    telem = frame;
    vectorTrail.push({ x: frame.vectorX, y: frame.vectorY });
    if (vectorTrail.length > 38) vectorTrail.shift();
  });

  let rafId = 0;
  const drawFrame = (): void => {
    if (disposed) return;
    rafId = requestAnimationFrame(drawFrame);
    panel.drawFrame(telem, vectorTrail, (outL, outR) => engine.getScopeData(outL, outR));
  };
  rafId = requestAnimationFrame(drawFrame);

  // --- MIDI Pagination (CC 22–28 + CC 104–107) & Controller ---
  const midiPageHighlighter = createMidiPageHighlighter<ParamId>({
    pageElements: panel.midiPages,
    getControlElement: (id) => {
      if (id === 'vectorX') return panel.vecXReadout;
      if (id === 'vectorY') return panel.vecYReadout;
      return panel.controls.get(id)?.element;
    },
  });

  const midiPager = new MidiSectionPager<ParamId>({
    pages: WAVESTATE_MIDI_PAGES,
    initialPageId: 'vector',
    onParamCc: (param, norm) => {
      const value = mapMidiNormToSpec(norm, PARAM_BY_ID[param]);
      state[param] = value;
      engine.setParam(param, value);
      panel.setParamUI(param, value);
    },
    onPageChange: (snap) => {
      midiPageHighlighter.applyPage(snap, true);
      setStatus(`MIDI page: ${snap.badgeText}`);
    },
    onActivity: (snap) => {
      midiPageHighlighter.pulse(snap);
    },
  });
  midiPageHighlighter.applyPage(midiPager.getSnapshot(), false);

  const midi = new MidiController({
    onNoteOn: (note, vel) => noteRouter.noteOn(note, vel),
    onNoteOff: (note) => noteRouter.noteOff(note),
    onPitchBend: (b) => {
      keyboard.setWheelUI('pitchBend', b);
      engine.setPitchBend(b);
    },
    onModWheel: (m) => {
      keyboard.setWheelUI('modWheel', m);
      engine.setModWheel(m);
    },
    onSustain: (down) => {
      engine.setSustain(down);
      noteRouter.setSustain(down);
    },
    onTempo: (norm) => {
      noteRouter.setArpBpm(midiNormToBpm(norm, 40, 300));
    },
    onControlChange: (cc, value) => {
      midiPager.handleControlChange(cc, value);
    },
    onStatusChange: (st) => {
      keyboard.setMidiStatus(st.label, st.connected);
      midiPageHighlighter.setMidiConnected(st.connected);
    },
  });
  void midi.init();

  // Initialize first factory preset while keeping initial audio-off status message
  presets.initialize();
  presetInitialized = true;

  const handleBeforeUnload = (): void => {
    dispose();
  };
  window.addEventListener('beforeunload', handleBeforeUnload);

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    window.removeEventListener('beforeunload', handleBeforeUnload);
    cancelAnimationFrame(rafId);
    unsubTelem();
    noteRouter.dispose();
    midiPageHighlighter.dispose();
    midi.dispose();
    keyboard.destroy();
    engine.dispose();
    root.remove();
  };

  return { dispose };
}
