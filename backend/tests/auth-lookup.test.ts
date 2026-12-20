import { createHash } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import app from "../src/app";
import prisma from "../src/config/prisma";

const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const token = "d".repeat(64);
const photo = "data:image/jpeg;base64,/9j/PROFILE";
const previousPhoto = "data:image/jpeg;base64,/9j/PREVIOUS";

test("authenticated lookups skip photo columns unless the profile is returned", async () => {
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const address = server.address() as { port: number };
  const base = `http://127.0.0.1:${address.port}`;

  const originalSession = prisma.session.findUnique;
  const originalEvent = prisma.event.create;
  const originalDemoMode = process.env.SHARMAL_DEMO_MODE;
  const lookups: unknown[] = [];

  try {
    process.env.SHARMAL_DEMO_MODE = "false";
    prisma.event.create = (async () => ({})) as typeof originalEvent;

    prisma.session.findUnique = (async (args: {
      where: { tokenHash: string };
      select?: { user?: { select?: Record<string, boolean> } };
      include?: unknown;
    }) => {
      lookups.push(args);
      if (args.where.tokenHash !== hash(token)) return null;

      const selected = args.select?.user?.select ?? {};
      return {
        expiresAt: new Date(Date.now() + 60_000),
        user: {
          id: 9,
          name: "Photo User",
          email: "photo@example.com",
          role: "USER",
          agentPhone: "09000000009",
          agentApproved: false,
          googleId: null,
          previousAgentPhone: "09000000008",
          ...(selected.profilePhoto ? { profilePhoto: photo } : {}),
          ...(selected.previousAgentPhoto ? { previousAgentPhoto: previousPhoto } : {}),
        },
      };
    }) as unknown as typeof originalSession;

    const headers = { Authorization: `Bearer ${token}` };

    const denied = await fetch(base + "/api/admin/overview", { headers });
    assert.equal(denied.status, 403);
    const slimLookup = lookups.at(-1) as {
      include?: unknown;
      select?: { user?: { select?: Record<string, boolean> } };
    };
    assert.equal(slimLookup.include, undefined);
    assert.equal(slimLookup.select?.user?.select?.profilePhoto, undefined);
    assert.equal(slimLookup.select?.user?.select?.agentPhoto, undefined);
    assert.equal(slimLookup.select?.user?.select?.previousAgentPhoto, undefined);
    assert.equal(slimLookup.select?.user?.select?.id, true);
    assert.equal(slimLookup.select?.user?.select?.role, true);

    const profile = await fetch(base + "/api/auth/me", { headers });
    assert.equal(profile.status, 200);
    const profileLookup = lookups.at(-1) as {
      select?: { user?: { select?: Record<string, boolean> } };
    };
    assert.equal(profileLookup.select?.user?.select?.profilePhoto, true);
    assert.equal(profileLookup.select?.user?.select?.previousAgentPhoto, true);
    assert.equal(profileLookup.select?.user?.select?.agentPhoto, undefined);

    const body = (await profile.json()).data;
    assert.equal(body.profilePhoto, photo);
    assert.equal(body.agent, "PENDING_REAPPROVAL");
    assert.equal(body.email, "photo@example.com");
    assert.equal(JSON.stringify(body).includes(previousPhoto), false);
  } finally {
    prisma.session.findUnique = originalSession;
    prisma.event.create = originalEvent;
    if (originalDemoMode === undefined) delete process.env.SHARMAL_DEMO_MODE;
    else process.env.SHARMAL_DEMO_MODE = originalDemoMode;
    await new Promise<void>((resolve, reject) =>
      server.close(error => error ? reject(error) : resolve())
    );
  }
});
