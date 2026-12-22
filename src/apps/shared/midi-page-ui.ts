import type { MidiPageSnapshot } from '../../audio/midi-pager.ts';

export interface MidiPageHighlighter<P extends string> {
  setMidiConnected(connected: boolean): void;
  applyPage(snapshot: MidiPageSnapshot<P>, scrollIntoView: boolean): void;
  pulse(snapshot: MidiPageSnapshot<P>): void;
  dispose(): void;
}

export interface MidiPageHighlighterOptions<P extends string> {
  readonly pageElements: ReadonlyMap<string, HTMLElement>;
  readonly getControlElement: (param: P) => HTMLElement | undefined;
}

const PULSE_MS = 460;

export function createMidiPageHighlighter<P extends string>(
  options: MidiPageHighlighterOptions<P>,
): MidiPageHighlighter<P> {
  let midiConnected = false;
  let activeEl: HTMLElement | null = null;
  let badgedControls: HTMLElement[] = [];
  let currentSnapshot: MidiPageSnapshot<P> | null = null;
  let pulseTimer: number | null = null;

  const clearControlBadges = (): void => {
    for (const el of badgedControls) {
      delete el.dataset.midiCc;
    }
    badgedControls = [];
  };

  const clearActiveElement = (): void => {
    if (activeEl) {
      delete activeEl.dataset.midiPageActive;
      delete activeEl.dataset.midiPageBadge;
      delete activeEl.dataset.midiPagePulse;
      delete activeEl.dataset.midiPageRow;
      activeEl = null;
    }
  };

  const clearPulseTimer = (): void => {
    if (pulseTimer !== null) {
      window.clearTimeout(pulseTimer);
      pulseTimer = null;
    }
  };

  const syncVisuals = (snapshot: MidiPageSnapshot<P>, scrollIntoView: boolean): void => {
    currentSnapshot = snapshot;
    clearActiveElement();
    clearControlBadges();

    if (!midiConnected) return;

    const target = options.pageElements.get(snapshot.page.id);
    if (!target) return;

    activeEl = target;
    target.dataset.midiPageActive = 'true';
    target.dataset.midiPageBadge = snapshot.badgeText;
    target.dataset.midiPageRow = String(snapshot.page.row);

    for (const item of snapshot.mapped) {
      const ctrlEl = options.getControlElement(item.param);
      if (ctrlEl) {
        ctrlEl.dataset.midiCc = `CC${item.cc}`;
        badgedControls.push(ctrlEl);
      }
    }

    if (scrollIntoView && typeof target.scrollIntoView === 'function') {
      const reduced =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      target.scrollIntoView({
        block: 'nearest',
        inline: 'nearest',
        behavior: reduced ? 'instant' : 'smooth',
      });
    }
  };

  return {
    setMidiConnected(connected: boolean): void {
      midiConnected = connected;
      if (!connected) {
        clearPulseTimer();
        clearActiveElement();
        clearControlBadges();
        return;
      }
      if (currentSnapshot) {
        syncVisuals(currentSnapshot, false);
      }
    },

    applyPage(snapshot: MidiPageSnapshot<P>, scrollIntoView: boolean): void {
      syncVisuals(snapshot, scrollIntoView);
    },

    pulse(snapshot: MidiPageSnapshot<P>): void {
      currentSnapshot = snapshot;
      if (!midiConnected) return;
      const target = options.pageElements.get(snapshot.page.id);
      if (!target) return;
      if (activeEl !== target) {
        syncVisuals(snapshot, false);
      }
      clearPulseTimer();
      delete target.dataset.midiPagePulse;
      // Force reflow so rapid knob sweeps restart the border flash cleanly.
      void target.offsetWidth;
      target.dataset.midiPagePulse = 'true';
      pulseTimer = window.setTimeout(() => {
        pulseTimer = null;
        if (activeEl === target) {
          delete target.dataset.midiPagePulse;
        }
      }, PULSE_MS);
    },

    dispose(): void {
      clearPulseTimer();
      clearActiveElement();
      clearControlBadges();
    },
  };
}
