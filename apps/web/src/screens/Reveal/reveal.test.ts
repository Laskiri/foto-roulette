import { describe, expect, it } from 'vitest';
import { formatSeconds, possessive } from './reveal';

describe('possessive', () => {
  it.each([
    ['Mikkel', 'Mikkels'],
    ['Sofie', 'Sofies'],
    ['Mads', "Mads'"],
    ['Lars', "Lars'"],
  ])('turns %s into %s', (name, expected) => {
    expect(possessive(name)).toBe(expected);
  });
});

describe('formatSeconds', () => {
  it('uses a decimal comma and one decimal', () => {
    expect(formatSeconds(1600)).toBe('1,6');
    expect(formatSeconds(1000)).toBe('1,0');
  });
});
