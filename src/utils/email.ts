import { ValidateError } from '@tsoa/runtime';

/** The same limit as RegisterRequest.email; the column is VARCHAR(128). */
export const MAX_EMAIL_LENGTH = 128;

/**
 * The users table compares bytes (utf8mb4_bin), so an email address must always be stored
 * with the same bytes for its uniqueness to ignore case: lowercased, in Unicode NFC.
 */
export const normalizeEmail = (email: string) => email.normalize('NFC').toLowerCase();

/**
 * Normalizes an email address for registration and checks its length again. The DTO checked
 * the address as sent, but lowercasing can lengthen it: 'İ' becomes 'i' plus a combining dot.
 *
 * Throws the same 422 ValidateError, with the same message, that tsoa raises for the DTO.
 */
export const normalizeNewEmail = (email: string): string => {
  const normalized = normalizeEmail(email);
  if (normalized.length > MAX_EMAIL_LENGTH) {
    throw new ValidateError(
      {
        'body.email': {
          message: `Please provide an email address that is at most ${MAX_EMAIL_LENGTH} characters long`,
        },
      },
      'Validation failed',
    );
  }
  return normalized;
};
