// Player colour palette and emoji avatars.
import { z } from 'zod';

/** Theme ids. Natural Nordic (#62) is added here and in `PLAYER_PALETTES`. */
export const THEME_IDS = ['neon'] as const;
export const ThemeIdSchema = z.enum(THEME_IDS);
export type ThemeId = z.infer<typeof ThemeIdSchema>;
export const DEFAULT_THEME_ID: ThemeId = 'neon';

export const PLAYER_COLOR_COUNT = 16;

/** A player's colour slot. The index is theme independent; the theme decides the actual colours. */
export const ColorIndexSchema = z
  .int()
  .min(0)
  .max(PLAYER_COLOR_COUNT - 1);
export type ColorIndex = z.infer<typeof ColorIndexSchema>;

export interface PlayerColor {
  fill: string;
  /** Text colour on `fill`; meets WCAG AA. */
  text: string;
  border?: string;
  accent?: string;
}

const NEON_LIGHT_TEXT = '#FFFDF9';
const NEON_DARK_TEXT = '#120E24';

/** Background of cards in the Neon theme. */
export const NEON_CARD_SURFACE = '#211844';

/** One entry per colour index, per theme. */
export const PLAYER_PALETTES: Readonly<Record<ThemeId, readonly PlayerColor[]>> = {
  neon: [
    { fill: '#FF4D6D', text: NEON_DARK_TEXT },
    { fill: '#2563EB', text: NEON_LIGHT_TEXT },
    { fill: '#059669', text: NEON_DARK_TEXT },
    { fill: '#9333EA', text: NEON_LIGHT_TEXT },
    { fill: '#D97706', text: NEON_DARK_TEXT },
    { fill: '#0284C7', text: NEON_DARK_TEXT },
    { fill: '#FFD166', text: NEON_DARK_TEXT },
    { fill: '#06D6A0', text: NEON_DARK_TEXT },
    { fill: '#38BDF8', text: NEON_DARK_TEXT },
    { fill: '#F044C8', text: NEON_DARK_TEXT },
    { fill: '#C42092', text: NEON_LIGHT_TEXT },
    { fill: '#A3E635', text: NEON_DARK_TEXT },
    { fill: '#F9A8D4', text: NEON_DARK_TEXT },
    { fill: '#C084FC', text: NEON_DARK_TEXT },
    { fill: '#D42424', text: NEON_LIGHT_TEXT },
    { fill: '#A5F3FC', text: NEON_DARK_TEXT },
  ],
};

/** Colours for a colour index in a theme. Throws a `RangeError` for an index outside the palette. */
export function getPlayerColor(
  colorIndex: ColorIndex,
  themeId: ThemeId = DEFAULT_THEME_ID,
): PlayerColor {
  const color = PLAYER_PALETTES[themeId][colorIndex];
  if (!color) throw new RangeError(`No player colour at index ${colorIndex}`);
  return color;
}

export const AVATAR_EMOJIS = [
  '🦊',
  '🐼',
  '🐸',
  '🦄',
  '🐙',
  '🦁',
  '🐯',
  '🐨',
  '🐵',
  '🐧',
  '🐷',
  '🐰',
  '🐺',
  '🦉',
  '🐲',
  '🦋',
  '🐢',
  '🐬',
  '🌵',
  '🍕',
  '🚀',
  '👻',
  '🤖',
  '👽',
] as const;
export const AvatarEmojiSchema = z.enum(AVATAR_EMOJIS);
export type AvatarEmoji = z.infer<typeof AvatarEmojiSchema>;

/** Minimum contrast ratio for normal-size text under WCAG 2.x level AA. */
export const WCAG_AA_TEXT_CONTRAST = 4.5;

function relativeLuminance(hex: string): number {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) throw new RangeError(`Expected a #RRGGBB colour, got "${hex}"`);
  const [r = 0, g = 0, b = 0] = match.slice(1).map((channel) => {
    const value = parseInt(channel, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio (1 to 21) between two `#RRGGBB` colours. */
export function contrastRatio(first: string, second: string): number {
  const a = relativeLuminance(first);
  const b = relativeLuminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
