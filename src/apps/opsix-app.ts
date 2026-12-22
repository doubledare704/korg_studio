import '../synths/opsix/styles/opsix.css';

import { MidiController, midiNormToBpm } from '../audio/midi.ts';
import { MidiSectionPager, mapMidiNormToSpec } from '../audio/midi-pager.ts';
import { AudioEngine } from '../synths/opsix/audio/audio-engine.ts';
import { PRESETS } from '../synths/opsix/presets/factory-presets.ts';
import {
  deleteUserPatch,
  loadUserPatches,
  parsePatchJson,
  saveUserPatch,
  serializePatch,
  type StoredOpsixPatch,
} from '../synths/opsix/presets/storage.ts';
import { createDefaultOperators, type OpConfig } from '../synths/opsix/shared/algorithms.ts';
import { OPSIX_MIDI_PAGES } from '../synths/opsix/shared/midi-pages.ts';
import {
  OP_LEVEL_IDS,
  OP_RATIO_IDS,
  PARAM_BY_ID,
  clampParam,
  createDefaultParams,
  type ParamId,
  type ParamState,
} from '../synths/opsix/shared/params.ts';
import { normToExp } from '../synths/opsix/shared/scales.ts';
import { snapValue } from '../synths/opsix/ui/controls.ts';
import { createOpsixDocsDialog } from '../synths/opsix/ui/docs-dialog.ts';
import { OpsixKeyboardUI } from '../synths/opsix/ui/keyboard-ui.ts';
import { buildOpsixPanel } from '../synths/opsix/ui/panel-layout.ts';
import { createMidiPageHighlighter } from './shared/midi-page-ui.ts';
import { createNoteRouter } from './shared/note-router.ts';
import { createPresetController } from './shared/preset-controller.ts';
import { createAnnouncer, el } from './shared/studio-utils.ts';
import type { MountedSynth } from './types.ts';

function cloneOperators(
  ops: readonly OpConfig[],
): [OpConfig, OpConfig, OpConfig, OpConfig, OpConfig, OpConfig] {
  return ops.map((o) => ({ ...o })) as [OpConfig, OpConfig, OpConfig, OpConfig, OpConfig, OpConfig];
}

const FACTORY_PATCHES: readonly StoredOpsixPatch[] = PRESETS.map((p) => ({
  id: p.id,
  name: p.name,
  category: p.category,
  description: p.description,
  patchTip: p.tip,
  params: p.params,
  operators: p.operators,
  createdAt: 0,
}));

