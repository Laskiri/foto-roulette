import { getPlayerColor, THEME_IDS } from '@foto-roulette/shared';
import { describe, expect, it } from 'vitest';
import { applyTheme } from './applyTheme';
import { playerColorStyle } from './playerColor';
import { defaultTheme, THEMES } from './themes';

const kebab = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

describe.each(THEME_IDS)('theme %s', (themeId) => {
  const theme = THEMES[themeId];

  it('emits a CSS custom property for every token', () => {
    const element = document.createElement('div');

    applyTheme(theme, element);

    const groups = [
      ['color', theme.colors],
      ['gradient', theme.gradients],
      ['radius', theme.radii],
      ['font', theme.fonts],
      ['space', theme.spacing],
      ['shadow', theme.shadows],
    ] as const;
    // Fails when a token group is added to the theme without being emitted.
    expect(Object.keys(theme)).toHaveLength(groups.length + 2);
    for (const [prefix, tokens] of groups) {
      for (const [name, value] of Object.entries<string>(tokens)) {
        expect(element.style.getPropertyValue(`--${prefix}-${kebab(name)}`), name).toBe(value);
      }
    }
    expect(element.dataset['theme']).toBe(themeId);
  });
});

describe('Neon', () => {
  it('is the default theme and uses the v1 tokens', () => {
    expect(defaultTheme.id).toBe('neon');
    expect(defaultTheme.colors).toMatchObject({
      canvas: '#120E24',
      canvasEnd: '#1E163D',
      surface: '#211844',
      border: '#3D2F73',
      text: '#FFFDF9',
      textSecondary: '#CFC8E8',
      primary: '#FF4D6D',
      highlight: '#FFD166',
      success: '#06D6A0',
      info: '#38BDF8',
      accent: '#A855F7',
    });
  });

  it('takes player colours from the shared palette', () => {
    expect(playerColorStyle(1, 'neon')).toEqual({
      '--player-fill': getPlayerColor(1, 'neon').fill,
      '--player-text': getPlayerColor(1, 'neon').text,
    });
  });
});

const HARD_CODED_COLOR =
  /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b|\b(?:rgba?|hsla?|hwb|oklab|oklch)\(/i;

describe('stylesheets and components', () => {
  const sources = import.meta.glob<string>(
    ['../**/*.{ts,tsx,css}', '!../theme/**', '!../**/*.test.{ts,tsx}'],
    { query: '?raw', import: 'default', eager: true },
  );

  it.each([
    '#fff',
    '#fffa',
    '#FF4D6D',
    '#FF4D6D80',
    'rgb(0 0 0)',
    'rgba(0,0,0,1)',
    'hsl(0 0% 0%)',
    'hwb(0 0% 0%)',
    'oklab(0.5 0 0)',
    'oklch(0.5 0.1 200)',
  ])('are checked for %s', (color) => {
    expect(`color: ${color};`).toMatch(HARD_CODED_COLOR);
  });

  it('never hard-code a colour', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(10);
    for (const [path, source] of Object.entries(sources)) {
      expect(source, path).not.toMatch(HARD_CODED_COLOR);
    }
  });
});
