import { describe, it, expect } from 'vitest';
import { ValidateError } from '@tsoa/runtime';
import { MAX_EMAIL_LENGTH, normalizeEmail, normalizeNewEmail } from '../../utils/email';

/** LATIN CAPITAL LETTER I WITH DOT ABOVE: lowercases to 'i' plus a combining dot, two code points. */
const DOTTED_I = '\u0130';

describe('normalizeEmail', () => {
  it('lowercases the address', () => {
    expect(normalizeEmail('Alice@Example.COM')).toBe('alice@example.com');
  });

  it('composes accents into Unicode NFC, so both encodings are one address', () => {
    expect(normalizeEmail('Ze\u0301@example.com')).toBe('z\u00e9@example.com');
    expect(normalizeEmail('Z\u00c9@example.com')).toBe('z\u00e9@example.com');
  });
});

describe('normalizeNewEmail', () => {
  const domain = '@example.com';

  it('returns the normalized address when it fits', () => {
    const local = 'A'.repeat(MAX_EMAIL_LENGTH - domain.length);
    expect(normalizeNewEmail(local + domain)).toBe(local.toLowerCase() + domain);
  });

  it('rejects an address that lowercasing makes too long, like the DTO does', () => {
    const email = DOTTED_I + 'a'.repeat(MAX_EMAIL_LENGTH - domain.length - 1) + domain;
    expect(email).toHaveLength(MAX_EMAIL_LENGTH);

    let error: unknown;
    try {
      normalizeNewEmail(email);
    } catch (err) {
      error = err;
    }
    expect(error).toBeInstanceOf(ValidateError);
    expect((error as ValidateError).fields).toEqual({
      'body.email': {
        message: `Please provide an email address that is at most ${MAX_EMAIL_LENGTH} characters long`,
      },
    });
  });
});
