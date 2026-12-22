export const MIDI_CC_KNOB_FIRST = 22;
export const MIDI_CC_KNOB_LAST = 28;
export const MIDI_CC_KNOB_COUNT = MIDI_CC_KNOB_LAST - MIDI_CC_KNOB_FIRST + 1;

export const MIDI_CC_PAGE_RIGHT = 104;
export const MIDI_CC_PAGE_LEFT = 105;
export const MIDI_CC_PAGE_UP = 106;
export const MIDI_CC_PAGE_DOWN = 107;

export type MidiPageDirection = 'left' | 'right' | 'up' | 'down';

export interface MidiPageDef<P extends string = string> {
  readonly id: string;
  readonly label: string;
  readonly row: number;
  readonly col: number;
  readonly anchor: number;
  readonly params: readonly P[];
}

export interface MidiMappedCc<P extends string = string> {
  readonly cc: number;
  readonly param: P;
}

export interface MidiPageSnapshot<P extends string = string> {
  readonly page: MidiPageDef<P>;
  readonly mapped: readonly MidiMappedCc<P>[];
  readonly badgeText: string;
}

export interface MidiSectionPagerOptions<P extends string> {
  readonly pages: readonly MidiPageDef<P>[];
  readonly initialPageId?: string;
  readonly onParamCc?: (param: P, norm: number, cc: number) => void;
  readonly onPageChange?: (snapshot: MidiPageSnapshot<P>) => void;
  readonly onActivity?: (snapshot: MidiPageSnapshot<P>) => void;
}

export function formatMidiPageCcRange(paramCount: number): string {
  if (paramCount <= 0) return 'No ranges';
  const count = Math.min(paramCount, MIDI_CC_KNOB_COUNT);
  if (count === 1) return `CC${MIDI_CC_KNOB_FIRST}`;
  return `CC${MIDI_CC_KNOB_FIRST}–${MIDI_CC_KNOB_FIRST + count - 1}`;
}

export function mapMidiNormToSpec(
  norm: number,
  spec: { readonly min: number; readonly max: number; readonly step: number },
): number {
  const n = Math.max(0, Math.min(1, Number.isFinite(norm) ? norm : 0));
  const raw = spec.min + n * (spec.max - spec.min);
  const snapped =
    spec.step > 0
      ? Math.round((raw - spec.min) / spec.step) * spec.step + spec.min
      : raw;
  const clamped = Math.max(spec.min, Math.min(spec.max, snapped));
  return Number(clamped.toFixed(6));
}

export class MidiSectionPager<P extends string> {
  private readonly rows: MidiPageDef<P>[][];
  private readonly pageById = new Map<string, MidiPageDef<P>>();
  private activeRow = 0;
  private activeCol = 0;

  private readonly onParamCc?: (param: P, norm: number, cc: number) => void;
  private readonly onPageChange?: (snapshot: MidiPageSnapshot<P>) => void;
  private readonly onActivity?: (snapshot: MidiPageSnapshot<P>) => void;

  constructor(options: MidiSectionPagerOptions<P>) {
    if (options.pages.length === 0) {
      throw new Error('MidiSectionPager requires at least one page');
    }

    this.onParamCc = options.onParamCc;
    this.onPageChange = options.onPageChange;
    this.onActivity = options.onActivity;

    const rowMap = new Map<number, MidiPageDef<P>[]>();
    for (const page of options.pages) {
      if (page.params.length > MIDI_CC_KNOB_COUNT) {
        throw new Error(
          `MIDI page "${page.id}" defines ${page.params.length} controls (max ${MIDI_CC_KNOB_COUNT})`,
        );
      }
      this.pageById.set(page.id, page);
      let bucket = rowMap.get(page.row);
      if (!bucket) {
        bucket = [];
        rowMap.set(page.row, bucket);
      }
      bucket.push(page);
    }

    const sortedRowKeys = [...rowMap.keys()].sort((a, b) => a - b);
    this.rows = sortedRowKeys.map((rowKey) => {
      const bucket = rowMap.get(rowKey) ?? [];
      bucket.sort((a, b) => a.col - b.col);
      return bucket;
    });

    if (options.initialPageId) {
      this.locatePage(options.initialPageId);
    }
  }

