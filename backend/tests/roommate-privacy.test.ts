import test from "node:test";
import assert from "node:assert/strict";
import app from "../src/app";
import prisma from "../src/config/prisma";

test("roommate phone visibility requires ownership or consent", async () => {
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const address = server.address() as { port: number };
  const base = `http://127.0.0.1:${address.port}`;

  const originalSession = prisma.session.findUnique;
  const originalPosts = prisma.roommatePost.findMany;
  const originalFind = prisma.roommatePost.findUnique;
  const originalUpsert = prisma.roommatePost.upsert;

  let phoneConsent = false;

  try {
    prisma.session.findUnique = (async () => ({
      expiresAt: new Date(Date.now() + 60000),
      user: {
        id: 1,
        name: "Test User",
        email: "test@example.com",
        role: "USER",
      },
    })) as unknown as typeof originalSession;

    prisma.roommatePost.findMany = (async () => [
      {
        id: 1,
        userId: 1,
        user: { name: "Test User" },
        phone: "09000000001",
        phoneConsent: false,
      },
      {
        id: 2,
        userId: 2,
        user: { name: "Other User" },
        phone: "09000000002",
        phoneConsent,
      },
    ]) as unknown as typeof originalPosts;

    const headers = {
        Authorization: `Bearer ${"a".repeat(64)}`,
        "Content-Type": "application/json",
    };

    prisma.roommatePost.findUnique = (async (args: any) => {
      assert.equal(args.where.userId, 1);
      return { id: 1, userId: 1, user: { name: "Test User" }, phone: "09000000001", phoneConsent: false };
    }) as any;
    const own = await fetch(base + "/api/roommates/me", { headers });
    assert.equal((await own.json()).data.phone, "09000000001");
    assert.equal((await fetch(base + "/api/roommates/me")).status, 401);

    const anonymous = await fetch(base + "/api/roommates");
    assert.equal(anonymous.status, 401);

    const response = await fetch(base + "/api/roommates", { headers });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control")!, /no-store/);

    const posts = (await response.json()).data;

    assert.equal(posts[0].mine, true);
    assert.equal(posts[0].phone, "09000000001");

    assert.equal(posts[1].mine, false);
    assert.equal(posts[1].phone, null);

    phoneConsent = true;

    const shared = await fetch(base + "/api/roommates", { headers });
    assert.equal(shared.status, 200);
    assert.equal((await shared.json()).data[1].phone, "09000000002");

    phoneConsent = false;

    const hidden = await fetch(base + "/api/roommates", { headers });
    assert.equal((await hidden.json()).data[1].phone, null);

    let savedConsent: boolean | undefined;

    prisma.roommatePost.upsert = (async (args: any) => {
      savedConsent = args.create.phoneConsent;
      assert.equal(args.update.phoneConsent, savedConsent);
      return {};
    }) as unknown as typeof originalUpsert;

    const post = {
      township: "Hlaing",
      budget: 150000,
      gender: "ANY",
      about: "Looking for a roommate.",
      headline: "Roommate wanted",
      ownGender: "ANY",
      occupation: "Student",
      interests: [],
      hobbies: [],
      phone: "09000000001",
    };

    const createPost = (data: object) =>
      fetch(base + "/api/roommates", {
        method: "POST",
        headers,
        body: JSON.stringify(data),
      });

    assert.equal((await createPost(post)).status, 200);
    assert.equal(savedConsent, false);

    assert.equal((await createPost({
      ...post,
      phoneConsent: true,
    })).status, 200);
    assert.equal(savedConsent, true);

    assert.equal((await createPost({
      ...post,
      phoneConsent: false,
    })).status, 200);
    assert.equal(savedConsent, false);

    assert.equal((await createPost({
      ...post,
      phoneConsent: "true",
    })).status, 400);

  } finally {
    prisma.session.findUnique = originalSession;
    prisma.roommatePost.findMany = originalPosts;
    prisma.roommatePost.findUnique = originalFind;
    prisma.roommatePost.upsert = originalUpsert;

    await new Promise<void>((resolve, reject) =>
      server.close(error => error ? reject(error) : resolve())
    );
  }
});