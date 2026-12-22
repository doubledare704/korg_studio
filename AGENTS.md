# AGENTS.md — Korg Studio (`korg_studio/`)

Guide for coding agents working in this repository or adding new semi-modular web synthesizers alongside **Korg ARP 2600** and **Korg MS-20**.

---

## 1. Stack & Core Commands

- **Runtime:** Zero runtime audio dependencies — custom sample-accurate Web Audio `AudioWorklet` DSP engines written from scratch.
- **Tooling:** TypeScript `7.1.2` (`strict: true`, `noUncheckedIndexedAccess: true`, `allowImportingTsExtensions: true`), Vite `8.4.4` (`worker.format: 'iife'`), Node `26` native test runner (`node --test`).
- **Relative imports:** Always include `.ts` extensions (`import { ... } from '../shared/params.ts'`) so files run in both Vite and Node native TypeScript type-stripping without extra tooling.
- **TypeScript gotcha:** Avoid `const enum` (incompatible with Node native type-stripping). Use plain numeric constants or string literal unions.

```bash
npm run dev        # Start Vite dev server
npm run typecheck  # Strict tsc --noEmit check
npm test           # Run all tests/*.test.ts via Node test runner
npm run build      # Typecheck + Vite production build (emits standalone IIFE worklets)
npm run preview    # Preview dist/ locally
```

---

## 2. Project Navigation

All 6 synthesizers (`arp2600`, `arp2600m`, `ms20`, `modwave`, `opsix`, `wavestate`) follow the same self-contained layout under `src/synths/<synth-id>/` with a matching mountable orchestrator in `src/apps/<synth-id>-app.ts`. Root `src/` holds only genuinely shared studio utilities.

```text
src/
  main.ts                        # Hash-routed studio hub (#/), MIDI monitor (#/midi) & synth pages (#/<id>)
  styles/
    studio-switcher.css          # Landing page hub, .studio-host & global .visually-hidden
    midi-monitor.css             # Studio MIDI bar & monitor drawer/page styles
  ui/midi-monitor.ts             # Persistent Studio MIDI bar, floating drawer & #/midi view
  apps/
    types.ts                     # MountedSynth { dispose(): void } interface
    shared/                      # Reused ONLY by *-app.ts / main.ts (studio-utils, note-router, preset-controller, save-patch-dialog, cable-swatches, midi-page-ui)
    arp2600-app.ts               # Mountable orchestrators (1 per synth)
    arp2600m-app.ts
    ms20-app.ts
    modwave-app.ts
    opsix-app.ts
    wavestate-app.ts

  # --- Shared utilities reused across multiple synths ---
  shared/messages.ts             # Shared ArpMode union
  shared/arp-scales.ts           # Shared ARP 2600 / 2600 M scaling curves
  audio/arpeggiator.ts           # Modeled arpeggiator (off | up | down | updown | random, BPM, latch)
  audio/midi.ts                  # Web MIDI API wrapper (multi-listener, full packet parser, CC 21 tempo, onControlChange)
  audio/midi-pager.ts            # Reusable CC 22–28 knob & CC 104–107 2D section pager
  audio/midi-monitor-store.ts    # Pure MIDI log/discovery state store & JSON/text exporters
  dsp/oscillator.ts              # Pure PolyBLEP/PolyBLAMP oscillator
  dsp/noise.ts                   # Pure PRNG noise generator (Low Freq -> Pink -> White)
  dsp/ladder-filter.ts           # Shared ARP 2600 / 2600 M 4012/4072 ZDF ladder filter
  dsp/envelopes.ts               # Shared ARP 2600 / 2600 M ADSR & AR envelopes
  dsp/spring-reverb.ts           # Shared ARP 2600 / 2600 M spring reverb tank
  dsp/digital/                   # Shared digital synth modules (envelope, lfo, multimode-filter, stereo-fx, wave-banks)

  # --- Unified self-contained synth layout (all 6 synths) ---
  synths/<id>/
    shared/                      # params.ts, scales.ts, messages.ts, midi-pages.ts (+ patch-spec.ts, algorithms.ts)
    dsp/                         # <id> DSP engine + worklet-entry.ts
    audio/audio-engine.ts        # AudioContext / '<id>-processor' loader, analysers, telemetry
    presets/                     # factory-presets.ts, storage.ts (loadUserPatches, saveUserPatch, deleteUserPatch, serializePatch, parsePatchJson)
    ui/                          # controls.ts (or knob-control.ts), panel-layout.ts, keyboard-ui.ts, docs-dialog.ts
                                 # Optional: patch-overlay.ts, scope-bar.ts/scope-canvas.ts, kaoss-motion.ts, operator-editor.ts, wave-seq-editor.ts
    styles/                      # Scoped stylesheet(s) (.<id>-root + themes)

tests/
  dsp.test.ts                    # ARP 2600 DSP, all 12 presets, storage, arp & MIDI tests
  arp2600m.test.ts               # ARP 2600 M DSP, all 12 presets & storage tests
  ms20.test.ts                   # MS-20 DSP, all 12 presets & storage tests
  digital-synths.test.ts         # modwave, opsix & wavestate DSP, presets & storage tests
  midi.test.ts                   # MIDI parser, coexistence, monitor store & 6-synth pager coverage tests
```

