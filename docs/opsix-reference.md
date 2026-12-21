# Korg opsix — Hardware Research Reference

Sources: [Korg opsix manual](https://cdn.korg.com/us/support/download/files/26bb0d1f2e7a4aede60804e7484c6194.pdf), [operator modes & algorithm guide](https://cdn.korg.com/us/support/download/files/38c99090dea9cb60a0d4c862514cee22.pdf), [original specs](https://www.korg.com/uk/products/synthesizers/opsix/specifications.php), [v2 overview](https://www.korg.live/products/synthesizers/opsix/v2.php).

## Visual Identity & Operator Mixer LED Coding

- **Chassis & Accents:** Dark charcoal-slate faceplate with vibrant **mint-teal / green** highlights, OLED screen flanked by 6 Data Entry encoders (A–F), 37-key keyboard (`C2–C5`).
- **Operator Mixer (OP 1–6):** 6 ratio encoders + 6 vertical level faders with dynamic tri-color LEDs that update with the selected Algorithm:
  - **Red (`C`) — Carrier:** feeds audio output (fader = output volume).
  - **Blue (`M`) — Modulator:** drives another operator (fader = mod index/depth).
  - **Purple (`C+M` / `FB`) — Hybrid / Feedback:** dual carrier/modulator role or feedback loop.

## Architecture & Engine

- **Algorithms (40 Preset + User):** Algorithms **1–32** match classic 6-operator DX7 topologies (supporting DX7-style SysEx routing concepts, including single-operator feedback and multi-op feedback loops such as Algos 4 & 6). Algorithms **33–40** add extended opsix stacks, dual-feedback, and cross-mod layouts.
- **Exact 6 Operator Modes (v2):**
  1. `FM` — Phase/frequency modulation + self-feedback (`FB`).
  2. `Ring Mod` — Amplitude multiplication (metallic/bell sum-and-difference sidebands).
  3. `Filter` — Operator acts as resonant filter over incoming mod + internal oscillator.
  4. `Filter FM` — Audio-rate modulation of the operator's internal filter cutoff.
  5. `Wave Folder` — West-Coast wavefolding adding dense upper harmonics.
  6. `Effect` — v2 processor mode (waveshaping/distortion/comb/bitcrush).
- **Exact 23 Oscillator Waveforms:**
  `Sine`, `Sine 12bit`, `Sine 8bit`, `Triangle`, `Saw`, `Saw HD`, `Square`, `Square HD`, `Add Saw3`, `Add Sqr3`, `Add Tri3`, `Add 12345`, `Add 1+2`, `Add 1+3`, `Add 1+4`, `Add 1+5`, `Add 1+6`, `Add 1+7`, `Add 1+8`, `Noise S/H`, `Noise White`, `Noise Pink`, `Noise Blue`.
- **Filters (11 Models):** `LPF 12/24`, `HPF 12/24`, `BPF 6/12`, `BRF 6/12`, `LPF MS-20`, `HPF MS-20`, `LPF POLY6`.
- **Modulation & FX:** Per-operator ADSR + Ratio/Fixed Hz + Detune + Feedback + Velocity, Filter EG, Pitch EG, 3 LFOs, 3 stereo FX slots.

## Independent Web Approximation Scope

Our web implementation models all **40 preset algorithms** with dynamic SVG topology visualization and tri-color mixer LEDs, all **6 operator modes**, all **23 waveforms**, per-operator ADSR/mode/wave/ratio/detune/feedback/mute editing, all **11 filter models**, stereo FX, and **14 original Altered-FM presets** (no Korg factory SysEx patches).
