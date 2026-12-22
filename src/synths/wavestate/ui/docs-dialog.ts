import { makeEl } from './knob-control.ts';

const GUIDE_ITEMS: readonly string[] = [
  'Wave Sequencing 2.0 separates Timing, Sample, Pitch, Shape, Gate, and Step Seq into 6 independent lanes. Set different LEN (1–8) and LP Start values per lane to generate evolving polyrhythms that never feel static.',
  'Vector Joystick morphs smoothly across 4 independent stereo Layers: A (top-left, Sample Lane driven), B (top-right), C (bottom-right), and D (bottom-left). Switch between Smooth (classic equal-power Wavestation crossfade) and Loud (boosted constant headroom).',
  'Fit-to-Scale locks the Pitch lane strictly into Major, Minor, Pentatonic, Dorian, Lydian, or Whole Tone. Step Seq modulates Cutoff, Vector XY, or Stereo Pan.',
  '11 Filter models include clean TPT/ZDF 2/4-pole SVF filters, the 2× oversampled MS-20 Korg-35 Sallen-Key HPF/LPF, and a warm 4-pole Polysix ladder.',
  'Play with the 37-key keyboard (pointer glissando), QWERTY keys (Z–M lower octave, Q–P upper octave), or any Web MIDI controller.',
  'Disclaimer: This web synthesizer is an independent procedural approximation inspired by Korg wavestate concepts. All 16 instruments are mathematically synthesized multi-wave approximations — no Korg proprietary ROM samples or firmware are used.',
];

/**
 * Native `<dialog closedby="any">` reference manual for Korg wavestate, with
 * Safari pointer light-dismiss fallback. Mount inside `.wavestate-root` so
 * scoped theme styles apply.
 */
export function createWavestateDocsDialog(): HTMLDialogElement {
  const manualDialog = makeEl('dialog', 'ws-dialog');
  manualDialog.setAttribute('closedby', 'any');
  manualDialog.setAttribute('aria-label', 'Korg wavestate Reference Manual');

  const mInner = makeEl('div', 'ws-dialog__inner');
  const mHead = makeEl('div', 'ws-dialog__head');
  const mCloseBtn = makeEl('button', 'ws-btn', 'CLOSE');
  mCloseBtn.type = 'button';
  mHead.append(makeEl('h2', undefined, 'Korg wavestate · Wave Sequencing 2.0 Guide'), mCloseBtn);

  const mList = makeEl('ul');
  for (const text of GUIDE_ITEMS) {
    mList.appendChild(makeEl('li', undefined, text));
  }

  mInner.append(mHead, mList);
  manualDialog.appendChild(mInner);
  mCloseBtn.addEventListener('click', () => manualDialog.close());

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
