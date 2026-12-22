import '../styles/midi-monitor.css';

import {
  MidiController,
  formatHexBytes,
  type MidiLogEvent,
  type MidiStatus,
} from '../audio/midi.ts';
import {
  MidiMonitorStore,
  buildDiscoveryKey,
  formatGroupKindLabel,
  formatRelativeTime,
  formatValueRange,
  type DiscoveredMidiControl,
  type MidiFilterKind,
  type MidiMonitorFilter,
} from '../audio/midi-monitor-store.ts';
import { el } from '../apps/shared/studio-utils.ts';

interface DiscoveredRowRefs {
  readonly tr: HTMLTableRowElement;
  readonly portTd: HTMLTableCellElement;
  readonly chTd: HTMLTableCellElement;
  readonly typeBadge: HTMLSpanElement;
  readonly hintSpan: HTMLSpanElement;
  readonly labelInput: HTMLInputElement;
  readonly valueText: HTMLSpanElement;
  readonly meterFill: HTMLSpanElement;
  readonly rangeTd: HTMLTableCellElement;
  readonly countTd: HTMLTableCellElement;
  readonly hexTd: HTMLTableCellElement;
}

interface MonitorViewHandle {
  readonly root: HTMLElement;
  refresh(): void;
  dispose(): void;
}

const MAX_RENDERED_STREAM_ROWS = 120;

function computeMeterPct(control: DiscoveredMidiControl): number | null {
  if (control.lastValue === null) return null;
  if (control.groupKind === 'pitch-bend') {
    return Math.max(0, Math.min(100, ((control.lastValue + 8192) / 16383) * 100));
  }
  if (
    control.groupKind === 'cc' ||
    control.groupKind === 'note' ||
    control.groupKind === 'poly-pressure' ||
    control.groupKind === 'channel-pressure' ||
    control.groupKind === 'program-change'
  ) {
    return Math.max(0, Math.min(100, (control.lastValue / 127) * 100));
  }
  return null;
}

function formatCompactEvent(ev: MidiLogEvent): string {
  const ch = ev.channel === null ? 'SYS' : `CH${ev.channel}`;
  const hex = formatHexBytes(ev.rawBytes);
  return `${ch} · ${ev.label} = ${ev.detail}  [${hex}]`;
}

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy textarea fallback
  }

  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', 'true');
    area.style.position = 'fixed';
    area.style.insetBlockStart = '-9999px';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

export class StudioMidiMonitor {
  readonly bar: HTMLElement;
  private readonly homeLink: HTMLAnchorElement;
  private readonly statusWrap: HTMLElement;
  private readonly statusText: HTMLElement;
  private readonly lastPill: HTMLElement;
  private readonly fullViewLink: HTMLAnchorElement;
  private readonly drawerBtn: HTMLButtonElement;
  private readonly drawer: HTMLDialogElement;

  private readonly controller: MidiController;
  private readonly store = new MidiMonitorStore(250);
  private readonly views = new Set<MonitorViewHandle>();
  private status: MidiStatus;
  private drawerView: MonitorViewHandle | null = null;
  private rafPending = false;
  private pulseTimer: number | null = null;
  private activeFlashKeys = new Map<string, number>();
  private onMidiRoute = false;
  private disposed = false;

