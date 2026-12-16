import { createHash } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import app from "../src/app";
import prisma from "../src/config/prisma";

const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const memberToken = "a".repeat(64);
const ownerToken = "b".repeat(64);
const adminToken = "c".repeat(64);

test("agent phone numbers are hidden from anonymous callers", async () => {
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const address = server.address() as { port: number };
  const base = `http://127.0.0.1:${address.port}`;

  const originalSession = prisma.session.findUnique;
  const originalFindMany = prisma.user.findMany;
  const originalFindFirst = prisma.user.findFirst;
  const originalFindUnique = prisma.user.findUnique;

  const phone = "09000000001";
  const previousPhone = "09000000000";
  let approved = true;
  const agent = {
    id: 7,
    name: "Test Agent",
    agentPhone: phone,
    agentArea: "Hlaing",
    agentAbout: "Helping renters find suitable rooms.",
    agentPhoto: null,
    get agentApproved() { return approved; },
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    previousAgentPhone: previousPhone,
    previousAgentPhoto: null,
  };

  const viewers: Record<string, { id: number; role: "USER" | "ADMIN" }> = {
    [hash(memberToken)]: { id: 2, role: "USER" },
    [hash(ownerToken)]: { id: 7, role: "USER" },
    [hash(adminToken)]: { id: 1, role: "ADMIN" },
  };

  try {
    prisma.session.findUnique = (async ({ where }: { where: { tokenHash: string } }) => {
      const viewer = viewers[where.tokenHash];
      if (!viewer) return null;
      return {
        expiresAt: new Date(Date.now() + 60_000),
        user: {
          ...viewer,
          name: "Viewer",
          email: "viewer@example.com",
          agentPhone: null,
          agentApproved: false,
          profilePhoto: null,
          googleId: null,
        },
      };
    }) as unknown as typeof originalSession;

    prisma.user.findMany = (async () => approved ? [{
      id: agent.id,
      name: agent.name,
      agentPhone: agent.agentPhone,
      agentArea: agent.agentArea,
      agentAbout: agent.agentAbout,
      agentPhoto: agent.agentPhoto,
      agentApproved: agent.agentApproved,
      createdAt: agent.createdAt,
    }] : []) as unknown as typeof originalFindMany;

    prisma.user.findFirst = (async ({ where }: { where?: { id?: number } }) => {
      if (where?.id !== agent.id || !agent.agentPhone) return null;
      return { ...agent, agentApproved: approved };
    }) as unknown as typeof originalFindFirst;

    prisma.user.findUnique = (async ({ where }: { where: { id: number } }) => {
      if (where.id !== agent.id) return null;
      return { ...agent, agentApproved: approved };
    }) as unknown as typeof originalFindUnique;

    const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

    const anonymousList = await fetch(base + "/api/agents");
    assert.equal(anonymousList.status, 200);
    assert.equal(anonymousList.headers.get("cache-control"), "no-store");
    assert.match(anonymousList.headers.get("vary") ?? "", /Authorization/);
    const anonymousAgents = (await anonymousList.json()).data;
    assert.equal(anonymousAgents.length, 1);
    assert.equal(anonymousAgents[0].name, "Test Agent");
    assert.equal(anonymousAgents[0].agentPhone, null);
    assert.equal(JSON.stringify(anonymousAgents).includes(phone), false);

    const anonymousDetail = await fetch(base + "/api/agents/7");
    assert.equal(anonymousDetail.status, 200);
    const anonymousBody = (await anonymousDetail.json()).data;
    assert.equal(anonymousBody.agentPhone, null);
    assert.equal(anonymousBody.previousAgentPhone, undefined);
    assert.equal(anonymousBody.mine, false);
    assert.equal(JSON.stringify(anonymousBody).includes(phone), false);
    assert.equal(JSON.stringify(anonymousBody).includes(previousPhone), false);

    const memberList = await fetch(base + "/api/agents", { headers: auth(memberToken) });
    assert.equal((await memberList.json()).data[0].agentPhone, phone);

    const memberDetail = await fetch(base + "/api/agents/7", { headers: auth(memberToken) });
    const memberBody = (await memberDetail.json()).data;
    assert.equal(memberBody.agentPhone, phone);
    assert.equal(memberBody.previousAgentPhone, undefined);
    assert.equal(memberBody.mine, false);

    const ownerDetail = await fetch(base + "/api/agents/7", { headers: auth(ownerToken) });
    const ownerBody = (await ownerDetail.json()).data;
    assert.equal(ownerBody.agentPhone, phone);
    assert.equal(ownerBody.mine, true);
    assert.equal(ownerBody.previousAgentPhone, undefined);

    const own = await fetch(base + "/api/agents/me", { headers: auth(ownerToken) });
    assert.equal(own.status, 200);
    assert.equal((await own.json()).data.agentPhone, phone);

    const adminDetail = await fetch(base + "/api/agents/7", { headers: auth(adminToken) });
    const adminBody = (await adminDetail.json()).data;
    assert.equal(adminBody.agentPhone, phone);
    assert.equal(adminBody.previousAgentPhone, previousPhone);

    approved = false;
    assert.equal((await fetch(base + "/api/agents")).status, 200);
    assert.equal((await (await fetch(base + "/api/agents")).json()).data.length, 0);
    assert.equal((await fetch(base + "/api/agents/7")).status, 404);
    assert.equal((await fetch(base + "/api/agents/7", { headers: auth(memberToken) })).status, 404);
    const hiddenOwner = await fetch(base + "/api/agents/7", { headers: auth(ownerToken) });
    assert.equal(hiddenOwner.status, 200);
    assert.equal((await hiddenOwner.json()).data.agentPhone, phone);
    const hiddenAdmin = await fetch(base + "/api/agents/7", { headers: auth(adminToken) });
    assert.equal(hiddenAdmin.status, 200);
    assert.equal((await hiddenAdmin.json()).data.agentPhone, phone);
  } finally {
    prisma.session.findUnique = originalSession;
    prisma.user.findMany = originalFindMany;
    prisma.user.findFirst = originalFindFirst;
    prisma.user.findUnique = originalFindUnique;
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
