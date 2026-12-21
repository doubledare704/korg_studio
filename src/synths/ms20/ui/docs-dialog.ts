import { MS20_JACK_SPECS, type Ms20JackSpec } from '../shared/patch-spec.ts';

interface TabDef {
  readonly id: string;
  readonly label: string;
  readonly buildContent: () => HTMLElement;
}

function buildSignalFlowPanel(): HTMLElement {
  const wrap = document.createElement('div');
  wrap.innerHTML = `
    <p>
      The <strong>Korg MS-20</strong> is a classic dual-filter semi-modular monophonic synthesizer.
      Its core synthesis path is hard-wired (<em>normalled</em>) behind the matte faceplate so it
      plays immediately with zero patch cables. Inserting a cable into any input jack breaks its
      internal normalled link and substitutes your custom routing.
    </p>
    <div class="ms20-docs-flow-chain" role="region" aria-label="Primary audio signal flow">
      <div class="ms20-docs-flow-node"><strong>VCO-1 &amp; VCO-2</strong>Tri, Saw, PW, Noise · Sync / Ring Mix</div>
      <span class="ms20-docs-flow-arrow" aria-hidden="true">→</span>
      <div class="ms20-docs-flow-node"><strong>HPF (6 dB/oct)</strong>Resonant Sallen-Key Highpass</div>
      <span class="ms20-docs-flow-arrow" aria-hidden="true">→</span>
      <div class="ms20-docs-flow-node"><strong>LPF (12 dB/oct)</strong>Resonant Sallen-Key Lowpass</div>
      <span class="ms20-docs-flow-arrow" aria-hidden="true">→</span>
      <div class="ms20-docs-flow-node"><strong>Main VCA</strong>EG-2 normalled to INIT GAIN</div>
    </div>
    <div class="ms20-docs-flow-chain" role="region" aria-label="Control and modulation signal flow">
      <div class="ms20-docs-flow-node"><strong>37-Key Deck</strong>CV, Trig, Wheel &amp; Momentary SW</div>
      <span class="ms20-docs-flow-arrow" aria-hidden="true">→</span>
      <div class="ms20-docs-flow-node"><strong>MG (LFO) &amp; Noise</strong>Wave-morphable Tri/Saw, Pink &amp; White</div>
      <span class="ms20-docs-flow-arrow" aria-hidden="true">→</span>
      <div class="ms20-docs-flow-node"><strong>EG-1 &amp; EG-2</strong>DAR + HADSR w/ inverted REV outs</div>
      <span class="ms20-docs-flow-arrow" aria-hidden="true">→</span>
      <div class="ms20-docs-flow-node"><strong>S&amp;H &amp; Aux VCA</strong>Stepped random CV &amp; mod scaling</div>
    </div>
    <p>
      <strong>Tip:</strong> Patch <code>MG TRI</code> or <code>EG2 OUT</code> through the
      <strong>AUX VCA</strong> controlled by <code>WHEEL</code> to add classic expressive
      vibrato or filter swells.
    </p>
  `;
  return wrap;
}

function buildFilterRevPanel(): HTMLElement {
  const wrap = document.createElement('div');
  wrap.innerHTML = `
    <p>
      Toggle <strong>FILTER REV</strong> in the MASTER module to switch between the two legendary
      Korg MS-20 Sallen-Key dual filter revisions in real time:
    </p>
    <div class="ms20-docs-compare-grid">
      <article class="ms20-docs-card">
        <h2>REV 1 · Korg-35 (Early)</h2>
        <ul>
          <li>Models the discrete transistor/diode Korg-35 IC pair from early 1978 MS-20 production.</li>
          <li>Raw, gritty saturation and aggressive harmonic growl when driving <strong>PEAK</strong> high.</li>
          <li>Edgier self-oscillation ideal for screaming acid leads, industrial basses, and ESP abuse.</li>
          <li>Iconic paired HPF + LPF resonant notch character.</li>
        </ul>
      </article>
      <article class="ms20-docs-card">
        <h2>REV 2 · LM13600 OTA (Late)</h2>
        <ul>
          <li>Models the redesigned operational transconductance amplifier (OTA) filter board.</li>
          <li>Smoother, cleaner headroom with fuller sub-bass weight under high resonance.</li>
          <li>Refined, liquid sweeps suited for punchy electro basses, strings, and tuned sine kicks.</li>
          <li>Matched cleanly across modern MS-20 FS reissue hardware.</li>
        </ul>
      </article>
    </div>
  `;
  return wrap;
}

function buildNormalledTablePanel(): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'ms20-docs-table-wrap';

  const table = document.createElement('table');
  table.className = 'ms20-docs-table';

  const caption = document.createElement('caption');
  caption.textContent = `Complete Korg MS-20 Patchbay Reference (${MS20_JACK_SPECS.length} jacks)`;
  table.appendChild(caption);

  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  for (const col of ['Group', 'Jack', 'Direction', 'Signal', 'Normalled From']) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = col;
    headRow.appendChild(th);
  }
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');
  for (const spec of MS20_JACK_SPECS as readonly Ms20JackSpec[]) {
    const tr = document.createElement('tr');

    const groupCell = document.createElement('td');
    groupCell.textContent = spec.group.toUpperCase();

    const jackCell = document.createElement('th');
    jackCell.scope = 'row';
    jackCell.textContent = `${spec.label} (${spec.id})`;

    const dirCell = document.createElement('td');
    dirCell.textContent = spec.dir === 'out' ? 'OUT ↗' : 'IN ◂';

    const sigCell = document.createElement('td');
    sigCell.textContent = spec.signal.toUpperCase();

    const normCell = document.createElement('td');
    normCell.textContent = spec.normalledFrom ?? '—';

    tr.append(groupCell, jackCell, dirCell, sigCell, normCell);
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  wrap.appendChild(table);
  return wrap;
}

