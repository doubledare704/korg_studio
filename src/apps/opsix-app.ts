import { mountPanel } from '../synths/opsix/ui/panel.ts';
import type { MountedSynth } from './types.ts';
export function mountOpsix(container: HTMLElement): MountedSynth { return mountPanel(container); }
