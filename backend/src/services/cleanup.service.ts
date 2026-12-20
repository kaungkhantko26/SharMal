import prisma from "../config/prisma";

export async function cleanupExpiredRecords(now = new Date()) {
  const [sessions, passwordResetTokens, events, rateLimits] = await prisma.$transaction([
    prisma.session.deleteMany({
      where: {
        expiresAt: { lt: now },
      },
    }),
    prisma.passwordResetToken.deleteMany({ where: { expiresAt: { lt: now } } }),
    prisma.event.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 30 * 86400000) } } }),
    prisma.rateLimit.deleteMany({
      where: {
        resetAt: { lt: now },
      },
    }),
  ]);

  return {
    sessions: sessions.count,
    rateLimits: rateLimits.count,
    passwordResetTokens: passwordResetTokens.count,
    events: events.count,
  };
}