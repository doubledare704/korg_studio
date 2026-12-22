import { clampParam, createDefaultParams, PARAM_SPECS, type ParamId, type ParamState } from '../shared/params.ts';
import { createDefaultMotionLanes, MOTION_STEP_COUNT, type MotionLanes } from '../shared/messages.ts';
import type { KaossSeed, Preset } from './factory-presets.ts';

export const STORAGE_KEY = 'modwave_user_patches_v1';

export type ParsePatchResult =
  | { readonly ok: true; readonly preset: Preset }
  | { readonly ok: false; readonly error: string };

export interface StoredPatchFile {
  readonly version: 1;
  readonly synth: 'modwave';
  readonly patches: Preset[];
}

function getSafeStorage(): Storage | null {
  try {
    if (typeof globalThis === 'undefined' || !('localStorage' in globalThis)) {
      return null;
    }
    return globalThis.localStorage;
  } catch {
    return null;
  }
}

function sanitizeLane(raw: unknown, fallback: number[], min: number, max: number): number[] {
  if (!Array.isArray(raw)) return [...fallback];
  const out: number[] = [];
  for (let i = 0; i < MOTION_STEP_COUNT; i++) {
    const val = raw[i];
    out.push(typeof val === 'number' && Number.isFinite(val) ? Math.max(min, Math.min(max, val)) : (fallback[i] ?? 0));
  }
  return out;
}

export function validatePatch(raw: unknown): Preset | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const name = typeof obj.name === 'string' && obj.name.trim().length > 0 ? obj.name.trim().slice(0, 48) : null;
  if (!name) return null;

  const id =
    typeof obj.id === 'string' && obj.id.trim().length > 0
      ? obj.id.trim().slice(0, 64)
      : `user-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const category = typeof obj.category === 'string' && obj.category.trim().length > 0 ? obj.category.trim().slice(0, 20) : 'User';
  const description = typeof obj.description === 'string' ? obj.description.trim().slice(0, 200) : 'User patch.';

  const defaults = createDefaultParams();
  const rawParams = obj.params && typeof obj.params === 'object' ? (obj.params as Record<string, unknown>) : {};
  const params: ParamState = { ...defaults };
  for (const spec of PARAM_SPECS) {
    const val = rawParams[spec.id];
    if (typeof val === 'number' && Number.isFinite(val)) {
      params[spec.id as ParamId] = clampParam(spec.id as ParamId, val);
    }
  }

  let motionLanes: MotionLanes | undefined;
  if (obj.motionLanes && typeof obj.motionLanes === 'object') {
    const ml = obj.motionLanes as Record<string, unknown>;
    const defL = createDefaultMotionLanes();
    motionLanes = {
      pitch: sanitizeLane(ml.pitch, defL.pitch, -12, 12),
      shape: sanitizeLane(ml.shape, defL.shape, -1, 1),
      mod: sanitizeLane(ml.mod, defL.mod, -1, 1),
    };
  }

  let kaossInit: KaossSeed | undefined;
  if (obj.kaossInit && typeof obj.kaossInit === 'object') {
    const k = obj.kaossInit as Record<string, unknown>;
    if (
      typeof k.x === 'number' && Number.isFinite(k.x) &&
      typeof k.y === 'number' && Number.isFinite(k.y)
    ) {
      kaossInit = {
        x: Math.max(0, Math.min(1, k.x)),
        y: Math.max(0, Math.min(1, k.y)),
        vx: typeof k.vx === 'number' && Number.isFinite(k.vx) ? Math.max(-4, Math.min(4, k.vx)) : 0,
        vy: typeof k.vy === 'number' && Number.isFinite(k.vy) ? Math.max(-4, Math.min(4, k.vy)) : 0,
      };
    }
  }

  return { id, name, category, description, params, motionLanes, kaossInit };
}

function persistUserPatches(patches: readonly Preset[]): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    const payload: StoredPatchFile = { version: 1, synth: 'modwave', patches: [...patches] };
    storage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors in restricted environments
  }
}

export function loadUserPatches(): Preset[] {
  const storage = getSafeStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as Record<string, unknown>).patches)
        ? ((parsed as Record<string, unknown>).patches as unknown[])
        : [];
    const patches: Preset[] = [];
    for (const item of list) {
      const valid = validatePatch(item);
      if (valid) patches.push(valid);
    }
    return patches;
  } catch {
    return [];
  }
}

export function saveUserPatch(patch: Preset): Preset[] {
  const current = loadUserPatches();
  const entry = validatePatch(patch) ?? patch;
  const idx = current.findIndex((p) => p.id === entry.id);
  const updated =
    idx >= 0 ? [...current.slice(0, idx), entry, ...current.slice(idx + 1)] : [...current, entry];
  persistUserPatches(updated);
  return updated;
}

export function deleteUserPatch(id: string): Preset[] {
  const current = loadUserPatches();
  const updated = current.filter((p) => p.id !== id);
  persistUserPatches(updated);
  return updated;
}

export function serializePatch(patch: Preset): string {
  return JSON.stringify(
    {
      version: 1,
      synth: 'modwave',
      patch,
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

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Patch JSON must be an object.' };
  }

  const obj = parsed as Record<string, unknown>;
  const candidate =
    obj.patch !== undefined
      ? obj.patch
      : Array.isArray(obj.patches)
        ? obj.patches[0]
        : parsed;

  const valid = validatePatch(candidate);
  if (!valid) {
    return { ok: false, error: 'Invalid modwave JSON patch file.' };
  }

  return { ok: true, preset: valid };
}
