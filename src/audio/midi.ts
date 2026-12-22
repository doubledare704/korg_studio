export interface MidiPortInfo {
  readonly id: string;
  readonly name: string;
  readonly manufacturer: string;
}

export interface MidiStatus {
  readonly available: boolean;
  readonly connected: boolean;
  readonly deviceCount: number;
  readonly deviceNames: readonly string[];
  readonly label: string;
  readonly ports?: readonly MidiPortInfo[];
}

export type MidiMessageKind =
  | 'note-on'
  | 'note-off'
  | 'poly-pressure'
  | 'cc'
  | 'program-change'
  | 'channel-pressure'
  | 'pitch-bend'
  | 'sysex'
  | 'system-common'
  | 'realtime';

export interface MidiLogEvent {
  readonly timestamp: number;
  readonly portId: string;
  readonly portName: string;
  readonly kind: MidiMessageKind;
  readonly channel: number | null;
  readonly statusByte: number;
  readonly data1: number | null;
  readonly data2: number | null;
  readonly rawBytes: readonly number[];
  readonly label: string;
  readonly detail: string;
  readonly value: number | null;
}

export const MIDI_CC_TEMPO = 21;

export function midiNormToBpm(norm: number, minBpm = 40, maxBpm = 240): number {
  const n = Math.max(0, Math.min(1, Number.isFinite(norm) ? norm : 0));
  return Math.round(minBpm + n * (maxBpm - minBpm));
}

