import { NextFunction, Request, Response, Router } from "express";
import { z } from "zod";
import prisma from "../config/prisma";
import { getUser } from "../services/auth.service";
import { reviewAgent } from "../services/agent-review.service";
import { recordAudit } from "../services/audit.service";
import { logEvent } from "../services/event.service";
import {
  createListingSchema,
  updateListingSchema,
  listingIdSchema,
} from "../validators/listing.validator";
import {
  getAdminListings,
  createAdminListing,
  updateAdminListing,
} from "../services/admin-listing.service";
import {
  paginatedBody,
  paginationQuerySchema,
  readPagination,
} from "../utils/pagination";

const router = Router();

async function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const user = await getUser(req.headers.authorization?.replace(/^Bearer /, "") ?? "");
  if (!user) {
    res.status(401).json({ success: false, message: "Not signed in." });
    return;
  }
  if (user.role !== "ADMIN") {
    await logEvent("ADMIN_DENIED", req, `${user.email} tried to open the admin area`);
    res.status(403).json({ success: false, message: "Admins only." });
    return;
  }
  res.locals.auditActor = { actorId: user.id, ip: req.ip };
  next();
}

router.get("/overview", requireAdmin, async (req, res) => {
  const started = Date.now();
  await prisma.$queryRaw`SELECT 1`;
  const databaseMs = Date.now() - started;

  const day = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const [grouped, events, users, listings, agents, reports] = await Promise.all([
    prisma.event.groupBy({ by: ["type"], where: { createdAt: { gte: day } }, _count: { _all: true } }),
    prisma.event.findMany({ orderBy: { createdAt: "desc" }, take: 100 }),
    prisma.user.count(),
    prisma.listing.count({ where: { deletedAt: null } }),
    prisma.user.findMany({
      where: { agentPhone: { not: null } },
      select: {
        id: true,
        name: true,
        email: true,
        agentPhone: true,
        agentPhoto: true,
        agentApproved: true,
        previousAgentPhone: true,
        previousAgentPhoto: true,
      },
      orderBy: [{ agentApproved: "asc" }, { createdAt: "desc" }, { id: "desc" }],
      take: 25,
    }),
    prisma.report.findMany({
      where: { resolvedAt: null },
      select: { id: true, reason: true, detail: true, createdAt: true, listing: { select: { id: true, title: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
  ]);

  res.status(200).json({
    success: true,
    data: {
      databaseMs,
      users,
      listings,
      agents,
      reports,
      last24h: Object.fromEntries(grouped.map((g) => [g.type, g._count._all])),
      events,
      agentsLimited: agents.length === 25,
    },
  });
});

router.get("/agents", requireAdmin, async (req, res) => {
  const pagination = readPagination(paginationQuerySchema.parse(req.query));
  const agents = await prisma.user.findMany({
    where: { agentPhone: { not: null } },
    select: { id: true, name: true, email: true, agentPhone: true, agentPhoto: true,
      agentApproved: true, previousAgentPhone: true, previousAgentPhoto: true },
    orderBy: [{ agentApproved: "asc" }, { createdAt: "desc" }, { id: "desc" }],
    skip: pagination.skip, take: pagination.take,
  });
  res.json(paginatedBody(agents, pagination));
});

router.get("/audit", requireAdmin, async (req, res) => {
  const pagination = readPagination(paginationQuerySchema.parse(req.query));
  const rows = await prisma.adminAudit.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: pagination.skip, take: pagination.take,
  });
  res.json(paginatedBody(rows, pagination));
});

router.post("/agents/:id", requireAdmin, async (req, res) => {
  const id = z.coerce.number().int().positive().max(2147483647).parse(req.params.id);
  const { approved, revert } = z.object({
    approved: z.boolean(),
    revert: z.boolean().optional(),
  }).parse(req.body);

  const found = await reviewAgent(id, approved, revert ?? false, res.locals.auditActor);
  res.status(found ? 200 : 404).json({ success: found });
});

router.post("/reports/:id/resolve", requireAdmin, async (req, res) => {
  const id = z.coerce.number().int().positive().max(2147483647).parse(req.params.id);
  const count = await prisma.$transaction(async tx => {
    const result = await tx.report.updateMany({ where: { id }, data: { resolvedAt: new Date() } });
    if (result.count) await recordAudit(tx, res.locals.auditActor, "REPORT_RESOLVE", "Report", id);
    return result.count;
  });
  res.status(count ? 200 : 404).json({ success: count > 0, data: null });
});

router.get("/listings", requireAdmin, async (req, res) => {
  const pagination = readPagination(paginationQuerySchema.parse(req.query));
  const listings = await getAdminListings({
    skip: pagination.skip,
    take: pagination.take,
  });

  res.status(200).json(paginatedBody(listings, pagination));
});

router.post("/listings", requireAdmin, async (req, res) => {
  const input = createListingSchema.parse(req.body);
  const result = await createAdminListing(input, res.locals.auditActor);

  if ("message" in result) {
    return void res.status(result.status).json({
      success: false,
      message: result.message,
    });
  }

  res.status(result.status).json({
    success: true,
    data: result.data,
  });
});

router.patch("/listings/:id", requireAdmin, async (req, res) => {
  const id = listingIdSchema.parse(req.params.id);
  const input = updateListingSchema.parse(req.body);
  const result = await updateAdminListing(id, input, res.locals.auditActor);

  if ("message" in result) {
    return void res.status(result.status).json({
      success: false,
      message: result.message,
    });
  }

  res.status(result.status).json({
    success: true,
    data: result.data,
  });
});

router.get("/listings/deleted", requireAdmin, async (req, res) => {
  const pagination = readPagination(paginationQuerySchema.parse(req.query));
  const listings = await prisma.listing.findMany({
    where: { deletedAt: { not: null } },
    include: { township: true, photos: true },
    orderBy: { deletedAt: "desc" },
    skip: pagination.skip,
    take: pagination.take,
  });

  res.status(200).json(paginatedBody(listings, pagination));
});

router.delete("/listings/:id", requireAdmin, async (req, res) => {
  const id = z.coerce.number().int().positive().max(2147483647).parse(req.params.id);

  const count = await prisma.$transaction(async tx => {
    const result = await tx.listing.updateMany({
      where: { id, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    if (result.count) await recordAudit(tx, res.locals.auditActor, "LISTING_DELETE", "Listing", id);
    return result.count;
  });

  res.status(count ? 200 : 404).json({ success: count > 0 });
});

router.post("/listings/:id/restore", requireAdmin, async (req, res) => {
  const id = z.coerce.number().int().positive().max(2147483647).parse(req.params.id);

  const count = await prisma.$transaction(async tx => {
    const result = await tx.listing.updateMany({
      where: { id, deletedAt: { not: null } },
      data: { deletedAt: null },
    });
    if (result.count) await recordAudit(tx, res.locals.auditActor, "LISTING_RESTORE", "Listing", id);
    return result.count;
  });

  res.status(count ? 200 : 404).json({ success: count > 0 });
});

export default router;