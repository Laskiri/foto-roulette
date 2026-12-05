import { describe, expect, it } from 'vitest';
import {
  AVATAR_EMOJIS,
  AvatarEmojiSchema,
  ColorIndexSchema,
  contrastRatio,
  getPlayerColor,
  NEON_CARD_SURFACE,
  PLAYER_COLOR_COUNT,
  PLAYER_PALETTES,
  THEME_IDS,
  WCAG_AA_TEXT_CONTRAST,
} from './identity.js';

describe('contrastRatio', () => {
  it('matches the WCAG reference values', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
    expect(contrastRatio('#777777', '#FFFFFF')).toBeCloseTo(4.48, 2);
  });

  it('rejects anything but #RRGGBB', () => {
    expect(() => contrastRatio('#FFF', '#000000')).toThrow(RangeError);
  });
});

describe.each(THEME_IDS)('%s player palette', (themeId) => {
  const palette = PLAYER_PALETTES[themeId];

  it('has 16 unique fills', () => {
    expect(palette).toHaveLength(PLAYER_COLOR_COUNT);
    expect(new Set(palette.map((color) => color.fill.toUpperCase())).size).toBe(16);
  });

  it.each(palette)('text $text meets WCAG AA on $fill', ({ fill, text }) => {
    expect(contrastRatio(fill, text)).toBeGreaterThanOrEqual(WCAG_AA_TEXT_CONTRAST);
  });
});

describe('neon fills on the card surface', () => {
  // Slots 0-5 are the designer's original tokens and are exempt.
  const added = PLAYER_PALETTES.neon.slice(6).map(({ fill }, i) => ({ slot: i + 6, fill }));

  it.each(added)('slot $slot ($fill) reaches 3:1', ({ fill }) => {
    expect(contrastRatio(fill, NEON_CARD_SURFACE)).toBeGreaterThanOrEqual(3);
  });
});

describe('getPlayerColor', () => {
  it('defaults to the neon theme', () => {
    expect(getPlayerColor(0).fill).toBe('#FF4D6D');
  });

  it('throws outside the palette', () => {
    expect(() => getPlayerColor(16)).toThrow(RangeError);
    expect(ColorIndexSchema.safeParse(16).success).toBe(false);
    expect(ColorIndexSchema.safeParse(-1).success).toBe(false);
  });
});

describe('avatar emojis', () => {
  it('offers at least 16 unique avatars', () => {
    expect(new Set(AVATAR_EMOJIS).size).toBe(AVATAR_EMOJIS.length);
    expect(AVATAR_EMOJIS.length).toBeGreaterThanOrEqual(16);
  });

  it('rejects other strings', () => {
    expect(AvatarEmojiSchema.safeParse('x').success).toBe(false);
  });
});