  constructor() {
    this.controller = new MidiController({
      onStatusChange: (status) => {
        this.status = status;
        this.scheduleRender();
      },
      onMessage: (event) => {
        const recorded = this.store.record(event);
        if (recorded) {
          this.markControlActive(event);
          this.triggerBarPulse();
        }
        this.scheduleRender();
      },
    });
    this.status = this.controller.getStatus();

    // --- Compact persistent Studio MIDI Bar ---
    this.bar = el('div', 'studio-midi-bar');
    this.bar.setAttribute('role', 'region');
    this.bar.setAttribute('aria-label', 'Studio MIDI status and logger');

    const left = el('div', 'studio-midi-bar__left');
    this.homeLink = el('a', 'studio-midi-home-link', '← Studio');
    this.homeLink.href = '#/';
    this.homeLink.hidden = true;

    this.statusWrap = el('span', 'studio-midi-status');
    this.statusWrap.dataset.connected = 'false';
    const led = el('span', 'studio-midi-led');
    led.setAttribute('aria-hidden', 'true');
    this.statusText = el('span', undefined, 'MIDI: Initializing…');
    this.statusWrap.append(led, this.statusText);

    this.lastPill = el('span', 'studio-midi-last', 'No MIDI signals yet');
    this.lastPill.dataset.hasEvent = 'false';

    left.append(this.homeLink, this.statusWrap, this.lastPill);

    const right = el('div', 'studio-midi-bar__right');
    this.fullViewLink = el('a', 'studio-midi-bar-btn', 'MIDI Page');
    this.fullViewLink.href = '#/midi';

    this.drawerBtn = el('button', 'studio-midi-bar-btn', 'MIDI Log');
    this.drawerBtn.type = 'button';
    this.drawerBtn.setAttribute('aria-expanded', 'false');
    this.drawerBtn.setAttribute('aria-controls', 'studio-midi-drawer');
    this.drawerBtn.addEventListener('click', () => {
      this.toggleDrawer();
    });

    right.append(this.fullViewLink, this.drawerBtn);
    this.bar.append(left, right);

    // --- Floating Non-Modal Monitor Drawer (<dialog popover="manual">) ---
    this.drawer = document.createElement('dialog');
    this.drawer.id = 'studio-midi-drawer';
    this.drawer.className = 'studio-midi-drawer';
    this.drawer.setAttribute('popover', 'manual');
    this.drawer.setAttribute('aria-labelledby', 'studio-midi-drawer-title');

    this.drawerView = this.createView({
      titleId: 'studio-midi-drawer-title',
      mode: 'drawer',
      onClose: () => this.closeDrawer(),
    });
    this.drawer.appendChild(this.drawerView.root);
    this.views.add(this.drawerView);

    void this.controller.init();
    this.renderBar();
  }

  setRoute(route: string | null): void {
    this.onMidiRoute = route === 'midi';
    this.homeLink.hidden = route === null;
    this.fullViewLink.hidden = this.onMidiRoute;
    this.drawerBtn.hidden = this.onMidiRoute;
    if (this.onMidiRoute) {
      this.closeDrawer();
    }
  }

  mountFullPage(container: HTMLElement): { dispose(): void } {
    const page = el('main', 'studio-midi-page');
    const card = el('section', 'studio-midi-page__card');
    card.setAttribute('aria-labelledby', 'studio-midi-page-title');

    const view = this.createView({
      titleId: 'studio-midi-page-title',
      mode: 'page',
    });
    card.appendChild(view.root);
    page.appendChild(card);
    container.appendChild(page);
    this.views.add(view);
    view.refresh();

    return {
      dispose: () => {
        this.views.delete(view);
        view.dispose();
        page.remove();
      },
    };
  }

  isDrawerOpen(): boolean {
    if (typeof this.drawer.matches === 'function') {
      try {
        if (this.drawer.matches(':popover-open')) return true;
      } catch {
        // Ignore unsupported pseudo-class
      }
    }
    return this.drawer.open;
  }

  toggleDrawer(): void {
    if (this.isDrawerOpen()) {
      this.closeDrawer();
    } else {
      this.openDrawer();
    }
  }

  openDrawer(): void {
    if (this.onMidiRoute || this.disposed) return;
    if (typeof this.drawer.showPopover === 'function') {
      if (!this.isDrawerOpen()) {
        this.drawer.showPopover();
      }
    } else if (!this.drawer.open) {
      this.drawer.show();
    }
    this.drawerBtn.setAttribute('aria-expanded', 'true');
    this.drawerView?.refresh();
  }

