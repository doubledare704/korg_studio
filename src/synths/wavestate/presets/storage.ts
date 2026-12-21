import {
  clampLaneConfig,
  clampLayerConfig,
  clampParam,
  cloneLanes,
  cloneLayers,
  createDefaultLanes,
  createDefaultLayers,
  createDefaultParams,
  LANE_NAMES,
  PARAM_SPECS,
  type LaneConfig,
  type LayerConfig,
  type ParamState,
  type WavestateLanes,
  type WavestateLayers,
} from '../shared/params.ts';
import type { Preset } from './factory-presets.ts';

export const STORAGE_KEY = 'wavestate_user_patches_v1';
const FORMAT_TAG = 'korg-wavestate-web-patch';
const FORMAT_VERSION = 1;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function asNumberArray(v: unknown): number[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: number[] = [];
  for (const item of v) {
    if (typeof item !== 'number' || !Number.isFinite(item)) return undefined;
    out.push(item);
  }
  return out;
}

function sanitizeLane(name: (typeof LANE_NAMES)[number], raw: unknown): LaneConfig {
  const defaults = createDefaultLanes()[name];
  if (!isRecord(raw)) return defaults;
  const partial: Partial<LaneConfig> = {};
  if (typeof raw.length === 'number') partial.length = raw.length;
  if (typeof raw.loopStart === 'number') partial.loopStart = raw.loopStart;
  if (typeof raw.loopEnd === 'number') partial.loopEnd = raw.loopEnd;
  const steps = asNumberArray(raw.steps);
  if (steps) partial.steps = steps;
  const prob = asNumberArray(raw.probability);
  if (prob) partial.probability = prob;
  return clampLaneConfig(name, { ...defaults, ...partial });
}

function sanitizeLayer(raw: unknown, fallbackInst: number): LayerConfig {
  if (!isRecord(raw)) return clampLayerConfig({}, fallbackInst);
  const partial: Partial<LayerConfig> = {};
  if (typeof raw.enabled === 'boolean') partial.enabled = raw.enabled;
  if (typeof raw.instrument === 'number') partial.instrument = raw.instrument;
  if (typeof raw.octave === 'number') partial.octave = raw.octave;
  if (typeof raw.detune === 'number') partial.detune = raw.detune;
  if (typeof raw.pan === 'number') partial.pan = raw.pan;
  if (typeof raw.level === 'number') partial.level = raw.level;
  if (typeof raw.cutoffOffset === 'number') partial.cutoffOffset = raw.cutoffOffset;
  return clampLayerConfig(partial, fallbackInst);
}

export function validatePresetObject(raw: unknown): Preset | null {
  if (!isRecord(raw)) return null;
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 48) : '';
  if (!name) return null;
  const category = typeof raw.category === 'string' ? raw.category.trim().slice(0, 24) || 'User' : 'User';
  const description =
    typeof raw.description === 'string'
      ? raw.description.trim().slice(0, 180)
      : 'Custom user Wave Sequence performance.';

  if (!isRecord(raw.params)) return null;
  const params: ParamState = createDefaultParams();
  for (const spec of PARAM_SPECS) {
    const val = raw.params[spec.id];
    if (typeof val === 'number' && Number.isFinite(val)) {
      params[spec.id] = clampParam(spec.id, val);
    }
  }

  let lanes: WavestateLanes = createDefaultLanes();
  if (isRecord(raw.lanes)) {
    lanes = {
      timing: sanitizeLane('timing', raw.lanes.timing),
      sample: sanitizeLane('sample', raw.lanes.sample),
      pitch: sanitizeLane('pitch', raw.lanes.pitch),
      shape: sanitizeLane('shape', raw.lanes.shape),
      gate: sanitizeLane('gate', raw.lanes.gate),
      stepSeq: sanitizeLane('stepSeq', raw.lanes.stepSeq),
    };
  }

  let layers: WavestateLayers = createDefaultLayers();
  if (Array.isArray(raw.layers) && raw.layers.length === 4) {
    layers = [
      sanitizeLayer(raw.layers[0], 0),
      sanitizeLayer(raw.layers[1], 4),
      sanitizeLayer(raw.layers[2], 9),
      sanitizeLayer(raw.layers[3], 15),
    ];
  }

  return { name, category, description, params, lanes, layers };
}

export function loadUserPresets(): Preset[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const text = localStorage.getItem(STORAGE_KEY);
    if (!text) return [];
    const parsed: unknown = JSON.parse(text);
    if (!Array.isArray(parsed)) return [];
    const out: Preset[] = [];
    for (const item of parsed) {
      const valid = validatePresetObject(item);
      if (valid) out.push(valid);
    }
    return out;
  } catch {
    return [];
  }
}

function writeUserPresets(list: readonly Preset[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function saveUserPreset(preset: Preset): Preset[] {
  const safe = validatePresetObject({
    name: preset.name,
    category: preset.category || 'User',
    description: preset.description,
    params: { ...preset.params },
    lanes: cloneLanes(preset.lanes),
    layers: cloneLayers(preset.layers),
  });
  if (!safe) return loadUserPresets();

  const existing = loadUserPresets().filter((p) => p.name.toLowerCase() !== safe.name.toLowerCase());
  const next = [...existing, safe];
  writeUserPresets(next);
  return next;
}

export function deleteUserPreset(name: string): Preset[] {
  const target = name.trim().toLowerCase();
  const next = loadUserPresets().filter((p) => p.name.toLowerCase() !== target);
  writeUserPresets(next);
  return next;
}

export function exportPresetJson(preset: Preset): string {
  return JSON.stringify(
    {
      format: FORMAT_TAG,
      version: FORMAT_VERSION,
      patch: {
        name: preset.name,
        category: preset.category,
        description: preset.description,
        params: preset.params,
        lanes: cloneLanes(preset.lanes),
        layers: cloneLayers(preset.layers),
      },
    },
    null,
    2,
  );
}

export function importPresetJson(rawJson: string): Preset | null {
  try {
    const parsed: unknown = JSON.parse(rawJson);
    if (!isRecord(parsed)) return null;
    if (parsed.format === FORMAT_TAG && isRecord(parsed.patch)) {
      return validatePresetObject(parsed.patch);
    }
    return validatePresetObject(parsed);
  } catch {
    return null;
  }
}
