export type Arp2600mScopeReader = (bufL: Float32Array, bufR: Float32Array) => void;

function rmsDb(buf: Float32Array): string {
  let sum = 0;
  for (let i = 0; i < buf.length; i++) {
    const v = buf[i] ?? 0;
    sum += v * v;
  }
  const rms = Math.sqrt(sum / Math.max(1, buf.length));
  if (rms < 0.0001) return '-∞ dB';
  return `${(20 * Math.log10(rms)).toFixed(1)} dB`;
}

export class Arp2600mScopeBar {
  readonly root: HTMLElement;

  private readonly themeHost: HTMLElement;
  private readonly screen: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly readScope: Arp2600mScopeReader;
  private readonly bufL: Float32Array;
  private readonly bufR: Float32Array;
  private readonly meterFillL: HTMLElement;
  private readonly meterFillR: HTMLElement;
  private readonly meterTextL: HTMLElement;
  private readonly meterTextR: HTMLElement;
  private readonly resizeObserver: ResizeObserver;
  private readonly reducedMotionQuery: MediaQueryList;

  private active = false;
  private disposed = false;
  private rafId: number | null = null;
  private lastDrawMs = 0;

  private readonly loop = (now: number): void => {
    if (!this.active || this.disposed) {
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

  constructor(
    themeHost: HTMLElement,
    readScope: Arp2600mScopeReader,
    bufferSize = 1024,
  ) {
    this.themeHost = themeHost;
    this.readScope = readScope;
    this.bufL = new Float32Array(bufferSize);
    this.bufR = new Float32Array(bufferSize);
    this.reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

    this.root = document.createElement('div');
    this.root.className = 'm2600-scope-bar';

    this.screen = document.createElement('div');
    this.screen.className = 'm2600-scope-screen';

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'm2600-scope-canvas';
    this.canvas.setAttribute('aria-label', 'Live stereo oscilloscope waveform');
    this.ctx = this.canvas.getContext('2d');
    this.screen.appendChild(this.canvas);

    const stats = document.createElement('div');
    stats.className = 'm2600-scope-stats';

    const rowL = document.createElement('div');
    rowL.className = 'm2600-scope-meter-row';
    const lblL = document.createElement('span');
    lblL.textContent = 'L';
    const trackL = document.createElement('div');
    trackL.className = 'm2600-scope-meter__track';
    this.meterFillL = document.createElement('div');
    this.meterFillL.className = 'm2600-scope-meter__fill';
    trackL.appendChild(this.meterFillL);
    this.meterTextL = document.createElement('span');
    this.meterTextL.className = 'm2600-scope-meter__db';
    this.meterTextL.textContent = '-∞ dB';
    rowL.append(lblL, trackL, this.meterTextL);

    const rowR = document.createElement('div');
    rowR.className = 'm2600-scope-meter-row';
    const lblR = document.createElement('span');
    lblR.textContent = 'R';
    const trackR = document.createElement('div');
    trackR.className = 'm2600-scope-meter__track';
    this.meterFillR = document.createElement('div');
    this.meterFillR.className = 'm2600-scope-meter__fill m2600-scope-meter__fill--r';
    trackR.appendChild(this.meterFillR);
    this.meterTextR = document.createElement('span');
    this.meterTextR.className = 'm2600-scope-meter__db';
    this.meterTextR.textContent = '-∞ dB';
    rowR.append(lblR, trackR, this.meterTextR);

    stats.append(rowL, rowR);
    this.root.append(this.screen, stats);

    this.resizeObserver = new ResizeObserver(() => {
      if (!this.disposed && !this.root.hidden) this.renderOnce();
    });
    this.resizeObserver.observe(this.screen);
  }

  setActive(active: boolean): void {
    this.active = active;
    if (active && this.rafId === null && !this.disposed) {
      this.rafId = requestAnimationFrame(this.loop);
    } else if (!active && this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  updatePeaks(peakL: number, peakR: number): void {
    const pL = Math.max(0, Math.min(1, peakL));
    const pR = Math.max(0, Math.min(1, peakR));
    this.meterFillL.style.inlineSize = `${(pL * 100).toFixed(1)}%`;
    this.meterFillR.style.inlineSize = `${(pR * 100).toFixed(1)}%`;
    this.meterFillL.dataset.clip = pL >= 0.96 ? 'true' : 'false';
    this.meterFillR.dataset.clip = pR >= 0.96 ? 'true' : 'false';
  }

  renderOnce(): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const rect = this.screen.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(120, Math.round(rect.width));
    const h = Math.max(40, Math.round(rect.height));
    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const styles = getComputedStyle(this.themeHost);
    const bg = styles.getPropertyValue('--m2600-scope-bg').trim() || '#090e18';
    const grid =
      styles.getPropertyValue('--m2600-scope-grid').trim() || 'rgba(128,173,239,0.2)';
    const traceL = styles.getPropertyValue('--m2600-scope-trace-l').trim() || '#80adef';
    const traceR = styles.getPropertyValue('--m2600-scope-trace-r').trim() || '#3dd6c2';

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 1; x < 8; x++) {
      const px = (w * x) / 8;
      ctx.moveTo(px, 0);
      ctx.lineTo(px, h);
    }
    ctx.moveTo(0, h / 4);
    ctx.lineTo(w, h / 4);
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.moveTo(0, (h * 3) / 4);
    ctx.lineTo(w, (h * 3) / 4);
    ctx.stroke();

    this.readScope(this.bufL, this.bufR);

    let triggerIdx = 0;
    const half = Math.floor(this.bufL.length / 2);
    for (let i = 1; i < half; i++) {
      if ((this.bufL[i - 1] ?? 0) < 0 && (this.bufL[i] ?? 0) >= 0) {
        triggerIdx = i;
        break;
      }
    }

    const viewLen = Math.min(512, this.bufL.length - triggerIdx);

    const drawChannel = (buf: Float32Array, color: string): void => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      for (let i = 0; i < viewLen; i++) {
        const x = (i / Math.max(1, viewLen - 1)) * w;
        const sample = buf[triggerIdx + i] ?? 0;
        const y = h / 2 - sample * (h * 0.44);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };

    drawChannel(this.bufR, traceR);
    drawChannel(this.bufL, traceL);

    this.meterTextL.textContent = rmsDb(this.bufL);
    this.meterTextR.textContent = rmsDb(this.bufR);
  }

  destroy(): void {
    this.disposed = true;
    this.setActive(false);
    this.resizeObserver.disconnect();
    this.root.remove();
  }
}
