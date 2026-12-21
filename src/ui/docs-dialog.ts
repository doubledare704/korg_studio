import { JACK_SPECS, type JackSpec } from '../shared/patch-spec.ts';

interface TabDef {
  readonly id: string;
  readonly label: string;
  readonly buildContent: () => HTMLElement;
}

function buildSignalFlowPanel(): HTMLElement {
  const wrap = document.createElement('div');
  wrap.innerHTML = `
    <p>
      The <strong>Korg ARP 2600</strong> is a semi-modular analog synthesizer. All core audio
      and control paths are hard-wired (<em>normalled</em>) behind the faceplate so it plays
      immediately with zero patch cables. Inserting a cable into any input jack breaks its
      internal normalled link and substitutes your custom signal.
    </p>
    <div class="docs-flow-chain" role="region" aria-label="Primary audio signal flow">
      <div class="docs-flow-node"><strong>VCO 1–3 (4027-1)</strong>Saw, Sqr, Sine, Tri, Pulse &amp; FM/PWM</div>
      <span class="docs-flow-arrow" aria-hidden="true">→</span>
      <div class="docs-flow-node"><strong>VCF (4012 / 4072)</strong>4-pole 24 dB/oct resonant lowpass</div>
      <span class="docs-flow-arrow" aria-hidden="true">→</span>
      <div class="docs-flow-node"><strong>VCA (4019)</strong>Linear AR &amp; exponential ADSR control</div>
      <span class="docs-flow-arrow" aria-hidden="true">→</span>
      <div class="docs-flow-node"><strong>Mixer &amp; Reverb</strong>Stereo pan, spring reverb &amp; L/R speakers</div>
    </div>
    <div class="docs-flow-chain" role="region" aria-label="Control and modulation signal flow">
      <div class="docs-flow-node"><strong>ARP 3620 Keys</strong>1 V/oct CV, Gate, Trig, LFO &amp; Duo voice</div>
      <span class="docs-flow-arrow" aria-hidden="true">→</span>
      <div class="docs-flow-node"><strong>ADSR / AR Envs</strong>4020 ADSR + AR (Kybd or S/H Clock)</div>
      <span class="docs-flow-arrow" aria-hidden="true">→</span>
      <div class="docs-flow-node"><strong>S&amp;H / Noise / E-SW</strong>Stepped random CV, Clock &amp; bi-dir switch</div>
      <span class="docs-flow-arrow" aria-hidden="true">→</span>
      <div class="docs-flow-node"><strong>VP1 / VP2 / Lag / Mult</strong>Inverter, ±10 V offsets, slew &amp; passive split</div>
    </div>
    <p>
      <strong>Internal CV standard:</strong> 1.0 = 10 V (so 0.1 = 1 V/octave). VCO-1 tracks the
      low note in Duo mode while VCO-2 and VCO-3 track the high note.
    </p>
  `;
  return wrap;
}

function buildFilterComparePanel(): HTMLElement {
  const wrap = document.createElement('div');
  wrap.innerHTML = `
    <p>
      Toggle the <strong>FILTER</strong> switch in the VCF module to compare both iconic ARP 2600
      4-pole (24 dB/oct) lowpass filter revisions in real time:
    </p>
    <div class="docs-compare-grid">
      <article class="docs-card">
        <h2>Type I · 4012 (Early)</h2>
        <ul>
          <li>Classic transistor ladder architecture inspired by early 1971 Blue Marvin &amp; Grey Meanie units.</li>
          <li>Earlier, warmer saturation in the resonance feedback path.</li>
          <li>Punchy midrange weight and aggressive harmonic bite when driven hard by VCO 1–3.</li>
          <li>Sings smoothly into self-oscillation at high resonance.</li>
        </ul>
      </article>
      <article class="docs-card">
        <h2>Type II · 4072 (Late)</h2>
        <ul>
          <li>Redesigned later production filter module with higher internal headroom.</li>
          <li>Cleaner, more articulated transient tracking and brighter upper-harmonic definition.</li>
          <li>Tighter low-end stability at high resonance settings — ideal for crisp leads and percussion.</li>
          <li>Great pairing with Ring Modulator and FM audio-rate sweeps.</li>
        </ul>
      </article>
    </div>
  `;
  return wrap;
}

