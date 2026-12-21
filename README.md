# Korg Studio — Analog and Digital Synthesizers

Web recreations of the **Korg ARP 2600** (FS & vintage 2600/2601), **Korg ARP 2600 M** (60% compact desktop reissue), and **Korg MS-20** (Rev 1 Korg-35 / Rev 2 LM13600 OTA, MS-20 Mini / FS) semi-modular analog synthesizers, built from scratch in **TypeScript 7 + Vite 8 + Web Audio `AudioWorklet`** with zero runtime audio dependencies and a unified top-bar synthesizer switcher.

The switcher also includes **Korg modwave**, **Korg opsix**, and **Korg wavestate** digital synthesizers (`src/synths/{modwave,opsix,wavestate}/`), sharing a pure-TypeScript DSP toolkit in `src/dsp/digital/` (exponential ADSR & pitch envelopes, 7-shape LFO, **11 filter models** including `LPF/HPF 12/24`, `BPF/BRF 6/12`, real 2× oversampled `MS-20` LPF/HPF, and `POLY6` 4-pole ladder, plus a zero-allocation stereo FX rack with drive, chorus/ensemble/phaser, ping-pong delay, and hall reverb). All wavetables, waveforms, and 14 presets per synth are original procedural approximations, not Korg ROM assets or firmware. See the [research overview](docs/digital-synth-research.md) and per-synth reference docs.

## Digital Synthesizer Highlights (`src/synths/`)

- **Korg modwave (`src/synths/modwave/`)**: 16-voice stereo dual-wavetable engine (12 procedural banks × 16 frames = 192 waves, A/B blend, sub/noise, unison 1–3), all **13 real-time morph types**, interactive **Kaoss Physics 2D ball simulation** (gravity, tilt, friction, bounce), **Motion Sequencing 2.0** (16-step Pitch/Shape/Mod lanes), red/black hardware UI with **OLED 3D wavetable morph ribbon + oscilloscope**, 14 presets, JSON/`localStorage` persistence, Arpeggiator, and Web MIDI.
- **Korg opsix (`src/synths/opsix/`)**: 16-voice stereo 6-operator Altered FM engine with all **40 preset algorithms** (classic DX7 1–32 + extended opsix 33–40), all **6 operator modes** (`FM`, `Ring Mod`, `Filter`, `Filter FM`, `Wave Folder`, `Effect`), all **23 oscillator waveforms**, per-operator ADSR/ratio/fixed Hz/detune/feedback/mute, dynamic **Red (`C`) / Blue (`M`) / Purple (`FB`/`C+M`)** 6-operator mixer LEDs, **OLED live SVG algorithm topology diagram + waveform/spectrum scope**, 14 presets, JSON/`localStorage` persistence, Arpeggiator, and Web MIDI.
- **Korg wavestate (`src/synths/wavestate/`)**: 14-voice stereo 4-layer (**A/B/C/D**) Wave Sequencing 2.0 engine with **6 truly independent polyrhythmic lanes** (`Timing`, `Sample`, `Pitch`, `Shape`, `Gate`, `Step Seq` with per-lane length/loop/probability & **Fit-to-Scale** quantization), 16 procedural multi-wave instrument voices, interactive **Vector Joystick 2D pad** (`Smooth` / `Loud` curves + Vector Envelope), midnight-blue/amber hardware UI with **live 6-lane timeline playheads & OLED oscilloscope**, 14 presets, JSON/`localStorage` persistence, Arpeggiator, and Web MIDI.

## Korg ARP 2600 M Highlights (`src/synths/arp2600m/`)

