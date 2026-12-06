import { createContext, useContext } from 'react';
import { defaultTheme } from './themes';
import type { Theme } from './theme';

export const ThemeContext = createContext<Theme>(defaultTheme);

/** The active theme. Style with `var(--…)`; this is for what CSS cannot express, like its id. */
export function useTheme(): Theme {
  return useContext(ThemeContext);
}
