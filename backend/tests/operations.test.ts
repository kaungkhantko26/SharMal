import test from "node:test";
import assert from "node:assert/strict";
import app from "../src/app";
import prisma from "../src/config/prisma";

test("readiness detects database failure and cleanup rejects missing or wrong credentials", async () => {
  const original = prisma.$transaction;
  const secret = process.env.CRON_SECRET;
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api`;
  try {
    prisma.$transaction = (async () => { throw new Error("private database details"); }) as any;
    const down = await fetch(base + "/health/ready");
    assert.equal(down.status, 503);
    assert.equal(down.headers.get("cache-control"), "no-store");
    assert.ok(!(await down.text()).includes("private"));
    prisma.$transaction = (async () => [{ ok: 1 }]) as any;
    assert.equal((await fetch(base + "/health/ready")).status, 200);
    assert.equal((await fetch(base + "/health")).status, 200);
    delete process.env.CRON_SECRET;
    assert.equal((await fetch(base + "/internal/cleanup")).status, 503);
    process.env.CRON_SECRET = "a".repeat(40);
    assert.equal((await fetch(base + "/internal/cleanup")).status, 401);
    assert.equal((await fetch(base + "/internal/cleanup", { headers: { Authorization: "Bearer wrong" } })).status, 401);
    assert.equal((await fetch(base + "/internal/cleanup?secret=" + process.env.CRON_SECRET)).status, 401);
  } finally {
    prisma.$transaction = original;
    if (secret === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = secret;
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});
