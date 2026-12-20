import { NextFunction, Request, Response, Router } from "express";
import { z } from "zod";
import prisma from "../config/prisma";
import { getUser } from "../services/auth.service";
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
  next();
}

router.get("/overview", requireAdmin, async (req, res) => {
  const started = Date.now();
  await prisma.$queryRaw`SELECT 1`;
  const databaseMs = Date.now() - started;

  const day = new Date(Date.now() - 24 * 60 * 60 * 1000);
  // Events are kept for 30 days.
  await prisma.event.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } } });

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
      orderBy: [{ agentApproved: "asc" }, { createdAt: "desc" }],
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
    },
  });
});

router.post("/agents/:id", requireAdmin, async (req, res) => {
  const id = z.coerce.number().int().positive().max(2147483647).parse(req.params.id);
  const { approved, revert } = z.object({
    approved: z.boolean(),
    revert: z.boolean().optional(),
  }).parse(req.body);

  // Rejecting a phone or photo update puts the last approved profile back.
  if (!approved && revert) {
    const agent = await prisma.user.findFirst({
      where: { id, agentPhone: { not: null } },
      select: { previousAgentPhone: true, previousAgentPhoto: true },
    });
    if (!agent) return void res.status(404).json({ success: false });
    if (agent.previousAgentPhone !== null || agent.previousAgentPhoto !== null) {
      await prisma.user.update({
        where: { id },
        data: {
          ...(agent.previousAgentPhone !== null ? { agentPhone: agent.previousAgentPhone } : {}),
          agentPhoto: agent.previousAgentPhoto,
          agentApproved: true,
          previousAgentPhone: null,
          previousAgentPhoto: null,
        },
      });
      return void res.status(200).json({ success: true });
    }
  }

  const { count } = await prisma.user.updateMany({
    where: { id, agentPhone: { not: null } },
    data: {
      agentApproved: approved,
      ...(approved ? { previousAgentPhone: null, previousAgentPhoto: null } : {}),
    },
  });
  res.status(count ? 200 : 404).json({ success: count > 0 });
});

router.post("/reports/:id/resolve", requireAdmin, async (req, res) => {
  const id = z.coerce.number().int().positive().max(2147483647).parse(req.params.id);
  const { count } = await prisma.report.updateMany({ where: { id }, data: { resolvedAt: new Date() } });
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
  const result = await createAdminListing(input);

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
  const result = await updateAdminListing(id, input);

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

  const { count } = await prisma.listing.updateMany({
    where: { id, deletedAt: null },
    data: { deletedAt: new Date() },
  });

  res.status(count ? 200 : 404).json({ success: count > 0 });
});

router.post("/listings/:id/restore", requireAdmin, async (req, res) => {
  const id = z.coerce.number().int().positive().max(2147483647).parse(req.params.id);

  const { count } = await prisma.listing.updateMany({
    where: { id, deletedAt: { not: null } },
    data: { deletedAt: null },
  });

  res.status(count ? 200 : 404).json({ success: count > 0 });
});

export default router;