function buildNormalledTablePanel(): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'docs-table-wrap';

  const table = document.createElement('table');
  table.className = 'docs-table';

  const caption = document.createElement('caption');
  caption.textContent = `Complete ARP 2600 Patch Bay Reference (${JACK_SPECS.length} jacks)`;
  table.appendChild(caption);

  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  for (const col of ['Module', 'Jack', 'Direction', 'Signal', 'Default Normalled Source']) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = col;
    headRow.appendChild(th);
  }
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');
  for (const spec of JACK_SPECS as readonly JackSpec[]) {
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

function buildShortcutsPanel(): HTMLElement {
  const wrap = document.createElement('div');
  wrap.innerHTML = `
    <div class="docs-compare-grid">
      <article class="docs-card">
        <h2>Patching &amp; Controls</h2>
        <ul>
          <li><strong>Drag &amp; Drop:</strong> Drag from any jack to a compatible highlighted jack to patch.</li>
          <li><strong>Click-to-Patch (Keyboard / Mouse):</strong> Click or press <kbd class="docs-kbd">Enter</kbd> / <kbd class="docs-kbd">Space</kbd> on jack A, then activate jack B. Press <kbd class="docs-kbd">Esc</kbd> to cancel.</li>
          <li><strong>Remove Cable:</strong> Click, double-click, right-click, or focus a cable and press <kbd class="docs-kbd">Delete</kbd> / <kbd class="docs-kbd">Backspace</kbd>.</li>
          <li><strong>Reset Fader:</strong> Double-click any vertical or horizontal fader to snap back to its hardware default.</li>
          <li><strong>Fine Slider Adjustment:</strong> Focus any fader and use Arrow keys (<kbd class="docs-kbd">↑</kbd> <kbd class="docs-kbd">↓</kbd> <kbd class="docs-kbd">←</kbd> <kbd class="docs-kbd">→</kbd>), <kbd class="docs-kbd">Home</kbd>, or <kbd class="docs-kbd">End</kbd>.</li>
        </ul>
      </article>
      <article class="docs-card">
        <h2>QWERTY Piano Map</h2>
        <ul>
          <li><strong>Lower Octave (C3–B3):</strong> White keys <kbd class="docs-kbd">Z</kbd> <kbd class="docs-kbd">X</kbd> <kbd class="docs-kbd">C</kbd> <kbd class="docs-kbd">V</kbd> <kbd class="docs-kbd">B</kbd> <kbd class="docs-kbd">N</kbd> <kbd class="docs-kbd">M</kbd> · Sharps <kbd class="docs-kbd">S</kbd> <kbd class="docs-kbd">D</kbd> <kbd class="docs-kbd">G</kbd> <kbd class="docs-kbd">H</kbd> <kbd class="docs-kbd">J</kbd></li>
          <li><strong>Upper Octave (C4–E5):</strong> White keys <kbd class="docs-kbd">Q</kbd> <kbd class="docs-kbd">W</kbd> <kbd class="docs-kbd">E</kbd> <kbd class="docs-kbd">R</kbd> <kbd class="docs-kbd">T</kbd> <kbd class="docs-kbd">Y</kbd> <kbd class="docs-kbd">U</kbd> <kbd class="docs-kbd">I</kbd> <kbd class="docs-kbd">O</kbd> <kbd class="docs-kbd">P</kbd> · Sharps <kbd class="docs-kbd">2</kbd> <kbd class="docs-kbd">3</kbd> <kbd class="docs-kbd">5</kbd> <kbd class="docs-kbd">6</kbd> <kbd class="docs-kbd">7</kbd> <kbd class="docs-kbd">9</kbd> <kbd class="docs-kbd">0</kbd></li>
          <li><strong>Octave Shift:</strong> Use the ARP 3620 <strong>OCTAVE</strong> selector (<kbd class="docs-kbd">-2</kbd> to <kbd class="docs-kbd">+2</kbd>).</li>
          <li><strong>Input Safety:</strong> Typing shortcuts pause automatically inside dialogs, selects, and text inputs.</li>
        </ul>
      </article>
    </div>
  `;
  return wrap;
}

const TABS: readonly TabDef[] = [
  { id: 'flow', label: 'Signal Flow', buildContent: buildSignalFlowPanel },
  { id: 'filters', label: '4012 vs 4072', buildContent: buildFilterComparePanel },
  { id: 'jacks', label: 'Normalled Jacks', buildContent: buildNormalledTablePanel },
  { id: 'shortcuts', label: 'Patching & Shortcuts', buildContent: buildShortcutsPanel },
];

export function createDocsDialog(): HTMLDialogElement {
  const dialog = document.createElement('dialog');
  dialog.className = 'docs-dialog';
  dialog.setAttribute('closedby', 'any');
  dialog.setAttribute('aria-labelledby', 'docs-dialog-title');

  // Header with semantic H1 (valid inside modal dialog window scope) + native form close
  const header = document.createElement('header');
  header.className = 'docs-header';

  const title = document.createElement('h1');
  title.id = 'docs-dialog-title';
  title.className = 'docs-title';
  title.textContent = 'ARP 2600 Reference Manual';

  const closeForm = document.createElement('form');
  closeForm.method = 'dialog';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'submit';
  closeBtn.className = 'docs-close-btn';
  closeBtn.autofocus = true;
  closeBtn.textContent = 'Close';
  closeBtn.setAttribute('aria-label', 'Close reference manual');
  closeForm.appendChild(closeBtn);

  header.append(title, closeForm);

  // Accessible tablist
  const tablist = document.createElement('div');
  tablist.className = 'docs-tablist';
  tablist.setAttribute('role', 'tablist');
  tablist.setAttribute('aria-label', 'Reference manual sections');

  const body = document.createElement('div');
  body.className = 'docs-body';

  const tabButtons: HTMLButtonElement[] = [];
  const tabPanels: HTMLElement[] = [];

  const selectTab = (index: number, moveFocus = false): void => {
    const safeIdx = ((index % tabButtons.length) + tabButtons.length) % tabButtons.length;
    tabButtons.forEach((btn, i) => {
      const selected = i === safeIdx;
      btn.setAttribute('aria-selected', String(selected));
      btn.tabIndex = selected ? 0 : -1;
      if (selected && moveFocus) btn.focus();
    });
    tabPanels.forEach((panel, i) => {
      panel.hidden = i !== safeIdx;
    });
  };

  TABS.forEach((def, idx) => {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = 'docs-tab';
    tab.id = `docs-tab-${def.id}`;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', `docs-panel-${def.id}`);
    tab.setAttribute('aria-selected', String(idx === 0));
    tab.tabIndex = idx === 0 ? 0 : -1;
    tab.textContent = def.label;

    tab.addEventListener('click', () => selectTab(idx));
    tab.addEventListener('keydown', (ev: KeyboardEvent) => {
      if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        selectTab(idx + 1, true);
      } else if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        selectTab(idx - 1, true);
      } else if (ev.key === 'Home') {
        ev.preventDefault();
        selectTab(0, true);
      } else if (ev.key === 'End') {
        ev.preventDefault();
        selectTab(tabButtons.length - 1, true);
      }
    });

    const panel = document.createElement('div');
    panel.className = 'docs-tabpanel';
    panel.id = `docs-panel-${def.id}`;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', tab.id);
    panel.hidden = idx !== 0;
    panel.appendChild(def.buildContent());

    tabButtons.push(tab);
    tabPanels.push(panel);
    tablist.appendChild(tab);
    body.appendChild(panel);
  });

  dialog.append(header, tablist, body);

  // Light-dismiss fallback for browsers without native <dialog closedby="any"> (e.g. Safari)
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const isOutside = (ev: PointerEvent): boolean => {
      const r = dialog.getBoundingClientRect();
      return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
    };
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (ev: PointerEvent) => {
      pressedOutside = isOutside(ev);
    });
    dialog.addEventListener('pointerup', (ev: PointerEvent) => {
      if (pressedOutside && isOutside(ev)) {
        dialog.close();
      }
    });
  }

  return dialog;
}
