import { mountPanel } from '../synths/modwave/ui/panel.ts';
import type { MountedSynth } from './types.ts';
export function mountModwave(container: HTMLElement): MountedSynth { return mountPanel(container); }
