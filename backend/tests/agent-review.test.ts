import test from "node:test";
import assert from "node:assert/strict";
import app from "../src/app";
import prisma from "../src/config/prisma";

test("agent phone and photo review keeps other edits approved and can restore the previous profile", async () => {
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const address = server.address() as { port: number };
  const base = `http://127.0.0.1:${address.port}`;

  const originalSession = prisma.session.findUnique;
  const originalTransaction = prisma.$transaction;
  const originalFindMany = prisma.user.findMany;
  const originalFindFirst = prisma.user.findFirst;
  const originalUpdate = prisma.user.update;
  const originalUpdateMany = prisma.user.updateMany;
  const originalEvent = prisma.event.create;

  const photo = "data:image/jpeg;base64,/9j/AAAA";
  const replacement = "data:image/jpeg;base64,/9j/BBBB";
  const row = {
    id: 7,
    agentApproved: false,
    agentPhone: null as string | null,
    agentPhoto: null as string | null,
    agentArea: null as string | null,
    agentAbout: null as string | null,
    previousAgentPhone: null as string | null,
    previousAgentPhoto: null as string | null,
  };

  let role = "USER";
  let userId = 7;
  let listSelect: { previousAgentPhone?: boolean } | undefined;

  const apply = (data: Record<string, unknown>) => {
    for (const [key, value] of Object.entries(data)) {
      if (value !== undefined) (row as Record<string, unknown>)[key] = value;
    }
  };

  try {
    prisma.event.create = (async () => ({})) as typeof originalEvent;
    prisma.session.findUnique = (async () => ({
      expiresAt: new Date(Date.now() + 60000),
      user: {
        id: userId,
        name: "Test Agent",
        email: "agent@example.com",
        role,
        agentPhone: row.agentPhone,
        agentApproved: row.agentApproved,
        profilePhoto: null,
        googleId: null,
        previousAgentPhone: row.previousAgentPhone,
        previousAgentPhoto: row.previousAgentPhoto,
      },
    })) as unknown as typeof originalSession;

    prisma.$transaction = (async (fn: (tx: unknown) => Promise<unknown>) => fn({
      $queryRaw: async () => [],
      adminAudit: { create: async () => ({}) },
      user: {
        findUnique: async () => ({ ...row }),
        update: async ({ data }: { data: Record<string, unknown> }) => {
          apply(data);
          return { ...row };
        },
      },
    })) as unknown as typeof originalTransaction;

    prisma.user.findMany = (async (args: { select?: { previousAgentPhone?: boolean } }) => {
      listSelect = args.select;
      return row.agentApproved && row.agentPhone ? [{ id: row.id }] : [];
    }) as unknown as typeof originalFindMany;

    prisma.user.findFirst = (async (args: { where?: { id?: number } }) => {
      if (args.where?.id !== row.id || !row.agentPhone) return null;
      return { ...row };
    }) as unknown as typeof originalFindFirst;

    prisma.user.update = (async ({ data }: { data: Record<string, unknown> }) => {
      apply(data);
      return { ...row };
    }) as unknown as typeof originalUpdate;

    prisma.user.updateMany = (async ({ where, data }: { where: { id?: number }; data: Record<string, unknown> }) => {
      if (where.id !== row.id || !row.agentPhone) return { count: 0 };
      apply(data);
      return { count: 1 };
    }) as unknown as typeof originalUpdateMany;

    const headers = {
      Authorization: `Bearer ${"a".repeat(64)}`,
      "Content-Type": "application/json",
    };
    const adminHeaders = () => {
      role = "ADMIN";
      userId = 1;
      return headers;
    };
    const agentHeaders = () => {
      role = "USER";
      userId = 7;
      return headers;
    };

    let profile = {
      agentPhone: "09000000001",
      agentArea: "Hlaing",
      agentAbout: "Helping renters find suitable rooms.",
    };

    const save = (data: object, asAdmin = false) => fetch(base + "/api/agents/me", {
      method: "POST",
      headers: asAdmin ? adminHeaders() : agentHeaders(),
      body: JSON.stringify(data),
    });

    assert.equal((await fetch(base + "/api/admin/agents/7", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ approved: true }),
    })).status, 401);
    assert.equal((await fetch(base + "/api/admin/agents/7", {
      method: "POST",
      headers: agentHeaders(),
      body: JSON.stringify({ approved: true }),
    })).status, 403);

    assert.equal((await save(profile)).status, 200);
    assert.equal(row.agentApproved, false);
    assert.equal(row.previousAgentPhone, null);

    role = "ADMIN";
    userId = 1;
    assert.equal((await fetch(base + "/api/admin/agents/7", {
      method: "POST",
      headers,
      body: JSON.stringify({ approved: true }),
    })).status, 200);
    assert.equal(row.agentApproved, true);

    profile = { ...profile, agentAbout: "Helping students find affordable rooms." };
    assert.equal((await save(profile)).status, 200);
    assert.equal(row.agentApproved, true);
    assert.equal(row.previousAgentPhone, null);

    profile = { ...profile, agentArea: "Kamayut" };
    assert.equal((await save(profile)).status, 200);
    assert.equal(row.agentApproved, true);
    assert.equal(row.agentArea, "Kamayut");

    assert.equal((await save({ ...profile, agentPhoto: photo })).status, 200);
    assert.equal(row.agentApproved, false);
    assert.equal(row.agentPhoto, photo);
    assert.equal(row.previousAgentPhoto, null);
    assert.equal(row.previousAgentPhone, "09000000001");

    const hidden = await fetch(base + "/api/agents");
    assert.equal((await hidden.json()).data.length, 0);
    assert.equal(listSelect?.previousAgentPhone, undefined);

    profile = { ...profile, agentPhone: "09000000002" };
    assert.equal((await save(profile)).status, 200);
    assert.equal(row.agentPhone, "09000000002");
    assert.equal(row.previousAgentPhone, "09000000001");
    assert.equal(row.agentApproved, false);

    role = "ADMIN";
    userId = 1;
    const reviewed = await fetch(base + "/api/agents/7", { headers });
    assert.equal(reviewed.status, 200);
    const body = (await reviewed.json()).data;
    assert.equal(body.pendingReapproval, true);
    assert.equal(body.previousAgentPhone, "09000000001");
    assert.equal(body.agentPhone, "09000000002");
    assert.equal(body.agentPhoto, photo);

    assert.equal((await fetch(base + "/api/admin/agents/7", {
      method: "POST",
      headers,
      body: JSON.stringify({ approved: true }),
    })).status, 200);
    assert.equal(row.agentApproved, true);
    assert.equal(row.agentPhone, "09000000002");
    assert.equal(row.previousAgentPhone, null);
    assert.equal(row.previousAgentPhoto, null);

    const listed = await fetch(base + "/api/agents");
    assert.equal((await listed.json()).data.length, 1);

    assert.equal((await save({ ...profile, agentPhoto: photo })).status, 200);
    assert.equal(row.agentApproved, true);

    assert.equal((await save({ ...profile, agentPhoto: replacement })).status, 200);
    assert.equal(row.agentApproved, false);
    assert.equal(row.agentPhoto, replacement);
    assert.equal(row.previousAgentPhoto, photo);

    assert.equal((await fetch(base + "/api/admin/agents/7", {
      method: "POST",
      headers: adminHeaders(),
      body: JSON.stringify({ approved: false, revert: true }),
    })).status, 200);
    assert.equal(row.agentApproved, true);
    assert.equal(row.agentPhoto, photo);
    assert.equal(row.agentPhone, "09000000002");
    assert.equal(row.previousAgentPhone, null);
    assert.equal(row.previousAgentPhoto, null);

    assert.equal((await fetch(base + "/api/admin/agents/7", {
      method: "POST",
      headers: adminHeaders(),
      body: JSON.stringify({ approved: false }),
    })).status, 200);
    assert.equal(row.agentApproved, false);
    assert.equal(row.agentPhoto, photo);

    assert.equal((await fetch(base + "/api/admin/agents/7", {
      method: "POST",
      headers: adminHeaders(),
      body: JSON.stringify({ approved: "yes" }),
    })).status, 400);
  } finally {
    prisma.session.findUnique = originalSession;
    prisma.$transaction = originalTransaction;
    prisma.user.findMany = originalFindMany;
    prisma.user.findFirst = originalFindFirst;
    prisma.user.update = originalUpdate;
    prisma.user.updateMany = originalUpdateMany;
    prisma.event.create = originalEvent;
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
