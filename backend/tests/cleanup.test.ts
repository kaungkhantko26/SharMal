import assert from "node:assert/strict";
import test from "node:test";
import prisma from "../src/config/prisma";
import { cleanupExpiredRecords } from "../src/services/cleanup.service";

test("cleanup removes expired operational records but preserves audit history", async () => {
  const now = new Date("2026-12-15T00:00:00Z");

  const originalResetDelete = prisma.passwordResetToken.deleteMany;
  const originalEventDelete = prisma.event.deleteMany;
  const originalAuditDelete = prisma.adminAudit.deleteMany;
  const originalSessionDelete = prisma.session.deleteMany;
  const originalRateLimitDelete = prisma.rateLimit.deleteMany;
  const originalTransaction = prisma.$transaction;

  try {
    prisma.passwordResetToken.deleteMany = ((args: unknown) => {
      assert.deepEqual(args, { where: { expiresAt: { lt: now } } });
      return Promise.resolve({ count: 2 });
    }) as typeof originalResetDelete;
    prisma.event.deleteMany = ((args: unknown) => {
      assert.deepEqual(args, { where: { createdAt: { lt: new Date(now.getTime() - 30 * 86400000) } } });
      return Promise.resolve({ count: 3 });
    }) as typeof originalEventDelete;
    prisma.adminAudit.deleteMany = (() => { throw new Error("Audit history must not be cleaned automatically"); }) as any;
    prisma.session.deleteMany = ((args: unknown) => {
      assert.deepEqual(args, {
        where: { expiresAt: { lt: now } },
      });

      return Promise.resolve({ count: 1 });
    }) as typeof prisma.session.deleteMany;

    prisma.rateLimit.deleteMany = ((args: unknown) => {
      assert.deepEqual(args, {
        where: { resetAt: { lt: now } },
      });

      return Promise.resolve({ count: 1 });
    }) as typeof prisma.rateLimit.deleteMany;

    prisma.$transaction = ((
      operations: Promise<unknown>[]
    ) => Promise.all(operations)) as typeof prisma.$transaction;

    const result = await cleanupExpiredRecords(now);

    assert.deepEqual(result, {
      sessions: 1,
      rateLimits: 1,
      passwordResetTokens: 2,
      events: 3,
    });
  } finally {
    prisma.passwordResetToken.deleteMany = originalResetDelete;
    prisma.event.deleteMany = originalEventDelete;
    prisma.adminAudit.deleteMany = originalAuditDelete;
    prisma.session.deleteMany = originalSessionDelete;
    prisma.rateLimit.deleteMany = originalRateLimitDelete;
    prisma.$transaction = originalTransaction;
  }
});