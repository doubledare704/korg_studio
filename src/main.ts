import './styles/studio-switcher.css';

import { mountArp2600 } from './apps/arp2600-app.ts';
import { mountArp2600m } from './apps/arp2600m-app.ts';
import { mountMs20 } from './apps/ms20-app.ts';
import { mountModwave } from './apps/modwave-app.ts';
import { mountOpsix } from './apps/opsix-app.ts';
import { mountWavestate } from './apps/wavestate-app.ts';
import { StudioMidiMonitor } from './ui/midi-monitor.ts';
import type { MountedSynth } from './apps/types.ts';

type SynthId = 'arp2600' | 'arp2600m' | 'ms20' | 'modwave' | 'opsix' | 'wavestate';
type RouteId = SynthId | 'midi' | null;

interface SynthDefinition {
  readonly id: SynthId;
  readonly label: string;
  readonly tag: string;
  readonly subtitle: string;
  readonly accent: string;
  readonly title: string;
  readonly mount: (container: HTMLElement) => MountedSynth;
}

const HOME_TITLE = 'Korg Studio — Analog & Digital Synthesizers';
const MIDI_TITLE = 'MIDI Signal Monitor — Korg Studio';

const SYNTHS: readonly SynthDefinition[] = [
  {
    id: 'arp2600',
    label: 'Korg ARP 2600',
    tag: '4012 / 4072',
    subtitle: 'Semi-modular analog synthesizer with 3 VCOs, ring mod, S&H, and spring reverb',
    accent: '#ff7a2b',
    title: 'Korg ARP 2600 — Semi-Modular Web Synthesizer',
    mount: mountArp2600,
  },
  {
    id: 'arp2600m',
    label: 'Korg ARP 2600 M',
    tag: 'COMPACT / MOD CV',
    subtitle: '60% compact desktop reissue with KBD CV-1/2, MOD CV, rotary preamp, and compact spring reverb',
    accent: '#6ea0e6',
    title: 'Korg ARP 2600 M — Compact Semi-Modular Web Synthesizer',
    mount: mountArp2600m,
  },
  {
    id: 'ms20',
    label: 'Korg MS-20',
    tag: 'K35 / OTA',
    subtitle: 'Dual-filter semi-modular monosynth with ESP external signal processor',
    accent: '#ef4444',
    title: 'Korg MS-20 — Semi-Modular Web Synthesizer',
    mount: mountMs20,
  },
  {
    id: 'modwave',
    label: 'Korg modwave',
    tag: 'WAVETABLE',
    subtitle: 'Dual wavetable engine with Kaoss Physics and motion sequencing',
    accent: '#38bdf8',
    title: 'modwave-inspired Web Synthesizer',
    mount: mountModwave,
  },
  {
    id: 'opsix',
    label: 'Korg opsix',
    tag: 'ALTERED FM',
    subtitle: 'Six-operator altered FM synthesizer with 40 algorithms and multi-mode filters',
    accent: '#f59e0b',
    title: 'opsix-inspired Web Synthesizer',
    mount: mountOpsix,
  },
  {
    id: 'wavestate',
    label: 'Korg wavestate',
    tag: 'WAVE SEQUENCE',
    subtitle: 'Polyrhythmic wave-sequencing engine with vector blending and stereo FX',
    accent: '#a78bfa',
    title: 'wavestate-inspired Web Synthesizer',
    mount: mountWavestate,
  },
];

