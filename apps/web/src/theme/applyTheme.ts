import type { Theme } from './theme';

/** Token groups and the prefix of their CSS custom properties. */
const PREFIXES = {
  colors: 'color',
  gradients: 'gradient',
  radii: 'radius',
  fonts: 'font',
  spacing: 'space',
  shadows: 'shadow',
} as const satisfies Partial<Record<keyof Theme, string>>;

function kebabCase(name: string): string {
  return name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

/** Every token of `theme` as a CSS custom property, e.g. `colors.textMuted` → `--color-text-muted`. */
export function themeVariables(theme: Theme): Record<string, string> {
  const variables: Record<string, string> = {};
  for (const group of Object.keys(PREFIXES) as (keyof typeof PREFIXES)[]) {
    for (const [name, value] of Object.entries<string>(theme[group])) {
      variables[`--${PREFIXES[group]}-${kebabCase(name)}`] = value;
    }
  }
  return variables;
}

/** Sets the theme's custom properties on `element`, normally `:root`. */
export function applyTheme(theme: Theme, element: HTMLElement): void {
  for (const [name, value] of Object.entries(themeVariables(theme))) {
    element.style.setProperty(name, value);
  }
  element.style.setProperty('color-scheme', theme.colorScheme);
  element.dataset['theme'] = theme.id;
}
