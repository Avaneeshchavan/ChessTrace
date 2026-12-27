const express = require('express');
const bcrypt = require('bcrypt');
const prisma = require('../db');
const { issueSession, generateRecoveryCode, recoveryDigest } = require('../utils/accountSecurity');
const { rateLimit } = require('../middleware/rateLimit');
const { newPasswordError } = require('../utils/accountValidation');
const { authMiddleware } = require('../middleware/authMiddleware');
const { calculateStreak } = require('../utils/streak');

const router = express.Router();
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

router.use(authMiddleware);
const securityLimit = rateLimit('security', req => req.user.id);

function validCurrentPassword(password) {
  return typeof password === 'string' && password.length > 0 && Buffer.byteLength(password, 'utf8') <= 4096;
}

async function checkCurrentPassword(req, res) {
  const { currentPassword } = req.body ?? {};
  if (!validCurrentPassword(currentPassword)) {
    res.status(400).json({ error: 'Enter your current password.' });
    return null;
  }
  const user = await prisma.user.findUnique({ where: { id: req.user.id } });
  if (!user || user.sessionVersion !== req.user.sv) {
    res.status(401).json({ error: 'Invalid token' });
    return null;
  }
  if (!await bcrypt.compare(currentPassword, user.passwordHash)) {
    res.status(403).json({ error: 'Current password is incorrect.' });
    return null;
  }
  return user;
}

function unchangedAccount(user) {
  return { id: user.id, sessionVersion: user.sessionVersion, passwordHash: user.passwordHash };
}

function staleAccount(res) {
  return res.status(409).json({ error: 'Account security changed. Sign in again before retrying.' });
}