function buildEspShortcutsPanel(): HTMLElement {
  const wrap = document.createElement('div');
  wrap.innerHTML = `
    <div class="ms20-docs-compare-grid">
      <article class="ms20-docs-card">
        <h2>External Signal Processor (ESP)</h2>
        <ul>
          <li><strong>INPUT SRC:</strong> Pick internal <code>DRUM</code> / <code>VOICE</code> test loops or live <code>EXT/MIC</code> input.</li>
          <li><strong>SIG LVL:</strong> Drives the input pre-amp toward the red <strong>PEAK</strong> LED indicator.</li>
          <li><strong>LOW CUT / HIGH CUT:</strong> Shape the bandpass filter feeding <code>BPF OUT</code>, pitch tracker, and envelope follower.</li>
          <li><strong>F→V CV / ENV OUT / TRIG OUT:</strong> Patch into <code>VCO1+2 CV</code>, <code>LPF CUT</code>, or <code>TRIG IN</code> to sequence the MS-20 from audio.</li>
        </ul>
      </article>
      <article class="ms20-docs-card">
        <h2>Controls &amp; QWERTY Shortcuts</h2>
        <ul>
          <li><strong>Rotary Knobs:</strong> Drag vertically up/down (hold <kbd class="ms20-docs-kbd">Shift</kbd> for fine control), double-click to reset, or use Arrow keys / <kbd class="ms20-docs-kbd">Home</kbd> / <kbd class="ms20-docs-kbd">End</kbd>.</li>
          <li><strong>Patching:</strong> Drag jack-to-jack or click jack A then jack B. Press <kbd class="ms20-docs-kbd">Esc</kbd> to cancel. Click, right-click, double-click, or press <kbd class="ms20-docs-kbd">Delete</kbd> on a cable to unplug.</li>
          <li><strong>Lower Octave (C3–B3):</strong> <kbd class="ms20-docs-kbd">Z</kbd> <kbd class="ms20-docs-kbd">X</kbd> <kbd class="ms20-docs-kbd">C</kbd> <kbd class="ms20-docs-kbd">V</kbd> <kbd class="ms20-docs-kbd">B</kbd> <kbd class="ms20-docs-kbd">N</kbd> <kbd class="ms20-docs-kbd">M</kbd> · Sharps <kbd class="ms20-docs-kbd">S</kbd> <kbd class="ms20-docs-kbd">D</kbd> <kbd class="ms20-docs-kbd">G</kbd> <kbd class="ms20-docs-kbd">H</kbd> <kbd class="ms20-docs-kbd">J</kbd></li>
          <li><strong>Upper Octave (C4–E5):</strong> <kbd class="ms20-docs-kbd">Q</kbd>–<kbd class="ms20-docs-kbd">P</kbd> · Sharps <kbd class="ms20-docs-kbd">2</kbd> <kbd class="ms20-docs-kbd">3</kbd> <kbd class="ms20-docs-kbd">5</kbd> <kbd class="ms20-docs-kbd">6</kbd> <kbd class="ms20-docs-kbd">7</kbd> <kbd class="ms20-docs-kbd">9</kbd> <kbd class="ms20-docs-kbd">0</kbd></li>
        </ul>
      </article>
    </div>
  `;
  return wrap;
}

const TABS: readonly TabDef[] = [
  { id: 'flow', label: 'Signal Flow', buildContent: buildSignalFlowPanel },
  { id: 'filters', label: 'Rev 1 K35 vs Rev 2 OTA', buildContent: buildFilterRevPanel },
  { id: 'jacks', label: '35-Jack Patchbay', buildContent: buildNormalledTablePanel },
  { id: 'esp', label: 'ESP & Shortcuts', buildContent: buildEspShortcutsPanel },
];

/**
 * Accessible native `<dialog closedby="any">` MS-20 reference manual with
 * Safari pointer light-dismiss fallback. Append inside `.ms20-root` so it
 * inherits the active `data-ms20-theme` palette.
 */
export function createMs20DocsDialog(): HTMLDialogElement {
  const dialog = document.createElement('dialog');
  dialog.className = 'ms20-docs-dialog';
  dialog.setAttribute('closedby', 'any');
  dialog.setAttribute('aria-labelledby', 'ms20-docs-dialog-title');

  const header = document.createElement('header');
  header.className = 'ms20-docs-header';

  const title = document.createElement('h1');
  title.id = 'ms20-docs-dialog-title';
  title.className = 'ms20-docs-title';
  title.textContent = 'Korg MS-20 Reference Manual';

  const closeForm = document.createElement('form');
  closeForm.method = 'dialog';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'submit';
  closeBtn.className = 'ms20-docs-close-btn';
  closeBtn.autofocus = true;
  closeBtn.textContent = 'Close';
  closeBtn.setAttribute('aria-label', 'Close MS-20 reference manual');
  closeForm.appendChild(closeBtn);

  header.append(title, closeForm);

  const tablist = document.createElement('div');
  tablist.className = 'ms20-docs-tablist';
  tablist.setAttribute('role', 'tablist');
  tablist.setAttribute('aria-label', 'MS-20 manual sections');

  const body = document.createElement('div');
  body.className = 'ms20-docs-body';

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
    tab.className = 'ms20-docs-tab';
    tab.id = `ms20-docs-tab-${def.id}`;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', `ms20-docs-panel-${def.id}`);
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
    panel.className = 'ms20-docs-tabpanel';
    panel.id = `ms20-docs-panel-${def.id}`;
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