> **Dependency rule:** `src/apps/<id>-app.ts` imports from `src/apps/shared/*`, `src/audio/*`, and `src/synths/<id>/*`. Files inside `src/synths/<id>/` must never import upward from `src/apps/shared/`.
>
> **Note:** Sibling folders outside `korg_studio/` (e.g., `../moog_matriarch/`) are separate projects. Do not modify them unless explicitly asked.

---

## 3. How to Research a New Synthesizer

Before writing any code, gather verified specifications from authoritative primary sources (official owner's/service manuals, hardware revision reviews, open-source schematic analyses, and DSP modeling literature) rather than relying on memory or generic summaries. Cross-check conflicting summaries carefully — module waveforms, slider/knob counts, and normalled destinations are frequently misquoted online.

Capture the research in a structured reference document covering:

1. **Historical Variants & Revisions** — Original production revisions vs. modern Korg/manufacturer reissues (e.g., ARP 4012 vs. 4072; MS-20 Rev 1 Korg-35 vs. Rev 2 LM13600 OTA), finish/color variants, and companion keyboard models.
2. **Control & Voltage Standards** — Pitch CV scaling (`1 V/oct` vs. `Hz/V`), gate/trigger standard (`V-Trig` vs. `S-Trig`), voltage swing (`±5 V`, `0–10 V`, DC references like `±10 V`), and normalized internal DSP unit (`1.0 === 10 V` or `1.0 === 5 V`).
3. **Module-by-Module Controls & Ranges** — Exact front-panel label, control type (slider, rotary knob, bipolar, toggle, multi-way selector), physical range (`Hz`, `ms/s`, `%`, `st`), and default setting for **every** module.
4. **Complete Patchbay & Normalled Connections** — Exact jack list, direction (`out`, `in`, `bidir`), signal type (`audio`, `cv`, `gate`/`trig`, `any`), internal normalled source for every input, and special behaviors (passive multiples, bidirectional switches, un-normalled clocks).
5. **Analog Circuit & DSP Filter Modeling** — Exact topology (ladder, Sallen-Key, state-variable, OTA cascade), slope (6/12/24 dB/oct), self-oscillation threshold, feedback clipping/diode asymmetry, bandwidth limits (e.g., 4072 ~9.4 kHz ceiling), signal-dependent cutoff modulation, and ZDF/TPT discretization equations.
6. **Envelopes, Modulation & FX Quirks** — Non-standard stages (e.g., MS-20 EG-1 `DAR` delay, EG-2 `HADSR` hold), LFO/MG continuous shape morphing, ring mod AC/DC coupling, spring reverb dispersion, preamp/envelope follower/F→V pitch tracker specs, and voice allocation (mono, duophonic, paraphonic).
7. **Classic Factory Patches** — 10–12 iconic Patch Book / Setting Sheet recipes spanning basses, leads, brass/pads, percussion, ring mod, S&H/random, noise SFX, and external-input/ESP routing.
8. **Authoritative Source Links** — Manuals, service archives, technical reviews, and DSP papers used.

---

## 4. Mapping Synth Knowledge → Project Files

When adding a new synth `<id>` (e.g., `ms20`, `polysix`, `odyssey`), every research category maps 1-to-1 onto a predictable file inside `src/synths/<id>/`:

| Research Artifact | Target File | Responsibility |
| :--- | :--- | :--- |
| Every knob, slider, switch, range, default | `src/synths/<id>/shared/params.ts` | Single source of truth: `<ID>_PARAM_SPECS`, `<Id>ParamId`, `<Id>ParamState`, `PARAM_INDEX`, `PARAM_BY_ID`, defaults & clamping |
| Pitch, cutoff, time, LFO, FM curves & UI units | `src/synths/<id>/shared/scales.ts` | Exponential/linear mapping helpers + `format*ParamValue()` used identically by DSP and UI readouts |
| Every patch jack, direction & normalled source | `src/synths/<id>/shared/patch-spec.ts` | `<ID>_JACK_SPECS`, `normalledFrom` silkscreen metadata, cable palette, `normalize*CableEndpoints()` |
| Spatial MIDI knob pages (CC 22–28, CC 104–107) | `src/synths/<id>/shared/midi-pages.ts` | `<ID>_MIDI_PAGES` mapping continuous range controls only (1–7 per page, anchored by visual row/col) |
| Telemetry LEDs/meters & worklet commands | `src/synths/<id>/shared/messages.ts` | Typed `MainToWorkletMessage` and `WorkletToMainMessage` (`TelemetryFrame`) |
| Oscillators & noise | Reuse `src/dsp/oscillator.ts` & `src/dsp/noise.ts` | Extend/add new files under `src/synths/<id>/dsp/` only for synth-specific behavior |
| Filter revisions & analog nonlinearities | `src/synths/<id>/dsp/<topology>-filter.ts` | 2× oversampled ZDF/TPT filter implementing each hardware revision with NaN/Inf recovery & self-oscillation seed |
| Envelope generators | `src/synths/<id>/dsp/envelopes.ts` | Exact hardware stage topology (`ADSR`, `AR`, `DAR`, `HADSR`) with exponential RC curves |
| Special modules (ESP, reverb, delay, etc.) | `src/synths/<id>/dsp/<module>.ts` | Self-contained, pre-allocated DSP class with built-in test loops if it accepts external audio |
| Full normalled graph, voice allocator & patch matrix | `src/synths/<id>/dsp/<id>-engine.ts` | Zero-allocation-in-`processBlock` engine runnable in both `AudioWorklet` and Node tests |
| AudioWorklet processor registration | `src/synths/<id>/dsp/worklet-entry.ts` | Thin wrapper registering `'<id>-processor'`, handling messages, routing mic input 0 → stereo output 0, ~25 Hz telemetry |
| Main-thread Web Audio loader & analysers | `src/synths/<id>/audio/audio-engine.ts` | Imports `../dsp/worklet-entry.ts?worker&url`, connects `ChannelSplitterNode` + `AnalyserNode`, mic `getUserMedia`, telemetry pub/sub |
| Patch Book / Setting Sheet presets | `src/synths/<id>/presets/factory-presets.ts` | 12 musically tuned presets with inverse-scale helpers, unique cable IDs, valid normalized jack pairs, descriptions & tips |
| Persistence & JSON import/export | `src/synths/<id>/presets/storage.ts` | Versioned `localStorage` key (`<id>_user_patches_v1`) exporting `loadUserPatches`, `saveUserPatch`, `deleteUserPatch`, `serializePatch`, `parsePatchJson` |
| Themes, hardware layout & control styling | `src/synths/<id>/styles/<id>.css` | All selectors & `--<id>-*` tokens strictly scoped under `.<id>-root` and `data-<id>-theme` |
| Hardware controls (faders, knobs, switches, jacks) | `src/synths/<id>/ui/<control>.ts` | Native `<input type="range">` wrappers with `<label for>`, `<output for>`, `aria-valuetext`, dblclick reset |
| Interactive patch cable layer | `src/synths/<id>/ui/patch-overlay.ts` | SVG catenary Bezier cables, drag + click-to-patch, `Escape` cancel, unplug, `data-patched`, `ResizeObserver`, `aria-live` |
| Front panel faceplate & live LEDs | `src/synths/<id>/ui/panel-layout.ts` | Renders every non-`kbd*` param and every jack with schematic flow lines, normalled labels, and `updateTelemetry()` |
| Companion keyboard & performance controls | `src/synths/<id>/ui/keyboard-ui.ts` | Key range matching hardware, wheels/buttons, QWERTY bindings (guarded against inputs/dialogs), shared arp/MIDI hooks |
| Reference manual & normalled jack map | `src/synths/<id>/ui/docs-dialog.ts` | Native `<dialog closedby="any">` mounted **inside** `.<id>-root` so it inherits scoped theme styles |
| Mount/unmount lifecycle adapter | `src/apps/<id>-app.ts` | Exports `mount<Id>(container): MountedSynth`; reuses `src/apps/shared/*` (`createPresetController`, `createNoteRouter`, `createMidiPageHighlighter`, `createAnnouncer`) & `src/audio/*`; disposes everything cleanly |
| Landing hub registration | `src/main.ts` | Add entry to `SYNTHS` array (`id`, `label`, `tag`, `subtitle`, `accent`, `title`, `mount`) |
| Automated DSP, preset & storage tests | `tests/<id>.test.ts` | Unit tests for DSP physics/revisions, **every factory preset rendered end-to-end**, and JSON round-trip validation |

---

## 5. Parallel Subagent Workflow

Follow this order to add a synth rapidly with zero merge conflicts:

1. **Contracts first (main agent):** Write all 4 files under `src/synths/<id>/shared/` before delegating. Confirm exact worklet contract: processor name `'<id>-processor'`, `{ numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 1, channelCountMode: 'explicit' }`.
2. **Parallel fan-out (3 disjoint subagents):**
   - **DSP subagent:** owns `src/synths/<id>/dsp/` only.
   - **Presets + Audio subagent:** owns `src/synths/<id>/presets/` and `src/synths/<id>/audio/` only.
   - **UI + Styles subagent:** owns `src/synths/<id>/ui/` and `src/synths/<id>/styles/` only.
3. **Integration (main agent):** Write `src/apps/<id>-app.ts`, register it in `src/main.ts`, write `tests/<id>.test.ts`, and update `README.md`.

---

## 6. Critical Engineering & UI Invariants

- **Real-time Audio Safety:** Zero heap allocations inside `processBlock()`; pre-allocate `Float32Array`/`Int16Array`/`Int32Array` buffers and CSR patch routing tables. Clamp outputs safely (`tanh` into `[-0.98, 0.98]`) and guard filters against `NaN`/`Inf`.
- **Cycle-Safe Patching:** Double-buffer jack outputs (`jackCurr` / `jackPrev`) so arbitrary feedback patches execute with 1-sample feedback instead of throwing or producing silence.
- **Standalone IIFE Worklets:** Keep `worker: { format: 'iife' }` in `vite.config.ts` and import worklets via `?worker&url`. After building, verify the emitted `dist/assets/worklet-entry-*.js` ends with `registerProcessor('<id>-processor', ...)})();` and contains no top-level `import`/`export`.
- **CSS Isolation:** Scope every selector and custom property for new synths under `.<id>-root` so switching synths never leaks styles. Never forget explicit `[hidden] { display: none; }` rules whenever a class sets `display: grid | flex | inline-flex` (otherwise `hidden` toggles like Scope or Delete silently fail).
- **Accessible Hardware Controls:** Use native `<input type="range">` for faders/knobs/wheels (never combine `::-webkit-slider-*` and `::-moz-range-*` selectors in one comma-separated rule), sync `--control-value`/`--attr-min`/`--attr-max`, maintain `>= 4.5:1` text and `>= 3:1` UI contrast on every theme, always pair color cues with text/shape/icons, support `:focus-visible`, `@media (forced-colors: active)`, and `@media (prefers-reduced-motion: reduce)`.
- **Prevent Label Collisions:** Give every slider/knob column explicit minimum width matched to its longest label and formatted readout (e.g., `58px` for ARP 2600 vertical faders, `74px` for MS-20 rotary knobs) and allow clean balanced 2-line wrapping on `.ctrl-label` / knob labels rather than `white-space: nowrap`.
- **Clean Lifecycle on Switch:** `dispose()` in `src/apps/<id>-app.ts` must cancel `requestAnimationFrame` loops, remove window/document listeners (`keydown`, `beforeunload`, `resize`), unsubscribe telemetry, stop `Arpeggiator` and `MidiController`, destroy `PatchOverlay` and `KeyboardUI`, dispose `AudioContext`/mic tracks, and remove the root DOM element.

---

## 7. Verification Checklist

Before finishing any synth addition or change:
1. Run `npm run typecheck` (0 errors).
2. Run `npm test` — confirm unit tests cover filter revisions, envelopes, special modules, **all factory presets** (finite, non-silent, bounded `[-0.99, 0.99]`), and storage validation.
3. Confirm 100% parameter and jack coverage (`<ID>_PARAM_SPECS` and `<ID>_JACK_SPECS`) across `panel-layout.ts` + `keyboard-ui.ts`.
4. Run `npm run build` and confirm each worklet bundle in `dist/assets/` is a standalone IIFE ending with `registerProcessor(...)`.
5. Check every element toggled with `.hidden` has a matching `[hidden] { display: none; }` rule with equal or higher CSS specificity.
6. Update `README.md` if adding a new synth or changing commands.
