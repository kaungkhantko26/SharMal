import { createHash } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import type { Prisma } from "@prisma/client";
import app from "../src/app";
import prisma from "../src/config/prisma";

const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const adminToken = "e".repeat(64);

test("agent and admin lists support pagination and keep a safety cap", async () => {
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const address = server.address() as { port: number };
  const base = `http://127.0.0.1:${address.port}`;

  const originalSession = prisma.session.findUnique;
  const originalUsers = prisma.user.findMany;
  const originalListings = prisma.listing.findMany;
  const originalDemoMode = process.env.SHARMAL_DEMO_MODE;

  const agents = [
    { id: 1, name: "A Agent", agentPhone: "0901", agentArea: "Hlaing", agentAbout: "One", agentPhoto: null, agentApproved: true, createdAt: new Date() },
    { id: 2, name: "B Agent", agentPhone: "0902", agentArea: "Hlaing", agentAbout: "Two", agentPhoto: null, agentApproved: true, createdAt: new Date() },
    { id: 3, name: "C Agent", agentPhone: "0903", agentArea: "Hlaing", agentAbout: "Three", agentPhoto: null, agentApproved: true, createdAt: new Date() },
  ];
  const listings = [
    { id: 11, title: "First", deletedAt: null },
    { id: 12, title: "Second", deletedAt: null },
    { id: 13, title: "Third", deletedAt: null },
  ];
  const deleted = [
    { id: 21, title: "Gone A", deletedAt: new Date("2026-12-01T00:00:00.000Z") },
    { id: 22, title: "Gone B", deletedAt: new Date("2026-12-02T00:00:00.000Z") },
    { id: 23, title: "Gone C", deletedAt: new Date("2026-12-03T00:00:00.000Z") },
  ];

  const userQueries: Prisma.UserFindManyArgs[] = [];
  const listingQueries: Prisma.ListingFindManyArgs[] = [];

  try {
    process.env.SHARMAL_DEMO_MODE = "false";

    prisma.session.findUnique = (async ({ where }: { where: { tokenHash: string } }) => {
      if (where.tokenHash !== hash(adminToken)) return null;
      return {
        expiresAt: new Date(Date.now() + 60_000),
        user: {
          id: 1,
          name: "Admin",
          email: "admin@example.com",
          role: "ADMIN",
          agentPhone: null,
          agentApproved: false,
          googleId: null,
          previousAgentPhone: null,
        },
      };
    }) as unknown as typeof originalSession;

    prisma.user.findMany = (async (args: Prisma.UserFindManyArgs) => {
      userQueries.push(args);
      const skip = args.skip ?? 0;
      return agents.slice(skip, args.take === undefined ? undefined : skip + args.take);
    }) as unknown as typeof originalUsers;

    prisma.listing.findMany = (async (args: Prisma.ListingFindManyArgs) => {
      listingQueries.push(args);
      const source = args.where?.deletedAt && typeof args.where.deletedAt === "object"
        ? deleted
        : listings;
      const skip = args.skip ?? 0;
      return source.slice(skip, args.take === undefined ? undefined : skip + args.take);
    }) as unknown as typeof originalListings;

    const anonymousAgents = await fetch(base + "/api/agents");
    assert.equal(anonymousAgents.status, 200);
    assert.equal(anonymousAgents.headers.get("cache-control"), "no-store");
    const anonymousBody = await anonymousAgents.json();
    assert.equal(anonymousBody.data.length, 3);
    assert.equal(anonymousBody.pagination, undefined);
    assert.equal(anonymousBody.data[0].agentPhone, null);
    assert.equal(userQueries[0].take, 100);

    const firstAgents = await fetch(base + "/api/agents?page=1&limit=2");
    const firstAgentBody = await firstAgents.json();
    assert.equal(firstAgentBody.count, 2);
    assert.deepEqual(firstAgentBody.data.map((row: { id: number }) => row.id), [1, 2]);
    assert.deepEqual(firstAgentBody.pagination, { page: 1, limit: 2, hasMore: true });
    assert.equal(userQueries[1].skip, 0);
    assert.equal(userQueries[1].take, 3);

    const lastAgents = await fetch(base + "/api/agents?page=2&limit=2");
    const lastAgentBody = await lastAgents.json();
    assert.equal(lastAgentBody.count, 1);
    assert.equal(lastAgentBody.data[0].id, 3);
    assert.equal(lastAgentBody.pagination.hasMore, false);

    assert.equal((await fetch(base + "/api/agents?limit=51")).status, 400);

    const headers = { Authorization: `Bearer ${adminToken}` };

    const adminAgents = await fetch(base + "/api/admin/agents?page=2&limit=2", { headers });
    assert.equal(adminAgents.status, 200);
    const agentPage = await adminAgents.json();
    assert.equal(agentPage.data[0].id, 3);
    assert.equal(agentPage.pagination.hasMore, false);
    assert.equal((await fetch(base + "/api/admin/agents")).status, 401);

    const adminList = await fetch(base + "/api/admin/listings", { headers });
    assert.equal(adminList.status, 200);
    assert.equal(adminList.headers.get("cache-control"), "no-store");
    const adminBody = await adminList.json();
    assert.equal(adminBody.data.length, 3);
    assert.equal(adminBody.pagination, undefined);
    assert.equal(listingQueries[0].take, 100);

    const adminPage = await fetch(base + "/api/admin/listings?page=1&limit=2", { headers });
    const adminPageBody = await adminPage.json();
    assert.deepEqual(adminPageBody.data.map((row: { id: number }) => row.id), [11, 12]);
    assert.equal(adminPageBody.pagination.hasMore, true);

    const deletedList = await fetch(base + "/api/admin/listings/deleted", { headers });
    const deletedBody = await deletedList.json();
    assert.equal(deletedBody.data.length, 3);
    assert.equal(deletedBody.pagination, undefined);

    const deletedPage = await fetch(base + "/api/admin/listings/deleted?page=2&limit=2", { headers });
    const deletedPageBody = await deletedPage.json();
    assert.equal(deletedPageBody.count, 1);
    assert.equal(deletedPageBody.data[0].id, 23);
    assert.equal(deletedPageBody.pagination.hasMore, false);
  } finally {
    prisma.session.findUnique = originalSession;
    prisma.user.findMany = originalUsers;
    prisma.listing.findMany = originalListings;
    if (originalDemoMode === undefined) delete process.env.SHARMAL_DEMO_MODE;
    else process.env.SHARMAL_DEMO_MODE = originalDemoMode;
    await new Promise<void>((resolve, reject) =>
      server.close(error => error ? reject(error) : resolve())
    );
  }
});