// PATCH /api/users/me (Update Display Name)
router.patch('/me', async (req, res) => {
  try {
    let { displayName } = req.body ?? {};
    
    if (typeof displayName !== 'string') {
      return res.status(400).json({ error: 'displayName is required' });
    }

    displayName = displayName.trim();
    
    if (displayName.length === 0) {
      return res.status(400).json({ error: 'displayName cannot be empty' });
    }
    
    if (displayName.length > 50) {
      return res.status(400).json({ error: 'displayName cannot exceed 50 characters' });
    }

    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (user.displayName === displayName) {
      return res.json({ id: user.id, email: user.email, displayName: user.displayName, createdAt: user.createdAt });
    }

    const updatedUser = await prisma.user.update({
      where: { id: req.user.id },
      data: { displayName }
    });

    res.json({
      id: updatedUser.id,
      email: updatedUser.email,
      displayName: updatedUser.displayName,
      createdAt: updatedUser.createdAt
    });
  } catch (err) {
    console.error('Update user error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/users/me/password (Change Password)
router.post('/me/password', securityLimit, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body ?? {};

    if (typeof currentPassword !== 'string' || !currentPassword || Buffer.byteLength(currentPassword, 'utf8') > 4096) {
      return res.status(400).json({ error: 'Current and new password are required' });
    }

    const error = newPasswordError(newPassword);
    if (error) return res.status(400).json({ error });

    if (currentPassword === newPassword) {
      return res.status(400).json({ error: 'New password must be different from current password' });
    }

    const user = await prisma.user.findUnique({ where: { id: req.user.id } });
    if (!user || user.sessionVersion !== req.user.sv) return res.status(401).json({ error: 'Invalid token' });
    if (!await bcrypt.compare(currentPassword, user.passwordHash)) {
      return res.status(401).json({ error: 'Current password is incorrect' });
    }
    const passwordHash = await bcrypt.hash(newPassword, 10);
    const result = await prisma.user.updateMany({
      where: unchangedAccount(user),
      data: { passwordHash, sessionVersion: { increment: 1 }, recoveryCodeHash: null, recoveryCodeCreatedAt: null },
    });
    if (result.count !== 1) return staleAccount(res);
    res.json({ success: true, token: issueSession({ ...user, sessionVersion: user.sessionVersion + 1 }) });
  } catch (err) {
    console.error('Change password error:', err.code || err.name);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Generate/revoke recovery codes or revoke all sessions. Each action requires
// the current password and compares the session version at the write boundary.
router.post('/me/recovery-code', securityLimit, async (req, res) => {
  try {
    const user = await checkCurrentPassword(req, res);
    if (!user) return;
    const code = generateRecoveryCode();
    const createdAt = new Date();
    const result = await prisma.user.updateMany({
      where: unchangedAccount(user),
      data: { recoveryCodeHash: recoveryDigest(code), recoveryCodeCreatedAt: createdAt },
    });
    if (result.count !== 1) return staleAccount(res);
    res.set('Cache-Control', 'no-store').json({ recoveryCode: code, createdAt });
  } catch (error) {
    console.error('Recovery code generation failed:', error.code || error.name);
    res.status(503).json({ error: 'Account service unavailable. Try again shortly.' });
  }
});

router.delete('/me/recovery-code', securityLimit, async (req, res) => {
  try {
    const user = await checkCurrentPassword(req, res);
    if (!user) return;
    const result = await prisma.user.updateMany({
      where: unchangedAccount(user),
      data: { recoveryCodeHash: null, recoveryCodeCreatedAt: null },
    });
    if (result.count !== 1) return staleAccount(res);
    res.status(204).end();
  } catch (error) {
    console.error('Recovery code revocation failed:', error.code || error.name);
    res.status(503).json({ error: 'Account service unavailable. Try again shortly.' });
  }
});

router.post('/me/revoke-sessions', securityLimit, async (req, res) => {
  try {
    const user = await checkCurrentPassword(req, res);
    if (!user) return;
    const result = await prisma.user.updateMany({
      where: unchangedAccount(user),
      data: { sessionVersion: { increment: 1 } },
    });
    if (result.count !== 1) return staleAccount(res);
    res.status(204).end();
  } catch (error) {
    console.error('Session revocation failed:', error.code || error.name);
    res.status(503).json({ error: 'Account service unavailable. Try again shortly.' });
  }
});

// GET /api/users/me/summary (Account Summary)
router.get('/me/summary', async (req, res) => {
  try {
    const userId = req.user.id;
    
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const totalPuzzlesSaved = await prisma.savedPuzzle.count({ where: { userId } });

    const allLogs = await prisma.activityLog.findMany({
      where: { userId },
      select: { createdAt: true },
      orderBy: { createdAt: 'desc' }
    });

    const currentStreakDays = calculateStreak(allLogs);

    res.json({
      email: user.email,
      displayName: user.displayName,
      memberSince: user.createdAt,
      totalPuzzlesSaved,
      currentStreakDays,
      recoveryCodeCreatedAt: user.recoveryCodeCreatedAt
    });
  } catch (err) {
    console.error('Account summary error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.delete('/me', securityLimit, async (req, res) => {
  const { password } = req.body ?? {};
  if (typeof password !== 'string' || !password || password.length > 1024) {
    return res.status(400).json({ error: 'Enter your current password.' });
  }
  try {
    const id = req.user.id;
    const user = await prisma.user.findUnique({ where: { id }, select: { passwordHash: true, sessionVersion: true } });
    if (!user) return res.status(404).json({ code: 'ACCOUNT_NOT_FOUND', error: 'Account was not found.' });
    if (user.sessionVersion !== req.user.sv) return res.status(401).json({ error: 'Invalid token' });
    if (!await bcrypt.compare(password, user.passwordHash)) {
      return res.status(403).json({ error: 'Current password is incorrect.' });
    }
    await prisma.$transaction(async tx => {
      // Lock the parent before removing activity rows so new foreign-key writes wait.
      const rows = await tx.$queryRaw`SELECT id FROM "User"
        WHERE id = ${id} AND "passwordHash" = ${user.passwordHash} AND "sessionVersion" = ${req.user.sv} FOR UPDATE`;
      if (!rows.length) throw Object.assign(new Error('Account changed'), { code: 'P2025' });
      await tx.activityLog.deleteMany({ where: { userId: id } });
      await tx.user.delete({ where: { id } });
    });
    return res.status(204).end();
  } catch (error) {
    if (error.code === 'P2025') return res.status(409).json({ error: 'Account changed. Sign in again before retrying.' });
    console.error('Delete account error:', error.code || error.name);
    return res.status(500).json({ error: 'Could not delete the account.' });
  }
});

module.exports = router;
