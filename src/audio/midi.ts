export interface MidiStatus {
  readonly available: boolean;
  readonly connected: boolean;
  readonly deviceCount: number;
  readonly deviceNames: readonly string[];
  readonly label: string;
}

export interface MidiCallbacks {
  onNoteOn?: (midi: number, velocity: number) => void;
  onNoteOff?: (midi: number) => void;
  onPitchBend?: (bipolar: number) => void;
  onModWheel?: (norm: number) => void;
  onSustain?: (down: boolean) => void;
  onStatusChange?: (status: MidiStatus) => void;
}

export class MidiController {
  onNoteOn?: (midi: number, velocity: number) => void;
  onNoteOff?: (midi: number) => void;
  onPitchBend?: (bipolar: number) => void;
  onModWheel?: (norm: number) => void;
  onSustain?: (down: boolean) => void;
  onStatusChange?: (status: MidiStatus) => void;

  private access: MIDIAccess | null = null;
  private boundInputs = new Map<string, MIDIInput>();
  private runningStatusByPort = new Map<string, number>();
  private disposed = false;
  private status: MidiStatus = {
    available: false,
    connected: false,
    deviceCount: 0,
    deviceNames: [],
    label: 'MIDI: Not initialized',
  };

  constructor(callbacks?: MidiCallbacks) {
    if (callbacks) {
      this.onNoteOn = callbacks.onNoteOn;
      this.onNoteOff = callbacks.onNoteOff;
      this.onPitchBend = callbacks.onPitchBend;
      this.onModWheel = callbacks.onModWheel;
      this.onSustain = callbacks.onSustain;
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
      });
      return this.status;
    }

    try {
      const access = await nav.requestMIDIAccess({ sysex: false });
      if (this.disposed) return this.status;

      this.access = access;
      access.onstatechange = () => {
        if (!this.disposed) {
          this.syncInputs();
        }
      };
      this.syncInputs();
      return this.status;
    } catch {
      this.updateStatus({
        available: false,
        connected: false,
        deviceCount: 0,
        deviceNames: [],
        label: 'MIDI: Access denied',
      });
      return this.status;
    }
  }

  dispose(): void {
    this.disposed = true;
    for (const input of this.boundInputs.values()) {
      input.onmidimessage = null;
    }
    this.boundInputs.clear();
    this.runningStatusByPort.clear();
    if (this.access) {
      this.access.onstatechange = null;
      this.access = null;
    }
  }

  private syncInputs(): void {
    const access = this.access;
    if (!access) return;

    const activeIds = new Set<string>();
    const names: string[] = [];

    access.inputs.forEach((input) => {
      if (input.state === 'connected') {
        activeIds.add(input.id);
        names.push(input.name?.trim() || 'MIDI Input');
        if (!this.boundInputs.has(input.id)) {
          this.boundInputs.set(input.id, input);
          const portId = input.id;
          input.onmidimessage = (event: MIDIMessageEvent) => {
            this.handleMidiMessage(portId, event.data);
          };
        }
      }
    });

    for (const [id, input] of this.boundInputs) {
      if (!activeIds.has(id)) {
        input.onmidimessage = null;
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
    });
  }

  private handleMidiMessage(portId: string, data: Uint8Array | null): void {
    if (!data || data.length === 0) return;

    let runningStatus = this.runningStatusByPort.get(portId) ?? 0;
    let i = 0;

    while (i < data.length) {
      const byte = data[i];
      if (byte === undefined) break;

      // Real-time messages (0xF8..0xFF) do not affect running status.
      if (byte >= 0xf8) {
        i++;
        continue;
      }

      // System common / SysEx messages clear running status.
      if (byte >= 0xf0) {
        runningStatus = 0;
        break;
      }

      let status: number;
      if (byte >= 0x80) {
        status = byte;
        runningStatus = byte;
        i++;
      } else if (runningStatus >= 0x80) {
        status = runningStatus;
      } else {
        break;
      }

      const cmd = status & 0xf0;
      // 1-byte data messages: Program Change (0xC0) and Channel Pressure (0xD0)
      if (cmd === 0xc0 || cmd === 0xd0) {
        i += 1;
        continue;
      }

      const data1 = data[i];
      const data2 = data[i + 1];
      if (data1 === undefined || data2 === undefined) break;
      i += 2;

      const d1 = data1 & 0x7f;
      const d2 = data2 & 0x7f;

      switch (cmd) {
        case 0x80: // Note Off
          this.onNoteOff?.(d1);
          break;
        case 0x90: // Note On (velocity 0 = Note Off)
          if (d2 === 0) {
            this.onNoteOff?.(d1);
          } else {
            this.onNoteOn?.(d1, d2 / 127);
          }
          break;
        case 0xb0: // Control Change
          if (d1 === 1) {
            this.onModWheel?.(d2 / 127);
          } else if (d1 === 64) {
            this.onSustain?.(d2 >= 64);
          }
          break;
        case 0xe0: {
          // 14-bit Pitch Bend (-1..+1)
          const raw = (d2 << 7) | d1;
          const bipolar = raw >= 8192 ? (raw - 8192) / 8191 : (raw - 8192) / 8192;
          this.onPitchBend?.(Math.max(-1, Math.min(1, bipolar)));
          break;
        }
        default:
          // Polyphonic aftertouch (0xA0) etc. ignored
          break;
      }
    }

    if (runningStatus > 0) {
      this.runningStatusByPort.set(portId, runningStatus);
    } else {
      this.runningStatusByPort.delete(portId);
    }
  }

  private updateStatus(next: MidiStatus): void {
    this.status = next;
    this.onStatusChange?.(next);
  }
}
