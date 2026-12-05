import type { Theme } from './theme';

/** Exposes every theme colour as a `--color-<name>` CSS custom property on `element`. */
export function applyTheme(theme: Theme, element: HTMLElement): void {
  for (const [name, value] of Object.entries(theme.colors)) {
    element.style.setProperty(`--color-${name}`, value);
  }
}
