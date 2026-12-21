import {
  OP_COUNT,
  clampOpConfig,
  createDefaultOpConfig,
  type OpConfig,
} from '../shared/algorithms.ts';
import {
  PARAM_SPECS,
  clampParam,
  createDefaultParams,
  type ParamState,
} from '../shared/params.ts';

export const OPSIX_STORAGE_KEY = 'opsix_user_patches_v1';

export interface StoredOpsixPatch {
  id: string;
  name: string;
  category: string;
  description: string;
  params: ParamState;
  operators: [OpConfig, OpConfig, OpConfig, OpConfig, OpConfig, OpConfig];
  createdAt: number;
}

interface PatchPayloadV1 {
  format: 'korg-opsix-web-patch';
  version: 1;
  patch: StoredOpsixPatch;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function validatePatch(raw: unknown): StoredOpsixPatch | null {
  if (!isObject(raw)) return null;
  if (typeof raw.name !== 'string' || !raw.name.trim()) return null;
  if (!isObject(raw.params)) return null;
  if (!Array.isArray(raw.operators) || raw.operators.length !== OP_COUNT) return null;

  const params = createDefaultParams();
  for (const spec of PARAM_SPECS) {
    const val = raw.params[spec.id];
    if (typeof val === 'number' && Number.isFinite(val)) {
      params[spec.id] = clampParam(spec.id, val);
    }
  }

  const operators: OpConfig[] = [];
  for (let i = 0; i < OP_COUNT; i++) {
    const opRaw = raw.operators[i];
    if (!isObject(opRaw)) return null;
    operators.push(clampOpConfig(opRaw as Partial<OpConfig>, createDefaultOpConfig(i)));
  }

  const id =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim()
      : `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  return {
    id,
    name: raw.name.trim().slice(0, 64),
    category: typeof raw.category === 'string' && raw.category.trim() ? raw.category.trim().slice(0, 32) : 'User',
    description: typeof raw.description === 'string' ? raw.description.slice(0, 240) : 'Custom Altered-FM patch.',
    params,
    operators: operators as [OpConfig, OpConfig, OpConfig, OpConfig, OpConfig, OpConfig],
    createdAt: typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
  };
}

export function loadUserPatches(): StoredOpsixPatch[] {
  try {
    const raw = localStorage.getItem(OPSIX_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: StoredOpsixPatch[] = [];
    for (const item of parsed) {
      const p = validatePatch(item);
      if (p) valid.push(p);
    }
    return valid;
  } catch {
    return [];
  }
}

function writeUserPatches(patches: readonly StoredOpsixPatch[]): void {
  try {
    localStorage.setItem(OPSIX_STORAGE_KEY, JSON.stringify(patches));
  } catch {
    // Ignore storage quota or private mode failures
  }
}

export function saveUserPatch(patch: Omit<StoredOpsixPatch, 'id' | 'createdAt'> & { id?: string }): StoredOpsixPatch {
  const existing = loadUserPatches();
  const id = patch.id?.trim() || `opsix-user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const normalized = validatePatch({
    ...patch,
    id,
    createdAt: Date.now(),
  });
  if (!normalized) {
    throw new Error('Invalid opsix patch data.');
  }
  const idx = existing.findIndex((p) => p.id === normalized.id);
  const next = [...existing];
  if (idx >= 0) next[idx] = normalized;
  else next.push(normalized);
  writeUserPatches(next);
  return normalized;
}

export function deleteUserPatch(id: string): StoredOpsixPatch[] {
  const next = loadUserPatches().filter((p) => p.id !== id);
  writeUserPatches(next);
  return next;
}

export function exportPatchJson(patch: StoredOpsixPatch): string {
  const payload: PatchPayloadV1 = {
    format: 'korg-opsix-web-patch',
    version: 1,
    patch,
  };
  return JSON.stringify(payload, null, 2);
}

export function importPatchJson(rawText: string): StoredOpsixPatch {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('File is not valid JSON.');
  }
  if (!isObject(parsed)) {
    throw new Error('Expected a JSON object containing an opsix patch.');
  }
  const candidate =
    parsed.format === 'korg-opsix-web-patch' && parsed.version === 1 && isObject(parsed.patch)
      ? parsed.patch
      : parsed;
  const valid = validatePatch(candidate);
  if (!valid) {
    throw new Error('Patch JSON must include a name, params object, and all 6 operator objects.');
  }
  return {
    ...valid,
    id: `opsix-imp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: Date.now(),
  };
}
