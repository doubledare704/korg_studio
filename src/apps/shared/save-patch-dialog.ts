import { el } from './studio-utils.ts';

export interface SavePatchDialogCssVars {
  readonly borderStrong?: string;
  readonly bgRecess?: string;
  readonly textPrimary?: string;
}

export interface SavePatchDialogOptions {
  dialogClass: string;
  title: string;
  titleId: string;
  nameInputId: string;
  notesInputId: string;
  namePlaceholder: string;
  notesPlaceholder: string;
  buttonClass?: string;
  confirmButtonClass?: string;
  cssVars?: SavePatchDialogCssVars;
  onSave: (entry: { name: string; notes: string }) => void;
}

export interface SavePatchDialogHandle {
  readonly dialog: HTMLDialogElement;
  open(): void;
}

export function createSavePatchDialog(options: SavePatchDialogOptions): SavePatchDialogHandle {
  const btnClass = options.buttonClass ?? 'tb-btn';
  const confirmClass = options.confirmButtonClass ?? 'tb-btn tb-btn--power';
  const borderStrong = options.cssVars?.borderStrong ?? 'var(--border-strong)';
  const bgRecess = options.cssVars?.bgRecess ?? 'var(--bg-recess)';
  const textPrimary = options.cssVars?.textPrimary ?? 'var(--text-primary)';

  const dialog = el('dialog', options.dialogClass);
  dialog.style.maxInlineSize = '420px';
  dialog.setAttribute('aria-labelledby', options.titleId);

  const form = el('form');
  form.method = 'dialog';
  form.style.display = 'flex';
  form.style.flexDirection = 'column';
  form.style.gap = '12px';
  form.style.padding = '18px';

  const title = el('h2', undefined, options.title);
  title.id = options.titleId;
  title.style.margin = '0';
  title.style.fontSize = '1rem';

  const nameLabel = el('label', undefined, 'Patch name');
  nameLabel.htmlFor = options.nameInputId;
  nameLabel.style.fontSize = '0.8rem';

  const nameInput = el('input');
  nameInput.id = options.nameInputId;
  nameInput.type = 'text';
  nameInput.required = true;
  nameInput.maxLength = 60;
  nameInput.placeholder = options.namePlaceholder;
  nameInput.style.padding = '7px 10px';
  nameInput.style.borderRadius = '4px';
  nameInput.style.border = `1px solid ${borderStrong}`;
  nameInput.style.background = bgRecess;
  nameInput.style.color = textPrimary;

  const notesLabel = el('label', undefined, 'Notes (optional)');
  notesLabel.htmlFor = options.notesInputId;
  notesLabel.style.fontSize = '0.8rem';

  const notesInput = el('input');
  notesInput.id = options.notesInputId;
  notesInput.type = 'text';
  notesInput.maxLength = 140;
  notesInput.placeholder = options.notesPlaceholder;
  notesInput.style.padding = '7px 10px';
  notesInput.style.borderRadius = '4px';
  notesInput.style.border = `1px solid ${borderStrong}`;
  notesInput.style.background = bgRecess;
  notesInput.style.color = textPrimary;

  const actions = el('div');
  actions.style.display = 'flex';
  actions.style.justifyContent = 'flex-end';
  actions.style.gap = '8px';

  const cancelBtn = el('button', btnClass, 'Cancel');
  cancelBtn.type = 'button';
  cancelBtn.addEventListener('click', () => dialog.close());

  const confirmBtn = el('button', confirmClass, 'Save Patch');
  confirmBtn.type = 'submit';
  confirmBtn.setAttribute('aria-pressed', 'true');

  actions.append(cancelBtn, confirmBtn);
  form.append(title, nameLabel, nameInput, notesLabel, notesInput, actions);
  dialog.appendChild(form);

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const name = nameInput.value.trim();
    if (!name) return;
    options.onSave({ name, notes: notesInput.value.trim() });
    dialog.close();
  });

  return {
    dialog,
    open(): void {
      nameInput.value = '';
      notesInput.value = '';
      dialog.showModal();
      nameInput.focus();
    },
  };
}
