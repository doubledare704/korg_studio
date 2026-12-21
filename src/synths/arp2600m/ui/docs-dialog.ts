import { ARP2600M_JACK_SPECS, type Arp2600mJackSpec } from '../shared/patch-spec.ts';

interface TabDef {
  readonly id: string;
  readonly label: string;
  readonly buildContent: () => HTMLElement;
}

function buildSignalFlowPanel(): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'm2600-docs-panel-inner';
  wrap.innerHTML = `
    <p>
      The <strong>Korg ARP 2600 M</strong> condenses the iconic 1971 semi-modular synthesizer into
      a 60%-scale portable instrument while keeping the full 3-oscillator, switchable dual-filter,
      ring-modulator, and spring-reverb architecture. Every input jack is internally <em>normalled</em>
      so it plays immediately with zero patch cables — plugging into any jack breaks its default link.
    </p>
    <div class="m2600-docs-flow-chain" role="region" aria-label="Primary audio signal flow">
      <div class="m2600-docs-flow-node"><strong>3 × VCO (4027-1)</strong>Saw, Sqr, Tri, Sine, Pulse + Noise &amp; Ring</div>
      <span class="m2600-docs-flow-arrow" aria-hidden="true">→</span>
      <div class="m2600-docs-flow-node"><strong>VCF 4012 / 4072</strong>24 dB/oct Resonant Lowpass</div>
      <span class="m2600-docs-flow-arrow" aria-hidden="true">→</span>
      <div class="m2600-docs-flow-node"><strong>VCA (4019)</strong>AR (Lin) &amp; ADSR (Exp)</div>
      <span class="m2600-docs-flow-arrow" aria-hidden="true">→</span>
      <div class="m2600-docs-flow-node"><strong>Mixer + Spring Rev</strong>Pan, Dual Speakers &amp; Power SW</div>
    </div>
    <div class="m2600-docs-flow-chain" role="region" aria-label="Control and modulation signal flow">
      <div class="m2600-docs-flow-node"><strong>microKEY-37 / MIDI</strong>KBD CV-1, KBD CV-2, MOD CV (0–+7 V)</div>
      <span class="m2600-docs-flow-arrow" aria-hidden="true">→</span>
      <div class="m2600-docs-flow-node"><strong>4-Way Multiple</strong>Passive bus (M1–M4)</div>
      <span class="m2600-docs-flow-arrow" aria-hidden="true">→</span>
      <div class="m2600-docs-flow-node"><strong>ADSR / AR &amp; S&amp;H</strong>Int Clock + Electronic Switch</div>
      <span class="m2600-docs-flow-arrow" aria-hidden="true">→</span>
      <div class="m2600-docs-flow-node"><strong>Voltage Processors</strong>Inverters, ±10 V refs &amp; Lag</div>
    </div>
    <p>
      <strong>Tip:</strong> Patch <code>MOD CV</code> (bottom-left rail) to <code>VCF KYBD CV</code>,
      <code>VCO-2 PWM</code>, or a <code>MULTIPLE</code> bus to route MIDI CC#01 Mod Wheel
      expression anywhere on the panel.
    </p>
  `;
  return wrap;
}

