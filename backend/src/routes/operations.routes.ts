import { Router } from "express";
import { timingSafeEqual } from "node:crypto";
import prisma from "../config/prisma";
import { cleanupExpiredRecords } from "../services/cleanup.service";

const router = Router();

// Liveness remains cheap; readiness separately checks the dependency.
router.get("/health/ready", async (_req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    await prisma.$transaction(tx => tx.$queryRaw`SELECT 1`, { timeout: 3000, maxWait: 1000 });
    res.status(200).json({ status: "ok", database: "ready" });
  } catch {
    res.status(503).json({ status: "unavailable", database: "unavailable" });
  }
});

// Vercel Cron sends Authorization: Bearer CRON_SECRET. Never accept a query secret.
router.get("/internal/cleanup", async (req, res) => {
  res.set("Cache-Control", "no-store");
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 32) {
    return void res.status(503).json({ success: false, message: "Cleanup is not configured." });
  }
  const actual = Buffer.from(req.headers.authorization ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return void res.status(401).json({ success: false, message: "Unauthorized." });
  }
  const data = await cleanupExpiredRecords();
  res.json({ success: true, data });
});

export default router;
