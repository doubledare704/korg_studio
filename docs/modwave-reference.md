# Korg modwave — Hardware Research Reference

Sources: [Korg modwave overview](https://www.korg.com/us/products/synthesizers/modwave/), [owner's manual](https://cdn.korg.com/us/support/download/files/cd63e29dad91d9541dc52099f748357f.pdf), [mk II specifications](https://www.korg.com/us/products/synthesizers/modwave_mk2/specifications.php), [Sound On Sound review](https://www.soundonsound.com/reviews/korg-modwave).

## Visual Identity & Panel Layout

- **Chassis & Accents:** Matte dark-gray/black chassis with fiery **red/orange/crimson** trim, red LED accents, white legends, crisp OLED screen, 37-key keyboard (`C2–C5`), Pitch & Mod wheels, 4 programmable Mod Knobs, dedicated Oscillator/Filter/EG/FX knobs, and the signature square **Kaoss Physics** X/Y pad.

## Architecture & Engine

- **Dual Oscillators:** Osc 1 & Osc 2 (wavetable + A/B phase-synchronous blend) plus Sub oscillator and Noise generator. Original hardware ships >200 wavetables (up to 64 waves each) and 30+ load-time Modifiers.
- **Exact 13 Real-Time Morph Types:**
  1. `None` (unaltered wavetable)
  2. `Sync` (hard-sync reset)
  3. `Windowed Sync` (band-softened sync)
  4. `Stretch` (asymmetric phase warp / PWM-like)
  5. `Flip` (invert polarity past morph point)
  6. `Mirror` (symmetric half-cycle reflection)
  7. `Mirror Stretch` (mirror + double stretch)
  8. `Narrow` (compress cycle + zero pad)
  9. `Narrow Stretch` (narrow + stretch)
  10. `Windowed Narrow` (anti-aliased narrow window)
  11. `W.NarrowStretch` (windowed narrow + stretch)
  12. `FM` (Osc 1 phase-modulates Osc 2)
  13. `AM` / `Ring Mod` (Osc 1 amplitude/ring-modulates Osc 2)
- **Kaoss Physics:** Dynamic X/Y ball physics engine with Friction, Gravity, Tilt angle, and Wall Bounce restitution; outputs continuous X/Y coordinates plus bounce trigger energy as modulation sources.
- **Motion Sequencing 2.0:** Decoupled Timing, Pitch, Shape, and Modulation step lanes with independent lengths, loop bounds, and smoothing.
- **Filters (11 Models):** `LPF 12/24`, `HPF 12/24`, `BPF 6/12`, `BRF 6/12`, `LPF MS-20`, `HPF MS-20`, `LPF POLY6`.
- **Effects:** Pre FX, Mod FX, Delay, Reverb, and Master EQ.

## Independent Web Approximation Scope

Our web implementation uses **12 original procedural wavetable banks** (16 frames each), all **13 morph types**, live **Kaoss Physics ball simulation**, editable **Motion Seq 2.0 lanes**, stereo unison, all **11 filter models**, stereo FX rack, and **14 original presets** (no Korg ROM wavetables or proprietary multisamples).
