import { describe, expect, it } from 'vitest';
import { computeTargetSize } from './resize';

describe('computeTargetSize', () => {
  it.each([
    ['landscape', { width: 4032, height: 3024 }, { width: 1280, height: 960 }],
    ['portrait', { width: 3024, height: 4032 }, { width: 960, height: 1280 }],
    ['square', { width: 3000, height: 3000 }, { width: 1280, height: 1280 }],
    ['already small', { width: 800, height: 600 }, { width: 800, height: 600 }],
    ['exactly 1280', { width: 1280, height: 720 }, { width: 1280, height: 720 }],
    ['just over 1280', { width: 1281, height: 1281 }, { width: 1280, height: 1280 }],
    ['rounded', { width: 1920, height: 1081 }, { width: 1280, height: 721 }],
    ['extreme panorama', { width: 20000, height: 4 }, { width: 1280, height: 1 }],
    ['extreme vertical panorama', { width: 4, height: 20000 }, { width: 1, height: 1280 }],
  ])('handles %s images', (_label, source, expected) => {
    expect(computeTargetSize(source)).toEqual(expected);
  });

  it('accepts another maximum side', () => {
    expect(computeTargetSize({ width: 400, height: 200 }, 100)).toEqual({ width: 100, height: 50 });
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('rejects a side of %s', (side) => {
    expect(() => computeTargetSize({ width: side, height: 100 })).toThrow(RangeError);
  });
});
