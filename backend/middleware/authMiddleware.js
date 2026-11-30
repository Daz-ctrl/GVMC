const jwt = require('jsonwebtoken');
const env = require('../config/env');
const prisma = require('../config/prisma');

const SESSION_COOKIE_NAME = 'gvmc_session';

function signSessionToken(payload) {
  return jwt.sign(payload, env.jwtSecret, {
    expiresIn: '2h',
    issuer: 'gvmc-vote-portal-demo',
  });
}

function setSessionCookie(res, token) {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.cookieSecure,
    maxAge: 2 * 60 * 60 * 1000,
    path: '/',
  });
}

function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.cookieSecure,
    path: '/',
  });
}

function requireRole(expectedRole) {
  return async (req, res, next) => {
    try {
      const token = req.cookies?.[SESSION_COOKIE_NAME];
      if (!token) {
        return res.status(401).json({ error: 'Authentication required. Please sign in.' });
      }

      const decoded = jwt.verify(token, env.jwtSecret, {
        issuer: 'gvmc-vote-portal-demo',
      });

      if (!decoded || decoded.role !== expectedRole) {
        return res.status(403).json({ error: 'Access denied for your account role.' });
      }

      if (expectedRole === 'VOTER') {
        const user = await prisma.user.findUnique({
          where: { id: decoded.sub },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            phoneNumber: true,
            cmfsCodeMasked: true,
            officeCode: true,
            designation: true,
            workingBranch: true,
            faceQualityStatus: true,
            faceImagePath: true,
            personalCodeHash: true,
            registrationStatus: true,
            personalCodeEmailSentAt: true,
            role: true,
            createdAt: true,
          },
        });
        if (!user) {
          clearSessionCookie(res);
          return res.status(401).json({ error: 'Session is no longer valid.' });
        }
        req.user = user;
      } else if (expectedRole === 'ADMIN') {
        const admin = await prisma.admin.findUnique({
          where: { id: decoded.sub },
          select: {
            id: true,
            username: true,
            fullName: true,
            role: true,
          },
        });
        if (!admin) {
          clearSessionCookie(res);
          return res.status(401).json({ error: 'Administrator session is no longer valid.' });
        }
        req.admin = admin;
      }

      return next();
    } catch {
      return res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
    }
  };
}

module.exports = {
  SESSION_COOKIE_NAME,
  signSessionToken,
  setSessionCookie,
  clearSessionCookie,
  requireRole,
};
