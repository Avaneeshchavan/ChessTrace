const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const prisma = require('../db');
const { credentialsError, newPasswordError } = require('../utils/accountValidation');

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET;

router.post('/register', async (req, res) => {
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

    const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
    return res.status(201).json({ token, user: { id: user.id, email: user.email, displayName: user.displayName } });
  } catch (err) {
    if (err.code === 'P2002') return res.status(400).json({ error: 'Email already in use' });
    console.error('Register error:', err.code || err.name);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const { email: rawEmail, password } = req.body ?? {};
    const error = credentialsError(rawEmail, password);
    if (error) return res.status(400).json({ error });
    const email = rawEmail.trim();

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
    return res.json({ token, user: { id: user.id, email: user.email, displayName: user.displayName } });
  } catch (err) {
    console.error('Login error:', err.code || err.name);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
