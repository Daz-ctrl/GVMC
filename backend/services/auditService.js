const prisma = require('../config/prisma');

async function logAdminAction({ adminId = null, action, targetType = null, targetId = null, details = null, req = null }) {
  try {
    const ipAddress = req
      ? req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.ip || req.socket?.remoteAddress || null
      : null;

    await prisma.auditLog.create({
      data: {
        adminId,
        action,
        targetType,
        targetId: targetId !== null && targetId !== undefined ? String(targetId) : null,
        details: details || undefined,
        ipAddress,
      },
    });
  } catch (err) {
    // Audit failures should be surfaced to logs without crashing the primary flow unnecessarily
    console.error('Failed to write audit log:', err.message);
  }
}

module.exports = {
  logAdminAction,
};
