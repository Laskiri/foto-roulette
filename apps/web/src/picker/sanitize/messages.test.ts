import { describe, expect, it } from 'vitest';
import { skippedFilesMessage } from './messages';

describe('skippedFilesMessage', () => {
  it('uses the singular for one file', () => {
    expect(skippedFilesMessage(1)).toBe('1 fil kunne ikke indlæses og blev sprunget over');
  });

  it.each([0, 3])('uses the plural for %i files', (count) => {
    expect(skippedFilesMessage(count)).toBe(
      `${count} filer kunne ikke indlæses og blev sprunget over`,
    );
  });
});
