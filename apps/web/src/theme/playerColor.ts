import { getPlayerColor, type ColorIndex, type ThemeId } from '@foto-roulette/shared';
import type { CSSProperties } from 'react';
import { useTheme } from './context';

/** Defines `--player-fill` and `--player-text` for an element and its children. */
export function playerColorStyle(colorIndex: ColorIndex, themeId: ThemeId): CSSProperties {
  const { fill, text } = getPlayerColor(colorIndex, themeId);
  return { '--player-fill': fill, '--player-text': text } as CSSProperties;
}

export function usePlayerColorStyle(colorIndex: ColorIndex): CSSProperties {
  return playerColorStyle(colorIndex, useTheme().id);
}