- **60% Compact Desktop Reissue Panel**: Matte slate-navy faceplate (`Classic M Navy`, `Blue Marvin`, `Limited Ivory`), Odyssey-style non-LED black/white-line slider caps, rotary brushed-skirt Preamp `GAIN` knob + 3-way `RANGE`, vertical `ENV FOL` sensitivity slider, independent `LEFT SPEAKER` / `RIGHT SPEAKER` output faders, red pilot lamp with functional `ON / STANDBY` switch, and perforated speaker grilles with the `ARP MODEL 2600 SYNTHESIZER` plate.
- **Signature 2600 M CV Breakouts & Compact Spring Reverb**: Exposes `KBD CV-1` (lower/mono), `KBD CV-2` (upper/duo), and `MOD CV` (MIDI CC#01 Mod Wheel `0 V` to `+7 V`) directly above the 4-way passive `MULTIPLE`. Reuses the shared ARP oscillators, dual `4012 / 4072` ladder filter, envelopes, and noise generator paired with a shorter, brighter **compact spring reverb tank** (`SpringReverbTank(sr, 'compact')`).
- **Compact USB/MIDI Controller & 12 Presets**: 37-key (`C2–C5`) companion controller with spring Pitch Bend, Mod Wheel driving `MOD CV`, Mono/Duo split, Portamento, Octave, Hold, Arpeggiator, and Web MIDI. Includes 12 dedicated factory patches, validated `localStorage`/JSON persistence (`arp2600m_user_patches_v1`), and scoped `MANUAL & MAP` docs dialog.

## Korg MS-20 Highlights (`src/synths/ms20/`)

- **Dual 2× Oversampled ZDF/TPT Sallen-Key Filters**: Serial HPF (6 dB/oct resonant peak) → LPF (12 dB/oct resonant peak) with switchable **Rev 1 (Korg-35)** asymmetric diode clipping & signal-dependent cutoff modulation vs. **Rev 2 (LM13600 OTA)** smoother resonance; both cleanly self-oscillate.
- **VCO-1 / VCO-2 / Ring Mod / Noise / MG**: VCO-1 (`32'–4'`, `TRI / SAW / PW / NOISE`), VCO-2 (`16'–2'`, `SAW / SQR / PULSE / RING MOD`), continuous-morph Modulation Generator (`SAW ↓ → TRI → SAW ↑` + variable-width Rectangle).
- **EG-1 (DAR) & EG-2 (HADSR)**, **35-Jack Schematic Patchbay** (un-normalled S&H clock, Aux patchable VCA, normalled breaking, cable drag & click-to-patch), and **External Signal Processor (ESP)** with preamp, bandpass filter, envelope follower, trigger detector, F→V pitch tracker, live mic input, and built-in `DRUM` / `VOICE` test loops.
- **37-Key Keyboard (`C2–C5`)** with Control Wheel (Spring / Hold), Momentary Push Button, shared Web MIDI & Arpeggiator, 12 Setting Sheet presets, validated JSON/`localStorage` persistence, and 3 finishes (`Classic Black`, `FS Khaki Green`, `FS White`).

## Korg ARP 2600 Highlights

- **Sample-Accurate `AudioWorklet` DSP Engine (`src/dsp/`)**
  - **VCO-1 / VCO-2 / VCO-3**: Anti-aliased PolyBLEP / PolyBLAMP oscillators (`Saw`, `Square`, variable `Pulse` with PWM, `Triangle`, `Sine`), Audio (10 Hz – 10 kHz) and Low-Freq (0.03 – 30 Hz) modes, concert-pitch `KYBD ON/OFF`, optional VCO-2 hard sync mod, and safe negative-frequency audio-rate FM.
  - **Dual-Model VCF**: 2× oversampled Zero-Delay Feedback (ZDF / TPT) 4-pole (24 dB/oct) ladder filter with **Type I (ARP 4012)** open self-oscillating ladder and **Type II (ARP 4072)** historically modeled ~9.4 kHz ceiling with woody asymmetric saturation and HF rolloff.
  - **Semi-Modular Patch Matrix**: 80 authentic 3.5 mm jacks normalized to the ARP 10 V ecosystem (`1.0 = 10 V`, `0.1 = 1 V/oct`). Drag or click-to-patch cables break internal normalled paths, with cycle-safe 1-sample feedback, a passive 4-way **Multiple**, and a bidirectional **Electronic Switch (`A / B / C`)** supporting both 2→1 mux and 1→2 demux/auto-pan.
  - **Modulation & Utilities**: Preamp (`×10 / ×100 / ×1000`, live Mic input + built-in `DRUM` / `PULSE` test loops) + Envelope Follower, AC/DC-coupled Ring Modulator, Noise Generator (`LOW FREQ → PINK → WHITE`), Sample & Hold + Internal Clock, Voltage Processors (`-10 V` / `+10 V` inverting mixers + Lag Processor slew limiter), ADSR (4020) & AR envelopes, Mixer/Pan, and a stereo **dual-spring physical-model Reverb Tank**.
- **ARP 3620 Companion Keyboard**
  - 49 playable keys (`C2`–`C6`) with pointer glissando, QWERTY mapping (`Z–M`, `Q–P`), Web MIDI auto-detection, **Mono / Duophonic** voice allocation, Portamento, LFO vibrato, Repeat, spring-back Pitch Bend, Hold, and Arpeggiator (`Off`, `Up`, `Down`, `Up-Down`, `Random`).
- **12 Factory Patch Book Presets & Persistence**
  - Classic ARP 2600 Patch Book inspirations (*Trucker Bass*, *Big Band Brass*, *String Sweetener*, *R2-D2 Droid Talk*, *Sci-Fi S&H*, *Metallic Bell*, *Thunder & Surf*, *Deep Kick*, *Sync Lead*, *Auto-Pan Switch*, *Type II Warm Pad*), plus Save/Delete user patches (`localStorage`) and validated JSON Export/Import.
- **3 Authentic Panel Themes & Accessible Controls**
  - Switch between **Classic Orange** (2600 FS/M), **Grey Meanie**, and **Blue Marvin**. Built with native `<input type="range">` vertical faders, native `<dialog>` documentation, high-contrast tokens, `forced-colors` fallbacks, and live HiDPI stereo oscilloscope.

## Commands

```bash
npm install
npm run dev        # Start local dev server
npm run typecheck  # Strict TypeScript 7 typecheck
npm test           # Run DSP, preset, MIDI & arpeggiator tests (Node test runner)
npm run build      # Typecheck & production build to dist/
npm run preview    # Preview dist/ locally
```

## Deploy to Vercel

Includes [vercel.json](vercel.json) (Vite build, `dist/` output, SPA fallback, immutable `/assets/` cache, and `microphone`/`midi` Permissions-Policy) and [.vercelignore](.vercelignore).

```bash
vercel login          # Sign in once
vercel link --yes     # Link this directory to a Vercel project (creates .vercel/)
vercel git connect    # Connect GitHub origin for automatic Preview & Production deploys
vercel deploy --prod  # Optional manual production deploy
```

Once connected, pushes to `main` auto-deploy to Production and pull requests/branches get Preview deployments.

## Project Layout

```text
src/
  shared/     # Single-source-of-truth param specs, scaling laws, jack map, messages
  dsp/        # Zero-allocation sample-accurate DSP & AudioWorklet entry
  audio/      # AudioContext/Worklet loader, Web MIDI, ARP 3620 Arpeggiator
  presets/    # 12 factory Patch Book presets & validated JSON/localStorage storage
  ui/         # Vertical faders, SVG patch overlay, panel, keyboard, scope, docs dialog
  styles/     # Themes (classic/grey/blue), control styling, studio rack layout
tests/
  dsp.test.ts # Automated DSP, all-preset audio sanity, storage, MIDI & arp tests
```