function buildCompareMvsFsPanel(): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'm2600-docs-panel-inner';
  wrap.innerHTML = `
    <p>
      Korg engineered the <strong>2600 M</strong> as a compact, travel-ready desktop reissue paired
      with any USB/MIDI controller such as the bundled <strong>microKEY-37</strong>:
    </p>
    <div class="m2600-docs-compare-grid">
      <article class="m2600-docs-card">
        <h3>Korg ARP 2600 M (Compact)</h3>
        <ul>
          <li><strong>Form factor:</strong> 60% desktop chassis in a compact black Tolex cabinet with lower skirt.</li>
          <li><strong>Faders &amp; Preamp:</strong> Odyssey-style non-LED slider caps with crisp white stripes plus a rotary <strong>Preamp GAIN</strong> knob and dedicated <strong>ENV FOL</strong> slider.</li>
          <li><strong>Front-panel CV Rail:</strong> Dedicated <strong>KBD CV-1</strong>, <strong>KBD CV-2</strong>, and <strong>MOD CV</strong> (0..+7 V CC#01) outputs above the 4-way <code>MULTIPLE</code>.</li>
          <li><strong>Output &amp; Power:</strong> Independent <strong>LEFT / RIGHT SPEAKER</strong> faders, right-edge <strong>ON / STANDBY</strong> power switch, red pilot lamp, and compact spring reverb.</li>
          <li><strong>Controller:</strong> USB-MIDI companion (37-key microKEY-37) with Pitch/Mod wheels &amp; Mono/Duo allocation.</li>
        </ul>
      </article>
      <article class="m2600-docs-card">
        <h3>Korg ARP 2600 FS (Full-Size)</h3>
        <ul>
          <li><strong>Form factor:</strong> Full 1:1 1971 scale aluminum wing-case with integrated top lid.</li>
          <li><strong>Faders &amp; Preamp:</strong> Larger illuminated LED slider caps and horizontal preamp gain slider.</li>
          <li><strong>Front-panel CV Rail:</strong> Single <code>KBD CV</code> jack above <code>MULTIPLE</code>; companion ARP 3620 holds LFO &amp; extra CV jacks.</li>
          <li><strong>Output &amp; Power:</strong> Single master volume fader, longer mechanical spring tank, and integrated duophonic ARP 3620 keyboard.</li>
        </ul>
      </article>
    </div>
  `;
  return wrap;
}

function buildFilterTypesPanel(): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'm2600-docs-panel-inner';
  wrap.innerHTML = `
    <p>
      Flip the <strong>TYPE</strong> switch in the VCF bay to audition both classic ARP 2600
      4-pole (24 dB/oct) lowpass filter topologies in real time:
    </p>
    <div class="m2600-docs-compare-grid">
      <article class="m2600-docs-card">
        <h3>TYPE I · 4012 (Early)</h3>
        <ul>
          <li>Models the early discrete transistor-ladder 4012 submodule from 1971 Blue Marvin &amp; Grey Meanie builds.</li>
          <li>Open upper-register bandwidth reaching cleanly into ultrasonic sheen.</li>
          <li>Bold, singing self-oscillation with punchy mid-range harmonic grit.</li>
          <li>Ideal for classic funk basses, soaring synth leads, and percussive filter zaps.</li>
        </ul>
      </article>
      <article class="m2600-docs-card">
        <h3>TYPE II · 4072 (Late)</h3>
        <ul>
          <li>Models the later encapsulated 4072 ladder revision designed for tighter linearity.</li>
          <li>Characteristic slight high-end ceiling (~9.4 kHz roll-off) for smoother vintage warmth.</li>
          <li>Refined, creamy resonance response across wide envelope sweeps.</li>
          <li>Ideal for warm brass stabs, mellow flute leads, and dark cinematic drones.</li>
        </ul>
      </article>
    </div>
  `;
  return wrap;
}

function buildNormalledTablePanel(): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'm2600-docs-panel-inner m2600-docs-table-wrap';

  const table = document.createElement('table');
  table.className = 'm2600-docs-table';

  const caption = document.createElement('caption');
  caption.textContent = `Complete Korg ARP 2600 M Patchbay Reference (${ARP2600M_JACK_SPECS.length} jacks)`;
  table.appendChild(caption);

  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  for (const col of ['Module', 'Jack', 'Direction', 'Signal', 'Normalled From']) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = col;
    headRow.appendChild(th);
  }
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');
  for (const spec of ARP2600M_JACK_SPECS as readonly Arp2600mJackSpec[]) {
    const tr = document.createElement('tr');

    const modCell = document.createElement('td');
    modCell.textContent = spec.module.toUpperCase();

    const jackCell = document.createElement('th');
    jackCell.scope = 'row';
    jackCell.textContent = `${spec.label} (${spec.id})`;

    const dirCell = document.createElement('td');
    dirCell.textContent =
      spec.dir === 'out' ? 'OUT ↗' : spec.dir === 'in' ? 'IN ◂' : 'BI ◆';

    const sigCell = document.createElement('td');
    sigCell.textContent = spec.signal.toUpperCase();

    const normCell = document.createElement('td');
    normCell.textContent = spec.normalledFrom ?? '—';

    tr.append(modCell, jackCell, dirCell, sigCell, normCell);
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  wrap.appendChild(table);
  return wrap;
}

