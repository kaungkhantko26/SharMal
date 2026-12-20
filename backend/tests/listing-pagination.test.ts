import test from "node:test";
import assert from "node:assert/strict";
import type { Prisma } from "@prisma/client";
import app from "../src/app";
import prisma from "../src/config/prisma";

test("listing pagination preserves filters, privacy and compatibility", async () => {
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));

  const address = server.address() as { port: number };
  const base = `http://127.0.0.1:${address.port}/api/listings`;

  const originalFindMany = prisma.listing.findMany;
  const originalDemoMode = process.env.SHARMAL_DEMO_MODE;
  const originalShowSamples = process.env.SHOW_SAMPLE_LISTINGS;

  const queries: Prisma.ListingFindManyArgs[] = [];

  const rows = [
    {
      id: 3,
      propertyType: "ROOM",
      contactConsent: false,
      contactPhone: "09000000003",
    },
    {
      id: 2,
      propertyType: "APARTMENT",
      contactConsent: true,
      contactPhone: "09000000002",
    },
    {
      id: 1,
      propertyType: "ROOM",
      contactConsent: false,
      contactPhone: "09000000001",
    },
  ];

  async function request(query = "") {
    const response = await fetch(base + query);
    assert.equal(response.status, 200);
    assert.equal(
      response.headers.get("cache-control"),
      "public, max-age=0, s-maxage=30, stale-while-revalidate=60"
    );
    return response.json();
  }

  try {
    process.env.SHARMAL_DEMO_MODE = "false";
    process.env.SHOW_SAMPLE_LISTINGS = "false";

    prisma.listing.findMany = (async (
      args: Prisma.ListingFindManyArgs
    ) => {
      queries.push(args);

      assert.equal(args.where?.deletedAt, null);
      assert.equal(args.where?.isSample, false);
      assert.deepEqual(args.orderBy, [
        { createdAt: "desc" },
        { id: "desc" },
      ]);

      const matches = args.where?.propertyType === "ROOM"
        ? rows.filter(row => row.propertyType === "ROOM")
        : rows;

      const skip = args.skip ?? 0;

      return matches.slice(
        skip,
        args.take === undefined ? undefined : skip + args.take
      );
    }) as unknown as typeof originalFindMany;

    // Existing requests remain unchanged.
    const legacy = await request();

    assert.equal(legacy.count, 3);
    assert.equal(legacy.pagination, undefined);
    assert.equal(queries[0].take, undefined);
    assert.equal(queries[0].skip, undefined);

    // First page.
    const first = await request("?page=1&limit=2");

    assert.equal(first.count, 2);
    assert.deepEqual(first.data.map((row: { id: number }) => row.id), [3, 2]);
    assert.deepEqual(first.pagination, {
      page: 1,
      limit: 2,
      hasMore: true,
    });

    assert.equal(queries[1].skip, 0);
    assert.equal(queries[1].take, 3);

    // Contact privacy remains enforced.
    assert.equal(first.data[0].contactPhone, null);
    assert.equal(first.data[1].contactPhone, "09000000002");

    // Last page.
    const second = await request("?page=2&limit=2");

    assert.equal(second.count, 1);
    assert.equal(second.data[0].id, 1);
    assert.equal(second.pagination.hasMore, false);

    // Page beyond available listings.
    const empty = await request("?page=3&limit=2");

    assert.equal(empty.count, 0);
    assert.deepEqual(empty.data, []);
    assert.equal(empty.pagination.hasMore, false);

    // Pagination defaults.
    const pageOnly = await request("?page=1");
    assert.equal(pageOnly.pagination.limit, 24);

    const limitOnly = await request("?limit=2");
    assert.equal(limitOnly.pagination.page, 1);

    // Filters still apply.
    const filtered = await request("?propertyType=ROOM&page=1&limit=1");

    assert.equal(filtered.count, 1);
    assert.equal(filtered.data[0].propertyType, "ROOM");
    assert.equal(filtered.pagination.hasMore, true);

    assert.equal(
      queries[queries.length - 1].where?.propertyType,
      "ROOM"
    );

    // Reject invalid pagination.
    const queryCount = queries.length;

    for (const query of [
      "?page=0",
      "?page=-1",
      "?page=1.5",
      "?page=10001",
      "?limit=0",
      "?limit=51",
      "?limit=abc",
    ]) {
      assert.equal((await fetch(base + query)).status, 400);
    }

    assert.equal(queries.length, queryCount);

    // Local demo mode works without PostgreSQL.
    process.env.SHARMAL_DEMO_MODE = "true";

    const demoFirst = await request("?township=Hlaing&page=1&limit=1");

    assert.equal(demoFirst.count, 1);
    assert.equal(demoFirst.data[0].id, 4);
    assert.equal(demoFirst.pagination.hasMore, true);

    const demoSecond = await request("?township=Hlaing&page=2&limit=1");

    assert.equal(demoSecond.count, 1);
    assert.equal(demoSecond.data[0].id, 3);
    assert.equal(demoSecond.pagination.hasMore, false);

    assert.equal(queries.length, queryCount);

  } finally {
    prisma.listing.findMany = originalFindMany;

    if (originalDemoMode === undefined) {
      delete process.env.SHARMAL_DEMO_MODE;
    } else {
      process.env.SHARMAL_DEMO_MODE = originalDemoMode;
    }

    if (originalShowSamples === undefined) {
      delete process.env.SHOW_SAMPLE_LISTINGS;
    } else {
      process.env.SHOW_SAMPLE_LISTINGS = originalShowSamples;
    }

    await new Promise<void>((resolve, reject) =>
      server.close(error => error ? reject(error) : resolve())
    );
  }
});