export function mountOpsix(container: HTMLElement): MountedSynth {
  const root = el('section', 'opsix-root');
  root.setAttribute('aria-label', 'Korg opsix Altered FM Synthesizer');
  container.appendChild(root);

  const engine = new AudioEngine();
  const docsDialog = createOpsixDocsDialog();
  const announcer = createAnnouncer('opsix-sr-only');
  Object.assign(announcer.element.style, {
    position: 'absolute',
    width: '1px',
    height: '1px',
    padding: '0',
    margin: '-1px',
    overflow: 'hidden',
    clipPath: 'inset(50%)',
    whiteSpace: 'nowrap',
    border: '0',
  });

  let disposed = false;
  let audioStarted = false;
  let params: ParamState = createDefaultParams();
  let operators: OpConfig[] = createDefaultOperators();
  const midiHeldNotes = new Set<number>();

  const statusText = el(
    'span',
    'opsix-status-text',
    'Click START AUDIO to enable the 6-operator Altered FM engine.',
  );
  const voiceBadge = el('span', 'opsix-voice-badge', '0 / 16 VOICES');

  const setGlobalParam = (id: ParamId, value: number): void => {
    const clamped = clampParam(id, value);
    params[id] = clamped;
    engine.setParam(id, clamped);
    if (id === 'algorithm') {
      panel.setAlgorithmUI(clamped, operators);
      return;
    }
    panel.setGlobalParamUI(id, clamped);
  };

  const updateOperator = (opIndex: number, partial: Partial<OpConfig>): void => {
    const cur = operators[opIndex]!;
    const next: OpConfig = { ...cur, ...partial };
    operators[opIndex] = next;
    params[OP_RATIO_IDS[opIndex]!] = clampParam(OP_RATIO_IDS[opIndex]!, next.ratio);
    params[OP_LEVEL_IDS[opIndex]!] = clampParam(OP_LEVEL_IDS[opIndex]!, next.level);
    engine.setOperator(opIndex, next);
    panel.setOperatorsUI(operators, params.algorithm);
  };

  // --- Centerpiece Panel (Operator Mixer, OLED Display, OP Editor, Global Grid) ---
  const panel = buildOpsixPanel({
    initialParams: params,
    initialOperators: operators,
    onGlobalParamChange: setGlobalParam,
    onOperatorChange: updateOperator,
    onOledTabChange: (tab) => {
      scopeToggleBtn.setAttribute('aria-pressed', String(tab === 'scope'));
    },
  });

  // --- Note Routing (Keyboard / MIDI / Arpeggiator) ---
  const noteRouter = createNoteRouter({
    onAudioNoteOn: (midi, velocity) => {
      if (!audioStarted) return;
      engine.noteOn(midi, velocity);
    },
    onAudioNoteOff: (midi) => engine.noteOff(midi),
    onAudioAllNotesOff: () => {
      midiHeldNotes.clear();
      engine.allNotesOff();
    },
    onVisualNoteChange: (midi, down) => keyboard.setPressedNote(midi, down),
    onArpStateChange: (mode, bpm, latched) => keyboard.setArpState(mode, bpm, latched),
    onHoldStateChange: (held) => keyboard.setHold(held),
    defaultVelocity: 0.85,
    clearRange: [0, 127],
  });

  // --- Preset Controller (Factory 14 + User localStorage + JSON Import/Export) ---
  const presets = createPresetController<StoredOpsixPatch>({
    factoryPresets: FACTORY_PATCHES,
    factoryGroupLabel: `Factory (${FACTORY_PATCHES.length})`,
    fileExtension: '.json',
    defaultExportName: 'opsix Patch',
    defaultExportDescription: 'Custom Altered-FM patch.',
    selectId: 'opsix-preset-select',
    importInputId: 'opsix-import-file',
    idPrefix: 'opsix-user',
    ui: {
      infoBarClass: 'opsix-statusbar',
      groupClass: 'opsix-preset-bar',
      labelClass: 'opsix-ctrl-label',
      selectClass: 'opsix-preset-select',
      buttonClass: 'opsix-btn',
      hiddenClass: '',
      textPrimaryVar: 'var(--opsix-text-sec)',
      textAccentVar: 'var(--opsix-accent-hi)',
      fontMonoVar: 'var(--opsix-font-mono)',
    },
    saveDialog: {
      dialogClass: 'opsix-dialog opsix-dialog--compact',
      title: 'Save User Patch',
      titleId: 'opsix-save-title',
      nameInputId: 'opsix-save-name',
      notesInputId: 'opsix-save-notes',
      namePlaceholder: 'My Altered Patch',
      notesPlaceholder: 'Optional patch notes',
      buttonClass: 'opsix-btn',
      confirmButtonClass: 'opsix-btn opsix-btn--power',
      cssVars: {
        borderStrong: 'var(--opsix-border-hi)',
        bgRecess: 'var(--opsix-recess)',
        textPrimary: 'var(--opsix-text)',
      },
    },
    loadUserPatches,
    saveUserPatch,
    deleteUserPatch,
    serializePatch,
    parsePatchJson,
    createUserPreset: (meta) => ({
      id: meta.id,
      name: meta.name,
      category: meta.category,
      description: meta.description,
      patchTip: meta.patchTip,
      params: { ...params },
      operators: cloneOperators(operators),
      createdAt: Date.now(),
    }),
    createSnapshotPreset: (active) => ({
      id: active?.id ?? 'custom',
      name: active?.name ?? 'opsix Patch',
      category: active?.category ?? 'User',
      description: active?.description ?? 'Exported opsix patch.',
      patchTip: active?.patchTip,
      params: { ...params },
      operators: cloneOperators(operators),
      createdAt: Date.now(),
    }),
    onApplyPreset: (preset) => {
      params = { ...createDefaultParams(), ...preset.params };
      operators = preset.operators.map((o) => ({ ...o }));
      engine.setParams(params);
      engine.setOperators(operators);
      panel.setAllGlobalParamsUI(params);
      panel.setOperatorsUI(operators, params.algorithm);
    },
    onAnnounce: (msg) => {
      announcer.announce(msg);
      if (
        msg.startsWith('Import failed') ||
        msg.startsWith('Exported') ||
        msg === 'Patch exported as JSON' ||
        msg === 'User patch deleted'
      ) {
        statusText.textContent = msg;
      }
    },
  });

  // Preserve original opsix button modifiers & hidden file input without touching preset-controller.ts
  presets.group.querySelector('#opsix-import-file')?.setAttribute('hidden', '');
  presets.group.querySelector('button[aria-label="Previous patch"]')?.classList.add('opsix-btn--icon');
  presets.group.querySelector('button[aria-label="Next patch"]')?.classList.add('opsix-btn--icon');
  presets.group.querySelector('button[aria-label="Delete selected user patch"]')?.classList.add('opsix-btn--danger');
  presets.saveDialog.setAttribute('closedby', 'any');
  presets.infoBar.append(statusText, voiceBadge);

  // --- Performance Deck & 37-Key Keyboard ---
  const keyboard = new OpsixKeyboardUI({
    onNoteOn: (midi, velocity) => noteRouter.noteOn(midi, velocity),
    onNoteOff: (midi) => noteRouter.noteOff(midi),
    onPitchBend: (bp) => engine.setPitchBend(bp),
    onModWheel: (norm) => engine.setModWheel(norm),
    onArpModeChange: (mode) => noteRouter.setArpMode(mode),
    onArpBpmChange: (bpm) => noteRouter.setArpBpm(bpm),
    onArpLatchChange: (latched) => noteRouter.setArpLatch(latched),
    onHoldChange: (held) => noteRouter.setHold(held),
    onOctaveChange: () => noteRouter.releaseAll(),
    isQwertyBlocked: () => docsDialog.open || presets.saveDialog.open,
    onPanic: () => {
      noteRouter.setHold(false);
      noteRouter.releaseAll();
      engine.panic();
      keyboard.setWheelUI('pitch', 0);
      engine.setPitchBend(0);
      statusText.textContent = 'Panic: all voices & FX tails reset.';
    },
  });
  panel.root.appendChild(keyboard.root);

  // --- Top Hardware Toolbar ---
  const toolbar = el('header', 'opsix-toolbar');
  const brand = el('div', 'opsix-brand');
  const wordmark = el('div', 'opsix-brand__row');
  wordmark.append(el('span', 'opsix-brand__korg', 'KORG'), el('h1', 'opsix-brand__model', 'opsix'));
  brand.append(wordmark, el('p', 'opsix-brand__sub', 'ALTERED FM SYNTHESIZER'));

  const actionsBar = el('div', 'opsix-actions');
  const scopeToggleBtn = el('button', 'opsix-btn', 'SCOPE');
  scopeToggleBtn.type = 'button';
  scopeToggleBtn.setAttribute('aria-pressed', 'false');
  scopeToggleBtn.addEventListener('click', () => panel.toggleScope());

  const manualBtn = el('button', 'opsix-btn', 'MANUAL');
  manualBtn.type = 'button';
  manualBtn.addEventListener('click', () => docsDialog.showModal());

  const startBtn = el('button', 'opsix-btn opsix-btn--power');
  startBtn.type = 'button';
  const powerLed = el('span', 'opsix-power-led');
  powerLed.setAttribute('aria-hidden', 'true');
  const startLabel = el('span', undefined, '⏻ START AUDIO');
  startBtn.append(powerLed, startLabel);
  startBtn.addEventListener('click', () => {
    if (audioStarted || disposed) return;
    startBtn.disabled = true;
    void engine
      .start()
      .then(() => {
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
      })
      .catch((err: unknown) => {
        if (!disposed) {
          startBtn.disabled = false;
          statusText.textContent = `Audio failed to start: ${err instanceof Error ? err.message : String(err)}`;
        }
      });
  });

  actionsBar.append(scopeToggleBtn, manualBtn, startBtn);
  toolbar.append(brand, presets.group, actionsBar);

  root.append(toolbar, presets.infoBar, panel.root, announcer.element, docsDialog, presets.saveDialog);

  // --- Live Telemetry Wiring ---
  const unsubTelemetry = engine.onTelemetry((frame) => {
    if (disposed) return;
    voiceBadge.textContent = `${frame.activeVoices} / 16 VOICES`;
    panel.updateTelemetry(frame);
  });

  // --- MIDI Controller Integration (notes, wheels, sustain, tempo CC 21, paged knobs CC 22–28 & arrows CC 104–107) ---
  const midiPageHighlighter = createMidiPageHighlighter<ParamId>({
    pageElements: panel.midiPages,
    getControlElement: (id) => panel.controls.get(id),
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
    },
    onPageChange: (snap) => {
      midiPageHighlighter.applyPage(snap, true);
      statusText.textContent = `MIDI page: ${snap.badgeText}`;
      announcer.announce(`MIDI page: ${snap.badgeText}`);
    },
    onActivity: (snap) => {
      midiPageHighlighter.pulse(snap);
    },
  });
  midiPageHighlighter.applyPage(midiPager.getSnapshot(), false);

  const midi = new MidiController({
    onNoteOn: (note, vel) => {
      midiHeldNotes.add(note);
      noteRouter.noteOn(note, vel);
    },
    onNoteOff: (note) => {
      midiHeldNotes.delete(note);
      noteRouter.noteOff(note);
    },
    onPitchBend: (bp) => {
      keyboard.setWheelUI('pitch', bp);
      engine.setPitchBend(bp);
    },
    onModWheel: (norm) => {
      keyboard.setWheelUI('mod', norm);
      engine.setModWheel(norm);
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
      if (!st.connected) {
        engine.setSustain(false);
        noteRouter.setSustain(false);
        for (const note of midiHeldNotes) {
          noteRouter.noteOff(note);
        }
        midiHeldNotes.clear();
      }
    },
  });
  void midi.init();

  // --- Scope Animation Loop ---
  const getScopeData = (
    outL: Float32Array<ArrayBuffer>,
    outR: Float32Array<ArrayBuffer>,
  ): boolean => engine.getScopeData(outL, outR);
  const getSpectrumData = (out: Uint8Array<ArrayBuffer>): boolean => engine.getSpectrumData(out);

  let rafId = 0;
  const drawLoop = (): void => {
    if (disposed) return;
    rafId = requestAnimationFrame(drawLoop);
    panel.drawFrame(getScopeData, getSpectrumData);
  };
  rafId = requestAnimationFrame(drawLoop);

  // Initialize Preset 1 (Tine Electric Piano) & OLED ALGO view
  presets.initialize();
  panel.setOledTab('algo');

  const handleBeforeUnload = (): void => {
    dispose();
  };
  window.addEventListener('beforeunload', handleBeforeUnload);

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    window.removeEventListener('beforeunload', handleBeforeUnload);
    cancelAnimationFrame(rafId);
    unsubTelemetry();
    noteRouter.dispose();
    midiPageHighlighter.dispose();
    midi.dispose();
    midiHeldNotes.clear();
    keyboard.destroy();
    if (docsDialog.open) docsDialog.close();
    if (presets.saveDialog.open) presets.saveDialog.close();
    engine.dispose();
    root.remove();
  };

  return { dispose };
}
