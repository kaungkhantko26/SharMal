import "dotenv/config";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Server } from "node:http";
import prisma from "../src/config/prisma";
import app from "../src/app";

test("admin listing creation, updates, privacy and lifecycle", async () => {
  const databaseUrl = new URL(process.env.DATABASE_URL ?? "");

  assert.ok(
    ["localhost", "127.0.0.1"].includes(databaseUrl.hostname),
    "Integration tests must use the local database."
  );

  process.env.SHARMAL_DEMO_MODE = "false";
  process.env.SHOW_SAMPLE_LISTINGS = "false";

  const key = randomUUID();
  const title = `[TEST] Listing ${key}`;

  const userIds: number[] = [];
  let townshipId: number | undefined;
  let server: Server | undefined;

  try {
    const township = await prisma.township.create({
      data: {
        name: `Test Township ${key}`,
        coverage: "AVAILABLE",
      },
    });

    townshipId = township.id;

    async function createAccount(role: "ADMIN" | "USER") {
      const user = await prisma.user.create({
        data: {
          name: `Test ${role}`,
          email: `${role.toLowerCase()}-${key}@sharmal.invalid`,
          passwordHash: "disabled",
          role,
        },
      });

      userIds.push(user.id);

      const token = randomBytes(32).toString("hex");

      await prisma.session.create({
        data: {
          tokenHash: createHash("sha256").update(token).digest("hex"),
          userId: user.id,
          expiresAt: new Date(Date.now() + 600000),
        },
      });

      return token;
    }

    const adminToken = await createAccount("ADMIN");
    const userToken = await createAccount("USER");

    const runningServer = app.listen(0, "127.0.0.1");
    server = runningServer;

    await new Promise<void>((resolve, reject) => {
      runningServer.once("listening", resolve);
      runningServer.once("error", reject);
    });

    const address = runningServer.address();

    assert.ok(address && typeof address !== "string");

    const base = `http://127.0.0.1:${address.port}/api`;

    async function request(
      method: string,
      path: string,
      token?: string,
      body?: unknown
    ) {
      const response = await fetch(`${base}${path}`, {
        method,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(body !== undefined
            ? { "Content-Type": "application/json" }
            : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(10000),
      });

      return {
        status: response.status,
        body: await response.json(),
      };
    }

    const payload = {
      title,
      townshipId,
      ward: "Ward 1",
      propertyType: "ROOM",
      monthlyRent: 150000,
      deposit: 100000,
      facilities: ["Water", "Electricity"],
      contactPhone: "09 000 000 001",
      photos: ["https://example.com/room.jpg"],
    };

    const path = "/admin/listings";

    // Admin permissions.
    assert.equal((await request("GET", path)).status, 401);
    assert.equal((await request("GET", path, userToken)).status, 403);

    assert.equal(
      (await request("POST", path, undefined, payload)).status,
      401
    );

    assert.equal(
      (await request("POST", path, userToken, payload)).status,
      403
    );

    // Invalid listing data.
    for (const invalid of [
      { monthlyRent: -1 },
      { townshipId: 2147483647 },
      { contactPhone: null, contactConsent: true },
      { informationStatus: "REVIEWED" },
      { lastCheckedAt: "2099-01-01T00:00:00Z" },
      { photos: ["http://example.com/room.jpg"] },
      { isSample: true },
    ]) {
      const result = await request(
        "POST",
        path,
        adminToken,
        { ...payload, ...invalid }
      );

      assert.equal(result.status, 400, JSON.stringify(invalid));
    }

    // Create a real listing with safe defaults.
    const created = await request("POST", path, adminToken, payload);

    assert.equal(created.status, 201);

    const listing = created.body.data;
    const id: number = listing.id;

    assert.equal(listing.isSample, false);
    assert.equal(listing.contactConsent, false);
    assert.equal(listing.status, "PENDING_CONFIRMATION");
    assert.equal(listing.informationStatus, "UNCONFIRMED");
    assert.equal(listing.photos.length, 1);

    const adminList = await request("GET", path, adminToken);

    assert.equal(adminList.status, 200);
    assert.ok(
      adminList.body.data.some(
        (item: { id: number }) => item.id === id
      )
    );

    const detailPath = `/listings/${id}`;
    const editPath = `${path}/${id}`;

    const publicListing = await request("GET", detailPath);

    assert.equal(publicListing.status, 200);
    assert.equal(publicListing.body.data.contactPhone, null);

    // Update permissions and validation.
    assert.equal(
      (await request("PATCH", editPath, undefined, {
        monthlyRent: 180000,
      })).status,
      401
    );

    assert.equal(
      (await request("PATCH", editPath, userToken, {
        monthlyRent: 180000,
      })).status,
      403
    );

    assert.equal(
      (await request("PATCH", editPath, adminToken, {})).status,
      400
    );

    assert.equal(
      (await request("PATCH", editPath, adminToken, {
        monthlyRent: -1,
      })).status,
      400
    );

    // Partial updates preserve other information.
    const updated = await request("PATCH", editPath, adminToken, {
      monthlyRent: 180000,
      status: "AVAILABLE",
      informationStatus: "REVIEWED",
      lastCheckedAt: new Date().toISOString(),
      contactConsent: true,
    });

    assert.equal(updated.status, 200);
    assert.equal(updated.body.data.monthlyRent, 180000);
    assert.equal(updated.body.data.deposit, 100000);
    assert.equal(updated.body.data.title, title);
    assert.equal(updated.body.data.status, "AVAILABLE");
    assert.equal(updated.body.data.informationStatus, "REVIEWED");
    assert.equal(updated.body.data.photos.length, 1);
    assert.ok(updated.body.data.lastCheckedAt);

    const anonymousConsented = await request("GET", detailPath);
    assert.equal(anonymousConsented.body.data.contactPhone, null);
    const consented = await request("GET", detailPath, userToken);

    assert.equal(
      consented.body.data.contactPhone,
      payload.contactPhone
    );

    // Changing the phone resets previous consent.
    const changedPhone = await request(
      "PATCH",
      editPath,
      adminToken,
      { contactPhone: "09 000 000 002" }
    );

    assert.equal(changedPhone.status, 200);
    assert.equal(changedPhone.body.data.contactConsent, false);

    const hiddenPhone = await request("GET", detailPath);

    assert.equal(hiddenPhone.body.data.contactPhone, null);

    // Reviewed information must retain a checked date.
    assert.equal(
      (await request("PATCH", editPath, adminToken, {
        lastCheckedAt: null,
      })).status,
      400
    );

    // Supported photo batches can exceed the smaller authentication body limit.
    const longPhotos = Array.from({ length: 10 }, (_, i) => `https://example.com/${i}-${"a".repeat(1400)}.jpg`);
    const largePhotoUpdate = await request("PATCH", editPath, adminToken, { photos: longPhotos });
    assert.equal(largePhotoUpdate.status, 200);
    assert.equal(largePhotoUpdate.body.data.photos.length, 10);
    assert.equal((await request("PATCH", editPath, adminToken, { photos: [...longPhotos, "https://example.com/extra.jpg"] })).status, 400);

    // Replace and remove photos.
    const replaced = await request("PATCH", editPath, adminToken, {
      photos: ["https://example.com/new-room.jpg"],
    });

    assert.equal(replaced.status, 200);
    assert.equal(replaced.body.data.photos.length, 1);
    assert.equal(
      replaced.body.data.photos[0].url,
      "https://example.com/new-room.jpg"
    );

    const removed = await request("PATCH", editPath, adminToken, {
      photos: [],
    });

    assert.equal(removed.status, 200);
    assert.equal(removed.body.data.photos.length, 0);

    // Availability update.
    const rented = await request("PATCH", editPath, adminToken, {
      status: "RENTED",
    });

    assert.equal(rented.status, 200);
    assert.equal(rented.body.data.status, "RENTED");

    // Soft-deleted listings cannot be edited.
    assert.equal(
      (await request("DELETE", editPath, adminToken)).status,
      200
    );

    assert.equal((await request("GET", detailPath)).status, 404);

    assert.equal(
      (await request("PATCH", editPath, adminToken, {
        monthlyRent: 200000,
      })).status,
      404
    );

    const active = await request("GET", path, adminToken);

    assert.ok(
      !active.body.data.some(
        (item: { id: number }) => item.id === id
      )
    );

    // Restore and edit again.
    assert.equal(
      (await request("POST", `${editPath}/restore`, adminToken)).status,
      200
    );

    assert.equal(
      (await request("PATCH", editPath, adminToken, {
        monthlyRent: 200000,
      })).status,
      200
    );

    const finalListing = await prisma.listing.findUnique({
      where: { id },
    });

    assert.equal(finalListing?.monthlyRent, 200000);
    assert.equal(finalListing?.deletedAt, null);
    const audit = await prisma.adminAudit.findMany({ where: { targetType: "Listing", targetId: id } });
    const actions = new Set(audit.map(row => row.action));
    for (const action of ["LISTING_CREATE", "LISTING_UPDATE", "LISTING_DELETE", "LISTING_RESTORE"]) assert.ok(actions.has(action));
    assert.ok(audit.every(row => userIds.includes(row.actorId)));


  } finally {
    try {
      if (server) {
        const runningServer = server;

        await new Promise<void>((resolve) => {
          runningServer.close(() => resolve());
          runningServer.closeAllConnections();
        });
      }

      if (townshipId !== undefined) {
        await prisma.listing.deleteMany({
          where: { townshipId },
        });

        await prisma.township.deleteMany({
          where: { id: townshipId },
        });
      }

      await prisma.event.deleteMany({
        where: {
          type: "ADMIN_DENIED",
          detail: { contains: key },
        },
      });

      await prisma.adminAudit.deleteMany({ where: { actorId: { in: userIds } } });

      await prisma.session.deleteMany({
        where: { userId: { in: userIds } },
      });

      await prisma.user.deleteMany({
        where: { id: { in: userIds } },
      });
    } finally {
      await prisma.$disconnect();
    }
  }
});