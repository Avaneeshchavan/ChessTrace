const MIN_PASSWORD = 15;
const MAX_BCRYPT_BYTES = 72;

function newPasswordError(password) {
  if (typeof password !== 'string' || [...password].length < MIN_PASSWORD) {
    return 'Use a password of at least 15 characters.';
  }
  if (Buffer.byteLength(password, 'utf8') > MAX_BCRYPT_BYTES) {
    return 'Password must be at most 72 UTF-8 bytes.';
  }
  return null;
}

function credentialsError(email, password, registering = false) {
  if (typeof email !== 'string' || email.length > (registering ? 254 : 1024) || !email.trim() || (registering && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))) {
    return 'Enter a valid email address.';
  }
  // Existing passwords remain usable, including older bcrypt inputs.
  if (typeof password !== 'string' || !password || Buffer.byteLength(password, 'utf8') > 4096) {
    return 'Enter your password.';
  }
  return null;
}

module.exports = { newPasswordError, credentialsError };
