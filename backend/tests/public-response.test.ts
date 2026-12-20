import test from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma";
import { getListings, getListingById } from "../src/services/listing.service";

test("public listing allowlist excludes internal fields and bounds legacy reads", async () => {
  const many = prisma.listing.findMany;
  const first = prisma.listing.findFirst;
  const demo = process.env.SHARMAL_DEMO_MODE;
  const row = { id: 1, title: "Room", contactPhone: "09000000001", contactConsent: true,
    deletedAt: new Date(), futurePrivateColumn: "secret", photos: [{ id: 1, url: "https://example.com/a.jpg", publicId: "private" }],
    township: { id: 1, name: "Hlaing", coverage: "AVAILABLE", internalNotes: "secret" } };
  try {
    process.env.SHARMAL_DEMO_MODE = "false";
    prisma.listing.findMany = (async (args: any) => {
      assert.equal(args.take, 100);
      assert.deepEqual(args.where.OR[0], { title: { contains: "Room", mode: "insensitive" } });
      assert.deepEqual(args.orderBy, [{ monthlyRent: "asc" }, { id: "desc" }]);
      return [row];
    }) as any;
    prisma.listing.findFirst = (async () => row) as any;
    const publicRows = await getListings({ q: "Room", sort: "low" });
    assert.equal(publicRows[0].contactPhone, null);
    const json = JSON.stringify(publicRows);
    assert.ok(!json.includes("secret") && !json.includes("deletedAt") && !json.includes("publicId"));
    assert.equal((await getListingById(1, true))?.contactPhone, row.contactPhone);
  } finally {
    prisma.listing.findMany = many; prisma.listing.findFirst = first;
    if (demo === undefined) delete process.env.SHARMAL_DEMO_MODE; else process.env.SHARMAL_DEMO_MODE = demo;
  }
});
