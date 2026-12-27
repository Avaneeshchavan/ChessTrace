const express = require('express');
const bcrypt = require('bcrypt');
const prisma = require('../db');
const { issueSession, publicUser, recoveryDigest, recoveryMatches } = require('../utils/accountSecurity');
const { rateLimit, emailIdentity } = require('../middleware/rateLimit');
const { credentialsError, newPasswordError } = require('../utils/accountValidation');

const router = express.Router();
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
const DUMMY_PASSWORD_HASH = '$2b$10$MQcpecAFrqcv36MP1sUqzOnS0SB6xxYM2t1Khw25ItPksxNyAbYCy';

router.post('/register', rateLimit('register', emailIdentity), async (req, res) => {
  try {
    const { email: rawEmail, password, displayName } = req.body ?? {};
    const error = credentialsError(rawEmail, password, true) || newPasswordError(password);
    if (error) return res.status(400).json({ error });
    if (displayName != null && (typeof displayName !== 'string' || displayName.trim().length > 50)) {
      return res.status(400).json({ error: 'Display name must be at most 50 characters.' });
    }
    const email = rawEmail.trim();

    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      return res.status(400).json({ error: 'Email already in use' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        displayName: displayName?.trim() || null,
      },
    });

    return res.status(201).json({ token: issueSession(user), user: publicUser(user) });
  } catch (err) {
    if (err.code === 'P2002') return res.status(400).json({ error: 'Email already in use' });
    console.error('Register error:', err.code || err.name);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/login', rateLimit('login', emailIdentity), async (req, res) => {
  try {
    const { email: rawEmail, password } = req.body ?? {};
    const error = credentialsError(rawEmail, password);
    if (error) return res.status(400).json({ error });
    const email = rawEmail.trim();

    const user = await prisma.user.findUnique({ where: { email } });
    const valid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);
    if (!user || !valid) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    return res.json({ token: issueSession(user), user: publicUser(user) });
  } catch (err) {
    console.error('Login error:', err.code || err.name);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// A recovery code proves possession of the offline secret. The response is
// generic on failure and the update consumes the code and revokes sessions
// atomically, even when two reset requests arrive at the same time.
router.post('/recover', rateLimit('recover', emailIdentity), async (req, res) => {
  const { email: rawEmail, recoveryCode, newPassword } = req.body ?? {};
  const error = credentialsError(rawEmail, newPassword) || newPasswordError(newPassword);
  if (error) return res.status(400).json({ error });
  const digest = recoveryDigest(recoveryCode);
  const invalid = () => res.status(400).json({ error: 'The email or recovery code is incorrect or the code has already been used.' });
  if (!digest) return invalid();
  try {
    const user = await prisma.user.findUnique({ where: { email: rawEmail.trim() }, select: {
      id: true, sessionVersion: true, recoveryCodeHash: true,
    } });
    if (!user || !recoveryMatches(user.recoveryCodeHash, digest)) return invalid();
    const passwordHash = await bcrypt.hash(newPassword, 10);
    const result = await prisma.user.updateMany({
      where: { id: user.id, sessionVersion: user.sessionVersion, recoveryCodeHash: digest },
      data: {
        passwordHash, sessionVersion: { increment: 1 },
        recoveryCodeHash: null, recoveryCodeCreatedAt: null,
      },
    });
    if (result.count !== 1) return invalid();
    return res.json({ success: true });
  } catch (error) {
    console.error('Password recovery failed:', error.code || error.name);
    return res.status(503).json({ error: 'Recovery service unavailable. Try again shortly.' });
  }
});

module.exports = router;
