import {
  describeMidiCc,
  formatHexBytes,
  formatMidiNoteName,
  type MidiLogEvent,
  type MidiMessageKind,
} from './midi.ts';

export const DEFAULT_MAX_LOG_EVENTS = 250;
const MAX_DISTINCT_SAMPLES = 16;

export type MidiFilterKind =
  | 'all'
  | 'cc'
  | 'note'
  | 'pitch-bend'
  | 'aftertouch'
  | 'program-change'
  | 'system'
  | 'realtime';

export interface MidiMonitorFilter {
  port?: string;
  channel?: string;
  kind?: MidiFilterKind;
}

export interface DiscoveredMidiControl {
  readonly key: string;
  readonly portName: string;
  readonly channel: number | null;
  readonly groupKind: 'note' | Exclude<MidiMessageKind, 'note-on' | 'note-off'>;
  readonly codeNumber: number | null;
  readonly code: string;
  readonly hint: string;
  readonly rawHex: string;
  readonly count: number;
  readonly lastValue: number | null;
  readonly minValue: number | null;
  readonly maxValue: number | null;
  readonly distinctValues: readonly number[];
  readonly distinctOverflow: boolean;
  readonly lastTimestamp: number;
  readonly customLabel: string;
}

interface MutableDiscoveredControl {
  key: string;
  portName: string;
  channel: number | null;
  groupKind: 'note' | Exclude<MidiMessageKind, 'note-on' | 'note-off'>;
  codeNumber: number | null;
  code: string;
  hint: string;
  rawHex: string;
  count: number;
  lastValue: number | null;
  minValue: number | null;
  maxValue: number | null;
  distinctSet: Set<number>;
  distinctOverflow: boolean;
  lastTimestamp: number;
  customLabel: string;
}

export interface MidiMonitorSnapshot {
  readonly events: readonly MidiLogEvent[];
  readonly discovered: readonly DiscoveredMidiControl[];
  readonly seenPorts: readonly string[];
  readonly lastEvent: MidiLogEvent | null;
  readonly totalEvents: number;
  readonly hiddenRealtimeCount: number;
  readonly paused: boolean;
  readonly includeRealtime: boolean;
}

function getGroupKind(kind: MidiMessageKind): MutableDiscoveredControl['groupKind'] {
  if (kind === 'note-on' || kind === 'note-off') return 'note';
  return kind;
}

function describeControlCode(event: MidiLogEvent): {
  codeNumber: number | null;
  code: string;
  hint: string;
  keySuffix: string;
} {
  switch (event.kind) {
    case 'cc': {
      const cc = event.data1 ?? 0;
      return {
        codeNumber: cc,
        code: `CC ${cc}`,
        hint: describeMidiCc(cc) ?? '',
        keySuffix: String(cc),
      };
    }
    case 'note-on':
    case 'note-off': {
      const note = event.data1 ?? 0;
      return {
        codeNumber: note,
        code: `Note ${note} (${formatMidiNoteName(note)})`,
        hint: '',
        keySuffix: String(note),
      };
    }
    case 'poly-pressure': {
      const note = event.data1 ?? 0;
      return {
        codeNumber: note,
        code: `PolyAT ${note} (${formatMidiNoteName(note)})`,
        hint: 'Poly Aftertouch',
        keySuffix: String(note),
      };
    }
    case 'program-change': {
      const pc = event.data1 ?? 0;
      return {
        codeNumber: pc,
        code: `PC ${pc}`,
        hint: `Program ${pc + 1}`,
        keySuffix: String(pc),
      };
    }
    case 'channel-pressure':
      return {
        codeNumber: null,
        code: 'ChAT',
        hint: 'Channel Aftertouch',
        keySuffix: '*',
      };
    case 'pitch-bend':
      return {
        codeNumber: null,
        code: 'PB',
        hint: 'Pitch Bend (14-bit)',
        keySuffix: '*',
      };
    case 'sysex':
      return {
        codeNumber: null,
        code: 'SysEx',
        hint: 'System Exclusive',
        keySuffix: '*',
      };
    case 'system-common':
      return {
        codeNumber: event.statusByte,
        code: `0x${event.statusByte.toString(16).toUpperCase()}`,
        hint: event.label,
        keySuffix: String(event.statusByte),
      };
    case 'realtime':
      return {
        codeNumber: event.statusByte,
        code: `0x${event.statusByte.toString(16).toUpperCase()}`,
        hint: event.label,
        keySuffix: String(event.statusByte),
      };
  }
}

