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

export type ParsePatchResult =
  | { readonly ok: true; readonly preset: Preset }
  | { readonly ok: false; readonly error: string };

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

function validatePresetResult(raw: unknown): ParsePatchResult {
  if (!isRecord(raw)) {
    return { ok: false, error: 'Patch JSON must be an object.' };
  }
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 48) : '';
  if (!name) {
    return { ok: false, error: 'Patch is missing a valid "name" string.' };
  }
  const category = typeof raw.category === 'string' ? raw.category.trim().slice(0, 24) || 'User' : 'User';
  const description =
    typeof raw.description === 'string'
      ? raw.description.trim().slice(0, 180)
      : 'Custom user Wave Sequence performance.';

  if (!isRecord(raw.params)) {
    return { ok: false, error: 'Patch is missing a valid "params" object.' };
  }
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

  return { ok: true, preset: { name, category, description, params, lanes, layers } };
}

export function validatePresetObject(raw: unknown): Preset | null {
  const result = validatePresetResult(raw);
  return result.ok ? result.preset : null;
}

export function loadUserPatches(): Preset[] {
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

function writeUserPatches(list: readonly Preset[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function saveUserPatch(patch: Preset): Preset[] {
  const safe = validatePresetObject({
    name: patch.name,
    category: patch.category || 'User',
    description: patch.description,
    params: { ...patch.params },
    lanes: cloneLanes(patch.lanes),
    layers: cloneLayers(patch.layers),
  });
  if (!safe) return loadUserPatches();

  const existing = loadUserPatches().filter((p) => p.name.toLowerCase() !== safe.name.toLowerCase());
  const next = [...existing, safe];
  writeUserPatches(next);
  return next;
}

export function deleteUserPatch(id: string): Preset[] {
  const target = id.trim().toLowerCase();
  const next = loadUserPatches().filter((p) => p.name.toLowerCase() !== target);
  writeUserPatches(next);
  return next;
}

export function serializePatch(patch: Preset): string {
  return JSON.stringify(
    {
      format: FORMAT_TAG,
      version: FORMAT_VERSION,
      patch: {
        name: patch.name,
        category: patch.category,
        description: patch.description,
        params: patch.params,
        lanes: cloneLanes(patch.lanes),
        layers: cloneLayers(patch.layers),
      },
    },
    null,
    2,
  );
}

export function parsePatchJson(json: string): ParsePatchResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Syntax error';
    return { ok: false, error: `Invalid JSON: ${message}` };
  }
  if (!isRecord(parsed)) {
    return { ok: false, error: 'Patch JSON must be an object.' };
  }
  if (parsed.format === FORMAT_TAG && isRecord(parsed.patch)) {
    return validatePresetResult(parsed.patch);
  }
  return validatePresetResult(parsed);
}
