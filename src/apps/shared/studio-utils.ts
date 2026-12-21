export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function slugify(name: string, fallback = 'user-patch'): string {
  const clean = name
    .toLowerCase()
    .trim()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-+|-+$/g, '');
  return clean || fallback;
}

export interface ThemeStore<T extends string> {
  read(): T;
  save(theme: T): void;
}

export function createThemeStore<T extends string>(
  storageKey: string,
  validThemes: readonly T[],
  defaultTheme: T,
): ThemeStore<T> {
  const validSet = new Set<string>(validThemes);
  return {
    read(): T {
      try {
        const raw = localStorage.getItem(storageKey);
        if (raw && validSet.has(raw)) return raw as T;
      } catch {
        // Ignore storage restriction.
      }
      return defaultTheme;
    },
    save(theme: T): void {
      try {
        localStorage.setItem(storageKey, theme);
      } catch {
        // Ignore storage restriction.
      }
    },
  };
}

export interface Announcer {
  readonly element: HTMLElement;
  announce(msg: string): void;
}

export function createAnnouncer(className = 'visually-hidden'): Announcer {
  const element = el('div', className);
  element.setAttribute('role', 'status');
  element.setAttribute('aria-live', 'polite');

  return {
    element,
    announce(msg: string): void {
      element.textContent = '';
      requestAnimationFrame(() => {
        element.textContent = msg;
      });
    },
  };
}

export function downloadJsonFile(filename: string, json: string): void {
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
