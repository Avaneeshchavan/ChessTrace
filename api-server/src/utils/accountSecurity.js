const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');

function issueSession(user) {
  return jwt.sign({ id: user.id, email: user.email, sv: user.sessionVersion ?? 0 },
    process.env.JWT_SECRET, { expiresIn: '7d', algorithm: 'HS256' });
}

function publicUser(user) {
  return { id: user.id, email: user.email, displayName: user.displayName };
}

// A 128-bit random recovery code is shown once. Store only its digest.
function generateRecoveryCode() {
  return crypto.randomBytes(16).toString('hex').match(/.{8}/g).join('-').toUpperCase();
}

function recoveryDigest(code) {
  if (typeof code !== 'string' || code.length > 64) return null;
  const normalized = code.trim().replace(/-/g, '').toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(normalized)) return null;
  return crypto.createHash('sha256').update(normalized, 'ascii').digest('hex');
}

function recoveryMatches(expected, supplied) {
  if (!expected || !supplied || expected.length !== supplied.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected, 'ascii'), Buffer.from(supplied, 'ascii'));
}

module.exports = { issueSession, publicUser, generateRecoveryCode, recoveryDigest, recoveryMatches };
