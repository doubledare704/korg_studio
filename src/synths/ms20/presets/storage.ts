import {
  clampMs20Param,
  createDefaultMs20Params,
  MS20_PARAM_BY_ID,
  type Ms20ParamId,
} from '../shared/params.ts';
import {
  MS20_CABLE_COLORS,
  MS20_JACK_BY_ID,
  normalizeMs20CableEndpoints,
  type Ms20JackId,
  type Ms20PatchCable,
} from '../shared/patch-spec.ts';
import type { Ms20Preset } from './factory-presets.ts';

export const MS20_USER_PATCHES_STORAGE_KEY = 'ms20_user_patches_v1';

export type Ms20ParsePatchResult =
  | { readonly ok: true; readonly preset: Ms20Preset }
  | { readonly ok: false; readonly error: string };

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidMs20ParamId(value: string): value is Ms20ParamId {
  return Object.hasOwn(MS20_PARAM_BY_ID, value);
}

function isValidMs20JackId(value: unknown): value is Ms20JackId {
  return typeof value === 'string' && Object.hasOwn(MS20_JACK_BY_ID, value);
}

function defaultCableColor(index: number): string {
  const entry = MS20_CABLE_COLORS[index % MS20_CABLE_COLORS.length];
  return entry ? entry.hex : '#f5a623';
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

function slugifyId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return `ms20-user-${slug || 'patch'}-${Date.now().toString(36)}`;
}

function parsePatchObject(raw: unknown): Ms20ParsePatchResult {
  if (!isRecord(raw)) {
    return { ok: false, error: 'Patch JSON must be an object.' };
  }

  if (raw.version !== undefined && raw.version !== 1) {
    return { ok: false, error: `Unsupported patch version: ${String(raw.version)}.` };
  }

  if (typeof raw.name !== 'string' || raw.name.trim().length === 0) {
    return { ok: false, error: 'Patch is missing a valid "name" string.' };
  }
  const name = raw.name.trim().slice(0, 80);

  let id: string;
  if (raw.id === undefined) {
    id = slugifyId(name);
  } else if (typeof raw.id === 'string' && raw.id.trim().length > 0) {
    id = raw.id.trim().slice(0, 80);
  } else {
    return { ok: false, error: 'Patch "id" must be a non-empty string.' };
  }

  const category =
    raw.category === undefined
      ? 'User'
      : typeof raw.category === 'string' && raw.category.trim().length > 0
        ? raw.category.trim().slice(0, 40)
        : 'User';

  if (raw.description !== undefined && typeof raw.description !== 'string') {
    return { ok: false, error: 'Patch "description" must be a string.' };
  }
  const description = typeof raw.description === 'string' ? raw.description.slice(0, 400) : '';

  if (raw.patchTip !== undefined && typeof raw.patchTip !== 'string') {
    return { ok: false, error: 'Patch "patchTip" must be a string.' };
  }
  const patchTip = typeof raw.patchTip === 'string' ? raw.patchTip.slice(0, 400) : '';

  if (!isRecord(raw.params)) {
    return { ok: false, error: 'Patch is missing a valid "params" object.' };
  }

  const params = createDefaultMs20Params();
  for (const [key, value] of Object.entries(raw.params)) {
    if (!isValidMs20ParamId(key)) {
      return { ok: false, error: `Unknown MS-20 parameter ID: "${key}".` };
    }
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return { ok: false, error: `Invalid numeric value for parameter "${key}".` };
    }
    params[key] = clampMs20Param(key, value);
  }

  if (!Array.isArray(raw.cables)) {
    return { ok: false, error: 'Patch is missing a valid "cables" array.' };
  }

  const seenCableIds = new Set<string>();
  const cables: Ms20PatchCable[] = [];
  for (let i = 0; i < raw.cables.length; i++) {
    const item: unknown = raw.cables[i];
    if (!isRecord(item)) {
      return { ok: false, error: `Cable at index ${i} must be an object.` };
    }
    if (!isValidMs20JackId(item.from)) {
      return { ok: false, error: `Cable at index ${i} has invalid "from" jack ID.` };
    }
    if (!isValidMs20JackId(item.to)) {
      return { ok: false, error: `Cable at index ${i} has invalid "to" jack ID.` };
    }
    const normalized = normalizeMs20CableEndpoints(item.from, item.to);
    if (!normalized) {
      return {
        ok: false,
        error: `Cable at index ${i} connects incompatible jacks ("${item.from}" -> "${item.to}").`,
      };
    }

    if (item.id !== undefined && typeof item.id !== 'string') {
      return { ok: false, error: `Cable at index ${i} has a non-string "id".` };
    }
    let cableId =
      typeof item.id === 'string' && item.id.trim().length > 0
        ? item.id.trim().slice(0, 64)
        : `${id}-c${i + 1}`;
    if (seenCableIds.has(cableId)) {
      let suffix = 2;
      while (seenCableIds.has(`${cableId}-${suffix}`)) {
        suffix++;
      }
      cableId = `${cableId}-${suffix}`;
    }
    seenCableIds.add(cableId);

    if (item.color !== undefined && typeof item.color !== 'string') {
      return { ok: false, error: `Cable at index ${i} has a non-string "color".` };
    }
    const color =
      typeof item.color === 'string' && HEX_COLOR_RE.test(item.color.trim())
        ? item.color.trim()
        : defaultCableColor(i);

    cables.push({
      id: cableId,
      from: normalized[0],
      to: normalized[1],
      color,
    });
  }

  return {
    ok: true,
    preset: {
      id,
      name,
      category,
      description,
      patchTip,
      params,
      cables,
    },
  };
}

export function serializeMs20Patch(preset: Ms20Preset): string {
  return JSON.stringify(
    {
      format: 'korg-ms-20-patch',
      version: 1,
      id: preset.id,
      name: preset.name,
      category: preset.category,
      description: preset.description,
      patchTip: preset.patchTip,
      params: preset.params,
      cables: preset.cables,
    },
    null,
    2,
  );
}

export function parseMs20PatchJson(json: string): Ms20ParsePatchResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Syntax error';
    return { ok: false, error: `Invalid JSON: ${message}` };
  }
  return parsePatchObject(parsed);
}

export function loadMs20UserPatches(): Ms20Preset[] {
  const storage = getSafeStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(MS20_USER_PATCHES_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const patches: Ms20Preset[] = [];
    for (const item of parsed) {
      const result = parsePatchObject(item);
      if (result.ok) {
        patches.push(result.preset);
      }
    }
    return patches;
  } catch {
    return [];
  }
}

function persistMs20UserPatches(patches: readonly Ms20Preset[]): boolean {
  const storage = getSafeStorage();
  if (!storage) return false;
  try {
    storage.setItem(MS20_USER_PATCHES_STORAGE_KEY, JSON.stringify(patches));
    return true;
  } catch {
    return false;
  }
}

export function saveMs20UserPatch(preset: Ms20Preset): Ms20Preset[] {
  const current = loadMs20UserPatches();
  const validated = parsePatchObject(preset);
  const entry = validated.ok ? validated.preset : preset;
  const idx = current.findIndex((p) => p.id === entry.id);
  const updated =
    idx >= 0 ? [...current.slice(0, idx), entry, ...current.slice(idx + 1)] : [...current, entry];
  persistMs20UserPatches(updated);
  return updated;
}

export function deleteMs20UserPatch(id: string): Ms20Preset[] {
  const current = loadMs20UserPatches();
  const updated = current.filter((p) => p.id !== id);
  persistMs20UserPatches(updated);
  return updated;
}
