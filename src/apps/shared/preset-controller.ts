import { createSavePatchDialog, type SavePatchDialogOptions } from './save-patch-dialog.ts';
import { downloadJsonFile, el, slugify } from './studio-utils.ts';

export interface BasePreset {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly description: string;
  readonly patchTip?: string;
}

export type ParsePatchResult<TPreset> =
  | { ok: true; preset: TPreset }
  | { ok: false; error: string };

export interface PresetControllerUi {
  readonly infoBarClass?: string;
  readonly groupClass?: string;
  readonly labelClass?: string;
  readonly selectClass?: string;
  readonly buttonClass?: string;
  readonly hiddenClass?: string;
  readonly textPrimaryVar?: string;
  readonly textAccentVar?: string;
  readonly fontMonoVar?: string;
}

export interface PresetControllerConfig<TPreset extends BasePreset> {
  factoryPresets: readonly TPreset[];
  factoryGroupLabel: string;
  fileExtension: string;
  defaultExportName: string;
  defaultExportDescription: string;
  selectId: string;
  importInputId: string;
  idPrefix?: string;
  ui?: PresetControllerUi;
  saveDialog: Omit<SavePatchDialogOptions, 'onSave'>;
  loadUserPatches: () => TPreset[];
  saveUserPatch: (patch: TPreset) => TPreset[];
  deleteUserPatch: (id: string) => TPreset[];
  serializePatch: (patch: TPreset) => string;
  parsePatchJson: (json: string) => ParsePatchResult<TPreset>;
  createUserPreset: (meta: {
    id: string;
    name: string;
    category: string;
    description: string;
    patchTip: string;
  }) => TPreset;
  createSnapshotPreset: (active: TPreset | undefined) => TPreset;
  onApplyPreset: (preset: TPreset) => void;
  onAnnounce: (msg: string) => void;
}

export interface PresetController<TPreset extends BasePreset> {
  readonly group: HTMLElement;
  readonly infoBar: HTMLElement;
  readonly saveDialog: HTMLDialogElement;
  getActivePresetId(): string;
  getAllPresets(): TPreset[];
  applyPreset(preset: TPreset): void;
  rebuildSelect(): void;
  step(delta: number): void;
  initialize(): void;
}

