# Korg wavestate — Hardware Research Reference

Sources: [Korg wavestate overview](https://www.korg.com/us/products/synthesizers/wavestate/), [owner's manual — Wave Sequencing](https://cdn.korg.com/us/support/download/files/a62ee53a54db0504b02298780904be5d.pdf), [OS 2.0 release notes](https://www.korg.com/us/products/synthesizers/wavestate/specifications.php).

## Visual Identity & Panel Layout

- **Chassis & Accents:** Matte **deep midnight-blue / charcoal-blue** front panel, crisp **white** legends, electric **ice-blue / indigo** highlights, warm **amber-gold** OLED & step-playhead accents, 37-key keyboard (`C2–C5`), **Vector Joystick** (A/B/C/D), 8 Macro Mod Knobs, and direct Wave Sequence lane controls.

## Wave Sequencing 2.0 Architecture

Unlike the fixed linear steps of the 1990 Wavestation, Wave Sequencing 2.0 decouples every step attribute into independent parallel **Lanes** (each with its own step count, start/end, and loop bounds):

- **Timing Lane:** Step duration and crossfade overlap (tempo-synced or free).
- **Sample Lane:** Instrument/multisample selection per step with smooth crossfading.
- **Pitch Lane:** Semitone transposition per step with **Fit to Scale** quantization (OS 2.0).
- **Shape Lane:** Amplitude contour shape per step (pluck, flat, swell).
- **Gate Lane:** Active note duration fraction per step (staccato to legato).
- **Step Seq Lane:** Per-step modulation value routed to filter cutoff, vector position, or pan.
- **Step Probability:** Per-step trigger likelihood for generative variation.
- **Master Lane:** Optional global reset clock restarting all lanes together.

## Vector Synthesis & Layering

- **4 Layers (A / B / C / D):** Independent instrument source, octave, detune, pan, level, and cutoff offset blended in real time by the **Vector Joystick** (X/Y pad) and **Vector Envelope**.
- **Vector Volume Curve (OS 2.0):**
  - `Smooth`: Equal-power organic crossfade (classic Wavestation feel).
  - `Loud`: Constant peak headroom curve (original wavestate behavior).
- **Filters (11 Models):** `LPF 12/24`, `HPF 12/24`, `BPF 6/12`, `BRF 6/12`, `LPF MS-20`, `HPF MS-20`, `LPF POLY6`.
- **Effects:** Pre FX, Mod FX, Stereo Delay, Master Reverb, and EQ.

## Independent Web Approximation Scope

Our web implementation uses **16 original procedural multi-wave instrument voices** (not Korg's multi-GB PCM ROM sample library), **6 truly independent polyrhythmic Wave Sequencing 2.0 lanes** with live playhead LEDs and Fit-to-Scale quantization, **4 Layers (A–D)** with interactive **Vector Joystick (`Smooth`/`Loud`)**, all **11 filter models**, stereo FX, and **14 original presets**.