export interface MidiCallbacks {
  onNoteOn?: (midi: number, velocity: number) => void;
  onNoteOff?: (midi: number) => void;
  onPitchBend?: (bipolar: number) => void;
  onModWheel?: (norm: number) => void;
  onSustain?: (down: boolean) => void;
  onTempo?: (norm: number) => void;
  onControlChange?: (cc: number, value: number, norm: number) => void;
  onMessage?: (event: MidiLogEvent) => void;
  onStatusChange?: (status: MidiStatus) => void;
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

const STANDARD_CC_NAMES: Readonly<Record<number, string>> = {
  0: 'Bank Select MSB',
  1: 'Mod Wheel',
  2: 'Breath Controller',
  4: 'Foot Controller',
  5: 'Portamento Time',
  6: 'Data Entry MSB',
  7: 'Channel Volume',
  8: 'Balance',
  10: 'Pan',
  11: 'Expression',
  12: 'Effect Control 1',
  13: 'Effect Control 2',
  32: 'Bank Select LSB',
  38: 'Data Entry LSB',
  64: 'Sustain Pedal',
  65: 'Portamento On/Off',
  66: 'Sostenuto',
  67: 'Soft Pedal',
  68: 'Legato Footswitch',
  69: 'Hold 2',
  70: 'Sound Variation',
  71: 'Resonance / Timbre',
  72: 'Release Time',
  73: 'Attack Time',
  74: 'Brightness / Cutoff',
  75: 'Decay Time',
  76: 'Vibrato Rate',
  77: 'Vibrato Depth',
  78: 'Vibrato Delay',
  84: 'Portamento Control',
  91: 'Reverb Send',
  92: 'Tremolo Depth',
  93: 'Chorus Send',
  94: 'Detune / Celeste',
  95: 'Phaser Depth',
  96: 'Data Increment',
  97: 'Data Decrement',
  98: 'NRPN LSB',
  99: 'NRPN MSB',
  100: 'RPN LSB',
  101: 'RPN MSB',
  120: 'All Sound Off',
  121: 'Reset All Controllers',
  122: 'Local Control',
  123: 'All Notes Off',
  124: 'Omni Mode Off',
  125: 'Omni Mode On',
  126: 'Mono Mode On',
  127: 'Poly Mode On',
};

const REALTIME_NAMES: Readonly<Record<number, string>> = {
  0xf8: 'Clock',
  0xf9: 'Tick (0xF9)',
  0xfa: 'Start',
  0xfb: 'Continue',
  0xfc: 'Stop',
  0xfd: 'Undefined (0xFD)',
  0xfe: 'Active Sensing',
  0xff: 'System Reset',
};

const SYSTEM_COMMON_NAMES: Readonly<Record<number, string>> = {
  0xf0: 'SysEx',
  0xf1: 'MTC Quarter Frame',
  0xf2: 'Song Position',
  0xf3: 'Song Select',
  0xf4: 'Undefined (0xF4)',
  0xf5: 'Undefined (0xF5)',
  0xf6: 'Tune Request',
  0xf7: 'SysEx End',
};

const MAX_SYSEX_RAW_BYTES = 24;

export function formatMidiNoteName(note: number): string {
  const n = Math.max(0, Math.min(127, Math.round(note)));
  const octave = Math.floor(n / 12) - 1;
  const name = NOTE_NAMES[n % 12] ?? 'C';
  return `${name}${octave}`;
}

export function formatHexBytes(bytes: readonly number[]): string {
  return bytes.map((b) => (b & 0xff).toString(16).toUpperCase().padStart(2, '0')).join(' ');
}

export function describeMidiCc(cc: number): string | null {
  return STANDARD_CC_NAMES[cc & 0x7f] ?? null;
}

export function describeRealtimeByte(byte: number): string {
  return REALTIME_NAMES[byte & 0xff] ?? `Real-Time (0x${(byte & 0xff).toString(16).toUpperCase()})`;
}

export function describeSystemCommonByte(byte: number): string {
  return SYSTEM_COMMON_NAMES[byte & 0xff] ?? `System (0x${(byte & 0xff).toString(16).toUpperCase()})`;
}

export function parseMidiPacket(
  data: Uint8Array | null,
  runningStatusIn: number,
  portId: string,
  portName: string,
  timestamp = 0,
): { events: MidiLogEvent[]; runningStatus: number } {
  const events: MidiLogEvent[] = [];
  if (!data || data.length === 0) {
    return { events, runningStatus: runningStatusIn };
  }

  let runningStatus = runningStatusIn;
  let i = 0;

  while (i < data.length) {
    const byte = data[i];
    if (byte === undefined) break;

    // System Real-Time (0xF8..0xFF): 1 byte, does not affect running status.
    if (byte >= 0xf8) {
      events.push({
        timestamp,
        portId,
        portName,
        kind: 'realtime',
        channel: null,
        statusByte: byte,
        data1: null,
        data2: null,
        rawBytes: [byte],
        label: describeRealtimeByte(byte),
        detail: 'System real-time',
        value: null,
      });
      i++;
      continue;
    }

    // System Common / SysEx (0xF0..0xF7): clears running status.
    if (byte >= 0xf0) {
      runningStatus = 0;
      if (byte === 0xf0) {
        const start = i;
        let end = i + 1;
        while (end < data.length && data[end] !== 0xf7) {
          end++;
        }
        const hasEnd = end < data.length && data[end] === 0xf7;
        const length = hasEnd ? end - start + 1 : data.length - start;
        const sliceLen = Math.min(length, MAX_SYSEX_RAW_BYTES);
        const rawBytes: number[] = [];
        for (let k = 0; k < sliceLen; k++) {
          const b = data[start + k];
          if (b !== undefined) rawBytes.push(b);
        }
        const suffix = length > MAX_SYSEX_RAW_BYTES ? ` … (${length}B)` : ` (${length}B)`;
        events.push({
          timestamp,
          portId,
          portName,
          kind: 'sysex',
          channel: null,
          statusByte: 0xf0,
          data1: data[start + 1] ?? null,
          data2: null,
          rawBytes,
          label: 'SysEx',
          detail: hasEnd ? `SysEx message${suffix}` : `SysEx fragment${suffix}`,
          value: length,
        });
        i = hasEnd ? end + 1 : data.length;
        continue;
      }

      if (byte === 0xf1 || byte === 0xf3) {
        const d1 = data[i + 1];
        if (d1 === undefined) break;
        events.push({
          timestamp,
          portId,
          portName,
          kind: 'system-common',
          channel: null,
          statusByte: byte,
          data1: d1 & 0x7f,
          data2: null,
          rawBytes: [byte, d1],
          label: describeSystemCommonByte(byte),
          detail: `val ${d1 & 0x7f}`,
          value: d1 & 0x7f,
        });
        i += 2;
        continue;
      }

      if (byte === 0xf2) {
        const d1 = data[i + 1];
        const d2 = data[i + 2];
        if (d1 === undefined || d2 === undefined) break;
        const pos = ((d2 & 0x7f) << 7) | (d1 & 0x7f);
        events.push({
          timestamp,
          portId,
          portName,
          kind: 'system-common',
          channel: null,
          statusByte: byte,
          data1: d1 & 0x7f,
          data2: d2 & 0x7f,
          rawBytes: [byte, d1, d2],
          label: describeSystemCommonByte(byte),
          detail: `pos ${pos}`,
          value: pos,
        });
        i += 3;
        continue;
      }

      events.push({
        timestamp,
        portId,
        portName,
        kind: 'system-common',
        channel: null,
        statusByte: byte,
        data1: null,
        data2: null,
        rawBytes: [byte],
        label: describeSystemCommonByte(byte),
        detail: 'System common',
        value: null,
      });
      i += 1;
      continue;
    }

    let status: number;
    let hasExplicitStatus = false;
    if (byte >= 0x80) {
      status = byte;
      runningStatus = byte;
      hasExplicitStatus = true;
      i++;
    } else if (runningStatus >= 0x80) {
      status = runningStatus;
    } else {
      break;
    }

    const cmd = status & 0xf0;
    const channel = (status & 0x0f) + 1;

    // 1-byte data messages: Program Change (0xC0) and Channel Pressure (0xD0)
    if (cmd === 0xc0 || cmd === 0xd0) {
      const rawD1 = data[i];
      if (rawD1 === undefined) break;
      const d1 = rawD1 & 0x7f;
      i += 1;
      const rawBytes = hasExplicitStatus ? [status, rawD1] : [rawD1];
      if (cmd === 0xc0) {
        events.push({
          timestamp,
          portId,
          portName,
          kind: 'program-change',
          channel,
          statusByte: status,
          data1: d1,
          data2: null,
          rawBytes,
          label: `Program ${d1}`,
          detail: `PC ${d1} (1-based: ${d1 + 1})`,
          value: d1,
        });
      } else {
        events.push({
          timestamp,
          portId,
          portName,
          kind: 'channel-pressure',
          channel,
          statusByte: status,
          data1: d1,
          data2: null,
          rawBytes,
          label: 'Channel Aftertouch',
          detail: `${d1} (${Math.round((d1 / 127) * 100)}%)`,
          value: d1,
        });
      }
      continue;
    }

    const rawD1 = data[i];
    const rawD2 = data[i + 1];
    if (rawD1 === undefined || rawD2 === undefined) break;
    i += 2;

    const d1 = rawD1 & 0x7f;
    const d2 = rawD2 & 0x7f;
    const rawBytes = hasExplicitStatus ? [status, rawD1, rawD2] : [rawD1, rawD2];

    switch (cmd) {
      case 0x80:
        events.push({
          timestamp,
          portId,
          portName,
          kind: 'note-off',
          channel,
          statusByte: status,
          data1: d1,
          data2: d2,
          rawBytes,
          label: `Note Off ${formatMidiNoteName(d1)} (${d1})`,
          detail: `vel ${d2}`,
          value: d2,
        });
        break;
      case 0x90:
        if (d2 === 0) {
          events.push({
            timestamp,
            portId,
            portName,
            kind: 'note-off',
            channel,
            statusByte: status,
            data1: d1,
            data2: 0,
            rawBytes,
            label: `Note Off ${formatMidiNoteName(d1)} (${d1})`,
            detail: 'vel 0 (Note On)',
            value: 0,
          });
        } else {
          events.push({
            timestamp,
            portId,
            portName,
            kind: 'note-on',
            channel,
            statusByte: status,
            data1: d1,
            data2: d2,
            rawBytes,
            label: `Note On ${formatMidiNoteName(d1)} (${d1})`,
            detail: `vel ${d2} (${Math.round((d2 / 127) * 100)}%)`,
            value: d2,
          });
        }
        break;
      case 0xa0:
        events.push({
          timestamp,
          portId,
          portName,
          kind: 'poly-pressure',
          channel,
          statusByte: status,
          data1: d1,
          data2: d2,
          rawBytes,
          label: `Poly Pressure ${formatMidiNoteName(d1)} (${d1})`,
          detail: `${d2} (${Math.round((d2 / 127) * 100)}%)`,
          value: d2,
        });
        break;
      case 0xb0: {
        const ccName = describeMidiCc(d1);
        events.push({
          timestamp,
          portId,
          portName,
          kind: 'cc',
          channel,
          statusByte: status,
          data1: d1,
          data2: d2,
          rawBytes,
          label: ccName ? `CC ${d1} · ${ccName}` : `CC ${d1}`,
          detail: `${d2} (${Math.round((d2 / 127) * 100)}%)`,
          value: d2,
        });
        break;
      }
      case 0xe0: {
        const raw = (d2 << 7) | d1;
        const signed = raw - 8192;
        const bipolar = raw >= 8192 ? signed / 8191 : signed / 8192;
        const clamped = Math.max(-1, Math.min(1, bipolar));
        const pct = Math.round(clamped * 100);
        events.push({
          timestamp,
          portId,
          portName,
          kind: 'pitch-bend',
          channel,
          statusByte: status,
          data1: d1,
          data2: d2,
          rawBytes,
          label: 'Pitch Bend',
          detail: `${signed >= 0 ? '+' : ''}${signed} (${pct >= 0 ? '+' : ''}${pct}%)`,
          value: signed,
        });
        break;
      }
      default:
        break;
    }
  }

  return { events, runningStatus };
}

interface BoundInputEntry {
  readonly input: MIDIInput;
  readonly listener: (event: Event) => void;
}

export class MidiController {
  onNoteOn?: (midi: number, velocity: number) => void;
  onNoteOff?: (midi: number) => void;
  onPitchBend?: (bipolar: number) => void;
  onModWheel?: (norm: number) => void;
  onSustain?: (down: boolean) => void;
  onTempo?: (norm: number) => void;
  onControlChange?: (cc: number, value: number, norm: number) => void;
  onMessage?: (event: MidiLogEvent) => void;
  onStatusChange?: (status: MidiStatus) => void;