export function createPresetController<TPreset extends BasePreset>(
  config: PresetControllerConfig<TPreset>,
): PresetController<TPreset> {
  const ui = config.ui;
  const infoBarClass = ui?.infoBarClass ?? 'topbar';
  const groupClass = ui?.groupClass ?? 'topbar__group';
  const labelClass = ui?.labelClass ?? 'topbar__label';
  const selectClass = ui?.selectClass ?? 'tb-select';
  const buttonClass = ui?.buttonClass ?? 'tb-btn';
  const hiddenClass = ui?.hiddenClass ?? 'visually-hidden';
  const textPrimaryVar = ui?.textPrimaryVar ?? 'var(--text-primary)';
  const textAccentVar = ui?.textAccentVar ?? 'var(--text-accent)';
  const fontMonoVar = ui?.fontMonoVar ?? 'var(--font-mono)';
  const idPrefix = config.idPrefix ?? 'user';

  let userPatches: TPreset[] = config.loadUserPatches();
  let activePresetId = config.factoryPresets[0]?.id ?? 'init';

  const getAllPresets = (): TPreset[] => [...config.factoryPresets, ...userPatches];

  // --- Info Strip ---
  const infoBar = el('div', infoBarClass);
  infoBar.style.paddingBlock = '5px';
  infoBar.style.gap = '8px 16px';
  infoBar.style.fontSize = '0.72rem';
  const catBadge = el('span', labelClass);
  const descEl = el('span');
  descEl.style.color = textPrimaryVar;
  const tipEl = el('span');
  tipEl.style.color = textAccentVar;
  tipEl.style.fontFamily = fontMonoVar;
  tipEl.style.marginInlineStart = 'auto';
  infoBar.append(catBadge, descEl, tipEl);

  // --- Toolbar Controls ---
  const group = el('div', groupClass);
  const label = el('label', labelClass, 'PATCH');
  label.htmlFor = config.selectId;

  const select = el('select', selectClass);
  select.id = config.selectId;
  select.addEventListener('change', () => {
    const found = getAllPresets().find((p) => p.id === select.value);
    if (found) applyPreset(found);
  });

  const rebuildSelect = (): void => {
    select.innerHTML = '';
    const factoryGroup = document.createElement('optgroup');
    factoryGroup.label = config.factoryGroupLabel;
    for (const p of config.factoryPresets) {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      factoryGroup.appendChild(opt);
    }
    select.appendChild(factoryGroup);

    if (userPatches.length > 0) {
      const userGroup = document.createElement('optgroup');
      userGroup.label = `User Patches (${userPatches.length})`;
      for (const p of userPatches) {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.name;
        userGroup.appendChild(opt);
      }
      select.appendChild(userGroup);
    }

    select.value = activePresetId;
    deleteBtn.hidden = !userPatches.some((p) => p.id === activePresetId);
  };

  const applyPreset = (preset: TPreset): void => {
    activePresetId = preset.id;
    config.onApplyPreset(preset);
    catBadge.textContent = preset.category;
    descEl.textContent = `${preset.name} — ${preset.description}`;
    const tip = preset.patchTip?.trim() ?? '';
    tipEl.textContent = tip ? `TIP: ${tip}` : '';
    tipEl.hidden = !tip;
    select.value = preset.id;
    deleteBtn.hidden = !userPatches.some((p) => p.id === preset.id);
    config.onAnnounce(`Loaded patch ${preset.name}`);
  };

  const step = (delta: number): void => {
    const all = getAllPresets();
    if (all.length === 0) return;
    const idx = Math.max(0, all.findIndex((p) => p.id === activePresetId));
    const next = all[(idx + delta + all.length) % all.length];
    if (next) applyPreset(next);
  };

  const prevBtn = el('button', buttonClass, '◀');
  prevBtn.type = 'button';
  prevBtn.setAttribute('aria-label', 'Previous patch');
  prevBtn.addEventListener('click', () => step(-1));

  const nextBtn = el('button', buttonClass, '▶');
  nextBtn.type = 'button';
  nextBtn.setAttribute('aria-label', 'Next patch');
  nextBtn.addEventListener('click', () => step(1));

  const saveDialogHandle = createSavePatchDialog({
    ...config.saveDialog,
    onSave: ({ name, notes }) => {
      const patch = config.createUserPreset({
        id: `${idPrefix}-${slugify(name)}-${Date.now().toString(36)}`,
        name,
        category: 'User Patch',
        description: notes || config.defaultExportDescription,
        patchTip: '',
      });
      userPatches = config.saveUserPatch(patch);
      activePresetId = patch.id;
      rebuildSelect();
      applyPreset(patch);
    },
  });

  const saveBtn = el('button', buttonClass, 'SAVE');
  saveBtn.type = 'button';
  saveBtn.addEventListener('click', () => saveDialogHandle.open());

  const deleteBtn = el('button', buttonClass, 'DEL');
  deleteBtn.type = 'button';
  deleteBtn.hidden = true;
  deleteBtn.setAttribute('aria-label', 'Delete selected user patch');
  deleteBtn.addEventListener('click', () => {
    userPatches = config.deleteUserPatch(activePresetId);
    const fallback = config.factoryPresets[0];
    rebuildSelect();
    if (fallback) applyPreset(fallback);
    config.onAnnounce('User patch deleted');
  });

  const exportBtn = el('button', buttonClass, 'EXPORT');
  exportBtn.type = 'button';
  exportBtn.title = 'Download current patch as JSON';
  exportBtn.addEventListener('click', () => {
    const active = getAllPresets().find((p) => p.id === activePresetId);
    const snapshot = config.createSnapshotPreset(active);
    downloadJsonFile(
      `${slugify(snapshot.name || config.defaultExportName)}${config.fileExtension}`,
      config.serializePatch(snapshot),
    );
    config.onAnnounce('Patch exported as JSON');
  });

  const importInput = el('input', hiddenClass);
  importInput.type = 'file';
  importInput.accept = '.json,application/json';
  importInput.id = config.importInputId;

  const importBtn = el('button', buttonClass, 'IMPORT');
  importBtn.type = 'button';
  importBtn.title = 'Import a JSON patch file';
  importBtn.addEventListener('click', () => importInput.click());

  importInput.addEventListener('change', () => {
    const file = importInput.files?.[0];
    if (!file) return;
    void file.text().then((text) => {
      const parsed = config.parsePatchJson(text);
      importInput.value = '';
      if (!parsed.ok) {
        config.onAnnounce(`Import failed: ${parsed.error}`);
        tipEl.textContent = `IMPORT ERROR: ${parsed.error}`;
        tipEl.hidden = false;
        return;
      }
      userPatches = config.saveUserPatch(parsed.preset);
      activePresetId = parsed.preset.id;
      rebuildSelect();
      applyPreset(parsed.preset);
    });
  });

  group.append(
    label,
    prevBtn,
    select,
    nextBtn,
    saveBtn,
    deleteBtn,
    exportBtn,
    importBtn,
    importInput,
  );

  return {
    group,
    infoBar,
    saveDialog: saveDialogHandle.dialog,
    getActivePresetId: () => activePresetId,
    getAllPresets,
    applyPreset,
    rebuildSelect,
    step,
    initialize(): void {
      rebuildSelect();
      const first = config.factoryPresets[0];
      if (first) applyPreset(first);
    },
  };
}