  getActivePage(): MidiPageDef<P> {
    const row = this.rows[this.activeRow];
    const page = row?.[this.activeCol] ?? row?.[0] ?? this.rows[0]?.[0];
    if (!page) {
      throw new Error('MidiSectionPager has no valid active page');
    }
    return page;
  }

  getRowCount(): number {
    return this.rows.length;
  }

  getMappedCcs(): MidiMappedCc<P>[] {
    const page = this.getActivePage();
    return page.params.map((param, idx) => ({
      cc: MIDI_CC_KNOB_FIRST + idx,
      param,
    }));
  }

  getSnapshot(): MidiPageSnapshot<P> {
    const page = this.getActivePage();
    return {
      page,
      mapped: this.getMappedCcs(),
      badgeText: `${page.label} · ${formatMidiPageCcRange(page.params.length)}`,
    };
  }

  selectPage(pageId: string): boolean {
    const prevId = this.getActivePage().id;
    const found = this.locatePage(pageId);
    if (!found) return false;
    const snap = this.getSnapshot();
    if (snap.page.id !== prevId) {
      this.onPageChange?.(snap);
    }
    this.onActivity?.(snap);
    return snap.page.id !== prevId;
  }

  move(direction: MidiPageDirection): boolean {
    const currentRow = this.rows[this.activeRow];
    if (!currentRow) return false;
    const currentPage = this.getActivePage();

    let nextRow = this.activeRow;
    let nextCol = this.activeCol;

    switch (direction) {
      case 'right':
        nextCol = Math.min(currentRow.length - 1, this.activeCol + 1);
        break;
      case 'left':
        nextCol = Math.max(0, this.activeCol - 1);
        break;
      case 'up':
      case 'down': {
        nextRow =
          direction === 'up'
            ? Math.max(0, this.activeRow - 1)
            : Math.min(this.rows.length - 1, this.activeRow + 1);
        if (nextRow !== this.activeRow) {
          const targetRow = this.rows[nextRow] ?? [];
          let bestIdx = 0;
          let bestDist = Infinity;
          for (let i = 0; i < targetRow.length; i++) {
            const candidate = targetRow[i];
            if (!candidate) continue;
            const dist = Math.abs(candidate.anchor - currentPage.anchor);
            if (dist < bestDist) {
              bestDist = dist;
              bestIdx = i;
            }
          }
          nextCol = bestIdx;
        }
        break;
      }
    }

    const changed = nextRow !== this.activeRow || nextCol !== this.activeCol;
    this.activeRow = nextRow;
    this.activeCol = nextCol;
    const snap = this.getSnapshot();
    if (changed) {
      this.onPageChange?.(snap);
    }
    this.onActivity?.(snap);
    return changed;
  }

  handleControlChange(cc: number, rawValue: number): boolean {
    if (cc >= MIDI_CC_KNOB_FIRST && cc <= MIDI_CC_KNOB_LAST) {
      const idx = cc - MIDI_CC_KNOB_FIRST;
      const page = this.getActivePage();
      const param = page.params[idx];
      if (!param) return false;
      const clamped = Math.max(0, Math.min(127, Number.isFinite(rawValue) ? rawValue : 0));
      const norm = clamped / 127;
      this.onParamCc?.(param, norm, cc);
      this.onActivity?.(this.getSnapshot());
      return true;
    }

    if (
      cc === MIDI_CC_PAGE_RIGHT ||
      cc === MIDI_CC_PAGE_LEFT ||
      cc === MIDI_CC_PAGE_UP ||
      cc === MIDI_CC_PAGE_DOWN
    ) {
      // Only trigger navigation on button press (ignore release 0..63)
      if (rawValue < 64) return false;
      if (cc === MIDI_CC_PAGE_RIGHT) this.move('right');
      else if (cc === MIDI_CC_PAGE_LEFT) this.move('left');
      else if (cc === MIDI_CC_PAGE_UP) this.move('up');
      else this.move('down');
      return true;
    }

    return false;
  }

  private locatePage(pageId: string): boolean {
    if (!this.pageById.has(pageId)) return false;
    for (let r = 0; r < this.rows.length; r++) {
      const row = this.rows[r];
      if (!row) continue;
      for (let c = 0; c < row.length; c++) {
        if (row[c]?.id === pageId) {
          this.activeRow = r;
          this.activeCol = c;
          return true;
        }
      }
    }
    return false;
  }
}