  closeDrawer(): void {
    if (typeof this.drawer.hidePopover === 'function') {
      try {
        if (this.drawer.matches(':popover-open')) {
          this.drawer.hidePopover();
        }
      } catch {
        // Already closed
      }
    }
    if (this.drawer.open) {
      this.drawer.close();
    }
    this.drawerBtn.setAttribute('aria-expanded', 'false');
  }

  getDrawerElement(): HTMLDialogElement {
    return this.drawer;
  }

  dispose(): void {
    this.disposed = true;
    if (this.pulseTimer !== null) {
      window.clearTimeout(this.pulseTimer);
      this.pulseTimer = null;
    }
    for (const view of this.views) {
      view.dispose();
    }
    this.views.clear();
    this.controller.dispose();
    this.closeDrawer();
    this.bar.remove();
    this.drawer.remove();
  }

  private triggerBarPulse(): void {
    this.statusWrap.dataset.pulse = 'true';
    if (this.pulseTimer !== null) {
      window.clearTimeout(this.pulseTimer);
    }
    this.pulseTimer = window.setTimeout(() => {
      delete this.statusWrap.dataset.pulse;
      this.pulseTimer = null;
    }, 160);
  }

  private markControlActive(ev: MidiLogEvent): void {
    this.activeFlashKeys.set(buildDiscoveryKey(ev), Date.now() + 260);
  }

  private scheduleRender(): void {
    if (this.rafPending || this.disposed) return;
    this.rafPending = true;
    requestAnimationFrame(() => {
      this.rafPending = false;
      if (this.disposed) return;
      this.renderBar();
      for (const view of this.views) {
        if (view === this.drawerView && !this.isDrawerOpen()) continue;
        view.refresh();
      }
    });
  }

  private renderBar(): void {
    this.statusWrap.dataset.connected = this.status.connected ? 'true' : 'false';
    this.statusText.textContent = this.status.label;
    const last = this.store.getSnapshot().lastEvent;
    if (last) {
      this.lastPill.dataset.hasEvent = 'true';
      this.lastPill.textContent = formatCompactEvent(last);
      this.lastPill.title = `${last.portName} — ${formatCompactEvent(last)}`;
    } else {
      this.lastPill.dataset.hasEvent = 'false';
      this.lastPill.textContent = this.status.connected
        ? 'Twist any knob or press a key…'
        : 'No MIDI signals yet';
      this.lastPill.title = '';
    }
  }