function buildPatchingShortcutsPanel(): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'm2600-docs-panel-inner';
  wrap.innerHTML = `
    <div class="m2600-docs-compare-grid">
      <article class="m2600-docs-card">
        <h3>Patching &amp; Controls</h3>
        <ul>
          <li><strong>Drag or Click-to-Patch:</strong> Drag from one jack to a compatible jack, or click jack A then jack B. Press <kbd class="m2600-docs-kbd">Esc</kbd> to cancel.</li>
          <li><strong>Unplug Cables:</strong> Click, double-click, right-click, or focus a cable and press <kbd class="m2600-docs-kbd">Delete</kbd> / <kbd class="m2600-docs-kbd">Backspace</kbd>.</li>
          <li><strong>Sliders &amp; Preamp Knob:</strong> Double-click any fader or the Preamp GAIN knob to reset. Hold <kbd class="m2600-docs-kbd">Shift</kbd> while dragging the rotary knob for fine tuning.</li>
          <li><strong>Power Switch:</strong> Flip the right-edge <code>ON / STANDBY</code> switch to silence/wake the analog output stage; the red pilot lamp tracks power state.</li>
        </ul>
      </article>
      <article class="m2600-docs-card">
        <h3>QWERTY Keyboard (microKEY-37)</h3>
        <ul>
          <li><strong>Lower Octave (C3–B3):</strong> <kbd class="m2600-docs-kbd">Z</kbd> <kbd class="m2600-docs-kbd">X</kbd> <kbd class="m2600-docs-kbd">C</kbd> <kbd class="m2600-docs-kbd">V</kbd> <kbd class="m2600-docs-kbd">B</kbd> <kbd class="m2600-docs-kbd">N</kbd> <kbd class="m2600-docs-kbd">M</kbd> · Sharps <kbd class="m2600-docs-kbd">S</kbd> <kbd class="m2600-docs-kbd">D</kbd> <kbd class="m2600-docs-kbd">G</kbd> <kbd class="m2600-docs-kbd">H</kbd> <kbd class="m2600-docs-kbd">J</kbd></li>
          <li><strong>Upper Octave (C4–E5):</strong> <kbd class="m2600-docs-kbd">Q</kbd>–<kbd class="m2600-docs-kbd">P</kbd> · Sharps <kbd class="m2600-docs-kbd">2</kbd> <kbd class="m2600-docs-kbd">3</kbd> <kbd class="m2600-docs-kbd">5</kbd> <kbd class="m2600-docs-kbd">6</kbd> <kbd class="m2600-docs-kbd">7</kbd> <kbd class="m2600-docs-kbd">9</kbd> <kbd class="m2600-docs-kbd">0</kbd></li>
          <li><strong>Shortcuts ignore inputs:</strong> Typing inside preset dialogs or selects will never trigger notes.</li>
          <li><strong>Arp &amp; Hold:</strong> Use <code>OFF / UP / DOWN / UP-DN / RAND</code> with <code>LATCH</code> and <code>BPM</code> (40–240) for classic sequences.</li>
        </ul>
      </article>
    </div>
  `;
  return wrap;
}

