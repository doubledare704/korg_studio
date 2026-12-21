export type Ms20ScopeReader = (bufL: Float32Array, bufR: Float32Array) => void;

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

export class Ms20ScopeBar {
  readonly root: HTMLElement;

  private readonly themeRoot: HTMLElement;
  private readonly screen: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly meterLabel: HTMLElement;
  private readonly meterFill: HTMLElement;
  private readonly readScope: Ms20ScopeReader;
  private readonly bufL: Float32Array;
  private readonly bufR: Float32Array;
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

  constructor(themeRoot: HTMLElement, readScope: Ms20ScopeReader, bufferSize = 1024) {
    this.themeRoot = themeRoot;
    this.readScope = readScope;
    this.bufL = new Float32Array(bufferSize);
    this.bufR = new Float32Array(bufferSize);
    this.reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

    this.root = document.createElement('div');
    this.root.className = 'ms20-scope-bar';

    this.screen = document.createElement('div');
    this.screen.className = 'ms20-scope-screen';

    this.canvas = document.createElement('canvas');
    this.canvas.setAttribute('aria-label', 'Live oscilloscope waveform');
    this.ctx = this.canvas.getContext('2d');
    this.screen.appendChild(this.canvas);

    const meterGroup = document.createElement('div');
    meterGroup.className = 'ms20-meter-group';
    const meter = document.createElement('div');
    meter.className = 'ms20-meter';
    this.meterLabel = document.createElement('span');
    this.meterLabel.textContent = 'OUT · -∞ dB';
    const meterBar = document.createElement('div');
    meterBar.className = 'ms20-meter__bar';
    this.meterFill = document.createElement('div');
    this.meterFill.className = 'ms20-meter__fill';
    meterBar.appendChild(this.meterFill);
    meter.append(this.meterLabel, meterBar);
    meterGroup.appendChild(meter);

    this.root.append(this.screen, meterGroup);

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

  updatePeak(peak: number): void {
    this.meterFill.style.setProperty('--ms20-meter-val', Math.min(1, peak).toFixed(3));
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

    const styles = getComputedStyle(this.themeRoot);
    const bg = styles.getPropertyValue('--ms20-scope-bg').trim() || '#090a0c';
    const grid = styles.getPropertyValue('--ms20-scope-grid').trim() || 'rgba(245,166,35,0.2)';
    const trace = styles.getPropertyValue('--ms20-scope-trace').trim() || '#f5a623';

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
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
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
    ctx.strokeStyle = trace;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    for (let i = 0; i < viewLen; i++) {
      const x = (i / Math.max(1, viewLen - 1)) * w;
      const sample = this.bufL[triggerIdx + i] ?? 0;
      const y = h / 2 - sample * (h * 0.44);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    this.meterLabel.textContent = `OUT · ${rmsDb(this.bufL)}`;
  }

  destroy(): void {
    this.disposed = true;
    this.setActive(false);
    this.resizeObserver.disconnect();
    this.root.remove();
  }
}