function resolveRouteFromLocation(): RouteId {
  const hashClean = window.location.hash.replace(/^#\/?/, '').replace(/\/+$/, '');
  if (hashClean === 'midi') return 'midi';
  if (hashClean && SYNTHS.some((s) => s.id === hashClean)) {
    return hashClean as SynthId;
  }
  const pathClean = window.location.pathname.replace(/^\/+/, '').replace(/\/+$/, '');
  if (!window.location.hash && pathClean === 'midi') return 'midi';
  if (!window.location.hash && pathClean && SYNTHS.some((s) => s.id === pathClean)) {
    return pathClean as SynthId;
  }
  return null;
}

function renderHomePage(container: HTMLElement): void {
  const main = document.createElement('main');
  main.className = 'studio-home';

  const panel = document.createElement('section');
  panel.className = 'studio-home__panel';
  panel.setAttribute('aria-labelledby', 'studio-home-title');

  const stripe = document.createElement('div');
  stripe.className = 'studio-home__stripe';
  stripe.setAttribute('aria-hidden', 'true');

  const header = document.createElement('header');
  header.className = 'studio-home__header';

  const brandRow = document.createElement('div');
  brandRow.className = 'studio-home__brand-row';
  const dot = document.createElement('span');
  dot.className = 'studio-home__led';
  dot.setAttribute('aria-hidden', 'true');
  const wordmark = document.createElement('span');
  wordmark.className = 'studio-home__wordmark';
  wordmark.textContent = 'KORG';
  const title = document.createElement('h1');
  title.id = 'studio-home-title';
  title.className = 'studio-home__title';
  title.textContent = 'STUDIO';
  brandRow.append(dot, wordmark, title);

  const desc = document.createElement('p');
  desc.className = 'studio-home__subtitle';
  desc.textContent = 'Select a synthesizer to launch its full dedicated workstation.';

  header.append(brandRow, desc);

  const nav = document.createElement('nav');
  nav.className = 'studio-home__grid';
  nav.setAttribute('aria-label', 'Choose synthesizer');

  for (const def of SYNTHS) {
    const link = document.createElement('a');
    link.className = 'studio-synth-btn';
    link.href = `#/${def.id}`;
    link.style.setProperty('--synth-accent', def.accent);

    const led = document.createElement('span');
    led.className = 'studio-synth-btn__led';
    led.setAttribute('aria-hidden', 'true');

    const body = document.createElement('span');
    body.className = 'studio-synth-btn__body';

    const top = document.createElement('span');
    top.className = 'studio-synth-btn__top';
    const name = document.createElement('span');
    name.className = 'studio-synth-btn__name';
    name.textContent = def.label;
    const tag = document.createElement('span');
    tag.className = 'studio-synth-btn__tag';
    tag.textContent = def.tag;
    top.append(name, tag);

    const sub = document.createElement('span');
    sub.className = 'studio-synth-btn__sub';
    sub.textContent = def.subtitle;

    body.append(top, sub);

    const arrow = document.createElement('span');
    arrow.className = 'studio-synth-btn__arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '→';

    link.append(led, body, arrow);
    nav.appendChild(link);
  }

  const midiTool = document.createElement('a');
  midiTool.className = 'studio-synth-btn studio-synth-btn--utility';
  midiTool.href = '#/midi';
  midiTool.style.setProperty('--synth-accent', '#34d399');

  const midiLed = document.createElement('span');
  midiLed.className = 'studio-synth-btn__led';
  midiLed.setAttribute('aria-hidden', 'true');

  const midiBody = document.createElement('span');
  midiBody.className = 'studio-synth-btn__body';
  const midiTop = document.createElement('span');
  midiTop.className = 'studio-synth-btn__top';
  const midiName = document.createElement('span');
  midiName.className = 'studio-synth-btn__name';
  midiName.textContent = 'MIDI Signal Monitor';
  const midiTag = document.createElement('span');
  midiTag.className = 'studio-synth-btn__tag';
  midiTag.textContent = 'LOGGER';
  midiTop.append(midiName, midiTag);
  const midiSub = document.createElement('span');
  midiSub.className = 'studio-synth-btn__sub';
  midiSub.textContent =
    'Inspect Launchkey Mini & controller MIDI codes live, label knobs/pads, and copy the map';
  midiBody.append(midiTop, midiSub);

  const midiArrow = document.createElement('span');
  midiArrow.className = 'studio-synth-btn__arrow';
  midiArrow.setAttribute('aria-hidden', 'true');
  midiArrow.textContent = '→';

  midiTool.append(midiLed, midiBody, midiArrow);
  nav.appendChild(midiTool);

  panel.append(stripe, header, nav);
  main.appendChild(panel);
  container.appendChild(main);
}

function bootstrapStudio(): void {
  const appRoot = document.getElementById('app');
  if (!appRoot) return;

  const frame = document.createElement('div');
  frame.className = 'studio-frame';

  const midiMonitor = new StudioMidiMonitor();

  const host = document.createElement('div');
  host.className = 'studio-host';
  frame.append(midiMonitor.bar, host, midiMonitor.getDrawerElement());
  appRoot.appendChild(frame);

  let activeId: RouteId = null;
  let mounted: MountedSynth | null = null;

  const disposeCurrent = (): void => {
    if (mounted) {
      mounted.dispose();
      mounted = null;
    }
    host.innerHTML = '';
    activeId = null;
  };

  const renderRoute = (): void => {
    const nextId = resolveRouteFromLocation();
    midiMonitor.setRoute(nextId);

    if (nextId === null) {
      disposeCurrent();
      document.title = HOME_TITLE;
      delete document.documentElement.dataset.synth;
      renderHomePage(host);
      return;
    }

    if (activeId === nextId && mounted) return;

    if (nextId === 'midi') {
      disposeCurrent();
      activeId = 'midi';
      document.title = MIDI_TITLE;
      document.documentElement.dataset.synth = 'midi';
      mounted = midiMonitor.mountFullPage(host);
      return;
    }

    const def = SYNTHS.find((s) => s.id === nextId);
    if (!def) return;

    disposeCurrent();
    activeId = def.id;
    document.title = def.title;
    document.documentElement.dataset.synth = def.id;
    mounted = def.mount(host);
  };

  window.addEventListener('hashchange', renderRoute);
  renderRoute();
}

bootstrapStudio();
