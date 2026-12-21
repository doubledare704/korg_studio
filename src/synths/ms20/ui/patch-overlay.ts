import {
  MS20_CABLE_COLORS,
  MS20_JACK_BY_ID,
  normalizeMs20CableEndpoints,
  type Ms20JackId,
  type Ms20PatchCable,
} from '../shared/patch-spec.ts';

const SVG_NS = 'http://www.w3.org/2000/svg';

interface Point {
  x: number;
  y: number;
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 1000;
}

function buildCatenaryPath(a: Point, b: Point, seed: number): string {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const spread = ((seed / 1000) - 0.5) * 24;
  const sag = Math.min(160, 32 + dist * 0.28 + Math.abs(dx) * 0.08) + Math.abs(spread) * 0.4;
  const cx1 = a.x + dx * 0.25 + spread * 0.55;
  const cy1 = Math.max(a.y, b.y) * 0.2 + a.y * 0.8 + sag;
  const cx2 = a.x + dx * 0.75 - spread * 0.55;
  const cy2 = Math.max(a.y, b.y) * 0.2 + b.y * 0.8 + sag;
  return `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} C ${cx1.toFixed(1)} ${cy1.toFixed(1)}, ${cx2.toFixed(1)} ${cy2.toFixed(1)}, ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
}

/**
 * Interactive SVG catenary Bezier patch-cable overlay for the 35-jack MS-20 patchbay.
 * Supports pointer drag, keyboard/mouse click-to-patch, Escape cancel, unplug via
 * click / dblclick / right-click / Delete / Backspace, ResizeObserver tracking,
 * and polite ARIA live announcements.
 */
export class Ms20PatchOverlay {
  private readonly host: HTMLElement;
  private readonly jacks: Map<Ms20JackId, HTMLButtonElement>;
  private readonly svg: SVGSVGElement;
  private readonly cablesLayer: SVGGElement;
  private readonly previewLayer: SVGGElement;
  private readonly liveRegion: HTMLElement;
  private readonly resizeObserver: ResizeObserver;
  private readonly scrollContainer: HTMLElement | null;

  private cables: Ms20PatchCable[] = [];
  private visible = true;
  private colorMode: string | 'auto' = 'auto';
  private nextColorIdx = 0;
  private cableSeq = 1;
  private changeCallbacks: Array<(cables: Ms20PatchCable[]) => void> = [];

  private armedJack: Ms20JackId | null = null;
  private dragSource: Ms20JackId | null = null;
  private dragStart: Point | null = null;
  private isDragging = false;
  private suppressNextClick = false;
  private rafPending = false;

  private readonly handleWindowPointerMove = (ev: PointerEvent): void => {
    if (!this.dragSource || !this.dragStart) return;
    const dx = ev.clientX - this.dragStart.x;
    const dy = ev.clientY - this.dragStart.y;
    if (!this.isDragging && Math.hypot(dx, dy) > 5) {
      this.isDragging = true;
      this.armedJack = null;
      this.updateJackHighlights(this.dragSource);
    }
    if (this.isDragging) {
      const a = this.getJackCenter(this.dragSource);
      const hostRect = this.host.getBoundingClientRect();
      const b: Point = { x: ev.clientX - hostRect.left, y: ev.clientY - hostRect.top };
      if (a) {
        this.renderPreviewCable(a, b, this.pickNextColor());
      }
    }
  };

  private readonly handleWindowPointerUp = (ev: PointerEvent): void => {
    if (!this.dragSource) return;
    const source = this.dragSource;
    const wasDragging = this.isDragging;

    this.dragSource = null;
    this.dragStart = null;
    this.isDragging = false;
    this.clearPreview();

    if (wasDragging) {
      this.suppressNextClick = true;
      window.setTimeout(() => {
        this.suppressNextClick = false;
      }, 0);

      const el = document.elementFromPoint(ev.clientX, ev.clientY);
      const jackEl = el?.closest<HTMLButtonElement>('.ms20-jack');
      const targetId = jackEl?.dataset.jackId as Ms20JackId | undefined;
      if (targetId && targetId in MS20_JACK_BY_ID) {
        this.tryConnect(source, targetId);
      } else {
        this.announce('Patch cable drag cancelled.');
      }
      this.updateJackHighlights(null);
    }
  };

  private readonly handleWindowKeyDown = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape' && (this.armedJack || this.isDragging)) {
      ev.preventDefault();
      this.armedJack = null;
      this.dragSource = null;
      this.dragStart = null;
      this.isDragging = false;
      this.clearPreview();
      this.updateJackHighlights(null);
      this.announce('Patching cancelled.');
    }
  };

  private readonly handleScrollOrResize = (): void => {
    this.scheduleRender();
  };

  constructor(host: HTMLElement, jacks: Map<Ms20JackId, HTMLButtonElement>) {
    this.host = host;
    this.jacks = jacks;

    this.svg = document.createElementNS(SVG_NS, 'svg');
    this.svg.setAttribute('class', 'ms20-patch-svg');
    this.svg.setAttribute('aria-label', 'MS-20 patch cables overlay');

    this.cablesLayer = document.createElementNS(SVG_NS, 'g');
    this.previewLayer = document.createElementNS(SVG_NS, 'g');
    this.svg.append(this.cablesLayer, this.previewLayer);
    this.host.appendChild(this.svg);

    this.liveRegion = document.createElement('div');
    this.liveRegion.className = 'ms20-sr-only';
    this.liveRegion.setAttribute('aria-live', 'polite');
    this.host.appendChild(this.liveRegion);

    this.resizeObserver = new ResizeObserver(() => {
      this.scheduleRender();
    });
    this.resizeObserver.observe(this.host);

    this.scrollContainer = this.host.closest<HTMLElement>('.ms20-rack-scroll');
    this.scrollContainer?.addEventListener('scroll', this.handleScrollOrResize, { passive: true });
    window.addEventListener('resize', this.handleScrollOrResize, { passive: true });
    window.addEventListener('pointermove', this.handleWindowPointerMove);
    window.addEventListener('pointerup', this.handleWindowPointerUp);
    window.addEventListener('keydown', this.handleWindowKeyDown);

    this.scheduleRender();
  }

  onChange(cb: (cables: Ms20PatchCable[]) => void): void {
    this.changeCallbacks.push(cb);
  }

  setCables(cables: Ms20PatchCable[]): void {
    this.cables = cables.map((c) => ({ ...c }));
    this.syncPatchedAttributes();
    this.scheduleRender();
  }

  getCables(): Ms20PatchCable[] {
    return this.cables.map((c) => ({ ...c }));
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.svg.style.display = visible ? '' : 'none';
  }

  setColorMode(color: string | 'auto'): void {
    this.colorMode = color;
  }

  clearAll(): void {
    if (this.cables.length === 0) return;
    this.cables = [];
    this.armedJack = null;
    this.updateJackHighlights(null);
    this.syncPatchedAttributes();
    this.render();
    this.emitChange();
    this.announce('All patch cables removed.');
  }

  refreshLayout(): void {
    this.scheduleRender();
  }

  handleJackPointerDown(id: Ms20JackId, ev: PointerEvent): void {
    if (ev.button !== 0) return;
    this.dragSource = id;
    this.dragStart = { x: ev.clientX, y: ev.clientY };
    this.isDragging = false;
  }

  handleJackClick(id: Ms20JackId): void {
    if (this.suppressNextClick) {
      this.suppressNextClick = false;
      return;
    }

    if (this.armedJack === null) {
      this.armedJack = id;
      this.updateJackHighlights(id);
      const spec = MS20_JACK_BY_ID[id];
      this.announce(`Selected ${spec.label}. Click a compatible jack to patch, or press Escape to cancel.`);
      return;
    }

    if (this.armedJack === id) {
      this.armedJack = null;
      this.updateJackHighlights(null);
      this.announce('Patching cancelled.');
      return;
    }

    const from = this.armedJack;
    const connected = this.tryConnect(from, id);
    if (connected) {
      this.armedJack = null;
      this.updateJackHighlights(null);
    } else {
      this.armedJack = id;
      this.updateJackHighlights(id);
      const spec = MS20_JACK_BY_ID[id];
      this.announce(`Incompatible pair. Now selected ${spec.label}.`);
    }
  }

  destroy(): void {
    this.resizeObserver.disconnect();
    this.scrollContainer?.removeEventListener('scroll', this.handleScrollOrResize);
    window.removeEventListener('resize', this.handleScrollOrResize);
    window.removeEventListener('pointermove', this.handleWindowPointerMove);
    window.removeEventListener('pointerup', this.handleWindowPointerUp);
    window.removeEventListener('keydown', this.handleWindowKeyDown);
    this.svg.remove();
    this.liveRegion.remove();
  }

  private pickNextColor(): string {
    if (this.colorMode !== 'auto') return this.colorMode;
    const entry = MS20_CABLE_COLORS[this.nextColorIdx % MS20_CABLE_COLORS.length];
    return entry?.hex ?? '#f5a623';
  }

  private consumeColor(): string {
    const color = this.pickNextColor();
    if (this.colorMode === 'auto') {
      this.nextColorIdx = (this.nextColorIdx + 1) % MS20_CABLE_COLORS.length;
    }
    return color;
  }

  private tryConnect(a: Ms20JackId, b: Ms20JackId): boolean {
    const pair = normalizeMs20CableEndpoints(a, b);
    if (!pair) return false;
    const [from, to] = pair;

    const duplicate = this.cables.some(
      (c) => (c.from === from && c.to === to) || (c.from === to && c.to === from),
    );
    if (duplicate) {
      this.announce(`Already patched ${MS20_JACK_BY_ID[from].label} to ${MS20_JACK_BY_ID[to].label}.`);
      return false;
    }

    const cable: Ms20PatchCable = {
      id: `ms20_c_${Date.now()}_${this.cableSeq++}`,
      from,
      to,
      color: this.consumeColor(),
    };

    this.cables = [...this.cables, cable];
    this.syncPatchedAttributes();
    this.render();
    this.emitChange();
    this.announce(`Patched ${MS20_JACK_BY_ID[from].label} to ${MS20_JACK_BY_ID[to].label}.`);
    return true;
  }

  private removeCable(cableId: string): void {
    const target = this.cables.find((c) => c.id === cableId);
    if (!target) return;
    this.cables = this.cables.filter((c) => c.id !== cableId);
    this.syncPatchedAttributes();
    this.render();
    this.emitChange();
    this.announce(`Disconnected ${MS20_JACK_BY_ID[target.from].label} from ${MS20_JACK_BY_ID[target.to].label}.`);
  }

  private emitChange(): void {
    const snapshot = this.getCables();
    for (const cb of this.changeCallbacks) {
      cb(snapshot);
    }
  }

  private announce(msg: string): void {
    this.liveRegion.textContent = msg;
  }

  private syncPatchedAttributes(): void {
    const patchedSet = new Set<Ms20JackId>();
    for (const cable of this.cables) {
      patchedSet.add(cable.from);
      patchedSet.add(cable.to);
    }
    for (const [id, el] of this.jacks) {
      if (patchedSet.has(id)) {
        el.dataset.patched = 'true';
      } else {
        delete el.dataset.patched;
      }
    }
  }

  private updateJackHighlights(source: Ms20JackId | null): void {
    for (const [id, el] of this.jacks) {
      delete el.dataset.armed;
      delete el.dataset.compatible;
      delete el.dataset.incompatible;
      if (!source) continue;

      if (id === source) {
        el.dataset.armed = 'true';
      } else if (normalizeMs20CableEndpoints(source, id) !== null) {
        el.dataset.compatible = 'true';
      } else {
        el.dataset.incompatible = 'true';
      }
    }
  }

  private getJackCenter(id: Ms20JackId): Point | null {
    const btn = this.jacks.get(id);
    if (!btn) return null;
    const socket = btn.querySelector<HTMLElement>('.ms20-jack__socket') ?? btn;
    const hostRect = this.host.getBoundingClientRect();
    const r = socket.getBoundingClientRect();
    return {
      x: r.left - hostRect.left + r.width / 2,
      y: r.top - hostRect.top + r.height / 2,
    };
  }

  private clearPreview(): void {
    this.previewLayer.replaceChildren();
  }

  private renderPreviewCable(a: Point, b: Point, color: string): void {
    const d = buildCatenaryPath(a, b, 500);
    const group = document.createElementNS(SVG_NS, 'g');
    group.setAttribute('class', 'ms20-patch-cable ms20-patch-cable--preview');

    const body = document.createElementNS(SVG_NS, 'path');
    body.setAttribute('class', 'ms20-patch-cable__body');
    body.setAttribute('d', d);
    body.setAttribute('stroke', color);
    body.setAttribute('stroke-dasharray', '6 4');

    const plugA = document.createElementNS(SVG_NS, 'circle');
    plugA.setAttribute('class', 'ms20-patch-cable__plug');
    plugA.setAttribute('cx', String(a.x));
    plugA.setAttribute('cy', String(a.y));
    plugA.setAttribute('r', '5.5');
    plugA.setAttribute('fill', color);

    const plugB = document.createElementNS(SVG_NS, 'circle');
    plugB.setAttribute('class', 'ms20-patch-cable__plug');
    plugB.setAttribute('cx', String(b.x));
    plugB.setAttribute('cy', String(b.y));
    plugB.setAttribute('r', '4.5');
    plugB.setAttribute('fill', color);

    group.append(body, plugA, plugB);
    this.previewLayer.replaceChildren(group);
  }

  private scheduleRender(): void {
    if (this.rafPending) return;
    this.rafPending = true;
    requestAnimationFrame(() => {
      this.rafPending = false;
      this.render();
    });
  }

  private render(): void {
    const w = this.host.scrollWidth;
    const h = this.host.scrollHeight;
    if (w > 0 && h > 0) {
      this.svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    }

    const fragment = document.createDocumentFragment();
    for (const cable of this.cables) {
      const a = this.getJackCenter(cable.from);
      const b = this.getJackCenter(cable.to);
      if (!a || !b) continue;

      const d = buildCatenaryPath(a, b, hashString(cable.id));
      const fromSpec = MS20_JACK_BY_ID[cable.from];
      const toSpec = MS20_JACK_BY_ID[cable.to];

      const group = document.createElementNS(SVG_NS, 'g');
      group.setAttribute('class', 'ms20-patch-cable');
      group.setAttribute('role', 'button');
      group.setAttribute('tabindex', '0');
      group.setAttribute(
        'aria-label',
        `Remove patch cable from ${fromSpec.label} to ${toSpec.label}`,
      );

      const shadow = document.createElementNS(SVG_NS, 'path');
      shadow.setAttribute('class', 'ms20-patch-cable__shadow');
      shadow.setAttribute('d', d);
      shadow.setAttribute('transform', 'translate(0, 3)');

      const body = document.createElementNS(SVG_NS, 'path');
      body.setAttribute('class', 'ms20-patch-cable__body');
      body.setAttribute('d', d);
      body.setAttribute('stroke', cable.color);

      const sheen = document.createElementNS(SVG_NS, 'path');
      sheen.setAttribute('class', 'ms20-patch-cable__sheen');
      sheen.setAttribute('d', d);

      const plugA = document.createElementNS(SVG_NS, 'circle');
      plugA.setAttribute('class', 'ms20-patch-cable__plug');
      plugA.setAttribute('cx', String(a.x));
      plugA.setAttribute('cy', String(a.y));
      plugA.setAttribute('r', '5.5');
      plugA.setAttribute('fill', cable.color);

      const plugB = document.createElementNS(SVG_NS, 'circle');
      plugB.setAttribute('class', 'ms20-patch-cable__plug');
      plugB.setAttribute('cx', String(b.x));
      plugB.setAttribute('cy', String(b.y));
      plugB.setAttribute('r', '5.5');
      plugB.setAttribute('fill', cable.color);

      const hit = document.createElementNS(SVG_NS, 'path');
      hit.setAttribute('class', 'ms20-patch-cable__hit');
      hit.setAttribute('d', d);

      const title = document.createElementNS(SVG_NS, 'title');
      title.textContent = `${fromSpec.label} → ${toSpec.label} (click, right-click, or Delete to remove)`;

      group.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.removeCable(cable.id);
      });
      group.addEventListener('dblclick', (ev) => {
        ev.stopPropagation();
        this.removeCable(cable.id);
      });
      group.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        this.removeCable(cable.id);
      });
      group.addEventListener('keydown', (ev: KeyboardEvent) => {
        if (ev.key === 'Delete' || ev.key === 'Backspace' || ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          this.removeCable(cable.id);
        }
      });

      group.append(title, shadow, body, sheen, plugA, plugB, hit);
      fragment.appendChild(group);
    }

    this.cablesLayer.replaceChildren(fragment);
    this.svg.style.display = this.visible ? '' : 'none';
  }
}
