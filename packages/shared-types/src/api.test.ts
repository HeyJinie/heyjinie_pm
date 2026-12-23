import { describe, expect, it } from 'vitest';
import { ERROR_CODES } from './api';

describe('ERROR_CODES', () => {
  it('maps every key to an identical value so codes stay greppable', () => {
    for (const [key, value] of Object.entries(ERROR_CODES)) {
      expect(value).toBe(key);
    }
  });
});
