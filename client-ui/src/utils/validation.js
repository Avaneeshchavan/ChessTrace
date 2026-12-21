export function validatePassword(password) {
  if (typeof password !== 'string' || [...password].length < 15) {
    return { valid: false, message: 'Use a password of at least 15 characters.' };
  }
  if (new TextEncoder().encode(password).length > 72) {
    return { valid: false, message: 'Password must be at most 72 UTF-8 bytes.' };
  }
  return { valid: true };
}
