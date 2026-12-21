import { el } from './studio-utils.ts';

export interface CableColorOption {
  readonly name: string;
  readonly hex: string;
}

export function createCableSwatches(
  colors: readonly CableColorOption[],
  onSelect: (mode: string | 'auto') => void,
  classPrefix = 'cable-swatch',
  containerClass = `${classPrefix}es`,
): HTMLElement {
  const container = el('div', containerClass);
  container.setAttribute('role', 'group');
  container.setAttribute('aria-label', 'New cable color');

  const buttons: HTMLButtonElement[] = [];

  const select = (mode: string | 'auto', activeBtn: HTMLButtonElement): void => {
    onSelect(mode);
    for (const btn of buttons) {
      btn.setAttribute('aria-pressed', btn === activeBtn ? 'true' : 'false');
    }
  };

  const autoBtn = el('button', `${classPrefix} ${classPrefix}--auto`, 'A');
  autoBtn.type = 'button';
  autoBtn.title = 'Auto-cycle cable colors';
  autoBtn.setAttribute('aria-label', 'Auto cable color');
  autoBtn.setAttribute('aria-pressed', 'true');
  autoBtn.addEventListener('click', () => select('auto', autoBtn));
  buttons.push(autoBtn);
  container.appendChild(autoBtn);

  for (const col of colors) {
    const sw = el('button', classPrefix);
    sw.type = 'button';
    sw.style.setProperty('--swatch-color', col.hex);
    sw.title = `${col.name} cable`;
    sw.setAttribute('aria-label', `${col.name} cable color`);
    sw.setAttribute('aria-pressed', 'false');
    sw.addEventListener('click', () => select(col.hex, sw));
    buttons.push(sw);
    container.appendChild(sw);
  }

  return container;
}
