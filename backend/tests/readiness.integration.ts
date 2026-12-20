import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import app from "../src/app";
import prisma from "../src/config/prisma";
import { reviewAgent } from "../src/services/agent-review.service";

test("readiness: real pagination, atomic report limits, audit rollback and concurrent moderation", async () => {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname), "Use an isolated local database only");
  process.env.SHARMAL_DEMO_MODE = "false";
  const oldCronSecret = process.env.CRON_SECRET;
  const key = randomUUID();
  const userIds: number[] = [];
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api`;
  let townshipId: number | undefined;
  try {
    const township = await prisma.township.create({ data: { name: `Readiness ${key}`, coverage: "AVAILABLE" } });
    townshipId = township.id;
    const admin = await prisma.user.create({ data: { name: "Readiness admin", email: `admin-${key}@test.invalid`, passwordHash: "disabled", role: "ADMIN" } });
    const agent = await prisma.user.create({ data: { name: "Readiness agent", email: `agent-${key}@test.invalid`, passwordHash: "disabled", agentPhone: "09000000001", agentApproved: true } });
    userIds.push(admin.id, agent.id);
    const actor = { actorId: admin.id, ip: "127.0.0.1" };
    async function headers(userId: number) {
      const token = randomBytes(32).toString("hex");
      await prisma.session.create({ data: { tokenHash: createHash("sha256").update(token).digest("hex"), userId, expiresAt: new Date(Date.now() + 60000) } });
      return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
    }
    const agentHeaders = await headers(agent.id);
    const adminHeaders = await headers(admin.id);
    await prisma.listing.createMany({ data: Array.from({ length: 120 }, (_, index) => ({ title: `Room ${index}`, townshipId: township.id, ward: "One", propertyType: "ROOM" as const, monthlyRent: 100000 + index, facilities: [], contactPhone: "09000000001", contactConsent: true })) });
    const query = `township=${encodeURIComponent(township.name)}`;
    const legacy = await (await fetch(`${base}/listings?${query}`)).json();
    assert.equal(legacy.data.length, 100);
    const pages = await Promise.all([1, 2, 3].map(async page => (await fetch(`${base}/listings?${query}&page=${page}&limit=50`)).json()));
    assert.deepEqual(pages.map(p => p.data.length), [50, 50, 20]);
    assert.equal(new Set(pages.flatMap(p => p.data.map((r: any) => r.id))).size, 120);
    assert.equal(pages[2].pagination.hasMore, false);
    const sorted = await (await fetch(`${base}/listings?${query}&q=Room&sort=low&page=1&limit=2`)).json();
    assert.deepEqual(sorted.data.map((r: any) => r.monthlyRent), [100000, 100001]);
    assert.ok(!JSON.stringify(pages).includes("09000000001"));
    const listingId = legacy.data[0].id;

    // Ten simultaneous requests must admit exactly five. Test has its own local IP key.
    const counterKey = createHash("sha256").update("reports:127.0.0.1").digest("hex");
    await prisma.rateLimit.deleteMany({ where: { key: counterKey } });
    const reports = await Promise.all(Array.from({ length: 10 }, () => fetch(base + "/reports", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ listingId, reason: "OTHER" }),
    })));
    assert.equal(reports.filter(r => r.status === 201).length, 5);
    assert.equal(reports.filter(r => r.status === 429).length, 5);
    assert.equal(await prisma.report.count({ where: { listingId } }), 5);
    await prisma.rateLimit.deleteMany({ where: { key: counterKey } });

    // Edits and approvals share a row lock. Either serial order is valid.
    for (let i = 0; i < 10; i++) {
      await prisma.user.update({ where: { id: agent.id }, data: { agentPhone: "09000000001", agentApproved: true, previousAgentPhone: null, previousAgentPhoto: null } });
      const [edit, reviewed] = await Promise.all([
        fetch(base + "/agents/me", { method: "POST", headers: agentHeaders, body: JSON.stringify({ agentPhone: "09000000002", agentArea: "Hlaing", agentAbout: "Helping people find rental housing." }) }),
        reviewAgent(agent.id, true, false, actor),
      ]);
      assert.equal(edit.status, 200); assert.equal(reviewed, true);
      const result = await prisma.user.findUniqueOrThrow({ where: { id: agent.id } });
      assert.equal(result.agentPhone, "09000000002");
      assert.equal(result.previousAgentPhone, result.agentApproved ? null : "09000000001");
    }
    // Failed audit persistence must roll back the business mutation.
    const before = await prisma.user.findUniqueOrThrow({ where: { id: agent.id } });
    await assert.rejects(reviewAgent(agent.id, !before.agentApproved, false, { actorId: NaN }));
    const after = await prisma.user.findUniqueOrThrow({ where: { id: agent.id } });
    assert.equal(after.agentApproved, before.agentApproved);
    assert.equal(after.previousAgentPhone, before.previousAgentPhone);
    assert.equal(await prisma.adminAudit.count({ where: { actorId: admin.id, action: "AGENT_APPROVE" } }), 10);
    for (let i = 0; i < 10; i++) {
      await prisma.user.update({ where: { id: agent.id }, data: { agentPhone: "09000000002", agentApproved: false, previousAgentPhone: "09000000001", previousAgentPhoto: null } });
      const [edit, restored] = await Promise.all([
        fetch(base + "/agents/me", { method: "POST", headers: agentHeaders, body: JSON.stringify({ agentPhone: "09000000003", agentArea: "Hlaing", agentAbout: "Helping people find rental housing." }) }),
        reviewAgent(agent.id, false, true, actor),
      ]);
      assert.equal(edit.status, 200); assert.equal(restored, true);
      const result = await prisma.user.findUniqueOrThrow({ where: { id: agent.id } });
      assert.equal(result.agentPhone, result.agentApproved ? "09000000001" : "09000000003");
      assert.equal(result.previousAgentPhone, result.agentApproved ? null : "09000000001");
    }
    assert.equal(await prisma.adminAudit.count({ where: { actorId: admin.id, action: "AGENT_RESTORE" } }), 10);
    const audit = await fetch(base + "/admin/audit?page=1&limit=2", { headers: adminHeaders });
    assert.equal(audit.status, 200); assert.equal((await audit.json()).data.length, 2);
    assert.equal((await fetch(base + "/admin/audit")).status, 401);
    assert.equal((await fetch(base + "/health/ready")).status, 200);

    await prisma.passwordResetToken.create({ data: { userId: agent.id, tokenHash: randomBytes(32).toString("hex"), expiresAt: new Date(Date.now() - 60000) } });
    process.env.CRON_SECRET = "local-readiness-".repeat(3);
    const cleanup = await fetch(base + "/internal/cleanup", { headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` } });
    assert.equal(cleanup.status, 200);
    assert.ok((await cleanup.json()).data.passwordResetTokens >= 1);
    assert.equal(await prisma.adminAudit.count({ where: { actorId: admin.id } }), 20);

    // Small synthetic smoke benchmark, not a production capacity claim.
    const timings: number[] = [];
    await Promise.all(Array.from({ length: 10 }, async () => {
      for (let n = 0; n < 10; n++) {
        const start = performance.now();
        const response = await fetch(`${base}/listings?${query}&page=1&limit=24`);
        assert.equal(response.status, 200); await response.arrayBuffer(); timings.push(performance.now() - start);
      }
    }));
    timings.sort((a, b) => a - b);
    const metrics = { fixtureListings: 120, requests: timings.length, concurrency: 10, failures: 0,
      medianMs: Math.round(timings[49]), p95Ms: Math.round(timings[94]), maxMs: Math.round(timings.at(-1)!) };
    console.log("LOCAL_LOAD_RESULT", JSON.stringify(metrics));
    if (process.env.READINESS_METRICS_PATH) await writeFile(process.env.READINESS_METRICS_PATH, JSON.stringify(metrics, null, 2));
  } finally {
    if (oldCronSecret === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = oldCronSecret;
    await new Promise<void>(resolve => server.close(() => resolve()));
    if (townshipId !== undefined) {
      await prisma.listing.deleteMany({ where: { townshipId } });
      await prisma.township.deleteMany({ where: { id: townshipId } });
    }
    await prisma.adminAudit.deleteMany({ where: { actorId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  }
});