export function buildDiscoveryKey(event: MidiLogEvent): string {
  const groupKind = getGroupKind(event.kind);
  const { keySuffix } = describeControlCode(event);
  return `${event.portName}|${event.channel ?? 'sys'}|${groupKind}|${keySuffix}`;
}

export function matchesKindFilter(kind: MidiMessageKind, filter: MidiFilterKind): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'cc':
      return kind === 'cc';
    case 'note':
      return kind === 'note-on' || kind === 'note-off';
    case 'pitch-bend':
      return kind === 'pitch-bend';
    case 'aftertouch':
      return kind === 'poly-pressure' || kind === 'channel-pressure';
    case 'program-change':
      return kind === 'program-change';
    case 'system':
      return kind === 'sysex' || kind === 'system-common';
    case 'realtime':
      return kind === 'realtime';
  }
}

function matchesGroupKindFilter(
  groupKind: MutableDiscoveredControl['groupKind'],
  filter: MidiFilterKind,
): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'cc':
      return groupKind === 'cc';
    case 'note':
      return groupKind === 'note';
    case 'pitch-bend':
      return groupKind === 'pitch-bend';
    case 'aftertouch':
      return groupKind === 'poly-pressure' || groupKind === 'channel-pressure';
    case 'program-change':
      return groupKind === 'program-change';
    case 'system':
      return groupKind === 'sysex' || groupKind === 'system-common';
    case 'realtime':
      return groupKind === 'realtime';
  }
}

export function formatValueRange(control: DiscoveredMidiControl): string {
  if (control.minValue === null || control.maxValue === null) return '—';
  if (!control.distinctOverflow && control.distinctValues.length <= 3) {
    const sorted = [...control.distinctValues].sort((a, b) => a - b);
    return sorted.join(' / ');
  }
  return `${control.minValue}–${control.maxValue}`;
}

