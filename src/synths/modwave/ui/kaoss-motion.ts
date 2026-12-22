import {
  MOTION_STEP_COUNT,
  type ModwaveTelemetryFrame,
  type MotionLaneId,
  type MotionLanes,
} from '../shared/messages.ts';
import {
  KAOSS_X_DEST_NAMES,
  KAOSS_Y_DEST_NAMES,
  type ParamSpec,
  type ParamState,
} from '../shared/params.ts';
import { el } from './controls.ts';

export interface KaossMotionOptions {
  readonly getParams: () => ParamState;
  readonly initialLanes: MotionLanes;
  readonly motionSpecs: readonly ParamSpec[];
  readonly createControl: (spec: ParamSpec) => HTMLElement;
  readonly onEnsureAudio: () => void;
  readonly onKaossChange: (x: number, y: number, vx: number, vy: number, triggerImpulse: boolean) => void;
  readonly onMotionLaneChange: (lane: MotionLaneId, steps: readonly number[]) => void;
}

export interface KaossMotionHandle {
  readonly kaossBezel: HTMLElement;
  readonly motionBezel: HTMLElement;
  refreshKaossLabels(): void;
  syncMotionBars(): void;
  setMotionLanes(next: MotionLanes): void;
  getMotionLanes(): MotionLanes;
  getKaossPos(): { x: number; y: number };
  resetKaoss(x: number, y: number, clearTrail?: boolean): void;
  updateTelemetry(frame: ModwaveTelemetryFrame): void;
  drawKaoss(): void;
  dispose(): void;
}

function cloneLanes(src: MotionLanes): MotionLanes {
  return {
    pitch: [...src.pitch],
    shape: [...src.shape],
    mod: [...src.mod],
  };
}

