import { useLayoutEffect, type ReactNode } from 'react';
import { applyTheme } from './applyTheme';
import { ThemeContext } from './context';
import { defaultTheme } from './themes';
import type { Theme } from './theme';

export function ThemeProvider({
  theme = defaultTheme,
  children,
}: {
  theme?: Theme;
  children: ReactNode;
}) {
  useLayoutEffect(() => applyTheme(theme, document.documentElement), [theme]);
  return <ThemeContext value={theme}>{children}</ThemeContext>;
}
