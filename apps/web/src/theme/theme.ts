import type { ThemeId } from '@foto-roulette/shared';

/**
 * Design tokens. Token names are semantic, so that another theme (Natural Nordic, #62) only has to
 * supply new values. Every token becomes a CSS custom property, see `themeVariables`.
 */
export interface Theme {
  id: ThemeId;
  colorScheme: 'dark' | 'light';
  colors: {
    canvas: string;
    canvasEnd: string;
    surface: string;
    /** Wells inside a surface: inputs and code boxes. */
    surfaceInset: string;
    border: string;
    borderStrong: string;
    text: string;
    textSecondary: string;
    textMuted: string;
    /** Calls to action, urgency and delete. */
    primary: string;
    primarySoft: string;
    /** Room codes, winners and the timer. */
    highlight: string;
    highlightSoft: string;
    /** Correct, ready, planted and privacy. */
    success: string;
    successSoft: string;
    successText: string;
    info: string;
    accent: string;
    /** Text on `gradients.primary`. */
    onPrimary: string;
    /** Text on `highlight` and `success`. */
    onHighlight: string;
  };
  gradients: {
    canvas: string;
    primary: string;
    highlight: string;
    success: string;
    timer: string;
  };
  radii: {
    sm: string;
    input: string;
    md: string;
    button: string;
    card: string;
    pill: string;
  };
  fonts: {
    body: string;
    mono: string;
  };
  spacing: {
    xs: string;
    sm: string;
    md: string;
    lg: string;
    xl: string;
    xxl: string;
  };
  shadows: {
    card: string;
    glow: string;
  };
}
