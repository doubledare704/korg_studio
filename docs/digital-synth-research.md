# Korg Digital Synthesizers — Verified Research & Architecture Overview

Reference specification for the independent web recreations of the **Korg modwave**, **Korg opsix**, and **Korg wavestate** (original 37-key hardware baselines). These instruments share a modern digital polyphonic platform without analog CV patchbays.

All three web instruments reuse our shared pure-TypeScript digital DSP library in [`src/dsp/digital/`](../src/dsp/digital/):

- `envelope.ts` — Exponential RC-curved ADSR & pitch envelopes (`ExpAdsrEnvelope`, `PitchEnvelope`).
- `lfo.ts` — 7-shape LFO (`Sine`, `Tri`, `Saw ↓`, `Saw ↑`, `Square`, `S&H`, `Random`) with fade-in.
- `multimode-filter.ts` — All **11 filter models** (`LPF 12/24`, `HPF 12/24`, `BPF 6/12`, `BRF 6/12`, real 2× oversampled ZDF/TPT `LPF MS-20` & `HPF MS-20` reusing `Ms20SallenKeyFilter`, and warm 4-pole `LPF POLY6`).
- `stereo-fx.ts` — Pre-allocated zero-alloc stereo FX rack (Pre Drive, Stereo Chorus / 3-phase Ensemble / 4-stage Phaser, Ping-Pong Delay, 4-comb + 2-allpass Hall Reverb, M/S Stereo Width).
- `wave-banks.ts` — Original procedural wavetable banks (12 × 16 frames = 192 single-cycle waves for modwave) and 16 synthesized multi-wave instrument voices (for wavestate).

## Fidelity & Asset Notice

Korg's factory multisample ROM libraries, proprietary wavetable banks, firmware DSP equations, and factory SysEx presets are **not** included in this repository. All wavetables, instrument waveforms, presets, and DSP modules are independently authored approximations inspired by Korg's public manuals and hardware reviews.

## Instrument References

- [Korg modwave reference](modwave-reference.md) — Dual wavetable oscillators, 13 real-time morph types, Kaoss Physics ball simulation, Motion Sequencing 2.0, red/black hardware aesthetic.
- [Korg opsix reference](opsix-reference.md) — 6-operator Altered FM, 40 preset algorithms (DX7 1–32 + opsix 33–40), 6 operator modes, 23 waveforms, Red/Blue/Purple LED mixer.
- [Korg wavestate reference](wavestate-reference.md) — Wave Sequencing 2.0 (6 independent lanes), 4 Layers (A/B/C/D), Vector Joystick (`Smooth`/`Loud`), midnight-blue/amber hardware aesthetic.

## Primary Sources

- [Korg modwave manual](https://cdn.korg.com/us/support/download/files/cd63e29dad91d9541dc52099f748357f.pdf) · [modwave mk II specs](https://www.korg.com/us/products/synthesizers/modwave_mk2/specifications.php)
- [Korg opsix manual](https://cdn.korg.com/us/support/download/files/26bb0d1f2e7a4aede60804e7484c6194.pdf) · [opsix mk II specs](https://www.korg.com/us/products/synthesizers/opsix_mk2/specifications.php)
- [Korg wavestate manual](https://cdn.korg.com/us/support/download/files/a6b8a755cab87e6ee27e3d4335ef0e2b.pdf) · [wavestate mk II specs](https://www.korg.com/us/products/synthesizers/wavestate_mk2/specifications.php)