  private access: MIDIAccess | null = null;
  private boundInputs = new Map<string, BoundInputEntry>();
  private runningStatusByPort = new Map<string, number>();
  private disposed = false;
  private status: MidiStatus = {
    available: false,
    connected: false,
    deviceCount: 0,
    deviceNames: [],
    label: 'MIDI: Not initialized',
    ports: [],
  };
  private readonly handleStateChange = (): void => {
    if (!this.disposed) {
      this.syncInputs();
    }
  };

  constructor(callbacks?: MidiCallbacks) {
    if (callbacks) {
      this.onNoteOn = callbacks.onNoteOn;
      this.onNoteOff = callbacks.onNoteOff;
      this.onPitchBend = callbacks.onPitchBend;
      this.onModWheel = callbacks.onModWheel;
      this.onSustain = callbacks.onSustain;
      this.onTempo = callbacks.onTempo;
      this.onControlChange = callbacks.onControlChange;
      this.onMessage = callbacks.onMessage;
      this.onStatusChange = callbacks.onStatusChange;
    }
  }

  getStatus(): MidiStatus {
    return this.status;
  }

  async init(): Promise<MidiStatus> {
    if (this.disposed) return this.status;
    if (this.access) return this.status;

    const nav = typeof navigator !== 'undefined' ? navigator : undefined;
    if (!nav || typeof nav.requestMIDIAccess !== 'function') {
      this.updateStatus({
        available: false,
        connected: false,
        deviceCount: 0,
        deviceNames: [],
        label: 'MIDI: Unavailable in this browser',
        ports: [],
      });
      return this.status;
    }

    try {
      const access = await nav.requestMIDIAccess({ sysex: false });
      if (this.disposed) return this.status;

      this.access = access;
      access.addEventListener('statechange', this.handleStateChange);
      this.syncInputs();
      return this.status;
    } catch {
      this.updateStatus({
        available: false,
        connected: false,
        deviceCount: 0,
        deviceNames: [],
        label: 'MIDI: Access denied',
        ports: [],
      });
      return this.status;
    }
  }

