export type ScopeReader = (bufL: Float32Array, bufR: Float32Array) => void;

function rmsDb(buf: Float32Array): string {
  let sum = 0;
  for (let i = 0; i < buf.length; i++) {
    const v = buf[i] ?? 0;
    sum += v * v;
  }
  const rms = Math.sqrt(sum / Math.max(1, buf.length));
  if (rms < 0.0001) return '-∞ dB';
  const db = 20 * Math.log10(rms);
  return `${db.toFixed(1)} dB`;
}

function findRisingZeroCross(buf: Float32Array): number {
  const half = Math.floor(buf.length / 2);
  for (let i = 1; i < half; i++) {
    const prev = buf[i - 1] ?? 0;
    const curr = buf[i] ?? 0;
    if (prev < 0 && curr >= 0) return i;
  }
  return 0;
}

export class ScopeCanvas {
  readonly root: HTMLElement;

  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly screen: HTMLElement;
  private readonly readScope: ScopeReader;
  private readonly bufL: Float32Array;
  private readonly bufR: Float32Array;
  private readonly meterFillL: HTMLElement;
  private readonly meterFillR: HTMLElement;
  private readonly readoutL: HTMLElement;
  private readonly readoutR: HTMLElement;
  private readonly resizeObserver: ResizeObserver;
  private readonly reducedMotionQuery: MediaQueryList;

  private active = false;
  private rafId: number | null = null;
  private lastDrawMs = 0;
  private widthCss = 640;
  private heightCss = 86;