export function createKaossMotionPanels(options: KaossMotionOptions): KaossMotionHandle {
  let lanes: MotionLanes = cloneLanes(options.initialLanes);
  let activeLane: MotionLaneId = 'shape';

  // Kaoss display state synced from telemetry + optimistic pointer drag
  let kX = 0.52;
  let kY = 0.48;
  let kFlash = 0;
  let kDragging = false;
  const kTrail: Array<{ x: number; y: number }> = [];
  let kDragHist: Array<{ x: number; y: number; t: number }> = [];
  let liveMotionStep = 0;

  // --- Panel B: Interactive Kaoss Physics 2D Pad ---
  const kaossBezel = el('div', 'mw-oled-bezel mw-oled-bezel--kaoss');
  const kaossHead = el('div', 'mw-oled-head');
  kaossHead.append(el('span', 'mw-oled-title', 'KAOSS PHYSICS'));
  const kaossBtns = el('div', 'mw-oled-tabs');
  const launchBtn = el('button', 'mw-oled-tab', 'LAUNCH');
  launchBtn.type = 'button';
  launchBtn.addEventListener('click', () => {
    const angle = Math.random() * Math.PI * 2;
    const speed = 1.6 + Math.random() * 1.4;
    options.onKaossChange(kX, kY, Math.cos(angle) * speed, Math.sin(angle) * speed, true);
    options.onEnsureAudio();
  });
  const centerBtn = el('button', 'mw-oled-tab', 'CENTER');
  centerBtn.type = 'button';
  centerBtn.addEventListener('click', () => {
    kX = 0.5;
    kY = 0.5;
    kTrail.length = 0;
    options.onKaossChange(0.5, 0.5, 0, 0, false);
  });
  kaossBtns.append(launchBtn, centerBtn);
  kaossHead.appendChild(kaossBtns);

  const kaossCanvas = document.createElement('canvas');
  kaossCanvas.className = 'mw-kaoss-canvas';
  kaossCanvas.width = 240;
  kaossCanvas.height = 240;
  kaossCanvas.setAttribute('aria-label', 'Kaoss Physics 2D modulation pad — drag and flick to throw ball');
  kaossCanvas.tabIndex = 0;

  const kaossFoot = el('div', 'mw-oled-foot');
  const kaossXLabel = el('span', 'mw-oled-meta');
  const kaossYLabel = el('span', 'mw-oled-meta');
  kaossFoot.append(kaossXLabel, kaossYLabel);

  const refreshKaossLabels = (): void => {
    const params = options.getParams();
    const xd = KAOSS_X_DEST_NAMES[Math.round(params.kaossXDest)] ?? 'Cutoff';
    const yd = KAOSS_Y_DEST_NAMES[Math.round(params.kaossYDest)] ?? 'Res';
    kaossXLabel.textContent = `X: ${xd.toUpperCase()}`;
    kaossYLabel.textContent = `Y: ${yd.toUpperCase()}`;
  };
  refreshKaossLabels();

  const updateKaossPointer = (ev: PointerEvent): { x: number; y: number } => {
    const rect = kaossCanvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (ev.clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0, Math.min(1, 1 - (ev.clientY - rect.top) / Math.max(1, rect.height)));
    return { x, y };
  };

  kaossCanvas.addEventListener('pointerdown', (ev: PointerEvent) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    options.onEnsureAudio();
    kDragging = true;
    const p = updateKaossPointer(ev);
    kX = p.x;
    kY = p.y;
    kDragHist = [{ x: p.x, y: p.y, t: ev.timeStamp }];
    options.onKaossChange(kX, kY, 0, 0, false);
    kaossCanvas.setPointerCapture(ev.pointerId);
  });

  kaossCanvas.addEventListener('pointermove', (ev: PointerEvent) => {
    if (!kDragging) return;
    const p = updateKaossPointer(ev);
    kX = p.x;
    kY = p.y;
    kDragHist.push({ x: p.x, y: p.y, t: ev.timeStamp });
    if (kDragHist.length > 6) kDragHist.shift();
    options.onKaossChange(kX, kY, 0, 0, false);
  });

  const endKaossDrag = (ev: PointerEvent): void => {
    if (!kDragging) return;
    kDragging = false;
    if (kaossCanvas.hasPointerCapture(ev.pointerId)) kaossCanvas.releasePointerCapture(ev.pointerId);
    if (kDragHist.length >= 2) {
      const a = kDragHist[0]!;
      const b = kDragHist[kDragHist.length - 1]!;
      const dt = Math.max(0.016, (b.t - a.t) / 1000);
      const vx = Math.max(-4, Math.min(4, ((b.x - a.x) / dt) * 0.65));
      const vy = Math.max(-4, Math.min(4, ((b.y - a.y) / dt) * 0.65));
      options.onKaossChange(kX, kY, vx, vy, Math.hypot(vx, vy) > 0.35);
    }
    kDragHist = [];
  };
  kaossCanvas.addEventListener('pointerup', endKaossDrag);
  kaossCanvas.addEventListener('pointercancel', endKaossDrag);

  kaossBezel.append(kaossHead, kaossCanvas, kaossFoot);

  // --- Panel C: Motion Sequencing 2.0 ---
  const motionBezel = el('div', 'mw-oled-bezel mw-oled-bezel--motion');
  const motionHead = el('div', 'mw-oled-head');
  motionHead.append(el('span', 'mw-oled-title', 'MOTION SEQ 2.0'));

  const laneTabs = el('div', 'mw-oled-tabs');
  const laneBtns: Record<MotionLaneId, HTMLButtonElement> = {
    pitch: el('button', 'mw-oled-tab', 'PITCH'),
    shape: el('button', 'mw-oled-tab', 'SHAPE'),
    mod: el('button', 'mw-oled-tab', 'MOD'),
  };

  const randBtn = el('button', 'mw-oled-tab', 'RAND');
  randBtn.type = 'button';
  const clrBtn = el('button', 'mw-oled-tab', 'CLR');
  clrBtn.type = 'button';

  const stepGrid = el('div', 'mw-motion-grid');
  stepGrid.setAttribute('role', 'group');
  stepGrid.setAttribute('aria-label', '16-step motion sequencer lane editor');
  const stepCols: HTMLElement[] = [];
  const stepFills: HTMLElement[] = [];
  const stepVals: HTMLElement[] = [];
  let paintingLane = false;

  const syncMotionBars = (): void => {
    const arr = lanes[activeLane];
    const maxAbs = activeLane === 'pitch' ? 12 : 1;
    const activeSteps = Math.max(1, Math.min(16, Math.round(options.getParams().motionSteps)));
    for (let i = 0; i < MOTION_STEP_COUNT; i++) {
      const v = arr[i] ?? 0;
      const frac = Math.max(-1, Math.min(1, v / maxAbs));
      const fill = stepFills[i]!;
      const col = stepCols[i]!;
      col.dataset.disabled = String(i >= activeSteps);
      col.dataset.active = String(i === liveMotionStep);
      const pct = Math.abs(frac) * 50;
      fill.style.blockSize = `${Math.max(2, pct).toFixed(1)}%`;
      fill.style.insetBlockStart = frac >= 0 ? `${(50 - pct).toFixed(1)}%` : '50%';
      fill.dataset.neg = String(frac < 0);
      stepVals[i]!.textContent = activeLane === 'pitch' ? (v > 0 ? `+${v}` : String(v)) : `${Math.round(v * 100)}`;
    }
  };

  const setLaneTab = (lane: MotionLaneId): void => {
    activeLane = lane;
    (['pitch', 'shape', 'mod'] as MotionLaneId[]).forEach((k) => {
      laneBtns[k].type = 'button';
      laneBtns[k].setAttribute('aria-pressed', String(k === lane));
    });
    syncMotionBars();
  };
  laneBtns.pitch.addEventListener('click', () => setLaneTab('pitch'));
  laneBtns.shape.addEventListener('click', () => setLaneTab('shape'));
  laneBtns.mod.addEventListener('click', () => setLaneTab('mod'));

  randBtn.addEventListener('click', () => {
    const scale = [-12, -5, 0, 0, 3, 5, 7, 10, 12];
    const next = Array.from({ length: MOTION_STEP_COUNT }, () =>
      activeLane === 'pitch'
        ? scale[Math.floor(Math.random() * scale.length)]!
        : Number(((Math.random() * 2 - 1) * 0.92).toFixed(2)),
    );
    lanes[activeLane] = next;
    options.onMotionLaneChange(activeLane, next);
    syncMotionBars();
  });

  clrBtn.addEventListener('click', () => {
    const next = new Array<number>(MOTION_STEP_COUNT).fill(0);
    lanes[activeLane] = next;
    options.onMotionLaneChange(activeLane, next);
    syncMotionBars();
  });

  laneTabs.append(laneBtns.pitch, laneBtns.shape, laneBtns.mod, randBtn, clrBtn);
  motionHead.appendChild(laneTabs);

  const paintStep = (idx: number, clientY: number, rect: DOMRect): void => {
    const norm = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / Math.max(1, rect.height)));
    const raw = norm * 2 - 1;
    const val = activeLane === 'pitch' ? Math.round(raw * 12) : Number(raw.toFixed(2));
    lanes[activeLane][idx] = val;
    options.onMotionLaneChange(activeLane, lanes[activeLane]);
    syncMotionBars();
  };

  for (let i = 0; i < MOTION_STEP_COUNT; i++) {
    const col = el('div', 'mw-step');
    col.dataset.step = String(i);
    const track = el('div', 'mw-step__track');
    const fill = el('div', 'mw-step__fill');
    track.appendChild(fill);
    const num = el('span', 'mw-step__num', String(i + 1));
    const valEl = el('span', 'mw-step__val', '0');
    col.append(track, num, valEl);

    track.addEventListener('pointerdown', (ev: PointerEvent) => {
      if (ev.button !== 0) return;
      ev.preventDefault();
      paintingLane = true;
      paintStep(i, ev.clientY, track.getBoundingClientRect());
    });
    track.addEventListener('pointerenter', (ev: PointerEvent) => {
      if (!paintingLane) return;
      paintStep(i, ev.clientY, track.getBoundingClientRect());
    });

    stepCols.push(col);
    stepFills.push(fill);
    stepVals.push(valEl);
    stepGrid.appendChild(col);
  }

  const endPaint = (): void => {
    paintingLane = false;
  };
  window.addEventListener('pointerup', endPaint);
  window.addEventListener('pointercancel', endPaint);

  setLaneTab('shape');

  const motionKnobsRow = el('div', 'mw-motion-knobs');
  for (const s of options.motionSpecs) {
    motionKnobsRow.appendChild(options.createControl(s));
  }
  motionBezel.append(motionHead, stepGrid, motionKnobsRow);

  const kaossCtx = kaossCanvas.getContext('2d');

  const drawKaoss = (): void => {
    if (!kaossCtx) return;
    const w = kaossCanvas.width;
    const h = kaossCanvas.height;

    kTrail.push({ x: kX, y: kY });
    if (kTrail.length > 26) kTrail.shift();

    kaossCtx.fillStyle = '#050709';
    kaossCtx.fillRect(0, 0, w, h);

    // Grid & crosshairs
    kaossCtx.strokeStyle = 'rgba(239, 68, 68, 0.14)';
    kaossCtx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const pos = (w / 4) * i;
      kaossCtx.beginPath();
      kaossCtx.moveTo(pos, 0);
      kaossCtx.lineTo(pos, h);
      kaossCtx.stroke();
      kaossCtx.beginPath();
      kaossCtx.moveTo(0, pos);
      kaossCtx.lineTo(w, pos);
      kaossCtx.stroke();
    }

    // Bounce wall flash glow
    if (kFlash > 0.02) {
      kaossCtx.strokeStyle = `rgba(255, 95, 82, ${Math.min(1, kFlash * 0.9).toFixed(2)})`;
      kaossCtx.lineWidth = 6 * kFlash;
      kaossCtx.strokeRect(2, 2, w - 4, h - 4);
    }

    // Velocity ribbon trail
    for (let i = 1; i < kTrail.length; i++) {
      const a = kTrail[i - 1]!;
      const b = kTrail[i]!;
      const t = i / kTrail.length;
      kaossCtx.strokeStyle = `rgba(255, ${Math.round(70 + t * 140)}, ${Math.round(60 + t * 100)}, ${(t * 0.78).toFixed(2)})`;
      kaossCtx.lineWidth = 1 + t * 3.5;
      kaossCtx.beginPath();
      kaossCtx.moveTo(a.x * w, (1 - a.y) * h);
      kaossCtx.lineTo(b.x * w, (1 - b.y) * h);
      kaossCtx.stroke();
    }

    // Crosshair lines to ball
    const bx = kX * w;
    const by = (1 - kY) * h;
    kaossCtx.strokeStyle = 'rgba(255, 107, 99, 0.35)';
    kaossCtx.lineWidth = 1;
    kaossCtx.beginPath();
    kaossCtx.moveTo(bx, 0);
    kaossCtx.lineTo(bx, h);
    kaossCtx.stroke();
    kaossCtx.beginPath();
    kaossCtx.moveTo(0, by);
    kaossCtx.lineTo(w, by);
    kaossCtx.stroke();

    // Glowing physics ball
    const rad = kaossCtx.createRadialGradient(bx, by, 2, bx, by, 18);
    rad.addColorStop(0, '#ffffff');
    rad.addColorStop(0.28, '#ff7b74');
    rad.addColorStop(0.6, 'rgba(239, 68, 68, 0.45)');
    rad.addColorStop(1, 'rgba(239, 68, 68, 0)');
    kaossCtx.fillStyle = rad;
    kaossCtx.beginPath();
    kaossCtx.arc(bx, by, 18, 0, Math.PI * 2);
    kaossCtx.fill();

    kaossCtx.fillStyle = '#ffffff';
    kaossCtx.beginPath();
    kaossCtx.arc(bx, by, 4.5, 0, Math.PI * 2);
    kaossCtx.fill();
  };

  return {
    kaossBezel,
    motionBezel,
    refreshKaossLabels,
    syncMotionBars,
    setMotionLanes(next: MotionLanes): void {
      lanes = cloneLanes(next);
      syncMotionBars();
    },
    getMotionLanes(): MotionLanes {
      return cloneLanes(lanes);
    },
    getKaossPos(): { x: number; y: number } {
      return { x: kX, y: kY };
    },
    resetKaoss(x: number, y: number, clearTrail = true): void {
      kX = x;
      kY = y;
      if (clearTrail) kTrail.length = 0;
    },
    updateTelemetry(frame: ModwaveTelemetryFrame): void {
      if (!kDragging) {
        kX = frame.kaossX;
        kY = frame.kaossY;
      }
      kFlash = frame.kaossBounceFlash;
      const prevStep = liveMotionStep;
      liveMotionStep = frame.motionStep;
      if (prevStep !== liveMotionStep) {
        if (stepCols[prevStep]) stepCols[prevStep]!.dataset.active = 'false';
        if (stepCols[liveMotionStep]) stepCols[liveMotionStep]!.dataset.active = 'true';
      }
    },
    drawKaoss,
    dispose(): void {
      window.removeEventListener('pointerup', endPaint);
      window.removeEventListener('pointercancel', endPaint);
    },
  };
}
