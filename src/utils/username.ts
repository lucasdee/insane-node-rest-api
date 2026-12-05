import { ValidateError } from '@tsoa/runtime';

/** The same limits as RegisterRequest.username; the column is VARCHAR(64). */
export const MIN_USERNAME_LENGTH = 3;
export const MAX_USERNAME_LENGTH = 64;

/**
 * Usernames are compared byte for byte (case-sensitive), so one name must always have
 * the same bytes: 'é' as one code point and as 'e' plus a combining accent look alike.
 * Both are stored and looked up in Unicode NFC.
 */
export const normalizeUsername = (username: string) => username.normalize('NFC');

/**
 * Normalizes a username for registration and checks its length again. The DTO checked
 * the name as sent, but NFC can shorten it: 'e' plus a combining accent becomes one 'é'.
 *
 * Throws the same 422 ValidateError, with the same messages, that tsoa raises for the DTO.
 */
export const normalizeNewUsername = (username: string): string => {
  const normalized = normalizeUsername(username);
  const message =
    normalized.length < MIN_USERNAME_LENGTH
      ? `Please provide a username that is at least ${MIN_USERNAME_LENGTH} characters long`
      : normalized.length > MAX_USERNAME_LENGTH
        ? `Please provide a username that is at most ${MAX_USERNAME_LENGTH} characters long`
        : undefined;
  if (message) {
    throw new ValidateError({ 'body.username': { message } }, 'Validation failed');
  }
  return normalized;
};
