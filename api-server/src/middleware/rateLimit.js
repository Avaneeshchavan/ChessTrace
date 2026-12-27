const { createHmac } = require('node:crypto');
const { isIP } = require('node:net');

const minute = 60_000;
// Intentionally conservative beta limits. Global limits guard the shared free
// tier, and identity limits constrain an individual client or account.
const policies = {
  register: { windowMs: 60 * minute, global: 60, ip: 8, identity: 3 },
  login: { windowMs: 15 * minute, global: 240, ip: 25, identity: 12 },
  recover: { windowMs: 15 * minute, global: 120, ip: 10, identity: 5 },
  security: { windowMs: 15 * minute, global: 200, ip: 30, identity: 8 },
  import: { windowMs: 10 * minute, global: 120, ip: 15 },
  search: { windowMs: 5 * minute, global: 250, ip: 40 },
  writes: { windowMs: 10 * minute, global: 500, ip: 200, identity: 120 },
};

function clientIp(req) {
  // Vercel supplies this header at its edge. Local/other hosts use the socket,
  // so callers cannot bypass limits by inventing X-Forwarded-For.
  const platform = process.env.VERCEL === '1' && req.get('x-vercel-forwarded-for');
  const ip = typeof platform === 'string' ? platform.split(',')[0].trim() : '';
  return isIP(ip) ? ip : (req.socket?.remoteAddress || 'unknown');
}

function bucketId(scope, dimension, value, end) {
  return createHmac('sha256', process.env.JWT_SECRET)
    .update(JSON.stringify([scope, dimension, value, end])).digest('hex');
}

async function consume(db, id, ceiling, expiresAt) {
  const rows = await db.$queryRaw`
    INSERT INTO "SecurityRateBucket" ("id", "count", "ceiling", "expiresAt")
    VALUES (${id}, 1, ${ceiling}, ${expiresAt})
    ON CONFLICT ("id") DO UPDATE
    SET "count" = "SecurityRateBucket"."count" + 1
    WHERE "SecurityRateBucket"."count" < "SecurityRateBucket"."ceiling"
    RETURNING "count"`;
  return rows[0]?.count ?? 0;
}

class RateExceeded extends Error {}

function rateLimit(scope, identity = () => null, getDb = () => require('../db')) {
  const policy = policies[scope];
  if (!policy) throw new Error('Unknown rate limit policy');
  return async (req, res, next) => {
    const now = Date.now();
    const end = (Math.floor(now / policy.windowMs) + 1) * policy.windowMs;
    const expiresAt = new Date(end);
    const retryAfter = Math.max(1, Math.ceil((end - now) / 1000));
    const deny = () => res.set('Retry-After', String(retryAfter))
      .status(429).json({ error: 'Too many requests. Try again shortly.' });
    try {
      const db = getDb();
      // Reserve all applicable quotas in a short transaction. If any
      // local bucket is blocked, roll back the global reservation so one
      // throttled client cannot consume everyone else's allowance.
      const first = await db.$transaction(async tx => {
        const globalCount = await consume(tx, bucketId(scope, 'global', '', end), policy.global, expiresAt);
        if (!globalCount) throw new RateExceeded();
        const ipCount = await consume(tx, bucketId(scope, 'ip', clientIp(req), end), policy.ip, expiresAt);
        if (!ipCount) throw new RateExceeded();
        const subject = identity(req);
        if (policy.identity && subject) {
          const count = await consume(tx, bucketId(scope, 'identity', subject, end), policy.identity, expiresAt);
          if (!count) throw new RateExceeded();
        }
        return globalCount === 1;
      });
      if (first) {
        await db.securityRateBucket.deleteMany({ where: { expiresAt: { lte: new Date(now) } } });
      }
      next();
    } catch (error) {
      if (error instanceof RateExceeded) return deny();
      console.error('Rate-limit storage unavailable:', error.code || error.name);
      res.status(503).json({ error: 'This service is temporarily unavailable. Try again shortly.' });
    }
  };
}

function emailIdentity(req) {
  const email = req.body?.email;
  return typeof email === 'string' && email.length <= 1024 ? email.trim().toLowerCase() : null;
}

module.exports = { rateLimit, emailIdentity, policies, consume };
