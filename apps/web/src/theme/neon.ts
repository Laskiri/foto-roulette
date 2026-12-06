import type { Theme } from './theme';

/** The v1 Neon design, the default theme. */
export const neon: Theme = {
  id: 'neon',
  colorScheme: 'dark',
  colors: {
    canvas: '#120E24',
    canvasEnd: '#1E163D',
    surface: '#211844',
    surfaceInset: '#130E27',
    border: '#3D2F73',
    borderStrong: '#4D3D88',
    text: '#FFFDF9',
    textSecondary: '#CFC8E8',
    textMuted: '#A99FD4',
    primary: '#FF4D6D',
    primarySoft: 'rgb(255 77 109 / 22%)',
    highlight: '#FFD166',
    highlightSoft: 'rgb(255 209 102 / 16%)',
    success: '#06D6A0',
    successSoft: 'rgb(6 214 160 / 14%)',
    successText: '#6EE7B7',
    info: '#38BDF8',
    accent: '#A855F7',
    onPrimary: '#FFFDF9',
    onHighlight: '#120E24',
  },
  gradients: {
    canvas: 'linear-gradient(180deg, #120E24 0%, #1E163D 100%)',
    primary: 'linear-gradient(90deg, #FF4D6D 0%, #A855F7 100%)',
    highlight: 'linear-gradient(90deg, #FFD166 0%, #F59E0B 100%)',
    success: 'linear-gradient(90deg, #06D6A0 0%, #10B981 100%)',
    timer: 'linear-gradient(90deg, #FFD166 0%, #F97316 55%, #FF4D6D 100%)',
  },
  radii: {
    sm: '10px',
    input: '13px',
    md: '14px',
    button: '16px',
    card: '22px',
    pill: '999px',
  },
  fonts: {
    // System fonts only: loading a web font would call a third party from a private party game.
    body: '"Noto Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
    mono: '"DejaVu Sans Mono", "Liberation Mono", ui-monospace, Menlo, monospace',
  },
  spacing: {
    xs: '4px',
    sm: '8px',
    md: '12px',
    lg: '16px',
    xl: '24px',
    xxl: '32px',
  },
  shadows: {
    card: '0 12px 32px rgb(0 0 0 / 35%)',
    glow: '0 0 24px rgb(168 85 247 / 45%)',
  },
};
