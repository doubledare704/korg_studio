import { mountPanel } from '../synths/wavestate/ui/panel.ts';
import type { MountedSynth } from './types.ts';
export function mountWavestate(container: HTMLElement): MountedSynth { return mountPanel(container); }
