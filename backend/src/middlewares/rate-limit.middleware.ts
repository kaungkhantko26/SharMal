import { createHash } from "node:crypto";
import { NextFunction, Request, Response } from "express";
import prisma from "../config/prisma";
import { logEvent } from "../services/event.service";
import { isLocalDemoMode } from "../services/local-demo.service";

const WINDOW_MS = 15 * 60 * 1000;
const localHits = new Map<string, { count: number; resetAt: number }>();

// Counts one attempt and returns the total in the current window, in a single atomic query.
export async function hit(value: string) {
  if (isLocalDemoMode()) {
    const now = Date.now();
    const current = localHits.get(value);
    if (!current || current.resetAt <= now) {
      localHits.set(value, { count: 1, resetAt: now + WINDOW_MS });
      return 1;
    }
    current.count += 1;
    return current.count;
  }

  const key = createHash("sha256").update(value).digest("hex");
  const resetAt = new Date(Date.now() + WINDOW_MS);
  const now = new Date();
  const [row] = await prisma.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimit" ("key", "count", "resetAt") VALUES (${key}, 1, ${resetAt})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."resetAt" < ${now} THEN 1 ELSE "RateLimit"."count" + 1 END,
      "resetAt" = CASE WHEN "RateLimit"."resetAt" < ${now} THEN ${resetAt} ELSE "RateLimit"."resetAt" END
    RETURNING "count"`;
  return row.count;
}

// 10 attempts per account and 100 per address, every 15 minutes.
export async function limitSignIn(req: Request, res: Response, next: NextFunction) {
  const email = String(req.body?.email ?? "").trim().toLowerCase();
  const [byEmail, byAddress] = await Promise.all([hit(`email:${email}`), hit(`ip:${req.ip}`)]);
  if (byEmail > 10 || byAddress > 100) {
    // Record the first block only, so an attack can't flood the log.
    if (byEmail === 11 || byAddress === 101) {
      await logEvent("LOGIN_BLOCKED", req, `Too many attempts for ${email || "(no email)"}`);
    }
    res.status(429).json({ success: false, message: "Too many attempts. Try again later." });
    return;
  }
  next();
}

// For sign-ins that carry no email address: 100 per address every 15 minutes.
export async function limitByAddress(req: Request, res: Response, next: NextFunction) {
  if ((await hit(`ip:${req.ip}`)) > 100) {
    res.status(429).json({ success: false, message: "Too many attempts. Try again later." });
    return;
  }
  next();
}

// Bound model usage per visitor to limit abuse and unexpected API costs.
export async function limitAssistant(req: Request, res: Response, next: NextFunction) {
  const address = req.ip || req.socket.remoteAddress || "local";
  res.set("Retry-After", String(WINDOW_MS / 1000));
  const count = await hit(`assistant:${address}`);
  if (count > 20) {
    res.status(429).json({ success: false, message: "Too many assistant requests. Try again later." });
    return;
  }
  // Shared PostgreSQL counter survives serverless instances and bounds distributed abuse.
  // 300 calls per 15 minutes, lowerable through deployment configuration.
  const configured = Number(process.env.ASSISTANT_GLOBAL_LIMIT || 300);
  const globalLimit = Number.isInteger(configured) && configured > 0 ? Math.min(configured, 300) : 300;
  if ((await hit("assistant:global")) > globalLimit) {
    res.status(429).json({ success: false, message: "The assistant is busy. Please try again later." });
    return;
  }
  res.removeHeader("Retry-After");
  next();
}

// Atomic across all API instances; invalid requests still consume an attempt.
export async function limitReports(req: Request, res: Response, next: NextFunction) {
  if (await hit(`reports:${req.ip ?? "unknown"}`) > 5) {
    res.set("Retry-After", String(WINDOW_MS / 1000));
    return void res.status(429).json({ success: false, message: "Too many reports. Try again later." });
  }
  next();
}