  dispose(): void {
    this.disposed = true;
    for (const entry of this.boundInputs.values()) {
      entry.input.removeEventListener('midimessage', entry.listener);
    }
    this.boundInputs.clear();
    this.runningStatusByPort.clear();
    if (this.access) {
      this.access.removeEventListener('statechange', this.handleStateChange);
      this.access = null;
    }
  }

  private syncInputs(): void {
    const access = this.access;
    if (!access) return;

    const activeIds = new Set<string>();
    const names: string[] = [];
    const ports: MidiPortInfo[] = [];

    access.inputs.forEach((input) => {
      if (input.state === 'connected') {
        const portId = input.id;
        const portName = input.name?.trim() || 'MIDI Input';
        const manufacturer = input.manufacturer?.trim() || '';
        activeIds.add(portId);
        names.push(portName);
        ports.push({ id: portId, name: portName, manufacturer });
        if (!this.boundInputs.has(portId)) {
          const listener = (event: Event): void => {
            const midiEvent = event as MIDIMessageEvent;
            this.handleMidiMessage(portId, portName, midiEvent.data, midiEvent.timeStamp);
          };
          this.boundInputs.set(portId, { input, listener });
          input.addEventListener('midimessage', listener);
        }
      }
    });

    for (const [id, entry] of this.boundInputs) {
      if (!activeIds.has(id)) {
        entry.input.removeEventListener('midimessage', entry.listener);
        this.boundInputs.delete(id);
        this.runningStatusByPort.delete(id);
      }
    }

    const deviceCount = names.length;
    const label =
      deviceCount === 0
        ? 'MIDI: No devices'
        : deviceCount === 1
          ? `MIDI: ${names[0] ?? 'Connected'}`
          : `MIDI: ${deviceCount} devices`;

    this.updateStatus({
      available: true,
      connected: deviceCount > 0,
      deviceCount,
      deviceNames: names,
      label,
      ports,
    });
  }

