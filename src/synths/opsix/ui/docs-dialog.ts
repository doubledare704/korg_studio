import { OP_WAVE_NAMES } from '../shared/algorithms.ts';

/**
 * Accessible native `<dialog closedby="any">` Korg opsix reference manual with
 * Safari pointer light-dismiss fallback. Append inside `.opsix-root` so it
 * inherits scoped theme variables.
 */
export function createOpsixDocsDialog(): HTMLDialogElement {
  const manualDialog = document.createElement('dialog');
  manualDialog.className = 'opsix-dialog';
  manualDialog.setAttribute('closedby', 'any');
  manualDialog.setAttribute('aria-labelledby', 'opsix-manual-title');
  manualDialog.innerHTML = `
    <div class="opsix-dialog__head">
      <h2 id="opsix-manual-title">Korg opsix — Altered FM Reference</h2>
      <button type="button" class="opsix-btn opsix-btn--compact" data-close-dialog="manual">CLOSE</button>
    </div>
    <div class="opsix-dialog__body">
      <p class="opsix-note">Independent Web Audio Altered-FM synthesizer inspired by Korg opsix documentation. Original engine &amp; presets — NOT Korg firmware or factory SysEx patches.</p>
      <h3>6 Operator Modes (Per Operator)</h3>
      <ul>
        <li><strong>FM:</strong> Classic phase/frequency modulation with self/cross-feedback &amp; ratio tuning.</li>
        <li><strong>Ring Mod (RM):</strong> Multiplies operator oscillator × incoming modulator for metallic bells &amp; gongs.</li>
        <li><strong>Filter (FLT):</strong> Per-operator resonant TPT SVF filter shaping incoming modulators &amp; its own oscillator.</li>
        <li><strong>Filter FM (FFM):</strong> Audio-rate modulator sweeps the per-operator TPT filter cutoff for screaming vocal/acid textures.</li>
        <li><strong>Wave Folder (WF):</strong> West-Coast multi-stage sine wavefolding driven by level and incoming modulation.</li>
        <li><strong>Effect (FX):</strong> Distortion, bit-reduction &amp; sample-hold crunch processor embedded inside the FM algorithm.</li>
      </ul>
      <h3>40 Algorithm Topologies</h3>
      <p><strong>Algorithms 1–32</strong> model the classic 6-operator DX7 routing topologies (stacks, pairs, Y-forks, fan-outs, additive parallel 6). <strong>Algorithms 33–40</strong> add extended opsix topologies including a 6-op tower, dual cross-feedback stacks, diamond cross-mod, and a ring cascade feedback loop (Algo 40). Click any operator box inside the OLED diagram to jump straight to editing it.</p>
      <h3>Operator Mixer Tri-Color LEDs</h3>
      <p><span class="opsix-legend-chip" data-role="carrier">C Carrier</span> Red sends straight to the stereo output. <span class="opsix-legend-chip" data-role="modulator">M Mod</span> Blue modulates downstream operators. <span class="opsix-legend-chip" data-role="hybrid">FB / C+M</span> Purple denotes hybrid carrier+modulator or feedback loop nodes.</p>
      <h3>23 Oscillator Waveforms</h3>
      <p>${OP_WAVE_NAMES.join(' · ')}</p>
      <h3>Controls &amp; Keyboard Shortcuts</h3>
      <ul>
        <li><strong>Rotary Knobs:</strong> Drag vertically to adjust · hold <kbd>Shift</kbd> for fine control · double-click to reset to default.</li>
        <li><strong>Keyboard:</strong> Play with pointer (supports glissando across keys), QWERTY (<kbd>Z–M</kbd> lower row, <kbd>Q–P</kbd> upper row), or Web MIDI keyboards with Pitch Bend, Mod Wheel &amp; Sustain pedal!</li>
        <li><strong>Global Engine:</strong> 16-voice polyphony · 11-model multimode filter (incl. MS-20 Korg-35 &amp; POLY6 ladder) · Filter &amp; Pitch EGs · 3 LFOs · Stereo Unison · Stereo FX Rack (Drive, Chorus/Ensemble/Phaser, Ping-Pong Delay, Hall Reverb).</li>
      </ul>
    </div>
  `;

  manualDialog
    .querySelector('[data-close-dialog="manual"]')
    ?.addEventListener('click', () => manualDialog.close());

  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const isOutside = (ev: PointerEvent): boolean => {
      const r = manualDialog.getBoundingClientRect();
      return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
    };
    let pressedOutside = false;
    manualDialog.addEventListener('pointerdown', (ev: PointerEvent) => {
      pressedOutside = isOutside(ev);
    });
    manualDialog.addEventListener('pointerup', (ev: PointerEvent) => {
      if (pressedOutside && isOutside(ev)) {
        manualDialog.close();
      }
    });
  }

  return manualDialog;
}
