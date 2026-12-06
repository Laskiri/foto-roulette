import { DEFAULT_THEME_ID, type ThemeId } from '@foto-roulette/shared';
import { neon } from './neon';
import type { Theme } from './theme';

/** Every theme id of the shared contract needs an entry here. */
export const THEMES: Readonly<Record<ThemeId, Theme>> = { neon };

export const defaultTheme: Theme = THEMES[DEFAULT_THEME_ID];
