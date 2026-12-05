import { describe, expect, it } from 'vitest';
import { skippedFilesMessage } from './messages';

describe('skippedFilesMessage', () => {
  it('uses the singular for one file', () => {
    expect(skippedFilesMessage(1)).toBe('1 fil kunne ikke indlæses og blev sprunget over');
  });

  it('uses the plural for several files', () => {
    expect(skippedFilesMessage(3)).toBe('3 filer kunne ikke indlæses og blev sprunget over');
  });
});