  private createView(opts: {
    titleId: string;
    mode: 'drawer' | 'page';
    onClose?: () => void;
  }): MonitorViewHandle {
    const idPrefix = opts.mode === 'page' ? 'sm-page' : 'sm-drawer';
    const root = el('div', 'studio-midi-view');
    const filter: MidiMonitorFilter = { port: 'all', channel: 'all', kind: 'all' };

    // --- Header ---
    const header = el('header', 'studio-midi-header');
    const titleWrap = el('div', 'studio-midi-header__title-wrap');
    const heading = document.createElement(opts.mode === 'page' ? 'h1' : 'h2');
    heading.id = opts.titleId;
    heading.className = 'studio-midi-header__title';
    heading.textContent = 'MIDI Signal Monitor';
    const hint = el(
      'p',
      'studio-midi-header__hint',
      'Rotate knobs, press pads/keys, or touch pitch/mod strips. Optionally name each row in "Your Label", then copy the map.',
    );
    titleWrap.append(heading, hint);

    const actions = el('div', 'studio-midi-header__actions');
    if (opts.mode === 'drawer') {
      const expand = el('a', 'studio-midi-btn', 'Full Page');
      expand.href = '#/midi';
      actions.appendChild(expand);
    }
    if (opts.onClose) {
      const closeBtn = el('button', 'studio-midi-btn studio-midi-btn--close', 'Close');
      closeBtn.type = 'button';
      closeBtn.addEventListener('click', opts.onClose);
      actions.appendChild(closeBtn);
    }
    header.append(titleWrap, actions);

    // --- Connected Ports Strip ---
    const portsStrip = el('div', 'studio-midi-ports');

    // --- Toolbar ---
    const toolbar = el('div', 'studio-midi-toolbar');

    const portLabel = el('label', 'studio-midi-field');
    portLabel.htmlFor = `${idPrefix}-port`;
    portLabel.textContent = 'Port';
    const portSelect = el('select', 'studio-midi-select');
    portSelect.id = `${idPrefix}-port`;
    portSelect.addEventListener('change', () => {
      filter.port = portSelect.value;
      refresh();
    });

    const chLabel = el('label', 'studio-midi-field');
    chLabel.htmlFor = `${idPrefix}-channel`;
    chLabel.textContent = 'Channel';
    const chSelect = el('select', 'studio-midi-select');
    chSelect.id = `${idPrefix}-channel`;
    const chAll = document.createElement('option');
    chAll.value = 'all';
    chAll.textContent = 'All';
    chSelect.appendChild(chAll);
    for (let ch = 1; ch <= 16; ch++) {
      const opt = document.createElement('option');
      opt.value = String(ch);
      opt.textContent = `Ch ${ch}`;
      chSelect.appendChild(opt);
    }
    const chSys = document.createElement('option');
    chSys.value = 'sys';
    chSys.textContent = 'System';
    chSelect.appendChild(chSys);
    chSelect.addEventListener('change', () => {
      filter.channel = chSelect.value;
      refresh();
    });

    const kindLabel = el('label', 'studio-midi-field');
    kindLabel.htmlFor = `${idPrefix}-kind`;
    kindLabel.textContent = 'Type';
    const kindSelect = el('select', 'studio-midi-select');
    kindSelect.id = `${idPrefix}-kind`;
    for (const [val, txt] of [
      ['all', 'All'],
      ['cc', 'CC (Knobs / Faders)'],
      ['note', 'Notes / Pads'],
      ['pitch-bend', 'Pitch Bend'],
      ['aftertouch', 'Aftertouch'],
      ['program-change', 'Program Change'],
      ['system', 'SysEx / System'],
      ['realtime', 'Real-Time'],
    ] as const) {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = txt;
      kindSelect.appendChild(opt);
    }
    kindSelect.addEventListener('change', () => {
      filter.kind = kindSelect.value as MidiFilterKind;
      refresh();
    });

    const rtLabel = el('label', 'studio-midi-check-label');
    const rtCheck = document.createElement('input');
    rtCheck.type = 'checkbox';
    rtCheck.className = 'studio-midi-checkbox';
    rtCheck.checked = this.store.getIncludeRealtime();
    rtCheck.addEventListener('change', () => {
      this.store.setIncludeRealtime(rtCheck.checked);
      this.scheduleRender();
    });
    const rtText = el('span', undefined, 'Clock / RT');
    const rtCount = el('span', 'studio-midi-rt-count', '(0 hidden)');
    rtLabel.append(rtCheck, rtText, rtCount);

    const pauseBtn = el('button', 'studio-midi-btn studio-midi-btn--warn', 'Pause');
    pauseBtn.type = 'button';
    pauseBtn.setAttribute('aria-pressed', String(this.store.isPaused()));
    pauseBtn.addEventListener('click', () => {
      const next = !this.store.isPaused();
      this.store.setPaused(next);
      this.scheduleRender();
    });

    const clearBtn = el('button', 'studio-midi-btn', 'Clear');
    clearBtn.type = 'button';
    clearBtn.addEventListener('click', () => {
      this.store.clear();
      this.activeFlashKeys.clear();
      this.scheduleRender();
    });

    const feedback = el('span', 'studio-midi-feedback');
    feedback.setAttribute('role', 'status');
    feedback.setAttribute('aria-live', 'polite');

    let feedbackTimer: number | null = null;
    const showFeedback = (msg: string): void => {
      feedback.textContent = msg;
      if (feedbackTimer !== null) window.clearTimeout(feedbackTimer);
      feedbackTimer = window.setTimeout(() => {
        feedback.textContent = '';
        feedbackTimer = null;
      }, 2400);
    };

    const copyJsonBtn = el('button', 'studio-midi-btn studio-midi-btn--accent', 'Copy Map (JSON)');
    copyJsonBtn.type = 'button';
    copyJsonBtn.addEventListener('click', () => {
      const txt = this.store.formatSummaryJson(this.status.deviceNames, filter);
      void copyToClipboard(txt).then((ok) => {
        showFeedback(ok ? 'Copied JSON map' : 'Copy failed');
      });
    });

    const copyTextBtn = el('button', 'studio-midi-btn', 'Copy Log (Text)');
    copyTextBtn.type = 'button';
    copyTextBtn.addEventListener('click', () => {
      const txt = this.store.formatSummaryText(this.status.deviceNames, filter);
      void copyToClipboard(txt).then((ok) => {
        showFeedback(ok ? 'Copied text log' : 'Copy failed');
      });
    });

    toolbar.append(
      portLabel,
      portSelect,
      chLabel,
      chSelect,
      kindLabel,
      kindSelect,
      rtLabel,
      pauseBtn,
      clearBtn,
      copyJsonBtn,
      copyTextBtn,
      feedback,
    );

    // --- Body ---
    const body = el('div', 'studio-midi-body');

    // Section 1: Discovered Controls (in-place keyed row updates)
    const discSection = el('section', 'studio-midi-section');
    const discHead = el('div', 'studio-midi-section__head');
    const discTitle = el('h3', 'studio-midi-section__title', 'Discovered Controls');
    discTitle.id = `${idPrefix}-disc-title`;
    const discMeta = el('span', 'studio-midi-section__meta', '0 unique controls');
    discHead.append(discTitle, discMeta);

    const discEmpty = el(
      'div',
      'studio-midi-empty',
      'Waiting for MIDI input… Plug in your controller (e.g., Novation Launchkey Mini), allow MIDI permission if your browser asks, then twist each knob or press pads/keys.',
    );

    const discWrap = el('div', 'studio-midi-table-wrap');
    discWrap.tabIndex = 0;
    discWrap.setAttribute('role', 'region');
    discWrap.setAttribute('aria-labelledby', discTitle.id);
    const discTable = el('table', 'studio-midi-table studio-midi-table--discovered');
    discTable.style.setProperty('--label-2', '"Port"');
    discTable.style.setProperty('--label-3', '"Ch"');
    discTable.style.setProperty('--label-4', '"Type"');
    discTable.style.setProperty('--label-5', '"Your Label"');
    discTable.style.setProperty('--label-6', '"Last"');
    discTable.style.setProperty('--label-7', '"Range"');
    discTable.style.setProperty('--label-8', '"Count"');
    discTable.style.setProperty('--label-9', '"Raw Hex"');

    const discThead = document.createElement('thead');
    const discHeadRow = document.createElement('tr');
    for (const col of ['Code', 'Port', 'Ch', 'Type', 'Your Label', 'Last', 'Range', 'Count', 'Raw Hex']) {
      const th = document.createElement('th');
      th.scope = 'col';
      th.textContent = col;
      discHeadRow.appendChild(th);
    }
    discThead.appendChild(discHeadRow);
    const discTbody = document.createElement('tbody');
    discTable.append(discThead, discTbody);
    discWrap.appendChild(discTable);
    discSection.append(discHead, discEmpty, discWrap);

    // Section 2: Live Event Stream
    const streamSection = el('section', 'studio-midi-section');
    const streamHead = el('div', 'studio-midi-section__head');
    const streamTitle = el('h3', 'studio-midi-section__title', 'Live Event Stream');
    streamTitle.id = `${idPrefix}-stream-title`;
    const streamMeta = el('span', 'studio-midi-section__meta', '0 events');
    streamHead.append(streamTitle, streamMeta);

    const streamEmpty = el(
      'div',
      'studio-midi-empty',
      'No MIDI events match the current filter yet.',
    );

    const streamWrap = el('div', 'studio-midi-table-wrap studio-midi-table-wrap--stream');
    streamWrap.tabIndex = 0;
    streamWrap.setAttribute('role', 'region');
    streamWrap.setAttribute('aria-labelledby', streamTitle.id);
    const streamTable = el('table', 'studio-midi-table studio-midi-table--stream');
    streamTable.style.setProperty('--label-2', '"Port"');
    streamTable.style.setProperty('--label-3', '"Ch"');
    streamTable.style.setProperty('--label-4', '"Message"');
    streamTable.style.setProperty('--label-5', '"Value"');
    streamTable.style.setProperty('--label-6', '"Raw Hex"');

    const streamThead = document.createElement('thead');
    const streamHeadRow = document.createElement('tr');
    for (const col of ['Time', 'Port', 'Ch', 'Message', 'Value', 'Raw Hex']) {
      const th = document.createElement('th');
      th.scope = 'col';
      th.textContent = col;
      streamHeadRow.appendChild(th);
    }
    streamThead.appendChild(streamHeadRow);
    const streamTbody = document.createElement('tbody');
    streamTable.append(streamThead, streamTbody);
    streamWrap.appendChild(streamTable);
    streamSection.append(streamHead, streamEmpty, streamWrap);

    body.append(discSection, streamSection);
    root.append(header, portsStrip, toolbar, body);

    const discRows = new Map<string, DiscoveredRowRefs>();
    let lastPortOptionsKey: string | null = null;
    let lastFlashCleanup: number | null = null;

    const createDiscoveredRow = (control: DiscoveredMidiControl): DiscoveredRowRefs => {
      const tr = document.createElement('tr');

      const codeTh = document.createElement('th');
      codeTh.scope = 'row';
      codeTh.textContent = control.code;

      const portTd = document.createElement('td');
      portTd.className = 'studio-midi-port-cell';

      const chTd = document.createElement('td');
      chTd.className = 'studio-midi-mono';

      const typeTd = document.createElement('td');
      const typeBadge = el('span', 'studio-midi-kind-badge');
      const hintSpan = el('span', 'studio-midi-hint');
      typeTd.append(typeBadge, document.createTextNode(' '), hintSpan);

      const labelTd = document.createElement('td');
      const labelInput = document.createElement('input');
      labelInput.type = 'text';
      labelInput.className = 'studio-midi-label-input';
      labelInput.placeholder = 'e.g. Knob 1';
      labelInput.setAttribute('aria-label', `Custom label for ${control.portName} ${control.code}`);
      labelInput.value = control.customLabel;
      labelInput.addEventListener('input', () => {
        this.store.setCustomLabel(control.key, labelInput.value);
      });
      // Prevent synth QWERTY note bindings while naming a MIDI control
      const stopKey = (ev: KeyboardEvent): void => {
        if (ev.key !== 'Escape' && ev.key !== 'Tab') {
          ev.stopPropagation();
        }
      };
      labelInput.addEventListener('keydown', stopKey);
      labelInput.addEventListener('keyup', stopKey);
      labelTd.appendChild(labelInput);

      const valTd = document.createElement('td');
      const valCell = el('span', 'studio-midi-val-cell');
      const valueText = el('span', 'studio-midi-mono');
      const meter = el('span', 'studio-midi-bar-meter');
      meter.setAttribute('aria-hidden', 'true');
      const meterFill = el('span', 'studio-midi-bar-meter__fill');
      meter.appendChild(meterFill);
      valCell.append(valueText, meter);
      valTd.appendChild(valCell);

      const rangeTd = document.createElement('td');
      rangeTd.className = 'studio-midi-mono';

      const countTd = document.createElement('td');
      countTd.className = 'studio-midi-mono';

      const hexTd = document.createElement('td');
      hexTd.className = 'studio-midi-mono';

      tr.append(codeTh, portTd, chTd, typeTd, labelTd, valTd, rangeTd, countTd, hexTd);
      return {
        tr,
        portTd,
        chTd,
        typeBadge,
        hintSpan,
        labelInput,
        valueText,
        meterFill,
        rangeTd,
        countTd,
        hexTd,
      };
    };

    const updateDiscoveredRow = (
      refs: DiscoveredRowRefs,
      control: DiscoveredMidiControl,
      now: number,
    ): void => {
      refs.portTd.textContent = control.portName;
      refs.portTd.title = control.portName;
      refs.chTd.textContent = control.channel === null ? 'SYS' : `Ch ${control.channel}`;
      refs.typeBadge.dataset.kind = control.groupKind;
      refs.typeBadge.textContent = formatGroupKindLabel(control.groupKind);
      refs.hintSpan.textContent = control.hint;

      if (document.activeElement !== refs.labelInput && refs.labelInput.value !== control.customLabel) {
        refs.labelInput.value = control.customLabel;
      }

      refs.valueText.textContent = control.lastValue === null ? '—' : String(control.lastValue);
      const pct = computeMeterPct(control);
      if (pct === null) {
        refs.meterFill.style.inlineSize = '0%';
      } else {
        refs.meterFill.style.inlineSize = `${pct.toFixed(1)}%`;
      }

      refs.rangeTd.textContent = formatValueRange(control);
      refs.countTd.textContent = String(control.count);
      refs.hexTd.textContent = control.rawHex;

      const flashUntil = this.activeFlashKeys.get(control.key);
      if (flashUntil && flashUntil > now) {
        refs.tr.dataset.active = 'true';
      } else {
        delete refs.tr.dataset.active;
      }
    };

    const refresh = (): void => {
      const snap = this.store.getSnapshot();
      const now = Date.now();

      // Connected ports strip
      portsStrip.textContent = '';
      if (!this.status.available) {
        portsStrip.textContent = `${this.status.label}. Use a Web MIDI browser (Chrome, Edge, Brave, or Opera) over localhost or HTTPS.`;
      } else if (this.status.deviceNames.length === 0) {
        portsStrip.textContent = 'Connected inputs: none detected yet. Connect your controller via USB.';
      } else {
        const prefix = el('span', undefined, `Connected inputs (${this.status.deviceNames.length}):`);
        portsStrip.appendChild(prefix);
        for (const name of this.status.deviceNames) {
          const pill = el('span', 'studio-midi-port-pill', name);
          portsStrip.appendChild(pill);
        }
      }

      // Sync port filter options when port list changes
      const portNames = [...new Set([...this.status.deviceNames, ...snap.seenPorts])].sort((a, b) =>
        a.localeCompare(b),
      );
      const portKey = portNames.join('\0');
      if (portKey !== lastPortOptionsKey) {
        lastPortOptionsKey = portKey;
        const prev = filter.port ?? 'all';
        portSelect.textContent = '';
        const allOpt = document.createElement('option');
        allOpt.value = 'all';
        allOpt.textContent = 'All ports';
        portSelect.appendChild(allOpt);
        for (const name of portNames) {
          const opt = document.createElement('option');
          opt.value = name;
          opt.textContent = name;
          portSelect.appendChild(opt);
        }
        const keep = prev === 'all' || portNames.includes(prev) ? prev : 'all';
        filter.port = keep;
        portSelect.value = keep;
      }

      // Sync controls
      rtCheck.checked = snap.includeRealtime;
      rtCount.textContent = `(${snap.hiddenRealtimeCount} hidden)`;
      pauseBtn.setAttribute('aria-pressed', String(snap.paused));
      pauseBtn.textContent = snap.paused ? 'Resume' : 'Pause';

      // Discovered controls table (in-place keyed update preserves input focus)
      const discovered = this.store.getDiscovered(filter);
      discMeta.textContent = `${discovered.length} unique control${discovered.length === 1 ? '' : 's'}`;
      discEmpty.hidden = discovered.length > 0;
      discWrap.hidden = discovered.length === 0;

      const visibleKeys = new Set<string>();
      let needsFlashCleanup = false;
      for (let i = 0; i < discovered.length; i++) {
        const control = discovered[i];
        if (!control) continue;
        visibleKeys.add(control.key);
        let refs = discRows.get(control.key);
        if (!refs) {
          refs = createDiscoveredRow(control);
          discRows.set(control.key, refs);
        }
        updateDiscoveredRow(refs, control, now);
        if (refs.tr.dataset.active === 'true') needsFlashCleanup = true;
        const currentAtPos = discTbody.children[i];
        if (currentAtPos !== refs.tr) {
          discTbody.insertBefore(refs.tr, currentAtPos ?? null);
        }
      }
      for (const [key, refs] of discRows) {
        if (!visibleKeys.has(key)) {
          refs.tr.remove();
          discRows.delete(key);
        }
      }

      // Clear expired flash highlights cleanly
      for (const [key, until] of this.activeFlashKeys) {
        if (until <= now) this.activeFlashKeys.delete(key);
      }
      if (needsFlashCleanup && lastFlashCleanup === null) {
        lastFlashCleanup = window.setTimeout(() => {
          lastFlashCleanup = null;
          if (!this.disposed) refresh();
        }, 280);
      }

      // Live event stream table
      const events = this.store.getEvents(filter);
      const shownEvents = events.slice(0, MAX_RENDERED_STREAM_ROWS);
      streamMeta.textContent = `${events.length} shown · ${snap.totalEvents} total`;
      streamEmpty.hidden = shownEvents.length > 0;
      streamWrap.hidden = shownEvents.length === 0;

      const baseTs = this.store.getBaseTimestamp();
      const frag = document.createDocumentFragment();
      for (const ev of shownEvents) {
        const tr = document.createElement('tr');

        const timeTh = document.createElement('th');
        timeTh.scope = 'row';
        timeTh.textContent = formatRelativeTime(ev.timestamp, baseTs);

        const portTd = document.createElement('td');
        portTd.className = 'studio-midi-port-cell';
        portTd.textContent = ev.portName;
        portTd.title = ev.portName;

        const chTd = document.createElement('td');
        chTd.className = 'studio-midi-mono';
        chTd.textContent = ev.channel === null ? 'SYS' : `Ch ${ev.channel}`;

        const msgTd = document.createElement('td');
        const badge = el('span', 'studio-midi-kind-badge', ev.label);
        badge.dataset.kind = ev.kind === 'note-off' ? 'note' : ev.kind;
        msgTd.appendChild(badge);

        const valTd = document.createElement('td');
        valTd.className = 'studio-midi-mono';
        valTd.textContent = ev.detail;

        const hexTd = document.createElement('td');
        hexTd.className = 'studio-midi-mono';
        hexTd.textContent = formatHexBytes(ev.rawBytes);

        tr.append(timeTh, portTd, chTd, msgTd, valTd, hexTd);
        frag.appendChild(tr);
      }
      streamTbody.textContent = '';
      streamTbody.appendChild(frag);
    };

    const dispose = (): void => {
      if (feedbackTimer !== null) {
        window.clearTimeout(feedbackTimer);
        feedbackTimer = null;
      }
      if (lastFlashCleanup !== null) {
        window.clearTimeout(lastFlashCleanup);
        lastFlashCleanup = null;
      }
      discRows.clear();
    };

    return { root, refresh, dispose };
  }
}
