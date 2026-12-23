import { matchesSignature } from './file-signature';

describe('matchesSignature', () => {
  it('accepts a PNG header', () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    expect(matchesSignature('image/png', png)).toBe(true);
  });

  it('rejects a PNG declared as JPEG', () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    expect(matchesSignature('image/jpeg', png)).toBe(false);
  });

  it('rejects text that contains NUL bytes', () => {
    expect(matchesSignature('text/plain', Buffer.from('hello\0world'))).toBe(false);
  });
});
