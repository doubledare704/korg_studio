import { el } from './controls.ts';

export function createModwaveDocsDialog(): HTMLDialogElement {
  const manualDialog = document.createElement('dialog');
  manualDialog.className = 'mw-dialog';
  manualDialog.setAttribute('closedby', 'any');
  manualDialog.setAttribute('aria-labelledby', 'mw-manual-title');

  const dHead = el('div', 'mw-dialog__head');
  const dTitle = el('h2', 'mw-dialog__title', 'Korg modwave — Reference Manual');
  dTitle.id = 'mw-manual-title';
  const dClose = el('button', 'mw-btn mw-btn--sm', 'CLOSE');
  dClose.type = 'button';
  dClose.addEventListener('click', () => manualDialog.close());
  dHead.append(dTitle, dClose);

  const dBody = el('div', 'mw-dialog__body');
  const addSection = (heading: string, content: string): void => {
    const sec = el('section', 'mw-dialog__section');
    sec.append(el('h3', '', heading), el('p', '', content));
    dBody.appendChild(sec);
  };
  addSection(
    'Original Mathematical Approximation',
    'This synthesizer uses 12 procedurally generated wavetable banks (16 frames each = 192 waves) and original factory patches. It contains no Korg proprietary firmware, ROM samples, or factory programs.',
  );
  addSection(
    '13 Real-Time Wavetable Morphs',
    'Oscillator 1 combines Bank A and Bank B via A/B Blend, then applies real-time phase/amplitude morphing: None, Sync, Windowed Sync, Stretch, Flip, Mirror, Mirror Stretch, Narrow, Narrow Stretch, Windowed Narrow, W.NarrowStretch, FM (Osc 1 → Osc 2), and AM / Ring (Osc 1 × Osc 2).',
  );
  addSection(
    'Kaoss Physics 2D Engine',
    'Click and flick the ball across the 2D pad to launch it with real velocity. Gravity pulls along the Tilt angle, Friction damps speed, and Bounce controls wall restitution. Every wall bounce emits a brief cutoff sparkle impulse.',
  );
  addSection(
    'Motion Sequencing 2.0',
    'Three independent 16-step lanes (Pitch semitones, Shape/Position offset, Mod filter/morph offset) run smoothly or stepped against the master clock. Drag across bars to paint sequences live.',
  );
  addSection(
    'Controls & Shortcuts',
    'Drag rotary knobs vertically (hold Shift for fine control, double-click to reset). Play via Web MIDI, pointer glissando on the 37-key bed, or QWERTY keys (Z–M lower octave, Q–P upper octave).',
  );

  manualDialog.append(dHead, dBody);
  return manualDialog;
}
