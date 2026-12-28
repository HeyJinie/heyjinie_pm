import { PASSWORD_MIN_LENGTH, passwordSchema } from '@hey/shared-validation';
import { generateTemporaryPassword } from './temporary-password';

describe('generateTemporaryPassword', () => {
  it('returns a password that meets the policy and is unique across calls', () => {
    const first = generateTemporaryPassword();
    const second = generateTemporaryPassword();
    expect(first.length).toBeGreaterThanOrEqual(PASSWORD_MIN_LENGTH);
    expect(passwordSchema.parse(first)).toBe(first);
    expect(second).not.toBe(first);
  });
});