  private handleMidiMessage(
    portId: string,
    portName: string,
    data: Uint8Array | null,
    timeStamp?: number,
  ): void {
    if (!data || data.length === 0) return;

    const prevStatus = this.runningStatusByPort.get(portId) ?? 0;
    const ts =
      typeof timeStamp === 'number' && Number.isFinite(timeStamp)
        ? timeStamp
        : typeof performance !== 'undefined'
          ? performance.now()
          : Date.now();
    const { events, runningStatus } = parseMidiPacket(data, prevStatus, portId, portName, ts);

    if (runningStatus > 0) {
      this.runningStatusByPort.set(portId, runningStatus);
    } else {
      this.runningStatusByPort.delete(portId);
    }

    for (const ev of events) {
      this.onMessage?.(ev);

      switch (ev.kind) {
        case 'note-off':
          if (ev.data1 !== null) {
            this.onNoteOff?.(ev.data1);
          }
          break;
        case 'note-on':
          if (ev.data1 !== null && ev.data2 !== null) {
            this.onNoteOn?.(ev.data1, ev.data2 / 127);
          }
          break;
        case 'cc':
          if (ev.data1 !== null && ev.data2 !== null) {
            const norm = ev.data2 / 127;
            this.onControlChange?.(ev.data1, ev.data2, norm);
            if (ev.data1 === 1) {
              this.onModWheel?.(norm);
            } else if (ev.data1 === MIDI_CC_TEMPO) {
              this.onTempo?.(norm);
            } else if (ev.data1 === 64) {
              this.onSustain?.(ev.data2 >= 64);
            }
          }
          break;
        case 'pitch-bend':
          if (ev.value !== null) {
            const bipolar = ev.value >= 0 ? ev.value / 8191 : ev.value / 8192;
            this.onPitchBend?.(Math.max(-1, Math.min(1, bipolar)));
          }
          break;
        default:
          break;
      }
    }
  }

  private updateStatus(next: MidiStatus): void {
    this.status = next;
    this.onStatusChange?.(next);
  }
}
