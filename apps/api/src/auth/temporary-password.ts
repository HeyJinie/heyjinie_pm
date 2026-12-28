import { randomInt } from 'node:crypto';

/** Unambiguous characters so an admin can read the password aloud. */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

/** Temporary password an admin can share. Meets the 12-character policy. */
export function generateTemporaryPassword(length = 14): string {
  let value = '';
  for (let index = 0; index < length; index += 1) {
    value += ALPHABET[randomInt(ALPHABET.length)];
  }
  return value;
}