export function formatRelativeTime(timestampMs: number, baseTimestampMs: number): string {
  const delta = Math.max(0, timestampMs - baseTimestampMs);
  const mins = Math.floor(delta / 60000);
  const secs = Math.floor((delta % 60000) / 1000);
  const ms = Math.floor(delta % 1000);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

export function formatGroupKindLabel(groupKind: DiscoveredMidiControl['groupKind']): string {
  switch (groupKind) {
    case 'cc':
      return 'CC';
    case 'note':
      return 'Note';
    case 'pitch-bend':
      return 'Pitch Bend';
    case 'poly-pressure':
      return 'Poly AT';
    case 'channel-pressure':
      return 'Ch AT';
    case 'program-change':
      return 'Program';
    case 'sysex':
      return 'SysEx';
    case 'system-common':
      return 'System';
    case 'realtime':
      return 'Real-Time';
  }
}

export class MidiMonitorStore {
  private readonly maxEvents: number;
  private events: MidiLogEvent[] = [];
  private discovered = new Map<string, MutableDiscoveredControl>();
  private seenPorts = new Set<string>();
  private lastEvent: MidiLogEvent | null = null;
  private totalEvents = 0;
  private hiddenRealtimeCount = 0;
  private paused = false;
  private includeRealtime = false;
  private baseTimestamp: number | null = null;

  constructor(maxEvents = DEFAULT_MAX_LOG_EVENTS) {
    this.maxEvents = Math.max(10, Math.floor(maxEvents));
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  isPaused(): boolean {
    return this.paused;
  }

  setIncludeRealtime(include: boolean): void {
    this.includeRealtime = include;
  }

  getIncludeRealtime(): boolean {
    return this.includeRealtime;
  }

  getBaseTimestamp(): number {
    return this.baseTimestamp ?? 0;
  }

  record(event: MidiLogEvent): boolean {
    this.seenPorts.add(event.portName);

    if (this.baseTimestamp === null) {
      this.baseTimestamp = event.timestamp;
    }

    if (event.kind === 'realtime' && !this.includeRealtime) {
      this.hiddenRealtimeCount += 1;
      return false;
    }

    this.lastEvent = event;
    if (this.paused) {
      return false;
    }

    this.totalEvents += 1;
    this.events.unshift(event);
    if (this.events.length > this.maxEvents) {
      this.events.length = this.maxEvents;
    }

    const key = buildDiscoveryKey(event);
    const groupKind = getGroupKind(event.kind);
    const rawHex = formatHexBytes(event.rawBytes);
    let entry = this.discovered.get(key);

    if (!entry) {
      const { codeNumber, code, hint } = describeControlCode(event);
      entry = {
        key,
        portName: event.portName,
        channel: event.channel,
        groupKind,
        codeNumber,
        code,
        hint,
        rawHex,
        count: 0,
        lastValue: null,
        minValue: null,
        maxValue: null,
        distinctSet: new Set<number>(),
        distinctOverflow: false,
        lastTimestamp: event.timestamp,
        customLabel: '',
      };
      this.discovered.set(key, entry);
    }

    entry.count += 1;
    entry.rawHex = rawHex;
    entry.lastTimestamp = event.timestamp;

    if (event.value !== null) {
      // Avoid polluting Note velocity range with Note Off vel=0
      const shouldTrackValue = event.kind !== 'note-off';
      if (shouldTrackValue) {
        entry.lastValue = event.value;
        entry.minValue = entry.minValue === null ? event.value : Math.min(entry.minValue, event.value);
        entry.maxValue = entry.maxValue === null ? event.value : Math.max(entry.maxValue, event.value);
        if (!entry.distinctOverflow) {
          if (entry.distinctSet.size < MAX_DISTINCT_SAMPLES) {
            entry.distinctSet.add(event.value);
          } else if (!entry.distinctSet.has(event.value)) {
            entry.distinctOverflow = true;
          }
        }
      }
    }

    return true;
  }

  setCustomLabel(key: string, label: string): void {
    const entry = this.discovered.get(key);
    if (!entry) return;
    entry.customLabel = label.trim().slice(0, 64);
  }

  clear(): void {
    this.events = [];
    this.discovered.clear();
    this.lastEvent = null;
    this.totalEvents = 0;
    this.hiddenRealtimeCount = 0;
    this.baseTimestamp = null;
  }

  getEvents(filter?: MidiMonitorFilter): MidiLogEvent[] {
    const port = filter?.port && filter.port !== 'all' ? filter.port : null;
    const channel = filter?.channel && filter.channel !== 'all' ? filter.channel : null;
    const kind = filter?.kind ?? 'all';

    return this.events.filter((ev) => {
      if (port && ev.portName !== port) return false;
      if (channel === 'sys' && ev.channel !== null) return false;
      if (channel && channel !== 'sys' && String(ev.channel) !== channel) return false;
      if (!matchesKindFilter(ev.kind, kind)) return false;
      return true;
    });
  }

  getDiscovered(filter?: MidiMonitorFilter): DiscoveredMidiControl[] {
    const port = filter?.port && filter.port !== 'all' ? filter.port : null;
    const channel = filter?.channel && filter.channel !== 'all' ? filter.channel : null;
    const kind = filter?.kind ?? 'all';

    const list: DiscoveredMidiControl[] = [];
    for (const entry of this.discovered.values()) {
      if (port && entry.portName !== port) continue;
      if (channel === 'sys' && entry.channel !== null) continue;
      if (channel && channel !== 'sys' && String(entry.channel) !== channel) continue;
      if (!matchesGroupKindFilter(entry.groupKind, kind)) continue;
      list.push({
        key: entry.key,
        portName: entry.portName,
        channel: entry.channel,
        groupKind: entry.groupKind,
        codeNumber: entry.codeNumber,
        code: entry.code,
        hint: entry.hint,
        rawHex: entry.rawHex,
        count: entry.count,
        lastValue: entry.lastValue,
        minValue: entry.minValue,
        maxValue: entry.maxValue,
        distinctValues: [...entry.distinctSet],
        distinctOverflow: entry.distinctOverflow,
        lastTimestamp: entry.lastTimestamp,
        customLabel: entry.customLabel,
      });
    }

    list.sort((a, b) => {
      if (a.portName !== b.portName) return a.portName.localeCompare(b.portName);
      const chA = a.channel ?? 99;
      const chB = b.channel ?? 99;
      if (chA !== chB) return chA - chB;
      if (a.groupKind !== b.groupKind) return a.groupKind.localeCompare(b.groupKind);
      return (a.codeNumber ?? -1) - (b.codeNumber ?? -1);
    });

    return list;
  }

  getSnapshot(): MidiMonitorSnapshot {
    return {
      events: this.events,
      discovered: this.getDiscovered(),
      seenPorts: [...this.seenPorts].sort((a, b) => a.localeCompare(b)),
      lastEvent: this.lastEvent,
      totalEvents: this.totalEvents,
      hiddenRealtimeCount: this.hiddenRealtimeCount,
      paused: this.paused,
      includeRealtime: this.includeRealtime,
    };
  }

  formatSummaryJson(connectedPorts: readonly string[], filter?: MidiMonitorFilter): string {
    const discovered = this.getDiscovered(filter).map((d) => ({
      port: d.portName,
      channel: d.channel,
      type: formatGroupKindLabel(d.groupKind),
      code: d.code,
      ...(d.customLabel ? { label: d.customLabel } : {}),
      ...(d.hint ? { standardName: d.hint } : {}),
      range: formatValueRange(d),
      lastValue: d.lastValue,
      count: d.count,
      lastRawHex: d.rawHex,
    }));

    return JSON.stringify(
      {
        connectedPorts: [...connectedPorts],
        discoveredCount: discovered.length,
        hiddenRealtimeCount: this.hiddenRealtimeCount,
        discovered,
      },
      null,
      2,
    );
  }

  formatSummaryText(connectedPorts: readonly string[], filter?: MidiMonitorFilter): string {
    const lines: string[] = [];
    lines.push('MIDI Monitor Summary');
    lines.push(`Ports: ${connectedPorts.length > 0 ? connectedPorts.join(', ') : '(none connected)'}`);
    lines.push(`Hidden clock/real-time messages: ${this.hiddenRealtimeCount}`);
    lines.push('');

    const discovered = this.getDiscovered(filter);
    lines.push(`Discovered Controls (${discovered.length}):`);
    if (discovered.length === 0) {
      lines.push('  (none yet — rotate knobs, press pads/keys, or move touch strips)');
    } else {
      for (const d of discovered) {
        const ch = d.channel === null ? 'SYS' : `CH${d.channel}`;
        const labelParts = [d.customLabel, d.hint].filter(Boolean);
        const labelTxt = labelParts.length > 0 ? ` "${labelParts.join(' / ')}"` : '';
        lines.push(
          `  [${d.portName}] ${ch} ${formatGroupKindLabel(d.groupKind)} ${d.code}${labelTxt} | last=${d.lastValue ?? '—'} | range=${formatValueRange(d)} | count=${d.count} | hex=${d.rawHex}`,
        );
      }
    }

    const recent = this.getEvents(filter).slice(0, 40);
    lines.push('');
    lines.push(`Recent Events (${recent.length}):`);
    const base = this.getBaseTimestamp();
    for (const ev of recent) {
      const ch = ev.channel === null ? 'SYS' : `CH${ev.channel}`;
      lines.push(
        `  ${formatRelativeTime(ev.timestamp, base)} [${ev.portName}] ${ch} ${ev.label} | ${ev.detail} | ${formatHexBytes(ev.rawBytes)}`,
      );
    }

    return lines.join('\n');
  }
}
