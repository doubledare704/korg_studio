import './styles/studio-switcher.css';

import { mountArp2600 } from './apps/arp2600-app.ts';
import { mountMs20 } from './apps/ms20-app.ts';
import { mountModwave } from './apps/modwave-app.ts';
import { mountOpsix } from './apps/opsix-app.ts';
import { mountWavestate } from './apps/wavestate-app.ts';
import type { MountedSynth } from './apps/types.ts';

type SynthId = 'arp2600' | 'ms20' | 'modwave' | 'opsix' | 'wavestate';

interface SynthDefinition {
  readonly id: SynthId;
  readonly label: string;
  readonly tag: string;
  readonly title: string;
  readonly mount: (container: HTMLElement) => MountedSynth;
}

const SYNTH_STORAGE_KEY = 'korg_studio_active_synth_v1';

const SYNTHS: readonly SynthDefinition[] = [
  {
    id: 'arp2600',
    label: 'Korg ARP 2600',
    tag: '4012 / 4072',
    title: 'Korg ARP 2600 — Semi-Modular Web Synthesizer',
    mount: mountArp2600,
  },
  {
    id: 'ms20',
    label: 'Korg MS-20',
    tag: 'K35 / OTA',
    title: 'Korg MS-20 — Semi-Modular Web Synthesizer',
    mount: mountMs20,
  },
  { id: 'modwave', label: 'Korg modwave', tag: 'WAVETABLE', title: 'modwave-inspired Web Synthesizer', mount: mountModwave },
  { id: 'opsix', label: 'Korg opsix', tag: 'ALTERED FM', title: 'opsix-inspired Web Synthesizer', mount: mountOpsix },
  { id: 'wavestate', label: 'Korg wavestate', tag: 'WAVE SEQUENCE', title: 'wavestate-inspired Web Synthesizer', mount: mountWavestate },
];

function readStoredSynth(): SynthId {
  try {
    const raw = localStorage.getItem(SYNTH_STORAGE_KEY);
    if (SYNTHS.some(s => s.id === raw)) return raw as SynthId;
  } catch {
    // Ignore storage restrictions.
  }
  return 'arp2600';
}

function saveStoredSynth(id: SynthId): void {
  try {
    localStorage.setItem(SYNTH_STORAGE_KEY, id);
  } catch {
    // Ignore storage restrictions.
  }
}

function bootstrapStudio(): void {
  const appRoot = document.getElementById('app');
  if (!appRoot) return;

  const switcher = document.createElement('nav');
  switcher.className = 'studio-switcher';
  switcher.setAttribute('aria-label', 'Synthesizer selector');

  const brand = document.createElement('div');
  brand.className = 'studio-switcher__brand';
  const dot = document.createElement('span');
  dot.className = 'studio-switcher__dot';
  dot.setAttribute('aria-hidden', 'true');
  const brandText = document.createElement('span');
  brandText.textContent = 'Korg Analog Studio';
  brand.append(dot, brandText);

  const tabs = document.createElement('div');
  tabs.className = 'studio-switcher__tabs';
  tabs.setAttribute('role', 'group');
  tabs.setAttribute('aria-label', 'Choose synthesizer');

  const host = document.createElement('div');
  host.className = 'studio-host';

  let activeId: SynthId | null = null;
  let mounted: MountedSynth | null = null;
  const tabButtons = new Map<SynthId, HTMLButtonElement>();

  const selectSynth = (id: SynthId): void => {
    if (activeId === id && mounted) return;
    const def = SYNTHS.find((s) => s.id === id) ?? SYNTHS[0];
    if (!def) return;

    if (mounted) {
      mounted.dispose();
      mounted = null;
    }
    host.innerHTML = '';

    activeId = def.id;
    document.title = def.title;
    document.documentElement.dataset.synth = def.id;
    saveStoredSynth(def.id);

    for (const [btnId, btn] of tabButtons) {
      btn.setAttribute('aria-pressed', btnId === def.id ? 'true' : 'false');
    }

    mounted = def.mount(host);
  };

  for (const def of SYNTHS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'studio-switcher__tab';
    btn.setAttribute('aria-pressed', 'false');

    const label = document.createElement('span');
    label.textContent = def.label;
    const tag = document.createElement('span');
    tag.className = 'studio-switcher__tag';
    tag.textContent = def.tag;

    btn.append(label, tag);
    btn.addEventListener('click', () => selectSynth(def.id));
    tabButtons.set(def.id, btn);
    tabs.appendChild(btn);
  }

  switcher.append(brand, tabs);
  appRoot.append(switcher, host);

  selectSynth(readStoredSynth());
}

bootstrapStudio();
