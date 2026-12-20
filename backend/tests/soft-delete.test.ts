import test from "node:test";
import assert from "node:assert/strict";
import app from "../src/app";
import prisma from "../src/config/prisma";

test("listing soft delete, restore and admin permissions", async () => {
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));

  const address = server.address() as { port: number };
  const base = `http://127.0.0.1:${address.port}`;

  const originalTransaction = prisma.$transaction;
  const originalQueryRaw = prisma.$queryRaw;
  const originalSession = prisma.session.findUnique;
  const originalUpdate = prisma.listing.updateMany;
  const originalFind = prisma.listing.findFirst;
  const originalFindMany = prisma.listing.findMany;
  const originalEvent = prisma.event.create;
  const originalReportCount = prisma.report.count;

  const headers = {
    Authorization: `Bearer ${"a".repeat(64)}`,
  };

  let role = "USER";
  let deletedAt: Date | null = null;

  try {
    prisma.$transaction = (async (fn: any) => fn({ listing: prisma.listing, adminAudit: { create: async () => ({}) } })) as any;
    prisma.$queryRaw = (async () => [{ count: 1 }]) as any;
    prisma.session.findUnique = (async () => ({
      expiresAt: new Date(Date.now() + 60000),
      user: {
        id: 1,
        name: "Test User",
        email: "test@example.com",
        role,
      },
    })) as unknown as typeof originalSession;

    prisma.event.create = (async () => ({})) as unknown as typeof originalEvent;

    prisma.listing.updateMany = (async (args: any) => {
      assert.equal(args.where.id, 42);

      if (args.data.deletedAt === null) {
        assert.deepEqual(args.where.deletedAt, { not: null });
        if (!deletedAt) return { count: 0 };
      } else {
        assert.equal(args.where.deletedAt, null);
        assert.ok(args.data.deletedAt instanceof Date);
        if (deletedAt) return { count: 0 };
      }

      deletedAt = args.data.deletedAt;
      return { count: 1 };
    }) as typeof originalUpdate;

    prisma.listing.findFirst = (async (args: any) => {
      assert.equal(args.where.deletedAt, null);

      return deletedAt ? null : {
        id: 42,
        contactConsent: false,
        deletedAt,
      };
    }) as typeof originalFind;

    prisma.listing.findMany = (async (args: any) => {
      if (args.where.deletedAt === null) {
        return deletedAt ? [] : [{ id: 42, deletedAt }];
      }

      assert.deepEqual(args.where.deletedAt, { not: null });
      return deletedAt ? [{ id: 42, deletedAt }] : [];
    }) as typeof originalFindMany;

    prisma.report.count = (async () => 0) as typeof originalReportCount;

    const adminPath = base + "/api/admin/listings/42";
    const publicPath = base + "/api/listings/42";

    // Anonymous and normal users cannot delete or restore.
    for (const [method, path] of [
      ["DELETE", adminPath],
      ["POST", adminPath + "/restore"],
      ["GET", base + "/api/admin/listings/deleted"],
    ]) {
      assert.equal((await fetch(path, { method })).status, 401);
      assert.equal((await fetch(path, { method, headers })).status, 403);
    }

    role = "ADMIN";

    assert.equal((await fetch(publicPath)).status, 200);

    // Soft delete hides the listing.
    assert.equal((await fetch(adminPath, {
      method: "DELETE", headers,
    })).status, 200);

    assert.equal((await fetch(publicPath)).status, 404);

    const feed = await fetch(base + "/api/listings");
    assert.equal(feed.status, 200);
    assert.equal(
      feed.headers.get("cache-control"),
      "public, max-age=0, s-maxage=30, stale-while-revalidate=60"
    );
    assert.equal((await feed.json()).count, 0);

    // Deleted listings cannot receive new reports.
    const report = await fetch(base + "/api/reports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        listingId: 42,
        reason: "WRONG_INFO",
      }),
    });

    assert.equal(report.status, 404);

    const deleted = await fetch(
      base + "/api/admin/listings/deleted", { headers }
    );

    assert.equal(deleted.status, 200);
    assert.equal((await deleted.json()).data.length, 1);

    // Repeated deletion is rejected.
    assert.equal((await fetch(adminPath, {
      method: "DELETE", headers,
    })).status, 404);

    // Restore makes the listing visible again.
    assert.equal((await fetch(adminPath + "/restore", {
      method: "POST", headers,
    })).status, 200);

    assert.equal((await fetch(publicPath)).status, 200);

    const restored = await fetch(base + "/api/listings");
    assert.equal((await restored.json()).count, 1);

    assert.equal((await fetch(adminPath + "/restore", {
      method: "POST", headers,
    })).status, 404);

  } finally {
    prisma.$transaction = originalTransaction;
    prisma.$queryRaw = originalQueryRaw;
    prisma.session.findUnique = originalSession;
    prisma.listing.updateMany = originalUpdate;
    prisma.listing.findFirst = originalFind;
    prisma.listing.findMany = originalFindMany;
    prisma.event.create = originalEvent;
    prisma.report.count = originalReportCount;

    await new Promise<void>((resolve, reject) =>
      server.close(error => error ? reject(error) : resolve())
    );
  }
});