const jwt = require('jsonwebtoken');

async function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing or invalid authorization header' });
  }
  let payload;
  try {
    payload = jwt.verify(authHeader.slice(7), process.env.JWT_SECRET, { algorithms: ['HS256'] });
    if (typeof payload.id !== 'string' || !Number.isInteger(payload.sv ?? 0)) throw new Error('Invalid session');
  } catch {
    return res.status(401).json({ error: 'Invalid token' });
  }
  try {
    const prisma = require('../db');
    const user = await prisma.user.findUnique({ where: { id: payload.id }, select: {
      id: true, email: true, sessionVersion: true,
    } });
    // Tokens issued before this additive migration have version zero.
    if (!user || user.id !== payload.id || user.sessionVersion !== (payload.sv ?? 0)) {
      return res.status(401).json({ error: 'Invalid token' });
    }
    req.user = { id: user.id, email: user.email, sv: user.sessionVersion };
    next();
  } catch (error) {
    console.error('Session lookup failed:', error.code || error.name);
    res.status(503).json({ error: 'Account service unavailable. Try again shortly.' });
  }
}

module.exports = { authMiddleware };