export function createArp2600mDocsDialog(): HTMLDialogElement {
  const dialog = document.createElement('dialog');
  dialog.className = 'm2600-dialog m2600-docs-dialog';
  dialog.setAttribute('closedby', 'any');
  dialog.setAttribute('aria-labelledby', 'm2600-docs-title');

  // Mandatory JS fallback for browsers without native closedby support (e.g. Safari)
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    dialog.addEventListener('click', (event: MouseEvent) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) dialog.close();
    });
  }

  const head = document.createElement('div');
  head.className = 'm2600-dialog__head';

  const title = document.createElement('h2');
  title.id = 'm2600-docs-title';
  title.className = 'm2600-dialog__title';
  title.textContent = 'Korg ARP 2600 M · Reference Manual';

  const closeForm = document.createElement('form');
  closeForm.method = 'dialog';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'submit';
  closeBtn.className = 'm2600-tb-btn';
  closeBtn.textContent = 'Close';
  closeBtn.setAttribute('aria-label', 'Close reference manual');
  closeForm.appendChild(closeBtn);
  head.append(title, closeForm);

  const tabs: readonly TabDef[] = [
    { id: 'flow', label: 'Signal Flow', buildContent: buildSignalFlowPanel },
    { id: 'compare', label: '2600 M vs FS', buildContent: buildCompareMvsFsPanel },
    { id: 'filters', label: '4012 vs 4072', buildContent: buildFilterTypesPanel },
    { id: 'jacks', label: 'Normalled Jacks', buildContent: buildNormalledTablePanel },
    { id: 'shortcuts', label: 'Patching & Shortcuts', buildContent: buildPatchingShortcutsPanel },
  ];

  const tablist = document.createElement('div');
  tablist.className = 'm2600-docs-tabs';
  tablist.setAttribute('role', 'tablist');
  tablist.setAttribute('aria-label', 'ARP 2600 M reference sections');

  const panelsHost = document.createElement('div');
  panelsHost.className = 'm2600-docs-panels';

  const tabButtons: HTMLButtonElement[] = [];
  const panelEls: HTMLElement[] = [];

  const selectTab = (index: number, focusTab = false): void => {
    tabButtons.forEach((btn, i) => {
      const active = i === index;
      btn.setAttribute('aria-selected', String(active));
      btn.tabIndex = active ? 0 : -1;
      if (active && focusTab) {
        btn.focus();
        btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    });
    panelEls.forEach((panel, i) => {
      const active = i === index;
      if (active) {
        panel.removeAttribute('hidden');
        panel.tabIndex = 0;
      } else {
        panel.setAttribute('hidden', 'until-found');
        panel.removeAttribute('tabindex');
      }
    });
  };

  tabs.forEach((tab, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.role = 'tab';
    btn.id = `m2600-doc-tab-${tab.id}`;
    btn.className = 'm2600-docs-tab';
    btn.textContent = tab.label;
    btn.setAttribute('aria-selected', String(idx === 0));
    btn.tabIndex = idx === 0 ? 0 : -1;

    btn.addEventListener('click', () => selectTab(idx, false));
    btn.addEventListener('keydown', (ev: KeyboardEvent) => {
      if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        selectTab((idx + 1) % tabs.length, true);
      } else if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        selectTab((idx - 1 + tabs.length) % tabs.length, true);
      } else if (ev.key === 'Home') {
        ev.preventDefault();
        selectTab(0, true);
      } else if (ev.key === 'End') {
        ev.preventDefault();
        selectTab(tabs.length - 1, true);
      }
    });

    const panel = document.createElement('div');
    panel.role = 'tabpanel';
    panel.className = 'm2600-docs-panel';
    panel.setAttribute('aria-labelledby', btn.id);
    if (idx === 0) {
      panel.tabIndex = 0;
    } else {
      panel.setAttribute('hidden', 'until-found');
    }
    panel.addEventListener('beforematch', () => selectTab(idx, false));
    panel.appendChild(tab.buildContent());

    tabButtons.push(btn);
    panelEls.push(panel);
    tablist.appendChild(btn);
    panelsHost.appendChild(panel);
  });

  dialog.append(head, tablist, panelsHost);
  return dialog;
}
