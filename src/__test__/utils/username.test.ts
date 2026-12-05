import { describe, it, expect } from 'vitest';
import { ValidateError } from '@tsoa/runtime';
import { normalizeNewUsername, normalizeUsername } from '../../utils/username';

/** 'e' followed by a combining acute accent: one 'é' (U+00E9) in NFC. */
const E_ACUTE_NFD = 'é';
/** DEVANAGARI LETTER QA: excluded from composition, so NFC splits it into two code points. */
const QA = 'क़';

const errorFor = (username: string) => {
  try {
    normalizeNewUsername(username);
  } catch (err) {
    expect(err).toBeInstanceOf(ValidateError);
    return (err as ValidateError).fields;
  }
  throw new Error(`${JSON.stringify(username)} was accepted`);
};

describe('normalizeUsername', () => {
  it('returns the name in Unicode NFC', () => {
    expect(normalizeUsername(`Ren${E_ACUTE_NFD}`)).toBe('René');
    expect(normalizeUsername('alice')).toBe('alice');
  });
});

describe('normalizeNewUsername', () => {
  it.each([
    ['3 characters', 'abc'],
    ['64 characters', 'a'.repeat(64)],
    ['3 characters after NFC', `ab${E_ACUTE_NFD}`],
    ['64 characters after NFC', `${QA.repeat(32)}`],
  ])('accepts %s and returns the NFC form', (_label, username) => {
    expect(normalizeNewUsername(username)).toBe(username.normalize('NFC'));
  });

  it('rejects a name that NFC shortens below 3 characters', () => {
    // 4 characters as sent, so the DTO let it through; 'éé' after NFC.
    expect(errorFor(E_ACUTE_NFD.repeat(2))).toEqual({
      'body.username': { message: 'Please provide a username that is at least 3 characters long' },
    });
  });

  it('rejects a name that NFC lengthens beyond 64 characters', () => {
    // 33 characters as sent; 66 after NFC.
    expect(errorFor(QA.repeat(33))).toEqual({
      'body.username': { message: 'Please provide a username that is at most 64 characters long' },
    });
  });
});