  private readonly loop = (now: number): void => {
    if (!this.active) {
      this.rafId = null;
      return;
    }

    const minInterval = this.reducedMotionQuery.matches ? 125 : 16;
    if (!document.hidden && now - this.lastDrawMs >= minInterval) {
      this.lastDrawMs = now;
      this.renderOnce();
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  constructor(readScope: ScopeReader, bufferSize = 512) {
    this.readScope = readScope;
    this.bufL = new Float32Array(bufferSize);
    this.bufR = new Float32Array(bufferSize);
    this.reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

    this.root = document.createElement('section');
    this.root.className = 'scope-bar';
    this.root.setAttribute('aria-label', 'Stereo oscilloscope and output meters');

    this.screen = document.createElement('div');
    this.screen.className = 'scope-screen';

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'scope-canvas';
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', 'Live stereo L and R oscilloscope trace');
    this.ctx = this.canvas.getContext('2d');
    this.screen.appendChild(this.canvas);

    const stats = document.createElement('div');
    stats.className = 'scope-stats';

    const rowL = document.createElement('div');
    rowL.className = 'scope-meter-row';
    const lblL = document.createElement('span');
    lblL.textContent = 'L';
    const trackL = document.createElement('div');
    trackL.className = 'scope-meter-bar';
    this.meterFillL = document.createElement('div');
    this.meterFillL.className = 'scope-meter-fill';
    trackL.appendChild(this.meterFillL);
    this.readoutL = document.createElement('span');
    this.readoutL.textContent = '-∞ dB';
    rowL.append(lblL, trackL, this.readoutL);

    const rowR = document.createElement('div');
    rowR.className = 'scope-meter-row';
    const lblR = document.createElement('span');
    lblR.textContent = 'R';
    const trackR = document.createElement('div');
    trackR.className = 'scope-meter-bar';
    this.meterFillR = document.createElement('div');
    this.meterFillR.className = 'scope-meter-fill scope-meter-fill--r';
    trackR.appendChild(this.meterFillR);
    this.readoutR = document.createElement('span');
    this.readoutR.textContent = '-∞ dB';
    rowR.append(lblR, trackR, this.readoutR);

    const legend = document.createElement('div');
    legend.className = 'scope-legend';
    legend.innerHTML = '<span>L: Main / Accent</span><span>R: Cyan</span>';

    stats.append(rowL, rowR, legend);
    this.root.append(this.screen, stats);

    this.resizeObserver = new ResizeObserver(() => {
      this.syncCanvasSize();
      if (!this.active) this.renderFlatTrace();
    });
    this.resizeObserver.observe(this.screen);
    this.syncCanvasSize();
    this.renderFlatTrace();
  }

  setActive(active: boolean): void {
    this.active = active;
    if (active && this.rafId === null) {
      this.lastDrawMs = 0;
      this.rafId = requestAnimationFrame(this.loop);
    } else if (!active && this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
      this.renderFlatTrace();
    }
  }

  updatePeaks(peakL: number, peakR: number): void {
    const clampedL = Math.max(0, Math.min(1, peakL));
    const clampedR = Math.max(0, Math.min(1, peakR));
    this.meterFillL.style.inlineSize = `${(clampedL * 100).toFixed(1)}%`;
    this.meterFillR.style.inlineSize = `${(clampedR * 100).toFixed(1)}%`;
    this.meterFillL.dataset.clip = clampedL >= 0.96 ? 'true' : 'false';
    this.meterFillR.dataset.clip = clampedR >= 0.96 ? 'true' : 'false';
  }

  renderOnce(): void {
    const ctx = this.ctx;
    if (!ctx) return;

    this.readScope(this.bufL, this.bufR);
    this.readoutL.textContent = rmsDb(this.bufL);
    this.readoutR.textContent = rmsDb(this.bufR);

    const cs = getComputedStyle(document.documentElement);
    const bg = cs.getPropertyValue('--scope-bg').trim() || '#080b0a';
    const grid = cs.getPropertyValue('--scope-grid').trim() || 'rgba(255,122,43,0.16)';
    const traceL = cs.getPropertyValue('--scope-trace-l').trim() || '#ff8c42';
    const traceR = cs.getPropertyValue('--scope-trace-r').trim() || '#4ad9c8';

    const w = this.widthCss;
    const h = this.heightCss;
    const midY = h / 2;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle phosphor graticule grid
    ctx.strokeStyle = grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < 8; i++) {
      const gx = (w / 8) * i;
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
    }
    ctx.moveTo(0, h * 0.25);
    ctx.lineTo(w, h * 0.25);
    ctx.moveTo(0, h * 0.75);
    ctx.lineTo(w, h * 0.75);
    ctx.stroke();

    // Zero crossing baseline
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(w, midY);
    ctx.stroke();
    ctx.restore();

    const start = findRisingZeroCross(this.bufL);
    const count = Math.min(256, this.bufL.length - start);
    const scaleY = h * 0.42;
    const glow = !this.reducedMotionQuery.matches;

    this.drawTrace(ctx, this.bufR, start, count, w, midY, scaleY, traceR, 1.5, glow ? 4 : 0);
    this.drawTrace(ctx, this.bufL, start, count, w, midY, scaleY, traceL, 2, glow ? 6 : 0);
  }

  destroy(): void {
    this.setActive(false);
    this.resizeObserver.disconnect();
    this.root.remove();
  }

  private renderFlatTrace(): void {
    this.bufL.fill(0);
    this.bufR.fill(0);
    const ctx = this.ctx;
    if (!ctx) return;

    const cs = getComputedStyle(document.documentElement);
    const bg = cs.getPropertyValue('--scope-bg').trim() || '#080b0a';
    const grid = cs.getPropertyValue('--scope-grid').trim() || 'rgba(255,122,43,0.16)';
    const traceL = cs.getPropertyValue('--scope-trace-l').trim() || '#ff8c42';

    const w = this.widthCss;
    const h = this.heightCss;
    const midY = h / 2;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < 8; i++) {
      const gx = (w / 8) * i;
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
    }
    ctx.stroke();

    ctx.strokeStyle = traceL;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(w, midY);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  private drawTrace(
    ctx: CanvasRenderingContext2D,
    buf: Float32Array,
    start: number,
    count: number,
    width: number,
    midY: number,
    scaleY: number,
    color: string,
    lineWidth: number,
    blur: number,
  ): void {
    if (count < 2) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = 'round';
    if (blur > 0) {
      ctx.shadowColor = color;
      ctx.shadowBlur = blur;
    }
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const sample = buf[start + i] ?? 0;
      const clamped = Math.max(-1.2, Math.min(1.2, sample));
      const x = (i / (count - 1)) * width;
      const y = midY - clamped * scaleY;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  private syncCanvasSize(): void {
    const rect = this.screen.getBoundingClientRect();
    const w = Math.max(120, Math.round(rect.width || 640));
    const h = Math.max(60, Math.round(rect.height || 86));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.widthCss = w;
    this.heightCss = h;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
}
